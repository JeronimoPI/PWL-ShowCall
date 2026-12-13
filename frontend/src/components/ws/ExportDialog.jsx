import { useEffect, useState } from "react";
import { Eye, Download, Save } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategoryBadge } from "@/components/Brand";
import { http, notifyError, downloadBlob, blobError } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import { useWs } from "@/pages/Workspace";

const NONE = "__all";
export const FORMATS = [
  ["pdf-full", "Full script PDF", { fmt: "pdf", include_script: true }],
  ["pdf-discipline", "Discipline PDF (script + selected categories)", { fmt: "pdf", include_script: true }],
  ["pdf-cuelist", "Cue list PDF", { fmt: "pdf", include_script: false }],
  ["xlsx", "Excel cue list (XLSX)", { fmt: "xlsx" }],
  ["docx", "Word document (DOCX)", { fmt: "docx", include_script: true }],
  ["csv", "CSV", { fmt: "csv" }],
  ["json", "JSON", { fmt: "json" }],
  ["package", "Project package (.ssm)", { fmt: "package" }],
  ["zip", "ZIP with attachments", { fmt: "zip" }],
];
const EXT = { pdf: "pdf", xlsx: "xlsx", docx: "docx", csv: "csv", json: "json", package: "ssm", zip: "zip" };

