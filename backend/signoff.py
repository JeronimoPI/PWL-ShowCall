"""Pre-show sign-off sheet (F16 pre-show diagnostics → printable PDF for the stage manager to sign by hand). NL / EN.
The sheet carries the live diagnostics result plus a SHA-256 reference of it, so a signed paper copy can be matched to the run."""
import hashlib
import io
import json

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle, KeepTogether

from authz import resolve_principal
from core import audit, fail, get_or_404
import reliability

router = APIRouter(prefix="/api", dependencies=[Depends(resolve_principal)])

T = {
    "nl": {"title": "Pre-show aftekenblad", "sub": "Controle vóór de voorstelling — te ondertekenen door de stage manager", "production": "Productie",
           "performance": "Voorstelling / datum", "venue": "Locatie", "generated": "Gegenereerd", "host": "Host", "version": "Versie", "result": "Automatische uitslag",
           "ready": "KLAAR VOOR DE VOORSTELLING", "not_ready": "NIET KLAAR — los eerst de fouten op", "auto": "1. Automatische controles (host)",
           "manual": "2. Handmatige controles", "check": "Controle", "status": "Status", "detail": "Detail", "ok": "Gezien", "initials": "Paraaf", "remarks": "Opmerkingen",
           "notes": "3. Opmerkingen / afwijkingen", "sign": "4. Aftekenen", "role": "Rol", "name": "Naam", "signature": "Handtekening", "time": "Tijd",
           "sm": "Stage manager", "td": "Technisch verantwoordelijke", "go": "Voorstelling mag starten:", "yes": "Ja", "no": "Nee",
           "ref": "Referentie diagnose (SHA-256)", "page": "Pagina",
           "st": {"ok": "OK", "warn": "LET OP", "fail": "FOUT"},
           "keys": {"storage": "Opslag (lezen)", "disk": "Vrije schijfruimte", "backup": "Laatste back-up (integriteit)", "authority": "Outputautoriteit",
                    "replication": "Replicatie standby", "outputs": "Onbekende leveringen", "devices": "Output-apparaten", "show_lock": "Showvergrendeling",
                    "outputs_block": "Globale outputblokkade", "update": "Update-status", "clock": "Klok host"},
           "items": ["Intercom / push-to-talk getest met alle posten", "Cue-lichten en operatorschermen getest", "Juiste scriptversie geladen op alle posten",
                     "Standby-host gesynchroniseerd (indien gebruikt)", "Nooduitgangen vrij en noodprocedure doorgenomen", "Zaal vrijgegeven door front of house"]},
    "en": {"title": "Pre-show sign-off sheet", "sub": "Check before the performance — to be signed by the stage manager", "production": "Production",
           "performance": "Performance / date", "venue": "Venue", "generated": "Generated", "host": "Host", "version": "Version", "result": "Automatic result",
           "ready": "READY FOR SHOW", "not_ready": "NOT READY — resolve the failures first", "auto": "1. Automatic checks (host)",
           "manual": "2. Manual checks", "check": "Check", "status": "Status", "detail": "Detail", "ok": "Seen", "initials": "Initials", "remarks": "Remarks",
           "notes": "3. Remarks / deviations", "sign": "4. Sign-off", "role": "Role", "name": "Name", "signature": "Signature", "time": "Time",
           "sm": "Stage manager", "td": "Technical lead", "go": "Show may start:", "yes": "Yes", "no": "No",
           "ref": "Diagnostics reference (SHA-256)", "page": "Page",
           "st": {"ok": "OK", "warn": "WARNING", "fail": "FAIL"},
           "keys": {"storage": "Storage (read)", "disk": "Free disk space", "backup": "Latest backup (integrity)", "authority": "Output authority",
                    "replication": "Standby replication", "outputs": "Unknown deliveries", "devices": "Output devices", "show_lock": "Show lock",
                    "outputs_block": "Global output block", "update": "Update status", "clock": "Host clock"},
           "items": ["Intercom / push-to-talk tested with every position", "Cue lights and operator screens tested", "Correct script version loaded on every position",
                     "Standby host synchronised (if used)", "Emergency exits clear and emergency procedure briefed", "House cleared by front of house"]},
}
COL = {"ok": colors.HexColor("#15803d"), "warn": colors.HexColor("#b45309"), "fail": colors.HexColor("#b91c1c")}
GRID = colors.HexColor("#9ca3af")


NL_DETAIL = [("no backup yet", "nog geen back-up"), ("CORRUPT or missing", "BESCHADIGD of ontbrekend"), ("verified", "geverifieerd"),
             ("unknown deliveries to verify", "onbekende leveringen te controleren"), ("GB free", "GB vrij"), ("enabled", "ingeschakeld"),
             ("no show running", "geen voorstelling bezig"), ("show running", "voorstelling bezig"), ("global output block ON", "globale outputblokkade AAN"),
             ("not blocked", "niet geblokkeerd"), ("applies on next restart", "actief na volgende herstart"), ("staged", "klaargezet"), ("version", "versie"),
             ("last sync", "laatste sync"), ("never", "nooit"), ("read", "lezen")]


def _detail(text, lang):
    if lang == "nl":
        for a, b in NL_DETAIL:
            text = text.replace(a, b)
    return text


