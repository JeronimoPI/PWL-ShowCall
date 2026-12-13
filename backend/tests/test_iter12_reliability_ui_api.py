# Iteration 12: sign-off PDF on the seeded sample production, diagnostics keys, served manual PDFs/images, updates error code.
import io
import os
import json
from pathlib import Path

import pytest
import requests
from pypdf import PdfReader

BASE = next(l.split("=", 1)[1].strip() for l in open("/app/frontend/.env") if l.startswith("REACT_APP_BACKEND_URL=")).rstrip("/")
API = f"{BASE}/api"
S = requests.Session()


@pytest.fixture(scope="module")
def pid():
    prods = S.get(f"{API}/productions").json()
    p = next((x for x in prods if x["name"] == "De Lichtjesparade"), None)
    if not p:
        pytest.skip("seed production missing")
    return p["id"]


# Diagnostics: expected keys and statuses
def test_diagnostics_keys(pid):
    r = S.get(f"{API}/productions/{pid}/diagnostics")
    assert r.status_code == 200
    d = r.json()
    keys = [c["key"] for c in d["checks"]]
    for k in ["storage", "disk", "backup", "authority", "outputs", "devices", "show_lock", "outputs_block", "update", "clock"]:
        assert k in keys, keys
    assert all(c["status"] in ("ok", "warn", "fail") for c in d["checks"])
    assert isinstance(d["ready"], bool)


# Sign-off PDF on seed production (read-only besides audit)
@pytest.mark.parametrize("lang,title,sig", [("nl", "Pre-show aftekenblad", "Handtekening"), ("en", "Pre-show sign-off sheet", "Signature")])
def test_signoff_seed(pid, lang, title, sig):
    r = S.get(f"{API}/productions/{pid}/diagnostics/signoff.pdf", params={"lang": lang})
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert "preshow-signoff-De-Lichtjesparade" in r.headers["content-disposition"]
    rd = PdfReader(io.BytesIO(r.content))
    assert len(rd.pages) == 1
    txt = rd.pages[0].extract_text()
    assert title in txt and "Stage manager" in txt and sig in txt
    assert r.headers["x-ssm-diagnostics-ref"] in txt
    assert "x-ssm-diagnostics-ref" in r.headers.get("access-control-expose-headers", "").lower()


def test_signoff_bad_lang(pid):
    r = S.get(f"{API}/productions/{pid}/diagnostics/signoff.pdf", params={"lang": "xx"})
    assert r.status_code == 422 and r.json()["detail"]["code"] == "ERR_0x1005"


# Manual PDFs and images served by the frontend host
@pytest.mark.parametrize("lang", ["nl", "en"])
def test_manual_pdf_served(lang):
    r = requests.get(f"{BASE}/manual/manual-{lang}.pdf")
    assert r.status_code == 200 and "application/pdf" in r.headers["content-type"] and r.content[:4] == b"%PDF"


def test_manual_images_served():
    m = json.loads(Path("/app/frontend/src/lib/manual.json").read_text())
    imgs = {c["image"] for l in m for c in m[l]["chapters"] if c.get("image")}
    assert imgs
    for i in imgs:
        r = requests.get(f"{BASE}/manual/img/{i}")
        assert r.status_code == 200 and r.headers["content-type"].startswith("image/"), (i, r.status_code, r.headers.get("content-type"))


# Updates: invalid signature
def test_update_invalid_signature():
    r = S.post(f"{API}/updates/stage", params={"confirm": True}, json={"manifest": '{"version":"9.9.9"}', "signature": "AAAA"})
    assert r.status_code in (400, 403, 422), r.text
    assert r.json()["detail"]["code"] == "ERR_0x1063", r.text


def test_updates_version():
    r = S.get(f"{API}/updates")
    assert r.status_code == 200 and r.json()["version"] == "0.6.0"
