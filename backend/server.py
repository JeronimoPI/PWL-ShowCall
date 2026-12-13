import asyncio
import hashlib
import zipfile
import json
import logging
import os
import re
from urllib.parse import quote
from contextlib import suppress
from typing import Optional
from fastapi import FastAPI, APIRouter, UploadFile, File, Form, Query, Depends, HTTPException
from fastapi.responses import Response, FileResponse
from pydantic import BaseModel, Field
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

from core import (db, client, FILES_DIR, fail, now, new_id, get_or_404, audit, parse_number, fmt_number, sort_key,
                  blocks_index_for, enrich_anchor, insert_number, ensure_unique, next_number, apply_fields, production_counts, snapshot,
                  create_restore_point, STORE, SCHEMA_VERSION, DATA_DIR, MODULE_DEPS, DEFAULT_MODULES, ERRORS)
from templates import FIELD_TEMPLATES
from extract import detect, extract, ocr_available
import exporters as ex
import local_store
import importers as im
from seed import seed_sample, make_categories
from core import OPERATION
from authz import resolve_principal, guard, guard_member, readable_categories, is_owner, current, membership
import collab
import versions
import production
import showlive
import ai
import intercom
import branding
import reliability
import signoff
from core import PLAN_COLLS, LIVE_COLLS, ADV_COLLS, ensure_editable

INDEXES = {
    "productions": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("updated_at", DESCENDING)])],
    "scripts": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("production_id", ASCENDING)])],
    "categories": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("production_id", ASCENDING), ("order", ASCENDING)])],
    "marks": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("production_id", ASCENDING), ("sort_key", ASCENDING)]),
              IndexModel([("category_id", ASCENDING), ("major", DESCENDING)]), IndexModel([("script_id", ASCENDING)])],
    "annotations": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("script_id", ASCENDING)])],
    "imports": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("production_id", ASCENDING), ("at", DESCENDING)])],
    "audit": [IndexModel([("production_id", ASCENDING), ("at", DESCENDING)])],
    "restore_points": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("production_id", ASCENDING), ("at", DESCENDING)])],
    "templates": [IndexModel([("id", ASCENDING)], unique=True)],
    "events": [IndexModel([("production_id", ASCENDING), ("seq", ASCENDING)], unique=True)],
    "operations": [IndexModel([("production_id", ASCENDING), ("operation_id", ASCENDING)], unique=True)],
    "devices": [IndexModel([("token_hash", ASCENDING)]), IndexModel([("user_id", ASCENDING)])],
    "memberships": [IndexModel([("production_id", ASCENDING), ("user_id", ASCENDING)], unique=True)],
    "script_versions": [IndexModel([("script_id", ASCENDING), ("version", DESCENDING)])],
    "sessions": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("production_id", ASCENDING), ("started_at", DESCENDING)])],
    "session_marks": [IndexModel([("session_id", ASCENDING), ("order", ASCENDING)])],
    "show_events": [IndexModel([("session_id", ASCENDING), ("seq", ASCENDING)], unique=True)],
    "dispatches": [IndexModel([("id", ASCENDING)], unique=True), IndexModel([("session_id", ASCENDING)])],
    "live_ops": [IndexModel([("session_id", ASCENDING), ("operation_id", ASCENDING)], unique=True)],
}

app = FastAPI(title="PWL Show Script Manager host API")
api = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])
log = logging.getLogger("ssm")


# ---------- models ----------
class ProductionIn(BaseModel):
    name: str
    description: str = ""
    venues: list[str] = []
    run_periods: list[str] = []
    variants: list[str] = []
    template_id: Optional[str] = None


class ProductionPatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    venues: Optional[list[str]] = None
    run_periods: Optional[list[str]] = None
    variants: Optional[list[str]] = None
    archived: Optional[bool] = None
    modules: Optional[dict[str, bool]] = None


class DuplicateIn(BaseModel):
    mode: str = "structure"
    name: Optional[str] = None


class CategoryIn(BaseModel):
    name: str
    prefix: str
    color: str = "#94A3B8"
    icon: str = "Tag"
    display: str = "inline"
    visible: bool = True
    numbering: str = "auto"
    start: int = 1
    step: int = 1
    padding: int = 3
    template: Optional[str] = None
    fields: Optional[list[dict]] = None


class CategoryPatch(BaseModel):
    name: Optional[str] = None
    prefix: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    display: Optional[str] = None
    visible: Optional[bool] = None
    numbering: Optional[str] = None
    start: Optional[int] = None
    step: Optional[int] = None
    padding: Optional[int] = None
    order: Optional[int] = None
    fields: Optional[list[dict]] = None


class RenumberIn(BaseModel):
    start: int = 1
    step: int = 1
    script_id: Optional[str] = None


class MarkIn(BaseModel):
    production_id: str
    script_id: Optional[str] = None
    category_id: str
    anchor: dict = Field(default_factory=lambda: {"type": "unplaced"})
    number: Optional[str] = None
    title: str = ""
    description: str = ""
    fields: dict = {}
    locked: bool = False
    external_ref: str = ""
    display_mode: str = ""
    translations: dict = {}


class MarkPatch(BaseModel):
    category_id: Optional[str] = None
    anchor: Optional[dict] = None
    number: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    fields: Optional[dict] = None
    locked: Optional[bool] = None
    external_ref: Optional[str] = None
    display_mode: Optional[str] = None
    translations: Optional[dict] = None
    expected_revision: Optional[int] = None


class AnnotationIn(BaseModel):
    production_id: str
    script_id: str
    surface: str = "inline"
    page: int = 1
    tool: str
    points: list[list[float]] = []
    text: str = ""
    style: dict = {}
    layer: str = "personal"
    category_id: Optional[str] = None
    mark_id: Optional[str] = None
    group_id: Optional[str] = None
    symbol: Optional[str] = None


class AnnotationPatch(BaseModel):
    points: Optional[list[list[float]]] = None
    text: Optional[str] = None
    style: Optional[dict] = None
    layer: Optional[str] = None
    category_id: Optional[str] = None
    mark_id: Optional[str] = None
    group_id: Optional[str] = None


class ImportIn(BaseModel):
    production_id: str
    script_id: Optional[str] = None
    rows: list[dict]
    mapping: dict
    default_category_id: Optional[str] = None
    mode: str = "create"
    update_fields: list[str] = []
    source_name: str = "import"
    adapter: str = "generic"


class TemplateIn(BaseModel):
    name: str
    kind: str = "production"
    source_production_id: Optional[str] = None
    source_category_id: Optional[str] = None


class RestorePointIn(BaseModel):
    label: str = "Handmatig herstelpunt"


# ---------- helpers ----------
def disposition(name: str, ext: str, kind: str = "attachment") -> dict:
    ascii_name = re.sub(r'[^A-Za-z0-9 ._()-]+', "_", name).strip() or "export"
    return {"Content-Disposition": f"{kind}; filename=\"{ascii_name}.{ext}\"; filename*=UTF-8''{quote(name)}.{ext}"}


async def module_on(pid, key):
    p = await get_or_404("productions", pid)
    if not p.get("modules", DEFAULT_MODULES).get(key, True):
        fail("ERR_0x1007", key)
    return p


