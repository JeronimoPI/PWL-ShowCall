# Gate-2 acceptance tests T03 T04 T05 T15 T21 (collaboration, ACL, versions, mobile sync, security).
#   python -m pytest tests/test_collab.py                                       (preview/Mongo host)
#   SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_collab.py    (desktop/SQLite host on loopback)
from tests._paths import ROOT
import asyncio
import json
import os
import time
import uuid
import pytest
import requests
import websockets

BASE = (os.environ.get("SSM_API_BASE") or "").rstrip("/")
if not BASE:
    BASE = next(line.split("=", 1)[1].strip() for line in open(ROOT + "/frontend/.env") if line.startswith("REACT_APP_BACKEND_URL="))
API = f"{BASE}/api"
FIX = ROOT + "/tests/fixtures"
S = requests.Session()


def code(r):
    d = r.json().get("detail")
    return d.get("code") if isinstance(d, dict) else d


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


def op():
    return f"op-{uuid.uuid4()}"


@pytest.fixture(scope="module")
def prod():
    p = S.post(f"{API}/productions", json={"name": "TEST_gate2"}).json()
    yield p
    S.delete(f"{API}/productions/{p['id']}")


@pytest.fixture(scope="module")
def cats(prod):
    return {c["prefix"]: c for c in S.get(f"{API}/productions/{prod['id']}/categories").json()}


@pytest.fixture(scope="module")
def roles(prod):
    return {r["key"]: r for r in S.get(f"{API}/productions/{prod['id']}/roles").json()}


@pytest.fixture(scope="module")
def script(prod):
    with open(f"{FIX}/version_v1.txt", "rb") as f:
        r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("v1.txt", f, "text/plain")})
    assert r.status_code == 200, r.text
    return S.get(f"{API}/scripts/{r.json()['id']}").json()


def pair(prod, roles, role_key, name, guest=False):
    u = S.post(f"{API}/users", json={"name": f"{name} {uuid.uuid4().hex[:4]}"}).json()
    assert S.put(f"{API}/productions/{prod['id']}/members/{u['id']}", json={"role_id": roles[role_key]["id"]}).status_code == 200
    code_ = S.post(f"{API}/productions/{prod['id']}/pairings", json={"user_id": u["id"], "guest": guest}).json()["code"]
    r = requests.post(f"{API}/pairing/redeem", json={"code": code_, "device_name": f"{name} tablet", "profile": "tablet"})
    assert r.status_code == 200, r.text
    return {**r.json(), "code": code_}


@pytest.fixture(scope="module")
def video(prod, roles):
    return pair(prod, roles, "editor_vid", "Video")


@pytest.fixture(scope="module")
def light(prod, roles):
    return pair(prod, roles, "editor_lx", "Licht")


def mk(prod, script, cat, title, block=1, start=0, end=5):
    b = script["blocks"][block]
    r = S.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": script["id"], "category_id": cat["id"], "title": title,
                                     "anchor": {"type": "text", "block_id": b["id"], "start": start, "end": end}})
    assert r.status_code == 200, r.text
    return r.json()


# ---------- T04 / F04 ----------
def test_t04_video_editor_cannot_delete_light_mark(prod, cats, script, video):
    m = mk(prod, script, cats["LX"], "LX van licht", 1, 0, 8)
    before = S.get(f"{API}/productions/{prod['id']}/marks").json()
    r = requests.delete(f"{API}/marks/{m['id']}", headers=H(video["token"]))
    assert r.status_code == 403 and code(r) == "ERR_0x1022"
    r = requests.patch(f"{API}/marks/{m['id']}", json={"title": "hack"}, headers=H(video["token"]))
    assert r.status_code == 403
    assert S.get(f"{API}/productions/{prod['id']}/marks").json() == before
    audit = S.get(f"{API}/productions/{prod['id']}/audit").json()
    assert any(a["action"] == "denied" and a["entity"] == "delete" for a in audit)


def test_t04_video_editor_can_edit_video_and_read_light(prod, cats, script, video):
    v = requests.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": script["id"], "category_id": cats["VID"]["id"], "title": "clip"},
                      headers=H(video["token"]))
    assert v.status_code == 200, v.text
    assert requests.delete(f"{API}/marks/{v.json()['id']}", headers=H(video["token"])).status_code == 200
    ms = requests.get(f"{API}/productions/{prod['id']}/marks", headers=H(video["token"])).json()
    assert any(m["category_id"] == cats["LX"]["id"] for m in ms)


