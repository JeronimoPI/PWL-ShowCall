# Gate-1 acceptance tests T01 T02 T06 T10 T11 T17 T19 (+T21 package safety). Run against any host:
#   SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_acceptance.py   (desktop/SQLite host)
#   python -m pytest tests/test_acceptance.py                                       (preview/Mongo host)
from tests._paths import ROOT
import hashlib
import io
import json
import os
import zipfile
import pytest
import requests

BASE = (os.environ.get("SSM_API_BASE") or "").rstrip("/")
if not BASE:
    BASE = next(line.split("=", 1)[1].strip() for line in open(ROOT + "/frontend/.env") if line.startswith("REACT_APP_BACKEND_URL="))
API = f"{BASE}/api"
FIX = ROOT + "/tests/fixtures"
S = requests.Session()


def code(r):
    d = r.json().get("detail")
    return d.get("code") if isinstance(d, dict) else d


@pytest.fixture(scope="module")
def prod():
    p = S.post(f"{API}/productions", json={"name": "TEST_acceptance", "venues": ["Zaal A"], "run_periods": ["2027-01"], "variants": ["Tour"]}).json()
    yield p
    S.delete(f"{API}/productions/{p['id']}")


@pytest.fixture(scope="module")
def cats(prod):
    return {c["prefix"]: c for c in S.get(f"{API}/productions/{prod['id']}/categories").json()}


@pytest.fixture(scope="module")
def txt(prod):
    body = "SCÈNE 1\nANNA: Het licht gaat aan.\n(Black-out.)\nBOB: Daar is de ster!\nANNA: Einde.\n"
    r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("t.txt", body.encode(), "text/plain")})
    assert r.status_code == 200, r.text
    return S.get(f"{API}/scripts/{r.json()['id']}").json()


def mark(prod, script, cat, block, start=0, end=0, **kw):
    r = S.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": script["id"], "category_id": cat["id"],
                                     "anchor": {"type": "text", "block_id": script["blocks"][block]["id"], "start": start, "end": end}, **kw})
    return r


# T01 — import all formats, original hash unchanged, anchors stored in source coordinates (zoom-independent)
@pytest.mark.parametrize("name,mime", [("sample_script.pdf", "application/pdf"), ("sample_script.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
                                       ("scan_page.png", "image/png")])
def test_t01_import_formats_and_hash(prod, name, mime):
    data = open(f"{FIX}/{name}", "rb").read()
    r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": (name, data, mime)})
    assert r.status_code == 200, r.text
    s = r.json()
    assert s["sha256"] == hashlib.sha256(data).hexdigest()
    assert S.get(f"{API}/scripts/{s['id']}/verify").json()["unchanged"] is True
    assert S.get(f"{API}/scripts/{s['id']}/file").content == data
    if name.endswith(".pdf"):
        assert s["page_count"] == 2
    if name.endswith(".png"):
        p = S.post(f"{API}/marks", json={"production_id": prod["id"], "script_id": s["id"], "category_id": S.get(f"{API}/productions/{prod['id']}/categories").json()[0]["id"],
                                         "anchor": {"type": "point", "page": 1, "x": 0.25, "y": 0.5}}).json()
        assert p["anchor"]["x"] == 0.25 and p["anchor"]["y"] == 0.5


def test_t01_text_anchor_context(prod, cats, txt):
    m = mark(prod, txt, cats["VID"], 1, 7, 15).json()
    assert m["anchor"]["quote"] == "licht ga" or m["anchor"]["quote"] == txt["blocks"][1]["text"][7:15]
    assert m["anchor"]["prefix"] == txt["blocks"][1]["text"][:7]
    assert m["anchor"]["suffix"].startswith(txt["blocks"][1]["text"][15:20])


# T02 — insert LX 002.1 between 002 and 003; lock 003; preview shows conflict; cancel changes nothing
def test_t02_insert_lock_renumber_preview(prod, cats, txt):
    lx = cats["LX"]
    a = mark(prod, txt, lx, 1).json()
    b = mark(prod, txt, lx, 2).json()
    c = mark(prod, txt, lx, 4).json()
    assert [a["display"], b["display"], c["display"]] == ["LX 001", "LX 002", "LX 003"]
    ins = mark(prod, txt, lx, 3).json()
    assert ins["display"] == "LX 002.1"
    S.patch(f"{API}/marks/{c['id']}", json={"number": "1.5"})
    assert S.patch(f"{API}/marks/{c['id']}", json={"locked": True}).json()["locked"] is True
    assert code(S.patch(f"{API}/marks/{c['id']}", json={"number": "9"})) == "ERR_0x1003"
    before = S.get(f"{API}/productions/{prod['id']}/marks").json()
    pv = S.post(f"{API}/categories/{lx['id']}/renumber/preview", json={"start": 1, "step": 1, "script_id": txt["id"]}).json()
    assert pv["conflicts"] >= 1
    assert any(x["locked"] and x["conflict"] for x in pv["changes"])
    assert S.get(f"{API}/productions/{prod['id']}/marks").json() == before
    assert code(mark(prod, txt, lx, 0, number="2")) == "ERR_0x1002"


# T06 — required field refused; schema change keeps old values
def test_t06_required_and_schema_change(prod, cats, txt):
    snd = cats["SND"]
    fields = snd["fields"] + [{"key": "cue_file", "label": "Cue file*", "type": "text", "required": True, "visible": True, "default": "", "options": [], "unit": ""}]
    S.patch(f"{API}/categories/{snd['id']}", json={"fields": fields})
    r = mark(prod, txt, snd, 1)
    assert r.status_code == 422 and code(r) == "ERR_0x1005"
    ok = mark(prod, txt, snd, 1, fields={"cue_file": "a.wav", "level": "-6"}).json()
    S.patch(f"{API}/categories/{snd['id']}", json={"fields": [f for f in fields if f["key"] not in ("level", "cue_file")]})
    again = S.get(f"{API}/productions/{prod['id']}/marks").json()
    kept = next(m for m in again if m["id"] == ok["id"])
    assert kept["fields"]["level"] == "-6" and kept["fields"]["cue_file"] == "a.wav"


def test_revision_conflict(prod, cats, txt):
    m = mark(prod, txt, cats["DEC"], 0).json()
    assert m["revision"] == 1
    m2 = S.patch(f"{API}/marks/{m['id']}", json={"title": "x", "expected_revision": 1}).json()
    assert m2["revision"] == 2
    r = S.patch(f"{API}/marks/{m['id']}", json={"title": "y", "expected_revision": 1})
    assert r.status_code == 409 and code(r) == "ERR_0x100D"


# T10 — only lighting in PDF/XLSX; hidden categories never exported
def test_t10_lighting_only_export(prod, cats):
    from openpyxl import load_workbook
    lx, sfx = cats["LX"], cats["SFX"]
    x = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "xlsx", "categories": lx["id"], "version": "v7"})
    rows = list(load_workbook(io.BytesIO(x.content)).active.iter_rows(values_only=True))[2:]
    assert rows and all(r[1] == lx["name"] for r in rows)
    pdf = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "pdf", "categories": lx["id"], "include_script": True, "version": "v7"})
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    S.patch(f"{API}/categories/{cats['VID']['id']}", json={"visible": False})
    j = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "json"}).json()
    assert cats["VID"]["id"] not in {m["category_id"] for m in j["marks"]}
    S.patch(f"{API}/categories/{cats['VID']['id']}", json={"visible": True})
    assert sfx["id"]