async def touch(pid):
    await db.productions.update_one({"id": pid}, {"$set": {"updated_at": now()}})


async def save_file(data: bytes) -> str:
    return local_store.put(data)


async def clone_production(snap: dict, name: str, mode: str, files: dict = None, sample=False):
    pid = new_id()
    ids = {}
    nid = lambda old: ids.setdefault(old, new_id()) if old else old
    prod = {k: v for k, v in snap["production"].items() if k != "id"}
    prod.update({"id": pid, "name": name, "archived": False, "sample": sample, "created_at": now(), "updated_at": now()})
    prod.setdefault("modules", dict(DEFAULT_MODULES))
    await db.productions.insert_one(prod)
    for c in snap.get("categories", []):
        await db.categories.insert_one({**c, "id": nid(c["id"]), "production_id": pid})
    if mode == "full":
        for data in (files or {}).values():
            await save_file(data)
        for s in snap.get("scripts", []):
            await db.scripts.insert_one({**s, "id": nid(s["id"]), "production_id": pid})
        for m in snap.get("marks", []):
            await db.marks.insert_one({**m, "id": nid(m["id"]), "production_id": pid, "script_id": nid(m.get("script_id")),
                                       "category_id": nid(m["category_id"])})
        for a in snap.get("annotations", []):
            await db.annotations.insert_one({**a, "id": nid(a["id"]), "production_id": pid, "script_id": nid(a["script_id"]),
                                             "category_id": nid(a.get("category_id")), "mark_id": nid(a.get("mark_id"))})
    for coll in PLAN_COLLS:
        if mode != "full" and coll not in production.STRUCTURE_COLLS:
            continue
        for d in snap.get(coll, []):
            await db[coll].insert_one(remap_plan(d, nid, pid, mode))
    await audit(pid, "create", "production", pid, f"from {snap['production'].get('name')} ({mode})")
    return pid


def remap_plan(d, nid, pid, mode):
    """Copy a planning document into a cloned production with every reference re-pointed to the new ids."""
    d = {**d, "id": nid(d["id"]), "production_id": pid}
    for k in ("parent_id", "section_id", "mark_id", "from_mark_id", "to_mark_id", "category_id", "checklist_id", "master_mark_id", "target_id", "device_id"):
        if d.get(k):
            d[k] = nid(d[k])
    if "protocol" in d:  # imported/cloned output devices always arrive disabled (no surprise output on another network)
        d.update(enabled=False, disconnected=False)
    if mode != "full":
        d.update(script_id=None, block_id=None) if "block_id" in d else None
        if "items" in d:
            d["items"] = [{**i, "category_id": nid(i.get("category_id"))} for i in d["items"]]
        return d
    if d.get("script_id"):
        d["script_id"] = nid(d["script_id"])
    if "members" in d:
        d["members"] = [{**m, "mark_id": nid(m["mark_id"])} for m in d["members"]]
        d["confirmations"] = {}
    if "marks" in d and isinstance(d["marks"], dict):
        d["marks"] = {nid(k): v for k, v in d["marks"].items()}
    if "section_ms" in d:
        d["section_ms"] = {nid(k): v for k, v in d["section_ms"].items()}
    if "items" in d:
        d["items"] = [{**i, "category_id": nid(i.get("category_id"))} for i in d["items"]]
    return d


# ---------- meta ----------
@api.get("/")
async def root():
    return {"app": "PWL Show Script Manager", "mode": "standalone", "ocr": ocr_available(), "store": STORE, "schema_version": SCHEMA_VERSION, "errors": {k: v[1] for k, v in ERRORS.items()}}


@api.get("/field-templates")
async def field_templates():
    return FIELD_TEMPLATES


# ---------- productions ----------
@api.get("/productions")
async def list_productions(archived: bool = False):
    prods = await db.productions.find({"archived": archived}, {"_id": 0}).sort("updated_at", -1).to_list(1000)
    if not is_owner():
        prods = [p for p in prods if await membership(p["id"])]
    for p in prods:
        p["counts"] = await production_counts(p["id"])
    return prods


@api.post("/productions")
async def create_production(body: ProductionIn):
    pid = new_id()
    doc = {"id": pid, **body.model_dump(exclude={"template_id"}), "archived": False, "sample": False,
           "modules": dict(DEFAULT_MODULES), "created_at": now(), "updated_at": now()}
    if body.template_id:
        tpl = await get_or_404("templates", body.template_id)
        doc["modules"] = tpl.get("modules", doc["modules"])
        await db.productions.insert_one(dict(doc))
        for c in tpl.get("categories", []):
            await db.categories.insert_one({**c, "id": new_id(), "production_id": pid})
    else:
        await db.productions.insert_one(dict(doc))
        await make_categories(pid)
    await audit(pid, "create", "production", pid, body.name)
    return await get_or_404("productions", pid)


@api.get("/productions/{pid}")
async def get_production(pid: str):
    p = await get_or_404("productions", pid)
    await guard_member(pid)
    p["counts"] = await production_counts(pid)
    return p


@api.patch("/productions/{pid}")
async def patch_production(pid: str, body: ProductionPatch):
    p = await get_or_404("productions", pid)
    upd = body.model_dump(exclude_none=True)
    if "modules" in upd:
        mods = {**p.get("modules", DEFAULT_MODULES), **upd["modules"]}
        for mod, deps in MODULE_DEPS.items():
            if mods.get(mod) and not all(mods.get(d) for d in deps):
                fail("ERR_0x1008", f"{mod} → {', '.join(deps)}")
        upd["modules"] = mods
    upd["updated_at"] = now()
    await db.productions.update_one({"id": pid}, {"$set": upd})
    await audit(pid, "update", "production", pid, list(upd.keys()))
    return await get_production(pid)


@api.delete("/productions/{pid}")
async def delete_production(pid: str):
    await get_or_404("productions", pid)
    for coll in ("categories", "scripts", "marks", "annotations", "imports", "restore_points", "audit") + PLAN_COLLS + LIVE_COLLS + ADV_COLLS:
        await db[coll].delete_many({"production_id": pid})
    await db.productions.delete_one({"id": pid})
    return {"ok": True}


@api.post("/productions/{pid}/duplicate")
async def duplicate_production(pid: str, body: DuplicateIn):
    snap = await snapshot(pid)
    files = {}
    if body.mode == "full":
        for s in snap["scripts"]:
            p = FILES_DIR / s["sha256"]
            if p.exists():
                files[s["sha256"]] = p.read_bytes()
    new_pid = await clone_production(snap, body.name or f"{snap['production']['name']} (kopie)", body.mode, files)
    return await get_or_404("productions", new_pid)


@api.get("/productions/{pid}/audit")
async def get_audit(pid: str, limit: int = Query(200, le=1000)):
    await guard(pid, "admin")
    return await db.audit.find({"production_id": pid}, {"_id": 0}).sort("at", -1).limit(limit).to_list(limit)


# ---------- restore points ----------
@api.get("/productions/{pid}/restore-points")
async def list_rps(pid: str):
    return await db.restore_points.find({"production_id": pid}, {"_id": 0, "data": 0}).sort("at", -1).to_list(200)


