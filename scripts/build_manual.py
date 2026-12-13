"""Builds the new-user manual PDFs (NL + EN) from frontend/src/lib/manual.json — the same source as the in-app Help page.
Writes docs/manual/manual-{nl,en}.pdf and frontend/public/manual/ (PDFs + screenshots) so the app serves them offline.
Usage: python scripts/build_manual.py"""
import json
import shutil
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader
from reportlab.platypus import Image, KeepTogether, ListFlowable, ListItem, PageBreak, Paragraph, SimpleDocTemplate, Spacer

ROOT = Path(__file__).resolve().parents[1]
MANUAL = json.loads((ROOT / "frontend/src/lib/manual.json").read_text(encoding="utf-8"))
EVIDENCE = ROOT / "docs/evidence"
OUT_DOCS = ROOT / "docs/manual"
OUT_PUBLIC = ROOT / "frontend/public/manual"
ACCENT = colors.HexColor("#0891b2")
TOC_LABEL = {"nl": "Inhoud", "en": "Contents"}
TIP_LABEL = {"nl": "Tip", "en": "Tip"}

ss = getSampleStyleSheet()
H0 = ParagraphStyle("h0", parent=ss["Title"], fontSize=26, leading=30, alignment=0, spaceAfter=8)
H1 = ParagraphStyle("h1", parent=ss["Heading2"], fontSize=15, textColor=colors.HexColor("#111827"), spaceBefore=4, spaceAfter=6)
BODY = ParagraphStyle("b", parent=ss["Normal"], fontSize=10.5, leading=14.5)
TIP = ParagraphStyle("tip", parent=BODY, backColor=colors.HexColor("#ecfeff"), borderColor=ACCENT, borderWidth=0.8, borderPadding=6, spaceBefore=6, spaceAfter=6)


def image(name):
    f = EVIDENCE / name
    if not f.exists():
        return None
    w, h = ImageReader(str(f)).getSize()
    width = 170 * mm
    return Image(str(f), width=width, height=min(width * h / w, 110 * mm), kind="proportional")


def build(lang):
    m = MANUAL[lang]
    story = [Spacer(1, 40 * mm), Paragraph("PWL Show Script Manager", ParagraphStyle("e", parent=BODY, textColor=ACCENT, fontSize=11)), Paragraph(m["title"], H0),
             Paragraph(m["subtitle"], BODY), Spacer(1, 10 * mm), Paragraph(m["intro"], BODY), Spacer(1, 12 * mm), Paragraph(TOC_LABEL[lang], H1)]
    story.append(ListFlowable([ListItem(Paragraph(c["title"], BODY)) for c in m["chapters"]], bulletType="1"))
    story.append(PageBreak())
    for i, c in enumerate(m["chapters"], 1):
        head = Paragraph(f'<font color="#0891b2">{i:02d}</font>&nbsp;&nbsp;{c["title"]}', H1)
        steps = ListFlowable([ListItem(Paragraph(s, BODY), leftIndent=14) for s in c["steps"]], bulletType="1", bulletFontSize=9)
        block = [head, steps]
        if c.get("tip"):
            block.append(Paragraph(f'<b>{TIP_LABEL[lang]}:</b> {c["tip"]}', TIP))
        img = image(c["image"]) if c.get("image") else None
        if img:
            block += [Spacer(1, 3 * mm), img]
        story += [KeepTogether(block), Spacer(1, 8 * mm)]

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#6b7280"))
        canvas.drawString(18 * mm, 10 * mm, f'PWL Show Script Manager — {m["title"]}')
        canvas.drawRightString(192 * mm, 10 * mm, str(doc.page))
        canvas.restoreState()
    OUT_DOCS.mkdir(parents=True, exist_ok=True)
    out = OUT_DOCS / f"manual-{lang}.pdf"
    SimpleDocTemplate(str(out), pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=18 * mm, bottomMargin=18 * mm,
                      title=m["title"], author="PWL").build(story, onLaterPages=footer)
    return out


if __name__ == "__main__":
    (OUT_PUBLIC / "img").mkdir(parents=True, exist_ok=True)
    for lang in MANUAL:
        pdf = build(lang)
        shutil.copy(pdf, OUT_PUBLIC / pdf.name)
        print(pdf.relative_to(ROOT), pdf.stat().st_size // 1024, "KB")
    for c in {c["image"] for m in MANUAL.values() for c in m["chapters"] if c.get("image")}:
        if (EVIDENCE / c).exists():
            shutil.copy(EVIDENCE / c, OUT_PUBLIC / "img" / c)
        else:
            print("missing screenshot:", c)
