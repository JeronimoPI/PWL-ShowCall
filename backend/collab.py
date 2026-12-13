"""Gate 2 collaboration API: accounts, roles/ACL, devices, QR pairing, events + WebSocket, LAN info (F03/F04/F15/F21)."""
from websockets.exceptions import ConnectionClosed
import asyncio
import os
from typing import Optional
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect
from starlette.websockets import WebSocketState
from fastapi.responses import Response
from pydantic import BaseModel
from core import db, now, new_id, get_or_404, audit, fail, SUBSCRIBERS, DATA_DIR
from authz import (resolve_principal, current, is_owner, guard, permissions, readable_categories, deny, token_hash, new_token,
                   hash_password, verify_password, iso_in, default_roles, ACTIONS, principal_for_token, OWNER, PRINCIPAL)

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])


class UserIn(BaseModel):
    name: str
    email: str = ""
    password: str = ""


class RoleIn(BaseModel):
    name: str
    grants: dict[str, list[str]] = {}


class RolePatch(BaseModel):
    name: Optional[str] = None
    grants: Optional[dict[str, list[str]]] = None


class MemberIn(BaseModel):
    role_id: str
    overrides: list[dict] = []


class PairingIn(BaseModel):
    user_id: str
    ttl_minutes: int = 10
    guest: bool = False
    guest_hours: int = 8


class RedeemIn(BaseModel):
    code: str
    device_name: str = "Mobiel"
    profile: str = "phone"


class LoginIn(BaseModel):
    email: str
    password: str
    device_name: str = "Desktop"


class HeartbeatIn(BaseModel):
    battery: Optional[float] = None
    charging: Optional[bool] = None
    online: bool = True
    mode: str = ""
    outbox: int = 0
    last_seq: int = 0


def public_device(d):
    return {k: v for k, v in d.items() if k not in ("token_hash", "_id")}


async def ensure_roles(pid):
    if not await db.roles.count_documents({"production_id": pid}):
        cats = await db.categories.find({"production_id": pid}, {"_id": 0}).to_list(1000)
        for r in default_roles(pid, cats):
            await db.roles.insert_one({"id": new_id(), "production_id": pid, **r, "builtin": True, "created_at": now()})


def validate_grants(grants, cat_ids):
    for k, acts in grants.items():
        if k != "*" and k not in cat_ids:
            fail("ERR_0x1001", f"category {k}")
        bad = [a for a in acts if a not in ACTIONS]
        if bad:
            fail("ERR_0x100C", f"unknown action {bad[0]}")


async def issue_device(user_id, name, profile, guest=False, guest_hours=8, pid=None):
    tok = new_token()
    d = {"id": new_id(), "production_id": pid, "user_id": user_id, "name": name[:60], "profile": profile, "token_hash": token_hash(tok),
         "guest": guest, "expires_at": iso_in(guest_hours * 60) if guest else None, "revoked_at": None, "created_at": now(), "last_seen": now(), "status": {}}
    await db.devices.insert_one(dict(d))
    return tok, public_device(d)


# ---------- identity ----------
@router.get("/auth/me")
async def me():
    p = current()
    out = {"principal": p, "owner": is_owner(p), "productions": {}}
    if p and not is_owner(p):
        for m in await db.memberships.find({"user_id": p["user_id"]}, {"_id": 0}).to_list(1000):
            perms = await permissions(m["production_id"])
            out["productions"][m["production_id"]] = {k: sorted(v) for k, v in perms.items()}
    return out


@router.post("/auth/login")
async def login(body: LoginIn):
    u = await db.users.find_one({"email": body.email.strip().lower()}, {"_id": 0})
    if not u or not u.get("password_hash") or not verify_password(u["password_hash"], body.password):
        deny("ERR_0x1021", "Wrong e-mail or password", 401)
    tok, dev = await issue_device(u["id"], body.device_name, "desktop")
    return {"token": tok, "device": dev, "user": {"id": u["id"], "name": u["name"]}}


@router.get("/users")
async def list_users():
    p = current()
    if not is_owner(p):
        admin = False
        for m in await db.memberships.find({"user_id": p["user_id"]}, {"_id": 0, "production_id": 1}).to_list(1000):
            admin = admin or "admin" in (await permissions(m["production_id"])).get("*", set())
        if not admin:
            deny()
    return [u for u in await db.users.find({}, {"_id": 0, "password_hash": 0}).sort("name", 1).to_list(1000) if not u.get("deleted_at")]


