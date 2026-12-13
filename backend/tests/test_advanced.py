# Gate-5 acceptance tests T14 (AI), T20 (intercom) and T23 (language/branding).
#   python -m pytest tests/test_advanced.py                                     (preview/Mongo host)
#   SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_advanced.py  (desktop/SQLite host)
# The AI provider is a real local Ollama-compatible HTTP server in this test process (counts every request).
from tests._paths import ROOT
import io
import json
import os
import re
import shutil
import subprocess
import threading
import uuid
import zipfile
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
import requests

BASE = (os.environ.get("SSM_API_BASE") or "").rstrip("/")
if not BASE:
    BASE = next(line.split("=", 1)[1].strip() for line in open(ROOT + "/frontend/.env") if line.startswith("REACT_APP_BACKEND_URL="))
API = f"{BASE}/api"
S = requests.Session()
HITS = []


def code(r):
    d = r.json().get("detail")
    return d.get("code") if isinstance(d, dict) else d


class Ollama(BaseHTTPRequestHandler):
    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        HITS.append(body)
        prompt = body["messages"][-1]["content"]
        kind = prompt.split("\n", 1)[0]
        if "Find places" in kind:
            bid, text = re.search(r"^\[([\w-]+)\] (.+)$", prompt, re.M).groups()
            sug = [{"block_id": bid, "quote": " ".join(text.split()[:3]), "category": "LX", "title": "AI cue", "reason": "light change", "action": "go"},
                   {"block_id": bid, "quote": "words that are not there", "category": "LX", "title": "bad"}]
        elif "Translate" in kind:
            ids = re.findall(r"^\[([\w-]+)\] ", prompt.split("Marks:", 1)[1], re.M)
            sug = [{"mark_id": ids[0], "title": "Lumière d'ouverture"}]
        else:
            sug = [{"title": "Samenvatting", "text": "Korte samenvatting."}]
        out = json.dumps({"message": {"role": "assistant", "content": json.dumps({"suggestions": sug})}, "prompt_eval_count": 120, "eval_count": 30}).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)

    def log_message(self, *a):
        pass


@pytest.fixture(scope="module")
def ollama():
    srv = HTTPServer(("127.0.0.1", 0), Ollama)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{srv.server_address[1]}"
    srv.shutdown()


@pytest.fixture(scope="module")
def prod():
    p = S.post(f"{API}/productions", json={"name": "TEST_gate5"}).json()
    with open(ROOT + "/tests/fixtures/version_v1.txt", "rb") as f:
        sid = S.post(f"{API}/productions/{p['id']}/scripts", files={"file": ("v1.txt", f, "text/plain")}).json()["id"]
    p["script"] = S.get(f"{API}/scripts/{sid}").json()
    p["cats"] = {c["prefix"]: c for c in S.get(f"{API}/productions/{p['id']}/categories").json()}
    yield p
    S.delete(f"{API}/productions/{p['id']}")


def getmark(prod, mid):
    return next(m for m in S.get(f"{API}/productions/{prod['id']}/marks").json() if m["id"] == mid)


def ai_on(prod, ollama, **kw):
    r = S.put(f"{API}/productions/{prod['id']}/ai/settings", json={"enabled": True, "provider": "ollama", "base_url": ollama, "model": "llama3.1", **kw})
    assert r.status_code == 200, r.text
    return r.json()


def device(prod, role_key, name):
    roles = {r["key"]: r for r in S.get(f"{API}/productions/{prod['id']}/roles").json()}
    u = S.post(f"{API}/users", json={"name": f"{name} {uuid.uuid4().hex[:4]}"}).json()
    S.put(f"{API}/productions/{prod['id']}/members/{u['id']}", json={"role_id": roles[role_key]["id"]})
    c = S.post(f"{API}/productions/{prod['id']}/pairings", json={"user_id": u["id"]}).json()["code"]
    return u, {"Authorization": f"Bearer {requests.post(f'{API}/pairing/redeem', json={'code': c}).json()['token']}"}


