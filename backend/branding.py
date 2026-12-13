"""Gate 5 language & branding (F23, ADR-0016): per-production terminology per language, logo + house-style preset, per-user language,
multilingual Mark titles and exports. Internal states and ERR codes stay English/stable in every language.
"""
from typing import Optional

from fastapi import APIRouter, Depends, File, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from authz import current, guard, guard_member, is_owner, resolve_principal
from core import FILES_DIR, audit, db, fail, get_or_404, now

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])
LANGS = ["nl", "en", "fr", "de"]
PRESETS = ["pwl", "contrast", "stage", "paper"]
LOGO_MAX = 2 * 1024 * 1024
MAGIC = {b"\x89PNG\r\n\x1a\n": "image/png", b"\xff\xd8\xff": "image/jpeg", b"RIFF": "image/webp"}


class BrandingIn(BaseModel):
    preset: str = "pwl"
    accent: str = Field("", pattern=r"^(#[0-9a-fA-F]{6})?$")
    export_header: str = Field("", max_length=120)
    terminology: dict = {}  # {lang: {source key: custom label}}
    default_lang: str = "nl"


class PrefsIn(BaseModel):
    lang: str


@router.get("/productions/{pid}/branding")
async def get_branding(pid: str):
    await guard_member(pid)
    p = await get_or_404("productions", pid)
    b = p.get("branding") or {}
    return {"preset": b.get("preset", "pwl"), "accent": b.get("accent", ""), "export_header": b.get("export_header", ""),
            "terminology": b.get("terminology", {}), "default_lang": b.get("default_lang", "nl"), "logo": bool(b.get("logo_sha")), "logo_type": b.get("logo_type")}


@router.put("/productions/{pid}/branding")
async def put_branding(pid: str, body: BrandingIn):
    await guard(pid, "admin")
    if body.preset not in PRESETS or body.default_lang not in LANGS:
        fail("ERR_0x1005", "preset/lang")
    terms = {}
    for lang, m in body.terminology.items():
        if lang not in LANGS or not isinstance(m, dict):
            fail("ERR_0x1005", "terminology")
        terms[lang] = {str(k)[:120]: str(v)[:60] for k, v in m.items() if str(v).strip()}
    p = await get_or_404("productions", pid)
    b = {**(p.get("branding") or {}), **body.model_dump(), "terminology": terms}
    await db.productions.update_one({"id": pid}, {"$set": {"branding": b, "updated_at": now()}})
    await audit(pid, "update", "branding", pid, body.preset)
    return await get_branding(pid)


@router.post("/productions/{pid}/branding/logo")
async def upload_logo(pid: str, file: UploadFile = File(...)):
    """PNG, JPEG or WebP only (no SVG: no active content), max 2 MB, checked by magic bytes."""
    await guard(pid, "admin")
    data = await file.read(LOGO_MAX + 1)
    if len(data) > LOGO_MAX:
        fail("ERR_0x1003", "logo > 2 MB")
    kind = next((t for m, t in MAGIC.items() if data.startswith(m) and (t != "image/webp" or data[8:12] == b"WEBP")), None)
    if not kind:
        fail("ERR_0x1002", "logo must be PNG, JPEG or WebP")
    import hashlib
    sha = hashlib.sha256(data).hexdigest()
    (FILES_DIR / sha).write_bytes(data)
    p = await get_or_404("productions", pid)
    await db.productions.update_one({"id": pid}, {"$set": {"branding": {**(p.get("branding") or {}), "logo_sha": sha, "logo_type": kind}}})
    await audit(pid, "update", "logo", pid, kind)
    return await get_branding(pid)


@router.delete("/productions/{pid}/branding/logo")
async def delete_logo(pid: str):
    await guard(pid, "admin")
    p = await get_or_404("productions", pid)
    b = {k: v for k, v in (p.get("branding") or {}).items() if k not in ("logo_sha", "logo_type")}
    await db.productions.update_one({"id": pid}, {"$set": {"branding": b}})
    return await get_branding(pid)


@router.get("/productions/{pid}/branding/logo")
async def get_logo(pid: str):
    await guard_member(pid)
    b = (await get_or_404("productions", pid)).get("branding") or {}
    f = FILES_DIR / b.get("logo_sha", "-")
    if not b.get("logo_sha") or not f.exists():
        fail("ERR_0x1001", "logo")
    return Response(f.read_bytes(), media_type=b["logo_type"], headers={"Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"})


@router.get("/me/prefs")
async def my_prefs():
    p = current() or {}
    u = await db.users.find_one({"id": p.get("user_id")}, {"_id": 0}) if p.get("user_id") else None
    return {"lang": (u or {}).get("lang"), "owner": is_owner()}


@router.put("/me/prefs")
async def put_my_prefs(body: PrefsIn):
    """Language per user (devices/tablets); the local owner keeps it in the desktop settings."""
    if body.lang not in LANGS:
        fail("ERR_0x1005", "lang")
    p = current() or {}
    if p.get("user_id") and await db.users.find_one({"id": p["user_id"]}, {"_id": 0, "id": 1}):
        await db.users.update_one({"id": p["user_id"]}, {"$set": {"lang": body.lang}})
    return {"lang": body.lang}


def localized_title(m: dict, lang: Optional[str]) -> str:
    return ((m.get("translations") or {}).get(lang) or {}).get("title") or m.get("title", "") if lang else m.get("title", "")