@router.post("/users")
async def create_user(body: UserIn):
    if not is_owner():
        deny()
    email = body.email.strip().lower()
    if email and await db.users.find_one({"email": email}, {"_id": 1}):
        fail("ERR_0x1002", email)
    u = {"id": new_id(), "name": body.name.strip()[:80], "email": email, "disabled": False, "created_at": now()}
    if body.password:
        if len(body.password) < 8:
            fail("ERR_0x100C", "password needs 8+ characters")
        u["password_hash"] = hash_password(body.password)
    await db.users.insert_one(dict(u))
    await audit(None, "create", "user", u["id"], u["name"])
    u.pop("password_hash", None)
    u.pop("_id", None)
    return u


@router.delete("/users/{uid}")
async def delete_user(uid: str):
    """Soft delete (GDPR-friendly): disable the account, revoke its devices and remove memberships; audit history stays."""
    if not is_owner():
        deny()
    u = await get_or_404("users", uid)
    await db.users.update_one({"id": uid}, {"$set": {"disabled": True, "deleted_at": now(), "email": "", "password_hash": None}})
    await db.devices.update_many({"user_id": uid}, {"$set": {"revoked_at": now()}})
    await db.memberships.delete_many({"user_id": uid})
    await audit(None, "delete", "user", uid, u["name"])
    return {"ok": True}


# ---------- roles & members ----------
@router.get("/productions/{pid}/roles")
async def list_roles(pid: str):
    await get_or_404("productions", pid)
    await ensure_roles(pid)
    return await db.roles.find({"production_id": pid}, {"_id": 0}).sort("created_at", 1).to_list(500)


@router.post("/productions/{pid}/roles")
async def create_role(pid: str, body: RoleIn):
    await guard(pid, "admin")
    cats = {c["id"] for c in await db.categories.find({"production_id": pid}, {"_id": 0, "id": 1}).to_list(1000)}
    validate_grants(body.grants, cats)
    r = {"id": new_id(), "production_id": pid, "name": body.name, "grants": body.grants, "builtin": False, "created_at": now()}
    await db.roles.insert_one(dict(r))
    await audit(pid, "create", "role", r["id"], body.name)
    r.pop("_id", None)
    return r


@router.patch("/roles/{rid}")
async def patch_role(rid: str, body: RolePatch):
    r = await get_or_404("roles", rid)
    await guard(r["production_id"], "admin")
    upd = body.model_dump(exclude_none=True)
    if "grants" in upd:
        cats = {c["id"] for c in await db.categories.find({"production_id": r["production_id"]}, {"_id": 0, "id": 1}).to_list(1000)}
        validate_grants(upd["grants"], cats)
    await db.roles.update_one({"id": rid}, {"$set": upd})
    await audit(r["production_id"], "update", "role", rid, list(upd))
    return await get_or_404("roles", rid)


@router.delete("/roles/{rid}")
async def delete_role(rid: str):
    r = await get_or_404("roles", rid)
    await guard(r["production_id"], "admin")
    if await db.memberships.count_documents({"role_id": rid}):
        fail("ERR_0x1009", "role still assigned")
    await db.roles.delete_one({"id": rid})
    await audit(r["production_id"], "delete", "role", rid, r["name"])
    return {"ok": True}


@router.get("/productions/{pid}/members")
async def list_members(pid: str):
    await guard(pid, "admin")
    users = {u["id"]: u for u in await db.users.find({}, {"_id": 0, "password_hash": 0}).to_list(1000)}
    out = []
    for m in await db.memberships.find({"production_id": pid}, {"_id": 0}).to_list(1000):
        out.append({**m, "user": users.get(m["user_id"])})
    return out


@router.put("/productions/{pid}/members/{uid}")
async def put_member(pid: str, uid: str, body: MemberIn):
    await guard(pid, "admin")
    await get_or_404("users", uid)
    role = await get_or_404("roles", body.role_id)
    if role["production_id"] != pid:
        fail("ERR_0x1001", "role")
    cats = {c["id"] for c in await db.categories.find({"production_id": pid}, {"_id": 0, "id": 1}).to_list(1000)}
    for o in body.overrides:
        if o.get("effect") not in ("allow", "deny") or o.get("action") not in ACTIONS or (o.get("category_id") != "*" and o.get("category_id") not in cats):
            fail("ERR_0x100C", f"invalid override {o}")
    cur = await db.memberships.find_one({"production_id": pid, "user_id": uid}, {"_id": 0})
    doc = {"id": cur["id"] if cur else new_id(), "production_id": pid, "user_id": uid, "role_id": body.role_id,
           "overrides": body.overrides, "updated_at": now()}
    await db.memberships.replace_one({"id": doc["id"]}, doc, upsert=True)
    await audit(pid, "update", "member", uid, role["name"])
    return doc