# T11 — duplicate without Marks keeps structure; package reopens (cross-OS format)
def test_t11_duplicate_and_package(prod):
    d = S.post(f"{API}/productions/{prod['id']}/duplicate", json={"mode": "structure", "name": "TEST_dup"}).json()
    full = S.get(f"{API}/productions/{d['id']}").json()
    assert full["counts"]["marks"] == 0 and full["counts"]["categories"] == 9 and full["venues"] == ["Zaal A"]
    S.delete(f"{API}/productions/{d['id']}")
    pkg = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "package"}).content
    names = zipfile.ZipFile(io.BytesIO(pkg)).namelist()
    assert "project.json" in names and all(n == "project.json" or n.startswith("files/") for n in names)
    r = S.post(f"{API}/packages/import", files={"file": ("p.ssm", pkg)}).json()
    src = S.get(f"{API}/productions/{prod['id']}").json()["counts"]
    assert S.get(f"{API}/productions/{r['id']}").json()["counts"] == src
    S.delete(f"{API}/productions/{r['id']}")


# T21 (basics) — traversal, hash mismatch and newer schema are refused
@pytest.mark.parametrize("entries,expect", [
    ({"project.json": b'{"format":"pwl-ssm","schema_version":1,"production":{"name":"x"}}', "../evil.txt": b"x"}, "ERR_0x100E"),
    ({"project.json": b'{"format":"pwl-ssm","schema_version":1,"production":{"name":"x"}}', "files/" + "0" * 64: b"x"}, "ERR_0x100E"),
    ({"project.json": b'{"format":"pwl-ssm","schema_version":99,"production":{"name":"x"}}'}, "ERR_0x100F"),
])
def test_t21_package_safety(entries, expect):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for n, b in entries.items():
            z.writestr(n, b)
    r = S.post(f"{API}/packages/import", files={"file": ("bad.ssm", buf.getvalue())})
    assert code(r) == expect
    assert code(S.post(f"{API}/packages/import", files={"file": ("bad.ssm", b"not a zip")})) == "ERR_0x100E"


