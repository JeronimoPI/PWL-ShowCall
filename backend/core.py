import asyncio
import os
import re
from contextvars import ContextVar
import uuid
from datetime import datetime, timezone
from pathlib import Path
from dotenv import load_dotenv
from fastapi import HTTPException
from motor.motor_asyncio import AsyncIOMotorClient

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

DATA_DIR = Path(os.environ['DATA_DIR'])
FILES_DIR = DATA_DIR / 'files'
FILES_DIR.mkdir(parents=True, exist_ok=True)
STORE = os.environ['STORE']
if STORE == "sqlite":
    from store_sqlite import SqliteStore
    db = client = SqliteStore(DATA_DIR / "project.db")
else:
    client = AsyncIOMotorClient(os.environ['MONGO_URL'])
    db = client[os.environ['DB_NAME']]

ERRORS = {
    "ERR_0x1001": (404, "Not found"),
    "ERR_0x1002": (409, "Duplicate cue number in category"),
    "ERR_0x1003": (423, "Mark number is locked"),
    "ERR_0x1004": (415, "Unsupported file format"),
    "ERR_0x1005": (422, "Required field missing"),
    "ERR_0x1006": (401, "Wrong or missing package password"),
    "ERR_0x1007": (403, "Module disabled for this production"),
    "ERR_0x1008": (409, "Module dependency not satisfied"),
    "ERR_0x1009": (409, "Category still has Marks"),
    "ERR_0x100A": (422, "Invalid number format"),
    "ERR_0x100B": (501, "OCR engine not installed"),
    "ERR_0x100C": (422, "Could not parse import file"),
    "ERR_0x100D": (409, "Revision conflict: the Mark was changed elsewhere"),
    "ERR_0x100E": (422, "Unsafe or corrupt package"),
    "ERR_0x100F": (409, "Package schema is newer than this app"),
    "ERR_0x1020": (401, "Token revoked, expired or invalid"),
    "ERR_0x1021": (401, "Pairing or sign-in required"),
    "ERR_0x1022": (403, "Permission denied"),
    "ERR_0x1023": (401, "Pairing code invalid, used or expired"),
    "ERR_0x1024": (422, "Command not allowed in the offline queue"),
    "ERR_0x1025": (423, "Script version is locked or not editable"),
    "ERR_0x1026": (422, "Unsafe network binding"),
    "ERR_0x1030": (409, "Cycle detected"),
    "ERR_0x1031": (422, "Safety logic cannot be overridden"),
    "ERR_0x1032": (409, "Approval required"),
    "ERR_0x1033": (422, "Individual confirmation required"),
    "ERR_0x1034": (409, "Section has sub-sections"),
    "ERR_0x1035": (409, "A checklist run already exists for this session"),
    "ERR_0x1060": (409, "Cluster role change not allowed"),
    "ERR_0x1061": (409, "Takeover refused: old primary not fenced and not confirmed down"),
    "ERR_0x1062": (424, "Primary not reachable for replication"),
    "ERR_0x1063": (422, "Signature invalid or untrusted"),
    "ERR_0x1064": (409, "Update not compatible with this data version"),
    "ERR_0x1065": (423, "No updates or restarts while a show session runs"),
    "ERR_0x1066": (422, "Plugin failed (isolated)"),
    "ERR_0x1050": (409, "AI is off for this production — no provider traffic"),
    "ERR_0x1051": (409, "No consent for sending data to an external AI provider"),
    "ERR_0x1052": (423, "AI is paused while a show session runs"),
    "ERR_0x1053": (424, "AI provider rejected the key or no key is set"),
    "ERR_0x1054": (429, "AI rate limit, quota or budget reached"),
    "ERR_0x1055": (424, "AI provider error or invalid AI configuration"),
    "ERR_0x1056": (409, "Suggestion already decided"),
    "ERR_0x1057": (409, "Push-to-talk unavailable"),
    "ERR_0x1040": (423, "Edits are locked while a show session is running"),
    "ERR_0x1041": (409, "Invalid show state transition"),
    "ERR_0x1042": (422, "Explicit confirmation required"),
    "ERR_0x1043": (409, "Stale live action rejected, never replayed"),
    "ERR_0x1044": (409, "Another rehearsal or show session is already running"),
    "ERR_0x1045": (422, "Safety-critical output is not allowed"),
    "ERR_0x1046": (422, "Invalid output device or action"),
    "ERR_0x1047": (409, "Session is not running"),
    "ERR_0x1048": (501, "Protocol not available until hardware validation"),
}
SCHEMA_VERSION = 1
MAX_PACKAGE_BYTES = 2 * 1024 ** 3

