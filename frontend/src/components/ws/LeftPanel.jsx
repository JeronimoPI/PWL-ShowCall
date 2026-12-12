import { useMemo, useRef, useState } from "react";
import { Eye, EyeOff, FilePlus2, FileText, Image as ImageIcon, ShieldCheck, Trash2, Search, Lock, CircleDashed } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { CategoryBadge, CategoryIcon, ink } from "@/components/Brand";
import { http, notifyError } from "@/lib/api";
import { useWs } from "@/pages/Workspace";
import { IconBtn } from "./TopBar";

function ScriptsSection() {
  const ws = useWs();
  const { t } = ws;
  const fileRef = useRef(null);
  const [ocr, setOcr] = useState(false);
  const [busy, setBusy] = useState(false);
  const upload = async (files) => {
    setBusy(true);
    for (const f of files) {
      const fd = new FormData();
      fd.append("file", f);
      fd.append("ocr", ocr);
      try {
        const r = await http.post(`/productions/${ws.pid}/scripts`, fd);
        toast.success(`${f.name} · SHA-256 ${r.data.sha256.slice(0, 12)}…`);
        ws.setSid(r.data.id);
      } catch (e) { notifyError(e, t); }
    }
    setBusy(false);
    ws.reload.loadScripts();
  };
  const verify = async (s) => {
    const r = await http.get(`/scripts/${s.id}/verify`);
    r.data.unchanged ? toast.success(t("Fingerprint verified: source unchanged")) : toast.error(`ERR_0x1010 · ${t("Fingerprint mismatch")}`);
  };
  const del = async (s) => {
    if (!window.confirm(t("Remove this script and its Marks? A restore point is created first."))) return;
    try { await http.delete(`/scripts/${s.id}`); ws.reload.loadScripts(); ws.reload.loadMarks(); if (ws.sid === s.id) ws.setSid(null); } catch (e) { notifyError(e, t); }
  };
  return (
    <section className="border-b p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="eyebrow">{t("Scripts & plans")}</span>
        <IconBtn tip={t("Import script, plan or image")} testid="upload-script-btn" disabled={busy} onClick={() => fileRef.current.click()}><FilePlus2 className="h-4 w-4" /></IconBtn>
        <input ref={fileRef} type="file" hidden multiple data-testid="upload-script-input" accept=".pdf,.docx,.txt,.md,.png,.jpg,.jpeg,.webp,.tif,.tiff" onChange={(e) => { upload([...e.target.files]); e.target.value = ""; }} />
      </div>
      <div className="scroll-thin max-h-32 space-y-0.5 overflow-y-auto">
        {ws.scripts.map((s) => (
          <div key={s.id} data-testid={`script-item-${s.id}`} className={`group flex items-center gap-2 rounded-sm px-2 py-1.5 text-sm ${s.id === ws.sid ? "bg-accent text-foreground" : "text-muted-foreground hover:bg-accent/50"}`}>
            <button className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => ws.setSid(s.id)} data-testid={`open-script-${s.id}`}>
              {s.format === "image" ? <ImageIcon className="h-3.5 w-3.5 shrink-0" /> : <FileText className="h-3.5 w-3.5 shrink-0" />}
              <span className="truncate">{s.name}</span>
              <span className="font-mono text-[10px] uppercase opacity-60">{s.format}</span>
            </button>
            <button title={`SHA-256 ${s.sha256}`} data-testid={`verify-script-${s.id}`} onClick={() => verify(s)} className="opacity-0 group-hover:opacity-100"><ShieldCheck className="h-3.5 w-3.5 text-emerald-500" /></button>
            <button data-testid={`delete-script-${s.id}`} onClick={() => del(s)} className="opacity-0 group-hover:opacity-100"><Trash2 className="h-3.5 w-3.5 text-destructive" /></button>
          </div>
        ))}
        {ws.scripts.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">{t("No scripts yet. Import a PDF, DOCX, TXT or image.")}</p>}
      </div>
      <div className="mt-2 flex items-center gap-2 px-1">
        <Switch id="ocr" checked={ocr} onCheckedChange={setOcr} data-testid="ocr-toggle" />
        <Label htmlFor="ocr" className="text-xs text-muted-foreground">{t("OCR for scans (offline)")}</Label>
      </div>
    </section>
  );
}

