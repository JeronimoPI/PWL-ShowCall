import { Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { http, notifyError } from "@/lib/api";

export const STATUS = {
  migrated: "bg-emerald-500/15 text-emerald-400", review: "bg-[hsl(var(--gold))]/15 text-[hsl(var(--gold))]",
  orphan: "bg-destructive/20 text-destructive", unplaced: "bg-secondary text-muted-foreground",
};

export function ReviewList({ review, ws, onChange }) {
  const { t, catMap } = ws;
  const draft = review.version.status === "draft";
  const decide = (x, decision) => http.post(`/versions/${review.version.id}/review/${x.mark_id}`, { decision }).then(onChange).catch((e) => notifyError(e, t));
  return (
    <div className="space-y-3" data-testid="review-list">
      <div className="flex flex-wrap gap-2" data-testid="discipline-report">
        {Object.entries(review.report).map(([p, r]) => (
          <div key={p} className="rounded border px-2 py-1 font-mono text-[11px]" data-testid={`report-${p}`}>
            <b>{p}</b> <span className="text-emerald-400">{r.migrated}✓</span> <span className="text-[hsl(var(--gold))]">{r.review}?</span> <span className="text-destructive">{r.orphan}✗</span>
          </div>
        ))}
        <span className="self-center text-xs text-muted-foreground" data-testid="review-unresolved">{review.unresolved} {t("still need a decision")}</span>
      </div>
      <div className="max-h-[46vh] divide-y overflow-auto rounded border">
        {review.matches.map((x) => (
          <div key={x.mark_id} className="grid grid-cols-[90px_96px_1fr_auto] items-center gap-3 p-2 text-xs" data-testid={`review-row-${x.mark_id}`}>
            <span className="font-mono font-semibold" style={{ color: catMap[x.category_id]?.color }}>{x.display}</span>
            <span className={`rounded px-1.5 py-0.5 text-center font-mono uppercase ${STATUS[x.final]}`} data-testid={`review-status-${x.mark_id}`}>{t(x.final)} · {t(x.method)}</span>
            <span className="min-w-0">
              <span className="block truncate"><span className="text-muted-foreground">{t("was")}:</span> “{x.old_anchor?.quote || "—"}”</span>
              {x.new_text && <span className="block truncate"><span className="text-muted-foreground">{t("now")}:</span> {x.new_text}</span>}
            </span>
            {draft && x.status !== "unplaced" && (
              <span className="flex gap-1">
                {x.candidate && <Button size="sm" variant={x.decision === "accept" ? "default" : "outline"} className="h-7 px-2" data-testid={`review-accept-${x.mark_id}`} onClick={() => decide(x, "accept")}><Check className="h-3.5 w-3.5" /></Button>}
                <Button size="sm" variant={x.decision === "reject" ? "destructive" : "outline"} className="h-7 px-2" data-testid={`review-reject-${x.mark_id}`} onClick={() => decide(x, "reject")}><X className="h-3.5 w-3.5" /></Button>
              </span>
            )}
          </div>
        ))}
        {!review.matches.length && <p className="p-4 text-sm text-muted-foreground" data-testid="review-empty">{draft ? t("No Marks on this script.") : t("Mark transfer is shown for draft versions. Upload a new version to match the Marks of the active version.")}</p>}
      </div>
      <p className="text-xs text-muted-foreground">{t("Unique text matches migrate automatically. Doubtful and missing text stay in the review queue after release — Marks are never deleted silently. Annotations are flagged for review.")}</p>
    </div>
  );
}
