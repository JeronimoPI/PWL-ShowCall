import { useEffect, useState } from "react";
import { ShieldAlert, KeyRound, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http } from "@/lib/api";

const Row = ({ label, hint, children }) => (
  <div className="grid gap-1 sm:grid-cols-[220px_1fr] sm:items-start"><div><p className="text-sm">{label}</p>{hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}</div><div>{children}</div></div>
);

function KeyField({ pid, provider, last4, t, err, reload, before }) {
  const [v, setV] = useState("");
  const save = (key) => before().then(() => http.put(`/productions/${pid}/ai/keys`, { provider, key })).then(() => { setV(""); reload(); toast.success(t("Saved")); }).catch(err);
  return (
    <div className="flex items-center gap-2">
      <Input type="password" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} placeholder={last4 ? `•••• ${last4}` : t("Paste API key")} className="h-8 w-72 font-mono text-xs" data-testid="ai-key-input" />
      <Button size="sm" className="h-8 text-xs" disabled={!v} onClick={() => save(v)} data-testid="ai-key-save"><KeyRound className="mr-1 h-3.5 w-3.5" />{t("Save key")}</Button>
      {last4 && <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => save("")} data-testid="ai-key-remove">{t("Remove key")}</Button>}
    </div>
  );
}

// AI settings (F14): opt-in per production, consent for cloud providers, write-only keys, instructions per category, prices, budget.
export function AiSettings({ pid, cats, providers, t, err, onChange }) {
  const [s, setS] = useState(null);
  const load = () => http.get(`/productions/${pid}/ai/settings`).then((r) => { setS(r.data); onChange?.(r.data); }).catch(err);
  useEffect(() => { load(); }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return null;
  const p = providers.find((x) => x.key === s.provider) || {};
  const save = (patch = {}) => {
    const { keys, ...body } = { ...s, ...patch };
    return http.put(`/productions/${pid}/ai/settings`, body).then((r) => { setS(r.data); onChange?.(r.data); toast.success(t("Saved")); }).catch(err);
  };
  const price = s.prices[s.provider] || p.price || [0, 0];
  return (
    <div className="max-w-4xl space-y-5 p-6" data-testid="ai-settings">
      <p className="flex items-start gap-2 rounded border border-[hsl(var(--gold))]/40 bg-[hsl(var(--gold))]/5 p-3 text-xs" data-testid="ai-privacy-note">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[hsl(var(--gold))]" />{t("ai.privacy")}
      </p>
      <Row label={t("AI for this production")} hint={t("Off = no provider traffic at all.")}>
        <label className="flex items-center gap-2 text-sm"><Switch checked={s.enabled} onCheckedChange={(v) => save({ enabled: v })} data-testid="ai-enabled-switch" />{s.enabled ? t("On") : t("Off")}</label>
      </Row>
      <Row label={t("Provider")}>
        <Select value={s.provider} onValueChange={(v) => setS({ ...s, provider: v, model: "" })}>
          <SelectTrigger className="h-8 w-64" data-testid="ai-provider-select"><SelectValue /></SelectTrigger>
          <SelectContent>{providers.filter((x) => !x.planned).map((x) => <SelectItem key={x.key} value={x.key}>{t(x.label)}</SelectItem>)}</SelectContent>
        </Select>
      </Row>
      {p.cloud && <>
        <Row label={t("Consent for external transfer")} hint={t("Required before any text is sent to a cloud provider.")}>
          <label className="flex items-center gap-2 text-sm"><Switch checked={s.consent} onCheckedChange={(v) => save({ consent: v })} data-testid="ai-consent-switch" />{s.consent ? t("Allowed") : t("Not allowed")}</label>
        </Row>
        <Row label={t("API key")} hint={t("Stored only on this host, never shown, exported or packaged.")}><KeyField pid={pid} provider={s.provider} last4={s.keys[s.provider]} t={t} err={err} reload={load} before={() => { const { keys, ...body } = s; return http.put(`/productions/${pid}/ai/settings`, body); }} /></Row>
      </>}
      {s.provider === "ollama" && <Row label={t("Ollama address")} hint={t("Loopback or LAN IP only.")}><Input value={s.base_url} onChange={(e) => setS({ ...s, base_url: e.target.value })} className="h-8 w-72 font-mono text-xs" data-testid="ai-base-url-input" /></Row>}
      <Row label={t("Model")}><Input value={s.model} placeholder={p.model} onChange={(e) => setS({ ...s, model: e.target.value })} className="h-8 w-72 font-mono text-xs" data-testid="ai-model-input" /></Row>
      <Row label={t("Price per 1M tokens (in / out)")} hint={t("For the cost overview; check your provider's current prices.")}>
        <div className="flex gap-2">{[0, 1].map((i) => <Input key={i} type="number" step="0.01" value={price[i]} className="h-8 w-28 font-mono text-xs" data-testid={`ai-price-${i}`}
          onChange={(e) => { const n = [...price]; n[i] = Number(e.target.value); setS({ ...s, prices: { ...s.prices, [s.provider]: n } }); }} />)}</div>
      </Row>
      <Row label={t("Budget (USD, 0 = none)")}><Input type="number" value={s.budget_usd} onChange={(e) => setS({ ...s, budget_usd: Number(e.target.value) })} className="h-8 w-28 font-mono text-xs" data-testid="ai-budget-input" /></Row>
      <Row label={t("Pause during show")} hint={t("No AI calls while a show-mode session runs.")}><Switch checked={s.pause_during_show} onCheckedChange={(v) => setS({ ...s, pause_during_show: v })} data-testid="ai-pause-switch" /></Row>
      <Row label={t("Instructions")}><Textarea value={s.instructions} onChange={(e) => setS({ ...s, instructions: e.target.value })} className="min-h-[60px] text-sm" data-testid="ai-instructions-input" /></Row>
      <Row label={t("Instructions per category")}>
        <div className="space-y-1.5">{cats.map((c) => (
          <div key={c.id} className="flex items-center gap-2"><span className="w-12 font-mono text-xs">{c.prefix}</span>
            <Input value={s.category_instructions[c.id] || ""} onChange={(e) => setS({ ...s, category_instructions: { ...s.category_instructions, [c.id]: e.target.value } })} className="h-8 text-xs" data-testid={`ai-cat-instr-${c.prefix}`} /></div>
        ))}</div>
      </Row>
      <Button onClick={() => save()} data-testid="ai-settings-save"><Save className="mr-1.5 h-4 w-4" />{t("Save settings")}</Button>
    </div>
  );
}
