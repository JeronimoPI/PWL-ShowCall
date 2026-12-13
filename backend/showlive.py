"""Gate 4 live (F07 showcalling, F08 external communication). GO is communication, never a machine command (ADR-0013).

Session snapshot of the active script version and Mark revisions; state machine pending → standby → called → acknowledged → completed
with skipped / failed / unknown apart; per-operator acknowledgement; monotone seq + UTC + monotonic elapsed; explicit recall with a
new invocation; one dispatch per dispatch identity, no retries, no replay, uncertain delivery = unknown.
"""
import asyncio
import csv
import io
import re
import time
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

import adapters as ad
import reliability
from authz import resolve_principal, guard, guard_member, current, readable_categories, can
from core import db, now, new_id, get_or_404, audit, fail, emit

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])
HOST_ID = new_id()  # authority epoch of this host process; a restarted host never inherits armed outputs
MODES = ["rehearsal", "show", "practice"]
SAFETY_PREFIXES = ("MOT", "SFX")
CALLER_ACTIONS = {"standby", "go", "skip", "fail", "recall", "verify"}
FROM = {
    "standby": {"pending"},
    "go": {"standby"},
    "ack": {"called", "acknowledged", "unknown"},
    "complete": {"called", "acknowledged"},
    "skip": {"pending", "standby"},
    "fail": {"called", "acknowledged"},
    "recall": {"called", "acknowledged", "completed", "skipped", "failed", "unknown"},
    "verify": {"unknown", "failed"},
}
TO = {"standby": "standby", "go": "called", "ack": "acknowledged", "complete": "completed", "skip": "skipped", "fail": "failed", "recall": "standby"}
STALE_S = 15
_locks: dict = {}
_mono: dict = {}


def me():
    p = current() or {}
    return p.get("user_id", "local-owner"), p.get("name", "local"), p.get("device_id")