def _table(rows, widths, box_col=None, head=True, heights=None):
    t = Table(rows, colWidths=widths, repeatRows=1 if head else 0, rowHeights=heights)
    st = [("GRID", (0, 0), (-1, -1), 0.4, GRID), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("FONTSIZE", (0, 0), (-1, -1), 9),
          ("TOPPADDING", (0, 0), (-1, -1), 2.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.5)]
    if head:
        st += [("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#111827")), ("TEXTCOLOR", (0, 0), (-1, 0), colors.white), ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold")]
    if box_col is not None:
        for r in range(1 if head else 0, len(rows)):
            st.append(("BOX", (box_col, r), (box_col, r), 1.2, colors.black))
    t.setStyle(TableStyle(st))
    return t


def build_pdf(prod, diag, lang):
    L = T[lang]
    ss = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=ss["Title"], fontSize=18, alignment=0, spaceAfter=2)
    h2 = ParagraphStyle("h2", parent=ss["Heading3"], fontSize=11, spaceBefore=7, spaceAfter=3)
    small = ParagraphStyle("s", parent=ss["Normal"], fontSize=8.5, leading=10.5)
    ref = hashlib.sha256(json.dumps(diag, sort_keys=True).encode()).hexdigest()
    header = (prod.get("branding") or {}).get("export_header") or ""
    story = [Paragraph(L["title"], h1), Paragraph(L["sub"], small), Spacer(1, 6)]
    verdict = Paragraph(f'<b><font color="{"#15803d" if diag["ready"] else "#b91c1c"}">{L["ready"] if diag["ready"] else L["not_ready"]}</font></b>', small)
    meta = [[L["production"], Paragraph(f'<b>{prod["name"]}</b>' + (f" — {header}" if header else ""), small)], [L["performance"], ""], [L["venue"], ""],
            [L["generated"], diag["at"][:19].replace("T", " ") + " UTC"], [L["host"], f'{diag["node_id"][:12]} · {L["version"]} {reliability.APP_VERSION}'], [L["result"], verdict]]
    story.append(_table(meta, [45 * mm, 135 * mm], head=False))
    story.append(Paragraph(L["auto"], h2))
    rows = [["#", L["check"], L["status"], L["detail"], L["ok"], L["initials"]]]
    for i, c in enumerate(diag["checks"], 1):
        rows.append([str(i), L["keys"].get(c["key"], c["key"]), Paragraph(f'<b><font color="{COL[c["status"]].hexval().replace("0x", "#")}">{L["st"][c["status"]]}</font></b>', small),
                     Paragraph(_detail(str(c["detail"]), lang), small), "", ""])
    story.append(_table(rows, [8 * mm, 47 * mm, 20 * mm, 70 * mm, 15 * mm, 20 * mm], box_col=4))
    story.append(Paragraph(L["manual"], h2))
    rows = [["#", L["check"], L["ok"], L["initials"], L["remarks"]]] + [[str(i), Paragraph(x, small), "", "", ""] for i, x in enumerate(L["items"], 1)]
    story.append(_table(rows, [8 * mm, 85 * mm, 15 * mm, 20 * mm, 52 * mm], box_col=2))
    story.append(Paragraph(L["notes"], h2))
    story.append(_table([[""]] * 3, [180 * mm], head=False, heights=[7 * mm] * 3))
    sign = [[L["role"], L["name"], L["signature"], L["time"]], [L["sm"], "", "", ""], [L["td"], "", "", ""]]
    st = _table(sign, [45 * mm, 45 * mm, 60 * mm, 30 * mm], heights=[None, 12 * mm, 12 * mm])
    go = Paragraph(f'<b>{L["go"]}</b>&nbsp;&nbsp;&nbsp;[&nbsp;&nbsp;&nbsp;] {L["yes"]}&nbsp;&nbsp;&nbsp;&nbsp;[&nbsp;&nbsp;&nbsp;] {L["no"]}', ss["Normal"])
    story.append(KeepTogether([Paragraph(L["sign"], h2), st, Spacer(1, 6), go]))

    def footer(canvas, doc):
        canvas.saveState()
        canvas.setFont("Helvetica", 7.5)
        canvas.setFillColor(colors.HexColor("#6b7280"))
        canvas.drawString(15 * mm, 9 * mm, f'{L["ref"]}: {ref}')
        canvas.drawRightString(195 * mm, 9 * mm, f'{L["page"]} {doc.page}')
        canvas.restoreState()
    buf = io.BytesIO()
    SimpleDocTemplate(buf, pagesize=A4, topMargin=14 * mm, bottomMargin=16 * mm, leftMargin=15 * mm, rightMargin=15 * mm,
                      title=f'{L["title"]} — {prod["name"]}').build(story, onFirstPage=footer, onLaterPages=footer)
    return buf.getvalue(), ref


@router.get("/productions/{pid}/diagnostics/signoff.pdf")
async def signoff_pdf(pid: str, lang: str = "nl"):
    if lang not in T:
        fail("ERR_0x1005", "lang")
    diag = await reliability.diagnostics(pid)
    prod = await get_or_404("productions", pid)
    pdf, ref = build_pdf(prod, diag, lang)
    await audit(pid, "export", "signoff", pid, f"{'ready' if diag['ready'] else 'not ready'} {ref[:12]}")
    name = "".join(ch if ch.isalnum() else "-" for ch in prod["name"])[:40]
    return Response(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="preshow-signoff-{name}-{diag["at"][:10]}.pdf"',
                                                                 "X-SSM-Diagnostics-Ref": ref, "Access-Control-Expose-Headers": "X-SSM-Diagnostics-Ref"})
