"""Gate 5 AI (F14, ADR-0014): opt-in per production, own keys or local Ollama, minimal data, cached per script version, usage/cost ledger,
human review. Suggestions change nothing until accepted, and there is no route from AI to live actions (GO, outputs, sessions).
"""
import asyncio
import hashlib
import ipaddress
import json
import re
from typing import Optional

import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from authz import current, guard, guard_member, readable_categories, resolve_principal
from core import audit, db, fail, get_or_404, new_id, now

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])
PROVIDERS = {
    "openai": {"label": "OpenAI", "model": "gpt-5.2", "price": [1.25, 10.0], "cloud": True},
    "anthropic": {"label": "Anthropic Claude", "model": "claude-sonnet-4-5", "price": [3.0, 15.0], "cloud": True},
    "gemini": {"label": "Google Gemini", "model": "gemini-2.5-flash", "price": [0.3, 2.5], "cloud": True},
    "ollama": {"label": "Ollama (local model)", "model": "llama3.1", "price": [0.0, 0.0], "cloud": False},
}
KINDS = ["detect_marks", "categorize", "summarize", "suggest_tasks", "conflicts", "translate"]
PROMPT_VERSION = 1
MAX_CHARS = 30000
STATS = {"provider_calls": 0}  # process-wide egress counter (tests assert that AI off means zero)
_sem = asyncio.Semaphore(1)  # one AI call at a time: AI can never starve the show runtime of connections or CPU
APPLY: dict = {}  # filled by server.py: create_mark, patch_mark, create_task (all keep their own guards and show lock)
DEFAULTS = {"enabled": False, "consent": False, "provider": "ollama", "model": "", "base_url": "http://127.0.0.1:11434", "instructions": "",
            "category_instructions": {}, "prices": {}, "budget_usd": 0.0, "pause_during_show": True}


class SettingsIn(BaseModel):
    enabled: bool = False
    consent: bool = False
    provider: str = "ollama"
    model: str = Field("", max_length=80)
    base_url: str = Field("http://127.0.0.1:11434", max_length=200)
    instructions: str = Field("", max_length=4000)
    category_instructions: dict = {}
    prices: dict = {}
    budget_usd: float = Field(0.0, ge=0)
    pause_during_show: bool = True


class KeyIn(BaseModel):
    provider: str
    key: str = Field("", max_length=400)


class RunIn(BaseModel):
    kind: str
    script_id: Optional[str] = None
    block_ids: list[str] = []
    mark_ids: list[str] = []
    lang: str = ""
    question: str = Field("", max_length=2000)


class AcceptIn(BaseModel):
    edits: dict = {}


async def settings_of(pid):
    s = await db.ai_settings.find_one({"id": pid}, {"_id": 0}) or {}
    return {**DEFAULTS, **{k: v for k, v in s.items() if k in DEFAULTS}}


@router.get("/ai/providers")
async def ai_providers():
    return [{"key": k, **v} for k, v in PROVIDERS.items()] + [{"key": k, "label": k, "planned": True} for k in ("semantic_search", "ocr")]


@router.get("/productions/{pid}/ai/settings")
async def get_ai_settings(pid: str):
    await guard_member(pid)
    keys = await db.ai_keys.find({"production_id": pid}, {"_id": 0, "key": 0}).to_list(10)
    return {**await settings_of(pid), "keys": {k["provider"]: k["last4"] for k in keys}}


@router.put("/productions/{pid}/ai/settings")
async def put_ai_settings(pid: str, body: SettingsIn):
    await guard(pid, "admin")
    if body.provider not in PROVIDERS:
        fail("ERR_0x1055", body.provider)
    if body.provider == "ollama":
        u = re.fullmatch(r"http://([0-9.:\[\]a-fA-F]+?):(\d{2,5})/?", body.base_url)
        try:
            ip = ipaddress.ip_address((u.group(1) if u else "").strip("[]"))
        except ValueError:
            ip = None
        if not ip or not (ip.is_loopback or ip.is_private):
            fail("ERR_0x1055", "Ollama address must be http://<loopback or LAN IP>:<port>")
    doc = {"id": pid, "production_id": pid, **body.model_dump(), "updated_at": now()}
    if await db.ai_settings.find_one({"id": pid}, {"_id": 0, "id": 1}):
        await db.ai_settings.update_one({"id": pid}, {"$set": doc})
    else:
        await db.ai_settings.insert_one(doc)
    await audit(pid, "update", "ai_settings", pid, f"enabled={body.enabled} provider={body.provider} consent={body.consent}")
    return await get_ai_settings(pid)


