import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault("DATA_DIR", "/tmp/ssm-test-data")

import pytest  # noqa: E402
from fastapi import HTTPException  # noqa: E402
from core import parse_number, fmt_number, sort_key  # noqa: E402
import importers as im  # noqa: E402
import exporters as ex  # noqa: E402
from extract import extract  # noqa: E402

CAT = {"id": "c1", "prefix": "LX", "padding": 3}


def test_parse_and_format_numbers():
    assert parse_number("12.1") == (12, 1)
    assert parse_number("LX 012") == (12, None)
    assert parse_number("") is None
    assert fmt_number(CAT, 12, 1) == "LX 012.1"
    assert fmt_number(CAT, 7, None) == "LX 007"
    with pytest.raises(HTTPException) as e:
        parse_number("abc.def")
    assert e.value.detail["code"] == "ERR_0x100A"


def test_sort_key_orders_by_page_block_offset():
    idx = {"a": {"page": 1, "i": 0}, "b": {"page": 1, "i": 3}, "c": {"page": 2, "i": 0}}
    keys = [sort_key({"type": "text", "block_id": b, "start": 0}, idx) for b in "abc"]
    assert keys == sorted(keys)
    assert sort_key({"type": "unplaced"}, idx) > keys[-1]


def test_import_parse_csv_and_mapping():
    data = "Cue;Name;Fade\nLX 1;Preset;3\nLX 2;Blackout;0\n".encode()
    r = im.parse("cues.csv", data)
    assert r["columns"] == ["Cue", "Name", "Fade"]
    assert len(r["rows"]) == 2
    assert r["suggested_mapping"]["number"] == "Cue"
    assert r["suggested_mapping"]["title"] == "Name"


def test_import_parse_json_and_xml():
    assert im.parse("a.json", b'{"cues":[{"number":"1","title":"x"}]}')["rows"][0]["title"] == "x"
    xml = b'<Seq><Cue No="1" Name="Intro"/><Cue No="2" Name="Out"/></Seq>'
    rows = im.parse("ma.xml", xml)["rows"]
    assert [r["Name"] for r in rows] == ["Intro", "Out"]


def test_category_detection():
    cats = [{"id": "lx", "prefix": "LX", "name": "Lighting"}, {"id": "snd", "prefix": "SND", "name": "Audio"}]
    assert im.detect_category("snd", cats, "lx") == "snd"
    assert im.detect_category("Audio", cats, "lx") == "snd"
    assert im.detect_category("", cats, "lx") == "lx"


def test_txt_extract_styles():
    blocks, pages, _ = extract("txt", "SCÈNE 1\nLOTTE: Hallo\n(Licht gaat aan.)\n".encode())
    assert pages == 1
    assert [b["style"] for b in blocks] == ["heading", "dialogue", "direction"]


def test_encrypted_package_roundtrip():
    snap = {"production": {"id": "p", "name": "X"}, "categories": [], "scripts": [], "marks": [], "annotations": []}
    data = ex.build_package(snap, include_files=False, password="geheim")
    assert data.startswith(b"PWLSSMENC1")
    project, _ = ex.read_package(data, "geheim")
    assert project["production"]["name"] == "X"
    with pytest.raises(HTTPException) as e:
        ex.read_package(data, "fout")
    assert e.value.detail["code"] == "ERR_0x1006"
