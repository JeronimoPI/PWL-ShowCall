import { useState } from "react";
import { AlertTriangle } from "lucide-react";

export function MobileCues({ snap, catMap, onOpen, t }) {
  const [cat, setCat] = useState("all");
  const marks = snap.marks.filter((m) => cat === "all" || m.category_id === cat);
  return (
    <div data-testid="mobile-cues">
      <div className="flex gap-2 overflow-x-auto px-3 py-3">
        {[{ id: "all", prefix: t("All"), color: "#94A3B8" }, ...snap.cats].map((c) => (
          <button key={c.id} data-testid={`mobile-cat-filter-${c.prefix}`} onClick={() => setCat(c.id)}
            className={`shrink-0 rounded-full border px-3 py-1 font-mono text-xs ${cat === c.id ? "bg-secondary text-foreground" : "text-muted-foreground"}`}
            style={{ borderColor: cat === c.id ? c.color : undefined }}>{c.prefix}</button>
        ))}
      </div>
      <ul className="divide-y">
        {marks.map((m) => {
          const c = catMap[m.category_id];
          return (
            <li key={m.id}>
              <button data-testid={`mobile-cue-${m.id}`} onClick={() => onOpen(m.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-secondary">
                <span className="w-1 self-stretch rounded" style={{ background: c?.color }} />
                <span className="w-20 shrink-0 font-mono text-sm font-semibold" style={{ color: c?.color }}>{m.display}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{m.title || <i className="text-muted-foreground">{t("untitled")}</i>}</span>
                  {m.description && <span className="block truncate text-xs text-muted-foreground">{m.description}</span>}
                </span>
                {m.anchor_review && <AlertTriangle className="h-4 w-4 text-[hsl(var(--gold))]" aria-label={t("Needs review")} />}
                {m._pending && <span data-testid={`mobile-pending-${m.id}`} className="font-mono text-[10px] uppercase text-[hsl(var(--gold))]">{t("queued")}</span>}
              </button>
            </li>
          );
        })}
        {!marks.length && <li className="p-6 text-sm text-muted-foreground">{t("No Marks you are allowed to see.")}</li>}
      </ul>
    </div>
  );
}
