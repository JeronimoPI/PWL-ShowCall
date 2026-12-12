import { useEffect, useState } from "react";
import { Plus, ArrowUp, ArrowDown, Trash2, Timer, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http } from "@/lib/api";
import { fmtMs, parseMs } from "./util";

const KINDS = ["act", "scene", "number", "part"];

export function RunningOrder({ pid, t, err, reload, sections }) {
  const [ro, setRo] = useState({ rows: [], runs: [], total_planned_ms: 0 });
  const [f, setF] = useState({ name: "", kind: "scene", parent_id: "none", planned: "" });
  const [run, setRun] = useState(null);
  const [tpls, setTpls] = useState([]);
  const [applyV, setApplyV] = useState("");
  const load = () => http.get(`/productions/${pid}/running-order`).then((r) => setRo(r.data)).catch(err);
  useEffect(() => { load(); http.get("/plan-templates").then((r) => setTpls(r.data)).catch(() => {}); }, [sections]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => { reload(); load(); };
  const add = () => http.post(`/productions/${pid}/sections`, { name: f.name, kind: f.kind, parent_id: f.parent_id === "none" ? null : f.parent_id, planned_ms: parseMs(f.planned) || 0 })
    .then(() => { setF({ ...f, name: "", planned: "" }); done(); }).catch(err);
  const patch = (id, body) => http.patch(`/sections/${id}`, body).then(done).catch(err);
  const move = (i, dir) => {
    const a = ro.rows[i];
    const sib = (dir < 0 ? [...ro.rows.slice(0, i)].reverse() : ro.rows.slice(i + 1)).find((r) => r.parent_id === a.parent_id);
    if (sib) Promise.all([http.patch(`/sections/${a.id}`, { order_key: sib.order_key }), http.patch(`/sections/${sib.id}`, { order_key: a.order_key })]).then(done).catch(err);
  };
  const leaves = ro.rows.filter((r) => !r.has_children);
  const saveRun = () => http.post(`/productions/${pid}/runs`, { name: run.name, section_ms: Object.fromEntries(Object.entries(run.ms).map(([k, v]) => [k, parseMs(v)]).filter(([, v]) => v != null)) })
    .then(() => { setRun(null); load(); toast.success(t("Run saved")); }).catch(err);
  return (
    <div className="space-y-4" data-testid="running-order">
      <div className="flex flex-wrap items-end gap-2 rounded border p-3">
        <Input className="h-9 w-56" placeholder={t("Act, scene or number")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="section-name-input" />
        <Select value={f.kind} onValueChange={(v) => setF({ ...f, kind: v })}>
          <SelectTrigger className="h-9 w-32" data-testid="section-kind-select"><SelectValue /></SelectTrigger>
          <SelectContent>{KINDS.map((k) => <SelectItem key={k} value={k}>{t(`kind.${k}`)}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={f.parent_id} onValueChange={(v) => setF({ ...f, parent_id: v })}>
          <SelectTrigger className="h-9 w-48" data-testid="section-parent-select"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="none">{t("Top level")}</SelectItem>{ro.rows.map((r) => <SelectItem key={r.id} value={r.id}>{"· ".repeat(r.depth)}{r.name}</SelectItem>)}</SelectContent>
        </Select>
        <Input className="h-9 w-28 font-mono" placeholder="mm:ss" value={f.planned} onChange={(e) => setF({ ...f, planned: e.target.value })} data-testid="section-planned-input" />
        <Button size="sm" className="h-9" disabled={!f.name.trim()} onClick={add} data-testid="section-add-btn"><Plus className="mr-1 h-4 w-4" />{t("Add")}</Button>
        <span className="flex-1" />
        <Button size="sm" variant="outline" className="h-9" onClick={() => setRun({ name: "", ms: {} })} data-testid="run-record-btn"><Timer className="mr-1 h-4 w-4" />{t("Record run durations")}</Button>
        <Button size="sm" variant="outline" className="h-9" data-testid="plan-template-save-btn" onClick={() => { const n = window.prompt(t("Template name")); if (n) http.post(`/productions/${pid}/plan-templates`, { name: n }).then(() => toast.success(t("Template saved"))).catch(err); }}><Save className="mr-1 h-4 w-4" />{t("Save as template")}</Button>
        {tpls.length > 0 && (
          <Select value={applyV} onValueChange={(id) => { setApplyV(""); http.post(`/productions/${pid}/plan-templates/${id}/apply`).then(() => { toast.success(t("Template applied")); done(); }).catch(err); }}>
            <SelectTrigger className="h-9 w-48" data-testid="plan-template-apply-select"><SelectValue placeholder={t("Apply template…")} /></SelectTrigger>
            <SelectContent>{tpls.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
      </div>
      {run && (
        <div className="space-y-2 rounded border border-primary/50 p-3" data-testid="run-form">
          <Input className="h-9 w-64" placeholder={t("Run name (e.g. Generale)")} value={run.name} onChange={(e) => setRun({ ...run, name: e.target.value })} data-testid="run-name-input" />
          <div className="grid grid-cols-3 gap-2">
            {leaves.map((r) => (
              <label key={r.id} className="flex items-center gap-2 text-xs"><span className="flex-1 truncate">{r.name}</span>
                <Input className="h-8 w-24 font-mono" placeholder="mm:ss" value={run.ms[r.id] || ""} onChange={(e) => setRun({ ...run, ms: { ...run.ms, [r.id]: e.target.value } })} data-testid={`run-ms-${r.id}`} /></label>
            ))}
          </div>
          <Button size="sm" disabled={!run.name.trim()} onClick={saveRun} data-testid="run-save-btn">{t("Save run")}</Button>
        </div>
      )}
      <div className="overflow-auto rounded border">
        <table className="w-full text-sm" data-testid="running-order-table">
          <thead className="bg-card text-left text-xs text-muted-foreground">
            <tr><th className="p-2">#</th><th className="p-2">{t("Name")}</th><th className="p-2">{t("Start")}</th><th className="p-2">{t("Planned")}</th><th className="p-2">{t("Average")}</th>
              {ro.runs.map((r) => <th key={r.id} className="p-2" data-testid={`run-col-${r.id}`}>{r.name}</th>)}<th /></tr>
          </thead>
          <tbody>
            {ro.rows.map((r, i) => (
              <tr key={r.id} className="border-t" data-testid={`section-row-${r.id}`}>
                <td className="p-2 font-mono text-xs text-muted-foreground">{i + 1}</td>
                <td className="p-2" style={{ paddingLeft: 8 + r.depth * 20 }}>
                  <span className="mr-2 rounded bg-secondary px-1.5 font-mono text-[10px] uppercase">{t(`kind.${r.kind}`)}</span>
                  <span className={r.kind === "act" ? "font-semibold" : ""}>{r.name}</span>
                </td>
                <td className="p-2 font-mono text-xs">{fmtMs(r.start_ms)}</td>
                <td className="p-2">{r.has_children ? <span className="font-mono text-xs text-muted-foreground">—</span> : (
                  <Input key={r.planned_ms} defaultValue={fmtMs(r.planned_ms)} className="h-7 w-20 font-mono text-xs" data-testid={`section-planned-${r.id}`}
                    onBlur={(e) => { const v = parseMs(e.target.value); if (v != null && v !== r.planned_ms) patch(r.id, { planned_ms: v }); }} />)}</td>
                <td className="p-2 font-mono text-xs" data-testid={`section-avg-${r.id}`}>{fmtMs(r.avg_ms)}</td>
                {ro.runs.map((run_) => {
                  const a = r.actual_ms[run_.id];
                  const delta = a != null && r.planned_ms ? a - r.planned_ms : null;
                  return <td key={run_.id} className="p-2 font-mono text-xs">{fmtMs(a)}{delta != null && <span className={delta > 0 ? "ml-1 text-destructive" : "ml-1 text-emerald-400"}>{delta > 0 ? "+" : "−"}{fmtMs(Math.abs(delta))}</span>}</td>;
                })}
                <td className="whitespace-nowrap p-2 text-right">
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("Move up")} data-testid={`section-up-${r.id}`} onClick={() => move(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("Move down")} data-testid={`section-down-${r.id}`} onClick={() => move(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("Remove")} data-testid={`section-delete-${r.id}`} onClick={() => http.delete(`/sections/${r.id}`).then(done).catch(err)}><Trash2 className="h-3.5 w-3.5" /></Button>
                </td>
              </tr>
            ))}
            {!ro.rows.length && <tr><td colSpan={7} className="p-6 text-center text-sm text-muted-foreground" data-testid="running-order-empty">{t("No acts or scenes yet. Add the running order above or apply a template.")}</td></tr>}
          </tbody>
          <tfoot><tr className="border-t bg-card"><td /><td className="p-2 text-xs font-semibold">{t("Total planned")}</td><td /><td className="p-2 font-mono text-xs font-semibold" data-testid="running-order-total">{fmtMs(ro.total_planned_ms)}</td><td colSpan={ro.runs.length + 2} /></tr></tfoot>
        </table>
      </div>
    </div>
  );
}
