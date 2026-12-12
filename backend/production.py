"""Gate 3 production planning API (F12 timeline/running order, F13 notes/tasks/checklists, F18 groups/dependencies/variants)."""
import csv
import io
from typing import Optional
from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field
from core import db, now, new_id, get_or_404, audit, fail
from authz import resolve_principal, guard, guard_member, current, is_owner, readable_categories

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])

# Collections that belong to a production (snapshot, restore point, package, clone, delete).
PLAN_COLLS = ["sections", "timings", "runs", "tasks", "checklists", "checklist_runs", "groups", "dependencies", "variants"]
STRUCTURE_COLLS = ["sections", "checklists"]
SECTION_KINDS = ["act", "scene", "number", "part"]
PRIORITIES = ["low", "normal", "high", "critical"]
DEFAULT_STATUSES = ["open", "in_progress", "review", "done"]
DEP_KINDS = ["finish_start", "start_start", "confirm", "safety"]


def me():
    p = current() or {}
    name = p.get("name", "local")
    return p.get("user_id", "local-owner"), "Lokale eigenaar" if name == "local" else name


async def mark_of(pid, mid):
    m = await get_or_404("marks", mid)
    if m["production_id"] != pid:
        fail("ERR_0x1001", mid)
    return m


async def guard_plan(pid):
    """Editing running order, groups, dependencies and variants is a project-level 'update' right."""
    await guard(pid, "update")


# ---------- F12 sections (acts / scenes / numbers / parts) ----------
class SectionIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    kind: str = "scene"
    parent_id: Optional[str] = None
    script_id: Optional[str] = None
    block_id: Optional[str] = None
    planned_ms: int = Field(0, ge=0)
    order_key: Optional[float] = None
    notes: str = ""


class SectionPatch(BaseModel):
    name: Optional[str] = None
    kind: Optional[str] = None
    parent_id: Optional[str] = None
    planned_ms: Optional[int] = Field(None, ge=0)
    order_key: Optional[float] = None
    block_id: Optional[str] = None
    notes: Optional[str] = None


async def _check_parent(pid, sid, parent_id):
    seen = {sid}
    while parent_id:
        if parent_id in seen:
            fail("ERR_0x1030", "section cannot be nested inside itself")
        seen.add(parent_id)
        p = await get_or_404("sections", parent_id)
        if p["production_id"] != pid:
            fail("ERR_0x1001", parent_id)
        parent_id = p.get("parent_id")


@router.get("/productions/{pid}/sections")
async def list_sections(pid: str):
    await guard_member(pid)
    return await db.sections.find({"production_id": pid}, {"_id": 0}).sort("order_key", 1).to_list(5000)


@router.post("/productions/{pid}/sections")
async def create_section(pid: str, body: SectionIn):
    await guard_plan(pid)
    if body.kind not in SECTION_KINDS:
        fail("ERR_0x100C", f"kind {body.kind}")
    sid = new_id()
    await _check_parent(pid, sid, body.parent_id)
    if body.order_key is None:
        last = await db.sections.find({"production_id": pid}, {"_id": 0, "order_key": 1}).sort("order_key", -1).limit(1).to_list(1)
        body.order_key = (last[0]["order_key"] + 1) if last else 1
    doc = {"id": sid, "production_id": pid, **body.model_dump(), "created_at": now()}
    await db.sections.insert_one(dict(doc))
    await audit(pid, "create", "section", sid, body.name)
    return doc


@router.patch("/sections/{sid}")
async def patch_section(sid: str, body: SectionPatch):
    s = await get_or_404("sections", sid)
    await guard_plan(s["production_id"])
    upd = body.model_dump(exclude_unset=True)
    if upd.get("kind") and upd["kind"] not in SECTION_KINDS:
        fail("ERR_0x100C", f"kind {upd['kind']}")
    if "parent_id" in upd:
        await _check_parent(s["production_id"], sid, upd["parent_id"])
    await db.sections.update_one({"id": sid}, {"$set": upd})
    await audit(s["production_id"], "update", "section", sid, list(upd))
    return await get_or_404("sections", sid)


@router.delete("/sections/{sid}")
async def delete_section(sid: str):
    s = await get_or_404("sections", sid)
    await guard_plan(s["production_id"])
    if await db.sections.count_documents({"parent_id": sid}):
        fail("ERR_0x1034", "move or delete its sub-sections first")
    await db.sections.delete_one({"id": sid})
    await db.timings.update_many({"section_id": sid}, {"$set": {"section_id": None}})
    await audit(s["production_id"], "delete", "section", sid, s["name"])
    return {"ok": True}


# ---------- F12 timing: separate from the text anchor and from external cue references ----------
class TimingIn(BaseModel):
    section_id: Optional[str] = None
    mode: str = "relative"  # relative to section start | absolute from show start
    start_ms: int = Field(0, ge=0)
    end_ms: Optional[int] = Field(None, ge=0)
    planned_ms: Optional[int] = Field(None, ge=0)
    timecode: Optional[str] = None
    fps: Optional[int] = None
    expected_revision: Optional[int] = None


