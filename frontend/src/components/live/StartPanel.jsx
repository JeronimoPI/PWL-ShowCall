import { useEffect, useState } from "react";
import { PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { localDate, fmtDateTime } from "@/components/plan/util";

const MODE_HINT = { rehearsal: "mode.rehearsal.hint", show: "mode.show.hint", practice: "mode.practice.hint" };

export function StartPanel({ sessions, variants, scripts, onStart, onOpen, t }) {
  const [f, setF] = useState({ name: `${localDate()} ${t("rehearsal")}`, mode: "rehearsal", variant_id: "none", script_id: scripts[0]?.id || "none" });
  useEffect(() => { if (scripts.length) setF((x) => (scripts.some((s) => s.id === x.script_id) ? x : { ...x, script_id: scripts[0].id })); }, [scripts]);
  return (
    <div className="grid gap-10 p-6 lg:grid-cols-[minmax(0,420px)_1fr]" data-testid="live-start-panel">
      <section className="space-y-3">
        <p className="eyebrow">{t("New session")}</p>
        <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className="h-9" data-testid="session-name-input" />
        <div className="grid grid-cols-3 gap-2">
          {["rehearsal", "show", "practice"].map((m) => (
            <button key={m} data-testid={`session-mode-${m}`} onClick={() => setF({ ...f, mode: m, name: `${localDate()} ${t(m)}` })}
              className={`rounded border px-3 py-3 text-left text-sm transition-colors ${f.mode === m ? "border-primary bg-primary/10" : "hover:bg-accent/40"}`}>
              <b className="block font-mono text-xs uppercase tracking-widest">{t(`mode.${m}`)}</b>
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground" data-testid="session-mode-hint">{t(MODE_HINT[f.mode])}</p>
        <Select value={f.script_id} onValueChange={(x) => setF({ ...f, script_id: x })}>
          <SelectTrigger className="h-9" data-testid="session-script-select"><SelectValue /></SelectTrigger>
          <SelectContent>{scripts.length ? scripts.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>) : <SelectItem value="none">{t("No script")}</SelectItem>}</SelectContent>
        </Select>
        <Select value={f.variant_id} onValueChange={(x) => setF({ ...f, variant_id: x })}>
          <SelectTrigger className="h-9" data-testid="session-variant-select"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="none">{t("No variant (all Marks)")}</SelectItem>{variants.map((v) => <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button className="h-10 w-full" data-testid="session-start-btn" onClick={() => onStart({ name: f.name, mode: f.mode, variant_id: f.variant_id === "none" ? null : f.variant_id, script_id: f.script_id === "none" ? null : f.script_id })}>
          <PlayCircle className="mr-2 h-4 w-4" />{t("Start session")}
        </Button>
      </section>
      <section className="space-y-2">
        <p className="eyebrow">{t("Sessions")}</p>
        {sessions.length === 0 && <p className="text-sm text-muted-foreground">{t("No sessions yet.")}</p>}
        <ul className="divide-y" data-testid="session-list">
          {sessions.map((s) => (
            <li key={s.id}>
              <button className="flex w-full items-center gap-3 py-2 text-left text-sm hover:bg-accent/30" data-testid={`session-open-${s.id}`} onClick={() => onOpen(s.id)}>
                <span className="w-24 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">{t(`mode.${s.mode}`)}</span>
                <span className="flex-1 truncate">{s.name}</span>
                <span className={`font-mono text-[10px] uppercase ${s.state === "running" ? "text-primary" : "text-muted-foreground"}`}>{s.state === "running" ? t("running") : fmtDateTime(s.started_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