@api.post("/productions/{pid}/restore-points")
async def add_rp(pid: str, body: RestorePointIn):
    rid = await create_restore_point(pid, body.label, auto=False)
    await audit(pid, "create", "restore_point", rid, body.label)
    return {"id": rid}


@api.post("/restore-points/{rid}/restore")
async def restore_rp(rid: str):
    rp = await db.restore_points.find_one({"id": rid}, {"_id": 0})
    if not rp:
        fail("ERR_0x1001", rid)
    pid = rp["production_id"]
    await ensure_editable(pid)
    await create_restore_point(pid, "Automatisch: vóór herstel")
    data = rp["data"]
    for coll in ("categories", "scripts", "marks", "annotations") + PLAN_COLLS:
        if coll in PLAN_COLLS and coll not in data:
            continue  # restore point made before gate 3: leave planning data untouched
        await db[coll].delete_many({"production_id": pid, **({"visibility": {"$ne": "private"}} if coll == "tasks" else {})})
        if data.get(coll):
            await db[coll].insert_many([dict(d) for d in data[coll]])
    prod = {k: v for k, v in data["production"].items()}
    prod["updated_at"] = now()
    await db.productions.replace_one({"id": pid}, prod)
    await audit(pid, "restore", "restore_point", rid, rp["label"])
    return {"ok": True}


# ---------- templates ----------
@api.get("/templates")
async def list_templates():
    return await db.templates.find({}, {"_id": 0}).sort("name", 1).to_list(500)


@api.post("/templates")
async def create_template(body: TemplateIn):
    tpl = {"id": new_id(), "name": body.name, "kind": body.kind, "created_at": now()}
    if body.kind == "production" and body.source_production_id:
        p = await get_or_404("productions", body.source_production_id)
        tpl["modules"] = p.get("modules", DEFAULT_MODULES)
        tpl["categories"] = [{k: v for k, v in c.items() if k not in ("id", "production_id")}
                             for c in await db.categories.find({"production_id": p["id"]}, {"_id": 0}).to_list(1000)]
    elif body.kind == "category" and body.source_category_id:
        c = await get_or_404("categories", body.source_category_id)
        tpl["categories"] = [{k: v for k, v in c.items() if k not in ("id", "production_id")}]
    await db.templates.insert_one(dict(tpl))
    tpl.pop("_id", None)
    return tpl


@api.delete("/templates/{tid}")
async def delete_template(tid: str):
    await db.templates.delete_one({"id": tid})
    return {"ok": True}


# ---------- scripts ----------
@api.get("/productions/{pid}/scripts")
async def list_scripts(pid: str):
    await guard_member(pid)
    return await db.scripts.find({"production_id": pid}, {"_id": 0, "blocks": 0}).sort("created_at", 1).to_list(500)


@api.post("/productions/{pid}/scripts")
async def upload_script(pid: str, file: UploadFile = File(...), ocr: bool = Form(False)):
    await guard(pid, "manage_scripts")
    await module_on(pid, "scripts")
    fmt = detect(file.filename)
    data = await file.read()
    if fmt == "image" and ocr and not ocr_available():
        fail("ERR_0x100B")
    sha = await save_file(data)
    blocks, pages, note = extract(fmt, data)
    sid = new_id()
    doc = {"id": sid, "production_id": pid, "name": file.filename, "format": fmt, "sha256": sha, "size": len(data),
           "mime": file.content_type, "page_count": pages, "blocks": blocks, "note": note, "created_at": now()}
    await db.scripts.insert_one(dict(doc))
    await audit(pid, "import", "script", sid, f"{file.filename} sha256={sha[:12]}")
    await touch(pid)
    doc.pop("_id", None)
    doc.pop("blocks")
    return doc


@api.get("/scripts/{sid}")
async def get_script(sid: str):
    s = await get_or_404("scripts", sid)
    await guard_member(s["production_id"])
    return s


@api.get("/scripts/{sid}/file")
async def script_file(sid: str):
    s = await get_or_404("scripts", sid)
    await guard_member(s["production_id"])
    p = FILES_DIR / s["sha256"]
    if not p.exists():
        fail("ERR_0x1001", "file")
    return FileResponse(p, media_type=s.get("mime") or "application/octet-stream", filename=s["name"])


@api.get("/scripts/{sid}/verify")
async def verify_script(sid: str):
    s = await get_or_404("scripts", sid)
    await guard_member(s["production_id"])
    p = FILES_DIR / s["sha256"]
    actual = hashlib.sha256(p.read_bytes()).hexdigest() if p.exists() else None
    return {"expected": s["sha256"], "actual": actual, "unchanged": actual == s["sha256"]}


@api.delete("/scripts/{sid}")
async def delete_script(sid: str):
    s = await get_or_404("scripts", sid)
    await guard(s["production_id"], "manage_scripts")
    await create_restore_point(s["production_id"], f"Automatisch: vóór verwijderen script {s['name']}")
    await db.marks.delete_many({"script_id": sid})
    await db.annotations.delete_many({"script_id": sid})
    await db.scripts.delete_one({"id": sid})
    await audit(s["production_id"], "delete", "script", sid, s["name"])
    return {"ok": True}


@api.post("/attachments")
async def upload_attachment(file: UploadFile = File(...)):
    if not is_owner() and not await db.memberships.find_one({"user_id": current()["user_id"]}, {"_id": 1}):
        await guard("-", "create")
    data = await file.read()
    return {"sha256": await save_file(data), "name": file.filename, "size": len(data), "mime": file.content_type}


@api.get("/attachments/{sha}")
async def get_attachment(sha: str, name: str = "attachment"):
    p = FILES_DIR / sha
    if len(sha) != 64 or not p.exists():
        fail("ERR_0x1001", "attachment")
    if not is_owner():
        await guard_blob(sha)
    return FileResponse(p, filename=name)


# ---------- categories ----------
@api.get("/productions/{pid}/categories")
async def list_categories(pid: str):
    await guard_member(pid)
    readable = await readable_categories(pid)
    cats = await db.categories.find({"production_id": pid}, {"_id": 0}).sort("order", 1).to_list(1000)
    return [c for c in cats if readable is None or c["id"] in readable]


@api.post("/productions/{pid}/categories")
async def create_category(pid: str, body: CategoryIn):
    await get_or_404("productions", pid)
    await guard(pid, "manage_categories")
    count = await db.categories.count_documents({"production_id": pid})
    fields = body.fields if body.fields is not None else [dict(f) for f in FIELD_TEMPLATES.get(body.template or "", [])]
    doc = {"id": new_id(), "production_id": pid, **body.model_dump(exclude={"fields"}), "fields": fields, "order": count, "created_at": now()}
    await db.categories.insert_one(dict(doc))
    doc.pop("_id", None)
    await audit(pid, "create", "category", doc["id"], body.name)
    return doc


@api.patch("/categories/{cid}")
async def patch_category(cid: str, body: CategoryPatch):
    c = await get_or_404("categories", cid)
    await guard(c["production_id"], "manage_categories")
    upd = body.model_dump(exclude_none=True)
    await db.categories.update_one({"id": cid}, {"$set": upd})
    c = await get_or_404("categories", cid)
    if "prefix" in upd or "padding" in upd:
        async for m in db.marks.find({"category_id": cid}, {"_id": 0, "id": 1, "major": 1, "minor": 1}):
            await db.marks.update_one({"id": m["id"]}, {"$set": {"display": fmt_number(c, m["major"], m["minor"])}})
    await audit(c["production_id"], "update", "category", cid, list(upd.keys()))
    return c