@router.delete("/productions/{pid}/members/{uid}")
async def delete_member(pid: str, uid: str):
    await guard(pid, "admin")
    await db.memberships.delete_many({"production_id": pid, "user_id": uid})
    await audit(pid, "delete", "member", uid)
    return {"ok": True}


# ---------- devices & pairing ----------
@router.post("/productions/{pid}/pairings")
async def create_pairing(pid: str, body: PairingIn):
    await guard(pid, "admin")
    await get_or_404("users", body.user_id)
    if not await db.memberships.find_one({"production_id": pid, "user_id": body.user_id}, {"_id": 1}):
        fail("ERR_0x1001", "user is not a member of this production")
    code = new_token()[:22]
    ttl = max(1, min(body.ttl_minutes, 60))
    rec = {"id": new_id(), "production_id": pid, "user_id": body.user_id, "code_hash": token_hash(code), "expires_at": iso_in(ttl),
           "guest": body.guest, "guest_hours": max(1, min(body.guest_hours, 72)), "used_at": None, "created_at": now()}
    await db.pairings.insert_one(dict(rec))
    await audit(pid, "create", "pairing", rec["id"], f"user {body.user_id} ttl {ttl}m")
    return {"code": code, "expires_at": rec["expires_at"], "guest": body.guest}


@router.post("/pairing/redeem")
async def pair_redeem(body: RedeemIn):
    rec = await db.pairings.find_one({"code_hash": token_hash(body.code.strip())}, {"_id": 0})
    if not rec or rec.get("used_at") or rec["expires_at"] < now():
        deny("ERR_0x1023", "Pairing code invalid, used or expired", 401)
    await db.pairings.update_one({"id": rec["id"]}, {"$set": {"used_at": now()}})
    tok, dev = await issue_device(rec["user_id"], body.device_name, body.profile, rec["guest"], rec["guest_hours"], rec["production_id"])
    PRINCIPAL.set({"kind": "device", "user_id": rec["user_id"], "device_id": dev["id"], "name": dev["name"]})
    await audit(rec["production_id"], "pair", "device", dev["id"], body.device_name)
    u = await db.users.find_one({"id": rec["user_id"]}, {"_id": 0, "password_hash": 0})
    return {"token": tok, "device": dev, "user": u, "production_id": rec["production_id"]}


@router.get("/productions/{pid}/devices")
async def list_devices(pid: str):
    await guard(pid, "admin")
    uids = [m["user_id"] for m in await db.memberships.find({"production_id": pid}, {"_id": 0, "user_id": 1}).to_list(1000)]
    devs = await db.devices.find({"user_id": {"$in": uids}}, {"_id": 0, "token_hash": 0}).sort("created_at", -1).to_list(1000)
    return devs


@router.post("/devices/{did}/revoke")
async def revoke_device(did: str, production_id: str = Query(...)):
    await guard(production_id, "admin")
    d = await get_or_404("devices", did)
    await db.devices.update_one({"id": did}, {"$set": {"revoked_at": now()}})
    await audit(production_id, "revoke", "device", did, d["name"])
    for qs in list(SUBSCRIBERS.values()):
        for q in list(qs):
            if getattr(q, "device_id", None) == did:
                q.put_nowait({"action": "revoked"})
    return {"ok": True}


@router.post("/devices/me/heartbeat")
async def heartbeat(body: HeartbeatIn):
    p = current()
    if not p or is_owner(p):
        return {"ok": True, "owner": True}
    await db.devices.update_one({"id": p["device_id"]}, {"$set": {"last_seen": now(), "status": body.model_dump()}})
    return {"ok": True, "server_time": now()}


# ---------- events ----------
async def visible_event(ev, readable):
    return readable is None or not ev.get("category_id") or ev["category_id"] in readable


