"""Gate 6 reliability (F16, F22; ADR-0017/0018): exclusive leadership with fencing epochs and MANUAL takeover, replication of committed
snapshots with checksums, pre-show diagnostics, signed updates that never apply during a show, and isolated plugins.
"""
import asyncio
import base64
import hashlib
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Optional

import httpx
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey
from fastapi import APIRouter, Depends, Header
from pydantic import BaseModel, Field

from authz import resolve_principal, guard, guard_member, is_owner
from core import db, now, new_id, fail, DATA_DIR

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])
peer = APIRouter(prefix="/api/cluster/peer")  # node-to-node, authenticated by the shared cluster secret only
KEYS = json.loads((Path(__file__).with_name("release_keys.json")).read_text(encoding="utf-8"))["ed25519"]
APP_VERSION = "0.6.0"
HOOKS: dict = {}  # set by server.py: snapshot, clone_production, create_backup (avoids importing server as a module)


def node_id():
    f = DATA_DIR / "node_id"
    if not f.exists():
        f.write_text(new_id(), encoding="utf-8")
    return f.read_text(encoding="utf-8").strip()


async def cluster():
    c = await db.cluster.find_one({"id": "cluster"}, {"_id": 0})
    if not c:
        c = {"id": "cluster", "production_id": None, "role": "primary", "epoch": 1, "leader": node_id(), "peer_url": "", "secret": "", "fenced": False,
             "last_sync": None, "last_sync_ok": None, "updated_at": now()}
        await db.cluster.insert_one(dict(c))
    return c


async def _set(**kw):
    await db.cluster.update_one({"id": "cluster"}, {"$set": {**kw, "updated_at": now()}})


async def may_output() -> Optional[str]:
    """None = this node holds exclusive authority. Otherwise the reason outputs are blocked (uncertain authority → block)."""
    c = await cluster()
    if c["fenced"]:
        return "this host was fenced by a newer leader"
    if c["role"] != "primary" or c["leader"] != node_id():
        return "this host is standby (no output authority)"
    return None


async def confirm_authority(standalone_ok=False) -> Optional[str]:
    """Before arming: a primary with a configured peer asks it. Peer newer leader → fence self; peer unreachable → uncertain → block
    unless a person explicitly confirms standalone operation."""
    blk = await may_output()
    c = await cluster()
    if blk or not (c["peer_url"] and c["secret"]):
        return blk
    try:
        r = await _peer("GET", "/status", c)
    except (httpx.HTTPError, ValueError):
        return None if standalone_ok else "peer not reachable: authority uncertain (confirm standalone to arm)"
    if r.get("role") == "primary" and int(r.get("epoch", 0)) > c["epoch"]:
        await _set(fenced=True, role="standby", leader=r.get("node_id", ""), epoch=int(r["epoch"]))
        return "this host was fenced by a newer leader"
    return None


# ---------- leadership ----------
class ClusterIn(BaseModel):
    role: str
    peer_url: str = Field("", max_length=200)
    secret: str = Field("", max_length=200)


class TakeoverIn(BaseModel):
    confirm: bool = False
    primary_confirmed_down: bool = False
    reason: str = Field("", max_length=300)


def _owner():
    if not is_owner():
        fail("ERR_0x1022", "owner only")


@router.get("/cluster")
async def get_cluster():
    c = await cluster()
    return {**{k: v for k, v in c.items() if k != "secret"}, "node_id": node_id(), "has_secret": bool(c["secret"]), "output_block": await may_output()}


@router.put("/cluster")
async def put_cluster(body: ClusterIn):
    _owner()
    if body.role not in ("primary", "standby"):
        fail("ERR_0x1005", "role")
    c = await cluster()
    upd = {"role": body.role, "peer_url": body.peer_url.rstrip("/"), "secret": body.secret or c["secret"]}
    if body.role == "standby":
        upd["leader"] = ""
    elif c["role"] == "standby":  # becoming primary only through an explicit takeover
        fail("ERR_0x1060", "use takeover")
    await _set(**upd)
    return await get_cluster()


async def _peer(method, path, c, **kw):
    async with httpx.AsyncClient(timeout=4, trust_env=False, verify=False) as h:
        r = await h.request(method, f"{c['peer_url']}/api/cluster/peer{path}", headers={"X-SSM-Cluster": c["secret"]}, **kw)
    r.raise_for_status()
    return r.json()