@api.delete("/categories/{cid}")
async def delete_category(cid: str):
    c = await get_or_404("categories", cid)
    await guard(c["production_id"], "manage_categories")
    if await db.marks.count_documents({"category_id": cid}):
        fail("ERR_0x1009", c["name"])
    await db.categories.delete_one({"id": cid})
    await audit(c["production_id"], "delete", "category", cid, c["name"])
    return {"ok": True}


async def renumber_plan(cid: str, body: RenumberIn):
    c = await get_or_404("categories", cid)
    await guard(c["production_id"], "number", cid)
    q = {"category_id": cid}
    if body.script_id:
        q["script_id"] = body.script_id
    marks = await db.marks.find(q, {"_id": 0}).sort("sort_key", 1).to_list(100000)
    taken = {(m["major"], m["minor"]) for m in marks if m.get("locked")}
    out, n, last = [], body.start, None
    for m in marks:
        if m.get("locked"):
            mine = (m["major"] or 0, m["minor"] or 0)
            out.append({"mark_id": m["id"], "old": m["display"], "new": m["display"], "locked": True, "title": m.get("title", ""), "major": m["major"], "minor": m["minor"],
                        "conflict": last is not None and mine <= last})
            last = mine
            continue
        while (n, None) in taken:
            n += body.step
        out.append({"mark_id": m["id"], "old": m["display"], "new": fmt_number(c, n, None), "locked": False, "title": m.get("title", ""), "major": n, "minor": None, "conflict": False})
        last = (n, 0)
        n += body.step
    seq = [(p["major"] or 0, p["minor"] or 0) for p in out]
    for i, p in enumerate(out):
        if p["locked"]:
            p["conflict"] = any(x >= seq[i] for x in seq[:i]) or any(x <= seq[i] for x in seq[i + 1:])
    return c, out


@api.post("/categories/{cid}/renumber/preview")
async def renumber_preview(cid: str, body: RenumberIn):
    _, plan = await renumber_plan(cid, body)
    return {"changes": plan, "changed": sum(1 for p in plan if p["old"] != p["new"]), "conflicts": sum(1 for p in plan if p["conflict"])}


@api.post("/categories/{cid}/renumber/apply")
async def renumber_apply(cid: str, body: RenumberIn):
    c, plan = await renumber_plan(cid, body)
    await ensure_editable(c["production_id"])
    await create_restore_point(c["production_id"], f"Automatisch: vóór hernummeren {c['prefix']}")
    ids = [p["mark_id"] for p in plan if not p["locked"]]
    await db.marks.update_many({"id": {"$in": ids}}, {"$set": {"major": None, "minor": None}})
    for p in plan:
        if not p["locked"]:
            await db.marks.update_one({"id": p["mark_id"]}, {"$set": {"major": p["major"], "minor": None, "display": p["new"], "updated_at": now()}})
    await audit(c["production_id"], "renumber", "category", cid, f"{len(ids)} marks")
    return {"ok": True, "changed": sum(1 for p in plan if p["old"] != p["new"])}


# ---------- marks ----------
@api.get("/productions/{pid}/marks")
async def list_marks(pid: str, script_id: Optional[str] = None):
    await guard_member(pid)
    readable = await readable_categories(pid)
    q = {"production_id": pid}
    if script_id:
        q["script_id"] = script_id
    ms = await db.marks.find(q, {"_id": 0}).sort([("sort_key", 1), ("display", 1)]).to_list(100000)
    return [m for m in ms if readable is None or m["category_id"] in readable]


@api.post("/marks")
async def create_mark(body: MarkIn):
    cat = await get_or_404("categories", body.category_id)
    if cat["production_id"] != body.production_id:
        fail("ERR_0x1001", "category")
    await ensure_editable(body.production_id)
    await guard(body.production_id, "create", cat["id"])
    if body.number:
        await guard(body.production_id, "number", cat["id"])
    idx = await blocks_index_for(body.script_id)
    anchor = enrich_anchor(body.anchor, idx)
    key = sort_key(anchor, idx)
    if body.number:
        major, minor = parse_number(body.number)
    elif cat.get("numbering", "auto") == "auto":
        major, minor = await insert_number(cat, body.script_id, key)
    else:
        major, minor = None, None
    await ensure_unique(cat, major, minor)
    fields = apply_fields(cat, body.fields, True)
    doc = {"id": new_id(), **body.model_dump(exclude={"number", "fields", "anchor"}), "anchor": anchor, "fields": fields, "major": major, "minor": minor,
           "display": fmt_number(cat, major, minor), "sort_key": key, "revision": 1, "created_at": now(), "updated_at": now()}
    await db.marks.insert_one(dict(doc))
    doc.pop("_id", None)
    await audit(body.production_id, "create", "mark", doc["id"], doc["display"], category_id=cat["id"], revision=1)
    await touch(body.production_id)
    return doc


@api.post("/marks/restore")
async def restore_mark(mark: dict, expected_revision: Optional[int] = None):
    mark.pop("_id", None)
    if not all(k in mark for k in ("id", "production_id", "category_id")):
        fail("ERR_0x100C", "mark snapshot incomplete")
    cat = await get_or_404("categories", mark["category_id"])
    if cat["production_id"] != mark["production_id"]:
        fail("ERR_0x1001", "category")
    cur_full = await db.marks.find_one({"id": mark["id"]}, {"_id": 0})
    if cur_full and cur_full["production_id"] != mark["production_id"]:
        fail("ERR_0x1001", mark["id"])
    await ensure_editable(mark["production_id"])
    await guard(mark["production_id"], "update" if cur_full else "create", cat["id"])
    if cur_full and cur_full["category_id"] != cat["id"]:
        await guard(mark["production_id"], "delete", cur_full["category_id"])
    await ensure_unique(cat, mark.get("major"), mark.get("minor"), mark["id"])
    cur = await db.marks.find_one({"id": mark["id"]}, {"_id": 0, "revision": 1})
    if expected_revision is not None and cur and cur.get("revision", 1) != expected_revision:
        fail("ERR_0x100D", f"r{cur.get('revision', 1)}")
    mark["revision"] = max(int((cur or {}).get("revision", 0)), int(mark.get("revision", 0))) + 1
    await db.marks.replace_one({"id": mark["id"]}, mark, upsert=True)
    await audit(mark["production_id"], "restore", "mark", mark["id"], mark.get("display"), category_id=cat["id"], revision=mark["revision"])
    return mark


