import { useEffect, useState } from "react";
import { http } from "@/lib/api";

const TONE = { equal: "", replace: "bg-[hsl(var(--gold))]/10", insert: "bg-emerald-500/10", delete: "bg-destructive/10" };

export function DiffView({ vid, t }) {
  const [d, setD] = useState(null);
  useEffect(() => { http.get(`/versions/${vid}/diff`).then((r) => setD(r.data)).catch(() => setD(null)); }, [vid]);
  if (!d) return <p className="p-4 text-sm text-muted-foreground">{t("Loading…")}</p>;
  return (
    <div className="max-h-[52vh] overflow-auto rounded border font-script text-sm" data-testid="diff-view">
      <div className="sticky top-0 grid grid-cols-2 border-b bg-card font-sans text-xs font-semibold">
        <span className="p-2">v{d.left.version} ({t("active")})</span><span className="border-l p-2">v{d.right.version}</span>
      </div>
      {d.rows.map((r, i) => (
        <div key={i} className={`grid grid-cols-2 ${TONE[r.op]}`} data-testid={`diff-row-${r.op}`}>
          <div className={`p-2 ${r.op === "delete" || r.op === "replace" ? "line-through decoration-destructive/60" : ""}`}>{r.left.map((x, j) => <p key={j}>{x}</p>)}</div>
          <div className="border-l p-2">{r.right.map((x, j) => <p key={j}>{x}</p>)}</div>
        </div>
      ))}
    </div>
  );
}
