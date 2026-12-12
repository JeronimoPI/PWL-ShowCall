"""Gate 2 script versions (F05): drafts beside the active version, text matching, review, release, rollback, show lock."""
import difflib
from typing import Optional
from fastapi import APIRouter, Depends, UploadFile, File, Form
from pydantic import BaseModel
from core import db, now, new_id, get_or_404, audit, fail, enrich_anchor, sort_key, create_restore_point
from authz import resolve_principal, guard, guard_member, current, readable_categories
from extract import detect, extract
import local_store

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])


class DecisionIn(BaseModel):
    decision: str  # accept | reject | manual
    block_id: Optional[str] = None
    start: int = 0
    end: int = 0


class LockIn(BaseModel):
    locked: bool


def _version_doc(s, v_no, status, author, description):
    return {"id": new_id(), "production_id": s["production_id"], "script_id": s["id"], "version": v_no, "name": s["name"], "format": s["format"],
            "sha256": s["sha256"], "size": s.get("size"), "mime": s.get("mime"), "page_count": s.get("page_count"), "blocks": s.get("blocks", []),
            "note": s.get("note", ""), "description": description, "author": author, "status": status, "matches": [], "anchors_snapshot": {},
            "created_at": now()}


async def ensure_v1(sid):
    """Migration: scripts imported before gate 2 get their current content as version 1 (active)."""
    s = await get_or_404("scripts", sid)
    if not await db.script_versions.count_documents({"script_id": sid}):
        v = _version_doc(s, 1, "active", "local", "Oorspronkelijke import")
        v["created_at"] = s.get("created_at", now())
        await db.script_versions.insert_one(dict(v))
        await db.scripts.update_one({"id": sid}, {"$set": {"active_version_id": v["id"], "version": 1}})
        s = await get_or_404("scripts", sid)
    return s


def _find_all(text, q):
    out, i = [], text.find(q)
    while i >= 0:
        out.append(i)
        i = text.find(q, i + 1)
    return out


def _ctx_score(text, i, quote, prefix, suffix):
    before, after = text[:i], text[i + len(quote):]
    a = len(prefix) - next((k for k in range(len(prefix)) if not before.endswith(prefix[k:])), len(prefix))
    b = next((k for k in range(min(len(suffix), len(after)), -1, -1) if after.startswith(suffix[:k])), 0)
    return a + b


def match_anchor(anchor, blocks):
    """Spec 02 order: exact unique quote → context match → fuzzy candidate (review) → orphan. Never silently drop."""
    t = anchor.get("type")
    if t == "review":
        t = anchor.get("was", "text")
        anchor = {**anchor, "type": t}
    if t == "unplaced":
        return {"status": "unplaced", "method": "none"}
    if t != "text":
        return {"status": "review", "method": "geometry", "candidate": dict(anchor)}
    quote, prefix, suffix = anchor.get("quote", ""), anchor.get("prefix", ""), anchor.get("suffix", "")
    if not quote.strip():
        return {"status": "review", "method": "no_quote"}
    occ = [(b, i) for b in blocks for i in _find_all(b["text"], quote)]
    def cand(b, i):
        return {"type": "text", "block_id": b["id"], "start": i, "end": i + len(quote)}
    if len(occ) == 1:
        return {"status": "migrated", "method": "exact", "candidate": cand(*occ[0]), "score": 1.0}
    if len(occ) > 1:
        scored = sorted(((_ctx_score(b["text"], i, quote, prefix, suffix), b, i) for b, i in occ), key=lambda x: -x[0])
        if scored[0][0] > 0 and scored[0][0] > scored[1][0]:
            return {"status": "migrated", "method": "context", "candidate": cand(scored[0][1], scored[0][2]), "score": 0.9}
        return {"status": "review", "method": "ambiguous", "candidate": cand(scored[0][1], scored[0][2]), "alternatives": len(occ), "score": 0.5}
    best = None
    for b in blocks:
        sm = difflib.SequenceMatcher(None, quote.lower(), b["text"].lower(), autojunk=False)
        m = sm.find_longest_match(0, len(quote), 0, len(b["text"]))
        if m.size and (best is None or m.size > best[0]):
            best = (m.size, b, max(0, m.b - m.a), sm.ratio())
    if best and best[0] >= max(4, int(0.6 * len(quote))):
        b, i, txt = best[1], best[2], best[1]["text"]
        j = min(len(txt), i + len(quote))
        while i > 0 and txt[i - 1].isalnum():
            i -= 1
        while j < len(txt) and txt[j].isalnum() and txt[j - 1].isalnum():
            j += 1
        return {"status": "review", "method": "fuzzy", "candidate": {"type": "text", "block_id": b["id"], "start": i, "end": j},
                "score": round(best[0] / max(1, len(quote)), 2), "found": txt[i:j]}
    return {"status": "orphan", "method": "not_found"}