@router.get("/productions/{pid}/timings")
async def list_timings(pid: str):
    await guard_member(pid)
    readable = await readable_categories(pid)
    ts = await db.timings.find({"production_id": pid}, {"_id": 0}).to_list(100000)
    return [t for t in ts if readable is None or t["category_id"] in readable]


@router.put("/marks/{mid}/timing")
async def put_timing(mid: str, body: TimingIn):
    m = await get_or_404("marks", mid)
    await guard(m["production_id"], "update", m["category_id"])
    if body.mode not in ("relative", "absolute"):
        fail("ERR_0x100C", "mode")
    if body.end_ms is not None and body.end_ms < body.start_ms:
        fail("ERR_0x100C", "end before start")
    if body.section_id:
        sec = await get_or_404("sections", body.section_id)
        if sec["production_id"] != m["production_id"]:
            fail("ERR_0x1001", body.section_id)
    cur = await db.timings.find_one({"mark_id": mid}, {"_id": 0})
    if cur and body.expected_revision is not None and body.expected_revision != cur["revision"]:
        fail("ERR_0x100D", f"timing r{cur['revision']}")
    doc = {**(cur or {"id": new_id(), "measured_ms": []}), "production_id": m["production_id"], "mark_id": mid, "category_id": m["category_id"],
           **body.model_dump(exclude={"expected_revision"}), "revision": (cur or {}).get("revision", 0) + 1, "updated_at": now()}
    await db.timings.replace_one({"mark_id": mid}, doc, upsert=True)
    await audit(m["production_id"], "update", "timing", mid, f"{body.mode} {body.start_ms}ms", category_id=m["category_id"])
    return doc


class MeasureIn(BaseModel):
    duration_ms: int = Field(ge=0)
    run_id: Optional[str] = None


@router.post("/marks/{mid}/timing/measure")
async def measure_timing(mid: str, body: MeasureIn):
    """Measured durations are stored apart from the planned duration (T12)."""
    m = await get_or_404("marks", mid)
    await guard(m["production_id"], "update", m["category_id"])
    cur = await db.timings.find_one({"mark_id": mid}, {"_id": 0})
    if not cur:
        fail("ERR_0x1001", "no timing for this Mark")
    ms = cur.get("measured_ms", []) + [{"ms": body.duration_ms, "run_id": body.run_id, "at": now()}]
    await db.timings.update_one({"mark_id": mid}, {"$set": {"measured_ms": ms}})
    await audit(m["production_id"], "measure", "timing", mid, body.duration_ms, category_id=m["category_id"])
    return {**cur, "measured_ms": ms}


# ---------- F12 runs: rehearsal/show durations per section, comparison ----------
class RunIn(BaseModel):
    name: str
    date: Optional[str] = None
    kind: str = "rehearsal"
    section_ms: dict[str, int] = {}


@router.get("/productions/{pid}/runs")
async def list_runs(pid: str):
    await guard_member(pid)
    return await db.runs.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(1000)


@router.post("/productions/{pid}/runs")
async def create_run(pid: str, body: RunIn):
    await guard_plan(pid)
    secs = {s["id"] for s in await db.sections.find({"production_id": pid}, {"_id": 0, "id": 1}).to_list(5000)}
    bad = [k for k in body.section_ms if k not in secs]
    if bad:
        fail("ERR_0x1001", f"section {bad[0]}")
    doc = {"id": new_id(), "production_id": pid, **body.model_dump(), "created_at": now()}
    await db.runs.insert_one(dict(doc))
    await audit(pid, "create", "run", doc["id"], body.name)
    return doc


@router.get("/productions/{pid}/running-order")
async def running_order(pid: str):
    """Tree with planned, per-run measured and average durations plus cumulative planned start (absolute)."""
    await guard_member(pid)
    secs = await db.sections.find({"production_id": pid}, {"_id": 0}).sort("order_key", 1).to_list(5000)
    runs = await db.runs.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(1000)
    kids = {}
    for s in secs:
        kids.setdefault(s.get("parent_id"), []).append(s)
    rows, clock = [], [0]

    def walk(parent, depth):
        for s in kids.get(parent, []):
            actual = [r["section_ms"][s["id"]] for r in runs if s["id"] in r.get("section_ms", {})]
            has_kids = bool(kids.get(s["id"]))
            row = {**s, "depth": depth, "start_ms": clock[0], "actual_ms": {r["id"]: r["section_ms"].get(s["id"]) for r in runs},
                   "avg_ms": round(sum(actual) / len(actual)) if actual else None, "has_children": has_kids}
            rows.append(row)
            if has_kids:
                walk(s["id"], depth + 1)
            else:
                clock[0] += s.get("planned_ms", 0)
    walk(None, 0)
    return {"rows": rows, "runs": [{k: r[k] for k in ("id", "name", "date", "kind")} for r in runs], "total_planned_ms": clock[0]}


# ---------- F13 notes & tasks ----------
class TaskIn(BaseModel):
    kind: str = "task"  # note | task
    title: str = Field(min_length=1, max_length=200)
    body: str = ""
    target_type: str = "project"  # project | mark | section | text
    target_id: Optional[str] = None
    script_id: Optional[str] = None
    anchor: Optional[dict] = None
    visibility: str = "shared"  # shared | private
    assignee_id: Optional[str] = None
    due: Optional[str] = None
    priority: str = "normal"
    status: Optional[str] = None
    phase: Optional[str] = None  # pre_show | post_show
    approval_required: bool = False
    mentions: list[str] = []
    attachments: list[str] = []


