"""Dev-time tool (gate 5): builds FR/DE UI dictionaries with ChatGPT from the EN source strings.
Run: cd frontend && node scripts/dump-i18n.mjs > /tmp/i18n_src.json && OPENAI_API_KEY=... python scripts/translate_ui.py
Uses the public OpenAI Chat Completions API (any OpenAI-compatible endpoint via OPENAI_BASE_URL). Dev-time only, never part of the app.
Output: frontend/src/lib/i18n_fr.json, i18n_de.json (machine translation, marked as draft for native review)."""
import asyncio
import json
import os
import re
import httpx

SRC = json.load(open("/tmp/i18n_src.json"))
OUT = os.path.join(os.path.dirname(__file__), "..", "frontend", "src", "lib")
BASE = os.environ.get("OPENAI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
MODEL = os.environ.get("OPENAI_MODEL", "gpt-5.2")
BATCH = 120
SYS = ("You translate the user interface of a professional theatre show-script application (lighting, sound, video, stage management cues "
       "called 'Marks'; GO/STANDBY are calls). Return ONLY a JSON object mapping each given key to its translation. Keep placeholders like "
       "{n} or {name}, codes like ERR_0x1001, abbreviations (LX, SND, MOT, SFX, OSC, UDP, TCP, HTTP, GO, STANDBY, PDF, CSV), product names and "
       "symbols unchanged. Keep translations about as short as the English; UI labels, not sentences, when the English is a label.")


async def run(lang, name):
    path = f"{OUT}/i18n_{lang}.json"
    done = json.load(open(path)) if os.path.exists(path) else {}
    todo = {k: v for k, v in SRC.items() if k not in done}
    items = list(todo.items())
    for i in range(0, len(items), BATCH):
        part = dict(items[i:i + BATCH])
        async with httpx.AsyncClient(timeout=180) as c:
            r = await c.post(f"{BASE}/chat/completions", headers={"Authorization": f"Bearer {os.environ['OPENAI_API_KEY']}"},
                             json={"model": MODEL, "response_format": {"type": "json_object"}, "messages": [
                                 {"role": "system", "content": SYS}, {"role": "user", "content": f"Target language: {name}.\n" + json.dumps(part, ensure_ascii=False)}]})
        r.raise_for_status()
        txt = r.json()["choices"][0]["message"]["content"]
        m = re.search(r"\{.*\}", txt, re.S)
        got = json.loads(m.group(0)) if m else {}
        done.update({k: v for k, v in got.items() if k in part and isinstance(v, str)})
        json.dump(dict(sorted(done.items())), open(path, "w"), ensure_ascii=False, indent=0)
        print(lang, len(done), "/", len(SRC), flush=True)


async def main():
    await run("fr", "French (France)")
    await run("de", "German (Germany)")

asyncio.run(main())
