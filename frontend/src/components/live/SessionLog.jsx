import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { http } from "@/lib/api";
import { fmtClock } from "@/lib/liveapi";

// Session log (F07): monotone seq, UTC time and monotonic elapsed per event; uncertain deliveries are pinned on top.
export function SessionLog({ v, t }) {
  const [evs, setEvs] = useState([]);
  useEffect(() => { http.get(`/sessions/${v.id}/events`).then((r) => setEvs(r.data)).catch(() => {}); }, [v.id, v.seq]);
  const disp = Object.fromEntries(v.marks.map((x) => [x.mark_id, x.snapshot.display]));
  const open = new Set(v.marks.filter((x) => x.state === "unknown").map((x) => x.mark_id));
  const unknown = v.dispatches.filter((d) => d.status === "unknown" && open.has(d.mark_id));
  return (
    <aside className="flex h-full flex-col border-l" data-testid="session-log">
      {unknown.length > 0 && (
        <div className="space-y-1 border-b border-fuchsia-400/50 bg-fuchsia-400/10 p-3" data-testid="unknown-deliveries">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-fuchsia-300"><AlertTriangle className="h-3.5 w-3.5" />{t("Delivery unknown — verify externally")}</p>
          {unknown.map((d) => <p key={d.id} className="text-[11px]" data-testid={`unknown-${d.id}`}>{disp[d.mark_id]} → {d.device_name}: {t(d.detail)}</p>)}
        </div>
      )}
      <p className="eyebrow px-3 pt-3">{t("Session log")} · {evs.length}</p>
      <ol className="flex-1 space-y-0.5 overflow-y-auto p-3 font-mono text-[11px]">
        {[...evs].reverse().map((e) => (
          <li key={e.id} className="grid grid-cols-[34px_64px_1fr] gap-2" data-testid={`log-${e.seq}`}>
            <span className="text-muted-foreground">{e.seq}</span>
            <span className="tabular-nums text-muted-foreground">{fmtClock(e.elapsed_ms)}</span>
            <span className="truncate" title={`${e.at} · ${e.actor}${e.detail ? ` · ${t(e.detail)}` : ""}`}>
              <b className={e.action === "go" ? "text-primary" : e.action === "recall" ? "text-fuchsia-300" : ""}>{t(`act.${e.action}`)}</b>
              {e.mark_id && ` ${disp[e.mark_id] || ""}`}{e.invocation > 1 && ` #${e.invocation}`}{e.status && ` · ${t(`out.${e.status}`)}`}{e.operator && ` · ${e.operator}`} <span className="text-muted-foreground">{e.actor}</span>
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