@router.post("/cluster/takeover")
async def takeover(body: TakeoverIn):
    """Manual takeover (user choice: never automatic). The old primary must be fenced (ack) or confirmed down by a person."""
    _owner()
    c = await cluster()
    if c["role"] != "standby":
        fail("ERR_0x1060", "already primary")
    if not body.confirm:
        fail("ERR_0x1042", "takeover")
    epoch, fenced_ack = c["epoch"] + 1, False
    if c["peer_url"] and c["secret"]:
        try:
            r = await _peer("POST", "/fence", c, json={"epoch": epoch, "by": node_id()})
            fenced_ack = r.get("fenced") is True
        except (httpx.HTTPError, ValueError):
            fenced_ack = False
    if not fenced_ack and not body.primary_confirmed_down:
        fail("ERR_0x1061")
    await _set(role="primary", leader=node_id(), epoch=epoch, fenced=False)
    await db.cluster_log.insert_one({"id": new_id(), "production_id": None, "at": now(), "event": "takeover", "epoch": epoch, "fenced_ack": fenced_ack,
                                     "reason": body.reason})
    for s in await db.sessions.find({"state": "running"}, {"_id": 0, "id": 1}).to_list(100):  # new leader starts disarmed
        await db.sessions.update_one({"id": s["id"]}, {"$set": {"armed": False}})
    restored = await _restore_replicas()
    return {"ok": True, "epoch": epoch, "fenced_ack": fenced_ack, "restored": restored}


def _check_secret(secret, c):
    if not c["secret"] or secret != c["secret"]:
        fail("ERR_0x1022", "cluster secret")


@peer.get("/status")
async def peer_status(x_ssm_cluster: str = Header("")):
    c = await cluster()
    _check_secret(x_ssm_cluster, c)
    return {"role": c["role"], "epoch": c["epoch"], "node_id": node_id(), "fenced": c["fenced"]}


@peer.post("/fence")
async def peer_fence(body: dict, x_ssm_cluster: str = Header("")):
    c = await cluster()
    _check_secret(x_ssm_cluster, c)
    if int(body.get("epoch", 0)) <= c["epoch"]:
        return {"fenced": False, "epoch": c["epoch"]}
    await _set(fenced=True, role="standby", leader=str(body.get("by", ""))[:64], epoch=int(body["epoch"]))
    for s in await db.sessions.find({"state": "running"}, {"_id": 0, "id": 1}).to_list(100):
        await db.sessions.update_one({"id": s["id"]}, {"$set": {"armed": False}})
    await db.cluster_log.insert_one({"id": new_id(), "production_id": None, "at": now(), "event": "fenced", "epoch": int(body["epoch"])})
    return {"fenced": True, "epoch": int(body["epoch"])}


# ---------- replication (committed snapshots + checksum) ----------
@peer.get("/snapshots")
async def peer_snapshots(x_ssm_cluster: str = Header("")):
    c = await cluster()
    _check_secret(x_ssm_cluster, c)
    out = []
    for p in await db.productions.find({}, {"_id": 0, "id": 1}).to_list(1000):
        snap = await HOOKS["snapshot"](p["id"])
        raw = json.dumps(snap, sort_keys=True, default=str).encode()
        out.append({"production_id": p["id"], "sha256": hashlib.sha256(raw).hexdigest(), "data": base64.b64encode(raw).decode(), "epoch": c["epoch"]})
    return out


@router.post("/cluster/sync")
async def sync_from_primary():
    _owner()
    c = await cluster()
    if c["role"] != "standby" or not c["peer_url"]:
        fail("ERR_0x1060", "only a standby with a primary address can sync")
    t0 = time.monotonic()
    try:
        items = await _peer("GET", "/snapshots", c)
    except (httpx.HTTPError, ValueError) as e:
        await _set(last_sync_ok=False, last_sync=now())
        fail("ERR_0x1062", type(e).__name__)
    ok, bad = 0, 0
    for it in items:
        raw = base64.b64decode(it["data"])
        if hashlib.sha256(raw).hexdigest() != it["sha256"]:
            bad += 1
            continue
        rid = f"replica:{it['production_id']}"
        await db.replicas.delete_many({"id": rid})
        await db.replicas.insert_one({"id": rid, "production_id": it["production_id"], "sha256": it["sha256"], "data": raw.decode(), "epoch": it["epoch"], "at": now()})
        ok += 1
    await _set(last_sync=now(), last_sync_ok=bad == 0)
    return {"ok": bad == 0, "replicated": ok, "rejected_checksum": bad, "ms": int((time.monotonic() - t0) * 1000)}