@api.patch("/marks/{mid}")
async def patch_mark(mid: str, body: MarkPatch):
    m = await get_or_404("marks", mid)
    await ensure_editable(m["production_id"])
    await guard(m["production_id"], "update", m["category_id"])
    upd = body.model_dump(exclude_none=True)
    if "number" in upd or "locked" in upd:
        await guard(m["production_id"], "number", m["category_id"])
    if upd.get("category_id") and upd["category_id"] != m["category_id"]:
        await guard(m["production_id"], "delete", m["category_id"])
        await guard(m["production_id"], "create", upd["category_id"])
    expected = upd.pop("expected_revision", None)
    if expected is not None and expected != m.get("revision", 1):
        fail("ERR_0x100D", f"{m['display']} r{m.get('revision', 1)}")
    cat = await get_or_404("categories", upd.get("category_id", m["category_id"]))
    if "number" in upd or "category_id" in upd:
        if m.get("locked") and upd.get("locked") is not False:
            fail("ERR_0x1003", m["display"])
        if "number" in upd:
            major, minor = parse_number(upd.pop("number"))
        elif cat.get("numbering", "auto") == "auto":
            major, minor = await next_number(cat)
        else:
            major, minor = m["major"], m["minor"]
        await ensure_unique(cat, major, minor, mid)
        upd.update({"major": major, "minor": minor, "display": fmt_number(cat, major, minor)})
    if "fields" in upd:
        upd["fields"] = apply_fields(cat, {**m.get("fields", {}), **upd["fields"]}, False)
    if "anchor" in upd:
        idx = await blocks_index_for(m.get("script_id"))
        upd["anchor"] = enrich_anchor(upd["anchor"], idx)
        upd["sort_key"] = sort_key(upd["anchor"], idx)
        upd.update(anchor_review=None, review_candidate=None)
    upd["updated_at"] = now()
    upd["revision"] = int(m.get("revision", 1)) + 1
    await db.marks.update_one({"id": mid}, {"$set": upd})
    await audit(m["production_id"], "update", "mark", mid, list(upd.keys()), category_id=upd.get("category_id", m["category_id"]), revision=upd["revision"])
    return await get_or_404("marks", mid)


@api.post("/marks/{mid}/copy")
async def copy_mark(mid: str, anchor: Optional[dict] = None):
    m = await get_or_404("marks", mid)
    cat = await get_or_404("categories", m["category_id"])
    base_minor = m["minor"] or 0
    major, minor = m["major"], base_minor + 1
    while await db.marks.find_one({"category_id": cat["id"], "major": major, "minor": minor}, {"_id": 1}):
        minor += 1
    body = MarkIn(**{k: m[k] for k in ("production_id", "script_id", "category_id", "anchor", "title", "description", "fields", "external_ref", "display_mode") if k in m})
    if anchor:
        body.anchor = anchor
    body.number = f"{major}.{minor}" if major is not None else None
    body.external_ref = ""
    return await create_mark(body)


@api.delete("/marks/{mid}")
async def delete_mark(mid: str, expected_revision: Optional[int] = None):
    m = await get_or_404("marks", mid)
    await ensure_editable(m["production_id"])
    await guard(m["production_id"], "delete", m["category_id"])
    if expected_revision is not None and expected_revision != m.get("revision", 1):
        fail("ERR_0x100D", f"{m['display']} r{m.get('revision', 1)}")
    await db.marks.delete_one({"id": mid})
    await db.annotations.update_many({"mark_id": mid}, {"$set": {"mark_id": None}})
    await audit(m["production_id"], "delete", "mark", mid, m["display"], category_id=m["category_id"])
    return m


# ---------- offline outbox commands (F03, spec 02: operationId + expectedRevision, no silent last-write-wins) ----------
OUTBOX_KINDS = {"mark.update", "mark.create", "mark.delete"}


class CommandIn(BaseModel):
    operation_id: str
    kind: str
    target_id: Optional[str] = None
    expected_revision: Optional[int] = None
    payload: dict = {}


async def run_command(pid, body: CommandIn):
    if body.kind == "mark.create":
        return await create_mark(MarkIn(**{**body.payload, "production_id": pid}))
    m = await get_or_404("marks", body.target_id or "-")
    if m["production_id"] != pid:
        fail("ERR_0x1001", body.target_id)
    if body.expected_revision is None:
        fail("ERR_0x100C", "expected_revision is required for queued edits")
    if body.kind == "mark.delete":
        return await delete_mark(m["id"], body.expected_revision)
    allowed = {k: v for k, v in body.payload.items() if k in MarkPatch.model_fields and k != "expected_revision"}
    return await patch_mark(m["id"], MarkPatch(**allowed, expected_revision=body.expected_revision))


_cmd_locks: dict = {}


@api.post("/productions/{pid}/commands")
async def commands(pid: str, body: CommandIn):
    # One command at a time per production: a reconnecting client may resend the same operationId concurrently.
    async with _cmd_locks.setdefault(pid, asyncio.Lock()):
        return await _command(pid, body)


async def _command(pid: str, body: CommandIn):
    await guard_member(pid)
    if body.kind not in OUTBOX_KINDS:
        fail("ERR_0x1024", body.kind)
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{8,80}", body.operation_id):
        fail("ERR_0x100C", "operation_id")
    p = current() or {}
    prev = await db.operations.find_one({"production_id": pid, "operation_id": body.operation_id}, {"_id": 0})
    if prev:
        if prev.get("user_id") != p.get("user_id"):
            fail("ERR_0x1002", "operation_id")
        return {**prev["response"], "replayed": True}
    tok = OPERATION.set(body.operation_id)
    try:
        resp = {"status": "applied", "mark": await run_command(pid, body)}
    except HTTPException as e:
        d = e.detail if isinstance(e.detail, dict) else {"message": str(e.detail)}
        if d.get("code") == "ERR_0x100D":
            resp = {"status": "conflict", "reason": "revision", "server": await db.marks.find_one({"id": body.target_id}, {"_id": 0}), "local": body.payload}
        elif e.status_code == 404 and body.kind != "mark.create":
            resp = {"status": "conflict", "reason": "deleted", "server": None, "local": body.payload}
        else:
            resp = {"status": "rejected", "code": d.get("code"), "message": d.get("message"), "http": e.status_code}
    finally:
        OPERATION.reset(tok)
    await db.operations.insert_one({"id": new_id(), "production_id": pid, "operation_id": body.operation_id, "user_id": p.get("user_id"),
                                    "device_id": p.get("device_id"), "kind": body.kind, "target_id": body.target_id, "response": resp, "at": now()})
    return {**resp, "operation_id": body.operation_id}


# ---------- annotations ----------
@api.get("/scripts/{sid}/annotations")
async def list_annotations(sid: str):
    s = await get_or_404("scripts", sid)
    await guard_member(s["production_id"])
    readable = await readable_categories(s["production_id"])
    me = (current() or {}).get("user_id", "local")
    anns = await db.annotations.find({"script_id": sid}, {"_id": 0}).sort("created_at", 1).to_list(20000)
    return [a for a in anns if ann_visible(a, readable, me)]


def ann_visible(a, readable, me):
    if a.get("layer") == "shared":
        return readable is None or not a.get("category_id") or a["category_id"] in readable
    return a.get("owner", "local") in (me, "local") if readable is not None else True


async def guard_ann(pid, a):
    if a.get("layer") == "shared":
        await guard(pid, "update", a.get("category_id")) if a.get("category_id") else await guard(pid, "update")
    else:
        await guard_member(pid)
        p = current()
        if not is_owner() and a.get("owner") not in (None, p["user_id"]):
            await guard(pid, "admin")


