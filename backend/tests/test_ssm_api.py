# PWL Show Script Manager - API regression tests (productions, scripts, marks, categories, annotations, imports, exports, packages)
from tests._paths import ROOT
import os
import pytest
import requests

BASE_URL = (os.environ.get("SSM_API_BASE") or os.environ.get("REACT_APP_BACKEND_URL", "")).rstrip("/")
if not BASE_URL:
    with open(ROOT + "/frontend/.env") as f:
        for line in f:
            if line.startswith("REACT_APP_BACKEND_URL="):
                BASE_URL = line.split("=", 1)[1].strip().rstrip("/")
API = f"{BASE_URL}/api"
FIX = ROOT + "/tests/fixtures"
S = requests.Session()
CREATED = []


def err_code(r):
    try:
        d = r.json().get("detail")
        return d.get("code") if isinstance(d, dict) else str(d)
    except Exception:
        return None


@pytest.fixture(scope="module")
def prod():
    r = S.post(f"{API}/productions", json={"name": "TEST_ssm_api"})
    assert r.status_code == 200, r.text
    p = r.json()
    CREATED.append(p["id"])
    yield p
    for pid in CREATED:
        S.delete(f"{API}/productions/{pid}")


@pytest.fixture(scope="module")
def cats(prod):
    r = S.get(f"{API}/productions/{prod['id']}/categories")
    assert r.status_code == 200
    return {c["prefix"]: c for c in r.json()}


@pytest.fixture(scope="module")
def script(prod):
    with open(f"{FIX}/sample_script.pdf", "rb") as f:
        r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("sample_script.pdf", f, "application/pdf")})
    assert r.status_code == 200, r.text
    return r.json()


# meta + library
def test_root_and_sample():
    r = S.get(f"{API}/")
    assert r.status_code == 200 and r.json()["app"]
    prods = S.get(f"{API}/productions").json()
    sample = [p for p in prods if p.get("sample")]
    assert sample and sample[0]["name"] == "De Lichtjesparade"
    assert sample[0]["counts"]["marks"] >= 11


def test_production_crud_archive(prod):
    pid = prod["id"]
    r = S.patch(f"{API}/productions/{pid}", json={"description": "TEST desc", "archived": True})
    assert r.status_code == 200 and r.json()["archived"] is True
    arch = S.get(f"{API}/productions", params={"archived": "true"}).json()
    assert any(p["id"] == pid for p in arch)
    S.patch(f"{API}/productions/{pid}", json={"archived": False})
    assert S.get(f"{API}/productions/{pid}").json()["description"] == "TEST desc"


def test_module_dependency(prod):
    r = S.patch(f"{API}/productions/{prod['id']}", json={"modules": {"data_import": False, "adapters": True}})
    assert r.status_code == 409 and err_code(r) == "ERR_0x1008"


# scripts
def test_script_upload_verify(prod, script):
    assert script["format"] == "pdf" and script["page_count"] == 2 and len(script["sha256"]) == 64
    v = S.get(f"{API}/scripts/{script['id']}/verify").json()
    assert v["unchanged"] is True
    assert S.get(f"{API}/scripts/{script['id']}/file").status_code == 200
    full = S.get(f"{API}/scripts/{script['id']}").json()
    assert len(full["blocks"]) > 0


def test_docx_and_image_upload(prod):
    with open(f"{FIX}/sample_script.docx", "rb") as f:
        r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("sample_script.docx", f)})
    assert r.status_code == 200 and r.json()["format"] == "docx"
    png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082")
    r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("img.png", png, "image/png")})
    assert r.status_code == 200 and r.json()["format"] == "image"
    r = S.post(f"{API}/productions/{prod['id']}/scripts", files={"file": ("img2.png", png, "image/png")}, data={"ocr": "true"})
    assert r.status_code == 501 and err_code(r) == "ERR_0x100B"


