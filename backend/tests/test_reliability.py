# Gate-6 acceptance T16 (redundancy) and T22 (distribution/updates) + operational tests, on real SQLite host processes.
#   python -m pytest tests/test_reliability.py -n 0
from tests._paths import ROOT
import base64
import json
import random
import shutil
import sqlite3
import time
import uuid
from pathlib import Path

import pytest
import requests
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from tests.test_cross_host import _start, free_port

KEY = Ed25519PrivateKey.from_private_bytes(bytes.fromhex(Path(ROOT + "/tests/fixtures/dev_release_key.hex").read_text().strip()))
SECRET = "cluster-test-secret"


def code(r):
    d = r.json().get("detail")
    return d.get("code") if isinstance(d, dict) else d


class Node:
    def __init__(self, tmp, name):
        self.dir = tmp / name
        self.dir.mkdir()
        self.port = free_port()
        self.url = f"http://127.0.0.1:{self.port}"
        self.api = f"{self.url}/api"
        self.p = _start(self.dir, self.port)

    def kill(self):
        self.p.kill()
        self.p.wait()

    def restart(self):
        self.p = _start(self.dir, self.port)

    def get(self, path, **kw):
        return requests.get(f"{self.api}{path}", **kw)

    def post(self, path, **kw):
        return requests.post(f"{self.api}{path}", **kw)

    def put(self, path, **kw):
        return requests.put(f"{self.api}{path}", **kw)


@pytest.fixture
def pair(tmp_path):
    a, b = Node(tmp_path, "a"), Node(tmp_path, "b")
    a.put("/cluster", json={"role": "primary", "peer_url": b.url, "secret": SECRET})
    b.put("/cluster", json={"role": "standby", "peer_url": a.url, "secret": SECRET})
    yield a, b
    for n in (a, b):
        n.p.terminate()


def authorities(*nodes):
    return [n for n in nodes if n.p.poll() is None and n.get("/cluster").json()["output_block"] is None]


def sample(n):
    return next(x for x in n.get("/productions").json() if x["sample"])["id"]


# ---------- T16 ----------
def test_t16_replication_checksum_and_manual_takeover_with_fencing(pair):
    a, b = pair
    assert [n.url for n in authorities(a, b)] == [a.url]
    pid = sample(a)
    a.post("/marks", json={"production_id": pid, "script_id": a.get(f"/productions/{pid}/scripts").json()[0]["id"],
                           "category_id": a.get(f"/productions/{pid}/categories").json()[0]["id"], "title": "REPLICATED", "anchor": {"type": "unplaced"}})
    r = b.post("/cluster/sync").json()
    assert r["ok"] and r["replicated"] >= 1 and r["rejected_checksum"] == 0
    assert code(b.post("/cluster/takeover", json={})) == "ERR_0x1042"
    t0 = time.monotonic()
    t = b.post("/cluster/takeover", json={"confirm": True, "reason": "drill"}).json()
    took = time.monotonic() - t0
    assert t["fenced_ack"] is True and t["epoch"] == 2 and took < 10
    assert [n.url for n in authorities(a, b)] == [b.url]  # never two authorised outputs
    assert a.get("/cluster").json()["fenced"] is True
    titles = [m["title"] for p in b.get("/productions").json() for m in b.get(f"/productions/{p['id']}/marks").json()]
    assert "REPLICATED" in titles
    print(f"takeover + restore measured: {took * 1000:.0f} ms")


def test_t16_partition_witness_loss_blocks_until_person_confirms(pair):
    a, b = pair
    b.post("/cluster/sync")
    a.kill()  # primary lost / network split: standby cannot fence it
    assert code(b.post("/cluster/takeover", json={"confirm": True})) == "ERR_0x1061"
    assert authorities(b) == []  # uncertain authority → no outputs anywhere
    assert b.post("/cluster/takeover", json={"confirm": True, "primary_confirmed_down": True}).json()["fenced_ack"] is False
    a.restart()  # the old primary comes back still believing it leads (epoch 1)
    pid = sample(a)
    s = a.post(f"/productions/{pid}/sessions", json={"name": "split", "mode": "rehearsal"}).json()
    r = a.post(f"/sessions/{s['id']}/arm", json={"armed": True, "confirm": True})
    assert code(r) == "ERR_0x1046" and "fenced" in r.json()["detail"]["message"] + str(r.json()["detail"])
    assert [n.url for n in authorities(a, b)] == [b.url]


