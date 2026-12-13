"""Principals, tokens and deny-by-default ACL (F04/F21, ADR-0008)."""
import hashlib
import os
import secrets
from datetime import datetime, timezone
from fastapi import HTTPException
from starlette.requests import HTTPConnection
from core import db, now, new_id, PRINCIPAL

ACTIONS = ["read", "create", "update", "delete", "approve", "number", "manage_categories", "manage_scripts", "export", "admin", "call"]
CATEGORY_ACTIONS = ["read", "create", "update", "delete", "approve", "number"]
OWNER = {"kind": "owner", "user_id": "local-owner", "device_id": None, "name": "local"}
LOOPBACK = {"127.0.0.1", "::1", "localhost", "testclient"}
# Public: reachable without a principal. DEVICE_ROUTES: the only endpoints a paired device may call (deny by default).
PUBLIC_ROUTES = {"root", "pair_redeem", "login", "lan_ca", "lan_info"}
DEVICE_ROUTES = {
    "root", "field_templates", "list_productions", "get_production", "list_scripts", "get_script", "script_file", "verify_script",
    "upload_script", "delete_script", "get_attachment", "upload_attachment", "list_categories", "create_category", "patch_category",
    "delete_category", "renumber_preview", "renumber_apply", "list_marks", "create_mark", "restore_mark", "patch_mark", "copy_mark",
    "delete_mark", "list_annotations", "create_annotation", "restore_annotation", "patch_annotation", "delete_annotation",
    "import_parse", "import_preview", "import_commit", "export", "get_audit", "commands", "events", "events_ws", "me", "heartbeat",
    "list_roles", "create_role", "patch_role", "delete_role", "list_members", "put_member", "delete_member", "list_devices",
    "revoke_device", "create_pairing", "list_users", "create_user", "list_versions", "upload_version", "get_review", "decide_review",
    "version_diff", "activate_version", "show_lock", "review_queue",
    # gate 3
    "list_sections", "create_section", "patch_section", "delete_section", "list_timings", "put_timing", "measure_timing", "list_runs", "create_run",
    "running_order", "list_tasks", "create_task", "patch_task", "reply_task", "approve_task", "task_dashboard", "list_checklists", "create_checklist",
    "put_checklist", "list_checklist_runs", "start_checklist_run", "check_item", "list_groups", "create_group", "put_group", "duplicate_group",
    "delete_group", "confirm_group", "group_state", "list_dependencies", "create_dependency", "delete_dependency", "override_dependency",
    "list_variants", "create_variant", "put_variant", "graph", "plan_export", "list_plan_templates",
    # gate 4 (operators on tablets; device/mapping configuration stays on the desktop owner)
    "list_sessions", "get_session_view", "session_events", "session_action", "session_report", "list_protocols",
    # gate 5 (chat + push-to-talk + language; AI configuration and runs stay on the desktop)
    "list_channels", "create_channel", "list_messages", "post_message", "mark_read", "get_prefs", "put_prefs", "ptt_signal", "ptt_poll",
    "get_branding", "get_logo", "my_prefs", "put_my_prefs",
}


def token_hash(tok: str) -> str:
    return hashlib.sha256(tok.encode()).hexdigest()


def new_token() -> str:
    return secrets.token_urlsafe(32)


def deny(code="ERR_0x1022", msg="Permission denied", status=403):
    raise HTTPException(status_code=status, detail={"code": code, "message": msg})


def _bearer(conn: HTTPConnection):
    h = conn.headers.get("authorization", "")
    if h.lower().startswith("bearer "):
        return h[7:].strip()
    return conn.query_params.get("token")


async def principal_for_token(tok: str):
    d = await db.devices.find_one({"token_hash": token_hash(tok)}, {"_id": 0})
    if not d or d.get("revoked_at"):
        return None
    if d.get("expires_at") and d["expires_at"] < now():
        return None
    u = await db.users.find_one({"id": d["user_id"]}, {"_id": 0, "name": 1, "disabled": 1})
    if not u or u.get("disabled"):
        return None
    return {"kind": "device", "user_id": d["user_id"], "device_id": d["id"], "name": u["name"], "guest": d.get("guest", False)}