export function ExportDialog({ open, onOpenChange }) {
  const ws = useWs();
  const { t } = ws;
  const s = useSettings();
  const [sel, setSel] = useState(["pdf-discipline"]);
  const [cats, setCats] = useState([]);
  const [o, setO] = useState({ script_id: NONE, pages: "", title: "", header: "", footer: "", version: "v1", bw: false, toc: true, legend: true, size: "A4", orientation: "portrait", width_mm: 210, height_mm: 297, password: "", lang: NONE });
  const [previewUrl, setPreviewUrl] = useState(null);
  useEffect(() => { if (open) setCats(ws.cats.filter((c) => c.visible !== false).map((c) => c.id)); }, [open, ws.cats]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);
  const params = (key) => {
    const f = FORMATS.find((x) => x[0] === key)[2];
    const p = { ...o, ...f, script_id: o.script_id === NONE ? "" : o.script_id, title: o.title || ws.production?.name, lang: o.lang === NONE ? "" : o.lang };
    if (key !== "pdf-full") p.categories = cats.join(",");
    if (!["package"].includes(f.fmt)) delete p.password;
    return p;
  };
  const run = async () => {
    try {
      for (const key of sel) {
        const p = params(key);
        await downloadBlob(`/productions/${ws.pid}/export`, p, `${ws.production?.name}.${EXT[p.fmt]}`);
      }
      toast.success(`${sel.length} ${t("export(s) ready")}`);
    } catch (e) { notifyError(e, t); }
  };
  const preview = async () => {
    const key = sel.find((k) => k.startsWith("pdf")) || "pdf-cuelist";
    try {
      const r = await http.get(`/productions/${ws.pid}/export`, { params: params(key), responseType: "blob" });
      setPreviewUrl(URL.createObjectURL(r.data));
    } catch (e) { notifyError(await blobError(e), t); }
  };
  const savePreset = () => { const name = window.prompt(t("Preset name")); if (name) s.set((p) => ({ exportPresets: [...(p.exportPresets || []).filter((x) => x.name !== name), { name, sel, cats, o: { ...o, password: "" } }] })); };
  const loadPreset = (name) => { const p = s.exportPresets.find((x) => x.name === name); if (p) { setSel(p.sel); setCats(p.cats); setO({ ...o, ...p.o }); } };
  const toggle = (arr, set, v) => set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const F = (k, label, props = {}) => <div><Label className="text-xs">{label}</Label><Input data-testid={`export-${k}`} className="h-8" value={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.value })} {...props} /></div>;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl" data-testid="export-dialog">
        <DialogHeader><DialogTitle>{t("Export")}</DialogTitle></DialogHeader>
        <div className="grid max-h-[75vh] grid-cols-[1fr_1.1fr] gap-6 overflow-auto">
          <div className="space-y-5">
            <div>
              <p className="eyebrow mb-2">{t("Formats (batch)")}</p>
              <div className="grid grid-cols-1 gap-1">{FORMATS.map(([k, label]) => (
                <label key={k} className="flex items-center gap-2 text-sm"><Checkbox data-testid={`export-format-${k}`} checked={sel.includes(k)} onCheckedChange={() => toggle(sel, setSel, k)} />{t(label)}</label>))}</div>
            </div>
            <div>
              <p className="eyebrow mb-2">{t("Categories")}</p>
              <div className="flex flex-wrap gap-2">{ws.cats.map((c) => (
                <button key={c.id} data-testid={`export-cat-${c.prefix}`} onClick={() => toggle(cats, setCats, c.id)} className={`rounded-sm transition-opacity ${cats.includes(c.id) ? "" : "opacity-35"}`}><CategoryBadge cat={c} label={`${c.prefix} · ${t(c.name)}`} /></button>))}</div>
              <p className="mt-1 text-[11px] text-muted-foreground">{t("Full script PDF and packages always include all categories.")}</p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div><Label className="text-xs">{t("Script")}</Label>
                <Select value={o.script_id} onValueChange={(v) => setO({ ...o, script_id: v })}><SelectTrigger className="h-8" data-testid="export-script"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>{t("All scripts")}</SelectItem>{ws.scripts.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent></Select></div>
              {F("pages", t("Pages (e.g. 1,2,5)"))}
              <div><Label className="text-xs">{t("Mark titles in")}</Label>
                <Select value={o.lang} onValueChange={(v) => setO({ ...o, lang: v })}><SelectTrigger className="h-8" data-testid="export-lang"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>{t("Original")}</SelectItem>{[["nl", "Nederlands"], ["en", "English"], ["fr", "Français"], ["de", "Deutsch"]].map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}</SelectContent></Select></div>
            </div>
          </div>
          <div className="space-y-4">
            <p className="eyebrow">{t("Layout")}</p>
            <div className="grid grid-cols-2 gap-3">
              {F("title", t("Title"), { placeholder: ws.production?.name })}
              {F("version", t("Version"))}
              {F("header", t("Header"))}
              {F("footer", t("Footer"))}
              <div><Label className="text-xs">{t("Paper")}</Label>
                <Select value={o.size} onValueChange={(v) => setO({ ...o, size: v })}><SelectTrigger className="h-8" data-testid="export-size"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="A4">A4</SelectItem><SelectItem value="A3">A3</SelectItem><SelectItem value="custom">{t("Custom")}</SelectItem></SelectContent></Select></div>
              <div><Label className="text-xs">{t("Orientation")}</Label>
                <Select value={o.orientation} onValueChange={(v) => setO({ ...o, orientation: v })}><SelectTrigger className="h-8" data-testid="export-orientation"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="portrait">{t("Portrait")}</SelectItem><SelectItem value="landscape">{t("Landscape")}</SelectItem></SelectContent></Select></div>
              {o.size === "custom" && <>{F("width_mm", t("Width (mm)"), { type: "number" })}{F("height_mm", t("Height (mm)"), { type: "number" })}</>}
            </div>
            <div className="flex flex-wrap gap-5 text-sm">
              {[["bw", t("Black & white")], ["toc", t("Table of contents")], ["legend", t("Legend")]].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><Switch data-testid={`export-${k}`} checked={o[k]} onCheckedChange={(v) => setO({ ...o, [k]: v })} />{l}</label>))}
            </div>
            <p className="text-[11px] text-muted-foreground">{t("PWL logo, page numbers, version and date are always added to PDF exports. Exports never contain secrets or keys.")}</p>
            {sel.includes("package") && F("password", t("Package password (optional, encrypts the package)"), { type: "password" })}
            <div className="flex gap-2">
              <Button variant="outline" data-testid="export-preview-btn" onClick={preview}><Eye className="mr-1.5 h-4 w-4" />{t("Preview PDF")}</Button>
              <Button data-testid="export-run-btn" disabled={!sel.length} onClick={run}><Download className="mr-1.5 h-4 w-4" />{t("Export")} ({sel.length})</Button>
              <Button variant="ghost" data-testid="export-save-preset" onClick={savePreset}><Save className="mr-1.5 h-4 w-4" />{t("Save preset")}</Button>
              <Select onValueChange={loadPreset}><SelectTrigger className="h-9 w-40" data-testid="export-load-preset"><SelectValue placeholder={t("Presets")} /></SelectTrigger>
                <SelectContent>{(s.exportPresets || []).map((p) => <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>)}</SelectContent></Select>
            </div>
            {previewUrl && <iframe title="preview" data-testid="export-preview-frame" src={previewUrl} className="h-[42vh] w-full rounded-sm border bg-white" />}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
