# Gate-3 acceptance tests T12 T13 T18 (timeline, tasks/checklists, groups/dependencies) + templates/exports/packages.
#   python -m pytest tests/test_production.py                                     (preview/Mongo host)
#   SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_production.py  (desktop/SQLite host)
from tests._paths import ROOT
import os
import uuid
import pytest
import requests

BASE = (os.environ.get("SSM_API_BASE") or "").rstrip("/")
if not BASE:
    BASE = next(line.split("=", 1)[1].strip() for line in open(ROOT + "/frontend/.env") if line.startswith("REACT_APP_BACKEND_URL="))
API = f"{BASE}/api"
S = requests.Session()


def code(r):
    d = r.json().get("detail")
    return d.get("code") if isinstance(d, dict) else d


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def prod():
    p = S.post(f"{API}/productions", json={"name": "TEST_gate3"}).json()
    yield p
    S.delete(f"{API}/productions/{p['id']}")


@pytest.fixture(scope="module")
def cats(prod):
    return {c["prefix"]: c for c in S.get(f"{API}/productions/{prod['id']}/categories").json()}


@pytest.fixture(scope="module")
def script(prod):
    with open(ROOT + "/tests/fixtures/version_v1.txt", "rb") as f:
        r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("v1.txt", f, "text/plain")})
    return S.get(f"{API}/scripts/{r.json()['id']}").json()


def mk(prod, script, cat, title, block=1):
    b = script["blocks"][block]
    r = S.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": script["id"], "category_id": cat["id"], "title": title,
                                     "anchor": {"type": "text", "block_id": b["id"], "start": 0, "end": 5}})
    assert r.status_code == 200, r.text
    return r.json()


def device(prod, role_key, name):
    roles = {r["key"]: r for r in S.get(f"{API}/productions/{prod['id']}/roles").json()}
    u = S.post(f"{API}/users", json={"name": f"{name} {uuid.uuid4().hex[:4]}"}).json()
    S.put(f"{API}/productions/{prod['id']}/members/{u['id']}", json={"role_id": roles[role_key]["id"]})
    c = S.post(f"{API}/productions/{prod['id']}/pairings", json={"user_id": u["id"]}).json()["code"]
    return requests.post(f"{API}/pairing/redeem", json={"code": c}).json()["token"]


# ---------- T12 ----------
def test_t12_move_timeline_mark_keeps_anchor_and_external_cue(prod, cats, script):
    act = S.post(f"{API}/productions/{prod['id']}/sections", json={"name": "Akte 1", "kind": "act"}).json()
    s1 = S.post(f"{API}/productions/{prod['id']}/sections", json={"name": "Scène 1", "parent_id": act["id"], "planned_ms": 60000}).json()
    s2 = S.post(f"{API}/productions/{prod['id']}/sections", json={"name": "Scène 2", "parent_id": act["id"], "planned_ms": 90000}).json()
    m = mk(prod, script, cats["LX"], "timeline cue")
    S.patch(f"{API}/marks/{m['id']}", json={"fields": {"external_ref": "MA2 cue 12.5"}})
    before = next(x for x in S.get(f"{API}/productions/{prod['id']}/marks").json() if x["id"] == m["id"])
    t = S.put(f"{API}/marks/{m['id']}/timing", json={"section_id": s1["id"], "start_ms": 5000, "end_ms": 9000, "planned_ms": 4000}).json()
    t2 = S.put(f"{API}/marks/{m['id']}/timing", json={"section_id": s2["id"], "start_ms": 12000, "end_ms": 15000, "planned_ms": 3000,
                                                      "expected_revision": t["revision"]}).json()
    assert t2["section_id"] == s2["id"] and t2["start_ms"] == 12000
    after = next(x for x in S.get(f"{API}/productions/{prod['id']}/marks").json() if x["id"] == m["id"])
    assert after["anchor"] == before["anchor"] and after["fields"]["external_ref"] == "MA2 cue 12.5"
    assert after.get("display") == before.get("display") and after["revision"] == before["revision"]
    stale = S.put(f"{API}/marks/{m['id']}/timing", json={"start_ms": 1, "expected_revision": t["revision"]})
    assert stale.status_code == 409
    meas = S.post(f"{API}/marks/{m['id']}/timing/measure", json={"duration_ms": 3600}).json()
    assert meas["planned_ms"] == 3000 and meas["measured_ms"][-1]["ms"] == 3600
    run1 = S.post(f"{API}/productions/{prod['id']}/runs", json={"name": "Generale", "section_ms": {s1["id"]: 62000, s2["id"]: 88000}}).json()
    S.post(f"{API}/productions/{prod['id']}/runs", json={"name": "Première", "section_ms": {s1["id"]: 58000}})
    ro = S.get(f"{API}/productions/{prod['id']}/running-order").json()
    r1 = next(r for r in ro["rows"] if r["id"] == s1["id"])
    r2 = next(r for r in ro["rows"] if r["id"] == s2["id"])
    assert r1["planned_ms"] == 60000 and r1["avg_ms"] == 60000 and r1["actual_ms"][run1["id"]] == 62000
    assert r2["start_ms"] == 60000 and ro["total_planned_ms"] == 150000
    assert [r["depth"] for r in ro["rows"][:3]] == [0, 1, 1]


