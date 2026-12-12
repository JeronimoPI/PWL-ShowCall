import { MousePointer2, BookmarkPlus, PenLine, Highlighter, Underline, Minus, MoveUpRight, Square, Circle, Type, Star, Layers, Eye, EyeOff, Lock, Unlock } from "lucide-react";
import { Slider } from "@/components/ui/slider";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { useWs } from "@/pages/Workspace";
import { useSettings } from "@/lib/settings";
import { IconBtn } from "./TopBar";
import { ink } from "@/components/Brand";
import { InlineView } from "./InlineView";
import { OriginalView } from "./OriginalView";

const TOOLS = [
  ["select", MousePointer2, "Select"], ["mark", BookmarkPlus, "Place Mark"], ["pen", PenLine, "Pen"], ["highlight", Highlighter, "Highlight"],
  ["underline", Underline, "Underline"], ["line", Minus, "Line"], ["arrow", MoveUpRight, "Arrow"], ["rect", Square, "Rectangle"],
  ["ellipse", Circle, "Ellipse"], ["text", Type, "Text box"], ["symbol", Star, "Symbol"],
];
const COLORS = ["#00E5FF", "#FFB703", "#F43F5E", "#22C55E", "#A855F7", "#F8FAFC", "#0F172A"];
export const SYMBOLS = ["★", "⚠", "✕", "✓", "●", "▲", "◆", "→", "↺", "♪", "⚡", "☼"];
export const layerKey = (a) => (a.layer === "shared" ? `shared:${a.category_id || "all"}` : "personal");

