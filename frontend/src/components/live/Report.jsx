import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { http, downloadBlob, notifyError } from "@/lib/api";
import { StateChip, fmtClock } from "@/lib/liveapi";

// Show report (F07): per-Mark state, recalls, planned vs called time, acknowledgements and output results.
export function Report({ v, t }) {
  const [r, setR] = useState(null);
  useEffect(() => { http.get(`/sessions/${v.id}/report`).then((x) => setR(x.data)).catch(() => {}); }, [v.id, v.seq]);
  if (!r) return null;
  return (
    <div className="space-y-4 p-4" data-testid="session-report">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold">{r.session.name}</h2>
        {r.practice && <span className="rounded-sm bg-sky-500/20 px-2 py-0.5 font-mono text-[10px] uppercase text-sky-300" data-testid="report-practice">{t("Practice — not a show record")}</span>}
        <span className="font-mono text-xs text-muted-foreground">{fmtClock(r.elapsed_ms)} · {t("Events")}: {r.events} · {t("Recalls")}: {r.recalls}</span>
        <div className="ml-auto flex gap-1">
          <Button size="sm" variant="outline" className="h-8 text-xs" data-testid="report-csv-btn" onClick={() => downloadBlob(`/sessions/${v.id}/report`, { fmt: "csv" }, "report.csv").catch((e) => notifyError(e, t))}><Download className="mr-1 h-3.5 w-3.5" />CSV</Button>
          <Button size="sm" variant="outline" className="h-8 text-xs" data-testid="report-json-btn" onClick={() => {
            const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: "application/json" })); a.download = "report.json"; a.click();
          }}><Download className="mr-1 h-3.5 w-3.5" />JSON</Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2" data-testid="report-counts">{Object.entries(r.counts).map(([k, n]) => <span key={k} className="flex items-center gap-1"><StateChip state={k} t={t} /> <b className="font-mono text-sm">{n}</b></span>)}</div>
      {r.unknown_deliveries.length > 0 && <p className="text-xs text-fuchsia-300" data-testid="report-unknown">{t("Unknown deliveries (verify externally)")}: {r.unknown_open} {t("open")} · {r.unknown_deliveries.length - r.unknown_open} {t("verified")}</p>}
      <table className="w-full text-xs" data-testid="report-table">
        <thead className="text-left text-muted-foreground"><tr>{["#", "Mark", "Title", "State", "Planned", "Last GO", "Δ first GO", "Confirmed by", "Outputs"].map((h) => <th key={h} className="border-b py-1 font-medium">{t(h)}</th>)}</tr></thead>
        <tbody>
          {r.rows.map((x) => (
            <tr key={x.order} className="border-b">
              <td className="py-1 font-mono">{x.order}</td><td className="font-mono">{x.mark}</td><td>{x.title}</td><td><StateChip state={x.state} t={t} /></td>
              <td className="font-mono">{fmtClock(x.planned_ms)}</td><td className="font-mono">{fmtClock(x.called_ms)}</td>
              <td className="font-mono">{x.deviation_ms == null ? "—" : `${x.deviation_ms >= 0 ? "+" : ""}${Math.round(x.deviation_ms / 1000)}s`}</td><td>{x.acks}</td><td className="font-mono">{x.outputs_list.map((o) => `${o.device}${o.invocation > 1 ? ` #${o.invocation}` : ""}: ${t(`out.${o.status}`)}`).join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