async def compute_matches(script, blocks):
    old_idx = {b["id"]: {"page": b["page"], "i": i, "text": b["text"]} for i, b in enumerate(script.get("blocks", []))}
    out = []
    for m in await db.marks.find({"script_id": script["id"]}, {"_id": 0}).to_list(100000):
        anchor = enrich_anchor(m.get("anchor") or {"type": "unplaced"}, old_idx)
        r = match_anchor(anchor, blocks)
        out.append({"mark_id": m["id"], "display": m.get("display"), "category_id": m["category_id"], "title": m.get("title", ""),
                    "old_anchor": anchor, **r, "decision": None})
    return out


def discipline_report(matches, cats):
    rep = {}
    for x in matches:
        c = cats.get(x["category_id"], {}).get("prefix", "?")
        r = rep.setdefault(c, {"migrated": 0, "review": 0, "orphan": 0, "unplaced": 0})
        r[_final_status(x)] += 1
    return rep


def _final_status(x):
    if x.get("decision") in ("accept", "manual"):
        return "migrated"
    if x.get("decision") == "reject":
        return "orphan"
    return x["status"]


@router.get("/scripts/{sid}/versions")
async def list_versions(sid: str):
    s = await ensure_v1(sid)
    await guard_member(s["production_id"])
    vs = await db.script_versions.find({"script_id": sid}, {"_id": 0, "blocks": 0, "anchors_snapshot": 0}).sort("version", -1).to_list(500)
    for v in vs:
        ms = v.pop("matches", [])
        v["counts"] = {k: sum(1 for x in ms if _final_status(x) == k) for k in ("migrated", "review", "orphan")}
    return {"script": {k: s.get(k) for k in ("id", "name", "active_version_id", "version", "show_locked")}, "versions": vs}


@router.post("/scripts/{sid}/versions")
async def upload_version(sid: str, file: UploadFile = File(...), description: str = Form("")):
    s = await ensure_v1(sid)
    await guard(s["production_id"], "manage_scripts")
    data = await file.read()
    fmt = detect(file.filename)
    sha = local_store.put(data)
    blocks, pages, note = extract(fmt, data)
    last = await db.script_versions.find({"script_id": sid}, {"_id": 0, "version": 1}).sort("version", -1).limit(1).to_list(1)
    p = current() or {}
    v = _version_doc({**s, "name": file.filename, "format": fmt, "sha256": sha, "size": len(data), "mime": file.content_type, "page_count": pages,
                      "blocks": blocks, "note": note}, last[0]["version"] + 1, "draft", p.get("name", "local"), description)
    v["matches"] = await compute_matches(s, blocks)
    await db.script_versions.insert_one(dict(v))
    await audit(s["production_id"], "create", "script_version", v["id"], f"{file.filename} v{v['version']} sha256={sha[:12]}")
    return await get_review(v["id"])


@router.get("/versions/{vid}/review")
async def get_review(vid: str):
    v = await get_or_404("script_versions", vid)
    await guard_member(v["production_id"])
    readable = await readable_categories(v["production_id"])
    cats = {c["id"]: c for c in await db.categories.find({"production_id": v["production_id"]}, {"_id": 0}).to_list(1000)}
    ms = [x for x in v.get("matches", []) if readable is None or x["category_id"] in readable]
    blocks = {b["id"]: b["text"] for b in v.get("blocks", [])}
    for x in ms:
        x["final"] = _final_status(x)
        c = x.get("manual") or x.get("candidate")
        if c and c.get("block_id") in blocks:
            x["new_text"] = blocks[c["block_id"]]
    return {"version": {k: v.get(k) for k in ("id", "script_id", "version", "name", "status", "description", "author", "created_at", "sha256")},
            "matches": ms, "report": discipline_report(ms, cats),
            "unresolved": sum(1 for x in ms if x["final"] == "review")}


@router.post("/versions/{vid}/review/{mid}")
async def decide_review(vid: str, mid: str, body: DecisionIn):
    v = await get_or_404("script_versions", vid)
    if v["status"] != "draft":
        fail("ERR_0x1025", "only draft versions can be reviewed")
    ms = v.get("matches", [])
    x = next((x for x in ms if x["mark_id"] == mid), None)
    if not x:
        fail("ERR_0x1001", mid)
    await guard(v["production_id"], "approve", x["category_id"])
    if body.decision not in ("accept", "reject", "manual"):
        fail("ERR_0x100C", "decision")
    if body.decision == "accept" and not x.get("candidate"):
        fail("ERR_0x100C", "no candidate to accept")
    if body.decision == "manual":
        blk = next((b for b in v["blocks"] if b["id"] == body.block_id), None)
        if not blk:
            fail("ERR_0x1001", f"block {body.block_id}")
        x["manual"] = {"type": "text", "block_id": blk["id"], "start": max(0, body.start), "end": min(len(blk["text"]), max(body.start, body.end))}
    x["decision"], x["decided_by"], x["decided_at"] = body.decision, (current() or {}).get("name", "local"), now()
    await db.script_versions.update_one({"id": vid}, {"$set": {"matches": ms}})
    await audit(v["production_id"], "review", "mark", mid, body.decision, category_id=x["category_id"])
    return {"ok": True, "final": _final_status(x)}