def test_t12_section_nesting_cycle_and_errors(prod):
    a = S.post(f"{API}/productions/{prod['id']}/sections", json={"name": "A", "kind": "act"}).json()
    b = S.post(f"{API}/productions/{prod['id']}/sections", json={"name": "B", "parent_id": a["id"]}).json()
    r = S.patch(f"{API}/sections/{a['id']}", json={"parent_id": b["id"]})
    assert r.status_code == 409 and code(r) == "ERR_0x1030"
    assert S.post(f"{API}/productions/{prod['id']}/sections", json={"name": "X", "kind": "bogus"}).status_code == 422
    assert S.delete(f"{API}/sections/{a['id']}").status_code == 409


# ---------- T13 ----------
def test_t13_private_note_invisible_to_others(prod, cats, script):
    tok = device(prod, "admin", "Regie")
    m = mk(prod, script, cats["LX"], "met notitie")
    priv = requests.post(f"{API}/productions/{prod['id']}/tasks", headers=H(tok),
                         json={"kind": "note", "title": "privé gedachte", "visibility": "private", "target_type": "mark", "target_id": m["id"]}).json()
    shared = requests.post(f"{API}/productions/{prod['id']}/tasks", headers=H(tok),
                           json={"kind": "note", "title": "gedeelde notitie", "target_type": "mark", "target_id": m["id"]}).json()
    owner_ids = {t["id"] for t in S.get(f"{API}/productions/{prod['id']}/tasks").json()}
    assert shared["id"] in owner_ids and priv["id"] not in owner_ids
    assert S.post(f"{API}/tasks/{priv['id']}/replies", json={"body": "x"}).status_code == 404
    assert S.patch(f"{API}/tasks/{priv['id']}", json={"title": "x"}).status_code == 404
    mine = requests.get(f"{API}/productions/{prod['id']}/tasks", headers=H(tok)).json()
    assert priv["id"] in {t["id"] for t in mine}
    other = device(prod, "viewer", "Lezer")
    assert priv["id"] not in {t["id"] for t in requests.get(f"{API}/productions/{prod['id']}/tasks", headers=H(other)).json()}
    exp = S.get(f"{API}/productions/{prod['id']}/plan-export", params={"what": "tasks"}).text
    assert "gedeelde notitie" in exp and "privé gedachte" not in exp
    ev = S.get(f"{API}/productions/{prod['id']}/events", params={"after": 0, "limit": 5000}).json()["events"]
    assert not any(e.get("entity_id") == priv["id"] for e in ev)


