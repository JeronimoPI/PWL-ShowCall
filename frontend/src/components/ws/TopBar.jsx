import { useState } from "react";
import { Link } from "react-router-dom";
import { Undo2, Redo2, ZoomIn, ZoomOut, Maximize, ExternalLink, Upload, Download, Tags, SlidersHorizontal, Settings2, PanelLeft, PanelRight, PanelBottom, ChevronLeft, AArrowUp, AArrowDown, ArrowLeftRight, Users, GitBranch, Lock, CalendarClock, Radio, MessagesSquare, Sparkles, Palette, Eye, ShieldCheck, HelpCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Logo } from "@/components/Brand";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useBranding } from "@/hooks/useBranding";
import { useWs } from "@/pages/Workspace";
import { useSettings } from "@/lib/settings";
import { CategoriesDialog } from "./CategoriesDialog";
import { ImportDialog } from "./ImportDialog";
import { ExportDialog } from "./ExportDialog";
import { SettingsDialog } from "./SettingsDialog";
import { ProductionDialog } from "./ProductionDialog";
import { CollabDialog } from "./CollabDialog";
import { VersionsDialog } from "./VersionsDialog";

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
  const { branding } = useBranding(ws.pid);
  const [dlg, setDlg] = useState(null);
  const reviewCount = ws.marks.filter((m) => m.script_id === ws.sid && m.anchor_review).length;
  const popOut = () => ws.sid && window.open(`${window.location.protocol === "file:" ? window.location.href.split("#")[0] + "#" : ""}/p/${ws.pid}/s/${ws.sid}?solo=1`, `ssm-${ws.sid}-${Date.now()}`, "width=1100,height=900");
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 overflow-x-auto overflow-y-hidden border-b bg-card/60 px-3 backdrop-blur [&>*]:shrink-0" data-testid="top-bar">
      <Link to="/" data-testid="back-to-library" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /><Logo compact /></Link>
      {branding?.logoUrl && <img src={branding.logoUrl} alt="" data-testid="production-logo" className="h-7 max-w-[120px] object-contain" />}
      <div className="mx-2 h-6 w-px bg-border" />
      <button data-testid="production-settings-btn" onClick={() => setDlg("production")} className="min-w-[60px] max-w-[260px] flex-1 !shrink text-left truncate text-sm font-semibold hover:text-primary">{production?.name || "…"}</button>
      {production?.sample && <span className="eyebrow hidden !text-[hsl(var(--gold))] 2xl:inline">{t("Sample")}</span>}
      <div className="mx-2 h-6 w-px bg-border" />
      <IconBtn tip={`${t("Undo")} ${history.undoLabel ? "· " + history.undoLabel : ""} (${s.shortcuts.undo})`} testid="undo-btn" disabled={!history.canUndo} onClick={ws.doUndo}><Undo2 className="h-4 w-4" /></IconBtn>
      <IconBtn tip={`${t("Redo")} ${history.redoLabel ? "· " + history.redoLabel : ""} (${s.shortcuts.redo})`} testid="redo-btn" disabled={!history.canRedo} onClick={ws.doRedo}><Redo2 className="h-4 w-4" /></IconBtn>
      <div className="mx-1 h-6 w-px bg-border" />
      <ToggleGroup type="single" size="sm" value={ws.view} onValueChange={(v) => v && ws.setView(v)}>
        <ToggleGroupItem value="inline" data-testid="view-inline" className="h-8 whitespace-nowrap px-2.5 text-xs">{t("Inline")}</ToggleGroupItem>
        <ToggleGroupItem value="original" data-testid="view-original" className="h-8 whitespace-nowrap px-2.5 text-xs">{t("Original")}</ToggleGroupItem>
      </ToggleGroup>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="view-menu-btn" title={t("View")}><Eye className="h-4 w-4 min-[2200px]:mr-1.5" /><span className="hidden min-[2200px]:inline">{t("View")}</span><span className="ml-1 font-mono text-[10px] text-muted-foreground" data-testid="zoom-level">{Math.round(s.zoom * 100)}%</span></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-64" data-testid="view-menu">
          <DropdownMenuLabel className="text-xs">{t("Mark display")}</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={ws.display} onValueChange={ws.setDisplay}>
            {["auto", "inline", "margin", "highlight", "mixed"].map((m) => <DropdownMenuRadioItem key={m} value={m} className="text-xs" data-testid={`display-mode-${m}`}>{t(`display.${m}`)}</DropdownMenuRadioItem>)}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <div className="flex items-center justify-between px-2 py-1">
            <IconBtn tip={t("Zoom out")} testid="zoom-out-btn" onClick={() => s.set({ zoom: Math.max(0.5, +(s.zoom - 0.1).toFixed(2)) })}><ZoomOut className="h-4 w-4" /></IconBtn>
            <IconBtn tip={t("Zoom in")} testid="zoom-in-btn" onClick={() => s.set({ zoom: Math.min(2.5, +(s.zoom + 0.1).toFixed(2)) })}><ZoomIn className="h-4 w-4" /></IconBtn>
            <IconBtn tip={t("Smaller text")} testid="font-down-btn" onClick={() => s.set({ fontSize: Math.max(11, s.fontSize - 1) })}><AArrowDown className="h-4 w-4" /></IconBtn>
            <IconBtn tip={t("Larger text")} testid="font-up-btn" onClick={() => s.set({ fontSize: Math.min(32, s.fontSize + 1) })}><AArrowUp className="h-4 w-4" /></IconBtn>
          </div>
          <DropdownMenuSeparator />
          <div className="flex items-center justify-between px-2 py-1">
            <IconBtn tip={t("Toggle left panel")} testid="toggle-left" onClick={() => setPanels({ left: !shown.left })}><PanelLeft className={`h-4 w-4 ${shown.left ? "text-primary" : ""}`} /></IconBtn>
            <IconBtn tip={t("Toggle inspector")} testid="toggle-right" onClick={() => setPanels({ right: !shown.right })}><PanelRight className={`h-4 w-4 ${shown.right ? "text-primary" : ""}`} /></IconBtn>
            <IconBtn tip={t("Toggle show bar")} testid="toggle-bar" onClick={() => setPanels({ bar: !shown.bar })}><PanelBottom className={`h-4 w-4 ${shown.bar ? "text-primary" : ""}`} /></IconBtn>
            <IconBtn tip={t("Swap docked panels")} testid="dock-swap" onClick={() => setPanels({ swap: !shown.swap })}><ArrowLeftRight className={`h-4 w-4 ${shown.swap ? "text-primary" : ""}`} /></IconBtn>
            <IconBtn tip={t("Open script in new window")} testid="popout-btn" onClick={popOut}><ExternalLink className="h-4 w-4" /></IconBtn>
            <IconBtn tip={t("Fullscreen")} testid="fullscreen-btn" onClick={ws.fullscreen}><Maximize className="h-4 w-4" /></IconBtn>
          </div>
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="mx-1 h-6 w-px bg-border" />
      <Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="categories-btn" title={t("Categories")} onClick={() => setDlg("categories")}><Tags className="h-4 w-4 min-[2200px]:mr-1.5" /><span className="hidden min-[2200px]:inline">{t("Categories")}</span></Button>
      <Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="import-btn" title={t("Import")} onClick={() => setDlg("import")}><Upload className="h-4 w-4 min-[2200px]:mr-1.5" /><span className="hidden min-[2200px]:inline">{t("Import")}</span></Button>
      <Button size="sm" className="h-8 text-xs" data-testid="export-btn" title={t("Export")} onClick={() => setDlg("export")}><Download className="h-4 w-4 min-[2200px]:mr-1.5" /><span className="hidden min-[2200px]:inline">{t("Export")}</span></Button>
      <Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="versions-btn" disabled={!ws.sid} onClick={() => setDlg("versions")}>
        {ws.script?.show_locked ? <Lock className="mr-1.5 h-4 w-4 text-destructive" /> : <GitBranch className="h-4 w-4 min-[2200px]:mr-1.5" />}<span className="hidden min-[2200px]:inline">{t("Versions")}</span>
        <span className="ml-1 font-mono text-[10px] text-muted-foreground" data-testid="script-version-label">v{ws.script?.version || 1}</span>
        {reviewCount > 0 && <span data-testid="review-badge" className="ml-1.5 rounded bg-[hsl(var(--gold))] px-1 font-mono text-[10px] text-black">{reviewCount}</span>}
      </Button>
      <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid="plan-btn"><Link to={`/p/${ws.pid}/plan`} title={t("Planning")} aria-label={t("Planning")}><CalendarClock className="h-4 w-4" /></Link></Button>
      <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid="intercom-btn"><Link to={`/p/${ws.pid}/intercom`} title={t("Intercom")} aria-label={t("Intercom")}><MessagesSquare className="h-4 w-4" /></Link></Button>
      <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid="ai-btn"><Link to={`/p/${ws.pid}/ai`} title={t("AI")} aria-label={t("AI")}><Sparkles className="h-4 w-4" /></Link></Button>
      <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid="brand-btn"><Link to={`/p/${ws.pid}/brand`} title={t("Language & branding")} aria-label={t("Language & branding")}><Palette className="h-4 w-4" /></Link></Button>
      <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid="reliability-btn"><Link to={`/p/${ws.pid}/reliability`} title={t("Reliability")} aria-label={t("Reliability")}><ShieldCheck className="h-4 w-4" /></Link></Button>
      <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid="help-btn"><Link to="/help" title={t("Help")} aria-label={t("Help")}><HelpCircle className="h-4 w-4" /></Link></Button>
      <Button asChild variant="ghost" size="sm" className="h-8 w-8 p-0" data-testid="live-btn"><Link to={`/p/${ws.pid}/live`} title={t("Live")} aria-label={t("Live")}><Radio className="h-4 w-4" /></Link></Button>
      <Button variant="ghost" size="sm" className="h-8 text-xs" data-testid="collab-btn" title={t("Team")} onClick={() => setDlg("collab")}><Users className="h-4 w-4 min-[2200px]:mr-1.5" /><span className="hidden min-[2200px]:inline">{t("Team")}</span></Button>
      <IconBtn tip={t("Production settings")} testid="production-dialog-btn" onClick={() => setDlg("production")}><SlidersHorizontal className="h-4 w-4" /></IconBtn>
      <IconBtn tip={t("Settings")} testid="settings-btn" onClick={() => setDlg("settings")}><Settings2 className="h-4 w-4" /></IconBtn>
      <span data-testid="offline-status" data-state={ws.live?.state} title={ws.live?.state === "live" ? t("Host connected · live changes on") : t("Host not reachable — showing last loaded data")}
        className={`ml-1 h-2 w-2 rounded-full shadow-[0_0_8px] ${ws.live?.state === "live" ? "bg-emerald-500 shadow-emerald-500" : "bg-[hsl(var(--gold))] shadow-[hsl(var(--gold))]"}`} />
      <span data-testid="live-status" className="sr-only font-mono min-[1440px]:not-sr-only text-[10px] uppercase tracking-wider text-muted-foreground">{ws.live?.state === "live" ? t("Live") : t("Offline")}</span>
      <CategoriesDialog open={dlg === "categories"} onOpenChange={(o) => setDlg(o ? "categories" : null)} />
      <ImportDialog open={dlg === "import"} onOpenChange={(o) => setDlg(o ? "import" : null)} />
      <ExportDialog open={dlg === "export"} onOpenChange={(o) => setDlg(o ? "export" : null)} />
      <SettingsDialog open={dlg === "settings"} onOpenChange={(o) => setDlg(o ? "settings" : null)} ws={ws} />
      <CollabDialog open={dlg === "collab"} onOpenChange={(o) => setDlg(o ? "collab" : null)} />
      <VersionsDialog open={dlg === "versions"} onOpenChange={(o) => setDlg(o ? "versions" : null)} />
      <ProductionDialog open={dlg === "production"} onOpenChange={(o) => setDlg(o ? "production" : null)} />
    </header>
  );
}