async def resolve_principal(conn: HTTPConnection):
    endpoint = getattr(conn.scope.get("endpoint"), "__name__", "")
    tok = _bearer(conn)
    if tok:
        p = await principal_for_token(tok)
        if not p:
            deny("ERR_0x1020", "Token revoked, expired or invalid", 401)
        if endpoint not in DEVICE_ROUTES and endpoint not in PUBLIC_ROUTES:
            deny()
    elif os.environ["OWNER_ACCESS"] == "open" or (conn.client and conn.client.host in LOOPBACK):
        p = OWNER
    elif endpoint in PUBLIC_ROUTES:
        p = None
    else:
        deny("ERR_0x1021", "Pairing or sign-in required", 401)
    PRINCIPAL.set(p)
    return p


def current():
    return PRINCIPAL.get()


def is_owner(p=None):
    p = p or current()
    return bool(p) and p["kind"] == "owner"


async def membership(pid, p=None):
    p = p or current()
    if not p or is_owner(p):
        return None
    return await db.memberships.find_one({"production_id": pid, "user_id": p["user_id"]}, {"_id": 0})


async def permissions(pid, p=None) -> dict:
    """Effective {category_id|'*': set(actions)} for a principal. Owner → None (= everything)."""
    p = p or current()
    if is_owner(p):
        return None
    m = await membership(pid, p)
    if not m:
        return {}
    role = await db.roles.find_one({"id": m["role_id"]}, {"_id": 0}) or {}
    cats = [c["id"] for c in await db.categories.find({"production_id": pid}, {"_id": 0, "id": 1}).to_list(1000)]
    grants, ovs = role.get("grants", {}), m.get("overrides", [])
    out = {}
    for key in ["*"] + cats:
        acts = set(grants.get("*", []))
        if key != "*":
            acts = (acts & set(CATEGORY_ACTIONS)) | set(grants.get(key, []))
        scopes = {"*"} if key == "*" else {"*", key}
        acts |= {o["action"] for o in ovs if o["effect"] == "allow" and o["category_id"] in scopes}
        acts -= {o["action"] for o in ovs if o["effect"] == "deny" and o["category_id"] in scopes}
        out[key] = acts
    return out


async def can(pid, action, category_id=None, perms=None) -> bool:
    if is_owner():
        return True
    perms = perms if perms is not None else await permissions(pid)
    return action in perms.get(category_id or "*", set())


async def guard(pid, action, category_id=None):
    if not await can(pid, action, category_id):
        p = current() or {}
        await db.audit.insert_one({"id": new_id(), "production_id": pid, "action": "denied", "entity": action, "entity_id": category_id or "*",
                                   "detail": f"device {p.get('device_id')}", "user": p.get("name", "?"), "at": now()})
        deny(msg=f"Permission denied: {action}")


async def guard_member(pid):
    """Any readable access to the production (script text, metadata)."""
    if is_owner():
        return
    perms = await permissions(pid)
    if not any("read" in a for a in perms.values()):
        await guard(pid, "read")


async def readable_categories(pid):
    if is_owner():
        return None
    perms = await permissions(pid)
    return {k for k, a in perms.items() if k != "*" and "read" in a}


def hash_password(pw: str) -> str:
    from argon2 import PasswordHasher
    return PasswordHasher().hash(pw)


def verify_password(h: str, pw: str) -> bool:
    from argon2 import PasswordHasher
    from argon2.exceptions import VerificationError, InvalidHashError
    try:
        return PasswordHasher().verify(h, pw)
    except (VerificationError, InvalidHashError):
        return False


def iso_in(minutes: int) -> str:
    return datetime.fromtimestamp(datetime.now(timezone.utc).timestamp() + minutes * 60, timezone.utc).isoformat()


def default_roles(pid, cats):
    by = {c["prefix"]: c["id"] for c in cats}
    full = CATEGORY_ACTIONS
    return [
        {"name": "Beheerder", "key": "admin", "grants": {"*": ACTIONS}},
        {"name": "Editor licht", "key": "editor_lx", "grants": {"*": ["read"], **({by["LX"]: full} if "LX" in by else {})}},
        {"name": "Editor video", "key": "editor_vid", "grants": {"*": ["read"], **({by["VID"]: full} if "VID" in by else {})}},
        {"name": "Lezer", "key": "viewer", "grants": {"*": ["read"]}},
    ]