class TaskPatch(BaseModel):
    title: Optional[str] = None
    body: Optional[str] = None
    assignee_id: Optional[str] = None
    due: Optional[str] = None
    priority: Optional[str] = None
    status: Optional[str] = None
    archived: Optional[bool] = None
    visibility: Optional[str] = None
    expected_revision: Optional[int] = None


class ReplyIn(BaseModel):
    body: str = Field(min_length=1, max_length=4000)
    mentions: list[str] = []


def visible(t, uid):
    return t.get("visibility") != "private" or t.get("author_id") == uid


async def statuses(pid):
    p = await get_or_404("productions", pid)
    return p.get("task_statuses") or DEFAULT_STATUSES


async def get_task(tid):
    t = await get_or_404("tasks", tid)
    uid, _ = me()
    if not visible(t, uid):
        fail("ERR_0x1001", tid)  # private notes do not exist for other users (no existence leak)
    await guard_member(t["production_id"])
    return t


@router.get("/productions/{pid}/tasks")
async def list_tasks(pid: str, archived: bool = False, mine: bool = False):
    await guard_member(pid)
    uid, _ = me()
    readable = await readable_categories(pid)
    out = []
    for t in await db.tasks.find({"production_id": pid}, {"_id": 0}).sort("created_at", -1).to_list(10000):
        if not visible(t, uid) or bool(t.get("archived")) != archived:
            continue
        if readable is not None and t.get("category_id") and t["category_id"] not in readable:
            continue
        if mine and uid not in [t.get("assignee_id"), *t.get("mentions", [])]:
            continue
        out.append(t)
    return out


@router.post("/productions/{pid}/tasks")
async def create_task(pid: str, body: TaskIn):
    await guard_member(pid)
    if body.kind not in ("note", "task") or body.visibility not in ("shared", "private") or body.priority not in PRIORITIES:
        fail("ERR_0x100C", "kind/visibility/priority")
    if body.target_type not in ("project", "mark", "section", "text"):
        fail("ERR_0x100C", "target_type")
    cat = None
    if body.target_type == "mark":
        cat = (await mark_of(pid, body.target_id or "-"))["category_id"]
        await guard(pid, "read", cat)
    elif body.target_type == "section":
        if (await get_or_404("sections", body.target_id or "-"))["production_id"] != pid:
            fail("ERR_0x1001", body.target_id)
    elif body.target_type == "text":
        if not body.script_id or not body.anchor:
            fail("ERR_0x100C", "text notes need script_id and anchor")
    sts = await statuses(pid)
    uid, name = me()
    doc = {"id": new_id(), "production_id": pid, **body.model_dump(), "category_id": cat, "status": body.status or sts[0],
           "author_id": uid, "author": name, "replies": [], "approved_by": None, "archived": False, "revision": 1,
           "created_at": now(), "updated_at": now()}
    if doc["status"] not in sts:
        fail("ERR_0x100C", f"status {doc['status']}")
    await db.tasks.insert_one(dict(doc))
    if body.visibility == "shared":
        await audit(pid, "create", "task", doc["id"], body.title, category_id=cat)
    return doc


@router.patch("/tasks/{tid}")
async def patch_task(tid: str, body: TaskPatch):
    t = await get_task(tid)
    uid, _ = me()
    pid = t["production_id"]
    if uid not in (t["author_id"], t.get("assignee_id")) and not is_owner():
        await guard(pid, "admin")
    upd = body.model_dump(exclude_unset=True)
    exp = upd.pop("expected_revision", None)
    if exp is not None and exp != t["revision"]:
        fail("ERR_0x100D", f"task r{t['revision']}")
    if "status" in upd:
        if upd["status"] not in await statuses(pid):
            fail("ERR_0x100C", f"status {upd['status']}")
        if upd["status"] == "done" and t.get("approval_required") and not t.get("approved_by"):
            fail("ERR_0x1032", "this task needs approval before it can be closed")
    if upd.get("priority") and upd["priority"] not in PRIORITIES:
        fail("ERR_0x100C", "priority")
    upd.update(revision=t["revision"] + 1, updated_at=now())
    await db.tasks.update_one({"id": tid}, {"$set": upd})
    if t.get("visibility") != "private":
        await audit(pid, "update", "task", tid, [k for k in upd if k not in ("revision", "updated_at")], category_id=t.get("category_id"))
    return await get_or_404("tasks", tid)


@router.post("/tasks/{tid}/replies")
async def reply_task(tid: str, body: ReplyIn):
    t = await get_task(tid)
    uid, name = me()
    r = {"id": new_id(), "author_id": uid, "author": name, "body": body.body, "mentions": body.mentions, "at": now()}
    await db.tasks.update_one({"id": tid}, {"$set": {"replies": t.get("replies", []) + [r], "mentions": sorted(set(t.get("mentions", []) + body.mentions)),
                                                     "updated_at": now()}})
    if t.get("visibility") != "private":
        await audit(t["production_id"], "reply", "task", tid, body.body[:80], category_id=t.get("category_id"))
    return r


