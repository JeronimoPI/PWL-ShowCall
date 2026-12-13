import csv
import hashlib
import io
import json
import re
import zipfile
import base64
import os
from datetime import datetime
from xml.sax.saxutils import escape
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from docx import Document
from docx.shared import Pt
from reportlab.lib.pagesizes import A4, A3, landscape, portrait
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Spacer, PageBreak
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC
from core import fail, FILES_DIR, SCHEMA_VERSION, MAX_PACKAGE_BYTES

BASE_COLS = ["number", "category", "title", "description", "page", "quote", "external_ref", "locked"]
COL_LABELS = {
    "nl": {"number": "nummer", "category": "categorie", "title": "titel", "description": "omschrijving", "page": "pagina", "quote": "citaat", "external_ref": "externe ref", "locked": "vergrendeld"},
    "en": {},
    "fr": {"number": "numéro", "category": "catégorie", "title": "titre", "description": "description", "page": "page", "quote": "citation", "external_ref": "réf. externe", "locked": "verrouillé"},
    "de": {"number": "Nummer", "category": "Kategorie", "title": "Titel", "description": "Beschreibung", "page": "Seite", "quote": "Zitat", "external_ref": "externe Ref.", "locked": "gesperrt"},
}


def mark_rows(marks, cats, field_keys):
    rows = []
    for m in marks:
        c = cats.get(m["category_id"], {})
        r = {"number": m.get("display", ""), "category": c.get("name", ""), "title": m.get("title", ""),
             "description": m.get("description", ""), "page": m.get("anchor", {}).get("page", ""),
             "quote": m.get("anchor", {}).get("quote", ""), "external_ref": m.get("external_ref", ""),
             "locked": "yes" if m.get("locked") else ""}
        for k in field_keys:
            v = (m.get("fields") or {}).get(k, "")
            r[k] = "yes" if v is True else ("" if v is False else v)
        rows.append(r)
    return rows


def field_keys_for(cats):
    keys = []
    for c in cats.values():
        for f in c.get("fields", []):
            if f["key"] not in keys:
                keys.append(f["key"])
    return keys


def to_csv(rows, cols):
    buf = io.StringIO()
    w = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
    w.writeheader()
    w.writerows(rows)
    return buf.getvalue().encode("utf-8-sig")


def to_xlsx(rows, cols, title):
    wb = Workbook()
    ws = wb.active
    ws.title = "Cue list"
    ws.append([title])
    ws["A1"].font = Font(bold=True, size=14)
    ws.append(cols)
    for cell in ws[2]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="0B0C10")
    for r in rows:
        ws.append([r.get(c, "") for c in cols])
    for col in ws.columns:
        ws.column_dimensions[col[1].column_letter].width = min(48, max(10, max(len(str(c.value or "")) for c in col[1:]) + 2))
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def to_docx(prod, rows, cols, scripts_with_marks, opts):
    d = Document()
    d.add_heading(opts.get("title") or prod["name"], 0)
    d.add_paragraph(f"PWL Show Script Manager · {opts.get('version', 'v1')} · {datetime.now().strftime('%Y-%m-%d')}")
    if opts.get("header"):
        d.sections[0].header.paragraphs[0].text = opts["header"]
    if opts.get("footer"):
        d.sections[0].footer.paragraphs[0].text = opts["footer"]
    d.add_heading("Cue list", 1)
    t = d.add_table(rows=1, cols=len(cols))
    t.style = "Table Grid"
    for i, c in enumerate(cols):
        t.rows[0].cells[i].text = c
    for r in rows:
        cells = t.add_row().cells
        for i, c in enumerate(cols):
            cells[i].text = str(r.get(c, ""))
    for script, blocks in scripts_with_marks:
        d.add_page_break()
        d.add_heading(script["name"], 1)
        for b, tags in blocks:
            p = d.add_paragraph()
            for tag in tags:
                run = p.add_run(f"[{tag}] ")
                run.bold = True
            run = p.add_run(b["text"])
            run.font.size = Pt(11)
            if b.get("style") == "heading":
                run.bold = True
    buf = io.BytesIO()
    d.save(buf)
    return buf.getvalue()