@router.get("/versions/{vid}/diff")
async def version_diff(vid: str, against: Optional[str] = None):
    v = await get_or_404("script_versions", vid)
    await guard_member(v["production_id"])
    s = await get_or_404("scripts", v["script_id"])
    base = await get_or_404("script_versions", against or s["active_version_id"])
    a, b = [x["text"] for x in base.get("blocks", [])], [x["text"] for x in v.get("blocks", [])]
    rows = []
    for op, i1, i2, j1, j2 in difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes():
        rows.append({"op": op, "left": a[i1:i2], "right": b[j1:j2]})
    return {"left": {"id": base["id"], "version": base["version"]}, "right": {"id": v["id"], "version": v["version"]}, "rows": rows}


@router.post("/scripts/{sid}/show-lock")
async def show_lock(sid: str, body: LockIn):
    s = await ensure_v1(sid)
    await guard(s["production_id"], "approve")
    await db.scripts.update_one({"id": sid}, {"$set": {"show_locked": body.locked}})
    await audit(s["production_id"], "lock" if body.locked else "unlock", "script", sid, s["name"])
    return {"ok": True, "show_locked": body.locked}


@router.post("/versions/{vid}/activate")
async def activate_version(vid: str):
    """Release a draft (or roll back to an older version). Unique matches migrate; doubt and missing text stay in the review queue."""
    v = await get_or_404("script_versions", vid)
    s = await ensure_v1(v["script_id"])
    await guard(s["production_id"], "approve")
    await guard(s["production_id"], "manage_scripts")
    if s.get("show_locked"):
        fail("ERR_0x1025", "active version is locked during show")
    if v["id"] == s.get("active_version_id"):
        return {"ok": True, "already": True}
    await create_restore_point(s["production_id"], f"Automatisch: vóór activeren {v['name']} v{v['version']}")
    marks = await db.marks.find({"script_id": s["id"]}, {"_id": 0}).to_list(100000)
    await db.script_versions.update_one({"id": s["active_version_id"]}, {"$set": {"status": "superseded", "anchors_snapshot": {m["id"]: m.get("anchor") for m in marks}}})
    matches = {x["mark_id"]: x for x in (v["matches"] if v["status"] == "draft" else await compute_matches(s, v["blocks"]))}
    hist = v.get("anchors_snapshot") or {}
    idx = {b["id"]: {"page": b["page"], "i": i, "text": b["text"]} for i, b in enumerate(v["blocks"])}
    counts = {"migrated": 0, "review": 0, "orphan": 0, "unplaced": 0}
    for m in marks:
        x = matches.get(m["id"]) or {"status": "review", "method": "new_mark"}
        h = hist.get(m["id"]) or {}
        if h and h.get("type") != "review" and (h.get("type") != "text" or h.get("block_id") in idx):
            x = {**x, "status": "migrated", "method": "history", "candidate": h, "decision": None}
        final = _final_status(x)
        counts[final] += 1
        upd = {"updated_at": now(), "revision": int(m.get("revision", 1)) + 1, "anchor_review": None}
        if final == "migrated":
            a = enrich_anchor(x.get("manual") or x["candidate"], idx)
            upd.update(anchor=a, sort_key=sort_key(a, idx))
        elif final in ("review", "orphan"):
            old = m.get("anchor") or {}
            parked = old if old.get("type") == "review" else {**old, "type": "review", "was": old.get("type")}
            upd.update(anchor=parked, anchor_review="pending" if final == "review" else "orphan", review_candidate=x.get("candidate"), sort_key=1e12)
        await db.marks.update_one({"id": m["id"]}, {"$set": upd})
    await db.annotations.update_many({"script_id": s["id"]}, {"$set": {"needs_review": True}})
    await db.script_versions.update_one({"id": vid}, {"$set": {"status": "active", "activated_at": now()}})
    await db.scripts.update_one({"id": s["id"]}, {"$set": {k: v[k] for k in ("name", "format", "sha256", "size", "mime", "page_count", "blocks", "note")}
                                                  | {"active_version_id": vid, "version": v["version"]}})
    await audit(s["production_id"], "activate", "script_version", vid, counts)
    return {"ok": True, "counts": counts}


@router.get("/scripts/{sid}/review-queue")
async def review_queue(sid: str):
    s = await get_or_404("scripts", sid)
    await guard_member(s["production_id"])
    readable = await readable_categories(s["production_id"])
    ms = await db.marks.find({"script_id": sid}, {"_id": 0}).to_list(100000)
    return [m for m in ms if m.get("anchor_review") and (readable is None or m["category_id"] in readable)]
