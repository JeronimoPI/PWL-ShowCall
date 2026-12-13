# Gate-6 pre-show sign-off sheet (PDF, NL/EN) and the new-user manual (NL/EN, in-app + PDF).
#   python -m pytest tests/test_signoff.py                                     (preview/Mongo host)
#   SSM_API_BASE=http://127.0.0.1:8790 python -m pytest tests/test_signoff.py  (desktop/SQLite host)
from tests._paths import ROOT
import hashlib
import io
import json
import os
import sys
import uuid
from pathlib import Path

import pytest
import requests
from pypdf import PdfReader

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("DATA_DIR", "/tmp/ssm-test-data")
os.environ.setdefault("STORE", "sqlite")
BASE = (os.environ.get("SSM_API_BASE") or "").rstrip("/")
if not BASE:
    BASE = next(line.split("=", 1)[1].strip() for line in open(ROOT + "/frontend/.env") if line.startswith("REACT_APP_BACKEND_URL="))
API = f"{BASE}/api"
S = requests.Session()


def _text(pdf):
    return "\n".join(p.extract_text() for p in PdfReader(io.BytesIO(pdf)).pages)


@pytest.fixture(scope="module")
def pid():
    r = S.post(f"{API}/productions", json={"name": f"TEST_signoff {uuid.uuid4().hex[:6]}"})
    assert r.status_code == 200, r.text
    yield r.json()["id"]
    S.delete(f"{API}/productions/{r.json()['id']}")


@pytest.mark.parametrize("lang,title,verdict,sign", [("nl", "Pre-show aftekenblad", "KLAAR VOOR DE VOORSTELLING", "Stage manager"),
                                                     ("en", "Pre-show sign-off sheet", "READY FOR SHOW", "Stage manager")])
def test_signoff_pdf_per_language(pid, lang, title, verdict, sign):
    r = S.get(f"{API}/productions/{pid}/diagnostics/signoff.pdf", params={"lang": lang})
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert "attachment" in r.headers["content-disposition"] and "preshow-signoff" in r.headers["content-disposition"]
    txt = _text(r.content)
    assert title in txt and verdict in txt and sign in txt
    assert r.headers["x-ssm-diagnostics-ref"] in txt  # paper copy is traceable to this diagnostics run
    assert len(PdfReader(io.BytesIO(r.content)).pages) == 1


def test_signoff_rejects_unknown_language(pid):
    r = S.get(f"{API}/productions/{pid}/diagnostics/signoff.pdf", params={"lang": "xx"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "ERR_0x1005"


def test_signoff_unknown_production_is_404():
    assert S.get(f"{API}/productions/nope-{uuid.uuid4().hex}/diagnostics/signoff.pdf").status_code in (403, 404)


def test_signoff_export_is_audited(pid):
    S.get(f"{API}/productions/{pid}/diagnostics/signoff.pdf", params={"lang": "en"})
    audit = S.get(f"{API}/productions/{pid}/audit").json()
    assert any(a.get("entity") == "signoff" for a in audit)


def test_not_ready_sheet_shows_failures():
    import signoff
    diag = {"ready": False, "at": "2026-12-13T10:00:00+00:00", "node_id": "n" * 20,
            "checks": [{"key": "backup", "status": "fail", "detail": "2026-12-13T09:00 CORRUPT or missing"}, {"key": "disk", "status": "ok", "detail": "9.0 GB free"}]}
    pdf, ref = signoff.build_pdf({"name": "Proef", "branding": {"export_header": "Seizoen 26"}}, diag, "nl")
    txt = _text(pdf)
    assert "NIET KLAAR" in txt and "FOUT" in txt and "BESCHADIGD of ontbrekend" in txt and "Seizoen 26" in txt
    assert ref == hashlib.sha256(json.dumps(diag, sort_keys=True).encode()).hexdigest() and ref in txt


def test_manual_sources_and_pdfs_are_consistent():
    m = json.loads((Path(ROOT) / "frontend/src/lib/manual.json").read_text(encoding="utf-8"))
    assert set(m) == {"nl", "en"}
    assert [c["id"] for c in m["nl"]["chapters"]] == [c["id"] for c in m["en"]["chapters"]]
    for lang in m:
        for c in m[lang]["chapters"]:
            assert c["title"] and c["steps"] and len(c["steps"]) == len(next(x for x in m["en" if lang == "nl" else "nl"]["chapters"] if x["id"] == c["id"])["steps"])
            if c.get("image"):
                assert (Path(ROOT) / "frontend/public/manual/img" / c["image"]).exists(), c["image"]
        for d in ("docs/manual", "frontend/public/manual"):
            txt = _text((Path(ROOT) / d / f"manual-{lang}.pdf").read_bytes())
            assert all(c["title"] in txt for c in m[lang]["chapters"]), f"{d} manual-{lang}.pdf is stale: run scripts/build_manual.py"