def test_t04_override_hides_category_and_deny_by_default(prod, cats, roles, script, video):
    me = requests.get(f"{API}/auth/me", headers=H(video["token"])).json()
    uid = me["principal"]["user_id"]
    S.put(f"{API}/productions/{prod['id']}/members/{uid}", json={"role_id": roles["editor_vid"]["id"],
                                                                 "overrides": [{"category_id": cats["SND"]["id"], "action": "read", "effect": "deny"}]})
    snd = mk(prod, script, cats["SND"], "audio cue")
    att = S.post(f"{API}/attachments", files={"file": ("plot.txt", b"secret audio plot " + uuid.uuid4().bytes, "text/plain")}).json()
    S.patch(f"{API}/marks/{snd['id']}", json={"fields": {"plot": att["sha256"]}})
    assert requests.get(f"{API}/attachments/{att['sha256']}", headers=H(video["token"])).status_code == 403  # no blob leak
    assert S.get(f"{API}/attachments/{att['sha256']}").status_code == 200
    ms = requests.get(f"{API}/productions/{prod['id']}/marks", headers=H(video["token"])).json()
    assert not any(m["category_id"] == cats["SND"]["id"] for m in ms)
    cs = requests.get(f"{API}/productions/{prod['id']}/categories", headers=H(video["token"])).json()
    assert cats["SND"]["id"] not in {c["id"] for c in cs}
    # owner-only routes are denied by default for devices
    assert requests.delete(f"{API}/productions/{prod['id']}", headers=H(video["token"])).status_code == 403
    assert requests.post(f"{API}/productions/{prod['id']}/backups", headers=H(video["token"])).status_code == 403
    assert requests.get(f"{API}/productions/{prod['id']}/members", headers=H(video["token"])).status_code == 403
    r = requests.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "csv"}, headers=H(video["token"]))
    assert r.status_code == 403  # editor role has no export right
    S.put(f"{API}/productions/{prod['id']}/members/{uid}", json={"role_id": roles["editor_vid"]["id"],
                                                                 "overrides": [{"category_id": cats["SND"]["id"], "action": "read", "effect": "deny"},
                                                                               {"category_id": "*", "action": "export", "effect": "allow"}]})
    r = requests.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "csv"}, headers=H(video["token"]))
    assert r.status_code == 200 and "audio cue" not in r.text


def test_t04_other_production_invisible(video):
    other = S.post(f"{API}/productions", json={"name": "TEST_gate2_other"}).json()
    try:
        ps = requests.get(f"{API}/productions", headers=H(video["token"])).json()
        assert other["id"] not in {p["id"] for p in ps}
        assert requests.get(f"{API}/productions/{other['id']}/marks", headers=H(video["token"])).status_code == 403
    finally:
        S.delete(f"{API}/productions/{other['id']}")


# ---------- T03 / F03 ----------
def test_t03_two_offline_clients_conflict_no_silent_overwrite(prod, cats, script, light):
    m = mk(prod, script, cats["LX"], "basis", 2, 0, 4)
    rev = m["revision"]
    a = {"operation_id": op(), "kind": "mark.update", "target_id": m["id"], "expected_revision": rev, "payload": {"title": "client A"}}
    b = {"operation_id": op(), "kind": "mark.update", "target_id": m["id"], "expected_revision": rev, "payload": {"title": "client B"}}
    ra = requests.post(f"{API}/productions/{prod['id']}/commands", json=a, headers=H(light["token"])).json()
    rb = S.post(f"{API}/productions/{prod['id']}/commands", json=b).json()
    assert ra["status"] == "applied" and ra["mark"]["title"] == "client A"
    assert rb["status"] == "conflict" and rb["server"]["title"] == "client A" and rb["local"]["title"] == "client B"
    assert S.get(f"{API}/productions/{prod['id']}/marks").json() and \
        next(x for x in S.get(f"{API}/productions/{prod['id']}/marks").json() if x["id"] == m["id"])["title"] == "client A"
    # replay of the same operation is idempotent (reconnect resends the outbox)
    again = requests.post(f"{API}/productions/{prod['id']}/commands", json=a, headers=H(light["token"])).json()
    assert again["replayed"] and again["status"] == "applied"
    cur = next(x for x in S.get(f"{API}/productions/{prod['id']}/marks").json() if x["id"] == m["id"])
    assert cur["revision"] == rev + 1
    # explicit resolution: client B keeps its version by re-sending against the server revision
    rb2 = S.post(f"{API}/productions/{prod['id']}/commands", json={**b, "operation_id": op(), "expected_revision": rb["server"]["revision"]}).json()
    assert rb2["status"] == "applied" and rb2["mark"]["title"] == "client B"


