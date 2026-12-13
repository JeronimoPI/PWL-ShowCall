"""Gate 5 intercom (F20, ADR-0015): channels, messages, read receipts, priority, announcements, do-not-disturb, history and channel rights;
push-to-talk signalling for WebRTC on the LAN. A separate service: it never imports or calls the live/show modules, keeps PTT signalling
in memory only (no audio passes or is stored on the host) and its failure cannot affect showcalling.
"""
import time
from collections import deque
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from authz import can, current, guard, guard_member, is_owner, resolve_principal
from core import audit, db, emit, fail, get_or_404, new_id, now

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])
KINDS = ["group", "discipline", "private", "announce"]
PRIORITIES = ["normal", "high", "urgent"]
STATE = {"enabled": True}  # PTT signalling switch (tests use it to simulate an intercom outage)
_peers: dict = {}  # channel_id -> {peer_id: {"user_id", "name", "seen", "talking"}}
_inbox: dict = {}  # peer_id -> deque of signals
PEER_TTL = 20


def me():
    p = current() or {}
    return p.get("user_id", "local-owner"), p.get("name", "Lokaal")


class ChannelIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    kind: str = "group"
    category_id: Optional[str] = None
    members: list[str] = []
    ptt: bool = True


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=4000)
    priority: str = "normal"
    mark_id: Optional[str] = None
    section_id: Optional[str] = None
    attachment_task_id: Optional[str] = None


class PrefsIn(BaseModel):
    dnd: bool = False
    muted: list[str] = []


class SignalIn(BaseModel):
    peer_id: str = Field(min_length=8, max_length=64)
    to: Optional[str] = None
    type: str
    data: dict = {}


async def can_read(ch):
    uid, _ = me()
    if is_owner():
        return True
    if ch["kind"] == "private":
        return uid in ch.get("members", [])
    if ch["kind"] == "discipline" and ch.get("category_id"):
        return await can(ch["production_id"], "read", ch["category_id"])
    return True


async def can_post(ch):
    if ch["kind"] == "announce":
        return await can(ch["production_id"], "admin") or await can(ch["production_id"], "call")
    return await can_read(ch)


async def channel(cid, post=False):
    ch = await get_or_404("channels", cid)
    await guard_member(ch["production_id"])
    if not await can_read(ch) or (post and not await can_post(ch)):
        fail("ERR_0x1022", "channel")
    return ch


@router.get("/productions/{pid}/channels")
async def list_channels(pid: str):
    await guard_member(pid)
    uid, _ = me()
    out = []
    for ch in await db.channels.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(500):
        if ch.get("archived") or not await can_read(ch):
            continue
        msgs = await db.messages.find({"channel_id": ch["id"]}, {"_id": 0, "read_by": 1, "priority": 1, "user_id": 1}).to_list(100000)
        unread = [m for m in msgs if uid not in m.get("read_by", []) and m.get("user_id") != uid]
        out.append({**ch, "unread": len(unread), "urgent_unread": len([m for m in unread if m["priority"] == "urgent"]), "can_post": await can_post(ch),
                    "talkers": [p["name"] for p in _peers.get(ch["id"], {}).values() if p["talking"]]})
    return out


@router.post("/productions/{pid}/channels")
async def create_channel(pid: str, body: ChannelIn):
    uid, _ = me()
    if body.kind not in KINDS:
        fail("ERR_0x1005", "kind")
    if body.kind == "private":
        await guard_member(pid)
    else:
        await guard(pid, "admin")
    if body.kind == "discipline" and not body.category_id:
        fail("ERR_0x1005", "category_id")
    ch = {"id": new_id(), "production_id": pid, **body.model_dump(), "created_by": uid, "created_at": now()}
    if body.kind == "private" and uid not in ch["members"]:
        ch["members"].append(uid)
    await db.channels.insert_one(dict(ch))
    await audit(pid, "create", "channel", ch["id"], body.name)
    await emit(pid, "chat", "channel", ch["id"])
    return ch


@router.delete("/channels/{cid}")
async def delete_channel(cid: str):
    ch = await get_or_404("channels", cid)
    await guard(ch["production_id"], "admin")
    await db.channels.update_one({"id": cid}, {"$set": {"archived": True}})
    await audit(ch["production_id"], "archive", "channel", cid, ch["name"])
    return {"ok": True}


@router.get("/channels/{cid}/messages")
async def list_messages(cid: str, before: str = "", limit: int = 200):
    await channel(cid)
    msgs = await db.messages.find({"channel_id": cid}, {"_id": 0}).sort("at", 1).to_list(100000)
    return [m for m in msgs if not before or m["at"] < before][-min(limit, 1000):]


@router.post("/channels/{cid}/messages")
async def post_message(cid: str, body: MessageIn):
    ch = await channel(cid, post=True)
    if body.priority not in PRIORITIES:
        fail("ERR_0x1005", "priority")
    for coll, ref in (("marks", body.mark_id), ("sections", body.section_id), ("tasks", body.attachment_task_id)):
        if ref and (await get_or_404(coll, ref))["production_id"] != ch["production_id"]:
            fail("ERR_0x1001", ref)
    uid, name = me()
    m = {"id": new_id(), "production_id": ch["production_id"], "channel_id": cid, **body.model_dump(), "user_id": uid, "author": name,
         "announcement": ch["kind"] == "announce", "read_by": [uid], "at": now()}
    await db.messages.insert_one(dict(m))
    await emit(ch["production_id"], "chat", "message", m["id"])
    return m