def to_pdf(prod, rows, cols, cats, scripts_with_marks, opts):
    size = {"A3": A3}.get(opts.get("size"), A4)
    if opts.get("size") == "custom" and opts.get("width_mm") and opts.get("height_mm"):
        size = (float(opts["width_mm"]) * mm, float(opts["height_mm"]) * mm)
    size = landscape(size) if opts.get("orientation") == "landscape" else portrait(size)
    bw = opts.get("bw")
    buf = io.BytesIO()
    title = opts.get("title") or prod["name"]
    header = opts.get("header") or ""
    footer = opts.get("footer") or f"{prod['name']} · {opts.get('version', 'v1')} · {datetime.now().strftime('%Y-%m-%d')}"

    def deco(canvas, doc):
        canvas.saveState()
        w, h = size
        canvas.setFont("Helvetica-Bold", 9)
        canvas.drawString(15 * mm, h - 10 * mm, "PWL · PAINTING WITH LIGHT")
        canvas.setFont("Helvetica", 8)
        canvas.drawRightString(w - 15 * mm, h - 10 * mm, header)
        canvas.drawString(15 * mm, 8 * mm, footer)
        canvas.drawRightString(w - 15 * mm, 8 * mm, f"p. {doc.page}")
        canvas.restoreState()

    ss = getSampleStyleSheet()
    body = ParagraphStyle("b", parent=ss["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("s", parent=body, fontSize=7.5, leading=9)
    story = [Paragraph(escape(title), ss["Title"]), Paragraph(escape(f"{prod.get('description', '')}"), body), Spacer(1, 6)]
    if opts.get("toc", True):
        story.append(Paragraph("<b>Inhoud / Contents</b>", body))
        story.append(Paragraph("1. Cue list" + "".join(f"<br/>{i + 2}. {escape(s['name'])}" for i, (s, _) in enumerate(scripts_with_marks)), body))
        story.append(Spacer(1, 6))
    if opts.get("legend", True):
        leg = []
        for c in cats.values():
            col = "#000000" if bw else c["color"]
            leg.append(f"<font color='{col}'><b>■ {escape(c['prefix'])}</b></font> {escape(c['name'])}")
        story.append(Paragraph("<b>Legend</b>: " + " &nbsp; ".join(leg), body))
        story.append(Spacer(1, 8))
    show_cols = [c for c in cols if c not in ("quote",)][:9]
    data = [[Paragraph(f"<b>{escape(c)}</b>", small) for c in show_cols]]
    data += [[Paragraph(escape(str(r.get(c, ""))), small) for c in show_cols] for r in rows]
    t = Table(data, repeatRows=1)
    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.3, colors.grey),
                           ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#DDDDDD" if bw else "#E6F9FC")),
                           ("VALIGN", (0, 0), (-1, -1), "TOP")]))
    story.append(t)
    for script, blocks in scripts_with_marks:
        story.append(PageBreak())
        story.append(Paragraph(escape(script["name"]), ss["Heading1"]))
        for b, tags in blocks:
            tag_html = "".join(f"<font color='{'#000000' if bw else col}'><b>[{escape(tag)}]</b></font> " for tag, col in tags)
            txt = escape(b["text"])
            if b.get("style") == "heading":
                txt = f"<b>{txt}</b>"
            elif b.get("style") == "direction":
                txt = f"<i>{txt}</i>"
            story.append(Paragraph(tag_html + txt, body))
    SimpleDocTemplate(buf, pagesize=size, topMargin=16 * mm, bottomMargin=14 * mm, leftMargin=15 * mm, rightMargin=15 * mm,
                      title=title).build(story, onFirstPage=deco, onLaterPages=deco)
    return buf.getvalue()


def _key(password: str, salt: bytes) -> bytes:
    kdf = PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=390000)
    return base64.urlsafe_b64encode(kdf.derive(password.encode()))