async def _restore_replicas():
    n = 0
    for r in await db.replicas.find({}, {"_id": 0}).to_list(1000):
        if await db.productions.find_one({"id": r["production_id"]}, {"_id": 0, "id": 1}):
            continue
        if hashlib.sha256(r["data"].encode()).hexdigest() != r["sha256"]:
            continue
        snap = json.loads(r["data"])
        await HOOKS["clone_production"](snap, snap["production"]["name"], "full")
        n += 1
    return n


# ---------- pre-show diagnostics ----------
@router.get("/productions/{pid}/diagnostics")
async def diagnostics(pid: str):
    await guard_member(pid)
    checks = []

    def add(key, status, detail):
        checks.append({"key": key, "status": status, "detail": detail})
    t0 = time.monotonic()
    await db.cluster.find_one({"id": "cluster"}, {"_id": 0, "id": 1})
    ms = (time.monotonic() - t0) * 1000
    add("storage", "ok" if ms < 50 else "warn", f"read {ms:.1f} ms")
    free = shutil.disk_usage(DATA_DIR).free / 2**30
    add("disk", "ok" if free > 2 else "warn" if free > 0.5 else "fail", f"{free:.1f} GB free")
    bk = await db.backup_records.find({"production_id": pid}, {"_id": 0}).sort("at", -1).to_list(1)
    if not bk:
        add("backup", "warn", "no backup yet")
    else:
        f = DATA_DIR / "backups" / pid / bk[0]["file"]
        okb = f.exists() and hashlib.sha256(f.read_bytes()).hexdigest() == bk[0].get("sha256")
        add("backup", "ok" if okb else "fail", f"{bk[0]['at'][:16]} {'verified' if okb else 'CORRUPT or missing'}")
    c = await cluster()
    blk = await may_output()
    add("authority", "ok" if not blk else "warn", blk or f"primary, epoch {c['epoch']}")
    if c["role"] == "standby":
        add("replication", "ok" if c["last_sync_ok"] else "warn", f"last sync {c['last_sync'] or 'never'}")
    unknown = await db.dispatches.count_documents({"production_id": pid, "status": "unknown"})
    add("outputs", "ok" if not unknown else "warn", f"{unknown} unknown deliveries to verify")
    devs = await db.output_devices.find({"production_id": pid}, {"_id": 0}).to_list(100)
    add("devices", "ok", f"{sum(1 for d in devs if d.get('enabled'))}/{len(devs)} enabled")
    prod = await db.productions.find_one({"id": pid}, {"_id": 0}) or {}
    add("show_lock", "ok", "show running" if prod.get("live_lock") else "no show running")
    add("outputs_block", "warn" if prod.get("outputs_blocked") else "ok", "global output block ON" if prod.get("outputs_blocked") else "not blocked")
    upd = await db.update_state.find_one({"id": "update"}, {"_id": 0})
    add("update", "warn" if upd and upd.get("staged") else "ok", f"staged {upd['staged']['version']} (applies on next restart)" if upd and upd.get("staged") else f"version {APP_VERSION}")
    add("clock", "ok", now())
    fails = [x for x in checks if x["status"] == "fail"]
    return {"ready": not fails, "checks": checks, "at": now(), "node_id": node_id()}


# ---------- signed updates (never during a show, backup first, rollback) ----------
def verify(manifest_bytes: bytes, sig_b64: str) -> bool:
    for k in KEYS:
        try:
            Ed25519PublicKey.from_public_bytes(bytes.fromhex(k)).verify(base64.b64decode(sig_b64), manifest_bytes)
            return True
        except Exception:  # noqa: BLE001 — try the next trusted key
            continue
    return False


class UpdateIn(BaseModel):
    manifest: str = Field(max_length=200000)
    signature: str = Field(max_length=200)


@router.get("/updates")
async def update_status():
    return {"version": APP_VERSION, **(await db.update_state.find_one({"id": "update"}, {"_id": 0}) or {})}


