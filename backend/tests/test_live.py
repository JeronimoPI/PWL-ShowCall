# Gate-4 acceptance tests T07 (showcalling) and T08 (external communication) + disconnect, duplicate invocation and crash tests.
#   python -m pytest tests/test_live.py                                     (preview/Mongo host)
#   SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_live.py  (desktop/SQLite host)
import os
import socket
import struct
import threading
import time
import uuid
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer

import pytest
import requests

BASE = (os.environ.get("SSM_API_BASE") or "").rstrip("/")
if not BASE:
    BASE = next(line.split("=", 1)[1].strip() for line in open("/app/frontend/.env") if line.startswith("REACT_APP_BACKEND_URL="))
API = f"{BASE}/api"
S = requests.Session()


def code(r):
    d = r.json().get("detail")
    return d.get("code") if isinstance(d, dict) else d


def op():
    return f"op-{uuid.uuid4().hex}"


def act(sid, action, mids=(), **kw):
    return S.post(f"{API}/sessions/{sid}/actions", json={"operation_id": kw.pop("operation_id", op()), "action": action, "mark_ids": list(mids),
                                                        "issued_at": datetime.now(timezone.utc).isoformat(), **kw})


def view(sid):
    return S.get(f"{API}/sessions/{sid}").json()


def state(sid, mid):
    return next(x for x in view(sid)["marks"] if x["mark_id"] == mid)


@pytest.fixture(scope="module")
def prod():
    p = S.post(f"{API}/productions", json={"name": "TEST_gate4"}).json()
    yield p
    S.delete(f"{API}/productions/{p['id']}")


@pytest.fixture(scope="module")
def cats(prod):
    return {c["prefix"]: c for c in S.get(f"{API}/productions/{prod['id']}/categories").json()}


@pytest.fixture(scope="module")
def marks(prod, cats):
    with open("/app/tests/fixtures/version_v1.txt", "rb") as f:
        sid = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("v1.txt", f, "text/plain")}).json()["id"]
    script = S.get(f"{API}/scripts/{sid}").json()
    out = {}
    for i, (key, prefix) in enumerate([("lx1", "LX"), ("lx2", "LX"), ("snd", "SND"), ("mot", "MOT"), ("vid", "VID")]):
        b = script["blocks"][min(i + 1, len(script["blocks"]) - 1)]
        r = S.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": sid, "category_id": cats[prefix]["id"], "title": key,
                                         "anchor": {"type": "text", "block_id": b["id"], "start": 0, "end": 4}})
        assert r.status_code == 200, r.text
        out[key] = r.json()
    return out


@pytest.fixture
def session(prod, marks):
    created = []

    def make(mode="rehearsal", **kw):
        r = S.post(f"{API}/productions/{prod['id']}/sessions", json={"name": f"TEST {mode}", "mode": mode, **kw})
        assert r.status_code == 200, r.text
        created.append(r.json()["id"])
        return r.json()
    yield make
    for sid in created:
        S.post(f"{API}/sessions/{sid}/end")


@pytest.fixture
def mock(prod):
    made = []

    def make(behaviour="deliver", **kw):
        d = S.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": f"mock {behaviour}", "protocol": "mock", "behaviour": behaviour, **kw}).json()
        made.append(d["id"])
        return d
    yield make
    for did in made:
        S.delete(f"{API}/output-devices/{did}")


def mapping(prod, dev, mark, **kw):
    r = S.post(f"{API}/productions/{prod['id']}/output-maps", json={"device_id": dev["id"], "scope": "mark", "target_id": mark["id"], "address": "/cue/go", **kw})
    assert r.status_code == 200, r.text
    return r.json()


def arm(sid):
    r = S.post(f"{API}/sessions/{sid}/arm", json={"armed": True, "confirm": True})
    assert r.status_code == 200, r.text


