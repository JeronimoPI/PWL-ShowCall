import { useEffect, useMemo, useState } from "react";
import { Undo2, AlertTriangle, Save } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http, notifyError } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import { useWs } from "@/pages/Workspace";

const NONE = "__none";
const TARGETS = ["number", "category", "title", "description", "external_ref", "page"];
const ACTION_CLS = { create: "text-emerald-500", update: "text-primary", conflict: "text-[hsl(var(--gold))]", skip: "text-muted-foreground" };

function History({ t, onUndone }) {
  const ws = useWs();
  const [rows, setRows] = useState([]);
  const load = () => http.get(`/productions/${ws.pid}/imports`).then((r) => setRows(r.data));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const undo = async (b) => { try { await http.post(`/imports/${b.id}/undo`); toast.success(t("Import undone")); load(); onUndone(); } catch (e) { notifyError(e, t); } };
  return (
    <div className="max-h-[55vh] overflow-auto" data-testid="import-history">
      {rows.length === 0 && <p className="text-sm text-muted-foreground">{t("No imports yet.")}</p>}
      {rows.map((b) => (
        <div key={b.id} className="flex items-center gap-3 border-b py-2 text-sm" data-testid={`import-history-${b.id}`}>
          <span className="font-mono text-xs text-muted-foreground">{new Date(b.at).toLocaleString()}</span>
          <span className="flex-1 truncate">{b.source_name} <span className="text-xs text-muted-foreground">({b.adapter})</span></span>
          <span className="font-mono text-xs">+{b.counts.created} ~{b.counts.updated} ⨯{b.counts.skipped}</span>
          {b.undone ? <span className="eyebrow">{t("undone")}</span> : <Button size="sm" variant="outline" data-testid={`undo-import-${b.id}`} onClick={() => undo(b)}><Undo2 className="mr-1 h-3.5 w-3.5" />{t("Undo import")}</Button>}
        </div>
      ))}
    </div>
  );
}

