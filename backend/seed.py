import hashlib
from core import db, FILES_DIR, new_id, now, fmt_number, sort_key, DEFAULT_MODULES
from templates import STARTER_CATEGORIES, FIELD_TEMPLATES
from extract import extract

SAMPLE_SCRIPT = """DE LICHTJESPARADE — Fictief voorbeeldscript (PWL sample production)
AKTE 1
SCÈNE 1 — Het plein bij nacht
(Het plein is donker. Enkel een lantaarnpaal brandt zacht.)
VERTELLER: Elke winter, als de dagen het kortst zijn, wacht de stad op het eerste lichtje.
LOTTE: Opa, waarom is het hier altijd zo donker?
OPA STAF: Omdat de lichtjes nog slapen, Lotte. Ze wachten op een wens.
(Een zacht belletje klinkt. Uit de coulissen drijft een eerste lampion op.)
LOTTE: Kijk! Daar! Er beweegt iets in de lucht!
VERTELLER: En zo begon de grootste parade die de stad ooit had gezien.
SCÈNE 2 — De werkplaats van Meester Vonk
(Het doek gaat open. Een rommelige werkplaats vol draden, spiegels en kleurfilters.)
MEESTER VONK: Wie stoort mij midden in mijn uitvinding?
LOTTE: Ik! Ik wil dat de lichtjes wakker worden.
MEESTER VONK: Dan hebben we een ster nodig. Een echte. Van de hoogste toren.
(Donderslag. De werkplaats trilt. Een spot zoekt de toren in de verte.)
OPA STAF: Dat is gevaarlijk, Vonk. Niemand is ooit zo hoog geklommen.
MEESTER VONK: Niemand had ooit zo'n goede reden.
AKTE 2
SCÈNE 3 — De toren
(Wind. Sneeuw dwarrelt omlaag. De toren rijst langzaam op uit de vloer.)
LOTTE: Ik zie haar! De ster! Ze is helemaal blauw!
VERTELLER: En toen Lotte haar hand uitstak, gebeurde er iets wonderlijks.
(Black-out. Stilte. Dan één heldere flits.)
SCÈNE 4 — Finale: De parade
(Alle lichtjes gaan tegelijk aan. Muziek zwelt aan. Confetti.)
ALLEN: Licht voor iedereen, van straat tot straat!
VERTELLER: En sindsdien schijnt de stad, elke winter weer.
(Slotbeeld. Doek.)
"""

SAMPLE_MARKS = [
    ("LX", 4, "Lantaarnpaal preset", "lantaarnpaal brandt zacht", {"fade": "0", "trigger": "Visueel"}),
    ("SND", 8, "Belletje", "Een zacht belletje klinkt", {"level": "-12", "file": "bell_01.wav"}),
    ("MOT", 8, "Lampion vliegt op", "eerste lampion op", {"axis": "Trek 7", "speed": "150"}),
    ("LX", 12, "Doek open – werkplaats warm", "Het doek gaat open", {"fade": "5", "trigger": "GO op woord"}),
    ("CUR", 12, "Hoofddoek uit", "Het doek gaat open", {"action": "Uit", "speed": "Normaal"}),
    ("SFX", 16, "Donderslag strobe", "Donderslag", {"effect": "Strobe + rumble", "duration": "2", "safety": False}),
    ("FS", 16, "Spot zoekt toren", "Een spot zoekt de toren", {"spot": "FS1", "size": "Full"}),
    ("VID", 20, "Sneeuw projectie", "Sneeuw dwarrelt omlaag", {"clip": "snow_loop.mov", "output": "Gaas"}),
    ("LX", 23, "Black-out", "Black-out", {"fade": "0"}),
    ("SM", 23, "Standby flits", "één heldere flits", {"call": "Standby LX 6, SFX 2"}),
    ("LX", 25, "Finale full stage", "Alle lichtjes gaan tegelijk aan", {"fade": "2", "trigger": "GO op woord"}),
]


async def make_categories(pid):
    cats = []
    for i, (name, prefix, color, icon, tpl) in enumerate(STARTER_CATEGORIES):
        cats.append({"id": new_id(), "production_id": pid, "name": name, "prefix": prefix, "color": color, "icon": icon,
                     "display": "inline", "visible": True, "order": i, "numbering": "auto", "start": 1, "step": 1, "padding": 3,
                     "fields": [dict(f) for f in FIELD_TEMPLATES[tpl]], "template": tpl, "created_at": now()})
    await db.categories.insert_many([dict(c) for c in cats])
    return cats


async def seed_sample():
    if await db.productions.find_one({"sample": True}, {"_id": 1}):
        return
    pid = new_id()
    await db.productions.insert_one({"id": pid, "name": "De Lichtjesparade", "description": "Fictieve voorbeeldproductie — sample data, vrij te bewerken.",
                                     "venues": ["Stadsschouwburg (fictief)"], "run_periods": ["2026-12-12 → 2026-12-30"],
                                     "variants": ["Theaterversie", "Openlucht-tour"], "archived": False, "sample": True,
                                     "modules": dict(DEFAULT_MODULES), "created_at": now(), "updated_at": now()})
    cats = {c["prefix"]: c for c in await make_categories(pid)}
    data = SAMPLE_SCRIPT.encode("utf-8")
    sha = hashlib.sha256(data).hexdigest()
    (FILES_DIR / sha).write_bytes(data)
    blocks, pages, note = extract("txt", data)
    sid = new_id()
    await db.scripts.insert_one({"id": sid, "production_id": pid, "name": "De Lichtjesparade — script v1.txt", "format": "txt",
                                 "sha256": sha, "size": len(data), "page_count": pages, "blocks": blocks, "note": note,
                                 "created_at": now()})
    idx = {b["id"]: {"page": b["page"], "i": i} for i, b in enumerate(blocks)}
    counters = {}
    for prefix, bi, title, quote, fields in SAMPLE_MARKS:
        b = next(b for b in blocks if quote in b["text"])
        start = b["text"].find(quote)
        anchor = {"type": "text", "block_id": b["id"], "start": start, "end": start + len(quote), "quote": quote, "page": 1}
        cat = cats[prefix]
        counters[prefix] = counters.get(prefix, 0) + 1
        major = counters[prefix]
        await db.marks.insert_one({"id": new_id(), "production_id": pid, "script_id": sid, "category_id": cat["id"],
                                   "anchor": anchor, "sort_key": sort_key(anchor, idx), "major": major, "minor": None,
                                   "display": fmt_number(cat, major, None), "locked": False, "external_ref": "",
                                   "display_mode": "", "title": title, "description": "", "fields": fields,
                                   "created_at": now(), "updated_at": now()})