# ---------- T07 ----------
def test_t07_standby_go_ack_complete_separately(session, marks):
    s = session("rehearsal")
    assert s["active_version_id"] and s["marks"][0]["revision"] >= 1 and s["authority_here"] and s["armed"] is False
    mid = marks["lx1"]["id"]
    assert code(act(s["id"], "go", [mid])) == "ERR_0x1041"  # GO requires STANDBY first
    for a, st in [("standby", "standby"), ("go", "called")]:
        assert act(s["id"], a, [mid]).status_code == 200
        assert state(s["id"], mid)["state"] == st
    act(s["id"], "ack", [mid], operator="LX desk")
    act(s["id"], "ack", [mid], operator="LX follow")
    x = state(s["id"], mid)
    assert x["state"] == "acknowledged" and [a["operator"] for a in x["acks"]] == ["LX desk", "LX follow"]
    act(s["id"], "complete", [mid])
    assert state(s["id"], mid)["state"] == "completed"
    evs = S.get(f"{API}/sessions/{s['id']}/events").json()
    seqs, els = [e["seq"] for e in evs], [e["elapsed_ms"] for e in evs]
    assert seqs == sorted(seqs) and len(set(seqs)) == len(seqs) and els == sorted(els)
    assert [e["action"] for e in evs if e["mark_id"] == mid] == ["standby", "go", "ack", "ack", "complete"]
    assert all(e["at"].endswith("+00:00") for e in evs)


def test_t07_multi_mark_skip_and_all_or_nothing(session, marks):
    s = session("rehearsal")
    a, b, c = marks["lx1"]["id"], marks["lx2"]["id"], marks["snd"]["id"]
    assert act(s["id"], "standby", [a, b]).status_code == 200
    act(s["id"], "go", [a])
    r = act(s["id"], "go", [a, b])  # a is already called → whole action rejected, b untouched
    assert code(r) == "ERR_0x1041" and state(s["id"], b)["state"] == "standby"
    act(s["id"], "skip", [c])
    assert state(s["id"], c)["state"] == "skipped"
    assert view(s["id"])["follow_mark_id"] == a


def test_t07_recall_is_explicit_with_new_event(session, marks, mock, prod):
    s = session("rehearsal")
    mid = marks["lx1"]["id"]
    act(s["id"], "standby", [mid]), act(s["id"], "go", [mid]), act(s["id"], "complete", [mid])
    assert code(act(s["id"], "recall", [mid])) == "ERR_0x1042"
    assert code(act(s["id"], "go", [mid])) == "ERR_0x1041"
    r = act(s["id"], "recall", [mid], confirm=True).json()
    assert r["results"][0]["invocation"] == 2 and r["results"][0]["state"] == "standby"
    evs = [e for e in S.get(f"{API}/sessions/{s['id']}/events").json() if e["action"] == "recall"]
    assert len(evs) == 1 and evs[0]["confirmed"] is True and evs[0]["invocation"] == 2
    first = state(s["id"], mid)["first_called_ms"]
    act(s["id"], "go", [mid])
    x = state(s["id"], mid)
    assert first is not None and x["first_called_ms"] == first and x["called_ms"] >= first  # deviation stays on the first call


def test_t07_practice_separate_and_show_lock(session, marks, prod, cats):
    sh = session("show")
    assert code(S.post(f"{API}/productions/{prod['id']}/sessions", json={"name": "x", "mode": "rehearsal"})) == "ERR_0x1044"
    pr = session("practice")
    assert pr["mode"] == "practice"
    act(pr["id"], "standby", [marks["lx1"]["id"]])
    assert state(sh["id"], marks["lx1"]["id"])["state"] == "pending"  # practice progress never touches the show
    assert code(S.patch(f"{API}/marks/{marks['lx2']['id']}", json={"title": "edit during show"})) == "ERR_0x1040"
    assert code(S.delete(f"{API}/marks/{marks['lx2']['id']}")) == "ERR_0x1040"
    assert code(S.post(f"{API}/sessions/{pr['id']}/arm", json={"armed": True, "confirm": True})) == "ERR_0x1046"
    assert S.get(f"{API}/scripts/{sh['script_id']}").json().get("show_locked") is True
    S.post(f"{API}/sessions/{sh['id']}/end")
    assert S.patch(f"{API}/marks/{marks['lx2']['id']}", json={"title": "lx2"}).status_code == 200
    assert S.get(f"{API}/scripts/{sh['script_id']}").json().get("show_locked") is False
    rep = S.get(f"{API}/sessions/{pr['id']}/report").json()
    assert rep["practice"] is True and rep["session"]["mode"] == "practice"


def test_t07_snapshot_keeps_revision_and_timer_separate(session, marks):
    s = session("rehearsal")
    before = next(x for x in s["marks"] if x["mark_id"] == marks["vid"]["id"])
    S.patch(f"{API}/marks/{marks['vid']['id']}", json={"title": "changed after start"})
    after = state(s["id"], marks["vid"]["id"])
    assert after["snapshot"]["title"] == before["snapshot"]["title"] == "vid" and after["revision"] == before["revision"]
    act(s["id"], "timer_start")
    time.sleep(0.3)
    r = act(s["id"], "timer_pause").json()
    assert 200 <= r["timer_ms"] < 5000
    tc = act(s["id"], "timecode", value="10:00:00:00").json()
    assert tc["timecode"] == {"source": "manual", "value": "10:00:00:00"}
    v = view(s["id"])
    assert v["timer_ms"] == r["timer_ms"] and v["elapsed_ms"] >= v["timer_ms"]