MODULE_DEPS = {"adapters": ["data_import"], "ocr": ["scripts"]}
DEFAULT_MODULES = {"scripts": True, "annotations": True, "data_import": True, "adapters": True, "export": True, "ocr": False}


def fail(code: str, extra: str = ""):
    status, msg = ERRORS[code]
    raise HTTPException(status_code=status, detail={"code": code, "message": f"{msg}{': ' + extra if extra else ''}"})


def now() -> str:
    return datetime.now(timezone.utc).isoformat()


def new_id() -> str:
    return str(uuid.uuid4())


async def get_or_404(coll: str, _id: str) -> dict:
    doc = await db[coll].find_one({"id": _id}, {"_id": 0})
    if not doc:
        fail("ERR_0x1001", f"{coll}/{_id}")
    return doc


PRINCIPAL = ContextVar("principal", default=None)
OPERATION = ContextVar("operation", default=None)
SUBSCRIBERS: dict = {}
_seq_lock = asyncio.Lock()
_seq: dict = {}


def publish(pid, ev):
    for q in list(SUBSCRIBERS.get(pid, ())):
        q.put_nowait(ev)


async def emit(production_id, action, entity, entity_id, category_id=None, revision=None, actor="local", device=None):
    """Append a monotone per-production event (spec 02: lastEventSeq, missed events) and push it to live subscribers."""
    async with _seq_lock:
        if production_id not in _seq:
            last = await db.events.find({"production_id": production_id}, {"_id": 0, "seq": 1}).sort("seq", -1).limit(1).to_list(1)
            _seq[production_id] = last[0]["seq"] if last else 0
        _seq[production_id] += 1
        ev = {"id": new_id(), "production_id": production_id, "seq": _seq[production_id], "action": action, "entity": entity,
              "entity_id": entity_id, "category_id": category_id, "revision": revision, "actor": actor, "device_id": device,
              "operation_id": OPERATION.get(), "at": now()}
        await db.events.insert_one(dict(ev))
    publish(production_id, ev)
    return ev


async def audit(production_id, action, entity, entity_id, detail="", category_id=None, revision=None):
    p = PRINCIPAL.get() or {}
    actor, device = p.get("name", "local"), p.get("device_id")
    await db.audit.insert_one({"id": new_id(), "production_id": production_id, "action": action, "entity": entity, "entity_id": entity_id,
                               "detail": str(detail)[:500], "user": actor, "user_id": p.get("user_id"), "device_id": device,
                               "operation_id": OPERATION.get(), "at": now()})
    if production_id:
        await emit(production_id, action, entity, entity_id, category_id, revision, actor, device)


def parse_number(s):
    if s is None or str(s).strip() == "":
        return None
    m = re.fullmatch(r"\s*[A-Za-z]*\s*0*(\d+)(?:\.(\d+))?\s*", str(s))
    if not m:
        fail("ERR_0x100A", str(s))
    return int(m.group(1)), (int(m.group(2)) if m.group(2) is not None else None)


def fmt_number(cat: dict, major, minor) -> str:
    if major is None:
        return f"{cat['prefix']} —"
    pad = int(cat.get("padding", 3))
    s = f"{cat['prefix']} {int(major):0{pad}d}"
    return s + (f".{minor}" if minor is not None else "")


def sort_key(anchor: dict, blocks_index: dict) -> float:
    t = anchor.get("type")
    if t == "text":
        b = blocks_index.get(anchor.get("block_id"))
        if b is None:
            return 1e12
        return b["page"] * 1_000_000 + b["i"] * 100 + min(int(anchor.get("start", 0)), 99)
    if t == "point":
        return int(anchor.get("page", 1)) * 1_000_000 + float(anchor.get("y", 0)) * 999_000
    return 1e12


async def blocks_index_for(script_id):
    if not script_id:
        return {}
    s = await db.scripts.find_one({"id": script_id}, {"_id": 0, "blocks": 1})
    return {b["id"]: {"page": b["page"], "i": i, "text": b["text"]} for i, b in enumerate((s or {}).get("blocks", []))}


def enrich_anchor(anchor: dict, idx: dict) -> dict:
    """Add quote/prefix/suffix context (spec 02 anchors) so Marks can be re-anchored on new script versions."""
    if anchor.get("type") != "text" or anchor.get("block_id") not in idx:
        return anchor
    text = idx[anchor["block_id"]]["text"]
    a, z = max(0, int(anchor.get("start", 0))), min(len(text), int(anchor.get("end", anchor.get("start", 0))))
    return {**anchor, "start": a, "end": z, "quote": text[a:z], "prefix": text[max(0, a - 32):a], "suffix": text[z:z + 32],
            "page": idx[anchor["block_id"]]["page"]}


