import { useEffect, useState } from "react";
import { Plus, Copy, Trash2, ShieldAlert, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http } from "@/lib/api";
import { markLabel } from "./util";
import { DepGraph } from "./DepGraph";

const Sel = ({ value, onChange, items, testid, w = "w-44", ph }) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger className={`h-8 text-xs ${w}`} data-testid={testid}><SelectValue placeholder={ph} /></SelectTrigger>
    <SelectContent>{items.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
  </Select>
);

function GroupCard({ g, groups, marks, t, err, onChange, session }) {
  const [add, setAdd] = useState("");
  const [st, setSt] = useState(null);
  const byId = Object.fromEntries(marks.map((m) => [m.id, m]));
  const body = (over) => ({ ...g, ...over });
  const put = (over) => http.put(`/groups/${g.id}`, body(over)).then(onChange).catch(err);
  useEffect(() => { http.get(`/groups/${g.id}/status`, { params: { session } }).then((r) => setSt(r.data)).catch(() => {}); }, [g, session]);
  const confirm = (mid) => http.post(`/groups/${g.id}/confirmations`, { session, mark_id: mid }).then((r) => setSt(r.data)).catch(err);
  return (
    <div className={`space-y-2 rounded border p-3 ${g.enabled ? "" : "opacity-60"}`} data-testid={`group-card-${g.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex-1 text-sm font-semibold">{g.name}{g.parent_id && <span className="ml-1 text-xs text-muted-foreground">⊂ {groups.find((x) => x.id === g.parent_id)?.name}</span>}</span>
        <Sel value={g.mode} onChange={(v) => put({ mode: v })} items={[["parallel", t("parallel")], ["sequential", t("sequential")]]} testid={`group-mode-${g.id}`} w="w-32" />
        <label className="flex items-center gap-1 text-xs"><Switch checked={g.enabled} onCheckedChange={(v) => put({ enabled: v })} data-testid={`group-enabled-${g.id}`} />{t("active")}</label>
        <label className="flex items-center gap-1 text-xs"><Switch checked={g.optional} onCheckedChange={(v) => put({ optional: v })} data-testid={`group-optional-${g.id}`} />{t("optional")}</label>
        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("Duplicate")} data-testid={`group-duplicate-${g.id}`} onClick={() => http.post(`/groups/${g.id}/duplicate`).then(onChange).catch(err)}><Copy className="h-3.5 w-3.5" /></Button>
        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("Remove")} data-testid={`group-delete-${g.id}`} onClick={() => http.delete(`/groups/${g.id}`).then(onChange).catch(err)}><Trash2 className="h-3.5 w-3.5" /></Button>
      </div>
      <ul className="space-y-1">
        {g.members.map((m, i) => {
          const c = st?.members?.[m.mark_id];
          return (
            <li key={m.mark_id} className="flex items-center gap-2 text-xs" data-testid={`group-member-${g.id}-${m.mark_id}`}>
              <span className="w-5 font-mono text-muted-foreground">{g.mode === "sequential" ? i + 1 : "∥"}</span>
              <span className="flex-1 truncate">{byId[m.mark_id] ? markLabel(byId[m.mark_id]) : m.mark_id}{g.master_mark_id === m.mark_id && <b className="ml-1 text-primary">master</b>}</span>
              {c ? <span className="text-emerald-400" data-testid={`group-confirmed-${g.id}-${m.mark_id}`}><Check className="inline h-3 w-3" /> {c.by}</span>
                : <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" data-testid={`group-confirm-${g.id}-${m.mark_id}`} onClick={() => confirm(m.mark_id)}>{t("Confirm")}</Button>}
              <button aria-label={t("Remove")} className="text-muted-foreground" data-testid={`group-member-remove-${g.id}-${m.mark_id}`} onClick={() => put({ members: g.members.filter((x) => x.mark_id !== m.mark_id) })}><Trash2 className="h-3 w-3" /></button>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-muted-foreground" data-testid={`group-status-${g.id}`}>{st?.confirmed ? t("All members confirmed for this session") : `${st?.pending?.length ?? "…"} ${t("member(s) still need their own confirmation")}`}</p>
      <div className="flex gap-2">
        <Sel value={add} onChange={setAdd} items={marks.filter((m) => !g.members.some((x) => x.mark_id === m.id)).map((m) => [m.id, markLabel(m)])} testid={`group-add-member-${g.id}`} w="w-64" ph={t("Add Mark…")} />
        <Button size="sm" className="h-8" disabled={!add} data-testid={`group-add-member-btn-${g.id}`} onClick={() => { put({ members: [...g.members, { mark_id: add }] }); setAdd(""); }}><Plus className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  );
}

export function Groups({ pid, t, err, marks, catMap }) {
  const [groups, setGroups] = useState([]);
  const [deps, setDeps] = useState([]);
  const [variants, setVariants] = useState([]);
  const [variant, setVariant] = useState("none");
  const [gname, setGname] = useState("");
  const [gparent, setGparent] = useState("none");
  const [dep, setDep] = useState({ from_mark_id: "", to_mark_id: "", kind: "finish_start", delay_ms: 0 });
  const [vname, setVname] = useState("");
  const [session, setSession] = useState(() => `${new Date().toISOString().slice(0, 10)} ${t("show")}`);
  const [tick, setTick] = useState(0);
  const load = () => Promise.all([http.get(`/productions/${pid}/groups`).then((r) => setGroups(r.data)), http.get(`/productions/${pid}/dependencies`).then((r) => setDeps(r.data)),
    http.get(`/productions/${pid}/variants`).then((r) => setVariants(r.data))]).then(() => setTick((x) => x + 1)).catch(err);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = Object.fromEntries(marks.map((m) => [m.id, m]));
  const mItems = marks.map((m) => [m.id, markLabel(m)]);
  const v = variants.find((x) => x.id === variant);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4" data-testid="groups">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2 rounded border p-3">
          <Input className="h-8 w-48 text-xs" placeholder={t("Group name")} value={gname} onChange={(e) => setGname(e.target.value)} data-testid="group-name-input" />
          <Sel value={gparent} onChange={setGparent} items={[["none", t("Top level")], ...groups.map((g) => [g.id, g.name])]} testid="group-parent-select" w="w-40" />
          <Button size="sm" className="h-8" disabled={!gname.trim()} data-testid="group-create-btn"
            onClick={() => http.post(`/productions/${pid}/groups`, { name: gname, parent_id: gparent === "none" ? null : gparent }).then(() => { setGname(""); load(); }).catch(err)}><Plus className="mr-1 h-4 w-4" />{t("Group")}</Button>
          <span className="flex-1" />
          <Input className="h-8 w-48 text-xs" value={session} onChange={(e) => setSession(e.target.value)} data-testid="group-session-input" title={t("Session for confirmations")} />
        </div>
        {groups.map((g) => <GroupCard key={g.id} g={g} groups={groups} marks={marks} t={t} err={err} onChange={load} session={session} />)}
        {!groups.length && <p className="text-sm text-muted-foreground" data-testid="groups-empty">{t("No groups yet.")}</p>}
      </div>
      <div className="space-y-3">
        <div className="space-y-2 rounded border p-3" data-testid="dependency-form">
          <p className="eyebrow">{t("Dependencies")}</p>
          <div className="flex flex-wrap gap-2">
            <Sel value={dep.from_mark_id} onChange={(x) => setDep({ ...dep, from_mark_id: x })} items={mItems} testid="dep-from-select" ph={t("From…")} />
            <Sel value={dep.to_mark_id} onChange={(x) => setDep({ ...dep, to_mark_id: x })} items={mItems} testid="dep-to-select" ph={t("To…")} />
            <Sel value={dep.kind} onChange={(x) => setDep({ ...dep, kind: x })} items={["finish_start", "start_start", "confirm", "safety"].map((k) => [k, t(`dep.${k}`)])} testid="dep-kind-select" w="w-36" />
            <Input type="number" min={0} className="h-8 w-24 text-xs" value={dep.delay_ms} onChange={(e) => setDep({ ...dep, delay_ms: Number(e.target.value) })} data-testid="dep-delay-input" title="ms" />
            <Button size="sm" className="h-8" disabled={!dep.from_mark_id || !dep.to_mark_id} data-testid="dep-create-btn" onClick={() => http.post(`/productions/${pid}/dependencies`, dep).then(load).catch(err)}><Plus className="h-4 w-4" /></Button>
          </div>
          <ul className="divide-y text-xs" data-testid="dep-list">
            {deps.map((d) => (
              <li key={d.id} className="flex items-center gap-2 py-1.5" data-testid={`dep-row-${d.id}`}>
                <span className="flex-1 font-mono">{byId[d.from_mark_id]?.display} → {byId[d.to_mark_id]?.display} <span className="text-muted-foreground">{t(`dep.${d.kind}`)}{d.delay_ms ? ` +${d.delay_ms}ms` : ""}</span>
                  {d.overrides?.length > 0 && <span className="ml-1 text-[hsl(var(--gold))]">· {d.overrides.length} override</span>}</span>
                <Button size="sm" variant="outline" className="h-6 px-2 text-[11px]" data-testid={`dep-override-${d.id}`}
                  onClick={() => { const r = window.prompt(t("Reason for the communication override")); if (r) http.post(`/dependencies/${d.id}/override`, { session, reason: r }).then(load).catch(err); }}>
                  {d.kind === "safety" && <ShieldAlert className="mr-1 h-3 w-3 text-destructive" />}{t("Override")}</Button>
                <button aria-label={t("Remove")} className="text-muted-foreground" data-testid={`dep-delete-${d.id}`} onClick={() => http.delete(`/dependencies/${d.id}`).then(load).catch(err)}><Trash2 className="h-3 w-3" /></button>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-muted-foreground">{t("Overrides only skip a communicative wait. Safety dependencies and motion/SFX Marks can never be overridden; safety stays in the certified external system.")}</p>
        </div>
        <div className="space-y-2 rounded border p-3" data-testid="variants">
          <div className="flex flex-wrap items-center gap-2">
            <p className="eyebrow flex-1">{t("Variants")}</p>
            <Sel value={variant} onChange={setVariant} items={[["none", t("All Marks (no variant)")], ...variants.map((x) => [x.id, `${x.name}${x.location ? ` · ${x.location}` : ""}`])]} testid="variant-select" w="w-56" />
            <Input className="h-8 w-40 text-xs" placeholder={t("New variant")} value={vname} onChange={(e) => setVname(e.target.value)} data-testid="variant-name-input" />
            <Button size="sm" className="h-8" disabled={!vname.trim()} data-testid="variant-create-btn" onClick={() => http.post(`/productions/${pid}/variants`, { name: vname }).then((r) => { setVname(""); setVariant(r.data.id); load(); }).catch(err)}><Plus className="h-4 w-4" /></Button>
          </div>
          {v && (
            <div className="max-h-40 space-y-1 overflow-auto text-xs" data-testid="variant-marks">
              {marks.map((m) => (
                <label key={m.id} className="flex items-center gap-2"><Switch checked={v.marks[m.id] !== false} data-testid={`variant-mark-${m.id}`}
                  onCheckedChange={(on) => http.put(`/variants/${v.id}`, { name: v.name, location: v.location, marks: { ...v.marks, [m.id]: on } }).then(load).catch(err)} />{markLabel(m)}</label>
              ))}
            </div>
          )}
        </div>
        <DepGraph pid={pid} t={t} catMap={catMap} variant={variant === "none" ? null : variant} tick={tick} />
      </div>
    </div>
  );
}