def test_t03_delete_vs_edit_and_audit(prod, cats, script, light):
    m = mk(prod, script, cats["LX"], "weg", 3, 0, 4)
    S.delete(f"{API}/marks/{m['id']}")
    r = requests.post(f"{API}/productions/{prod['id']}/commands", headers=H(light["token"]),
                      json={"operation_id": op(), "kind": "mark.update", "target_id": m["id"], "expected_revision": 1, "payload": {"title": "x"}}).json()
    assert r["status"] == "conflict" and r["reason"] == "deleted"
    aud = S.get(f"{API}/productions/{prod['id']}/audit").json()
    assert any(a.get("device_id") == light["device"]["id"] and a.get("operation_id") for a in aud)


def test_t03_events_after_seq_and_live_go_never_queued(prod, cats, script, light):
    first = requests.get(f"{API}/productions/{prod['id']}/events", params={"after": 0}, headers=H(light["token"])).json()
    seqs = [e["seq"] for e in first["events"]]
    assert seqs == sorted(seqs) and len(set(seqs)) == len(seqs)
    last = first["last_seq"]
    mk(prod, script, cats["LX"], "nieuw", 4, 0, 3)
    nxt = requests.get(f"{API}/productions/{prod['id']}/events", params={"after": last}, headers=H(light["token"])).json()
    assert nxt["events"] and all(e["seq"] > last for e in nxt["events"]) and nxt["events"][0]["entity"] == "mark"
    for kind in ("session.go", "go", "show.go"):
        r = requests.post(f"{API}/productions/{prod['id']}/commands", headers=H(light["token"]),
                          json={"operation_id": op(), "kind": kind, "payload": {}})
        assert r.status_code == 422 and code(r) == "ERR_0x1024"


def test_t03_websocket_live_event(prod, cats, script, light):
    wsurl = API.replace("https://", "wss://").replace("http://", "ws://") + f"/productions/{prod['id']}/ws?token={light['token']}&after=999999999"

    async def run():
        async with websockets.connect(wsurl, open_timeout=15) as ws:
            while json.loads(await asyncio.wait_for(ws.recv(), 10))["action"] != "ready":
                pass
            m = await asyncio.to_thread(mk, prod, script, cats["LX"], "live", 5, 0, 3)
            while True:
                ev = json.loads(await asyncio.wait_for(ws.recv(), 10))
                if ev.get("entity_id") == m["id"]:
                    return ev
    ev = asyncio.run(run())
    assert ev["action"] == "create" and ev["category_id"] == cats["LX"]["id"]


def _subs(prod):
    r = S.get(f"{API}/productions/{prod['id']}/ws-subscribers")
    return r.json()["count"] if r.status_code == 200 else None  # hook only on test hosts (SSM_TEST_HOOKS=1)


def _wait_subs(prod, want):
    t0 = time.monotonic()
    while time.monotonic() - t0 < 5:
        if _subs(prod) in (None, want):
            return True
        time.sleep(0.1)
    return False


def test_websocket_normal_and_abrupt_disconnect_release_the_subscriber(prod, cats, script):
    wsurl = API.replace("https://", "wss://").replace("http://", "ws://") + f"/productions/{prod['id']}/ws?after=999999999"
    base = _subs(prod) or 0

    async def ready(ws):
        while json.loads(await asyncio.wait_for(ws.recv(), 10))["action"] != "ready":
            pass

    async def normal():
        async with websockets.connect(wsurl, open_timeout=15) as ws:
            await ready(ws)
            assert _subs(prod) in (None, base + 1)
        # close frame sent; the server must release it without waiting for the next event or ping
    asyncio.run(normal())
    assert _wait_subs(prod, base)

    async def abrupt():
        ws = await websockets.connect(wsurl, open_timeout=15)
        await ready(ws)
        ws.transport.abort()  # no close frame: crashed client / pulled cable
    asyncio.run(abrupt())
    mk(prod, script, cats["LX"], "after-abort")  # server sends to nobody / handles the race without error
    assert _wait_subs(prod, base)
    assert S.get(f"{API}/productions/{prod['id']}/events", params={"tail": True}).status_code == 200  # host healthy


def test_websocket_reconnect_resumes_in_order_without_duplicates(prod, cats, script):
    ws_base = API.replace("https://", "wss://").replace("http://", "ws://") + f"/productions/{prod['id']}/ws"
    last = S.get(f"{API}/productions/{prod['id']}/events", params={"tail": True}).json()["last_seq"]

    async def collect(after, n):
        got = []
        async with websockets.connect(f"{ws_base}?after={after}", open_timeout=15) as ws:
            while len(got) < n:
                ev = json.loads(await asyncio.wait_for(ws.recv(), 10))
                if "seq" in ev:
                    got.append(ev)
        return got
    first = [mk(prod, script, cats["LX"], f"r{i}")["id"] for i in range(3)]
    a = asyncio.run(collect(last, 3))
    assert [e["entity_id"] for e in a] == first
    second = [mk(prod, script, cats["LX"], f"s{i}")["id"] for i in range(2)]
    b = asyncio.run(collect(a[-1]["seq"], 2))  # reconnect from the last seen seq
    assert [e["entity_id"] for e in b] == second
    seqs = [e["seq"] for e in a + b]
    assert seqs == sorted(seqs) and len(set(seqs)) == 5