def build_package(snap, include_files=True, password=None):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("project.json", json.dumps({"format": "pwl-ssm", "schema_version": SCHEMA_VERSION, **snap}, ensure_ascii=False, indent=1))
        if include_files:
            shas = {s["sha256"] for s in snap["scripts"]}
            for m in snap.get("marks", []):
                for v in (m.get("fields") or {}).values():
                    if isinstance(v, dict) and len(str(v.get("sha256", ""))) == 64:
                        shas.add(v["sha256"])
            for sha in shas:
                p = FILES_DIR / sha
                if p.exists():
                    z.write(p, f"files/{sha}")
    data = buf.getvalue()
    if password:
        salt = os.urandom(16)
        data = b"PWLSSMENC1" + salt + Fernet(_key(password, salt)).encrypt(data)
    return data


def read_package(data: bytes, password=None):
    if data.startswith(b"PWLSSMENC1"):
        if not password:
            fail("ERR_0x1006")
        salt = data[10:26]
        try:
            data = Fernet(_key(password, salt)).decrypt(data[26:])
        except InvalidToken:
            fail("ERR_0x1006")
    z = zipfile.ZipFile(io.BytesIO(data))
    infos = z.infolist()
    if len(infos) > 20000 or sum(i.file_size for i in infos) > MAX_PACKAGE_BYTES:
        fail("ERR_0x100E", "package too large")
    files = {}
    for info in infos:
        name = info.filename
        if name == "files/":
            continue
        if name != "project.json" and not re.fullmatch(r"files/[0-9a-f]{64}", name):
            fail("ERR_0x100E", f"unexpected entry {name[:80]}")
        if name.startswith("files/"):
            blob = z.read(info)
            if hashlib.sha256(blob).hexdigest() != name[6:]:
                fail("ERR_0x100E", f"hash mismatch {name[6:18]}")
            files[name[6:]] = blob
    try:
        project = json.loads(z.read("project.json"))
    except (KeyError, ValueError):
        fail("ERR_0x100E", "project.json missing or invalid")
    if project.get("format") != "pwl-ssm":
        fail("ERR_0x100E", "not a PWL SSM package")
    if int(project.get("schema_version", 0)) > SCHEMA_VERSION:
        fail("ERR_0x100F", str(project.get("schema_version")))
    for s in project.get("scripts", []):
        if s.get("sha256") not in files and not (FILES_DIR / str(s.get("sha256"))).exists():
            fail("ERR_0x100E", f"missing source file for {s.get('name', '')[:60]}")
    return project, files


def annotations_svg(anns, page=1, surface="original", width=800, height=1131):
    """Vector export of annotations (per layer filter applied by caller); coordinates are the stored normalised values."""
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}">']
    ny = width if surface == "inline" else height
    for a in anns:
        if a.get("surface") != surface or (surface != "inline" and a.get("page", 1) != page):
            continue
        st = {"color": "#00E5FF", "opacity": 1, "width": 3, **(a.get("style") or {})}
        pts = [(x * width, y * ny) for x, y in a.get("points", [])]
        if not pts:
            continue
        common = f'stroke="{escape(str(st["color"]))}" stroke-width="{float(st["width"])}" fill="none" opacity="{float(st["opacity"])}"'
        (x0, y0), (x1, y1) = pts[0], pts[-1]
        tool = a.get("tool")
        if tool in ("pen", "highlight"):
            out.append(f'<polyline points="{" ".join(f"{x:.1f},{y:.1f}" for x, y in pts)}" {common}/>')
        elif tool in ("line", "underline", "arrow"):
            out.append(f'<line x1="{x0:.1f}" y1="{y0:.1f}" x2="{x1:.1f}" y2="{y1:.1f}" {common}/>')
        elif tool == "rect":
            out.append(f'<rect x="{min(x0, x1):.1f}" y="{min(y0, y1):.1f}" width="{abs(x1 - x0):.1f}" height="{abs(y1 - y0):.1f}" {common}/>')
        elif tool == "ellipse":
            out.append(f'<ellipse cx="{(x0 + x1) / 2:.1f}" cy="{(y0 + y1) / 2:.1f}" rx="{abs(x1 - x0) / 2:.1f}" ry="{abs(y1 - y0) / 2:.1f}" {common}/>')
        else:
            out.append(f'<text x="{x0:.1f}" y="{y0:.1f}" fill="{escape(str(st["color"]))}" font-size="{float(st.get("size", 18))}">{escape(a.get("text", ""))}</text>')
    out.append("</svg>")
    return "\n".join(out).encode("utf-8")
