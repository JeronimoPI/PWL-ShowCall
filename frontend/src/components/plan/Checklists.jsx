import { useEffect, useState } from "react";
import { Plus, Play, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { http } from "@/lib/api";
import { localDate } from "./util";

export function RunView({ run, t, err, onChange, testPrefix = "run", client = http }) {
  const check = (it, done) => client.post(`/checklist-runs/${run.id}/items/${it.id}`, { done }).then((r) => onChange(r.data)).catch(err);
  return (
    <div className="space-y-1.5 rounded border p-3" data-testid={`${testPrefix}-view-${run.id}`}>
      <p className="text-sm font-semibold">{run.name} · <span className="font-mono">{run.session}</span>
        {run.completed_at && <span className="ml-2 rounded bg-emerald-500/15 px-1.5 font-mono text-[10px] uppercase text-emerald-400" data-testid={`${testPrefix}-complete-${run.id}`}>{t("complete")}</span>}</p>
      {run.items.map((it) => (
        <label key={it.id} className="flex items-center gap-2 text-sm">
          <Checkbox checked={it.done} disabled={!!run.completed_at} onCheckedChange={(v) => check(it, !!v)} data-testid={`${testPrefix}-item-${it.id}`} />
          <span className={it.done ? "text-muted-foreground line-through" : ""}>{it.text}</span>
          {!it.required && <span className="text-[10px] text-muted-foreground">({t("optional")})</span>}
          {it.by && <span className="ml-auto text-[10px] text-muted-foreground">{it.by} · {new Date(it.at).toLocaleTimeString("nl-BE")}</span>}
        </label>
      ))}
      {run.completed_at && <p className="text-[11px] text-muted-foreground">{t("All required items are done; this session's run is locked for the record.")}</p>}
    </div>
  );
}

export function Checklists({ pid, t, err }) {
  const [lists, setLists] = useState([]);
  const [runs, setRuns] = useState([]);
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState({ name: "", phase: "pre_show", text: "" });
  const [session, setSession] = useState(() => `${localDate()} ${t("show")}`);
  const load = () => Promise.all([http.get(`/productions/${pid}/checklists`).then((r) => setLists(r.data)), http.get(`/productions/${pid}/checklist-runs`).then((r) => setRuns(r.data))]).catch(err);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = lists.find((c) => c.id === sel);
  const openEdit = (c) => { setSel(c?.id || null); setEdit(c ? { name: c.name, phase: c.phase, text: c.items.map((i) => (i.required ? "" : "? ") + i.text).join("\n") } : { name: "", phase: "pre_show", text: "" }); };
  const items = edit.text.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const text = l.replace(/^\?\s*/, ""); return { text, required: !l.startsWith("?"), id: cur?.items.find((x) => x.text === text)?.id }; });
  const save = () => (cur ? http.put(`/checklists/${cur.id}`, { name: edit.name, phase: edit.phase, items }) : http.post(`/productions/${pid}/checklists`, { name: edit.name, phase: edit.phase, items }))
    .then((r) => { setSel(r.data.id); load(); }).catch(err);
  const start = () => http.post(`/checklists/${cur.id}/runs`, { session }).then(load).catch(err);
  return (
    <div className="grid grid-cols-[260px_minmax(0,1fr)_minmax(0,1fr)] gap-4" data-testid="checklists">
      <div className="space-y-1">
        {lists.map((c) => <button key={c.id} onClick={() => openEdit(c)} data-testid={`checklist-item-${c.id}`} className={`block w-full rounded px-2 py-1.5 text-left text-sm ${sel === c.id ? "bg-secondary" : "hover:bg-secondary/60"}`}>{c.name} <span className="text-[10px] text-muted-foreground">{t(`phase.${c.phase}`)} · {c.items.length}</span></button>)}
        <Button size="sm" variant="outline" className="w-full" onClick={() => openEdit(null)} data-testid="checklist-new-btn"><Plus className="mr-1 h-4 w-4" />{t("New checklist")}</Button>
      </div>
      <div className="space-y-2 rounded border p-3" data-testid="checklist-editor">
        <Input className="h-8" placeholder={t("Checklist name")} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-testid="checklist-name-input" />
        <div className="flex gap-1">{["pre_show", "post_show", "custom"].map((p) => <Button key={p} size="sm" variant={edit.phase === p ? "secondary" : "ghost"} className="h-7 text-xs" onClick={() => setEdit({ ...edit, phase: p })} data-testid={`checklist-phase-${p}`}>{t(`phase.${p}`)}</Button>)}</div>
        <Textarea rows={8} className="font-mono text-xs" placeholder={t("One item per line; start with ? for optional")} value={edit.text} onChange={(e) => setEdit({ ...edit, text: e.target.value })} data-testid="checklist-items-input" />
        <Button size="sm" disabled={!edit.name.trim() || !items.length} onClick={save} data-testid="checklist-save-btn"><Save className="mr-1 h-4 w-4" />{t("Save template")}</Button>
        <p className="text-xs text-muted-foreground">{t("Each session gets its own run with a copy of the items. Editing the template never changes past sessions.")}</p>
        {cur && (
          <div className="flex gap-2 border-t pt-2">
            <Input className="h-8 text-xs" value={session} onChange={(e) => setSession(e.target.value)} data-testid="checklist-session-input" />
            <Button size="sm" className="h-8" disabled={!session.trim()} onClick={start} data-testid="checklist-start-btn"><Play className="mr-1 h-4 w-4" />{t("Start run")}</Button>
          </div>
        )}
      </div>
      <div className="max-h-[70vh] space-y-2 overflow-auto" data-testid="checklist-runs">
        {runs.filter((r) => !sel || r.checklist_id === sel).map((r) => <RunView key={r.id} run={r} t={t} err={err} onChange={load} />)}
        {!runs.length && <p className="p-4 text-sm text-muted-foreground">{t("No runs yet. Start one for this session.")}</p>}
      </div>
    </div>
  );
}