@router.post("/tasks/{tid}/approve")
async def approve_task(tid: str):
    t = await get_task(tid)
    await guard(t["production_id"], "approve", t.get("category_id"))
    uid, name = me()
    await db.tasks.update_one({"id": tid}, {"$set": {"approved_by": name, "approved_at": now()}})
    await audit(t["production_id"], "approve", "task", tid, name, category_id=t.get("category_id"))
    return await get_or_404("tasks", tid)


@router.get("/productions/{pid}/task-dashboard")
async def task_dashboard(pid: str):
    tasks = [t for t in await list_tasks(pid) if t["kind"] == "task"]
    today = now()[:10]
    by_status, by_assignee = {}, {}
    for t in tasks:
        by_status[t["status"]] = by_status.get(t["status"], 0) + 1
        by_assignee[t.get("assignee_id") or "-"] = by_assignee.get(t.get("assignee_id") or "-", 0) + 1
    open_ = [t for t in tasks if t["status"] != "done"]
    uid, _ = me()
    return {"total": len(tasks), "by_status": by_status, "by_assignee": by_assignee, "statuses": await statuses(pid),
            "overdue": [t["id"] for t in open_ if t.get("due") and t["due"][:10] < today],
            "due_today": [t["id"] for t in open_ if t.get("due") and t["due"][:10] == today],
            "inbox": [t["id"] for t in open_ if uid in [t.get("assignee_id"), *t.get("mentions", [])]]}


# ---------- F13 checklists (templates) and runs per session ----------
class ChecklistIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    phase: str = "pre_show"  # pre_show | post_show | custom
    recurring: bool = True
    items: list[dict] = []


class RunStartIn(BaseModel):
    session: str = Field(min_length=1, max_length=120)


class ItemCheckIn(BaseModel):
    done: bool
    note: str = ""


def clean_items(items):
    out = []
    for i, it in enumerate(items):
        if not str(it.get("text", "")).strip():
            fail("ERR_0x100C", f"item {i + 1} has no text")
        out.append({"id": it.get("id") or new_id(), "text": str(it["text"])[:300], "required": bool(it.get("required", True)),
                    "category_id": it.get("category_id")})
    return out


@router.get("/productions/{pid}/checklists")
async def list_checklists(pid: str):
    await guard_member(pid)
    return await db.checklists.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(500)


@router.post("/productions/{pid}/checklists")
async def create_checklist(pid: str, body: ChecklistIn):
    await guard_plan(pid)
    doc = {"id": new_id(), "production_id": pid, **body.model_dump(), "items": clean_items(body.items), "created_at": now()}
    await db.checklists.insert_one(dict(doc))
    await audit(pid, "create", "checklist", doc["id"], body.name)
    return doc


@router.put("/checklists/{cid}")
async def put_checklist(cid: str, body: ChecklistIn):
    c = await get_or_404("checklists", cid)
    await guard_plan(c["production_id"])
    upd = {**body.model_dump(), "items": clean_items(body.items), "updated_at": now()}
    await db.checklists.update_one({"id": cid}, {"$set": upd})
    await audit(c["production_id"], "update", "checklist", cid, body.name)
    return await get_or_404("checklists", cid)


@router.get("/productions/{pid}/checklist-runs")
async def list_checklist_runs(pid: str, checklist_id: Optional[str] = None):
    await guard_member(pid)
    q = {"production_id": pid, **({"checklist_id": checklist_id} if checklist_id else {})}
    return await db.checklist_runs.find(q, {"_id": 0}).sort("started_at", -1).to_list(1000)


@router.post("/checklists/{cid}/runs")
async def start_checklist_run(cid: str, body: RunStartIn):
    """One run per session: items are snapshotted so later template edits never change a past session."""
    c = await get_or_404("checklists", cid)
    await guard_member(c["production_id"])
    if await db.checklist_runs.find_one({"checklist_id": cid, "session": body.session}, {"_id": 1}):
        fail("ERR_0x1035", f"session {body.session}")
    _, name = me()
    doc = {"id": new_id(), "production_id": c["production_id"], "checklist_id": cid, "name": c["name"], "phase": c["phase"], "session": body.session,
           "items": [{**it, "done": False, "by": None, "at": None, "note": ""} for it in c["items"]], "started_by": name,
           "started_at": now(), "completed_at": None}
    await db.checklist_runs.insert_one(dict(doc))
    await audit(c["production_id"], "start", "checklist_run", doc["id"], f"{c['name']} · {body.session}")
    return doc