def test_t16_crash_power_loss_and_corrupt_backup(tmp_path):
    n = Node(tmp_path, "c")
    try:
        pid = sample(n)
        bk = n.post(f"/productions/{pid}/backups").json()
        before = len(n.get(f"/productions/{pid}/marks").json())
        n.kill()  # power loss
        n.restart()
        assert len(n.get(f"/productions/{pid}/marks").json()) == before
        assert n.get(f"/productions/{pid}/diagnostics").json()["ready"] is True
        f = next((n.dir / "backups" / pid).iterdir())
        f.write_bytes(f.read_bytes()[:-20] + b"corrupt-corrupt-corr")
        assert n.post(f"/backups/{bk['id']}/verify").json()["ok"] is False
        assert code(n.post(f"/backups/{bk['id']}/restore")) == "ERR_0x100E"
        d = n.get(f"/productions/{pid}/diagnostics").json()
        assert d["ready"] is False and next(c for c in d["checks"] if c["key"] == "backup")["status"] == "fail"
    finally:
        n.p.terminate()


# ---------- T22 ----------
def manifest(**over):
    m = {"version": "0.6.1", "channel": "stable", "files": [], "min_schema": 6, "max_from_schema": 6, **over}
    raw = json.dumps(m)
    return {"manifest": raw, "signature": base64.b64encode(KEY.sign(raw.encode())).decode()}


def test_t22_signed_update_never_during_show_with_backup_and_rollback(tmp_path):
    n = Node(tmp_path, "u")
    try:
        good = manifest()
        assert code(n.post("/updates/stage", json={**good, "manifest": good["manifest"].replace("0.6.1", "9.9.9")})) == "ERR_0x1063"
        other = Ed25519PrivateKey.generate()
        assert code(n.post("/updates/stage", json={**good, "signature": base64.b64encode(other.sign(good["manifest"].encode())).decode()})) == "ERR_0x1063"
        assert code(n.post("/updates/stage", json=manifest(min_schema=9))) == "ERR_0x1064"
        pid = sample(n)
        s = n.post(f"/productions/{pid}/sessions", json={"name": "show", "mode": "show"}).json()
        assert code(n.post("/updates/stage", params={"confirm": True}, json=good)) == "ERR_0x1065"
        n.post(f"/sessions/{s['id']}/end")
        assert code(n.post("/updates/stage", json=good)) == "ERR_0x1042"
        r = n.post("/updates/stage", params={"confirm": True}, json=good).json()
        assert r["staged"]["version"] == "0.6.1" and r["backups"] >= 1 and "never forced" in r["restart"]
        assert n.post("/updates/rollback").json()["ok"] and n.get("/updates").json()["staged"] is None
    finally:
        n.p.terminate()


def test_t22_failed_migration_keeps_compatible_snapshot(tmp_path, monkeypatch):
    import store_sqlite
    p = tmp_path / "project.db"
    s = store_sqlite.SqliteStore(p)
    s.conn.execute("INSERT INTO productions (id, production_id, doc) VALUES ('x', 'x', '{\"id\": \"x\", \"name\": \"keep\"}')")
    s.conn.execute("DELETE FROM schema_migrations WHERE version = 6")
    for c in store_sqlite.COLLECTIONS_V6:
        s.conn.execute(f'DROP TABLE "{c}"')
    s.close()
    monkeypatch.setenv("SSM_TEST_FAIL_MIGRATION", "6")
    with pytest.raises(RuntimeError, match="previous schema"):
        store_sqlite.SqliteStore(p)
    con = sqlite3.connect(p)
    assert con.execute("SELECT MAX(version) FROM schema_migrations").fetchone()[0] == 5
    assert con.execute("SELECT doc FROM productions WHERE id='x'").fetchone()[0].find("keep") > 0
    assert not con.execute("SELECT name FROM sqlite_master WHERE name='cluster'").fetchone()  # partial migration rolled back
    con.close()
    assert Path(f"{p}.pre-v6.bak").exists()
    monkeypatch.delenv("SSM_TEST_FAIL_MIGRATION")
    assert store_sqlite.SqliteStore(p).schema_version() == 6


def test_t22_plugins_signed_and_isolated(tmp_path):
    n = Node(tmp_path, "p")
    try:
        shutil.copytree(ROOT + "/tests/fixtures/plugins", n.dir / "plugins")
        pid = sample(n)
        assert {x["name"]: x["signed"] for x in n.get("/plugins").json()} == {"evil": True, "upper": True}
        assert n.post(f"/productions/{pid}/plugins/upper/run", json={"input": {"text": "go"}}).json()["output"] == {"text": "GO"}
        for mode in ("net", "crash", "loop"):
            t0 = time.monotonic()
            assert code(n.post(f"/productions/{pid}/plugins/evil/run", json={"input": {"mode": mode}})) == "ERR_0x1066"
            assert time.monotonic() - t0 < 8
        assert n.get("/cluster").status_code == 200  # host unaffected
        (n.dir / "plugins" / "upper" / "plugin.py").write_text("def run(d):\n    return {'tampered': True}\n")
        assert code(n.post(f"/productions/{pid}/plugins/upper/run", json={"input": {}})) == "ERR_0x1063"
    finally:
        n.p.terminate()


