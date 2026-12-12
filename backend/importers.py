import csv
import io
import json
import xml.etree.ElementTree as ET
from openpyxl import load_workbook
from core import fail

TARGETS = ["number", "category", "title", "description", "external_ref", "page"]

SYNONYMS = {
    "number": ["number", "cue", "cue number", "nr", "nummer", "q", "no", "cue #", "id"],
    "category": ["category", "categorie", "dept", "department", "discipline", "type"],
    "title": ["title", "name", "naam", "titel", "label", "q name"],
    "description": ["description", "omschrijving", "notes", "note", "info", "beschrijving", "comment"],
    "external_ref": ["external", "external_ref", "ext", "console", "console cue", "ref"],
    "page": ["page", "pagina", "pg", "p"],
}

ADAPTERS = [
    {"id": "generic", "name": "Generic CSV / XLSX / JSON", "validated": True, "mapping": {}},
    {"id": "grandma", "name": "grandMA2 / grandMA3 cue list (XML/CSV)", "validated": False,
     "mapping": {"number": "No", "title": "Name", "external_ref": "No"}, "default_prefix": "LX"},
    {"id": "qlab", "name": "QLab cue list (TSV/CSV export)", "validated": False,
     "mapping": {"number": "Number", "title": "Q Name", "description": "Notes", "external_ref": "Number"}, "default_prefix": "SND"},
    {"id": "resolume", "name": "Resolume composition (XML)", "validated": False,
     "mapping": {"title": "name", "external_ref": "uniqueId"}, "default_prefix": "VID"},
]


def _xml_rows(data: bytes):
    root = ET.fromstring(data)
    groups = {}
    for el in root.iter():
        if el.attrib:
            groups.setdefault(el.tag, []).append(el)
    if not groups:
        return []
    tag = max(groups, key=lambda k: len(groups[k]))
    rows = []
    for el in groups[tag]:
        r = dict(el.attrib)
        for ch in el:
            if ch.text and ch.text.strip() and not list(ch):
                r.setdefault(ch.tag, ch.text.strip())
        rows.append(r)
    return rows


def parse(filename: str, data: bytes):
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else "txt"
    try:
        if ext == "xlsx":
            ws = load_workbook(io.BytesIO(data), read_only=True, data_only=True).active
            raw = [[("" if v is None else str(v)) for v in r] for r in ws.iter_rows(values_only=True)]
            raw = [r for r in raw if any(c.strip() for c in r)]
            hdr_i = next((i for i, r in enumerate(raw) if sum(1 for c in r if c.strip()) >= 2), 0)
            header = [h or f"col{i + 1}" for i, h in enumerate(raw[hdr_i])]
            rows = [dict(zip(header, r)) for r in raw[hdr_i + 1:]]
        elif ext == "json":
            obj = json.loads(data.decode("utf-8-sig"))
            if isinstance(obj, dict):
                obj = obj.get("marks") or obj.get("cues") or next((v for v in obj.values() if isinstance(v, list)), [])
            rows = [{k: ("" if v is None else (json.dumps(v) if isinstance(v, (dict, list)) else str(v))) for k, v in r.items()} for r in obj if isinstance(r, dict)]
        elif ext == "xml":
            rows = _xml_rows(data)
        else:
            text = data.decode("utf-8-sig", errors="replace")
            dialect = csv.Sniffer().sniff(text[:4000], delimiters=",;\t|") if text.strip() else csv.excel
            rows = list(csv.DictReader(io.StringIO(text), dialect=dialect))
    except Exception as e:
        fail("ERR_0x100C", str(e)[:120])
    cols = []
    for r in rows:
        for k in r:
            if k and k not in cols:
                cols.append(k)
    rows = [{c: (r.get(c) or "").strip() for c in cols} for r in rows][:5000]
    return {"columns": cols, "rows": rows, "suggested_mapping": suggest(cols), "format": ext}


def suggest(cols):
    m = {}
    for target, syns in SYNONYMS.items():
        for c in cols:
            if c.strip().lower() in syns and c not in m.values():
                m[target] = c
                break
    return m


def detect_category(value: str, cats: list, default_id):
    v = (value or "").strip().lower()
    if v:
        for c in cats:
            if v in (c["prefix"].lower(), c["name"].lower()):
                return c["id"]
        for c in cats:
            if v.startswith(c["prefix"].lower()) or c["name"].lower().startswith(v):
                return c["id"]
    return default_id