async def insert_number(cat, script_id, key):
    """Auto number by position: append at the end, or insert between neighbours (LX 002 < new < LX 003 → LX 002.1)."""
    q = {"category_id": cat["id"], "major": {"$ne": None}}
    same = [m for m in await db.marks.find(q, {"_id": 0, "major": 1, "minor": 1, "sort_key": 1, "script_id": 1}).to_list(100000)
            if m.get("script_id") == script_id and m.get("sort_key", 1e12) < 1e12]
    after = sorted((m for m in same if m["sort_key"] > key), key=lambda m: m["sort_key"])
    if not after or key >= 1e12:
        return await next_number(cat)
    before = [m for m in same if m["sort_key"] <= key]
    nxt = after[0]
    base = max(before, key=lambda m: m["sort_key"])["major"] if before else nxt["major"] - 1
    step = int(cat.get("step", 1)) or 1
    taken = {(m["major"], m["minor"]) for m in await db.marks.find({"category_id": cat["id"]}, {"_id": 0, "major": 1, "minor": 1}).to_list(100000)}
    if base + step < nxt["major"] and (base + step, None) not in taken and before:
        return base + step, None
    minor = 1
    while (base, minor) in taken:
        minor += 1
    return max(base, 0), minor


async def ensure_unique(cat, major, minor, exclude_id=None):
    if major is None:
        return
    q = {"category_id": cat["id"], "major": major, "minor": minor}
    if exclude_id:
        q["id"] = {"$ne": exclude_id}
    if await db.marks.find_one(q, {"_id": 1}):
        fail("ERR_0x1002", fmt_number(cat, major, minor))


async def next_number(cat):
    last = await db.marks.find({"category_id": cat["id"], "major": {"$ne": None}}, {"_id": 0, "major": 1}).sort("major", -1).limit(1).to_list(1)
    if not last:
        return int(cat.get("start", 1)), None
    step = int(cat.get("step", 1)) or 1
    return last[0]["major"] + step, None


def apply_fields(cat, fields: dict, creating: bool):
    out = dict(fields or {})
    for f in cat.get("fields", []):
        if creating and f["key"] not in out and f.get("default") not in (None, ""):
            out[f["key"]] = f["default"]
        if f.get("required") and out.get(f["key"]) in (None, "", []):
            fail("ERR_0x1005", f["label"])
    return out


async def production_counts(pid):
    return {
        "scripts": await db.scripts.count_documents({"production_id": pid}),
        "marks": await db.marks.count_documents({"production_id": pid}),
        "categories": await db.categories.count_documents({"production_id": pid}),
    }


async def snapshot(pid) -> dict:
    prod = await get_or_404("productions", pid)
    out = {"production": prod}
    for coll in ("categories", "scripts", "marks", "annotations") + PLAN_COLLS:
        q = {"production_id": pid, **({"visibility": {"$ne": "private"}} if coll == "tasks" else {})}
        out[coll] = await db[coll].find(q, {"_id": 0}).to_list(100000)
    return out


# Gate 3 production-planning collections (F12/F13/F18). Private notes never leave the host in snapshots/packages.
PLAN_COLLS = ("sections", "timings", "runs", "tasks", "checklists", "checklist_runs", "groups", "dependencies", "variants", "output_devices", "output_maps")
# Gate 4 session history: stays on the host (reports are the export), removed with the production.
LIVE_COLLS = ("sessions", "session_marks", "show_events", "dispatches", "live_ops")
# Gate 5: AI (keys never leave the host), chat history; removed with the production, never packaged.
ADV_COLLS = ("ai_settings", "ai_keys", "ai_runs", "ai_suggestions", "ai_usage", "ai_cache", "channels", "messages", "chat_prefs")


async def ensure_editable(pid):
    """Show lock (F07): no Mark/script edits while a show-mode session runs."""
    p = await db.productions.find_one({"id": pid}, {"_id": 0, "live_lock": 1})
    if p and p.get("live_lock"):
        fail("ERR_0x1040")


async def create_restore_point(pid, label, auto=True):
    snap = await snapshot(pid)
    rp = {"id": new_id(), "production_id": pid, "label": label, "auto": auto, "at": now(), "data": snap,
          "counts": {k: len(v) for k, v in snap.items() if isinstance(v, list)}}
    await db.restore_points.insert_one(rp)
    olds = await db.restore_points.find({"production_id": pid, "auto": True}, {"_id": 0, "id": 1}).sort("at", -1).skip(20).to_list(1000)
    if olds:
        await db.restore_points.delete_many({"id": {"$in": [o["id"] for o in olds]}})
    return rp["id"]