@router.post("/checklist-runs/{rid}/items/{iid}")
async def check_item(rid: str, iid: str, body: ItemCheckIn):
    r = await get_or_404("checklist_runs", rid)
    it = next((x for x in r["items"] if x["id"] == iid), None)
    if not it:
        fail("ERR_0x1001", iid)
    if it.get("category_id"):
        await guard(r["production_id"], "update", it["category_id"])
    else:
        await guard_member(r["production_id"])
    if r.get("completed_at"):
        fail("ERR_0x1025", "checklist run is completed")
    _, name = me()
    it.update(done=body.done, note=body.note[:300], by=name if body.done else None, at=now() if body.done else None)
    done = all(x["done"] for x in r["items"] if x.get("required", True))
    await db.checklist_runs.update_one({"id": rid}, {"$set": {"items": r["items"], "completed_at": now() if done else None}})
    await audit(r["production_id"], "check" if body.done else "uncheck", "checklist_run", rid, it["text"][:80])
    return await get_or_404("checklist_runs", rid)


# ---------- F18 groups, dependencies, variants, graph ----------
class GroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    parent_id: Optional[str] = None
    mode: str = "parallel"  # parallel | sequential
    delay_ms: int = Field(0, ge=0)
    optional: bool = False
    enabled: bool = True
    master_mark_id: Optional[str] = None
    members: list[dict] = []  # {mark_id, delay_ms, requires_ack}


class DepIn(BaseModel):
    from_mark_id: str
    to_mark_id: str
    kind: str = "finish_start"
    delay_ms: int = Field(0, ge=0)
    note: str = ""


class ConfirmIn(BaseModel):
    session: str
    mark_id: Optional[str] = None


class OverrideIn(BaseModel):
    session: str
    reason: str = Field(min_length=3, max_length=300)


class VariantIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    location: str = ""
    marks: dict[str, bool] = {}


async def _check_group_parent(pid, gid, parent_id):
    seen = {gid}
    while parent_id:
        if parent_id in seen:
            fail("ERR_0x1030", "group cycle")
        seen.add(parent_id)
        g = await get_or_404("groups", parent_id)
        if g["production_id"] != pid:
            fail("ERR_0x1001", parent_id)
        parent_id = g.get("parent_id")


async def _clean_members(pid, members):
    out, ids = [], set()
    for i, mm in enumerate(members):
        mid = mm.get("mark_id")
        await mark_of(pid, mid or "-")
        if mid in ids:
            fail("ERR_0x1002", f"mark {mid} twice in group")
        ids.add(mid)
        out.append({"mark_id": mid, "order": i, "delay_ms": max(0, int(mm.get("delay_ms", 0))), "requires_ack": bool(mm.get("requires_ack", True))})
    return out


@router.get("/productions/{pid}/groups")
async def list_groups(pid: str):
    await guard_member(pid)
    return await db.groups.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(5000)


@router.post("/productions/{pid}/groups")
async def create_group(pid: str, body: GroupIn):
    await guard_plan(pid)
    if body.mode not in ("parallel", "sequential"):
        fail("ERR_0x100C", "mode")
    gid = new_id()
    await _check_group_parent(pid, gid, body.parent_id)
    if body.master_mark_id:
        await mark_of(pid, body.master_mark_id)
    doc = {"id": gid, "production_id": pid, **body.model_dump(), "members": await _clean_members(pid, body.members), "confirmations": {}, "created_at": now()}
    await db.groups.insert_one(dict(doc))
    await audit(pid, "create", "group", gid, body.name)
    return doc


@router.put("/groups/{gid}")
async def put_group(gid: str, body: GroupIn):
    g = await get_or_404("groups", gid)
    pid = g["production_id"]
    await guard_plan(pid)
    await _check_group_parent(pid, gid, body.parent_id)
    upd = {**body.model_dump(), "members": await _clean_members(pid, body.members), "updated_at": now()}
    await db.groups.update_one({"id": gid}, {"$set": upd})
    await audit(pid, "update", "group", gid, body.name)
    return await get_or_404("groups", gid)


@router.post("/groups/{gid}/duplicate")
async def duplicate_group(gid: str):
    g = await get_or_404("groups", gid)
    await guard_plan(g["production_id"])
    doc = {**g, "id": new_id(), "name": f"{g['name']} (kopie)", "confirmations": {}, "created_at": now()}
    await db.groups.insert_one(dict(doc))
    await audit(g["production_id"], "create", "group", doc["id"], doc["name"])
    return doc


@router.delete("/groups/{gid}")
async def delete_group(gid: str):
    g = await get_or_404("groups", gid)
    await guard_plan(g["production_id"])
    await db.groups.update_many({"parent_id": gid}, {"$set": {"parent_id": g.get("parent_id")}})
    await db.groups.delete_one({"id": gid})
    await audit(g["production_id"], "delete", "group", gid, g["name"])
    return {"ok": True}


@router.post("/groups/{gid}/confirmations")
async def confirm_group(gid: str, body: ConfirmIn):
    """T18: a parallel group keeps an individual confirmation per member; the group is confirmed only when all required members are."""
    g = await get_or_404("groups", gid)
    pid = g["production_id"]
    if not body.mark_id:
        fail("ERR_0x1033", "confirm each member individually — a group confirmation never confirms its members")
    mem = next((x for x in g["members"] if x["mark_id"] == body.mark_id), None)
    if not mem:
        fail("ERR_0x1001", body.mark_id)
    m = await mark_of(pid, body.mark_id)
    await guard(pid, "update", m["category_id"])
    conf = g.get("confirmations", {})
    sess = conf.setdefault(body.session, {})
    _, name = me()
    sess[body.mark_id] = {"by": name, "at": now()}
    await db.groups.update_one({"id": gid}, {"$set": {"confirmations": conf}})
    await audit(pid, "confirm", "group", gid, f"{m.get('display')} · {body.session}", category_id=m["category_id"])
    return group_status(g | {"confirmations": conf}, body.session)


