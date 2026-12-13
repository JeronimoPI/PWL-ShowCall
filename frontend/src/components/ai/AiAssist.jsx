import { useCallback, useEffect, useState } from "react";
import { Sparkles, Check, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { http } from "@/lib/api";

const KINDS = ["detect_marks", "categorize", "summarize", "suggest_tasks", "conflicts", "translate"];
const Sel = ({ value, onChange, items, testid, w = "w-56" }) => (
  <Select value={value} onValueChange={onChange}><SelectTrigger className={`h-8 text-xs ${w}`} data-testid={testid}><SelectValue /></SelectTrigger>
    <SelectContent>{items.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
);

function describe(s, t) {
  const p = s.payload || {};
  if (s.kind === "detect_marks") return `${p.category} · “${p.quote}” → ${p.title}`;
  if (s.kind === "categorize") return `${p.display} → ${p.category}`;
  if (s.kind === "translate") return `${p.display}: ${p.original} → ${p.title} (${p.lang})`;
  if (s.kind === "conflicts") return `${(p.displays || []).join(", ")}: ${p.text}`;
  return `${p.title}${p.text ? ` — ${p.text}` : ""}`;
}

function Suggestion({ s, t, err, reload }) {
  const [title, setTitle] = useState(s.payload?.title || "");
  const decide = (ok) => (ok ? http.post(`/ai/suggestions/${s.id}/accept`, { edits: title && title !== s.payload?.title ? { title } : {} }) : http.post(`/ai/suggestions/${s.id}/reject`))
    .then(() => { if (ok) toast.success(t("Accepted")); reload(); }).catch(err);
  return (
    <li className={`space-y-1.5 border-b py-2 text-sm ${s.status !== "pending" ? "opacity-60" : ""}`} data-testid={`ai-sug-${s.id}`}>
      <div className="flex items-start gap-2">
        <span className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase ${s.status === "accepted" ? "border-emerald-500/60 text-emerald-400" : s.status === "invalid" ? "border-destructive/60 text-destructive" : "border-border text-muted-foreground"}`} data-testid={`ai-sug-status-${s.id}`}>{t(`sug.${s.status}`)}</span>
        <p className="flex-1">{s.payload ? describe(s, t) : <span className="text-muted-foreground">{t(s.problem)} · <code className="text-[10px]">{s.raw}</code></span>}</p>
      </div>
      {s.payload?.reason && <p className="pl-2 text-xs text-muted-foreground">{s.payload.reason}</p>}
      {s.status === "pending" && (
        <div className="flex gap-2">
          {"title" in (s.payload || {}) && <Input value={title} onChange={(e) => setTitle(e.target.value)} className="h-8 flex-1 text-xs" data-testid={`ai-sug-title-${s.id}`} />}
          <Button size="sm" className="h-8 text-xs" onClick={() => decide(true)} data-testid={`ai-sug-accept-${s.id}`}><Check className="mr-1 h-3.5 w-3.5" />{t("Accept")}</Button>
          <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => decide(false)} data-testid={`ai-sug-reject-${s.id}`}><X className="mr-1 h-3.5 w-3.5" />{t("Reject")}</Button>
        </div>
      )}
    </li>
  );
}

// Analyse a selection or the whole script; every result is a suggestion that changes nothing until a person accepts it (F14).
export function AiAssist({ pid, scripts, enabled, paused, t, err }) {
  const [f, setF] = useState({ kind: "detect_marks", script_id: scripts[0]?.id || "", lang: "en", question: "" });
  const [blocks, setBlocks] = useState([]);
  const [sel, setSel] = useState([]);
  const [runs, setRuns] = useState([]);
  const [cur, setCur] = useState(null);
  const [busy, setBusy] = useState(false);
  const loadRuns = useCallback(() => http.get(`/productions/${pid}/ai/runs`).then((r) => setRuns(r.data)).catch(err), [pid, err]);
  const open = useCallback((id) => http.get(`/ai/runs/${id}`).then((r) => setCur(r.data)).catch(err), [err]);
  useEffect(() => { loadRuns(); }, [loadRuns]);
  useEffect(() => { if (!f.script_id && scripts[0]) setF((x) => ({ ...x, script_id: scripts[0].id })); }, [scripts]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (f.script_id) http.get(`/scripts/${f.script_id}`).then((r) => setBlocks((r.data.blocks || []).filter((b) => b.text?.trim()))).catch(() => {}); setSel([]); }, [f.script_id]);
  const run = () => {
    setBusy(true);
    http.post(`/productions/${pid}/ai/runs`, { ...f, block_ids: sel }).then((r) => { setCur(r.data); loadRuns(); }).catch(err).finally(() => setBusy(false));
  };
  return (
    <div className="grid min-h-0 flex-1 gap-0 lg:grid-cols-[420px_1fr]" data-testid="ai-assist">
      <section className="space-y-3 border-r p-4">
        <Sel value={f.kind} onChange={(v) => setF({ ...f, kind: v })} items={KINDS.map((k) => [k, t(`kind.${k}`)])} testid="ai-kind-select" w="w-full" />
        <Sel value={f.script_id} onChange={(v) => setF({ ...f, script_id: v })} items={scripts.map((s) => [s.id, s.name])} testid="ai-script-select" w="w-full" />
        {f.kind === "translate" && <Sel value={f.lang} onChange={(v) => setF({ ...f, lang: v })} items={[["en", "English"], ["nl", "Nederlands"], ["fr", "Français"], ["de", "Deutsch"]]} testid="ai-lang-select" />}
        <Input value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} placeholder={t("Focus (optional)")} className="h-8 text-xs" data-testid="ai-question-input" />
        <p className="eyebrow">{sel.length ? `${t("Selection")}: ${sel.length}` : t("Batch: whole script")}</p>
        <ul className="max-h-[42vh] overflow-y-auto rounded border" data-testid="ai-block-list">
          {blocks.slice(0, 400).map((b) => (
            <li key={b.id} className="flex items-start gap-2 border-b px-2 py-1 text-xs">
              <Checkbox checked={sel.includes(b.id)} onCheckedChange={() => setSel((s) => (s.includes(b.id) ? s.filter((x) => x !== b.id) : [...s, b.id]))} data-testid={`ai-block-${b.id}`} />
              <span className="line-clamp-2">{b.text}</span>
            </li>
          ))}
        </ul>
        <Button className="w-full" disabled={!enabled || busy} onClick={run} data-testid="ai-run-btn">{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Sparkles className="mr-1.5 h-4 w-4" />}{t("Ask for suggestions")}</Button>
        {!enabled && <p className="text-xs text-[hsl(var(--gold))]" data-testid="ai-off-hint">{paused ? t("AI is paused while a show session runs") : t("AI is off for this production. Turn it on in Settings.")}</p>}
      </section>
      <section className="min-h-0 overflow-y-auto p-4">
        <div className="mb-3 flex flex-wrap gap-1.5" data-testid="ai-run-list">
          {runs.slice(0, 12).map((r) => (
            <button key={r.id} onClick={() => open(r.id)} data-testid={`ai-run-${r.id}`} className={`rounded border px-2 py-1 text-left text-[11px] transition-colors hover:bg-accent/40 ${cur?.id === r.id ? "border-primary" : ""}`}>
              {t(`kind.${r.kind}`)} · {r.suggestions}{r.cached ? ` · ${t("cache")}` : ""}
            </button>
          ))}
        </div>
        {cur ? <>
          <p className="mb-2 font-mono text-[11px] text-muted-foreground" data-testid="ai-run-meta">{cur.provider} · {cur.model} · {cur.scope === "batch" ? t("batch") : t("selection")} · {cur.input_tokens}/{cur.output_tokens} tokens · ${cur.cost}{cur.cached ? ` · ${t("from cache")}` : ""}{cur.truncated ? ` · ${t("text truncated")}` : ""}</p>
          {cur.items.length === 0 && <p className="text-sm text-muted-foreground">{t("No suggestions.")}</p>}
          <ul data-testid="ai-suggestions">{cur.items.map((s) => <Suggestion key={s.id} s={s} t={t} err={err} reload={() => open(cur.id)} />)}</ul>
        </> : <p className="text-sm text-muted-foreground">{t("Suggestions appear here for review.")}</p>}
      </section>
    </div>
  );
}

export function AiUsage({ pid, t }) {
  const [u, setU] = useState(null);
  useEffect(() => { http.get(`/productions/${pid}/ai/usage`).then((r) => setU(r.data)).catch(() => {}); }, [pid]);
  if (!u) return null;
  return (
    <div className="max-w-3xl space-y-3 p-6" data-testid="ai-usage">
      <p className="font-mono text-2xl" data-testid="ai-total-cost">${u.total_cost.toFixed(4)}{u.budget_usd > 0 && <span className="text-sm text-muted-foreground"> / ${u.budget_usd}</span>}</p>
      <table className="w-full text-xs"><thead className="text-left text-muted-foreground"><tr>{["Month", "Provider", "Runs", "From cache", "Tokens in", "Tokens out", "Cost"].map((h) => <th key={h} className="border-b py-1 font-medium">{t(h)}</th>)}</tr></thead>
        <tbody>{u.by_month.map((r) => <tr key={r.month + r.provider} className="border-b font-mono"><td className="py-1">{r.month}</td><td>{r.provider}</td><td>{r.runs}</td><td>{r.cached}</td><td>{r.input_tokens}</td><td>{r.output_tokens}</td><td>${r.cost.toFixed(4)}</td></tr>)}</tbody></table>
    </div>
  );
}