def test_t13_tasks_deadlines_approval_threads_audit(prod):
    users = S.get(f"{API}/users").json()
    t = S.post(f"{API}/productions/{prod['id']}/tasks", json={"title": "Gobo bestellen", "due": "2020-01-01", "priority": "high",
                                                             "assignee_id": users[0]["id"], "approval_required": True}).json()
    assert t["status"] == "open"
    d = S.get(f"{API}/productions/{prod['id']}/task-dashboard").json()
    assert t["id"] in d["overdue"] and d["by_status"]["open"] >= 1
    r = S.patch(f"{API}/tasks/{t['id']}", json={"status": "done"})
    assert r.status_code == 409 and code(r) == "ERR_0x1032"
    assert S.patch(f"{API}/tasks/{t['id']}", json={"status": "bogus"}).status_code == 422
    S.post(f"{API}/tasks/{t['id']}/replies", json={"body": "@SM besteld?", "mentions": [users[0]["id"]]})
    S.post(f"{API}/tasks/{t['id']}/approve")
    done = S.patch(f"{API}/tasks/{t['id']}", json={"status": "done", "expected_revision": 3})
    assert done.status_code in (200, 409)
    cur = S.get(f"{API}/productions/{prod['id']}/tasks").json()
    cur = next(x for x in cur if x["id"] == t["id"])
    if cur["status"] != "done":
        assert S.patch(f"{API}/tasks/{t['id']}", json={"status": "done", "expected_revision": cur["revision"]}).status_code == 200
    d = S.get(f"{API}/productions/{prod['id']}/task-dashboard").json()
    assert t["id"] not in d["overdue"]
    aud = S.get(f"{API}/productions/{prod['id']}/audit").json()
    acts = {(a["action"], a["entity"]) for a in aud if a["entity_id"] == t["id"]}
    assert {("create", "task"), ("reply", "task"), ("approve", "task"), ("update", "task")} <= acts
    S.patch(f"{API}/tasks/{t['id']}", json={"archived": True})
    assert t["id"] in {x["id"] for x in S.get(f"{API}/productions/{prod['id']}/tasks", params={"archived": True}).json()}


def test_t13_checklist_per_session(prod):
    c = S.post(f"{API}/productions/{prod['id']}/checklists", json={"name": "Pre-show", "items": [{"text": "Noodverlichting"}, {"text": "Intercom"},
                                                                                                {"text": "Koffie", "required": False}]}).json()
    r1 = S.post(f"{API}/checklists/{c['id']}/runs", json={"session": "Voorstelling 1"}).json()
    dup = S.post(f"{API}/checklists/{c['id']}/runs", json={"session": "Voorstelling 1"})
    assert dup.status_code == 409
    for it in r1["items"][:2]:
        r1 = S.post(f"{API}/checklist-runs/{r1['id']}/items/{it['id']}", json={"done": True}).json()
    assert r1["completed_at"] and r1["items"][0]["by"]
    assert S.post(f"{API}/checklist-runs/{r1['id']}/items/{r1['items'][2]['id']}", json={"done": True}).status_code == 423
    S.put(f"{API}/checklists/{c['id']}", json={"name": "Pre-show", "items": [{"text": "Nieuw item"}]})
    r2 = S.post(f"{API}/checklists/{c['id']}/runs", json={"session": "Voorstelling 2"}).json()
    assert not any(i["done"] for i in r2["items"]) and [i["text"] for i in r2["items"]] == ["Nieuw item"]
    runs = S.get(f"{API}/productions/{prod['id']}/checklist-runs", params={"checklist_id": c["id"]}).json()
    old = next(r for r in runs if r["session"] == "Voorstelling 1")
    assert [i["text"] for i in old["items"]] == ["Noodverlichting", "Intercom", "Koffie"]
    assert S.post(f"{API}/productions/{prod['id']}/checklists", json={"name": "x", "items": [{"text": " "}]}).status_code == 422


