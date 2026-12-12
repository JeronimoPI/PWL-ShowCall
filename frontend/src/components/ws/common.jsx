import { useEffect, useState } from "react";
import { CategoryIcon, ink } from "@/components/Brand";
import { useWs } from "@/pages/Workspace";

export function useSize() {
  const [el, setEl] = useState(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.target.offsetWidth, h: e.target.offsetHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size];
}

export const effectiveMode = (m, cat, global) => (global !== "auto" ? global : m.display_mode || cat?.display || "inline");

export function MarkPill({ m, compact = false }) {
  const ws = useWs();
  const c = ws.catMap[m.category_id];
  if (!c) return null;
  const sel = ws.selectedMark?.id === m.id;
  return (
    <button id={`pill-${m.id}`} data-pill="1" contentEditable={false} data-testid={`mark-pill-${m.id}`} title={`${m.display} · ${m.title || ""}`}
      onMouseDown={(e) => e.stopPropagation()} onMouseUp={(e) => e.stopPropagation()}
      onClick={(e) => { e.stopPropagation(); ws.setSelected({ type: "mark", ids: [m.id] }); }}
      className={`pill-pop mx-0.5 inline-flex select-none items-center gap-1 whitespace-nowrap rounded-sm border px-1 align-baseline font-mono text-[0.62em] font-semibold leading-[1.5] transition-transform hover:-translate-y-px ${sel ? "ring-2 ring-offset-1 ring-offset-background" : ""}`}
      style={{ color: ink(c.color), borderColor: ink(c.color), background: `${c.color}22`, "--tw-ring-color": c.color }}>
      <CategoryIcon name={c.icon} className="h-[0.9em] w-[0.9em]" />{compact ? c.prefix : m.display}
    </button>
  );
}