@router.put("/productions/{pid}/ai/keys")
async def put_ai_key(pid: str, body: KeyIn):
    """Write-only: a key is never returned, exported, packaged or put in a restore point; only the last 4 characters are shown."""
    await guard(pid, "admin")
    if body.provider not in PROVIDERS or body.provider == "ollama":
        fail("ERR_0x1055", body.provider)
    kid = f"{pid}:{body.provider}"
    await db.ai_keys.delete_many({"id": kid})
    if body.key.strip():
        await db.ai_keys.insert_one({"id": kid, "production_id": pid, "provider": body.provider, "key": body.key.strip(), "last4": body.key.strip()[-4:], "at": now()})
    await audit(pid, "update" if body.key.strip() else "delete", "ai_key", kid, body.provider)
    return {"ok": True}


# ---------- provider calls (the only egress) ----------
async def _post(url, headers, body):
    try:
        async with httpx.AsyncClient(timeout=90, trust_env=False, follow_redirects=False) as c:
            r = await c.post(url, headers=headers, json=body)
    except httpx.HTTPError as e:
        fail("ERR_0x1055", f"provider not reachable: {type(e).__name__}")
    if r.status_code in (401, 403):
        fail("ERR_0x1053", str(r.status_code))
    if r.status_code == 429:
        fail("ERR_0x1054")
    if r.status_code >= 400:
        fail("ERR_0x1055", f"HTTP {r.status_code}")
    return r.json()