function CategoryTree() {
  const ws = useWs();
  const { t } = ws;
  const counts = useMemo(() => ws.marks.reduce((a, m) => ({ ...a, [m.category_id]: (a[m.category_id] || 0) + 1 }), {}), [ws.marks]);
  const toggle = (id) => ws.setHidden((h) => { const n = new Set(h); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <section className="border-b p-3">
      <div className="mb-2 flex items-center justify-between"><span className="eyebrow">{t("Categories")}</span><span className="font-mono text-[10px] text-muted-foreground">{t("click = active")}</span></div>
      <div className="space-y-0.5" role="radiogroup" aria-label={t("Active category")}>
        {ws.cats.map((c) => (
          <div key={c.id} className={`flex items-center gap-2 rounded-sm px-2 py-1 ${ws.activeCat === c.id ? "bg-accent ring-1 ring-inset" : "hover:bg-accent/50"}`} style={ws.activeCat === c.id ? { "--tw-ring-color": `${c.color}88` } : undefined}>
            <button role="radio" aria-checked={ws.activeCat === c.id} data-testid={`category-${c.prefix}`} onClick={() => ws.setActiveCat(c.id)} className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm">
              <CategoryIcon name={c.icon} className="h-3.5 w-3.5 shrink-0" style={{ color: ink(c.color) }} />
              <span className="w-10 font-mono text-[11px] font-semibold" style={{ color: ink(c.color) }}>{c.prefix}</span>
              <span className={`truncate ${ws.hidden.has(c.id) ? "line-through opacity-50" : ""}`}>{t(c.name)}</span>
            </button>
            <span className="font-mono text-[10px] text-muted-foreground">{counts[c.id] || 0}</span>
            <button aria-label={t("Show/hide")} data-testid={`category-visibility-${c.prefix}`} onClick={() => toggle(c.id)} className="text-muted-foreground hover:text-foreground">
              {ws.hidden.has(c.id) ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

function MarksList() {
  const ws = useWs();
  const { t } = ws;
  const q = ws.search.trim().toLowerCase();
  const marks = useMemo(() => {
    const list = ws.visibleMarks.filter((m) => !q || [m.display, m.title, m.description, m.external_ref, m.anchor?.quote, ...Object.values(m.fields || {})].join(" ").toLowerCase().includes(q));
    return [...list].sort((a, b) => (a.script_id === ws.sid ? 0 : 1) - (b.script_id === ws.sid ? 0 : 1) || a.sort_key - b.sort_key);
  }, [ws.visibleMarks, q, ws.sid]);
  const textHits = useMemo(() => (q.length < 2 || !ws.script ? [] : ws.script.blocks.filter((b) => b.text.toLowerCase().includes(q)).slice(0, 50)), [q, ws.script]);
  const scriptName = (id) => ws.scripts.find((s) => s.id === id)?.name;
  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className="p-3 pb-2">
        <div className="relative">
          <Search className="absolute left-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input ref={ws.searchRef} data-testid="search-input" value={ws.search} onChange={(e) => ws.setSearch(e.target.value)} placeholder={t("Search text and Marks…")} className="h-8 pl-7 text-sm" />
        </div>
        <div className="mt-2 flex justify-between"><span className="eyebrow">{t("Marks")}</span><span className="font-mono text-[10px] text-muted-foreground" data-testid="marks-count">{marks.length}</span></div>
      </div>
      <ScrollArea className="min-h-0 flex-1 px-2 pb-3">
        {textHits.length > 0 && (
          <div className="mb-2 border-b pb-2" data-testid="text-hits">
            <p className="eyebrow px-1 pb-1">{t("Text")} · {textHits.length}</p>
            {textHits.map((b) => (
              <button key={b.id} data-testid={`text-hit-${b.id}`} onClick={() => { ws.setView("inline"); document.getElementById(`blk-${b.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }); }}
                className="block w-full truncate rounded-sm px-2 py-1 text-left font-script text-xs text-muted-foreground hover:bg-accent">p{b.page} · {b.text}</button>
            ))}
          </div>
        )}
        {marks.map((m) => {
          const c = ws.catMap[m.category_id];
          const sel = ws.selectedMark?.id === m.id;
          return (
            <button key={m.id} data-testid={`mark-row-${m.id}`} onClick={() => ws.jumpTo(m)}
              className={`mb-0.5 flex w-full items-start gap-2 rounded-sm border-l-2 px-2 py-1.5 text-left transition-colors ${sel ? "bg-accent" : "hover:bg-accent/50"}`} style={{ borderLeftColor: c?.color }}>
              <CategoryBadge cat={c} label={m.display} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm">{m.title || <span className="italic text-muted-foreground">{t("untitled")}</span>}</span>
                <span className="block truncate text-[11px] text-muted-foreground">
                  {m.anchor?.type === "unplaced" ? <><CircleDashed className="mr-1 inline h-3 w-3" />{t("not placed")}</> : (m.anchor?.quote ? `“${m.anchor.quote}”` : `p${m.anchor?.page || 1}`)}
                  {m.script_id !== ws.sid && m.script_id ? ` · ${scriptName(m.script_id) || ""}` : ""}
                </span>
              </span>
              {m.locked && <Lock className="mt-1 h-3 w-3 text-muted-foreground" />}
            </button>
          );
        })}
        {marks.length === 0 && <p className="px-2 py-4 text-xs text-muted-foreground">{t("No Marks. Pick a category, then select text or click a spot in the script.")}</p>}
      </ScrollArea>
    </section>
  );
}

export function LeftPanel() {
  return (
    <aside className="flex h-full flex-col border-r bg-card/40" data-testid="left-panel">
      <div className="max-h-[48%] shrink-0 overflow-y-auto scroll-thin"><ScriptsSection /><CategoryTree /></div>
      <MarksList />
    </aside>
  );
}