# ---------- T05 / F05 ----------
def test_t05_version_transfer_review_and_rollback(prod, cats, script):
    blocks = {b["text"]: b for b in script["blocks"]}
    def anchor_on(text, quote):
        b = blocks[text]
        i = b["text"].index(quote)
        return {"type": "text", "block_id": b["id"], "start": i, "end": i + len(quote)}
    lines = list(blocks)
    moved = next(t for t in lines if "lantaarn" in t)
    gone = next(t for t in lines if "verdwijnt" in t)
    fuzzy = next(t for t in lines if "Opa" in t)
    def mark(title, a):
        return S.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": script["id"], "category_id": cats["CUR"]["id"], "title": title, "anchor": a}).json()
    m_moved = mark("moved", anchor_on(moved, "lantaarnpaal"))
    m_gone = mark("gone", anchor_on(gone, "verdwijnt"))
    m_fuzzy = mark("fuzzy", anchor_on(fuzzy, "Opa, waarom is het"))
    vs = S.get(f"{API}/scripts/{script['id']}/versions").json()
    assert len(vs["versions"]) == 1 and vs["versions"][0]["status"] == "active"
    v1 = vs["versions"][0]["id"]
    with open(f"{FIX}/version_v2.txt", "rb") as f:
        r = S.post(f"{API}/scripts/{script['id']}/versions", files={"file": ("v2.txt", f, "text/plain")}, data={"description": "Herschreven scène"})
    assert r.status_code == 200, r.text
    rev = r.json()
    by = {x["mark_id"]: x for x in rev["matches"]}
    assert by[m_moved["id"]]["final"] == "migrated"
    assert by[m_gone["id"]]["final"] == "orphan"
    assert by[m_fuzzy["id"]]["final"] == "review" and by[m_fuzzy["id"]]["method"] == "fuzzy"
    assert rev["report"]["CUR"]["orphan"] >= 1
    # source still active and unchanged until release
    assert S.get(f"{API}/scripts/{script['id']}").json()["sha256"] == script["sha256"]
    diff = S.get(f"{API}/versions/{rev['version']['id']}/diff").json()
    assert any(r_["op"] != "equal" for r_ in diff["rows"])
    # show lock blocks activation
    S.post(f"{API}/scripts/{script['id']}/show-lock", json={"locked": True})
    r = S.post(f"{API}/versions/{rev['version']['id']}/activate")
    assert r.status_code == 423 and code(r) == "ERR_0x1025"
    S.post(f"{API}/scripts/{script['id']}/show-lock", json={"locked": False})
    act = S.post(f"{API}/versions/{rev['version']['id']}/activate").json()
    assert act["ok"] and act["counts"]["orphan"] >= 1
    ms = {m["id"]: m for m in S.get(f"{API}/productions/{prod['id']}/marks").json()}
    assert m_gone["id"] in ms and ms[m_gone["id"]]["anchor_review"] == "orphan"  # never silently deleted
    assert ms[m_fuzzy["id"]]["anchor_review"] == "pending"
    new_s = S.get(f"{API}/scripts/{script['id']}").json()
    nb = {b["id"]: b["text"] for b in new_s["blocks"]}
    a = ms[m_moved["id"]]["anchor"]
    assert nb[a["block_id"]][a["start"]:a["end"]] == "lantaarnpaal"
    queue = S.get(f"{API}/scripts/{script['id']}/review-queue").json()
    assert {m_gone["id"], m_fuzzy["id"]} <= {m["id"] for m in queue}
    # rollback to v1 restores historic anchors and keeps the full history
    rb = S.post(f"{API}/versions/{v1}/activate").json()
    assert rb["ok"]
    vs = S.get(f"{API}/scripts/{script['id']}/versions").json()["versions"]
    assert len(vs) == 2 and {v["status"] for v in vs} == {"active", "superseded"}
    assert S.get(f"{API}/scripts/{script['id']}").json()["sha256"] == script["sha256"]
    ms = {m["id"]: m for m in S.get(f"{API}/productions/{prod['id']}/marks").json()}
    assert ms[m_gone["id"]]["anchor"]["quote"] == "verdwijnt" and not ms[m_gone["id"]].get("anchor_review")