# ---------- load (operational acceptance) ----------
def test_load_concurrent_live_actions_and_chat(tmp_path):
    from concurrent.futures import ThreadPoolExecutor
    n = Node(tmp_path, "l")
    try:
        pid = sample(n)
        s = n.post(f"/productions/{pid}/sessions", json={"name": "load", "mode": "rehearsal"}).json()
        mids = [x["mark_id"] for x in s["marks"]]
        ch = n.get(f"/productions/{pid}/channels").json()[0]["id"]
        jobs = [("act", m) for m in mids] + [("dup", mids[0])] * 20 + [("chat", i) for i in range(150)]
        random.shuffle(jobs)  # thread scheduling order is not guaranteed (it differs on Windows): test must not depend on it
        dup_op = f"op-{uuid.uuid4().hex}"  # the first mark's standby and its 20 duplicates are ONE operation

        def one(j):
            t0 = time.monotonic()
            if j[0] == "chat":
                r = n.post(f"/channels/{ch}/messages", json={"text": f"m{j[1]}"})
            else:
                op = dup_op if j[1] == mids[0] else f"op-{uuid.uuid4().hex}"
                r = n.post(f"/sessions/{s['id']}/actions", json={"operation_id": op, "action": "standby", "mark_ids": [j[1]]})
            return r.status_code, time.monotonic() - t0
        with ThreadPoolExecutor(32) as ex:
            res = list(ex.map(one, jobs))
        lat = sorted(x[1] for x in res)
        p95 = lat[int(len(lat) * 0.95)]
        bad = [(j, c) for j, (c, _) in zip(jobs, res) if c != 200]
        assert not bad, f"non-200 under load: {bad[:10]}"  # duplicates are replayed (200), never re-applied
        evs = n.get(f"/sessions/{s['id']}/events").json()
        seqs = [e["seq"] for e in evs]
        assert seqs == sorted(set(seqs)) and len([e for e in evs if e["action"] == "standby"]) == len(mids)  # duplicates never re-applied
        assert len(n.get(f"/channels/{ch}/messages").json()) >= 150
        print(f"load: {len(jobs)} requests, p95 {p95 * 1000:.0f} ms, max {lat[-1] * 1000:.0f} ms")
        assert p95 < 2.0
    finally:
        n.p.terminate()


def test_t22_plugin_signature_is_byte_exact_and_rejects_tampering(tmp_path, monkeypatch):
    """Signature covers name, version and SHA-256 of the exact plugin.py bytes — on every OS. Any modification is rejected."""
    import os
    import sys
    sys.path.insert(0, ROOT + "/backend")
    os.environ.setdefault("DATA_DIR", str(tmp_path / "data"))
    os.environ.setdefault("STORE", "sqlite")
    import reliability
    fixtures = Path(ROOT) / "tests" / "fixtures" / "plugins"
    for f in fixtures.glob("*/plugin.py"):
        assert b"\r\n" not in f.read_bytes(), f"{f} has CRLF: git converted a signed fixture (.gitattributes must keep tests/fixtures -text)"

    def variant(name, code=None, manifest=None):
        d = tmp_path / "plugins" / name
        shutil.copytree(fixtures / "upper", d)
        if code is not None:
            (d / "plugin.py").write_bytes(code(d / "plugin.py"))
        if manifest is not None:
            m = json.loads((d / "manifest.json").read_text(encoding="utf-8"))
            manifest(m)
            (d / "manifest.json").write_text(json.dumps(m), encoding="utf-8")
    other = Ed25519PrivateKey.generate()
    variant("a_original")
    variant("b_crlf", code=lambda p: p.read_bytes().replace(b"\n", b"\r\n"))
    variant("c_bom", code=lambda p: b"\xef\xbb\xbf" + p.read_bytes())
    variant("d_appended", code=lambda p: p.read_bytes() + b"\nimport socket\n")
    variant("e_unsigned", manifest=lambda m: m.pop("signature"))
    variant("f_version", manifest=lambda m: m.update(version="9.9.9"))
    variant("g_foreign_key", manifest=lambda m: m.update(signature=base64.b64encode(other.sign(json.dumps(
        {"name": m["name"], "version": m["version"], "sha256": "0" * 64}, sort_keys=True).encode())).decode()))
    variant("h_garbage_sig", manifest=lambda m: m.update(signature="not-base64!!"))
    monkeypatch.setattr(reliability, "PLUGIN_DIR", tmp_path / "plugins")
    signed = {Path(p["path"]).name: p["signed"] for p in reliability._plugins()}
    assert signed == {"a_original": True, "b_crlf": False, "c_bom": False, "d_appended": False, "e_unsigned": False,
                      "f_version": False, "g_foreign_key": False, "h_garbage_sig": False}