# ---------- T08 ----------
def test_t08_mock_adapter_receives_exactly_one_action(session, marks, mock, prod):
    d = mock("deliver")
    mapping(prod, d, marks["lx1"], args=[1, 2.5, "go"])
    s = session("rehearsal")
    arm(s["id"])
    mid = marks["lx1"]["id"]
    act(s["id"], "standby", [mid])
    o = op()
    r1 = act(s["id"], "go", [mid], operation_id=o).json()
    r2 = act(s["id"], "go", [mid], operation_id=o).json()  # duplicate invocation (double tap / resend)
    assert r2.get("replayed") is True and r2["results"] == r1["results"]
    assert code(act(s["id"], "go", [mid])) == "ERR_0x1041"  # second GO with new id is also refused
    inbox = S.get(f"{API}/output-devices/{d['id']}/inbox").json()
    assert len([x for x in inbox if s["id"] in x["dispatch_id"]]) == 1
    ds = view(s["id"])["dispatches"]
    assert len(ds) == 1 and ds[0]["status"] == "delivered" and ds[0]["feedback"] == "ack"


def test_t08_disarmed_blocked_and_global_block(session, marks, mock, prod):
    d = mock("deliver")
    mapping(prod, d, marks["lx2"])
    s = session("rehearsal")
    act(s["id"], "standby", [marks["lx2"]["id"]]), act(s["id"], "go", [marks["lx2"]["id"]])
    ds = view(s["id"])["dispatches"]
    assert ds[0]["status"] == "blocked" and "disarmed" in ds[0]["detail"]
    assert not [x for x in S.get(f"{API}/output-devices/{d['id']}/inbox").json() if s["id"] in x["dispatch_id"]]
    S.post(f"{API}/productions/{prod['id']}/outputs-block", json={"blocked": True})
    try:
        assert code(S.post(f"{API}/sessions/{s['id']}/arm", json={"armed": True, "confirm": True})) == "ERR_0x1046"
    finally:
        S.post(f"{API}/productions/{prod['id']}/outputs-block", json={"blocked": False})
    assert code(S.post(f"{API}/sessions/{s['id']}/arm", json={"armed": True})) == "ERR_0x1042"


def test_t08_disconnect_and_reconnect_never_replay(session, marks, mock, prod):
    d = mock("deliver")
    mapping(prod, d, marks["snd"])
    s = session("rehearsal")
    arm(s["id"])
    mid = marks["snd"]["id"]
    S.post(f"{API}/output-devices/{d['id']}/disconnect")
    act(s["id"], "standby", [mid]), act(s["id"], "go", [mid])
    x = state(s["id"], mid)
    assert x["state"] == "failed" and view(s["id"])["dispatches"][0]["status"] == "failed"
    S.post(f"{API}/output-devices/{d['id']}/connect")
    time.sleep(0.5)
    assert S.get(f"{API}/output-devices/{d['id']}/inbox").json() == []  # nothing queued, nothing replayed after reconnect
    act(s["id"], "recall", [mid], confirm=True), act(s["id"], "go", [mid])
    inbox = S.get(f"{API}/output-devices/{d['id']}/inbox").json()
    assert len(inbox) == 1 and inbox[0]["dispatch_id"].endswith(f":{mid}:2:" + inbox[0]["dispatch_id"].split(":")[-1])


def test_t08_unknown_delivery_visible_and_verified(session, marks, mock, prod):
    d = mock("timeout", timeout_ms=300)
    mapping(prod, d, marks["vid"])
    s = session("rehearsal")
    arm(s["id"])
    mid = marks["vid"]["id"]
    act(s["id"], "standby", [mid]), act(s["id"], "go", [mid])
    assert state(s["id"], mid)["state"] == "unknown"
    rep = S.get(f"{API}/sessions/{s['id']}/report").json()
    assert rep["unknown_deliveries"] and rep["counts"].get("unknown") == 1
    assert code(act(s["id"], "verify", [mid])) == "ERR_0x1005"
    act(s["id"], "verify", [mid], outcome="completed")
    assert state(s["id"], mid)["state"] == "completed"
    rep = S.get(f"{API}/sessions/{s['id']}/report").json()
    assert rep["unknown_open"] == 0 and rep["unknown_deliveries"][0]["resolved"] is True
    csv = S.get(f"{API}/sessions/{s['id']}/report", params={"fmt": "csv"})
    assert csv.status_code == 200 and "deviation_ms" in csv.text