def test_t05_review_decision_requires_approve(prod, script, video):
    with open(f"{FIX}/version_v2.txt", "rb") as f:
        rev = S.post(f"{API}/scripts/{script['id']}/versions", files={"file": ("v2b.txt", f, "text/plain")}).json()
    pending = [x for x in rev["matches"] if x["final"] == "review"]
    if pending:
        r = requests.post(f"{API}/versions/{rev['version']['id']}/review/{pending[0]['mark_id']}", json={"decision": "accept"}, headers=H(video["token"]))
        assert r.status_code == 403
        r = S.post(f"{API}/versions/{rev['version']['id']}/review/{pending[0]['mark_id']}", json={"decision": "accept"})
        assert r.json()["final"] == "migrated"
    assert requests.post(f"{API}/versions/{rev['version']['id']}/activate", headers=H(video["token"])).status_code == 403


# ---------- T21 / F21 ----------
def test_t21_pairing_single_use_and_revocation(prod, roles):
    dev = pair(prod, roles, "viewer", "Gast", guest=True)
    assert dev["device"]["guest"] and dev["device"]["expires_at"]
    r = requests.post(f"{API}/pairing/redeem", json={"code": dev["code"]})
    assert r.status_code == 401 and code(r) == "ERR_0x1023"
    assert requests.get(f"{API}/productions/{prod['id']}/marks", headers=H(dev["token"])).status_code == 200
    assert requests.post(f"{API}/marks", headers=H(dev["token"]), json={"production_id": prod["id"], "category_id": "x"}).status_code in (403, 404)
    S.post(f"{API}/devices/{dev['device']['id']}/revoke", params={"production_id": prod["id"]})
    r = requests.get(f"{API}/productions/{prod['id']}/marks", headers=H(dev["token"]))
    assert r.status_code == 401 and code(r) == "ERR_0x1020"
    assert requests.get(f"{API}/productions", headers=H("not-a-token")).status_code == 401


def test_t21_password_login_argon2(prod, roles):
    email = f"sm-{uuid.uuid4().hex[:6]}@pwl.test"
    u = S.post(f"{API}/users", json={"name": "SM", "email": email, "password": "Lichtjes-2027"}).json()
    assert "password_hash" not in u
    assert requests.post(f"{API}/auth/login", json={"email": email, "password": "fout"}).status_code == 401
    r = requests.post(f"{API}/auth/login", json={"email": email, "password": "Lichtjes-2027"})
    assert r.status_code == 200 and r.json()["token"]
    assert requests.get(f"{API}/productions", headers=H(r.json()["token"])).json() == []


def test_t21_heartbeat_status_visible(prod, light):
    requests.post(f"{API}/devices/me/heartbeat", json={"battery": 0.42, "online": True, "mode": "cues", "outbox": 2}, headers=H(light["token"]))
    devs = S.get(f"{API}/productions/{prod['id']}/devices").json()
    d = next(d for d in devs if d["id"] == light["device"]["id"])
    assert d["status"]["battery"] == 0.42 and "token_hash" not in d


def test_t03_queued_edit_requires_revision_and_legacy_marks_migrated(prod, cats, script, light):
    m = mk(prod, script, cats["LX"], "legacy", 6, 0, 3)
    r = requests.post(f"{API}/productions/{prod['id']}/commands", headers=H(light["token"]),
                      json={"operation_id": op(), "kind": "mark.update", "target_id": m["id"], "payload": {"title": "no rev"}}).json()
    assert r["status"] == "rejected" and r["code"] == "ERR_0x100C"
    assert all(x.get("revision") for x in S.get(f"{API}/productions/{prod['id']}/marks").json())
    sample = next(p for p in S.get(f"{API}/productions").json() if p.get("sample"))
    assert all(x.get("revision") for x in S.get(f"{API}/productions/{sample['id']}/marks").json())


def test_t05_fuzzy_candidate_snaps_to_word_boundaries():
    import os
    import sys
    sys.path.insert(0, ROOT + "/backend")
    os.environ.setdefault("DATA_DIR", "/tmp/ssm-test-data")
    os.environ.setdefault("STORE", "sqlite")
    from versions import match_anchor
    r = match_anchor({"type": "text", "quote": "Opa, waarom is het", "prefix": "LOTTE: ", "suffix": " hier"},
                     [{"id": "b1", "text": "LOTTE: Opaatje, waarom is het altijd zo donker hier?"}])
    assert r["status"] == "review" and r["found"] == "Opaatje, waarom is het"