def group_status(g, session):
    sess = g.get("confirmations", {}).get(session, {})
    req = [x["mark_id"] for x in g["members"] if x.get("requires_ack", True)]
    return {"group_id": g["id"], "session": session, "members": {x["mark_id"]: sess.get(x["mark_id"]) for x in g["members"]},
            "pending": [m for m in req if m not in sess], "confirmed": bool(req) and all(m in sess for m in req)}


@router.get("/groups/{gid}/status")
async def group_state(gid: str, session: str):
    g = await get_or_404("groups", gid)
    await guard_member(g["production_id"])
    return group_status(g, session)


async def _edges(pid):
    deps = await db.dependencies.find({"production_id": pid}, {"_id": 0}).to_list(100000)
    edges = {}
    for d in deps:
        edges.setdefault(d["from_mark_id"], set()).add(d["to_mark_id"])
    for g in await db.groups.find({"production_id": pid, "mode": "sequential"}, {"_id": 0}).to_list(5000):
        ms = [x["mark_id"] for x in sorted(g["members"], key=lambda x: x["order"])]
        for a, b in zip(ms, ms[1:]):
            edges.setdefault(a, set()).add(b)
    return deps, edges


def _reaches(edges, start, goal):
    stack, seen = [start], set()
    while stack:
        n = stack.pop()
        if n == goal:
            return True
        if n in seen:
            continue
        seen.add(n)
        stack.extend(edges.get(n, ()))
    return False


@router.get("/productions/{pid}/dependencies")
async def list_dependencies(pid: str):
    await guard_member(pid)
    return await db.dependencies.find({"production_id": pid}, {"_id": 0}).to_list(100000)


@router.post("/productions/{pid}/dependencies")
async def create_dependency(pid: str, body: DepIn):
    await guard_plan(pid)
    if body.kind not in DEP_KINDS:
        fail("ERR_0x100C", "kind")
    if body.from_mark_id == body.to_mark_id:
        fail("ERR_0x1030", "a Mark cannot depend on itself")
    a, b = await mark_of(pid, body.from_mark_id), await mark_of(pid, body.to_mark_id)
    _, edges = await _edges(pid)
    if _reaches(edges, body.to_mark_id, body.from_mark_id):
        fail("ERR_0x1030", f"cycle {b.get('display')} → … → {a.get('display')} → {b.get('display')}")
    doc = {"id": new_id(), "production_id": pid, **body.model_dump(), "overrides": [], "created_at": now()}
    await db.dependencies.insert_one(dict(doc))
    await audit(pid, "create", "dependency", doc["id"], f"{a.get('display')} → {b.get('display')} ({body.kind})")
    return doc


@router.delete("/dependencies/{did}")
async def delete_dependency(did: str):
    d = await get_or_404("dependencies", did)
    await guard_plan(d["production_id"])
    await db.dependencies.delete_one({"id": did})
    await audit(d["production_id"], "delete", "dependency", did)
    return {"ok": True}


@router.post("/dependencies/{did}/override")
async def override_dependency(did: str, body: OverrideIn):
    """Overrides only skip a communicative wait. They never bypass a safety dependency or any machine safety function (T18, ADR-0005)."""
    d = await get_or_404("dependencies", did)
    pid = d["production_id"]
    await guard(pid, "approve")
    cats = {c["id"]: c for c in await db.categories.find({"production_id": pid}, {"_id": 0}).to_list(1000)}
    ms = [await mark_of(pid, d["from_mark_id"]), await mark_of(pid, d["to_mark_id"])]
    if d["kind"] == "safety" or any(cats.get(m["category_id"], {}).get("prefix") in ("MOT", "SFX") for m in ms):
        fail("ERR_0x1031", "safety dependencies and motion/SFX Marks cannot be overridden — safety stays in the certified external system")
    _, name = me()
    ov = {"session": body.session, "reason": body.reason, "by": name, "at": now(), "scope": "communication"}
    await db.dependencies.update_one({"id": did}, {"$set": {"overrides": d.get("overrides", []) + [ov]}})
    await audit(pid, "override", "dependency", did, body.reason)
    return ov


@router.get("/productions/{pid}/variants")
async def list_variants(pid: str):
    await guard_member(pid)
    return await db.variants.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(500)


@router.post("/productions/{pid}/variants")
async def create_variant(pid: str, body: VariantIn):
    await guard_plan(pid)
    for mid in body.marks:
        await mark_of(pid, mid)
    doc = {"id": new_id(), "production_id": pid, **body.model_dump(), "created_at": now()}
    await db.variants.insert_one(dict(doc))
    await audit(pid, "create", "variant", doc["id"], body.name)
    return doc


