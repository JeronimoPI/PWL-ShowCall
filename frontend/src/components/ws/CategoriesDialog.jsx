import { useEffect, useState } from "react";
import { Plus, Trash2, ArrowUp, ArrowDown, Save } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategoryIcon, ICONS } from "@/components/Brand";
import { http, notifyError } from "@/lib/api";
import { useWs } from "@/pages/Workspace";

const FIELD_TYPES = ["text", "number", "unit", "timecode", "choice", "checkbox", "attachment", "link", "user", "markref"];
const TEMPLATES = ["light", "video", "audio", "motion", "deco", "curtain", "sfx", "followspot", "sm"];

function FieldsEditor({ fields, onChange, t }) {
  const set = (i, p) => onChange(fields.map((f, j) => (j === i ? { ...f, ...p } : f)));
  const swap = (i, j) => { if (j < 0 || j >= fields.length) return; const n = [...fields]; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  return (
    <div className="space-y-2" data-testid="fields-editor">
      <div className="grid grid-cols-[1fr_110px_70px_1fr_80px_40px_40px_70px] gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
        <span>{t("Label")}</span><span>{t("Type")}</span><span>{t("Unit")}</span><span>{t("Options (comma)")}</span><span>{t("Default")}</span><span title={t("Required")}>Req</span><span title={t("Visible")}>Vis</span><span />
      </div>
      {fields.map((f, i) => (
        <div key={i} className="grid grid-cols-[1fr_110px_70px_1fr_80px_40px_40px_70px] items-center gap-1.5">
          <Input data-testid={`field-label-${i}`} className="h-8" value={f.label} onChange={(e) => set(i, { label: e.target.value, key: f.key || e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "_") })} />
          <Select value={f.type} onValueChange={(v) => set(i, { type: v })}><SelectTrigger className="h-8" data-testid={`field-type-${i}`}><SelectValue /></SelectTrigger>
            <SelectContent>{FIELD_TYPES.map((x) => <SelectItem key={x} value={x}>{t(`ftype.${x}`)}</SelectItem>)}</SelectContent></Select>
          <Input className="h-8" value={f.unit || ""} onChange={(e) => set(i, { unit: e.target.value })} />
          <Input className="h-8" disabled={f.type !== "choice"} value={(f.options || []).join(", ")} onChange={(e) => set(i, { options: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} />
          <Input className="h-8" value={f.default ?? ""} onChange={(e) => set(i, { default: e.target.value })} />
          <Checkbox data-testid={`field-required-${i}`} checked={!!f.required} onCheckedChange={(v) => set(i, { required: !!v })} />
          <Checkbox checked={f.visible !== false} onCheckedChange={(v) => set(i, { visible: !!v })} />
          <div className="flex">
            <button onClick={() => swap(i, i - 1)} aria-label="up"><ArrowUp className="h-3.5 w-3.5" /></button>
            <button onClick={() => swap(i, i + 1)} aria-label="down"><ArrowDown className="h-3.5 w-3.5" /></button>
            <button onClick={() => onChange(fields.filter((_, j) => j !== i))} aria-label="remove" data-testid={`field-remove-${i}`}><Trash2 className="h-3.5 w-3.5 text-destructive" /></button>
          </div>
        </div>
      ))}
      <Button size="sm" variant="outline" data-testid="add-field-btn" onClick={() => onChange([...fields, { key: `field_${fields.length + 1}`, label: `Field ${fields.length + 1}`, type: "text", options: [], unit: "", default: "", required: false, visible: true }])}><Plus className="mr-1 h-3.5 w-3.5" />{t("Add field")}</Button>
    </div>
  );
}

function Renumber({ cat, t, onDone }) {
  const ws = useWs();
  const [start, setStart] = useState(cat.start || 1);
  const [step, setStep] = useState(cat.step || 1);
  const [scope, setScope] = useState("all");
  const [plan, setPlan] = useState(null);
  useEffect(() => setPlan(null), [cat.id, start, step, scope]);
  const body = { start: Number(start), step: Number(step), script_id: scope === "all" ? null : scope };
  const preview = async () => { try { setPlan((await http.post(`/categories/${cat.id}/renumber/preview`, body)).data); } catch (e) { notifyError(e, t); } };
  const apply = async () => { try { const r = await http.post(`/categories/${cat.id}/renumber/apply`, body); toast.success(`${r.data.changed} ${t("Marks renumbered")}`); setPlan(null); onDone(); } catch (e) { notifyError(e, t); } };
  return (
    <div className="space-y-3" data-testid="renumber-section">
      <div className="flex items-end gap-2">
        <div><Label className="text-xs">{t("Start")}</Label><Input data-testid="renumber-start" type="number" className="h-8 w-20" value={start} onChange={(e) => setStart(e.target.value)} /></div>
        <div><Label className="text-xs">{t("Step")}</Label><Input data-testid="renumber-step" type="number" className="h-8 w-20" value={step} onChange={(e) => setStep(e.target.value)} /></div>
        <div><Label className="text-xs">{t("Scope")}</Label>
          <Select value={scope} onValueChange={setScope}><SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="all">{t("All scripts")}</SelectItem>{ws.scripts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
        <Button size="sm" variant="outline" data-testid="renumber-preview-btn" onClick={preview}>{t("Preview")}</Button>
        <Button size="sm" data-testid="renumber-apply-btn" disabled={!plan || !plan.changed} onClick={apply}>{t("Apply")}</Button>
      </div>
      {plan && (
        <div className="max-h-64 overflow-auto rounded-sm border" data-testid="renumber-preview">
          <p className="border-b px-3 py-1.5 text-xs text-muted-foreground">{plan.changed} {t("changes")} · {t("locked numbers stay fixed, external refs never change")}{plan.conflicts > 0 && <span className="ml-2 font-semibold text-destructive" data-testid="renumber-conflicts">· {plan.conflicts} {t("conflicts: locked number out of order")}</span>}</p>
          <table className="w-full text-sm"><tbody>
            {plan.changes.map((c) => (
              <tr key={c.mark_id} data-testid={`renumber-row-${c.mark_id}`} className={`border-b ${c.conflict ? "bg-destructive/10" : c.old !== c.new ? "bg-primary/5" : ""}`}>
                <td className="px-3 py-1 font-mono">{c.old}</td><td className="px-1">→</td><td className="px-3 py-1 font-mono font-semibold">{c.new}</td>
                <td className="px-3 py-1 text-xs text-muted-foreground">{c.locked ? `[${t("locked")}]${c.conflict ? ` ${t("conflict")}` : ""}` : c.title}</td>
              </tr>
            ))}
          </tbody></table>
        </div>
      )}
    </div>
  );
}

export function CategoriesDialog({ open, onOpenChange }) {
  const ws = useWs();
  const { t } = ws;
  const [selId, setSelId] = useState(null);
  const [draft, setDraft] = useState(null);
  const cat = ws.cats.find((c) => c.id === selId) || ws.cats[0];
  useEffect(() => { if (cat) setDraft({ ...cat }); }, [cat?.id, open]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = () => { ws.reload.loadCats(); ws.reload.loadMarks(); };
  const save = async () => {
    try {
      const { id, production_id, created_at, ...patch } = draft;
      await http.patch(`/categories/${id}`, patch);
      toast.success(t("Category saved"));
      reload();
    } catch (e) { notifyError(e, t); }
  };
  const add = async () => {
    try { const r = await http.post(`/productions/${ws.pid}/categories`, { name: t("New category"), prefix: `C${ws.cats.length + 1}`, color: "#38BDF8", icon: "Tag" }); await ws.reload.loadCats(); setSelId(r.data.id); } catch (e) { notifyError(e, t); }
  };
  const del = async () => { try { await http.delete(`/categories/${draft.id}`); setSelId(null); reload(); } catch (e) { notifyError(e, t); } };
  const saveTpl = async () => { try { await http.post("/templates", { name: `${draft.name} (${t("category")})`, kind: "category", source_category_id: draft.id }); toast.success(t("Saved as template")); } catch (e) { notifyError(e, t); } };
  const applyTpl = async (tpl) => { const r = await http.get("/field-templates"); setDraft({ ...draft, fields: r.data[tpl], template: tpl }); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl" data-testid="categories-dialog">
        <DialogHeader><DialogTitle>{t("Categories & numbering")}</DialogTitle></DialogHeader>
        <div className="grid h-[70vh] grid-cols-[230px_1fr] gap-4">
          <div className="flex flex-col overflow-auto border-r pr-3">
            {ws.cats.map((c) => (
              <button key={c.id} data-testid={`cat-edit-${c.prefix}`} onClick={() => setSelId(c.id)} className={`flex items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm ${cat?.id === c.id ? "bg-accent" : "hover:bg-accent/50"}`}>
                <CategoryIcon name={c.icon} className="h-4 w-4" style={{ color: c.color }} /><span className="w-10 font-mono text-xs font-semibold" style={{ color: c.color }}>{c.prefix}</span>{t(c.name)}
              </button>
            ))}
            <Button size="sm" variant="outline" className="mt-2" data-testid="add-category-btn" onClick={add}><Plus className="mr-1 h-3.5 w-3.5" />{t("Add category")}</Button>
          </div>
          {draft && (
            <Tabs defaultValue="general" className="min-h-0 overflow-auto pr-2">
              <TabsList><TabsTrigger value="general" data-testid="cat-tab-general">{t("General")}</TabsTrigger><TabsTrigger value="fields" data-testid="cat-tab-fields">{t("Fields")}</TabsTrigger><TabsTrigger value="renumber" data-testid="cat-tab-renumber">{t("Renumber")}</TabsTrigger></TabsList>
              <TabsContent value="general" className="space-y-4">
                <div className="grid grid-cols-4 gap-3">
                  <div className="col-span-2"><Label>{t("Name")}</Label><Input data-testid="cat-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
                  <div><Label>{t("Prefix")}</Label><Input data-testid="cat-prefix" value={draft.prefix} onChange={(e) => setDraft({ ...draft, prefix: e.target.value.toUpperCase() })} className="font-mono" /></div>
                  <div><Label>{t("Colour")}</Label><Input data-testid="cat-color" type="color" value={draft.color} onChange={(e) => setDraft({ ...draft, color: e.target.value })} className="h-9 p-1" /></div>
                  <div><Label>{t("Icon")}</Label>
                    <Select value={draft.icon} onValueChange={(v) => setDraft({ ...draft, icon: v })}><SelectTrigger data-testid="cat-icon"><SelectValue /></SelectTrigger>
                      <SelectContent>{Object.keys(ICONS).map((k) => <SelectItem key={k} value={k}><CategoryIcon name={k} className="mr-2 inline h-3.5 w-3.5" />{k}</SelectItem>)}</SelectContent></Select></div>
                  <div><Label>{t("Default display")}</Label>
                    <Select value={draft.display} onValueChange={(v) => setDraft({ ...draft, display: v })}><SelectTrigger data-testid="cat-display"><SelectValue /></SelectTrigger>
                      <SelectContent>{["inline", "margin", "highlight", "mixed"].map((x) => <SelectItem key={x} value={x}>{t(`display.${x}`)}</SelectItem>)}</SelectContent></Select></div>
                  <div><Label>{t("Numbering")}</Label>
                    <Select value={draft.numbering} onValueChange={(v) => setDraft({ ...draft, numbering: v })}><SelectTrigger data-testid="cat-numbering"><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value="auto">{t("Automatic")}</SelectItem><SelectItem value="manual">{t("Manual")}</SelectItem></SelectContent></Select></div>
                  <div className="flex items-end gap-2 pb-2"><Switch data-testid="cat-visible" checked={draft.visible !== false} onCheckedChange={(v) => setDraft({ ...draft, visible: v })} /><Label>{t("Visible")}</Label></div>
                  <div><Label>{t("Start number")}</Label><Input data-testid="cat-start" type="number" value={draft.start} onChange={(e) => setDraft({ ...draft, start: Number(e.target.value) })} /></div>
                  <div><Label>{t("Step")}</Label><Input data-testid="cat-step" type="number" value={draft.step} onChange={(e) => setDraft({ ...draft, step: Number(e.target.value) })} /></div>
                  <div><Label>{t("Padding")}</Label><Input data-testid="cat-padding" type="number" min={1} max={6} value={draft.padding} onChange={(e) => setDraft({ ...draft, padding: Number(e.target.value) })} /></div>
                  <div className="flex items-end"><span className="font-mono text-lg" style={{ color: draft.color }} data-testid="cat-number-preview">{draft.prefix} {String(draft.start).padStart(draft.padding, "0")}.1</span></div>
                </div>
              </TabsContent>
              <TabsContent value="fields" className="space-y-3">
                <div className="flex items-center gap-2"><Label className="text-xs">{t("Apply field template")}</Label>
                  <Select onValueChange={applyTpl}><SelectTrigger className="h-8 w-48" data-testid="cat-field-template"><SelectValue placeholder="—" /></SelectTrigger>
                    <SelectContent>{TEMPLATES.map((x) => <SelectItem key={x} value={x}>{t(`tpl.${x}`)}</SelectItem>)}</SelectContent></Select></div>
                <FieldsEditor fields={draft.fields || []} onChange={(fields) => setDraft({ ...draft, fields })} t={t} />
              </TabsContent>
              <TabsContent value="renumber"><Renumber cat={draft} t={t} onDone={reload} /></TabsContent>
              <div className="mt-6 flex gap-2 border-t pt-4">
                <Button data-testid="cat-save-btn" onClick={save}><Save className="mr-1.5 h-4 w-4" />{t("Save")}</Button>
                <Button variant="outline" data-testid="cat-save-template-btn" onClick={saveTpl}>{t("Save as template")}</Button>
                <div className="flex-1" />
                <Button variant="ghost" className="text-destructive" data-testid="cat-delete-btn" onClick={del}><Trash2 className="mr-1.5 h-4 w-4" />{t("Delete")}</Button>
              </div>
            </Tabs>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