def test_t08_stale_reconnect_action_rejected(session, marks):
    s = session("rehearsal")
    old = (datetime.now(timezone.utc) - timedelta(seconds=60)).isoformat()
    r = S.post(f"{API}/sessions/{s['id']}/actions", json={"operation_id": op(), "action": "standby", "mark_ids": [marks["lx1"]["id"]], "issued_at": old})
    assert code(r) == "ERR_0x1043" and state(s["id"], marks["lx1"]["id"])["state"] == "pending"
    assert S.post(f"{API}/productions/{s['production_id']}/commands", json={"operation_id": op(), "kind": "live.go"}).json()["detail"]["code"] == "ERR_0x1024"


def test_t08_no_safety_critical_output(prod, marks, mock, cats):
    d = mock("deliver")
    r = S.post(f"{API}/productions/{prod['id']}/output-maps", json={"device_id": d["id"], "scope": "mark", "target_id": marks["mot"]["id"], "address": "/x"})
    assert code(r) == "ERR_0x1045"
    r = S.post(f"{API}/productions/{prod['id']}/output-maps", json={"device_id": d["id"], "scope": "category", "target_id": cats["SFX"]["id"], "address": "/x"})
    assert code(r) == "ERR_0x1045"
    assert code(S.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": "dmx", "protocol": "artnet", "host": "10.0.0.5", "port": 6454})) == "ERR_0x1048"
    assert code(S.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": "web", "protocol": "http", "host": "8.8.8.8", "port": 80})) == "ERR_0x1046"
    assert code(S.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": "dns", "protocol": "tcp", "host": "example.org", "port": 80})) == "ERR_0x1046"


def test_t08_operator_device_can_ack_but_not_go(session, marks, prod):
    roles = {r["key"]: r for r in S.get(f"{API}/productions/{prod['id']}/roles").json()}
    u = S.post(f"{API}/users", json={"name": f"LX op {uuid.uuid4().hex[:4]}"}).json()
    S.put(f"{API}/productions/{prod['id']}/members/{u['id']}", json={"role_id": roles["editor_lx"]["id"]})
    c = S.post(f"{API}/productions/{prod['id']}/pairings", json={"user_id": u["id"]}).json()["code"]
    tok = requests.post(f"{API}/pairing/redeem", json={"code": c}).json()["token"]
    h = {"Authorization": f"Bearer {tok}"}
    s = session("rehearsal")
    mid = marks["lx1"]["id"]
    act(s["id"], "standby", [mid]), act(s["id"], "go", [mid])
    body = {"action": "go", "mark_ids": [marks["lx2"]["id"]]}
    assert requests.post(f"{API}/sessions/{s['id']}/actions", json={"operation_id": op(), **body}, headers=h).status_code == 403
    r = requests.post(f"{API}/sessions/{s['id']}/actions", json={"operation_id": op(), "action": "ack", "mark_ids": [mid], "operator": "LX desk"}, headers=h)
    assert r.status_code == 200, r.text
    tv = requests.get(f"{API}/sessions/{s['id']}", headers=h).json()
    assert next(x for x in tv["marks"] if x["mark_id"] == mid)["acks"][0]["operator"] == "LX desk"
    assert requests.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": "x", "protocol": "mock"}, headers=h).status_code == 403


# ---------- real protocols, validated against loopback receivers only ----------
def _udp_receiver():
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    sock.bind(("127.0.0.1", 0))
    sock.settimeout(3)
    return sock


def test_protocol_osc_and_udp_loopback(session, marks, prod):
    for proto in ("osc", "udp"):
        rx = _udp_receiver()
        d = S.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": proto, "protocol": proto, "host": "127.0.0.1", "port": rx.getsockname()[1]}).json()
        mp = mapping(prod, d, marks["lx1"], address="/eos/cue/1/fire" if proto == "osc" else "", payload="" if proto == "osc" else "GO 1", args=[7, 0.5, "x"])
        s = session("rehearsal")
        arm(s["id"])
        act(s["id"], "standby", [marks["lx1"]["id"]]), act(s["id"], "go", [marks["lx1"]["id"]])
        data = rx.recv(2048)
        if proto == "osc":
            assert data.startswith(b"/eos/cue/1/fire\0") and b",ifs\0" in data and struct.pack(">i", 7) in data
        else:
            assert data == b"GO 1"
        assert view(s["id"])["dispatches"][0]["status"] == "sent"
        S.post(f"{API}/sessions/{s['id']}/end")
        S.delete(f"{API}/output-maps/{mp['id']}"), S.delete(f"{API}/output-devices/{d['id']}")
        rx.close()


def test_protocol_tcp_and_http_loopback(session, marks, prod):
    got = []
    srv = socket.socket()
    srv.bind(("127.0.0.1", 0))
    srv.listen(1)

    def tcp():
        c, _ = srv.accept()
        got.append(c.recv(1024))
        c.sendall(b"OK\n")
        c.close()
    threading.Thread(target=tcp, daemon=True).start()

    class H(BaseHTTPRequestHandler):
        def do_POST(self):
            got.append((self.path, self.headers.get("X-SSM-Dispatch"), self.rfile.read(int(self.headers["Content-Length"]))))
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"fired")

        def log_message(self, *a):
            pass
    hs = HTTPServer(("127.0.0.1", 0), H)
    threading.Thread(target=hs.handle_request, daemon=True).start()
    devs = [S.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": "tcp", "protocol": "tcp", "host": "127.0.0.1", "port": srv.getsockname()[1]}).json(),
            S.post(f"{API}/productions/{prod['id']}/output-devices", json={"name": "http", "protocol": "http", "host": "127.0.0.1", "port": hs.server_address[1]}).json()]
    mapping(prod, devs[0], marks["lx2"], address="", payload="GO 2")
    mapping(prod, devs[1], marks["lx2"], address="/api/go", payload="cue=2")
    s = session("rehearsal")
    arm(s["id"])
    act(s["id"], "standby", [marks["lx2"]["id"]]), act(s["id"], "go", [marks["lx2"]["id"]])
    time.sleep(0.3)
    assert got[0] == b"GO 2\n"
    path, dispatch, body = got[1]
    assert path == "/api/go" and body == b"cue=2" and dispatch.startswith(s["id"])
    ds = {d["protocol"]: d for d in view(s["id"])["dispatches"]}
    assert ds["tcp"]["status"] == "delivered" and ds["tcp"]["feedback"] == "OK" and ds["http"]["status"] == "delivered"
    for d in devs:
        S.delete(f"{API}/output-devices/{d['id']}")
    srv.close()


# ---------- crash during send (SQLite desktop host, killed and restarted) ----------
def test_crash_during_delayed_send_becomes_unknown_not_replayed(tmp_path):
    import signal
    from tests.test_cross_host import _start, free_port
    port = free_port()
    u = f"http://127.0.0.1:{port}/api"
    p = _start(tmp_path, port)
    try:
        pid = next(x for x in requests.get(f"{u}/productions").json() if x["sample"])["id"]
        mk = next(m for m in requests.get(f"{u}/productions/{pid}/marks").json() if m["display"].startswith("LX"))
        d = requests.post(f"{u}/productions/{pid}/output-devices", json={"name": "mock", "protocol": "mock"}).json()
        requests.post(f"{u}/productions/{pid}/output-maps", json={"device_id": d["id"], "scope": "mark", "target_id": mk["id"], "address": "/go", "delay_ms": 4000})
        s = requests.post(f"{u}/productions/{pid}/sessions", json={"name": "crash", "mode": "show"}).json()
        requests.post(f"{u}/sessions/{s['id']}/arm", json={"armed": True, "confirm": True})
        for a in ("standby", "go"):
            requests.post(f"{u}/sessions/{s['id']}/actions", json={"operation_id": op(), "action": a, "mark_ids": [mk["id"]]})
        assert requests.get(f"{u}/sessions/{s['id']}").json()["dispatches"][0]["status"] == "scheduled"
        p.send_signal(signal.SIGKILL)
        p.wait()
        p = _start(tmp_path, port)
        v = requests.get(f"{u}/sessions/{s['id']}").json()
        assert v["dispatches"][0]["status"] == "unknown" and "not replayed" in v["dispatches"][0]["detail"]
        assert v["armed"] is False and v["authority_here"] is False and v["state"] == "running"
        time.sleep(4.5)
        assert requests.get(f"{u}/output-devices/{d['id']}/inbox").json() == []
        assert requests.patch(f"{u}/marks/{mk['id']}", json={"title": "x"}).json()["detail"]["code"] == "ERR_0x1040"  # show lock survives restart
    finally:
        p.terminate()