@router.post("/updates/stage")
async def stage_update(body: UpdateIn, confirm: bool = False):
    _owner()
    if not verify(body.manifest.encode(), body.signature):
        fail("ERR_0x1063")
    m = json.loads(body.manifest)
    from store_sqlite import SCHEMA_VERSION
    if int(m.get("min_schema", 0)) > SCHEMA_VERSION + 1 or int(m.get("max_from_schema", SCHEMA_VERSION)) < SCHEMA_VERSION:
        fail("ERR_0x1064", f"schema {SCHEMA_VERSION}")
    if await db.productions.find_one({"live_lock": {"$nin": [None, ""]}}, {"_id": 0, "id": 1}):
        fail("ERR_0x1065")
    if not confirm:
        fail("ERR_0x1042", "update")
    snaps = []
    for p in await db.productions.find({}, {"_id": 0, "id": 1}).to_list(1000):  # pre-update backup of every production
        snaps.append((await HOOKS["create_backup"](p["id"]))["id"])
    st = await db.update_state.find_one({"id": "update"}, {"_id": 0})
    doc = {"id": "update", "production_id": None, "staged": {k: m.get(k) for k in ("version", "channel", "files", "min_schema")}, "previous": APP_VERSION,
           "backups": snaps, "staged_at": now()}
    if st:
        await db.update_state.update_one({"id": "update"}, {"$set": doc})
    else:
        await db.update_state.insert_one(doc)
    return {"ok": True, "staged": doc["staged"], "backups": len(snaps), "restart": "on next manual restart (never forced)"}


@router.post("/updates/rollback")
async def rollback_update():
    _owner()
    if await db.productions.find_one({"live_lock": {"$nin": [None, ""]}}, {"_id": 0, "id": 1}):
        fail("ERR_0x1065")
    await db.update_state.update_one({"id": "update"}, {"$set": {"staged": None, "rolled_back_at": now()}})
    return {"ok": True, "version": APP_VERSION}


# ---------- plugins: signed, subprocess-isolated, data in / data out only ----------
PLUGIN_DIR = DATA_DIR / "plugins"
RUNNER = Path(__file__).with_name("plugin_runner.py")


def _plugins():
    out = []
    for d in sorted(PLUGIN_DIR.glob("*/manifest.json")) if PLUGIN_DIR.exists() else []:
        m = json.loads(d.read_text(encoding="utf-8"))
        code = (d.parent / m.get("entry", "plugin.py")).read_bytes()
        sig_ok = verify(json.dumps({"name": m["name"], "version": m["version"], "sha256": hashlib.sha256(code).hexdigest()}, sort_keys=True).encode(), m.get("signature", ""))
        out.append({**{k: m.get(k) for k in ("name", "version", "description", "permissions")}, "signed": sig_ok, "path": str(d.parent)})
    return out


@router.get("/plugins")
async def list_plugins():
    return [{k: v for k, v in p.items() if k != "path"} for p in _plugins()]


class PluginRunIn(BaseModel):
    input: dict = {}


@router.post("/productions/{pid}/plugins/{name}/run")
async def run_plugin(pid: str, name: str, body: PluginRunIn):
    await guard(pid, "admin")
    p = next((x for x in _plugins() if x["name"] == name), None)
    if not p:
        fail("ERR_0x1001", name)
    if not p["signed"]:
        fail("ERR_0x1063", "plugin signature")
    cmd = [sys.executable, str(RUNNER)] if not getattr(sys, "frozen", False) else [sys.executable, "--plugin-runner"]
    env = {"PATH": "/usr/bin:/bin", "SSM_PLUGIN": str(Path(p["path"]) / "plugin.py"),
           **{k: os.environ[k] for k in ("SYSTEMROOT", "TEMP") if k in os.environ}}  # Windows needs SYSTEMROOT to start Python
    t0 = time.monotonic()

    def run():
        return subprocess.run(cmd, input=json.dumps(body.input).encode()[:1_000_000], capture_output=True, timeout=5, env=env, cwd=p["path"])
    try:
        r = await asyncio.to_thread(run)
    except subprocess.TimeoutExpired:
        fail("ERR_0x1066", "timeout (5 s)")
    if r.returncode != 0:
        fail("ERR_0x1066", r.stderr.decode(errors="replace")[-300:])
    try:
        out = json.loads(r.stdout[:1_000_000])
    except ValueError:
        fail("ERR_0x1066", "plugin output is not JSON")
    return {"ok": True, "output": out, "ms": int((time.monotonic() - t0) * 1000)}