async def guard_blob(sha):
    """A device may fetch an attachment only if a readable Mark in one of its productions references it (no blob leak)."""
    p = current()
    for m in await db.memberships.find({"user_id": p["user_id"]}, {"_id": 0, "production_id": 1}).to_list(1000):
        readable = await readable_categories(m["production_id"])
        async for mk in db.marks.find({"production_id": m["production_id"]}, {"_id": 0, "category_id": 1, "fields": 1}):
            if mk["category_id"] in readable and sha in json.dumps(mk.get("fields", {})):
                return
    await guard("-", "read")


@api.post("/annotations")
async def create_annotation(body: AnnotationIn):
    await module_on(body.production_id, "annotations")
    s = await get_or_404("scripts", body.script_id)
    if s["production_id"] != body.production_id:
        fail("ERR_0x1001", "script")
    await guard_ann(body.production_id, body.model_dump())
    doc = {"id": new_id(), **body.model_dump(), "owner": "local" if is_owner() else current()["user_id"], "created_at": now()}
    await db.annotations.insert_one(dict(doc))
    doc.pop("_id", None)
    await audit(body.production_id, "create", "annotation", doc["id"], body.tool)
    return doc


@api.post("/annotations/restore")
async def restore_annotation(a: dict):
    a.pop("_id", None)
    if not all(k in a for k in ("id", "production_id", "script_id")):
        fail("ERR_0x100C", "annotation snapshot incomplete")
    cur = await db.annotations.find_one({"id": a["id"]}, {"_id": 0})
    if cur and cur["production_id"] != a["production_id"]:
        fail("ERR_0x1001", a["id"])
    await guard_ann(a["production_id"], cur or a)
    await guard_ann(a["production_id"], a)
    await db.annotations.replace_one({"id": a["id"]}, a, upsert=True)
    return a


@api.patch("/annotations/{aid}")
async def patch_annotation(aid: str, body: AnnotationPatch):
    a = await get_or_404("annotations", aid)
    await guard_ann(a["production_id"], a)
    upd = body.model_dump(exclude_unset=True)
    await guard_ann(a["production_id"], {**a, **upd})
    await db.annotations.update_one({"id": aid}, {"$set": upd})
    await audit(a["production_id"], "update", "annotation", aid, list(upd.keys()))
    return await get_or_404("annotations", aid)


@api.delete("/annotations/{aid}")
async def delete_annotation(aid: str):
    a = await get_or_404("annotations", aid)
    await guard_ann(a["production_id"], a)
    await db.annotations.delete_one({"id": aid})
    await audit(a["production_id"], "delete", "annotation", aid, a["tool"])
    return a


# ---------- data import ----------
@api.get("/imports/adapters")
async def adapters():
    return im.ADAPTERS


@api.post("/imports/parse")
async def import_parse(file: Optional[UploadFile] = File(None), clipboard: str = Form(""), name: str = Form("clipboard.tsv")):
    if file is not None:
        return im.parse(file.filename, await file.read())
    return im.parse(name, clipboard.encode("utf-8"))


async def plan_import(body: ImportIn):
    cats = await db.categories.find({"production_id": body.production_id}, {"_id": 0}).to_list(1000)
    cmap = {c["id"]: c for c in cats}
    adapter = next((a for a in im.ADAPTERS if a["id"] == body.adapter), im.ADAPTERS[0])
    default_id = body.default_category_id or next((c["id"] for c in cats if c["prefix"] == adapter.get("default_prefix")), cats[0]["id"] if cats else None)
    mp = body.mapping
    existing = await db.marks.find({"production_id": body.production_id}, {"_id": 0}).to_list(100000)
    by_num = {(m["category_id"], m["major"], m["minor"]): m for m in existing if m.get("major") is not None}
    by_ext = {(m["category_id"], m["external_ref"]): m for m in existing if m.get("external_ref")}
    seen, plan = set(), []
    for i, r in enumerate(body.rows):
        get = lambda k: (r.get(mp.get(k) or "", "") or "").strip()
        raw_num = get("number")
        cid = im.detect_category(get("category") or raw_num.split(" ")[0] if (get("category") or " " in raw_num) else get("category"), cats, default_id)
        cat = cmap.get(cid)
        item = {"row": i, "category_id": cid, "category": cat["prefix"] if cat else "?", "title": get("title"), "description": get("description"),
                "external_ref": get("external_ref"), "page": get("page"), "fields": {}, "action": "create", "reason": ""}
        for col, key in (mp.get("fields") or {}).items():
            if key and r.get(col, "") != "":
                item["fields"][key] = r.get(col)
        try:
            num = parse_number(raw_num) if raw_num else None
        except Exception:
            item.update(action="skip", reason="ERR_0x100A")
            plan.append(item)
            continue
        item["major"], item["minor"] = num if num else (None, None)
        item["display"] = fmt_number(cat, item["major"], item["minor"]) if cat else raw_num
        key = (cid, item["major"], item["minor"])
        match = by_ext.get((cid, item["external_ref"])) if item["external_ref"] else None
        match = match or (by_num.get(key) if num else None)
        if num and key in seen:
            item.update(action="skip", reason="duplicate_in_file")
        elif match and body.mode == "update":
            item.update(action="update", target_id=match["id"], old=match["display"])
        elif match:
            item.update(action="conflict", reason="exists", old=match["display"])
        if num:
            seen.add(key)
        plan.append(item)
    return plan, cmap


@api.post("/imports/preview")
async def import_preview(body: ImportIn):
    await guard(body.production_id, "create")
    plan, _ = await plan_import(body)
    counts = {}
    for p in plan:
        counts[p["action"]] = counts.get(p["action"], 0) + 1
    return {"plan": plan, "counts": counts}


@api.post("/imports/commit")
async def import_commit(body: ImportIn):
    await guard(body.production_id, "create")
    await ensure_editable(body.production_id)
    await module_on(body.production_id, "data_import")
    if body.adapter != "generic":
        await module_on(body.production_id, "adapters")
    plan, cmap = await plan_import(body)
    await create_restore_point(body.production_id, f"Automatisch: vóór import {body.source_name}")
    bid = new_id()
    created, updated = [], []
    try:
        for p in plan:
            if p["action"] == "create" and p["category_id"]:
                cat = cmap[p["category_id"]]
                major, minor = p["major"], p["minor"]
                if major is None and cat.get("numbering", "auto") == "auto":
                    major, minor = await next_number(cat)
                anchor = {"type": "unplaced", "page": int(p["page"]) if str(p["page"]).isdigit() else None}
                doc = {"id": new_id(), "production_id": body.production_id, "script_id": body.script_id, "category_id": cat["id"],
                       "anchor": anchor, "sort_key": 1e12 + p["row"], "major": major, "minor": minor, "display": fmt_number(cat, major, minor),
                       "locked": False, "external_ref": p["external_ref"], "display_mode": "", "title": p["title"],
                       "description": p["description"], "fields": p["fields"], "import_batch": bid, "revision": 1, "created_at": now(), "updated_at": now()}
                await db.marks.insert_one(dict(doc))
                created.append(doc["id"])
            elif p["action"] == "update":
                old = await db.marks.find_one({"id": p["target_id"]}, {"_id": 0})
                upd = {}
                for k in body.update_fields or ["title", "description", "fields"]:
                    if k == "fields":
                        if p["fields"]:
                            upd["fields"] = {**old.get("fields", {}), **p["fields"]}
                    elif p.get(k):
                        upd[k] = p[k]
                if upd:
                    updated.append(old)
                    await db.marks.update_one({"id": old["id"]}, {"$set": {**upd, "updated_at": now()}})
        if os.environ.get("SSM_TEST_HOOKS") == "1" and body.rows and body.rows[0].get("__fail_after_first__") == "1":
            raise RuntimeError("test hook: simulated failure")
    except Exception as e:
        # All-or-nothing: compensate partial work so no half import remains (T17).
        await db.marks.delete_many({"id": {"$in": created}})
        for old in updated:
            await db.marks.replace_one({"id": old["id"]}, old)
        await audit(body.production_id, "import_failed", "marks", bid, str(e)[:200])
        fail("ERR_0x100C", f"import rolled back: {str(e)[:120]}")
    counts = {"created": len(created), "updated": len(updated), "skipped": sum(1 for p in plan if p["action"] in ("skip", "conflict"))}
    await db.imports.insert_one({"id": bid, "production_id": body.production_id, "source_name": body.source_name, "adapter": body.adapter,
                                 "mode": body.mode, "created_ids": created, "updated_snapshots": updated, "counts": counts,
                                 "undone": False, "at": now()})
    await audit(body.production_id, "import", "marks", bid, counts)
    await touch(body.production_id)
    return {"id": bid, "counts": counts}