# ---------- T14 ----------
def test_t14_ai_off_means_no_provider_traffic(prod, ollama):
    st = S.get(f"{API}/productions/{prod['id']}/ai/settings").json()
    assert st["enabled"] is False and st["consent"] is False  # opt-in: off by default
    S.put(f"{API}/productions/{prod['id']}/ai/settings", json={"enabled": False, "provider": "ollama", "base_url": ollama})
    n = len(HITS)
    for kind in ("detect_marks", "summarize", "translate"):
        assert code(S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": kind, "lang": "fr"})) == "ERR_0x1050"
    assert len(HITS) == n


def test_t14_cloud_needs_consent_before_any_key_or_traffic(prod):
    S.put(f"{API}/productions/{prod['id']}/ai/settings", json={"enabled": True, "provider": "openai", "consent": False})
    assert code(S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": "summarize"})) == "ERR_0x1051"
    S.put(f"{API}/productions/{prod['id']}/ai/keys", json={"provider": "openai", "key": "sk-test-SECRET-abcd"})
    st = S.get(f"{API}/productions/{prod['id']}/ai/settings").json()
    assert st["keys"] == {"openai": "abcd"} and "SECRET" not in json.dumps(st)
    pkg = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "zip", "attachments": "false"}).content
    with zipfile.ZipFile(io.BytesIO(pkg)) as z:
        assert not any(b"SECRET" in z.read(n) for n in z.namelist())  # keys never leave the host in packages
    assert code(S.put(f"{API}/productions/{prod['id']}/ai/settings", json={"enabled": True, "provider": "ollama", "base_url": "http://8.8.8.8:11434"})) == "ERR_0x1055"
    S.put(f"{API}/productions/{prod['id']}/ai/keys", json={"provider": "openai", "key": ""})


def test_t14_suggestion_changes_nothing_until_accepted(prod, ollama):
    ai_on(prod, ollama)
    before = len(S.get(f"{API}/productions/{prod['id']}/marks").json())
    blk = next(b for b in prod["script"]["blocks"] if len(b.get("text", "").split()) > 4)
    r = S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": "detect_marks", "block_ids": [blk["id"]]}).json()
    assert r["scope"] == "selection" and r["suggestions"] == 1 and r["invalid"] == 1 and r["cached"] is False
    good = next(s for s in r["items"] if s["status"] == "pending")
    assert "action" not in good["payload"]  # unknown fields (e.g. an attempted GO) are dropped
    prompt = HITS[-1]["messages"][-1]["content"]
    assert blk["text"] in prompt and "TEST_gate5" not in prompt  # minimal data: selected text, no production/person data
    assert len(S.get(f"{API}/productions/{prod['id']}/marks").json()) == before
    a = S.post(f"{API}/ai/suggestions/{good['id']}/accept", json={"edits": {"title": "AI cue edited"}})
    assert a.status_code == 200, a.text
    m = getmark(prod, a.json()["applied_id"])
    assert m["title"] == "AI cue edited" and m["anchor"]["block_id"] == blk["id"] and m["anchor"]["end"] > m["anchor"]["start"]
    assert len(S.get(f"{API}/productions/{prod['id']}/marks").json()) == before + 1
    assert code(S.post(f"{API}/ai/suggestions/{good['id']}/accept", json={})) == "ERR_0x1056"
    again = S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": "detect_marks", "block_ids": [blk["id"]]}).json()
    assert again["cached"] is True and [s["status"] for s in again["items"]].count("duplicate") == 1 and again["suggestions"] == 0
    bad = next(s for s in r["items"] if s["status"] == "invalid")
    assert code(S.post(f"{API}/ai/suggestions/{bad['id']}/accept", json={})) == "ERR_0x1056"


def test_t14_cache_per_version_and_usage(prod, ollama):
    ai_on(prod, ollama)
    n = len(HITS)
    a = S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": "summarize"}).json()
    b = S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": "summarize"}).json()
    assert len(HITS) == n + 1 and a["cached"] is False and b["cached"] is True and b["input_tokens"] == 0
    S.post(f"{API}/ai/suggestions/{b['items'][0]['id']}/reject")
    assert S.get(f"{API}/ai/runs/{b['id']}").json()["items"][0]["status"] == "rejected"
    u = S.get(f"{API}/productions/{prod['id']}/ai/usage").json()
    row = next(x for x in u["by_month"] if x["provider"] == "ollama")
    assert row["runs"] >= 2 and row["cached"] >= 1 and row["input_tokens"] >= 120 and u["total_cost"] == 0