def parse_iso(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


async def is_safety(cat_id, cats=None):
    c = (cats or {}).get(cat_id) or await db.categories.find_one({"id": cat_id}, {"_id": 0}) or {}
    return c.get("prefix") in SAFETY_PREFIXES or bool(c.get("safety"))


def elapsed_ms(s):
    """Monotonic elapsed since session start; after a host restart it resumes from the last persisted value (never goes back)."""
    if s["id"] not in _mono:
        last = s.get("last_elapsed_ms", 0)
        gap = max(0.0, (datetime.now(timezone.utc) - parse_iso(s.get("last_event_at") or s["started_at"])).total_seconds())
        _mono[s["id"]] = time.monotonic() - last / 1000 - gap
    return max(int((time.monotonic() - _mono[s["id"]]) * 1000), s.get("last_elapsed_ms", 0))


def timer_ms(s, el=None):
    tm = s.get("timer", {})
    el = elapsed_ms(s) if el is None else el
    return tm.get("base_ms", 0) + (el - tm.get("started_elapsed", 0) if tm.get("running") else 0)


async def log_event(s, action, mark_id=None, **extra):
    uid, name, dev = me()
    el = elapsed_ms(s)
    s["seq"] = s.get("seq", 0) + 1
    ev = {"id": new_id(), "production_id": s["production_id"], "session_id": s["id"], "seq": s["seq"], "mark_id": mark_id, "action": action,
          "actor": name, "user_id": uid, "device_id": dev, "at": now(), "elapsed_ms": el, "practice": s["mode"] == "practice", **extra}
    s["last_elapsed_ms"], s["last_event_at"] = el, ev["at"]
    await db.show_events.insert_one(dict(ev))
    await db.sessions.update_one({"id": s["id"]}, {"$set": {"seq": s["seq"], "last_elapsed_ms": el, "last_event_at": ev["at"]}})
    return ev


async def push(s):
    await emit(s["production_id"], "live", "session", s["id"])


async def get_session(sid):
    s = await get_or_404("sessions", sid)
    await guard_member(s["production_id"])
    return s


# ---------- sessions ----------
class SessionIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    mode: str = "rehearsal"
    script_id: Optional[str] = None
    variant_id: Optional[str] = None


async def planned_starts(pid):
    import production
    ro = await production.running_order(pid)
    sec = {r["id"]: r["start_ms"] for r in ro["rows"]}
    out = {}
    for tm in await db.timings.find({"production_id": pid}, {"_id": 0}).to_list(100000):
        rel = tm.get("mode") != "absolute" and tm.get("section_id")
        out[tm["mark_id"]] = (sec.get(tm["section_id"], 0) if rel else 0) + tm.get("start_ms", 0)
    return out


@router.get("/productions/{pid}/sessions")
async def list_sessions(pid: str):
    await guard_member(pid)
    return await db.sessions.find({"production_id": pid}, {"_id": 0}).sort("started_at", -1).to_list(500)


@router.post("/productions/{pid}/sessions")
async def start_session(pid: str, body: SessionIn):
    await guard(pid, "call")
    if body.mode not in MODES:
        fail("ERR_0x1005", "mode")
    if body.mode != "practice":
        if await db.sessions.find_one({"production_id": pid, "state": "running", "mode": {"$ne": "practice"}}, {"_id": 0, "id": 1}):
            fail("ERR_0x1044")
    scripts = await db.scripts.find({"production_id": pid}, {"_id": 0, "blocks": 0}).sort("created_at", 1).to_list(100)
    script = next((x for x in scripts if x["id"] == body.script_id), scripts[0] if scripts else None)
    if body.script_id and (not script or script["id"] != body.script_id):
        fail("ERR_0x1001", body.script_id)
    if script:
        import versions
        script = await versions.ensure_v1(script["id"])
    var = (await get_or_404("variants", body.variant_id)) if body.variant_id else None
    if var and var["production_id"] != pid:
        fail("ERR_0x1001", body.variant_id)
    marks = await db.marks.find({"production_id": pid, **({"script_id": script["id"]} if script else {})}, {"_id": 0}).sort(
        [("sort_key", 1), ("display", 1)]).to_list(100000)
    off = {k for k, v in (var or {}).get("marks", {}).items() if v is False}
    planned = await planned_starts(pid)
    uid, name, _ = me()
    sid = new_id()
    s = {"id": sid, "production_id": pid, "name": body.name, "mode": body.mode, "state": "running", "script_id": script and script["id"],
         "script_name": script and script["name"], "active_version_id": script and script.get("active_version_id"),
         "script_version": script and script.get("version", 1), "variant_id": body.variant_id, "variant_name": var and var["name"],
         "started_at": now(), "ended_at": None, "started_by": name, "armed": False, "authority": HOST_ID, "seq": 0, "last_elapsed_ms": 0,
         "timer": {"running": False, "base_ms": 0, "started_elapsed": 0}, "timecode": {"source": "none", "value": None},
         "excluded": len([m for m in marks if m["id"] in off])}
    _mono[sid] = time.monotonic()
    docs = [{"id": new_id(), "production_id": pid, "session_id": sid, "mark_id": m["id"], "order": i, "state": "pending", "invocation": 1,
             "acks": [], "snapshot": m, "revision": m.get("revision", 1), "planned_ms": planned.get(m["id"]), "called_ms": None, "first_called_ms": None, "done_ms": None}
            for i, m in enumerate(x for x in marks if x["id"] not in off)]
    if docs:
        await db.session_marks.insert_many([dict(d) for d in docs])
    await db.sessions.insert_one(dict(s))
    if body.mode == "show":
        await db.productions.update_one({"id": pid}, {"$set": {"live_lock": sid}})
        if script:
            await db.scripts.update_one({"id": script["id"]}, {"$set": {"show_locked": True}})
    await log_event(s, "session_start", detail=f"{body.mode} · {len(docs)} Marks")
    await audit(pid, "start", "session", sid, f"{body.mode}: {body.name}")
    return await session_view(s)


async def session_view(s):
    readable = await readable_categories(s["production_id"])
    sms = await db.session_marks.find({"session_id": s["id"]}, {"_id": 0}).sort("order", 1).to_list(100000)
    sms = [x for x in sms if readable is None or x["snapshot"]["category_id"] in readable]
    disp = await db.dispatches.find({"session_id": s["id"]}, {"_id": 0}).sort("at", 1).to_list(100000)
    prod = await get_or_404("productions", s["production_id"])
    el = elapsed_ms(s) if s["state"] == "running" else s.get("last_elapsed_ms", 0)
    follow = next((x["mark_id"] for x in sms if x["state"] not in ("completed", "skipped")), None)
    return {**s, "marks": sms, "dispatches": [d for d in disp if any(d["mark_id"] == x["mark_id"] for x in sms)], "elapsed_ms": el,
            "timer_ms": timer_ms(s, el), "authority_here": s.get("authority") == HOST_ID, "outputs_blocked": bool(prod.get("outputs_blocked")),
            "follow_mark_id": follow, "server_time": now()}


@router.get("/sessions/{sid}")
async def get_session_view(sid: str):
    return await session_view(await get_session(sid))


@router.get("/sessions/{sid}/events")
async def session_events(sid: str, after: int = 0, limit: int = Query(500, le=5000)):
    s = await get_session(sid)
    evs = await db.show_events.find({"session_id": sid}, {"_id": 0}).sort("seq", 1).to_list(100000)
    return [e for e in evs if e["seq"] > after][:limit] if s else []


@router.post("/sessions/{sid}/end")
async def end_session(sid: str):
    s = await get_session(sid)
    await guard(s["production_id"], "call")
    async with _locks.setdefault(sid, asyncio.Lock()):
        s = await get_or_404("sessions", sid)
        if s["state"] != "running":
            return await session_view(s)
        await log_event(s, "session_end")
        s.update(state="ended", ended_at=now(), armed=False)
        await db.sessions.update_one({"id": sid}, {"$set": {"state": "ended", "ended_at": s["ended_at"], "armed": False}})
        if s["mode"] == "show":
            await db.productions.update_one({"id": s["production_id"]}, {"$set": {"live_lock": None}})
            if s.get("script_id"):
                await db.scripts.update_one({"id": s["script_id"]}, {"$set": {"show_locked": False}})
    await audit(s["production_id"], "end", "session", sid, s["name"])
    return await session_view(s)


class ArmIn(BaseModel):
    armed: bool
    confirm: bool = False
    standalone_ok: bool = False


@router.post("/sessions/{sid}/arm")
async def arm_session(sid: str, body: ArmIn):
    """Arming takes output authority for this host. Practice sessions never arm (mock/simulation only)."""
    s = await get_session(sid)
    await guard(s["production_id"], "call")
    if s["state"] != "running":
        fail("ERR_0x1047")
    if body.armed:
        if s["mode"] == "practice":
            fail("ERR_0x1046", "practice sessions only simulate outputs")
        if not body.confirm:
            fail("ERR_0x1042", "arm outputs")
        if (await get_or_404("productions", s["production_id"])).get("outputs_blocked"):
            fail("ERR_0x1046", "outputs are globally blocked")
        if blk := await reliability.confirm_authority(body.standalone_ok):
            fail("ERR_0x1046", blk)
    async with _locks.setdefault(sid, asyncio.Lock()):
        s = await get_or_404("sessions", sid)
        s.update(armed=body.armed, authority=HOST_ID)
        await db.sessions.update_one({"id": sid}, {"$set": {"armed": body.armed, "authority": HOST_ID}})
        await log_event(s, "arm" if body.armed else "disarm")
    await audit(s["production_id"], "arm" if body.armed else "disarm", "session", sid, s["name"])
    await push(s)
    return await session_view(s)


class BlockIn(BaseModel):
    blocked: bool


@router.post("/productions/{pid}/outputs-block")
async def outputs_block(pid: str, body: BlockIn):
    """Global blocking: no session of this production can dispatch; blocking also disarms running sessions."""
    await guard(pid, "call")
    await db.productions.update_one({"id": pid}, {"$set": {"outputs_blocked": body.blocked}})
    if body.blocked:
        for s in await db.sessions.find({"production_id": pid, "state": "running"}, {"_id": 0}).to_list(100):
            await db.sessions.update_one({"id": s["id"]}, {"$set": {"armed": False}})
    await audit(pid, "block" if body.blocked else "unblock", "outputs", pid)
    return {"ok": True, "outputs_blocked": body.blocked}


# ---------- actions (state machine) ----------
class ActionIn(BaseModel):
    operation_id: str
    action: str
    mark_ids: list[str] = []
    operator: str = ""
    confirm: bool = False
    outcome: Optional[str] = None
    issued_at: Optional[str] = None
    value: Optional[str] = None


@router.post("/sessions/{sid}/actions")
async def session_action(sid: str, body: ActionIn):
    s = await get_session(sid)
    if not re.fullmatch(r"[A-Za-z0-9_.:-]{8,80}", body.operation_id):
        fail("ERR_0x100C", "operation_id")
    async with _locks.setdefault(sid, asyncio.Lock()):
        prev = await db.live_ops.find_one({"session_id": sid, "operation_id": body.operation_id}, {"_id": 0})
        if prev:  # duplicate invocation: same operation never runs twice
            return {**prev["response"], "replayed": True}
        s = await get_or_404("sessions", sid)
        resp = await _apply(s, body)
        await db.live_ops.insert_one({"id": new_id(), "production_id": s["production_id"], "session_id": sid, "operation_id": body.operation_id,
                                      "action": body.action, "response": resp, "at": now()})
    await push(s)
    return resp


async def _apply(s, body: ActionIn):
    pid = s["production_id"]
    if s["state"] != "running":
        fail("ERR_0x1047")
    if body.issued_at:
        try:
            age = (datetime.now(timezone.utc) - parse_iso(body.issued_at)).total_seconds()
        except ValueError:
            fail("ERR_0x100C", "issued_at")
        if age > STALE_S:
            fail("ERR_0x1043", f"issued {int(age)} s ago")
    if body.action in ("timer_start", "timer_pause", "timer_reset", "timecode"):
        await guard(pid, "call")
        return await _timer(s, body)
    if body.action not in FROM:
        fail("ERR_0x1041", body.action)
    if not body.mark_ids:
        fail("ERR_0x1005", "mark_ids")
    sms = {x["mark_id"]: x for x in await db.session_marks.find({"session_id": s["id"], "mark_id": {"$in": body.mark_ids}}, {"_id": 0}).to_list(1000)}
    if len(sms) != len(set(body.mark_ids)):
        fail("ERR_0x1001", "mark not in this session")
    if body.action in CALLER_ACTIONS:
        await guard(pid, "call")
    else:
        for x in sms.values():
            if not await can(pid, "call") and not await can(pid, "read", x["snapshot"]["category_id"]):
                await guard(pid, "call")
    if body.action == "recall" and not body.confirm:
        fail("ERR_0x1042", "recall")
    if body.action == "verify" and body.outcome not in ("completed", "failed"):
        fail("ERR_0x1005", "outcome")
    for mid in body.mark_ids:  # validate every Mark first: a multi-Mark action is all or nothing
        if sms[mid]["state"] not in FROM[body.action]:
            fail("ERR_0x1041", f"{sms[mid]['snapshot'].get('display')}: {sms[mid]['state']} → {body.action}")
    uid, name, _ = me()
    out = []
    for mid in body.mark_ids:
        x = sms[mid]
        old, new, upd = x["state"], TO.get(body.action, body.outcome), {}
        if body.action == "ack":
            op = body.operator or name
            if any(a["operator"] == op and a["user_id"] == uid for a in x["acks"]):
                out.append({"mark_id": mid, "state": old, "noop": True})
                continue
            upd["acks"] = x["acks"] + [{"operator": op, "user_id": uid, "at": now(), "elapsed_ms": elapsed_ms(s)}]
        if body.action == "recall":
            upd.update(invocation=x["invocation"] + 1, acks=[], called_ms=None, done_ms=None)
        if body.action == "go":
            upd["called_ms"] = elapsed_ms(s)
            if x.get("first_called_ms") is None:
                upd["first_called_ms"] = upd["called_ms"]
        if new in ("completed", "skipped", "failed"):
            upd["done_ms"] = elapsed_ms(s)
        upd["state"] = new
        await db.session_marks.update_one({"id": x["id"]}, {"$set": upd})
        ev = await log_event(s, body.action, mid, **{"from": old, "to": new, "invocation": upd.get("invocation", x["invocation"]),
                                                    "operation_id": body.operation_id, "operator": body.operator or None,
                                                    "confirmed": body.confirm or None, "outcome": body.outcome})
        x.update(upd)
        if body.action == "go":
            await dispatch_mark(s, x)
        out.append({"mark_id": mid, "from": old, "state": new, "invocation": x["invocation"], "event_id": ev["id"], "seq": ev["seq"]})
    return {"status": "applied", "operation_id": body.operation_id, "results": out}


async def _timer(s, body):
    el = elapsed_ms(s)
    tm = dict(s.get("timer", {}))
    if body.action == "timer_start" and not tm.get("running"):
        tm.update(running=True, started_elapsed=el)
    elif body.action == "timer_pause" and tm.get("running"):
        tm.update(running=False, base_ms=timer_ms(s, el))
    elif body.action == "timer_reset":
        tm = {"running": False, "base_ms": 0, "started_elapsed": 0}
    upd = {"timer": tm}
    if body.action == "timecode":
        upd = {"timecode": {"source": "manual" if body.value else "none", "value": body.value}}
    await db.sessions.update_one({"id": s["id"]}, {"$set": upd})
    s.update(upd)
    await log_event(s, body.action, detail=body.value)
    return {"status": "applied", "operation_id": body.operation_id, "timer_ms": timer_ms(s, el), **upd}


# ---------- dispatch ----------
async def maps_for(pid, mark):
    ms = await db.output_maps.find({"production_id": pid, "enabled": True}, {"_id": 0}).to_list(10000)
    return [m for m in ms if (m["scope"] == "mark" and m["target_id"] == mark["id"]) or (m["scope"] == "category" and m["target_id"] == mark["category_id"])]


async def dispatch_mark(s, x):
    """Explicit GO → at most one dispatch per (session, Mark, invocation, mapping). No retries, nothing queued for later replay."""
    pid, mark = s["production_id"], x["snapshot"]
    prod = await get_or_404("productions", pid)
    for mp in await maps_for(pid, mark):
        did = f"{s['id']}:{mark['id']}:{x['invocation']}:{mp['id']}"
        if await db.dispatches.find_one({"id": did}, {"_id": 0, "id": 1}):
            continue
        dev = await db.output_devices.find_one({"id": mp["device_id"]}, {"_id": 0})
        reason = None
        if not dev:
            reason = "device removed"
        elif await is_safety(mark["category_id"]):
            reason = "safety category — never sent"
        elif s["mode"] != "practice" and (blk := await reliability.may_output()):
            reason = blk
        elif s["mode"] != "practice":
            reason = ("outputs globally blocked" if prod.get("outputs_blocked") else "outputs disarmed" if not s.get("armed")
                      else "this host has no output authority" if s.get("authority") != HOST_ID else "device disabled" if not dev.get("enabled") else None)
        action = {"address": mp.get("address", ""), "args": mp.get("args", []), "payload": mp.get("payload", "")}
        rec = {"id": did, "production_id": pid, "session_id": s["id"], "mark_id": mark["id"], "map_id": mp["id"], "device_id": mp["device_id"],
               "device_name": (dev or {}).get("name"), "protocol": (dev or {}).get("protocol"), "invocation": x["invocation"], "action": action,
               "at": now(), "delay_ms": mp.get("delay_ms", 0), "status": "blocked" if reason else ("scheduled" if mp.get("delay_ms") else "sending"),
               "detail": reason, "feedback": None, "practice": s["mode"] == "practice"}
        await db.dispatches.insert_one(dict(rec))
        if reason:
            await log_event(s, "dispatch", mark["id"], dispatch_id=did, status="blocked", detail=reason)
        elif mp.get("delay_ms"):
            asyncio.create_task(_later(s, x, rec, dev))
        else:
            await _send(s, x, rec, dev)


async def _later(s, x, rec, dev):
    await asyncio.sleep(rec["delay_ms"] / 1000)
    cur = await db.sessions.find_one({"id": s["id"]}, {"_id": 0})
    if not cur or cur["state"] != "running" or (cur["mode"] != "practice" and not cur.get("armed")):
        await db.dispatches.update_one({"id": rec["id"]}, {"$set": {"status": "blocked", "detail": "disarmed or ended during delay"}})
        return
    await db.dispatches.update_one({"id": rec["id"]}, {"$set": {"status": "sending"}})
    await _send(cur, x, rec, dev)
    await push(cur)


async def _send(s, x, rec, dev):
    a = await ad.get(dev)
    if s["mode"] == "practice":
        res = {"status": "simulated", "detail": "practice: mock/simulation only", **await a.simulate(rec["action"])}
    else:
        try:
            res = await asyncio.wait_for(a.send(rec["action"], rec["id"]), dev.get("timeout_ms", 2000) / 1000)
        except asyncio.TimeoutError:
            res = {"status": "unknown", "detail": "no confirmation before timeout — verify externally"}
        except Exception as e:  # noqa: BLE001 — any adapter crash after the attempt started is an uncertain delivery
            res = {"status": "unknown", "detail": f"adapter error: {type(e).__name__}"}
    upd = {"status": res["status"], "detail": res.get("detail"), "feedback": res.get("feedback"), "done_at": now()}
    await db.dispatches.update_one({"id": rec["id"]}, {"$set": upd})
    await log_event(s, "dispatch", x["mark_id"], dispatch_id=rec["id"], status=res["status"], detail=res.get("detail"))
    cur = await db.session_marks.find_one({"id": x["id"]}, {"_id": 0})
    if res["status"] in ("unknown", "failed") and cur["state"] == "called" and cur["invocation"] == rec["invocation"]:
        await db.session_marks.update_one({"id": x["id"]}, {"$set": {"state": res["status"]}})
        await log_event(s, "state", x["mark_id"], **{"from": "called", "to": res["status"], "invocation": rec["invocation"], "detail": "output " + res["status"]})


async def recover():
    """Startup: sessions are disarmed (new authority epoch); sends interrupted by a crash become 'unknown' and are never replayed."""
    for d in await db.dispatches.find({"status": {"$in": ["sending", "scheduled"]}}, {"_id": 0}).to_list(100000):
        await db.dispatches.update_one({"id": d["id"]}, {"$set": {"status": "unknown", "detail": "host stopped during send — verify externally, not replayed"}})
    await db.sessions.update_many({"state": "running"}, {"$set": {"armed": False}})


# ---------- devices & mappings ----------
class DeviceIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    protocol: str
    host: str = ""
    port: int = Field(0, ge=0, le=65535)
    enabled: bool = True
    behaviour: str = "deliver"
    timeout_ms: int = Field(2000, ge=100, le=30000)
    allow: list[str] = []


class MapIn(BaseModel):
    device_id: str
    scope: str = "mark"
    target_id: str
    address: str = ""
    args: list = []
    payload: str = Field("", max_length=2000)
    delay_ms: int = Field(0, ge=0, le=60000)
    enabled: bool = True


class TestIn(BaseModel):
    address: str = ""
    args: list = []
    payload: str = ""


@router.get("/adapters/protocols")
async def list_protocols():
    return [{"key": k, **v} for k, v in ad.PROTOCOLS.items()]


async def _device_check(body: DeviceIn):
    info = ad.PROTOCOLS.get(body.protocol)
    if not info:
        fail("ERR_0x1046", body.protocol)
    if info["status"] == "planned":
        fail("ERR_0x1048", info["label"])
    if body.protocol == "mock" and body.behaviour not in ad.MOCK_BEHAVIOURS:
        fail("ERR_0x1046", "behaviour")
    if body.protocol != "mock":
        try:
            ad.check_host(body.host)
        except ad.AdapterError as e:
            fail("ERR_0x1046", str(e))
        if not body.port:
            fail("ERR_0x1005", "port")


@router.get("/productions/{pid}/output-devices")
async def list_devices_out(pid: str):
    await guard_member(pid)
    out = []
    for d in await db.output_devices.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(500):
        a = ad.LIVE.get(d["id"])
        out.append({**d, "connected": bool(a and a.connected), "validation": ad.PROTOCOLS[d["protocol"]]["status"]})
    return out


@router.post("/productions/{pid}/output-devices")
async def create_device_out(pid: str, body: DeviceIn):
    await guard(pid, "admin")
    await _device_check(body)
    d = {"id": new_id(), "production_id": pid, **body.model_dump(), "created_at": now(), "updated_at": now()}
    await db.output_devices.insert_one(dict(d))
    await audit(pid, "create", "output_device", d["id"], f"{body.name} ({body.protocol})")
    return d


@router.put("/output-devices/{did}")
async def put_device_out(did: str, body: DeviceIn):
    d = await get_or_404("output_devices", did)
    await guard(d["production_id"], "admin")
    await _device_check(body)
    await db.output_devices.update_one({"id": did}, {"$set": {**body.model_dump(), "updated_at": now()}})
    await ad.drop(did)
    nd = await get_or_404("output_devices", did)
    await ad.get(nd)  # reconnect at once with the new settings (unless the user disconnected it)
    await audit(d["production_id"], "update", "output_device", did, body.name)
    return nd


@router.delete("/output-devices/{did}")
async def delete_device_out(did: str):
    d = await get_or_404("output_devices", did)
    await guard(d["production_id"], "admin")
    await db.output_devices.delete_one({"id": did})
    await db.output_maps.delete_many({"device_id": did})
    await ad.drop(did)
    await audit(d["production_id"], "delete", "output_device", did, d["name"])
    return {"ok": True}


@router.post("/output-devices/{did}/{op}")
async def device_op(did: str, op: str, body: Optional[TestIn] = None):
    """connect / disconnect (simulates network loss and recovery) / health / simulate. Reconnecting never replays anything."""
    d = await get_or_404("output_devices", did)
    await guard(d["production_id"], "admin")
    if op in ("connect", "disconnect"):
        await db.output_devices.update_one({"id": did}, {"$set": {"disconnected": op == "disconnect"}})
        a = await ad.get(d)
        await (a.connect() if op == "connect" else a.disconnect())
        await audit(d["production_id"], op, "output_device", did, d["name"])
        return await a.health()
    a = await ad.get(d)
    if op == "health":
        return await a.health()
    if op == "simulate":
        return await a.simulate((body or TestIn()).model_dump())
    fail("ERR_0x1001", op)


@router.get("/output-devices/{did}/inbox")
async def mock_inbox(did: str):
    d = await get_or_404("output_devices", did)
    await guard_member(d["production_id"])
    return ad.MockAdapter.INBOX.get(did, []) if d["protocol"] == "mock" else []


@router.get("/productions/{pid}/output-maps")
async def list_maps(pid: str):
    await guard_member(pid)
    return await db.output_maps.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(10000)


async def _map_check(pid, body: MapIn):
    dev = await get_or_404("output_devices", body.device_id)
    if dev["production_id"] != pid or body.scope not in ("mark", "category"):
        fail("ERR_0x1046", "device or scope")
    if body.scope == "mark":
        m = await get_or_404("marks", body.target_id)
        cat_id = m["category_id"]
    else:
        cat_id = body.target_id
        await get_or_404("categories", cat_id)
    if await is_safety(cat_id):
        fail("ERR_0x1045", "motion/SFX and safety categories never get an output")
    errs = ad.CLASSES[dev["protocol"]](dev).validate({"address": body.address, "args": body.args, "payload": body.payload})
    if errs:
        fail("ERR_0x1046", "; ".join(errs))


@router.post("/productions/{pid}/output-maps")
async def create_map(pid: str, body: MapIn):
    await guard(pid, "admin")
    await _map_check(pid, body)
    mp = {"id": new_id(), "production_id": pid, **body.model_dump(), "created_at": now()}
    await db.output_maps.insert_one(dict(mp))
    await audit(pid, "create", "output_map", mp["id"], body.address)
    return mp


@router.put("/output-maps/{mid}")
async def put_map(mid: str, body: MapIn):
    mp = await get_or_404("output_maps", mid)
    await guard(mp["production_id"], "admin")
    await _map_check(mp["production_id"], body)
    await db.output_maps.update_one({"id": mid}, {"$set": body.model_dump()})
    await audit(mp["production_id"], "update", "output_map", mid, body.address)
    return await get_or_404("output_maps", mid)


@router.delete("/output-maps/{mid}")
async def delete_map(mid: str):
    mp = await get_or_404("output_maps", mid)
    await guard(mp["production_id"], "admin")
    await db.output_maps.delete_one({"id": mid})
    await audit(mp["production_id"], "delete", "output_map", mid, mp.get("address"))
    return {"ok": True}


# ---------- report ----------
async def build_report(s):
    v = await session_view(s)
    rows = []
    for x in v["marks"]:
        m = x["snapshot"]
        ds = [d for d in v["dispatches"] if d["mark_id"] == x["mark_id"]]
        first = x.get("first_called_ms", x["called_ms"])
        dev = None if x["planned_ms"] is None or first is None else first - x["planned_ms"]
        rows.append({"order": x["order"] + 1, "mark": m.get("display"), "title": m.get("title", ""), "revision": x["revision"], "state": x["state"],
                     "invocations": x["invocation"], "planned_ms": x["planned_ms"], "first_called_ms": first, "called_ms": x["called_ms"], "deviation_ms": dev,
                     "done_ms": x["done_ms"], "acks": ", ".join(a["operator"] for a in x["acks"]),
                     "outputs": ", ".join(f"{d['device_name']}:{d['status']}" for d in ds),
                     "outputs_list": [{"device": d["device_name"], "status": d["status"], "invocation": d["invocation"]} for d in ds]})
    counts = {}
    for r in rows:
        counts[r["state"]] = counts.get(r["state"], 0) + 1
    still = {x["mark_id"] for x in v["marks"] if x["state"] == "unknown"}
    unknown = [{**d, "resolved": d["mark_id"] not in still} for d in v["dispatches"] if d["status"] == "unknown"]
    meta = {k: s.get(k) for k in ("id", "name", "mode", "state", "started_at", "ended_at", "started_by", "script_name", "script_version", "variant_name")}
    return {"session": meta, "practice": s["mode"] == "practice", "elapsed_ms": v["elapsed_ms"], "counts": counts, "rows": rows,
            "unknown_deliveries": [{k: d[k] for k in ("id", "mark_id", "device_name", "detail", "resolved")} for d in unknown],
            "unknown_open": sum(1 for d in unknown if not d["resolved"]),
            "recalls": sum(r["invocations"] - 1 for r in rows), "events": await db.show_events.count_documents({"session_id": s["id"]})}


@router.get("/sessions/{sid}/report")
async def session_report(sid: str, fmt: str = "json"):
    s = await get_session(sid)
    rep = await build_report(s)
    if fmt == "json":
        return rep
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=[k for k in rep["rows"][0] if k != "outputs_list"] if rep["rows"] else ["order"], extrasaction="ignore")
    w.writeheader()
    w.writerows(rep["rows"])
    name = re.sub(r"[^\w.-]+", "_", f"{s['name']}_report.csv")
    return Response(buf.getvalue().encode("utf-8-sig"), media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="{name}"'})
