import { useEffect, useRef } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { CategoryBadge } from "@/components/Brand";
import { StateChip, fmtClock } from "@/lib/liveapi";

const OUT = { delivered: "text-emerald-400", sent: "text-emerald-300", simulated: "text-sky-300", blocked: "text-muted-foreground", failed: "text-destructive", unknown: "text-fuchsia-300", scheduled: "text-[hsl(var(--gold))]", sending: "text-[hsl(var(--gold))]" };

function Row({ x, cat, sel, follow, toggle, disp, t, rowRef }) {
  const m = x.snapshot;
  const first = x.first_called_ms ?? x.called_ms;
  const dev = x.planned_ms != null && first != null ? first - x.planned_ms : null;
  return (
    <li ref={rowRef} data-testid={`live-row-${x.mark_id}`} onClick={() => toggle(x.mark_id)}
      className={`grid cursor-pointer grid-cols-[24px_92px_1fr_auto] items-center gap-3 border-b px-3 py-2 transition-colors hover:bg-accent/30 ${sel ? "bg-primary/10" : ""} ${follow ? "border-l-2 border-l-primary" : "border-l-2 border-l-transparent"}`}>
      <Checkbox checked={sel} onCheckedChange={() => toggle(x.mark_id)} onClick={(e) => e.stopPropagation()} data-testid={`live-select-${x.mark_id}`} />
      <CategoryBadge cat={cat} label={m.display} />
      <div className="min-w-0">
        <p className="truncate text-sm">{m.title || "—"}{x.invocation > 1 && <span className="ml-2 font-mono text-[10px] text-[hsl(var(--gold))]" data-testid={`live-invocation-${x.mark_id}`}>#{x.invocation}</span>}</p>
        <p className="flex flex-wrap gap-x-3 font-mono text-[10px] text-muted-foreground">
          {x.planned_ms != null && <span>{t("plan")} {fmtClock(x.planned_ms)}</span>}
          {x.called_ms != null && <span>GO {fmtClock(x.called_ms)}</span>}
          {dev != null && <span className={Math.abs(dev) > 10000 ? "text-[hsl(var(--gold))]" : ""} data-testid={`live-deviation-${x.mark_id}`}>Δ {dev >= 0 ? "+" : ""}{Math.round(dev / 1000)}s</span>}
          {["MOT", "SFX"].includes(cat?.prefix) && <span className="text-[hsl(var(--gold))]" data-testid={`live-safety-${x.mark_id}`}>{t("safety: verbal call only, no output")}</span>}
          {x.acks.map((a) => <span key={a.operator + a.at} className="text-sky-300">✓ {a.operator}</span>)}
          {disp.map((d) => <span key={d.id} className={OUT[d.status]} title={t(d.detail || "")} data-testid={`live-dispatch-${d.id}`}>→ {d.device_name}: {t(`out.${d.status}`)}</span>)}
        </p>
      </div>
      <StateChip state={x.state} t={t} testid={`live-state-${x.mark_id}`} />
    </li>
  );
}

export function CueList({ v, catMap, selected, setSelected, autoscroll, t }) {
  const followRef = useRef(null);
  useEffect(() => { if (autoscroll) followRef.current?.scrollIntoView({ block: "center", behavior: "smooth" }); }, [v.follow_mark_id, autoscroll]);
  const toggle = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  if (!v.marks.length) return <p className="p-6 text-sm text-muted-foreground" data-testid="live-empty">{t("This session has no Marks you are allowed to see.")}</p>;
  return (
    <ul className="h-full overflow-y-auto" data-testid="live-cue-list">
      {v.marks.map((x) => (
        <Row key={x.id} x={x} cat={catMap[x.snapshot.category_id]} sel={selected.includes(x.mark_id)} follow={x.mark_id === v.follow_mark_id} toggle={toggle} t={t}
          disp={v.dispatches.filter((d) => d.mark_id === x.mark_id && d.invocation === x.invocation)} rowRef={x.mark_id === v.follow_mark_id ? followRef : null} />
      ))}
    </ul>
  );
}
