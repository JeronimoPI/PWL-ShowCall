import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, Plug, Unplug, FlaskConical, ShieldAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http } from "@/lib/api";

const Sel = ({ value, onChange, items, testid, w = "w-40" }) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger className={`h-8 text-xs ${w}`} data-testid={testid}><SelectValue /></SelectTrigger>
    <SelectContent>{items.map(([v, l, dis]) => <SelectItem key={v} value={v} disabled={dis}>{l}</SelectItem>)}</SelectContent>
  </Select>
);
const VAL = { mock: "border-sky-400/60 text-sky-300", loopback: "border-[hsl(var(--gold))]/60 text-[hsl(var(--gold))]", planned: "border-border text-muted-foreground" };
const SAFE = ["MOT", "SFX"];

function DeviceRow({ d, t, err, reload }) {
  const put = (over) => http.put(`/output-devices/${d.id}`, { ...d, ...over }).then(reload).catch(err);
  const op = (o) => http.post(`/output-devices/${d.id}/${o}`, {}).then((r) => { toast.message(`${d.name}: ${r.data.connected ? t("connected") : t("not connected")}${r.data.last_error ? ` · ${r.data.last_error}` : ""}`); reload(); }).catch(err);
  return (
    <li className="flex flex-wrap items-center gap-2 border-b py-2 text-xs" data-testid={`device-row-${d.id}`}>
      <span className="w-40 truncate font-semibold">{d.name}</span>
      <span className="w-28 font-mono">{d.protocol}{d.host && ` ${d.host}:${d.port}`}</span>
      <span className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase ${VAL[d.validation]}`} data-testid={`device-validation-${d.id}`}>{t(`val.${d.validation}`)}</span>
      {d.protocol === "mock" && <Sel value={d.behaviour} onChange={(b) => put({ behaviour: b })} items={["deliver", "fail", "timeout", "no_feedback"].map((b) => [b, t(`beh.${b}`)])} testid={`device-behaviour-${d.id}`} w="w-36" />}
      <span className={d.connected ? "text-emerald-400" : "text-muted-foreground"} data-testid={`device-connected-${d.id}`}>{d.connected ? t("connected") : t("not connected")}</span>
      <label className="flex items-center gap-1"><Switch checked={d.enabled} onCheckedChange={(x) => put({ enabled: x })} data-testid={`device-enabled-${d.id}`} />{t("enabled")}</label>
      <div className="ml-auto flex gap-1">
        <Button size="sm" variant="ghost" className="h-7 text-xs" data-testid={`device-connect-${d.id}`} onClick={() => op("connect")}><Plug className="mr-1 h-3 w-3" />{t("Connect")}</Button>
        <Button size="sm" variant="ghost" className="h-7 text-xs" data-testid={`device-disconnect-${d.id}`} onClick={() => op("disconnect")}><Unplug className="mr-1 h-3 w-3" />{t("Disconnect")}</Button>
        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("Remove")} data-testid={`device-delete-${d.id}`} onClick={() => http.delete(`/output-devices/${d.id}`).then(reload).catch(err)}><Trash2 className="h-3.5 w-3.5" /></Button>
      </div>
    </li>
  );
}

function NewDevice({ pid, protos, t, err, reload }) {
  const blank = { name: "", protocol: "mock", host: "127.0.0.1", port: 9000, behaviour: "deliver", timeout_ms: 2000, enabled: true };
  const [f, setF] = useState(blank);
  const add = () => http.post(`/productions/${pid}/output-devices`, { ...f, port: Number(f.port) || 0, host: f.protocol === "mock" ? "" : f.host }).then(() => { setF(blank); reload(); }).catch(err);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="device-new-form">
      <Input className="h-8 w-40 text-xs" placeholder={t("Device name")} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="device-name-input" />
      <Sel value={f.protocol} onChange={(p) => setF({ ...f, protocol: p })} items={protos.map((p) => [p.key, `${p.label}${p.status === "planned" ? ` — ${t("after hardware trial")}` : ""}`, p.status === "planned"])} testid="device-protocol-select" w="w-60" />
      {f.protocol !== "mock" && <>
        <Input className="h-8 w-32 font-mono text-xs" placeholder="192.168.1.20" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} data-testid="device-host-input" />
        <Input className="h-8 w-20 font-mono text-xs" placeholder="port" value={f.port} onChange={(e) => setF({ ...f, port: e.target.value })} data-testid="device-port-input" />
      </>}
      <Button size="sm" className="h-8 text-xs" disabled={!f.name} data-testid="device-add-btn" onClick={add}><Plus className="mr-1 h-3.5 w-3.5" />{t("Add device")}</Button>
    </div>
  );
}

function NewMap({ pid, devices, marks, cats, t, err, reload }) {
  const blank = { device_id: "", scope: "mark", target_id: "", address: "/cue/go", args: "", payload: "", delay_ms: 0, enabled: true };
  const [f, setF] = useState(blank);
  const safeCats = new Set(cats.filter((c) => SAFE.includes(c.prefix) || c.safety).map((c) => c.id));
  const targets = f.scope === "mark" ? marks.map((m) => [m.id, `${m.display} · ${m.title || ""}`, safeCats.has(m.category_id)]) : cats.map((c) => [c.id, `${c.prefix} · ${c.name}`, safeCats.has(c.id)]);
  const args = f.args.split(",").map((s) => s.trim()).filter(Boolean).map((s) => (Number.isNaN(Number(s)) ? s : Number(s)));
  const add = () => http.post(`/productions/${pid}/output-maps`, { ...f, args, delay_ms: Number(f.delay_ms) || 0 }).then(() => { setF({ ...blank, device_id: f.device_id }); reload(); }).catch(err);
  const sim = () => http.post(`/output-devices/${f.device_id}/simulate`, { address: f.address, args, payload: f.payload }).then((r) => toast.message(`${t("Simulation")}: ${r.data.status} ${r.data.errors?.join("; ") || ""} · ${r.data.wire}`)).catch(err);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="map-new-form">
      <Sel value={f.device_id} onChange={(x) => setF({ ...f, device_id: x })} items={devices.map((d) => [d.id, d.name])} testid="map-device-select" />
      <Sel value={f.scope} onChange={(x) => setF({ ...f, scope: x, target_id: "" })} items={[["mark", t("Mark")], ["category", t("Category")]]} testid="map-scope-select" w="w-28" />
      <Sel value={f.target_id} onChange={(x) => setF({ ...f, target_id: x })} items={targets} testid="map-target-select" w="w-56" />
      <Input className="h-8 w-36 font-mono text-xs" placeholder="/address" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} data-testid="map-address-input" />
      <Input className="h-8 w-28 font-mono text-xs" placeholder={t("args: 1, 0.5")} value={f.args} onChange={(e) => setF({ ...f, args: e.target.value })} data-testid="map-args-input" />
      <Input className="h-8 w-32 font-mono text-xs" placeholder={t("payload")} value={f.payload} onChange={(e) => setF({ ...f, payload: e.target.value })} data-testid="map-payload-input" />
      <Input className="h-8 w-24 font-mono text-xs" placeholder="delay ms" value={f.delay_ms} onChange={(e) => setF({ ...f, delay_ms: e.target.value })} data-testid="map-delay-input" />
      <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!f.device_id} data-testid="map-simulate-btn" onClick={sim}><FlaskConical className="mr-1 h-3.5 w-3.5" />{t("Simulate")}</Button>
      <Button size="sm" className="h-8 text-xs" disabled={!f.device_id || !f.target_id} data-testid="map-add-btn" onClick={add}><Plus className="mr-1 h-3.5 w-3.5" />{t("Add action")}</Button>
    </div>
  );
}

// Devices, mappings (several actions per Mark, delay) and adapter validation status (F08). Configuration needs the admin right.
export function Outputs({ pid, marks, cats, t, err }) {
  const [protos, setProtos] = useState([]);
  const [devices, setDevices] = useState([]);
  const [maps, setMaps] = useState([]);
  const reload = useCallback(() => Promise.all([http.get(`/productions/${pid}/output-devices`), http.get(`/productions/${pid}/output-maps`)])
    .then(([d, m]) => { setDevices(d.data); setMaps(m.data); }).catch(err), [pid, err]);
  useEffect(() => { http.get("/adapters/protocols").then((r) => setProtos(r.data)); reload(); }, [reload]);
  const label = (mp) => (mp.scope === "mark" ? marks.find((m) => m.id === mp.target_id)?.display : cats.find((c) => c.id === mp.target_id)?.prefix) || "?";
  return (
    <div className="space-y-8 p-4" data-testid="outputs-panel">
      <p className="flex max-w-3xl items-start gap-2 rounded border border-[hsl(var(--gold))]/40 bg-[hsl(var(--gold))]/5 p-3 text-xs" data-testid="outputs-safety-note">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--gold))]" />{t("outputs.safety")}
      </p>
      <section className="space-y-2">
        <p className="eyebrow">{t("Devices")}</p>
        <ul>{devices.map((d) => <DeviceRow key={d.id} d={d} t={t} err={err} reload={reload} />)}</ul>
        <NewDevice pid={pid} protos={protos} t={t} err={err} reload={reload} />
      </section>
      <section className="space-y-2">
        <p className="eyebrow">{t("Actions per Mark or category")}</p>
        <ul>
          {maps.map((mp) => (
            <li key={mp.id} className="flex items-center gap-3 border-b py-1.5 font-mono text-xs" data-testid={`map-row-${mp.id}`}>
              <span className="w-24">{label(mp)}</span><span className="w-32 truncate">{devices.find((d) => d.id === mp.device_id)?.name}</span>
              <span className="flex-1 truncate">{mp.address} {mp.args?.join(" ")} {mp.payload}</span>{mp.delay_ms > 0 && <span>+{mp.delay_ms} ms</span>}
              <Switch checked={mp.enabled} onCheckedChange={(x) => http.put(`/output-maps/${mp.id}`, { ...mp, enabled: x }).then(reload).catch(err)} data-testid={`map-enabled-${mp.id}`} />
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("Remove")} data-testid={`map-delete-${mp.id}`} onClick={() => http.delete(`/output-maps/${mp.id}`).then(reload).catch(err)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </li>
          ))}
        </ul>
        {devices.length > 0 ? <NewMap pid={pid} devices={devices} marks={marks} cats={cats} t={t} err={err} reload={reload} /> : <p className="text-xs text-muted-foreground">{t("Add a device first.")}</p>}
      </section>
    </div>
  );
}