@api.get("/productions/{pid}/imports")
async def import_history(pid: str):
    return await db.imports.find({"production_id": pid}, {"_id": 0, "updated_snapshots": 0, "created_ids": 0}).sort("at", -1).to_list(200)


@api.post("/imports/{bid}/undo")
async def import_undo(bid: str):
    b = await db.imports.find_one({"id": bid}, {"_id": 0})
    if not b:
        fail("ERR_0x1001", bid)
    if b["undone"]:
        return {"ok": True, "already": True}
    await db.marks.delete_many({"id": {"$in": b["created_ids"]}})
    for old in b["updated_snapshots"]:
        await db.marks.replace_one({"id": old["id"]}, old)
    await db.imports.update_one({"id": bid}, {"$set": {"undone": True, "undone_at": now()}})
    await audit(b["production_id"], "undo_import", "marks", bid, b["counts"])
    return {"ok": True}


# ---------- export ----------
@api.get("/productions/{pid}/export")
async def export(pid: str, fmt: str = "pdf", categories: str = "", script_id: str = "", pages: str = "", mark_ids: str = "",
                 fields: str = "", title: str = "", header: str = "", footer: str = "", version: str = "v1", bw: bool = False,
                 size: str = "A4", orientation: str = "portrait", include_script: bool = False, toc: bool = True, legend: bool = True,
                 width_mm: float = 0, height_mm: float = 0, attachments: bool = True, password: str = "",
                 layers: str = "", page: int = 1, surface: str = "original", lang: str = ""):
    await guard(pid, "export")
    prod = await module_on(pid, "export")
    readable = await readable_categories(pid)
    if readable is not None and fmt in ("package", "zip"):
        await guard(pid, "admin")
    if fmt in ("package", "zip"):
        snap = await snapshot(pid)
        data = ex.build_package(snap, include_files=attachments or fmt == "package", password=password or None)
        ext = "ssmx" if password else ("ssm" if fmt == "package" else "zip")
        await audit(pid, "export", "production", pid, fmt)
        return Response(data, media_type="application/octet-stream", headers=disposition(prod["name"], ext))
    cats = {c["id"]: c for c in await db.categories.find({"production_id": pid}, {"_id": 0}).sort("order", 1).to_list(1000)}
    q = {"production_id": pid}
    # Explicit selection wins; otherwise hidden categories (visible=false) are never exported (T10).
    wanted = categories.split(",") if categories else [k for k, c in cats.items() if c.get("visible", True)]
    wanted = [k for k in wanted if readable is None or k in readable]
    q["category_id"] = {"$in": wanted}
    cats = {k: v for k, v in cats.items() if k in wanted}
    if script_id:
        q["script_id"] = script_id
    if mark_ids:
        q["id"] = {"$in": mark_ids.split(",")}
    marks = await db.marks.find(q, {"_id": 0}).sort([("sort_key", 1), ("display", 1)]).to_list(100000)
    if pages:
        pg = {int(p) for p in pages.split(",") if p.strip().isdigit()}
        marks = [m for m in marks if m.get("anchor", {}).get("page") in pg]
    if lang:  # multilingual export: translated Mark titles (falls back to the original) and column headers
        marks = [{**m, "title": branding.localized_title(m, lang)} for m in marks]
    fkeys = fields.split(",") if fields else ex.field_keys_for(cats)
    cols = ex.BASE_COLS + [k for k in fkeys if k]
    rows = ex.mark_rows(marks, cats, fkeys)
    if lang and fmt in ("csv", "xlsx"):
        hdr = ex.COL_LABELS.get(lang, {})
        rows = [{hdr.get(c, c): r.get(c) for c in cols} for r in rows]
        cols = [hdr.get(c, c) for c in cols]
    name = title or prod["name"]
    await audit(pid, "export", "production", pid, fmt)
    if fmt == "csv":
        return Response(ex.to_csv(rows, cols), media_type="text/csv", headers=disposition(name, "csv"))
    aq = {"production_id": pid, **({"script_id": script_id} if script_id else {})}
    me = (current() or {}).get("user_id", "local")
    anns = [a for a in await db.annotations.find(aq, {"_id": 0}).to_list(100000)
            if ann_visible(a, readable, me) and (a.get("layer") != "shared" or not a.get("category_id") or a["category_id"] in wanted)]
    anns = [a for a in anns
            if not layers or ("personal" if a.get("layer") != "shared" else f"shared:{a.get('category_id')}") in layers.split(",")]
    if fmt == "svg":
        return Response(ex.annotations_svg(anns, page, surface), media_type="image/svg+xml", headers=disposition(f"{name} p{page}", "svg"))
    if fmt == "json":
        body = json.dumps({"production": prod["name"], "schema_version": ex.SCHEMA_VERSION, "categories": list(cats.values()), "marks": marks,
                           "annotations": anns}, ensure_ascii=False, indent=1)
        return Response(body, media_type="application/json", headers=disposition(name, "json"))
    if fmt == "xlsx":
        return Response(ex.to_xlsx(rows, cols, name), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers=disposition(name, "xlsx"))
    swm = []
    if include_script:
        sq = {"production_id": pid, **({"id": script_id} if script_id else {})}
        for s in await db.scripts.find(sq, {"_id": 0}).to_list(100):
            tags = {}
            for m in marks:
                if m.get("script_id") == s["id"] and m.get("anchor", {}).get("type") == "text":
                    tags.setdefault(m["anchor"]["block_id"], []).append((m["display"], cats[m["category_id"]]["color"]))
            blocks = [(b, tags.get(b["id"], [])) for b in s.get("blocks", [])]
            if pages:
                blocks = [x for x in blocks if x[0]["page"] in pg]
            swm.append((s, blocks))
    opts = {"title": name, "header": header, "footer": footer, "version": version, "bw": bw, "size": size, "orientation": orientation,
            "toc": toc, "legend": legend, "width_mm": width_mm, "height_mm": height_mm}
    if fmt == "docx":
        data = ex.to_docx(prod, rows, cols, [(s, [(b, [t for t, _ in tg]) for b, tg in bl]) for s, bl in swm], opts)
        return Response(data, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                        headers=disposition(name, "docx"))
    data = ex.to_pdf(prod, rows, cols, cats, swm, opts)
    return Response(data, media_type="application/pdf", headers=disposition(name, "pdf", "inline"))