# marks numbering
def test_mark_numbering_flow(prod, cats, script):
    pid, lx = prod["id"], cats["LX"]
    blk = S.get(f"{API}/scripts/{script['id']}").json()["blocks"][0]
    anchor = {"type": "text", "block_id": blk["id"], "start": 0, "end": 3, "page": blk.get("page", 1)}
    m1 = S.post(f"{API}/marks", json={"production_id": pid, "script_id": script["id"], "category_id": lx["id"], "anchor": anchor, "title": "TEST_a"}).json()
    assert m1["display"] == "LX 001"
    m2 = S.post(f"{API}/marks", json={"production_id": pid, "script_id": script["id"], "category_id": lx["id"], "anchor": anchor}).json()
    assert m2["display"] == "LX 002"
    r = S.patch(f"{API}/marks/{m2['id']}", json={"number": "1"})
    assert r.status_code == 409 and err_code(r) == "ERR_0x1002"
    r = S.patch(f"{API}/marks/{m2['id']}", json={"number": "5.1"})
    assert r.json()["display"] == "LX 005.1"
    S.patch(f"{API}/marks/{m1['id']}", json={"locked": True})
    r = S.patch(f"{API}/marks/{m1['id']}", json={"number": "9"})
    assert r.status_code == 423 and err_code(r) == "ERR_0x1003"
    c = S.post(f"{API}/marks/{m1['id']}/copy")
    assert c.status_code == 200 and c.json()["display"] == "LX 001.1"
    # renumber preview keeps locked
    pv = S.post(f"{API}/categories/{lx['id']}/renumber/preview", json={"start": 10, "step": 10}).json()
    locked = [x for x in pv["changes"] if x["locked"]]
    assert locked and locked[0]["old"] == locked[0]["new"] == "LX 001"
    ap = S.post(f"{API}/categories/{lx['id']}/renumber/apply", json={"start": 10, "step": 10})
    assert ap.status_code == 200
    disp = {m["id"]: m["display"] for m in S.get(f"{API}/productions/{pid}/marks").json()}
    assert disp[m1["id"]] == "LX 001"
    # category prefix change propagates
    S.patch(f"{API}/categories/{lx['id']}", json={"prefix": "LT", "padding": 2})
    disp = {m["id"]: m["display"] for m in S.get(f"{API}/productions/{pid}/marks").json()}
    assert disp[m1["id"]] == "LT 01"
    S.patch(f"{API}/categories/{lx['id']}", json={"prefix": "LX", "padding": 3})
    # delete + restore
    d = S.delete(f"{API}/marks/{m2['id']}")
    assert d.status_code == 200
    rs = S.post(f"{API}/marks/restore", json=d.json())
    assert rs.status_code == 200


def test_category_delete_with_marks(cats):
    r = S.delete(f"{API}/categories/{cats['LX']['id']}")
    assert r.status_code == 409 and err_code(r) == "ERR_0x1009"


# annotations
def test_annotation_crud(prod, script):
    r = S.post(f"{API}/annotations", json={"production_id": prod["id"], "script_id": script["id"], "tool": "rect", "points": [[0.1, 0.1], [0.3, 0.2]]})
    assert r.status_code == 200
    aid = r.json()["id"]
    p = S.patch(f"{API}/annotations/{aid}", json={"layer": "shared"})
    assert p.json()["layer"] == "shared"
    assert S.delete(f"{API}/annotations/{aid}").status_code == 200
    assert not any(a["id"] == aid for a in S.get(f"{API}/scripts/{script['id']}/annotations").json())