def test_t14_no_route_to_go_and_paused_during_show(prod, ollama):
    ai_on(prod, ollama)
    src = open(ROOT + "/backend/ai.py").read()
    assert "showlive" not in src and "adapters" not in src and "dispatch" not in src
    s = S.post(f"{API}/productions/{prod['id']}/sessions", json={"name": "AI show", "mode": "show"}).json()
    try:
        n = len(HITS)
        assert code(S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": "summarize", "question": "x"})) == "ERR_0x1052"
        assert len(HITS) == n
        assert all(x["state"] == "pending" for x in S.get(f"{API}/sessions/{s['id']}").json()["marks"])
    finally:
        S.post(f"{API}/sessions/{s['id']}/end")


def test_t14_translate_and_multilingual_export(prod, ollama):
    ai_on(prod, ollama)
    r = S.post(f"{API}/productions/{prod['id']}/ai/runs", json={"kind": "translate", "lang": "fr"}).json()
    sug = next(s for s in r["items"] if s["status"] == "pending")
    S.post(f"{API}/ai/suggestions/{sug['id']}/accept", json={})
    m = getmark(prod, sug["payload"]["mark_id"])
    assert m["translations"]["fr"]["title"] == "Lumière d'ouverture"
    csv = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "csv", "lang": "fr"}).content.decode("utf-8-sig")
    assert csv.splitlines()[0].startswith("numéro") and "Lumière d'ouverture" in csv
    assert "numéro" not in S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "csv"}).text


# ---------- T20 ----------
def test_t20_channel_rights_receipts_and_announcements(prod):
    u, h = device(prod, "editor_lx", "LX op")
    grp = S.post(f"{API}/productions/{prod['id']}/channels", json={"name": "Algemeen", "kind": "group"}).json()
    ann = S.post(f"{API}/productions/{prod['id']}/channels", json={"name": "Omroep", "kind": "announce"}).json()
    priv = S.post(f"{API}/productions/{prod['id']}/channels", json={"name": "Regie privé", "kind": "private", "members": []}).json()
    assert requests.post(f"{API}/productions/{prod['id']}/channels", json={"name": "x", "kind": "group"}, headers=h).status_code == 403
    msg = S.post(f"{API}/channels/{grp['id']}/messages", json={"text": "Iedereen klaar?", "priority": "high", "mark_id": None}).json()
    S.post(f"{API}/channels/{ann['id']}/messages", json={"text": "Doek op in 5", "priority": "urgent"})
    names = {c["name"]: c for c in requests.get(f"{API}/productions/{prod['id']}/channels", headers=h).json()}
    assert "Regie privé" not in names and names["Algemeen"]["unread"] == 1 and names["Omroep"]["urgent_unread"] == 1 and names["Omroep"]["can_post"] is False
    assert requests.get(f"{API}/channels/{priv['id']}/messages", headers=h).status_code == 403
    assert requests.post(f"{API}/channels/{ann['id']}/messages", json={"text": "nope"}, headers=h).status_code == 403
    assert requests.post(f"{API}/channels/{grp['id']}/messages", json={"text": "Ja", "priority": "normal"}, headers=h).status_code == 200
    requests.post(f"{API}/channels/{grp['id']}/read", headers=h)
    m = next(x for x in S.get(f"{API}/channels/{grp['id']}/messages").json() if x["id"] == msg["id"])
    assert u["id"] in m["read_by"]
    assert code(S.post(f"{API}/channels/{grp['id']}/messages", json={"text": "x", "priority": "loud"})) == "ERR_0x1005"


def test_t20_push_to_talk_signalling_and_rights(prod):
    _, h = device(prod, "editor_lx", "LX op")
    ch = S.post(f"{API}/productions/{prod['id']}/channels", json={"name": "PTT", "kind": "group"}).json()
    ann = S.post(f"{API}/productions/{prod['id']}/channels", json={"name": "PTT omroep", "kind": "announce"}).json()
    a, b = f"peer-{uuid.uuid4().hex[:10]}", f"peer-{uuid.uuid4().hex[:10]}"
    S.post(f"{API}/channels/{ch['id']}/ptt", json={"peer_id": a, "type": "join"})
    r = requests.post(f"{API}/channels/{ch['id']}/ptt", json={"peer_id": b, "type": "join"}, headers=h).json()
    assert [p["peer_id"] for p in r["peers"]] == [a]
    S.post(f"{API}/channels/{ch['id']}/ptt", json={"peer_id": a, "type": "offer", "to": b, "data": {"sdp": "v=0"}})
    S.post(f"{API}/channels/{ch['id']}/ptt", json={"peer_id": a, "type": "talk"})
    got = requests.get(f"{API}/channels/{ch['id']}/ptt/{b}", headers=h).json()
    assert [s["type"] for s in got["signals"]] == ["offer", "talk"] and got["peers"][0]["talking"] is True
    assert code(requests.get(f"{API}/channels/{ch['id']}/ptt/{a}", headers=h)) == "ERR_0x1057"  # cannot read another user's peer inbox
    requests.post(f"{API}/channels/{ann['id']}/ptt", json={"peer_id": b, "type": "join"}, headers=h)
    assert requests.post(f"{API}/channels/{ann['id']}/ptt", json={"peer_id": b, "type": "talk"}, headers=h).status_code == 403  # listen-only
    S.post(f"{API}/channels/{ch['id']}/ptt", json={"peer_id": a, "type": "leave"})