export function ImportDialog({ open, onOpenChange }) {
  const ws = useWs();
  const { t } = ws;
  const s = useSettings();
  const [tab, setTab] = useState("source");
  const [adapters, setAdapters] = useState([]);
  const [adapter, setAdapter] = useState("generic");
  const [parsed, setParsed] = useState(null);
  const [source, setSource] = useState("");
  const [clip, setClip] = useState("");
  const [mapping, setMapping] = useState({});
  const [fieldMap, setFieldMap] = useState({});
  const [defCat, setDefCat] = useState(null);
  const [mode, setMode] = useState("create");
  const [updFields, setUpdFields] = useState(["title", "description", "fields"]);
  const [preview, setPreview] = useState(null);
  const [scriptId, setScriptId] = useState(NONE);
  useEffect(() => { if (open) { http.get("/imports/adapters").then((r) => setAdapters(r.data)); setTab("source"); setPreview(null); } }, [open]);
  useEffect(() => { if (!defCat && ws.activeCat) setDefCat(ws.activeCat); }, [ws.activeCat, defCat]);
  const allFieldKeys = useMemo(() => [...new Set(ws.cats.flatMap((c) => (c.fields || []).map((f) => f.key)))], [ws.cats]);
  const ad = adapters.find((a) => a.id === adapter);

  const onParsed = (data, name) => {
    setParsed(data);
    setSource(name);
    const m = { ...data.suggested_mapping };
    Object.entries(ad?.mapping || {}).forEach(([k, col]) => { if (data.columns.includes(col)) m[k] = col; });
    setMapping(m);
    const fm = {};
    data.columns.forEach((c) => { const k = c.toLowerCase().replace(/[^a-z0-9]+/g, "_"); if (allFieldKeys.includes(k) && !Object.values(m).includes(c)) fm[c] = k; });
    setFieldMap(fm);
    setTab("mapping");
  };
  const parseFile = async (f) => {
    const fd = new FormData();
    fd.append("file", f);
    try { onParsed((await http.post("/imports/parse", fd)).data, f.name); } catch (e) { notifyError(e, t); }
  };
  const parseClip = async () => {
    const fd = new FormData();
    fd.append("clipboard", clip);
    fd.append("name", clip.includes("\t") ? "clipboard.tsv" : "clipboard.csv");
    try { onParsed((await http.post("/imports/parse", fd)).data, t("Clipboard")); } catch (e) { notifyError(e, t); }
  };
  const pasteClipboard = async () => { try { setClip(await navigator.clipboard.readText()); } catch { toast.error(t("Clipboard access denied — paste manually (Ctrl/Cmd+V).")); } };
  const body = () => ({ production_id: ws.pid, script_id: scriptId === NONE ? ws.sid : scriptId, rows: parsed.rows, mapping: { ...mapping, fields: fieldMap }, default_category_id: defCat, mode, update_fields: updFields, source_name: source, adapter });
  const doPreview = async () => { try { setPreview((await http.post("/imports/preview", body())).data); setTab("preview"); } catch (e) { notifyError(e, t); } };
  const commit = async () => {
    try {
      const r = await http.post("/imports/commit", body());
      toast.success(`${t("Imported")}: +${r.data.counts.created} ~${r.data.counts.updated} ⨯${r.data.counts.skipped}`);
      ws.reload.loadMarks();
      setTab("history");
    } catch (e) { notifyError(e, t); }
  };
  const savePreset = () => {
    const name = window.prompt(t("Preset name"));
    if (name) s.set((p) => ({ importPresets: [...(p.importPresets || []).filter((x) => x.name !== name), { name, adapter, mapping, fieldMap, mode }] }));
  };
  const loadPreset = (name) => { const p = s.importPresets.find((x) => x.name === name); if (p) { setAdapter(p.adapter); setMapping(p.mapping); setFieldMap(p.fieldMap); setMode(p.mode); } };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl" data-testid="import-dialog">
        <DialogHeader><DialogTitle>{t("Import cue data")}</DialogTitle></DialogHeader>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="source" data-testid="import-tab-source">1 · {t("Source")}</TabsTrigger>
            <TabsTrigger value="mapping" disabled={!parsed} data-testid="import-tab-mapping">2 · {t("Mapping")}</TabsTrigger>
            <TabsTrigger value="preview" disabled={!preview} data-testid="import-tab-preview">3 · {t("Preview")}</TabsTrigger>
            <TabsTrigger value="history" data-testid="import-tab-history">{t("History")}</TabsTrigger>
          </TabsList>
          <TabsContent value="source" className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div><Label>{t("Format adapter")}</Label>
                <Select value={adapter} onValueChange={setAdapter}><SelectTrigger data-testid="import-adapter"><SelectValue /></SelectTrigger>
                  <SelectContent>{adapters.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{!a.validated ? ` — ${t("not validated")}` : ""}</SelectItem>)}</SelectContent></Select>
                {ad && !ad.validated && <p className="mt-2 flex items-start gap-1.5 text-xs text-[hsl(var(--gold))]" data-testid="adapter-not-validated"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t("Built from public format documentation. Not validated on real export files yet — check the preview carefully.")}</p>}
              </div>
              <div><Label>{t("Mapping preset")}</Label>
                <Select onValueChange={loadPreset}><SelectTrigger data-testid="import-preset"><SelectValue placeholder="—" /></SelectTrigger>
                  <SelectContent>{(s.importPresets || []).map((p) => <SelectItem key={p.name} value={p.name}>{p.name}</SelectItem>)}</SelectContent></Select></div>
            </div>
            <div><Label>{t("File (XLSX, CSV, TSV, JSON, XML)")}</Label><Input data-testid="import-file-input" type="file" accept=".xlsx,.csv,.tsv,.txt,.json,.xml" onChange={(e) => e.target.files[0] && parseFile(e.target.files[0])} /></div>
            <div>
              <div className="flex items-center justify-between"><Label>{t("Or paste from clipboard (e.g. copied from Excel)")}</Label><Button size="sm" variant="ghost" data-testid="paste-clipboard-btn" onClick={pasteClipboard}>{t("Paste")}</Button></div>
              <Textarea data-testid="import-clipboard" rows={5} className="font-mono text-xs" value={clip} onChange={(e) => setClip(e.target.value)} placeholder={"Cue\tName\tFade\nLX 1\tPreset\t3"} />
              <Button size="sm" className="mt-2" data-testid="import-parse-clipboard" disabled={!clip.trim()} onClick={parseClip}>{t("Read")}</Button>
            </div>
          </TabsContent>
          <TabsContent value="mapping" className="space-y-4">
            {parsed && <>
              <p className="text-xs text-muted-foreground" data-testid="import-parsed-info">{source} · {parsed.rows.length} {t("rows")} · {parsed.columns.length} {t("columns")}</p>
              <div className="grid grid-cols-3 gap-3">
                {TARGETS.map((k) => (
                  <div key={k}><Label className="text-xs">{t(`target.${k}`)}</Label>
                    <Select value={mapping[k] || NONE} onValueChange={(v) => setMapping({ ...mapping, [k]: v === NONE ? undefined : v })}>
                      <SelectTrigger className="h-8" data-testid={`map-${k}`}><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value={NONE}>—</SelectItem>{parsed.columns.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent></Select></div>
                ))}
              </div>
              <div>
                <p className="eyebrow mb-2">{t("Other columns → custom fields")}</p>
                <div className="grid grid-cols-3 gap-2">
                  {parsed.columns.filter((c) => !Object.values(mapping).includes(c)).map((c) => (
                    <div key={c} className="flex items-center gap-2"><span className="w-28 truncate font-mono text-xs">{c}</span>
                      <Select value={fieldMap[c] || NONE} onValueChange={(v) => setFieldMap({ ...fieldMap, [c]: v === NONE ? undefined : v })}>
                        <SelectTrigger className="h-8" data-testid={`fieldmap-${c}`}><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value={NONE}>{t("ignore")}</SelectItem>{allFieldKeys.map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent></Select></div>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div><Label className="text-xs">{t("Default category (if not detected)")}</Label>
                  <Select value={defCat || ""} onValueChange={setDefCat}><SelectTrigger className="h-8" data-testid="import-default-category"><SelectValue /></SelectTrigger>
                    <SelectContent>{ws.cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.prefix} · {t(c.name)}</SelectItem>)}</SelectContent></Select></div>
                <div><Label className="text-xs">{t("Mode")}</Label>
                  <Select value={mode} onValueChange={setMode}><SelectTrigger className="h-8" data-testid="import-mode"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="create">{t("Add new only (skip conflicts)")}</SelectItem><SelectItem value="update">{t("Update existing + add new")}</SelectItem></SelectContent></Select></div>
                <div><Label className="text-xs">{t("Link to script")}</Label>
                  <Select value={scriptId} onValueChange={setScriptId}><SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>{t("Current script")}</SelectItem>{ws.scripts.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent></Select></div>
              </div>
              {mode === "update" && (
                <div className="flex gap-4 text-sm" data-testid="import-update-fields">{["title", "description", "fields", "external_ref"].map((k) => (
                  <label key={k} className="flex items-center gap-1.5"><Checkbox checked={updFields.includes(k)} onCheckedChange={(v) => setUpdFields(v ? [...updFields, k] : updFields.filter((x) => x !== k))} />{t(`target.${k}`)}</label>))}</div>
              )}
              <div className="flex gap-2">
                <Button data-testid="import-preview-btn" onClick={doPreview}>{t("Preview")}</Button>
                <Button variant="outline" data-testid="import-save-preset" onClick={savePreset}><Save className="mr-1.5 h-4 w-4" />{t("Save preset")}</Button>
              </div>
            </>}
          </TabsContent>
          <TabsContent value="preview" className="space-y-3">
            {preview && <>
              <div className="flex gap-4 font-mono text-sm" data-testid="import-preview-counts">{Object.entries(preview.counts).map(([k, v]) => <span key={k} className={ACTION_CLS[k]}>{t(`action.${k}`)}: {v}</span>)}</div>
              <div className="max-h-[45vh] overflow-auto rounded-sm border">
                <table className="w-full text-sm" data-testid="import-preview-table">
                  <thead className="sticky top-0 bg-card text-left text-[10px] uppercase tracking-wider text-muted-foreground"><tr><th className="px-2 py-1">#</th><th>{t("Action")}</th><th>{t("Number")}</th><th>{t("Title")}</th><th>{t("Fields")}</th><th>{t("Note")}</th></tr></thead>
                  <tbody>{preview.plan.map((p) => (
                    <tr key={p.row} className="border-t">
                      <td className="px-2 py-1 font-mono text-xs text-muted-foreground">{p.row + 1}</td>
                      <td className={`font-mono text-xs ${ACTION_CLS[p.action]}`}>{t(`action.${p.action}`)}</td>
                      <td className="font-mono">{p.display}</td><td className="truncate">{p.title}</td>
                      <td className="truncate font-mono text-xs text-muted-foreground">{Object.entries(p.fields).map(([k, v]) => `${k}=${v}`).join(" ")}</td>
                      <td className="text-xs text-muted-foreground">{p.reason ? t(`reason.${p.reason}`) : ""}{p.old ? ` (${p.old})` : ""}</td>
                    </tr>))}</tbody>
                </table>
              </div>
              <p className="text-xs text-muted-foreground">{t("A restore point is created before committing. The whole import can be undone in one step.")}</p>
              <Button data-testid="import-commit-btn" onClick={commit}>{t("Commit import")}</Button>
            </>}
          </TabsContent>
          <TabsContent value="history"><History t={t} onUndone={() => ws.reload.loadMarks()} /></TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
