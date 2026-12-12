import io
import re
import shutil
from pypdf import PdfReader
from docx import Document
from core import fail

FORMATS = {"pdf": "pdf", "docx": "docx", "txt": "txt", "md": "txt", "png": "image", "jpg": "image", "jpeg": "image", "webp": "image", "tif": "image", "tiff": "image"}


def detect(filename: str) -> str:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if ext not in FORMATS:
        fail("ERR_0x1004", ext or filename)
    return FORMATS[ext]


def _blocks_from_lines(lines, page, start=0, style=None):
    out = []
    for line in lines:
        t = line.rstrip()
        if t.strip():
            out.append({"id": f"p{page}-b{start + len(out)}", "page": page, "text": t.strip(), "style": style or _guess_style(t)})
    return out


def _guess_style(t: str) -> str:
    s = t.strip()
    if re.match(r"^(SCENE|SC[EÈ]NE|ACT|AKTE|BEDRIJF|TAFEREEL|DEEL)\b", s, re.I):
        return "heading"
    if re.match(r"^[A-ZÀ-Ý][A-ZÀ-Ý .'-]{1,30}:", s):
        return "dialogue"
    if s.startswith("(") and s.endswith(")"):
        return "direction"
    return "body"


def extract(fmt: str, data: bytes):
    if fmt == "txt":
        text = data.decode("utf-8", errors="replace")
        return _blocks_from_lines(text.splitlines(), 1), 1, None
    if fmt == "pdf":
        reader = PdfReader(io.BytesIO(data))
        blocks = []
        for pno, page in enumerate(reader.pages, start=1):
            blocks += _blocks_from_lines((page.extract_text() or "").splitlines(), pno)
        return blocks, len(reader.pages), (None if blocks else "no_text_layer")
    if fmt == "docx":
        doc = Document(io.BytesIO(data))
        blocks = []
        for p in doc.paragraphs:
            if p.text.strip():
                style = "heading" if p.style.name.lower().startswith(("heading", "title", "kop")) else _guess_style(p.text)
                bold = bool(p.runs) and all(r.bold for r in p.runs if r.text.strip())
                blocks.append({"id": f"p1-b{len(blocks)}", "page": 1, "text": p.text.strip(), "style": "heading" if bold and len(p.text) < 80 else style})
        for t in doc.tables:
            for row in t.rows:
                cells = " | ".join(c.text.strip() for c in row.cells)
                if cells.strip(" |"):
                    blocks.append({"id": f"p1-b{len(blocks)}", "page": 1, "text": cells, "style": "table"})
        return blocks, 1, None
    return [], 1, "image_no_ocr"


def ocr_available() -> bool:
    return shutil.which("tesseract") is not None
