import { useEffect, useRef, useState } from "react";
import { Download, Upload, Trash2, Check } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSettings, useT, comboOf, DEFAULT_SHORTCUTS } from "@/lib/settings";
import { LANGS } from "@/lib/i18n";

const ROLES = ["lighting", "video", "audio", "sfx", "motion", "deco", "stage_management", "production"];

function ShortcutRow({ k, value, onSet, t }) {
  const [rec, setRec] = useState(false);
  return (
    <div className="flex items-center justify-between border-b py-1.5 text-sm">
      <span>{t(`action.${k}`)}</span>
      <button data-testid={`shortcut-${k}`} className={`min-w-[110px] rounded-sm border px-2 py-0.5 font-mono text-xs ${rec ? "border-primary text-primary" : ""}`}
        onClick={() => setRec(true)} onBlur={() => setRec(false)}
        onKeyDown={(e) => { if (!rec) return; e.preventDefault(); const c = comboOf(e); if (c && !["mod", "shift", "alt"].includes(c)) { onSet(c); setRec(false); } }}>
        {rec ? t("press keys…") : value}
      </button>
    </div>
  );
}

function LayoutPresets({ ws, t }) {
  const s = useSettings();
  const [name, setName] = useState("");
  const fileRef = useRef(null);
  const capture = () => ({ name, role: s.role, panels: ws.shown, sizes: ws.panelGroup.current?.getLayout?.() || null, view: ws.view, display: ws.display, fontSize: s.fontSize, zoom: s.zoom });
  const save = () => { if (!name.trim()) return; s.set((p) => ({ layoutPresets: [...p.layoutPresets.filter((x) => x.name !== name), capture()] })); setName(""); toast.success(t("Layout saved")); };
  const apply = (p) => {
    ws.setPanels(p.panels);
    ws.setView(p.view);
    ws.setDisplay(p.display);
    s.set({ fontSize: p.fontSize, zoom: p.zoom });
    if (p.sizes) setTimeout(() => { try { ws.panelGroup.current?.setLayout(p.sizes); } catch { /* panel count changed */ } }, 80);
    toast.success(`${t("Layout applied")}: ${p.name}`);
  };
  const exportJson = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ format: "pwl-ssm-layouts", presets: s.layoutPresets }, null, 1)], { type: "application/json" }));
    a.download = "pwl-ssm-layouts.json";
    a.click();
  };
  const importJson = async (f) => {
    try {
      const d = JSON.parse(await f.text());
      if (d.format !== "pwl-ssm-layouts") throw new Error();
      s.set((p) => ({ layoutPresets: [...p.layoutPresets.filter((x) => !d.presets.some((y) => y.name === x.name)), ...d.presets] }));
      toast.success(`${d.presets.length} ${t("layouts imported")}`);
    } catch { toast.error(`ERR_0x100C · ${t("Could not parse import file")}`); }
  };
  return (
    <div className="space-y-3" data-testid="layout-presets">
      {!ws && <p className="text-sm text-muted-foreground">{t("Open a production to save the current workspace layout.")}</p>}
      {ws && <div className="flex gap-2"><Input data-testid="layout-name" placeholder={t("Preset name")} value={name} onChange={(e) => setName(e.target.value)} className="h-8" /><Button size="sm" data-testid="layout-save" onClick={save}>{t("Save current layout")}</Button></div>}
      {s.layoutPresets.map((p) => (
        <div key={p.name} className="flex items-center gap-2 border-b py-1.5 text-sm" data-testid={`layout-preset-${p.name}`}>
          <span className="flex-1">{p.name}</span><span className="eyebrow">{t(`role.${p.role}`)}</span>
          {ws && <Button size="sm" variant="outline" data-testid={`layout-apply-${p.name}`} onClick={() => apply(p)}><Check className="h-3.5 w-3.5" /></Button>}
          <Button size="sm" variant="ghost" onClick={() => s.set((x) => ({ layoutPresets: x.layoutPresets.filter((y) => y.name !== p.name) }))}><Trash2 className="h-3.5 w-3.5" /></Button>
        </div>
      ))}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" data-testid="layout-export" onClick={exportJson}><Download className="mr-1.5 h-3.5 w-3.5" />{t("Export")}</Button>
        <Button size="sm" variant="outline" data-testid="layout-import" onClick={() => fileRef.current.click()}><Upload className="mr-1.5 h-3.5 w-3.5" />{t("Import")}</Button>
        <input ref={fileRef} type="file" hidden accept=".json" onChange={(e) => e.target.files[0] && importJson(e.target.files[0])} />
      </div>
      <p className="text-[11px] text-muted-foreground">{t("Panels can be resized by dragging. Use the pop-out button to open more script windows (each with its own filters) on other monitors. In the desktop app, windows return to the main screen when a monitor is unplugged.")}</p>
    </div>
  );
}