@router.put("/variants/{vid}")
async def put_variant(vid: str, body: VariantIn):
    v = await get_or_404("variants", vid)
    await guard_plan(v["production_id"])
    for mid in body.marks:
        await mark_of(v["production_id"], mid)
    await db.variants.update_one({"id": vid}, {"$set": {**body.model_dump(), "updated_at": now()}})
    await audit(v["production_id"], "update", "variant", vid, body.name)
    return await get_or_404("variants", vid)


@router.get("/productions/{pid}/graph")
async def graph(pid: str, variant_id: Optional[str] = None):
    """Dependency graph with a topological order; Marks disabled by the chosen variant or disabled groups are flagged, never removed."""
    await guard_member(pid)
    readable = await readable_categories(pid)
    deps, edges = await _edges(pid)
    groups = await db.groups.find({"production_id": pid}, {"_id": 0}).to_list(5000)
    var = (await get_or_404("variants", variant_id)) if variant_id else None
    ids = set(edges) | {b for v in edges.values() for b in v} | {x["mark_id"] for g in groups for x in g["members"]}
    marks = {m["id"]: m for m in await db.marks.find({"production_id": pid}, {"_id": 0}).to_list(100000) if m["id"] in ids}
    off_groups = {x["mark_id"] for g in groups if not g.get("enabled", True) for x in g["members"]}
    nodes = []
    for mid, m in marks.items():
        if readable is not None and m["category_id"] not in readable:
            continue
        enabled = (var["marks"].get(mid, True) if var else True) and mid not in off_groups
        nodes.append({"id": mid, "display": m.get("display"), "title": m.get("title", ""), "category_id": m["category_id"], "enabled": enabled})
    indeg = {n["id"]: 0 for n in nodes}
    for a, bs in edges.items():
        for b in bs:
            if a in indeg and b in indeg:
                indeg[b] += 1
    order, queue = [], sorted(k for k, v in indeg.items() if v == 0)
    while queue:
        n = queue.pop(0)
        order.append(n)
        for b in sorted(edges.get(n, ())):
            if b in indeg:
                indeg[b] -= 1
                if indeg[b] == 0:
                    queue.append(b)
    vis = {n["id"] for n in nodes}
    return {"nodes": nodes, "edges": [d for d in deps if d["from_mark_id"] in vis and d["to_mark_id"] in vis], "groups": groups, "order": order,
            "acyclic": len(order) == len(nodes)}


# ---------- templates & exports ----------
class TemplateIn(BaseModel):
    name: str


@router.post("/productions/{pid}/plan-templates")
async def save_plan_template(pid: str, body: TemplateIn):
    """Reusable structure: section tree + checklists (no Marks, no people)."""
    await guard_plan(pid)
    data = {c: await db[c].find({"production_id": pid}, {"_id": 0}).to_list(10000) for c in STRUCTURE_COLLS}
    doc = {"id": new_id(), "kind": "plan", "name": body.name, "data": data, "created_at": now()}
    await db.templates.insert_one(dict(doc))
    await audit(pid, "create", "template", doc["id"], body.name)
    return {k: doc[k] for k in ("id", "kind", "name", "created_at")}


@router.delete("/plan-templates/{tid}")
async def delete_plan_template(tid: str):
    t = await get_or_404("templates", tid)
    if not is_owner() or t.get("kind") != "plan":
        fail("ERR_0x1022", "only the owner can delete plan templates")
    await db.templates.delete_one({"id": tid})
    await audit(None, "delete", "template", tid, t["name"])
    return {"ok": True}


@router.get("/plan-templates")
async def list_plan_templates():
    return await db.templates.find({"kind": "plan"}, {"_id": 0, "data": 0}).sort("created_at", -1).to_list(500)


@router.post("/productions/{pid}/plan-templates/{tid}/apply")
async def apply_plan_template(pid: str, tid: str):
    await guard_plan(pid)
    t = await get_or_404("templates", tid)
    ids = {}

    def nid(old):
        return ids.setdefault(old, new_id()) if old else old
    n = 0
    for s in sorted(t["data"].get("sections", []), key=lambda x: x.get("order_key", 0)):
        await db.sections.insert_one({**s, "id": nid(s["id"]), "parent_id": nid(s.get("parent_id")), "production_id": pid, "script_id": None, "block_id": None})
        n += 1
    for c in t["data"].get("checklists", []):
        await db.checklists.insert_one({**c, "id": nid(c["id"]), "production_id": pid, "items": [{**i, "id": new_id(), "category_id": None} for i in c["items"]]})
        n += 1
    await audit(pid, "apply", "template", tid, t["name"])
    return {"ok": True, "created": n}


def _fmt_ms(ms):
    if ms is None:
        return ""
    s = round(ms / 1000)
    return f"{s // 3600:02d}:{s % 3600 // 60:02d}:{s % 60:02d}"