@api.post("/packages/import")
async def import_package(file: UploadFile = File(...), password: str = Form("")):
    try:
        project, files = ex.read_package(await file.read(), password or None)
    except zipfile.BadZipFile:
        fail("ERR_0x100E", "not a zip package")
    if project.get("format") != "pwl-ssm":
        fail("ERR_0x100C", "not a PWL SSM package")
    pid = await clone_production(project, f'{project["production"]["name"]} (import)', "full", files)
    return await get_or_404("productions", pid)


# ---------- backups (F16 basics: local backup with integrity check) ----------
@api.post("/productions/{pid}/backups")
async def create_backup(pid: str):
    snap = await snapshot(pid)
    data = ex.build_package(snap, include_files=True)
    bid = new_id()
    folder = DATA_DIR / "backups" / pid
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f"{now()[:19].replace(':', '')}-{bid[:8]}.ssm"
    local_store.atomic_write(path, data)
    rec = {"id": bid, "production_id": pid, "file": path.name, "sha256": hashlib.sha256(data).hexdigest(), "size": len(data),
           "counts": {k: len(v) for k, v in snap.items() if isinstance(v, list)}, "at": now()}
    await db.backup_records.insert_one(dict(rec))
    await audit(pid, "backup", "production", bid, path.name)
    rec.pop("_id", None)
    return rec


@api.get("/productions/{pid}/backups")
async def list_backups(pid: str):
    return await db.backup_records.find({"production_id": pid}, {"_id": 0}).sort("at", -1).to_list(200)


async def _backup_bytes(bid):
    rec = await get_or_404("backup_records", bid)
    path = DATA_DIR / "backups" / rec["production_id"] / rec["file"]
    data = path.read_bytes() if path.exists() else b""
    return rec, data


@api.post("/backups/{bid}/verify")
async def verify_backup(bid: str):
    rec, data = await _backup_bytes(bid)
    ok = hashlib.sha256(data).hexdigest() == rec["sha256"]
    if ok:
        try:
            ex.read_package(data)
        except Exception:
            ok = False
    return {"ok": ok, "sha256": rec["sha256"]}


@api.post("/backups/{bid}/restore")
async def restore_backup(bid: str):
    rec, data = await _backup_bytes(bid)
    if hashlib.sha256(data).hexdigest() != rec["sha256"]:
        fail("ERR_0x100E", "backup integrity check failed")
    project, files = ex.read_package(data)
    pid = await clone_production(project, f'{project["production"]["name"]} (back-up {rec["at"][:16]})', "full", files)
    return await get_or_404("productions", pid)


app.include_router(api)
app.include_router(collab.router)
app.include_router(versions.router)
app.include_router(production.router)
app.include_router(showlive.router)
app.include_router(ai.router)
app.include_router(intercom.router)
app.include_router(branding.router)
app.include_router(reliability.router)
app.include_router(signoff.router)
app.include_router(reliability.peer)


async def _ai_create_mark(pid, script_id, category_id, anchor, title):
    return await create_mark(MarkIn(production_id=pid, script_id=script_id, category_id=category_id, anchor=anchor, title=title))


async def _ai_create_task(pid, body):
    return await production.create_task(pid, production.TaskIn(**body))

ai.APPLY.update(create_mark=_ai_create_mark, patch_mark=lambda mid, upd: patch_mark(mid, MarkPatch(**upd)), create_task=_ai_create_task)

if os.environ.get("UI_DIR"):
    # LAN host also serves the UI/PWA so tablets load it from the host itself (no internet). Same-origin API via meta tag.
    from pathlib import Path
    _ui = Path(os.environ["UI_DIR"]).resolve()

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        rel = path.split("static/", 1)[1] if "static/" in path else path
        for cand in ((_ui / "static" / rel) if "static/" in path else (_ui / rel), _ui / Path(path).name):
            c = cand.resolve()
            if path and c.is_file() and _ui in c.parents:
                return FileResponse(c, headers={"Cache-Control": "no-cache"} if c.name in ("sw.js", "index.html") else {})
        html = (_ui / "index.html").read_text(encoding="utf-8").replace("<head>", '<head><meta name="ssm-api" content="same-origin">', 1)
        return Response(html, media_type="text/html", headers={"Cache-Control": "no-cache"})
app.add_middleware(CORSMiddleware, allow_credentials=True, allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
                   allow_methods=["*"], allow_headers=["*"])
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


async def ensure_indexes():
    for coll, models in INDEXES.items():
        for model in models:
            with suppress(Exception):
                await db[coll].create_indexes([model])


@app.on_event("startup")
async def startup():
    await ensure_indexes()
    await seed_sample()
    await production.seed_plan()
    await showlive.recover()
    for sp in await db.productions.find({"sample": True}, {"_id": 0, "id": 1}).to_list(10):  # gate-5 sample channels (idempotent)
        if not await db.channels.find_one({"production_id": sp["id"]}, {"_id": 0, "id": 1}):
            for nm, kind in (("Algemeen", "group"), ("Omroep", "announce")):
                await db.channels.insert_one({"id": new_id(), "production_id": sp["id"], "name": nm, "kind": kind, "category_id": None, "members": [],
                                              "ptt": True, "created_by": "local-owner", "created_at": now()})
    # Migration (gate 4): admin roles get the new 'call' right (showcalling).
    for r in await db.roles.find({"key": "admin"}, {"_id": 0}).to_list(10000):
        if "call" not in r.get("grants", {}).get("*", []):
            await db.roles.update_one({"id": r["id"]}, {"$set": {"grants": {**r["grants"], "*": r["grants"].get("*", []) + ["call"]}}})
    # Migration (gate 2): every Mark carries a revision so optimistic checks never get skipped (T03).
    async for m in db.marks.find({}, {"_id": 0, "id": 1, "revision": 1}):
        if not m.get("revision"):
            await db.marks.update_one({"id": m["id"]}, {"$set": {"revision": 1}})


@app.on_event("shutdown")
async def shutdown():
    client.close()


reliability.HOOKS.update(snapshot=snapshot, clone_production=clone_production, create_backup=create_backup)

if __name__ == "__main__":
    import sys
    if "--plugin-runner" in sys.argv:  # frozen binary: same isolated runner as backend/plugin_runner.py
        import plugin_runner
        plugin_runner.main()
        sys.exit(0)
    if "--bind" in sys.argv:
        # LAN mode (ADR-0009): TLS on the chosen interface + loopback HTTP for the local desktop UI.
        import lan_tls
        lan_tls.main()
    else:
        import argparse
        import uvicorn
        ap = argparse.ArgumentParser()
        ap.add_argument("--port", type=int, default=8765)
        uvicorn.run(app, host="127.0.0.1", port=ap.parse_args().port)