@router.post("/channels/{cid}/read")
async def mark_read(cid: str):
    ch = await channel(cid)
    uid, _ = me()
    n = 0
    for m in await db.messages.find({"channel_id": cid}, {"_id": 0, "id": 1, "read_by": 1}).to_list(100000):
        if uid not in m.get("read_by", []):
            await db.messages.update_one({"id": m["id"]}, {"$set": {"read_by": m.get("read_by", []) + [uid]}})
            n += 1
    if n:
        await emit(ch["production_id"], "chat", "read", cid)
    return {"ok": True, "marked": n}


@router.get("/productions/{pid}/chat/prefs")
async def get_prefs(pid: str):
    await guard_member(pid)
    uid, _ = me()
    return await db.chat_prefs.find_one({"id": f"{pid}:{uid}"}, {"_id": 0}) or {"dnd": False, "muted": []}


@router.put("/productions/{pid}/chat/prefs")
async def put_prefs(pid: str, body: PrefsIn):
    await guard_member(pid)
    uid, _ = me()
    pid_uid = f"{pid}:{uid}"
    if await db.chat_prefs.find_one({"id": pid_uid}, {"_id": 0, "id": 1}):
        await db.chat_prefs.update_one({"id": pid_uid}, {"$set": body.model_dump()})
    else:
        await db.chat_prefs.insert_one({"id": pid_uid, "production_id": pid, "user_id": uid, **body.model_dump()})
    return {"id": pid_uid, **body.model_dump()}


# ---------- push-to-talk signalling (LAN WebRTC; in memory, nothing recorded) ----------
def _gc(cid):
    t = time.monotonic()
    for k in [k for k, p in _peers.get(cid, {}).items() if t - p["seen"] > PEER_TTL]:
        _peers[cid].pop(k, None)
        _inbox.pop(k, None)


@router.post("/channels/{cid}/ptt")
async def ptt_signal(cid: str, body: SignalIn):
    """join / leave / talk / stop / offer / answer / ice. Talking needs the post right; listening needs the read right."""
    if not STATE["enabled"]:
        fail("ERR_0x1057")
    ch = await channel(cid, post=body.type in ("talk",))
    if not ch.get("ptt", True):
        fail("ERR_0x1057", "push-to-talk is off for this channel")
    uid, name = me()
    peers = _peers.setdefault(cid, {})
    _gc(cid)
    if body.type == "join":
        peers[body.peer_id] = {"user_id": uid, "name": name, "seen": time.monotonic(), "talking": False}
        _inbox.setdefault(body.peer_id, deque(maxlen=500))
    elif body.peer_id not in peers or peers[body.peer_id]["user_id"] != uid:
        fail("ERR_0x1057", "join the channel first")
    p = peers.get(body.peer_id)
    p["seen"] = time.monotonic()
    if body.type == "leave":
        peers.pop(body.peer_id, None)
        _inbox.pop(body.peer_id, None)
    elif body.type in ("talk", "stop"):
        p["talking"] = body.type == "talk"
    if body.type in ("offer", "answer", "ice"):
        if body.to not in peers:
            fail("ERR_0x1001", "peer")
        _inbox[body.to].append({"from": body.peer_id, "name": name, "type": body.type, "data": body.data})
    elif body.type != "leave":
        for k in peers:
            if k != body.peer_id:
                _inbox[k].append({"from": body.peer_id, "name": name, "type": body.type, "data": {}})
    return {"ok": True, "peers": [{"peer_id": k, "name": v["name"], "talking": v["talking"]} for k, v in peers.items() if k != body.peer_id]}


@router.get("/channels/{cid}/ptt/{peer_id}")
async def ptt_poll(cid: str, peer_id: str):
    if not STATE["enabled"]:
        fail("ERR_0x1057")
    await channel(cid)
    uid, _ = me()
    p = _peers.get(cid, {}).get(peer_id)
    if not p or p["user_id"] != uid:
        fail("ERR_0x1057", "join the channel first")
    p["seen"] = time.monotonic()
    q = _inbox.get(peer_id, deque())
    out = list(q)
    q.clear()
    return {"signals": out, "peers": [{"peer_id": k, "name": v["name"], "talking": v["talking"]} for k, v in _peers.get(cid, {}).items() if k != peer_id]}


class StateIn(BaseModel):
    enabled: bool


@router.post("/intercom/state")
async def intercom_state(body: StateIn):
    """Owner switch for the whole PTT service (maintenance / outage drills). Chat history stays available."""
    if not is_owner():
        fail("ERR_0x1022", "owner only")
    STATE["enabled"] = body.enabled
    if not body.enabled:
        _peers.clear()
        _inbox.clear()
    return {"ok": True, **STATE}