export function SettingsDialog({ open, onOpenChange, ws }) {
  const t = useT();
  const s = useSettings();
  const [tab, setTab] = useState("general");
  useEffect(() => { if (open) setTab("general"); }, [open]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" data-testid="settings-dialog">
        <DialogHeader><DialogTitle>{t("Settings")}</DialogTitle></DialogHeader>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList><TabsTrigger value="general" data-testid="settings-tab-general">{t("General")}</TabsTrigger><TabsTrigger value="shortcuts" data-testid="settings-tab-shortcuts">{t("Shortcuts")}</TabsTrigger><TabsTrigger value="layouts" data-testid="settings-tab-layouts">{t("Layouts")}</TabsTrigger></TabsList>
          <TabsContent value="general" className="grid grid-cols-2 gap-4">
            <div><Label>{t("Language")}</Label>
              <Select value={s.lang} onValueChange={(v) => s.set({ lang: v })}><SelectTrigger data-testid="settings-language"><SelectValue /></SelectTrigger>
                <SelectContent>{LANGS.map(([code, label, ready]) => <SelectItem key={code} value={code}>{label}{ready === "draft" ? ` — ${t("machine translation, review pending")}` : !ready ? ` — ${t("prepared")}` : ""}</SelectItem>)}</SelectContent></Select></div>
            <div><Label>{t("Theme")}</Label>
              <Select value={s.theme} onValueChange={(v) => s.set({ theme: v })}><SelectTrigger data-testid="settings-theme"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="dark">{t("Dark (show)")}</SelectItem><SelectItem value="light">{t("Light (rehearsal room)")}</SelectItem></SelectContent></Select></div>
            <div><Label>{t("Script font size")}</Label><Input data-testid="settings-font-size" type="number" min={11} max={32} value={s.fontSize} onChange={(e) => s.set({ fontSize: Number(e.target.value) })} /></div>
            <div><Label>{t("Role")}</Label>
              <Select value={s.role} onValueChange={(v) => s.set({ role: v })}><SelectTrigger data-testid="settings-role"><SelectValue /></SelectTrigger>
                <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{t(`role.${r}`)}</SelectItem>)}</SelectContent></Select></div>
            <div className="col-span-2"><Label>{t("Your name (for personal layers)")}</Label><Input data-testid="settings-username" value={s.userName} onChange={(e) => s.set({ userName: e.target.value })} /></div>
          </TabsContent>
          <TabsContent value="shortcuts">
            <div className="max-h-[50vh] overflow-auto">{Object.keys(DEFAULT_SHORTCUTS).map((k) => <ShortcutRow key={k} k={k} t={t} value={s.shortcuts[k] || "—"} onSet={(c) => {
              const clash = Object.keys(s.shortcuts).find((x) => x !== k && s.shortcuts[x] === c);
              if (clash) toast.warning(`${c}: ${t(`action.${clash}`)} → —`);
              s.set((p) => ({ shortcuts: { ...p.shortcuts, ...(clash ? { [clash]: "" } : {}), [k]: c } }));
            }} />)}</div>
            <Button size="sm" variant="outline" className="mt-3" data-testid="shortcuts-reset" onClick={() => s.set({ shortcuts: DEFAULT_SHORTCUTS })}>{t("Reset to defaults")}</Button>
          </TabsContent>
          <TabsContent value="layouts"><LayoutPresets ws={ws} t={t} /></TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