@router.get("/productions/{pid}/plan-export")
async def plan_export(pid: str, what: str = Query(...), fmt: str = "csv"):
    await guard(pid, "export")
    prod = await get_or_404("productions", pid)
    if what == "running_order":
        ro = await running_order(pid)
        cols = ["order", "kind", "name", "start", "planned", "average"] + [r["name"] for r in ro["runs"]]
        rows = [[i + 1, r["kind"], "  " * r["depth"] + r["name"], _fmt_ms(r["start_ms"]), _fmt_ms(r.get("planned_ms")), _fmt_ms(r["avg_ms"])]
                + [_fmt_ms(r["actual_ms"].get(run["id"])) for run in ro["runs"]] for i, r in enumerate(ro["rows"])]
    elif what == "tasks":
        ts = await list_tasks(pid)
        cols = ["kind", "title", "status", "priority", "assignee", "due", "target", "author", "approved_by", "replies"]
        users = {u["id"]: u["name"] for u in await db.users.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(10000)}
        rows = [[t["kind"], t["title"], t["status"], t["priority"], users.get(t.get("assignee_id"), ""), t.get("due") or "", f"{t['target_type']}:{t.get('target_id') or ''}",
                 t["author"], t.get("approved_by") or "", len(t.get("replies", []))] for t in ts if t.get("visibility") == "shared"]
    elif what == "checklists":
        runs = await list_checklist_runs(pid)
        cols = ["checklist", "session", "item", "required", "done", "by", "at", "note"]
        rows = [[r["name"], r["session"], i["text"], i.get("required", True), i["done"], i.get("by") or "", i.get("at") or "", i.get("note", "")] for r in runs for i in r["items"]]
    elif what == "graph":
        g = await graph(pid)
        names = {n["id"]: n["display"] for n in g["nodes"]}
        cols = ["from", "to", "kind", "delay_ms", "overrides"]
        rows = [[names.get(d["from_mark_id"]), names.get(d["to_mark_id"]), d["kind"], d["delay_ms"], len(d.get("overrides", []))] for d in g["edges"]]
    else:
        fail("ERR_0x100C", f"what {what}")
    await audit(pid, "export", "plan", pid, f"{what}.{fmt}")
    base = f"{prod['name']}-{what}"
    if fmt == "json":
        import json
        return Response(json.dumps([dict(zip(cols, r)) for r in rows], ensure_ascii=False, indent=1), media_type="application/json",
                        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{_q(base)}.json"})
    if fmt == "xlsx":
        from exporters import to_xlsx
        data = to_xlsx([dict(zip(cols, r)) for r in rows], cols, what)
        return Response(data, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{_q(base)}.xlsx"})
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(cols)
    w.writerows(rows)
    return Response("\ufeff" + buf.getvalue(), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": f"attachment; filename*=UTF-8''{_q(base)}.csv"})


def _q(s):
    from urllib.parse import quote
    return quote(s, safe="")


async def seed_plan():
    """Demo planning data for the fictional sample production (idempotent)."""
    p = await db.productions.find_one({"sample": True}, {"_id": 0, "id": 1})
    if not p or await db.sections.count_documents({"production_id": p["id"]}):
        return
    pid = p["id"]
    marks = {m["display"]: m for m in await db.marks.find({"production_id": pid}, {"_id": 0}).to_list(1000)}

    async def sec(name, kind, parent=None, ms=0, order=1):
        d = {"id": new_id(), "production_id": pid, "name": name, "kind": kind, "parent_id": parent, "script_id": None, "block_id": None,
             "planned_ms": ms, "order_key": order, "notes": "", "created_at": now()}
        await db.sections.insert_one(dict(d))
        return d["id"]
    a1 = await sec("Akte 1 — De nacht", "act", order=1)
    s1 = await sec("Scène 1 — Het plein", "scene", a1, 240000, 2)
    await sec("Scène 2 — De lantaarnopstand", "scene", a1, 300000, 3)
    a2 = await sec("Akte 2 — De parade", "act", order=4)
    await sec("Nummer — Lichtjeslied", "number", a2, 210000, 5)
    for i, (disp, start) in enumerate([("LX 001", 0), ("SND 001", 15000), ("VID 001", 32000)]):
        if disp in marks:
            m = marks[disp]
            await db.timings.insert_one({"id": new_id(), "production_id": pid, "mark_id": m["id"], "category_id": m["category_id"], "section_id": s1,
                                         "mode": "relative", "start_ms": start, "end_ms": start + 8000, "planned_ms": 8000, "timecode": None, "fps": None,
                                         "measured_ms": [], "revision": 1, "updated_at": now()})
    await db.checklists.insert_one({"id": new_id(), "production_id": pid, "name": "Pre-show check", "phase": "pre_show", "recurring": True, "created_at": now(),
                                    "items": [{"id": new_id(), "text": t, "required": True, "category_id": None} for t in
                                              ("Noodverlichting getest", "Rookdetectie in overleg met zaal", "Intercom check alle posten", "Lantaarnpaal preset geladen")]})
    lx, snd = marks.get("LX 001"), marks.get("SND 001")
    if lx and snd:
        await db.groups.insert_one({"id": new_id(), "production_id": pid, "name": "Opening plein", "parent_id": None, "mode": "parallel", "delay_ms": 0,
                                    "optional": False, "enabled": True, "master_mark_id": lx["id"], "confirmations": {}, "created_at": now(),
                                    "members": [{"mark_id": lx["id"], "order": 0, "delay_ms": 0, "requires_ack": True},
                                                {"mark_id": snd["id"], "order": 1, "delay_ms": 0, "requires_ack": True}]})