# T17 — preview with duplicates, commit, undo; no half import
def test_t17_import_preview_commit_undo(prod, cats):
    csv = "Cue,Name,Fade\nLX 50,A,2\nLX 50,A dup,2\nLX 1,exists,1\n"
    parsed = S.post(f"{API}/imports/parse", files={"file": ("c.csv", csv.encode())}).json()
    body = {"production_id": prod["id"], "rows": parsed["rows"], "mapping": {**parsed["suggested_mapping"], "fields": {"Fade": "fade"}},
            "default_category_id": cats["LX"]["id"], "mode": "create", "source_name": "c.csv"}
    pv = S.post(f"{API}/imports/preview", json=body).json()
    assert pv["counts"] == {"create": 1, "skip": 1, "conflict": 1}
    n0 = len(S.get(f"{API}/productions/{prod['id']}/marks").json())
    c = S.post(f"{API}/imports/commit", json=body).json()
    assert c["counts"]["created"] == 1
    assert len(S.get(f"{API}/productions/{prod['id']}/marks").json()) == n0 + 1
    assert S.post(f"{API}/imports/{c['id']}/undo").json()["ok"]
    assert len(S.get(f"{API}/productions/{prod['id']}/marks").json()) == n0


# T19 — annotations stored normalised (zoom/rotation-independent), export per layer
def test_t19_annotations_layers(prod, cats, txt):
    lx = cats["LX"]
    base = {"production_id": prod["id"], "script_id": txt["id"], "surface": "original", "page": 1}
    a = S.post(f"{API}/annotations", json={**base, "tool": "rect", "points": [[0.1, 0.1], [0.3, 0.2]], "style": {"rotation": 45, "scale": 1.5}, "layer": "personal"}).json()
    b = S.post(f"{API}/annotations", json={**base, "tool": "arrow", "points": [[0.5, 0.5], [0.7, 0.6]], "layer": "shared", "category_id": lx["id"]}).json()
    got = {x["id"]: x for x in S.get(f"{API}/scripts/{txt['id']}/annotations").json()}
    assert got[a["id"]]["points"] == [[0.1, 0.1], [0.3, 0.2]] and got[a["id"]]["style"]["rotation"] == 45
    j = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "json", "layers": f"shared:{lx['id']}"}).json()
    assert [x["id"] for x in j["annotations"]] == [b["id"]]
    svg = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "svg", "script_id": txt["id"], "layers": "personal"}).text
    assert "<rect" in svg and "<line" not in svg


def test_backup_verify_restore(prod):
    rec = S.post(f"{API}/productions/{prod['id']}/backups").json()
    assert S.post(f"{API}/backups/{rec['id']}/verify").json()["ok"] is True
    restored = S.post(f"{API}/backups/{rec['id']}/restore").json()
    assert S.get(f"{API}/productions/{restored['id']}").json()["counts"]["marks"] == rec["counts"]["marks"]
    S.delete(f"{API}/productions/{restored['id']}")
    assert json.dumps(S.get(f"{API}/productions/{prod['id']}/backups").json())


def test_t17_failed_import_leaves_nothing(prod, cats):
    rows = [{"Cue": "LX 70", "Name": "a", "__fail_after_first__": "1"}, {"Cue": "LX 71", "Name": "b", "__fail_after_first__": ""}]
    body = {"production_id": prod["id"], "rows": rows, "mapping": {"number": "Cue", "title": "Name", "fields": {}},
            "default_category_id": cats["LX"]["id"], "mode": "create", "source_name": "fail.csv"}
    n0 = len(S.get(f"{API}/productions/{prod['id']}/marks").json())
    r = S.post(f"{API}/imports/commit", json=body)
    if r.status_code == 200:
        S.post(f"{API}/imports/{r.json()['id']}/undo")
        pytest.skip("host started without SSM_TEST_HOOKS=1")
    assert code(r) == "ERR_0x100C"
    assert len(S.get(f"{API}/productions/{prod['id']}/marks").json()) == n0


def test_t02_locked_high_number_first_is_conflict(prod, cats, txt):
    fs = cats["FS"]
    first = mark(prod, txt, fs, 0, number="9").json()
    S.patch(f"{API}/marks/{first['id']}", json={"locked": True})
    for b in (1, 2, 3):
        mark(prod, txt, fs, b, number=str(b + 20))
    pv = S.post(f"{API}/categories/{fs['id']}/renumber/preview", json={"start": 1, "step": 1, "script_id": txt["id"]}).json()
    assert pv["conflicts"] == 1 and next(x for x in pv["changes"] if x["locked"])["conflict"]


def test_restore_respects_expected_revision(prod, cats, txt):
    m = mark(prod, txt, cats["CUR"], 0).json()
    m2 = S.patch(f"{API}/marks/{m['id']}", json={"title": "a"}).json()
    S.patch(f"{API}/marks/{m['id']}", json={"title": "b"})
    r = S.post(f"{API}/marks/restore", json={**m, "revision": m2["revision"]}, params={"expected_revision": m2["revision"]})
    assert r.status_code == 409 and code(r) == "ERR_0x100D"
