import { useState } from "react";
import { Link } from "react-router-dom";
import { Undo2, Redo2, ZoomIn, ZoomOut, Maximize, ExternalLink, Upload, Download, Tags, SlidersHorizontal, Settings2, PanelLeft, PanelRight, PanelBottom, ChevronLeft, AArrowUp, AArrowDown, ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Logo } from "@/components/Brand";
import { useWs } from "@/pages/Workspace";
import { useSettings } from "@/lib/settings";
import { CategoriesDialog } from "./CategoriesDialog";
import { ImportDialog } from "./ImportDialog";
import { ExportDialog } from "./ExportDialog";
import { SettingsDialog } from "./SettingsDialog";
import { ProductionDialog } from "./ProductionDialog";

export const IconBtn = ({ tip, testid, children, ...p }) => (
  <Tooltip>
    <TooltipTrigger asChild><Button variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid={testid} aria-label={tip} {...p}>{children}</Button></TooltipTrigger>
    <TooltipContent>{tip}</TooltipContent>
  </Tooltip>
);

export function TopBar() {
  const ws = useWs();
  const { t, production, history, shown, setPanels } = ws;
  const s = useSettings();
  const [dlg, setDlg] = useState(null);
  const popOut = () => ws.sid && window.open(`${window.location.protocol === "file:" ? window.location.href.split("#")[0] + "#" : ""}/p/${ws.pid}/s/${ws.sid}?solo=1`, `ssm-${ws.sid}-${Date.now()}`, "width=1100,height=900");
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b bg-card/60 px-3 backdrop-blur" data-testid="top-bar">
      <Link to="/" data-testid="back-to-library" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /><Logo compact /></Link>
      <div className="mx-2 h-6 w-px bg-border" />
      <button data-testid="production-settings-btn" onClick={() => setDlg("production")} className="max-w-[220px] truncate text-sm font-semibold hover:text-primary">{production?.name || "…"}</button>
      {production?.sample && <span className="eyebrow !text-[hsl(var(--gold))]">{t("Sample")}</span>}
      <div className="mx-2 h-6 w-px bg-border" />
      <IconBtn tip={`${t("Undo")} ${history.undoLabel ? "· " + history.undoLabel : ""} (${s.shortcuts.undo})`} testid="undo-btn" disabled={!history.canUndo} onClick={ws.doUndo}><Undo2 className="h-4 w-4" /></IconBtn>
      <IconBtn tip={`${t("Redo")} ${history.redoLabel ? "· " + history.redoLabel : ""} (${s.shortcuts.redo})`} testid="redo-btn" disabled={!history.canRedo} onClick={ws.doRedo}><Redo2 className="h-4 w-4" /></IconBtn>
      <div className="mx-1 h-6 w-px bg-border" />
      <ToggleGroup type="single" size="sm" value={ws.view} onValueChange={(v) => v && ws.setView(v)}>
        <ToggleGroupItem value="inline" data-testid="view-inline" className="h-8 px-2.5 text-xs">{t("Inline")}</ToggleGroupItem>
        <ToggleGroupItem value="original" data-testid="view-original" className="h-8 px-2.5 text-xs">{t("Original")}</ToggleGroupItem>
      </ToggleGroup>
      <Select value={ws.display} onValueChange={ws.setDisplay}>
        <SelectTrigger className="h-8 w-[210px] text-xs" data-testid="display-mode-select"><SelectValue /></SelectTrigger>
        <SelectContent>
          {["auto", "inline", "margin", "highlight", "mixed"].map((m) => <SelectItem key={m} value={m}>{t(`display.${m}`)}</SelectItem>)}
        </SelectContent>
      </Select>
      <IconBtn tip={t("Zoom out")} testid="zoom-out-btn" onClick={() => s.set({ zoom: Math.max(0.5, +(s.zoom - 0.1).toFixed(2)) })}><ZoomOut className="h-4 w-4" /></IconBtn>
      <span className="w-10 text-center font-mono text-xs" data-testid="zoom-level">{Math.round(s.zoom * 100)}%</span>
      <IconBtn tip={t("Zoom in")} testid="zoom-in-btn" onClick={() => s.set({ zoom: Math.min(2.5, +(s.zoom + 0.1).toFixed(2)) })}><ZoomIn className="h-4 w-4" /></IconBtn>
      <IconBtn tip={t("Smaller text")} testid="font-down-btn" onClick={() => s.set({ fontSize: Math.max(11, s.fontSize - 1) })}><AArrowDown className="h-4 w-4" /></IconBtn>
      <IconBtn tip={t("Larger text")} testid="font-up-btn" onClick={() => s.set({ fontSize: Math.min(32, s.fontSize + 1) })}><AArrowUp className="h-4 w-4" /></IconBtn>
      <div className="flex-1" />
      <IconBtn tip={t("Toggle left panel")} testid="toggle-left" onClick={() => setPanels({ left: !shown.left })}><PanelLeft className={`h-4 w-4 ${shown.left ? "text-primary" : ""}`} /></IconBtn>
      <IconBtn tip={t("Toggle inspector")} testid="toggle-right" onClick={() => setPanels({ right: !shown.right })}><PanelRight className={`h-4 w-4 ${shown.right ? "text-primary" : ""}`} /></IconBtn>
      <IconBtn tip={t("Toggle show bar")} testid="toggle-bar" onClick={() => setPanels({ bar: !shown.bar })}><PanelBottom className={`h-4 w-4 ${shown.bar ? "text-primary" : ""}`} /></IconBtn>
      <IconBtn tip={t("Swap docked panels")} testid="dock-swap" onClick={() => setPanels({ swap: !shown.swap })}><ArrowLeftRight className={`h-4 w-4 ${shown.swap ? "text-primary" : ""}`} /></IconBtn>
      <IconBtn tip={t("Open script in new window")} testid="popout-btn" onClick={popOut}><ExternalLink className="h-4 w-4" /></IconBtn>
      <IconBtn tip={t("Fullscreen")} testid="fullscreen-btn" onClick={ws.fullscreen}><Maximize className="h-4 w-4" /></IconBtn>
      <div className="mx-1 h-6 w-px bg-border" />
      <Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="categories-btn" onClick={() => setDlg("categories")}><Tags className="mr-1.5 h-4 w-4" />{t("Categories")}</Button>
      <Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="import-btn" onClick={() => setDlg("import")}><Upload className="mr-1.5 h-4 w-4" />{t("Import")}</Button>
      <Button size="sm" className="h-8 text-xs" data-testid="export-btn" onClick={() => setDlg("export")}><Download className="mr-1.5 h-4 w-4" />{t("Export")}</Button>
      <IconBtn tip={t("Production settings")} testid="production-dialog-btn" onClick={() => setDlg("production")}><SlidersHorizontal className="h-4 w-4" /></IconBtn>
      <IconBtn tip={t("Settings")} testid="settings-btn" onClick={() => setDlg("settings")}><Settings2 className="h-4 w-4" /></IconBtn>
      <span data-testid="offline-status" title={t("Standalone · offline")} className="ml-1 h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px] shadow-emerald-500" />
      <CategoriesDialog open={dlg === "categories"} onOpenChange={(o) => setDlg(o ? "categories" : null)} />
      <ImportDialog open={dlg === "import"} onOpenChange={(o) => setDlg(o ? "import" : null)} />
      <ExportDialog open={dlg === "export"} onOpenChange={(o) => setDlg(o ? "export" : null)} />
      <SettingsDialog open={dlg === "settings"} onOpenChange={(o) => setDlg(o ? "settings" : null)} ws={ws} />
      <ProductionDialog open={dlg === "production"} onOpenChange={(o) => setDlg(o ? "production" : null)} />
    </header>
  );
}