# data import
def test_import_csv_flow(prod, cats):
    pid = prod["id"]
    S.post(f"{API}/marks", json={"production_id": pid, "category_id": cats["LX"]["id"], "number": "1000"})
    with open(f"{FIX}/cues.csv", "rb") as f:
        parsed = S.post(f"{API}/imports/parse", files={"file": ("cues.csv", f)}).json()
    assert len(parsed["rows"]) == 3
    mapping = parsed.get("suggested") or parsed.get("mapping") or {"number": "Cue", "title": "Name"}
    assert mapping.get("number") == "Cue" and mapping.get("title") == "Name", parsed
    rows = parsed["rows"] + [{"Cue": "LX 1000", "Name": "conflict"}]
    pv = S.post(f"{API}/imports/preview", json={"production_id": pid, "rows": rows, "mapping": mapping}).json()
    assert pv["counts"].get("create", 0) >= 2 and pv["counts"].get("conflict", 0) >= 1, pv["counts"]
    cm = S.post(f"{API}/imports/commit", json={"production_id": pid, "rows": rows, "mapping": mapping, "source_name": "cues.csv"}).json()
    hist = S.get(f"{API}/productions/{pid}/imports").json()
    assert hist[0]["id"] == cm["id"]
    before = len(S.get(f"{API}/productions/{pid}/marks").json())
    S.post(f"{API}/imports/{cm['id']}/undo")
    after = len(S.get(f"{API}/productions/{pid}/marks").json())
    assert before - after == cm["counts"]["created"]


def test_clipboard_parse():
    r = S.post(f"{API}/imports/parse", data={"clipboard": "Cue\tName\nLX 77\tClip"})
    assert r.status_code == 200 and len(r.json()["rows"]) == 1


# exports
@pytest.mark.parametrize("fmt", ["pdf", "xlsx", "docx", "csv", "json", "package", "zip"])
def test_export_formats(fmt):
    sample = [p for p in S.get(f"{API}/productions").json() if p.get("sample")][0]
    r = S.get(f"{API}/productions/{sample['id']}/export", params={"fmt": fmt})
    assert r.status_code == 200 and len(r.content) > 100


def test_encrypted_package_roundtrip(prod):
    r = S.get(f"{API}/productions/{prod['id']}/export", params={"fmt": "package", "password": "s3cret"})
    assert r.status_code == 200
    data = r.content
    bad = S.post(f"{API}/packages/import", files={"file": ("p.ssmx", data)}, data={"password": "wrong"})
    assert bad.status_code == 401 and err_code(bad) == "ERR_0x1006"
    ok = S.post(f"{API}/packages/import", files={"file": ("p.ssmx", data)}, data={"password": "s3cret"})
    assert ok.status_code == 200
    CREATED.append(ok.json()["id"])
    assert S.get(f"{API}/productions/{ok.json()['id']}").json()["counts"]["marks"] == S.get(f"{API}/productions/{prod['id']}").json()["counts"]["marks"]


# duplicate + restore points
def test_duplicate_and_restore(prod):
    pid = prod["id"]
    n = S.get(f"{API}/productions/{pid}").json()["counts"]["marks"]
    st = S.post(f"{API}/productions/{pid}/duplicate", json={"mode": "structure", "name": "TEST_dup_s"}).json()
    CREATED.append(st["id"])
    fu = S.post(f"{API}/productions/{pid}/duplicate", json={"mode": "full", "name": "TEST_dup_f"}).json()
    CREATED.append(fu["id"])
    assert S.get(f"{API}/productions/{st['id']}").json()["counts"]["marks"] == 0
    assert S.get(f"{API}/productions/{fu['id']}").json()["counts"]["marks"] == n
    rid = S.post(f"{API}/productions/{pid}/restore-points", json={"label": "TEST_rp"}).json()["id"]
    cats = S.get(f"{API}/productions/{pid}/categories").json()
    S.post(f"{API}/marks", json={"production_id": pid, "category_id": cats[0]["id"], "number": "999"})
    assert S.post(f"{API}/restore-points/{rid}/restore").status_code == 200
    assert S.get(f"{API}/productions/{pid}").json()["counts"]["marks"] == n
    assert len(S.get(f"{API}/productions/{pid}/audit").json()) > 0


# regression: export with non-latin-1 production name (em dash / Greek) must not 500
def test_export_unicode_production_name():
    p = S.post(f"{API}/productions", json={"name": "TEST_Ωmega — show"}).json()
    CREATED.append(p["id"])
    for fmt in ("csv", "pdf", "package"):
        r = S.get(f"{API}/productions/{p['id']}/export", params={"fmt": fmt})
        assert r.status_code == 200, f"{fmt} -> {r.status_code}"