# ---------- T18 ----------
def test_t18_cycle_rejected(prod, cats, script):
    a, b, c = (mk(prod, script, cats["LX"], n) for n in ("A", "B", "C"))
    assert S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": a["id"], "to_mark_id": b["id"]}).status_code == 200
    r = S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": b["id"], "to_mark_id": a["id"]})
    assert r.status_code == 409 and code(r) == "ERR_0x1030"
    S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": b["id"], "to_mark_id": c["id"]})
    assert S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": c["id"], "to_mark_id": a["id"]}).status_code == 409
    assert S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": a["id"], "to_mark_id": a["id"]}).status_code == 409
    g = S.post(f"{API}/productions/{prod['id']}/groups", json={"name": "seq", "mode": "sequential", "members": [{"mark_id": c["id"]}, {"mark_id": a["id"]}]})
    assert g.status_code == 200  # group order C→A creates a cycle with A→B→C for new deps; graph reports it
    gr = S.get(f"{API}/productions/{prod['id']}/graph").json()
    assert gr["acyclic"] is False
    S.delete(f"{API}/groups/{g.json()['id']}")
    gr = S.get(f"{API}/productions/{prod['id']}/graph").json()
    assert gr["acyclic"] and gr["order"].index(a["id"]) < gr["order"].index(b["id"]) < gr["order"].index(c["id"])
    p1 = S.post(f"{API}/productions/{prod['id']}/groups", json={"name": "P1"}).json()
    p2 = S.post(f"{API}/productions/{prod['id']}/groups", json={"name": "P2", "parent_id": p1["id"]}).json()
    assert S.put(f"{API}/groups/{p1['id']}", json={"name": "P1", "parent_id": p2["id"]}).status_code == 409


def test_t18_parallel_group_individual_confirmation(prod, cats, script):
    lx, vid = mk(prod, script, cats["LX"], "lx par"), mk(prod, script, cats["VID"], "vid par")
    g = S.post(f"{API}/productions/{prod['id']}/groups", json={"name": "Opening", "mode": "parallel", "members": [{"mark_id": lx["id"]}, {"mark_id": vid["id"]}]}).json()
    r = S.post(f"{API}/groups/{g['id']}/confirmations", json={"session": "S1"})
    assert r.status_code == 422 and code(r) == "ERR_0x1033"
    st = S.post(f"{API}/groups/{g['id']}/confirmations", json={"session": "S1", "mark_id": lx["id"]}).json()
    assert st["confirmed"] is False and st["pending"] == [vid["id"]] and st["members"][lx["id"]]["by"]
    tok = device(prod, "editor_lx", "LX op")
    assert requests.post(f"{API}/groups/{g['id']}/confirmations", headers=H(tok), json={"session": "S1", "mark_id": vid["id"]}).status_code == 403
    st = S.post(f"{API}/groups/{g['id']}/confirmations", json={"session": "S1", "mark_id": vid["id"]}).json()
    assert st["confirmed"] is True
    empty = S.post(f"{API}/productions/{prod['id']}/groups", json={"name": "leeg"}).json()
    assert S.get(f"{API}/groups/{empty['id']}/status", params={"session": "S1"}).json()["confirmed"] is False
    assert S.get(f"{API}/groups/{g['id']}/status", params={"session": "S2"}).json()["confirmed"] is False
    assert S.post(f"{API}/groups/{g['id']}/duplicate").json()["confirmations"] == {}


def test_t18_override_never_safety(prod, cats, script):
    lx, snd = mk(prod, script, cats["LX"], "lx ov"), mk(prod, script, cats["SND"], "snd ov")
    mot = mk(prod, script, cats["MOT"], "decor vliegt")
    comm = S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": lx["id"], "to_mark_id": snd["id"], "kind": "confirm"}).json()
    safe = S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": snd["id"], "to_mark_id": lx["id"], "kind": "safety"})
    assert safe.status_code == 409  # would also be a cycle
    safe = S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": mot["id"], "to_mark_id": snd["id"], "kind": "finish_start"}).json()
    ok = S.post(f"{API}/dependencies/{comm['id']}/override", json={"session": "S1", "reason": "SM geeft mondeling go"})
    assert ok.status_code == 200 and ok.json()["scope"] == "communication"
    r = S.post(f"{API}/dependencies/{safe['id']}/override", json={"session": "S1", "reason": "haast"})
    assert r.status_code == 422 and code(r) == "ERR_0x1031"
    s2 = S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": lx["id"], "to_mark_id": mot["id"], "kind": "safety"}).json()
    assert S.post(f"{API}/dependencies/{s2['id']}/override", json={"session": "S1", "reason": "test"}).status_code == 422