@router.get("/productions/{pid}/events")
async def events(pid: str, after: int = 0, limit: int = Query(500, le=5000), tail: bool = False):
    from authz import guard_member
    await guard_member(pid)
    if tail:
        last = await db.events.find({"production_id": pid}, {"_id": 0, "seq": 1}).sort("seq", -1).limit(1).to_list(1)
        return {"events": [], "last_seq": last[0]["seq"] if last else 0, "more": False}
    readable = await readable_categories(pid)
    evs = await db.events.find({"production_id": pid, "seq": {"$gt": after}}, {"_id": 0}).sort("seq", 1).limit(limit).to_list(limit)
    last = evs[-1]["seq"] if evs else after
    return {"events": [e for e in evs if await visible_event(e, readable)], "last_seq": last, "more": len(evs) == limit}


@router.websocket("/productions/{pid}/ws")
async def events_ws(ws: WebSocket, pid: str, after: int = 0):
    from authz import guard_member
    p = current()
    try:
        await guard_member(pid)
    except Exception:
        await ws.close(code=4403)
        return
    await ws.accept()
    q = asyncio.Queue()
    q.device_id = p.get("device_id") if p else None
    SUBSCRIBERS.setdefault(pid, set()).add(q)
    gone = asyncio.create_task(_until_disconnect(ws))  # notices a client close at once instead of on the next send
    try:
        readable = await readable_categories(pid)
        backlog = await db.events.find({"production_id": pid, "seq": {"$gt": after}}, {"_id": 0}).sort("seq", 1).limit(2000).to_list(2000)
        for e in backlog:
            if await visible_event(e, readable):
                await ws.send_json(e)
        await ws.send_json({"action": "ready", "server_time": now()})
        while True:
            get = asyncio.create_task(q.get())
            done, _ = await asyncio.wait({get, gone}, timeout=20, return_when=asyncio.FIRST_COMPLETED)
            if get not in done:
                get.cancel()  # Queue.get is cancellation-safe: no event is lost
                if gone in done:
                    return
                await ws.send_json({"action": "ping", "server_time": now()})
                continue
            ev = get.result()
            if ev.get("action") == "revoked":
                await ws.send_json(ev)
                await ws.close(code=4401)
                return
            if p and not is_owner(p):
                PRINCIPAL.set(p)
                if not await principal_for_token(ws.query_params.get("token", "")):
                    await ws.close(code=4401)
                    return
                if ev.get("entity") in ("member", "role"):
                    readable = await readable_categories(pid)
            if await visible_event(ev, readable):
                await ws.send_json(ev)
    except (WebSocketDisconnect, ConnectionClosed):
        pass  # normal close or close/send race
    except RuntimeError:
        if WebSocketState.DISCONNECTED not in (ws.client_state, ws.application_state):
            raise  # not a disconnect: surface it
    finally:
        gone.cancel()
        subs = SUBSCRIBERS.get(pid)
        if subs is not None:
            subs.discard(q)
            if not subs:
                SUBSCRIBERS.pop(pid, None)


async def _until_disconnect(ws: WebSocket):
    try:
        while (await ws.receive())["type"] != "websocket.disconnect":
            pass
    except (WebSocketDisconnect, ConnectionClosed, RuntimeError):
        pass


if os.environ.get("SSM_TEST_HOOKS") == "1":
    @router.get("/productions/{pid}/ws-subscribers")
    async def ws_subscribers(pid: str):  # test hook only: proves disconnected clients are released
        return {"count": len(SUBSCRIBERS.get(pid, ()))}


# ---------- LAN ----------
@router.get("/lan/info")
async def lan_info():
    ca = DATA_DIR / "tls" / "ca.crt"
    fp = None
    if ca.exists():
        from lan_tls import fingerprint
        fp = fingerprint(ca.read_bytes())
    return {"mode": os.environ.get("SSM_MODE", "standalone"), "bind": os.environ.get("SSM_BIND"), "tls": os.environ.get("SSM_TLS") == "1",
            "ca_fingerprint": fp, "public_url": os.environ.get("SSM_PUBLIC_URL"), "owner_access": os.environ["OWNER_ACCESS"]}


@router.get("/lan/ca.crt")
async def lan_ca():
    ca = DATA_DIR / "tls" / "ca.crt"
    if not ca.exists():
        fail("ERR_0x1001", "no LAN CA on this host")
    return Response(ca.read_bytes(), media_type="application/x-x509-ca-cert", headers={"Content-Disposition": 'attachment; filename="pwl-ssm-ca.crt"'})


__all__ = ["router", "OWNER"]