function LayersPopover() {
  const ws = useWs();
  const { t } = ws;
  const keys = ["personal", ...ws.cats.map((c) => `shared:${c.id}`)];
  const label = (k) => (k === "personal" ? t("Personal") : `${t("Shared")} · ${ws.catMap[k.split(":")[1]]?.prefix || ""}`);
  const st = (k) => ws.layerState[k] || {};
  const set = (k, p) => ws.setLayerState({ ...ws.layerState, [k]: { ...st(k), ...p } });
  return (
    <Popover>
      <PopoverTrigger asChild><Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="layers-btn"><Layers className="mr-1.5 h-4 w-4" />{label(ws.activeLayer.layer === "shared" ? `shared:${ws.activeLayer.category_id}` : "personal")}</Button></PopoverTrigger>
      <PopoverContent className="w-72 p-2" data-testid="layers-popover">
        <p className="eyebrow px-2 pb-2">{t("Annotation layers")}</p>
        {keys.map((k) => (
          <div key={k} className={`flex items-center gap-2 rounded-sm px-2 py-1 text-sm ${(ws.activeLayer.layer === "shared" ? `shared:${ws.activeLayer.category_id}` : "personal") === k ? "bg-accent" : ""}`}>
            <button className="flex-1 text-left" data-testid={`layer-activate-${k}`} onClick={() => ws.setActiveLayer(k === "personal" ? { layer: "personal", category_id: null } : { layer: "shared", category_id: k.split(":")[1] })}>{label(k)}</button>
            <button aria-label={t("Show/hide")} data-testid={`layer-visibility-${k}`} onClick={() => set(k, { hidden: !st(k).hidden })}>{st(k).hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}</button>
            <button aria-label={t("Lock")} data-testid={`layer-lock-${k}`} onClick={() => set(k, { locked: !st(k).locked })}>{st(k).locked ? <Lock className="h-3.5 w-3.5 text-[hsl(var(--gold))]" /> : <Unlock className="h-3.5 w-3.5 opacity-50" />}</button>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function Toolbar() {
  const ws = useWs();
  const { t, annStyle, setAnnStyle } = ws;
  const s = useSettings();
  const ac = ws.catMap[ws.activeCat];
  const modulesOn = ws.production?.modules?.annotations !== false;
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b bg-card/40 px-2" data-testid="annotation-toolbar">
      {TOOLS.filter(([id]) => modulesOn || ["select", "mark"].includes(id)).map(([id, I, label]) => (
        <IconBtn key={id} tip={`${t(label)}${s.shortcuts[id] ? ` (${s.shortcuts[id]})` : ""}`} testid={`tool-${id}`} onClick={() => ws.setTool(id)}
          className={`h-8 w-8 p-0 ${ws.tool === id ? "bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : ""}`}><I className="h-4 w-4" /></IconBtn>
      ))}
      {ws.tool === "symbol" && (
        <Select value={annStyle.symbol || "★"} onValueChange={(v) => setAnnStyle({ ...annStyle, symbol: v })}>
          <SelectTrigger className="h-8 w-16" data-testid="symbol-select"><SelectValue /></SelectTrigger>
          <SelectContent>{SYMBOLS.map((x) => <SelectItem key={x} value={x}>{x}</SelectItem>)}</SelectContent>
        </Select>
      )}
      <div className="mx-1 h-6 w-px bg-border" />
      {COLORS.map((c) => (
        <button key={c} aria-label={c} data-testid={`color-${c.slice(1)}`} onClick={() => setAnnStyle({ ...annStyle, color: c })}
          className={`h-5 w-5 rounded-full border ${annStyle.color === c ? "ring-2 ring-primary ring-offset-1 ring-offset-background" : ""}`} style={{ background: c }} />
      ))}
      <div className="ml-2 flex w-24 items-center gap-1" title={t("Thickness")}><span className="font-mono text-[10px] text-muted-foreground">W</span><Slider data-testid="width-slider" min={1} max={16} step={1} value={[annStyle.width]} onValueChange={([v]) => setAnnStyle({ ...annStyle, width: v })} /></div>
      <div className="ml-2 flex w-24 items-center gap-1" title={t("Transparency")}><span className="font-mono text-[10px] text-muted-foreground">α</span><Slider data-testid="opacity-slider" min={0.1} max={1} step={0.05} value={[annStyle.opacity]} onValueChange={([v]) => setAnnStyle({ ...annStyle, opacity: v })} /></div>
      {modulesOn && <LayersPopover />}
      <div className="flex-1" />
      {ws.moving && <span className="eyebrow animate-pulse !text-[hsl(var(--gold))]" data-testid="moving-hint">{t("Click a new spot to move the Mark (Esc to cancel)")}</span>}
      {ws.tool === "mark" && !ws.moving && ac && <span className="truncate whitespace-nowrap text-xs text-muted-foreground" data-testid="mark-mode-hint">{t("Select text or click a spot to place")} <b style={{ color: ink(ac.color) }}>{ac.prefix}</b></span>}
    </div>
  );
}

export function CenterPanel() {
  const ws = useWs();
  const { t } = ws;
  const s = ws.script;
  const canOriginal = s && (s.format === "pdf" || s.format === "image");
  return (
    <section className="flex h-full min-w-0 flex-col" data-testid="center-panel">
      <Toolbar />
      <div className="scroll-thin relative min-h-0 flex-1 overflow-auto bg-background" id="script-scroller" data-testid="script-scroller">
        {!ws.sid && <div className="p-16 text-center text-muted-foreground" data-testid="no-script">{t("Import a script to start.")}</div>}
        {ws.sid && !s && <div className="p-16 text-center font-mono text-xs text-muted-foreground">…</div>}
        {s && (ws.view === "original" && canOriginal ? <OriginalView /> : <>
          {ws.view === "original" && <p className="mx-auto mt-4 max-w-xl rounded-sm border border-dashed px-3 py-2 text-center text-xs text-muted-foreground" data-testid="original-unavailable">{t("Original layout view is available for PDF and images. DOCX and TXT are shown in the inline view.")}</p>}
          {s.blocks.length === 0 ? <p className="mx-auto mt-10 max-w-md text-center text-sm text-muted-foreground" data-testid="no-text-layer">{t(s.note === "image_no_ocr" ? "This image has no text layer. Use the Original view to place Marks by clicking a spot." : "No text layer found. Use the Original view or enable OCR.")}</p> : <InlineView />}
        </>)}
      </div>
    </section>
  );
}