async def call_provider(pid, st, system, user):
    """Single egress point. Order matters: every refusal happens before any network client exists."""
    if not st["enabled"]:
        fail("ERR_0x1050")
    prov = PROVIDERS[st["provider"]]
    if prov["cloud"] and not st["consent"]:
        fail("ERR_0x1051")
    if st["pause_during_show"] and (await db.productions.find_one({"id": pid}, {"_id": 0, "live_lock": 1}) or {}).get("live_lock"):
        fail("ERR_0x1052")
    model = st["model"] or prov["model"]
    key = None
    if prov["cloud"]:
        k = await db.ai_keys.find_one({"id": f"{pid}:{st['provider']}"}, {"_id": 0})
        if not k:
            fail("ERR_0x1053", "no key")
        key = k["key"]
    async with _sem:
        STATS["provider_calls"] += 1
        p = st["provider"]
        if p == "openai":
            r = await _post("https://api.openai.com/v1/chat/completions", {"Authorization": f"Bearer {key}"},
                            {"model": model, "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}], "response_format": {"type": "json_object"}})
            u = r.get("usage", {})
            return r["choices"][0]["message"]["content"], model, u.get("prompt_tokens", 0), u.get("completion_tokens", 0)
        if p == "anthropic":
            r = await _post("https://api.anthropic.com/v1/messages", {"x-api-key": key, "anthropic-version": "2023-06-01"},
                            {"model": model, "max_tokens": 4096, "system": system, "messages": [{"role": "user", "content": user}]})
            u = r.get("usage", {})
            return "".join(b.get("text", "") for b in r.get("content", []) if b.get("type") == "text"), model, u.get("input_tokens", 0), u.get("output_tokens", 0)
        if p == "gemini":
            r = await _post(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent", {"x-goog-api-key": key},
                            {"systemInstruction": {"parts": [{"text": system}]}, "contents": [{"role": "user", "parts": [{"text": user}]}],
                             "generationConfig": {"responseMimeType": "application/json"}})
            u = r.get("usageMetadata", {})
            parts = (r.get("candidates") or [{}])[0].get("content", {}).get("parts", [{}])
            return "".join(x.get("text", "") for x in parts), model, u.get("promptTokenCount", 0), u.get("candidatesTokenCount", 0)
        r = await _post(st["base_url"].rstrip("/") + "/api/chat", {},
                        {"model": model, "stream": False, "format": "json", "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]})
        return r.get("message", {}).get("content", ""), model, r.get("prompt_eval_count", 0), r.get("eval_count", 0)


# ---------- prompts (minimal data: text, category prefixes, instructions; no people, no keys, no device config) ----------
SHAPES = {
    "detect_marks": '{"suggestions":[{"block_id":"…","quote":"exact words from that block","category":"PREFIX","title":"short cue title","reason":"why"}]}',
    "categorize": '{"suggestions":[{"mark_id":"…","category":"PREFIX","reason":"why"}]}',
    "summarize": '{"suggestions":[{"title":"short title","text":"summary"}]}',
    "suggest_tasks": '{"suggestions":[{"title":"task","text":"details","priority":"low|normal|high|urgent","mark_id":"optional"}]}',
    "conflicts": '{"suggestions":[{"mark_ids":["…"],"text":"what conflicts and why"}]}',
    "translate": '{"suggestions":[{"mark_id":"…","title":"translated title"}]}',
}
TASKS = {
    "detect_marks": "Find places in the script text where a technical cue (Mark) is needed. Quote the exact words where it belongs.",
    "categorize": "Suggest the best category for each Mark.",
    "summarize": "Summarise the selected script text for the production team.",
    "suggest_tasks": "Suggest preparation tasks for the production team based on the text and Marks.",
    "conflicts": "Signal Marks that conflict (same moment, contradicting instructions, missing dependency).",
    "translate": "Translate each Mark title into the target language. Keep cue numbers and abbreviations.",
}


async def build_input(pid, body: RunIn, st):
    cats = await db.categories.find({"production_id": pid}, {"_id": 0}).sort("order", 1).to_list(200)
    readable = await readable_categories(pid)
    cats = [c for c in cats if readable is None or c["id"] in readable]
    script = await db.scripts.find_one({"id": body.script_id, "production_id": pid}, {"_id": 0}) if body.script_id else \
        await db.scripts.find_one({"production_id": pid}, {"_id": 0})
    if body.script_id and not script:
        fail("ERR_0x1001", body.script_id)
    blocks = [b for b in (script or {}).get("blocks", []) if not body.block_ids or b["id"] in body.block_ids]
    text, truncated = [], False
    for b in blocks:
        if sum(len(x) for x in text) > MAX_CHARS:
            truncated = True
            break
        if b.get("text", "").strip():
            text.append(f"[{b['id']}] {b['text']}")
    q = {"production_id": pid, **({"id": {"$in": body.mark_ids}} if body.mark_ids else {}), **({"script_id": script["id"]} if script else {})}
    marks = [m for m in await db.marks.find(q, {"_id": 0}).sort("sort_key", 1).to_list(400) if readable is None or m["category_id"] in readable]
    prefix = {c["id"]: c["prefix"] for c in cats}
    instr = "\n".join(f"{c['prefix']}: {st['category_instructions'][c['id']]}" for c in cats if st["category_instructions"].get(c["id"]))
    parts = [f"Task: {TASKS[body.kind]}", "Categories: " + ", ".join(f"{c['prefix']} = {c['name']}" for c in cats)]
    if st["instructions"]:
        parts.append(f"Production instructions: {st['instructions']}")
    if instr:
        parts.append(f"Category instructions:\n{instr}")
    if body.kind == "translate":
        parts.append(f"Target language: {body.lang}")
    if body.question:
        parts.append(f"Focus: {body.question}")
    if body.kind in ("detect_marks", "summarize", "suggest_tasks", "conflicts"):
        parts.append("Script text (block id in brackets):\n" + "\n".join(text))
    if body.kind in ("categorize", "suggest_tasks", "conflicts", "translate"):
        parts.append("Marks:\n" + "\n".join(f"[{m['id']}] {m.get('display')} {prefix.get(m['category_id'], '?')} {m.get('title', '')}" for m in marks[:300]))
    parts.append(f"Answer with JSON only, exactly this shape: {SHAPES[body.kind]}")
    return "\n\n".join(parts), {"script": script, "blocks": {b["id"]: b for b in blocks}, "marks": {m["id"]: m for m in marks},
                                 "cats": {c["prefix"]: c for c in cats}, "truncated": truncated}


def parse_suggestions(txt):
    m = re.search(r"\{.*\}|\[.*\]", txt or "", re.S)
    try:
        data = json.loads(m.group(0)) if m else {}
    except ValueError:
        return []
    items = data.get("suggestions", []) if isinstance(data, dict) else data
    return [x for x in items if isinstance(x, dict)][:200]


def validate(kind, x, ctx, lang):
    """Keep only known fields for this kind; anything else (e.g. 'action': 'go') is dropped. Returns (payload, problem)."""
    cat = ctx["cats"].get(str(x.get("category", "")).upper())
    if kind == "detect_marks":
        b = ctx["blocks"].get(x.get("block_id"))
        quote = str(x.get("quote", ""))[:300]
        if not b or not quote or quote not in b.get("text", ""):
            return None, "quote not found in that block"
        if not cat:
            return None, "unknown category"
        start = b["text"].index(quote)
        return {"script_id": ctx["script"]["id"], "block_id": b["id"], "start": start, "end": start + len(quote), "quote": quote,
                "category_id": cat["id"], "category": cat["prefix"], "title": str(x.get("title", ""))[:120], "reason": str(x.get("reason", ""))[:400]}, None
    if kind == "categorize":
        mk = ctx["marks"].get(x.get("mark_id"))
        if not mk or not cat:
            return None, "unknown Mark or category"
        if cat["id"] == mk["category_id"]:
            return None, "already in that category"
        return {"mark_id": mk["id"], "display": mk.get("display"), "category_id": cat["id"], "category": cat["prefix"], "reason": str(x.get("reason", ""))[:400]}, None
    if kind == "translate":
        mk = ctx["marks"].get(x.get("mark_id"))
        if not mk or not str(x.get("title", "")).strip():
            return None, "unknown Mark"
        return {"mark_id": mk["id"], "display": mk.get("display"), "lang": lang, "original": mk.get("title", ""), "title": str(x["title"])[:200]}, None
    if kind == "conflicts":
        ids = [i for i in x.get("mark_ids", []) if i in ctx["marks"]] if isinstance(x.get("mark_ids"), list) else []
        if not ids or not x.get("text"):
            return None, "unknown Marks"
        return {"mark_ids": ids, "displays": [ctx["marks"][i].get("display") for i in ids], "text": str(x["text"])[:1000]}, None
    title = str(x.get("title", "")).strip()[:200]
    if not title:
        return None, "empty"
    pr = x.get("priority") if x.get("priority") in ("low", "normal", "high", "urgent") else "normal"
    mk = x.get("mark_id") if x.get("mark_id") in ctx["marks"] else None
    return {"title": title, "text": str(x.get("text", ""))[:4000], "priority": pr, "mark_id": mk}, None


def cost(st, provider, tin, tout):
    pin, pout = (st["prices"].get(provider) or PROVIDERS[provider]["price"])[:2]
    return round((tin * float(pin) + tout * float(pout)) / 1_000_000, 6)


@router.post("/productions/{pid}/ai/runs")
async def ai_run(pid: str, body: RunIn):
    await guard_member(pid)
    if body.kind not in KINDS:
        fail("ERR_0x1005", "kind")
    if body.kind == "translate" and body.lang not in ("nl", "en", "fr", "de"):
        fail("ERR_0x1005", "lang")
    st = await settings_of(pid)
    if not st["enabled"]:
        fail("ERR_0x1050")
    user, ctx = await build_input(pid, body, st)
    system = "You assist a theatre production team. You only suggest; humans decide. Never output commands, cues to execute or show actions."
    ver = (ctx["script"] or {}).get("active_version_id") or (ctx["script"] or {}).get("version")
    ckey = hashlib.sha256(json.dumps([PROMPT_VERSION, st["provider"], st["model"], body.kind, ver, user], sort_keys=True).encode()).hexdigest()
    hit = await db.ai_cache.find_one({"id": ckey}, {"_id": 0})
    if st["budget_usd"] and not hit:
        spent = sum(u.get("cost", 0) for u in await db.ai_usage.find({"production_id": pid}, {"_id": 0, "cost": 1}).to_list(100000))
        if spent >= st["budget_usd"]:
            fail("ERR_0x1054", "budget reached")
    if hit:
        txt, model, tin, tout = hit["text"], hit["model"], 0, 0
    else:
        txt, model, tin, tout = await call_provider(pid, st, system, user)
        await db.ai_cache.insert_one({"id": ckey, "production_id": pid, "text": txt, "model": model, "at": now()})
    uid = (current() or {}).get("user_id", "local-owner")
    rid = new_id()
    sugs = []
    done = {d.get("sig") for d in await db.ai_suggestions.find({"production_id": pid, "kind": body.kind, "status": "accepted"}, {"_id": 0, "sig": 1}).to_list(100000)}
    for x in parse_suggestions(txt):
        payload, problem = validate(body.kind, x, ctx, body.lang)
        sig = hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest() if payload else None
        dup = bool(sig) and sig in done  # a cached/repeated run never offers an already-accepted change again
        sugs.append({"id": new_id(), "production_id": pid, "run_id": rid, "kind": body.kind, "sig": sig,
                     "status": "invalid" if not payload else "duplicate" if dup else "pending", "payload": payload,
                     "problem": "already accepted earlier" if dup else problem, "raw": json.dumps(x, ensure_ascii=False)[:600], "at": now()})
    c = 0.0 if hit else cost(st, st["provider"], tin, tout)
    run = {"id": rid, "production_id": pid, "kind": body.kind, "provider": st["provider"], "model": model, "cached": bool(hit),
           "script_id": (ctx["script"] or {}).get("id"), "version": ver, "scope": "selection" if body.block_ids or body.mark_ids else "batch",
           "truncated": ctx["truncated"], "suggestions": len([s for s in sugs if s["status"] == "pending"]), "invalid": len([s for s in sugs if s["status"] == "invalid"]),
           "input_tokens": tin, "output_tokens": tout, "cost": c, "by": uid, "at": now()}
    await db.ai_runs.insert_one(dict(run))
    if sugs:
        await db.ai_suggestions.insert_many([dict(s) for s in sugs])
    await db.ai_usage.insert_one({"id": new_id(), "production_id": pid, "run_id": rid, "provider": st["provider"], "model": model, "kind": body.kind,
                                  "input_tokens": tin, "output_tokens": tout, "cost": c, "cached": bool(hit), "user_id": uid, "at": now()})
    await audit(pid, "ai_run", "ai_run", rid, f"{body.kind} via {st['provider']}{' (cache)' if hit else ''}")
    return {**run, "items": sugs}


@router.get("/productions/{pid}/ai/runs")
async def ai_runs(pid: str):
    await guard_member(pid)
    return await db.ai_runs.find({"production_id": pid}, {"_id": 0}).sort("at", -1).to_list(200)


@router.get("/ai/runs/{rid}")
async def ai_run_view(rid: str):
    r = await get_or_404("ai_runs", rid)
    await guard_member(r["production_id"])
    return {**r, "items": await db.ai_suggestions.find({"run_id": rid}, {"_id": 0}).sort("at", 1).to_list(1000)}


@router.get("/productions/{pid}/ai/usage")
async def ai_usage(pid: str):
    await guard_member(pid)
    rows = await db.ai_usage.find({"production_id": pid}, {"_id": 0}).sort("at", -1).to_list(100000)
    by = {}
    for u in rows:
        k = f"{u['at'][:7]}|{u['provider']}"
        a = by.setdefault(k, {"month": u["at"][:7], "provider": u["provider"], "runs": 0, "cached": 0, "input_tokens": 0, "output_tokens": 0, "cost": 0.0})
        a["runs"] += 1
        a["cached"] += 1 if u["cached"] else 0
        a["input_tokens"] += u["input_tokens"]
        a["output_tokens"] += u["output_tokens"]
        a["cost"] = round(a["cost"] + u["cost"], 6)
    st = await settings_of(pid)
    return {"total_cost": round(sum(u["cost"] for u in rows), 6), "budget_usd": st["budget_usd"], "by_month": sorted(by.values(), key=lambda a: a["month"], reverse=True), "recent": rows[:50]}


@router.post("/ai/suggestions/{sid}/accept")
async def ai_accept(sid: str, body: AcceptIn):
    s = await get_or_404("ai_suggestions", sid)
    pid = s["production_id"]
    await guard_member(pid)
    if s["status"] != "pending":
        fail("ERR_0x1056", s["status"])
    p = {**s["payload"], **{k: v for k, v in body.edits.items() if k in ("title", "category_id", "text", "priority")}}
    k = s["kind"]
    if k == "detect_marks":
        res = await APPLY["create_mark"](pid, p["script_id"], p["category_id"], {"type": "text", "block_id": p["block_id"], "start": p["start"], "end": p["end"]}, p["title"])
    elif k == "categorize":
        res = await APPLY["patch_mark"](p["mark_id"], {"category_id": p["category_id"]})
    elif k == "translate":
        m = await get_or_404("marks", p["mark_id"])
        res = await APPLY["patch_mark"](p["mark_id"], {"translations": {**(m.get("translations") or {}), p["lang"]: {"title": p["title"]}}})
    else:
        target = {"target_type": "mark", "target_id": p["mark_id"]} if p.get("mark_id") else {}
        if k == "conflicts":
            target = {"target_type": "mark", "target_id": p["mark_ids"][0]}
        res = await APPLY["create_task"](pid, {"kind": "note" if k in ("summarize", "conflicts") else "task", "title": p.get("title") or "AI: conflict",
                                               "body": p.get("text", ""), "priority": p.get("priority", "normal"), **target})
    await db.ai_suggestions.update_one({"id": sid}, {"$set": {"status": "accepted", "applied_id": res.get("id"), "decided_at": now(),
                                                                "decided_by": (current() or {}).get("user_id", "local-owner")}})
    await audit(pid, "ai_accept", "ai_suggestion", sid, k)
    return {"ok": True, "applied_id": res.get("id")}


@router.post("/ai/suggestions/{sid}/reject")
async def ai_reject(sid: str):
    s = await get_or_404("ai_suggestions", sid)
    await guard_member(s["production_id"])
    if s["status"] != "pending":
        fail("ERR_0x1056", s["status"])
    await db.ai_suggestions.update_one({"id": sid}, {"$set": {"status": "rejected", "decided_at": now()}})
    return {"ok": True}