def test_t20_audio_outage_has_no_effect_on_showcalling(prod):
    ch = S.post(f"{API}/productions/{prod['id']}/channels", json={"name": "Storing", "kind": "group"}).json()
    mk = S.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": prod["script"]["id"], "category_id": prod["cats"]["LX"]["id"], "title": "x",
                                      "anchor": {"type": "unplaced"}}).json()
    s = S.post(f"{API}/productions/{prod['id']}/sessions", json={"name": "Storing", "mode": "rehearsal"}).json()
    try:
        assert S.post(f"{API}/intercom/state", json={"enabled": False}).json()["enabled"] is False
        assert code(S.post(f"{API}/channels/{ch['id']}/ptt", json={"peer_id": "peer-12345678", "type": "join"})) == "ERR_0x1057"
        for a in ("standby", "go"):
            r = S.post(f"{API}/sessions/{s['id']}/actions", json={"operation_id": f"op-{uuid.uuid4().hex}", "action": a, "mark_ids": [mk["id"]]})
            assert r.status_code == 200, r.text
        assert S.post(f"{API}/channels/{ch['id']}/messages", json={"text": "chat werkt nog"}).status_code == 200
    finally:
        S.post(f"{API}/intercom/state", json={"enabled": True})
        S.post(f"{API}/sessions/{s['id']}/end")
    assert "showlive" not in open(ROOT + "/backend/intercom.py").read()


# ---------- T23 ----------
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000" "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")


def test_t23_branding_terminology_logo(prod):
    r = S.put(f"{API}/productions/{prod['id']}/branding", json={"preset": "stage", "accent": "#ff6a00", "export_header": "PWL",
                                                              "terminology": {"nl": {"Mark": "Cue"}, "de": {"Mark": "Einsatz"}}, "default_lang": "de"})
    assert r.status_code == 200 and r.json()["terminology"]["de"]["Mark"] == "Einsatz"
    assert code(S.put(f"{API}/productions/{prod['id']}/branding", json={"preset": "neon"})) == "ERR_0x1005"
    assert code(S.put(f"{API}/productions/{prod['id']}/branding", json={"terminology": {"es": {"Mark": "x"}}})) == "ERR_0x1005"
    assert S.post(f"{API}/productions/{prod['id']}/branding/logo", files={"file": ("l.png", PNG, "image/png")}).json()["logo"] is True
    assert S.get(f"{API}/productions/{prod['id']}/branding/logo").content == PNG
    svg = b'<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    assert code(S.post(f"{API}/productions/{prod['id']}/branding/logo", files={"file": ("l.svg", svg, "image/svg+xml")})) == "ERR_0x1002"
    _, h = device(prod, "editor_lx", "DE op")
    assert requests.put(f"{API}/me/prefs", json={"lang": "de"}, headers=h).json()["lang"] == "de"
    assert requests.get(f"{API}/me/prefs", headers=h).json()["lang"] == "de"
    assert requests.put(f"{API}/productions/{prod['id']}/branding", json={"preset": "pwl"}, headers=h).status_code == 403


def test_t23_status_codes_stable_in_every_language(prod):
    for lang in ("nl", "en", "fr", "de"):
        r = S.get(f"{API}/sessions/does-not-exist", headers={"Accept-Language": lang})
        assert r.status_code == 404 and code(r) == "ERR_0x1001"
    s = S.post(f"{API}/productions/{prod['id']}/sessions", json={"name": "codes", "mode": "practice"}).json()
    assert {x["state"] for x in s["marks"]} <= {"pending"}
    S.post(f"{API}/sessions/{s['id']}/end")


def test_t23_dictionaries_complete_and_safe():
    if not shutil.which("node") or not os.path.exists(ROOT + "/frontend/scripts/check-i18n.mjs"):
        pytest.skip("node/frontend not available")
    r = subprocess.run(["node", "scripts/check-i18n.mjs"], cwd=ROOT + "/frontend", capture_output=True, text=True, timeout=60)
    assert r.returncode == 0, r.stdout + r.stderr