def test_t18_variants_disable_without_removing(prod, cats, script):
    a, b = mk(prod, script, cats["SFX"], "vuurwerk"), mk(prod, script, cats["LX"], "na vuurwerk")
    S.post(f"{API}/productions/{prod['id']}/dependencies", json={"from_mark_id": a["id"], "to_mark_id": b["id"]})
    v = S.post(f"{API}/productions/{prod['id']}/variants", json={"name": "Binnenlocatie", "location": "Zaal", "marks": {a["id"]: False}}).json()
    g = S.get(f"{API}/productions/{prod['id']}/graph", params={"variant_id": v["id"]}).json()
    n = {x["id"]: x for x in g["nodes"]}
    assert n[a["id"]]["enabled"] is False and n[b["id"]]["enabled"] is True
    assert a["id"] in {m["id"] for m in S.get(f"{API}/productions/{prod['id']}/marks").json()}


# ---------- templates, exports, packages, clone, restore ----------
def test_plan_template_export_package_roundtrip(prod):
    t = S.post(f"{API}/productions/{prod['id']}/plan-templates", json={"name": "TEST_structuur"}).json()
    assert t["id"] in {x["id"] for x in S.get(f"{API}/plan-templates").json()}
    other = S.post(f"{API}/productions", json={"name": "TEST_gate3_tpl"}).json()
    try:
        r = S.post(f"{API}/productions/{other['id']}/plan-templates/{t['id']}/apply").json()
        assert r["created"] >= 3
        names = {s["name"] for s in S.get(f"{API}/productions/{other['id']}/sections").json()}
        assert {"Akte 1", "Scène 1"} <= names
    finally:
        S.delete(f"{API}/productions/{other['id']}")
        assert S.delete(f"{API}/plan-templates/{t['id']}").status_code == 200
    for what in ("running_order", "tasks", "checklists", "graph"):
        for fmt in ("csv", "json", "xlsx"):
            r = S.get(f"{API}/productions/{prod['id']}/plan-export", params={"what": what, "fmt": fmt})
            assert r.status_code == 200 and len(r.content) > 10, (what, fmt)
    assert "Scène 1" in S.get(f"{API}/productions/{prod['id']}/plan-export", params={"what": "running_order"}).text
    pkg = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "package"})
    assert pkg.status_code == 200
    r = S.post(f"{API}/packages/import", files={"file": ("p.ssm", pkg.content, "application/octet-stream")})
    assert r.status_code == 200, r.text
    np = r.json().get("id") or r.json().get("production_id")
    try:
        assert len(S.get(f"{API}/productions/{np}/sections").json()) == len(S.get(f"{API}/productions/{prod['id']}/sections").json())
        ng = S.get(f"{API}/productions/{np}/groups").json()
        nm = {m["id"] for m in S.get(f"{API}/productions/{np}/marks").json()}
        assert ng and all(x["mark_id"] in nm for g in ng for x in g["members"])
        assert not any(t["visibility"] == "private" for t in S.get(f"{API}/productions/{np}/tasks").json())
    finally:
        S.delete(f"{API}/productions/{np}")


def test_device_permissions_on_planning(prod):
    tok = device(prod, "viewer", "Kijker")
    assert requests.get(f"{API}/productions/{prod['id']}/running-order", headers=H(tok)).status_code == 200
    r = requests.post(f"{API}/productions/{prod['id']}/sections", headers=H(tok), json={"name": "hack"})
    assert r.status_code == 403
    assert requests.get(f"{API}/productions/{prod['id']}/plan-export", params={"what": "tasks"}, headers=H(tok)).status_code == 403


def test_restore_point_covers_planning_and_keeps_private_notes(prod):
    sec = S.post(f"{API}/productions/{prod['id']}/sections", json={"name": "Herstel mij", "planned_ms": 1000}).json()
    rp = S.post(f"{API}/productions/{prod['id']}/restore-points", json={"label": "TEST vóór"}).json()
    priv = S.post(f"{API}/productions/{prod['id']}/tasks", json={"kind": "note", "title": "TEST privé na herstelpunt", "visibility": "private"}).json()
    S.delete(f"{API}/sections/{sec['id']}")
    rid = rp.get("id") or rp.get("restore_point_id")
    assert S.post(f"{API}/restore-points/{rid}/restore").status_code == 200
    assert sec["id"] in {s["id"] for s in S.get(f"{API}/productions/{prod['id']}/sections").json()}
    assert priv["id"] in {t["id"] for t in S.get(f"{API}/productions/{prod['id']}/tasks").json()}
