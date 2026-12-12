import { useEffect, useState } from "react";
import { http } from "@/lib/api";

// Layered dependency graph (topological layers); disabled Marks stay visible but dimmed.
export function DepGraph({ pid, t, catMap, variant, tick }) {
  const [g, setG] = useState(null);
  useEffect(() => { http.get(`/productions/${pid}/graph`, { params: variant ? { variant_id: variant } : {} }).then((r) => setG(r.data)).catch(() => setG(null)); }, [pid, variant, tick]);
  if (!g) return null;
  const layer = {};
  g.order.forEach((id) => { layer[id] = Math.max(0, ...g.edges.filter((e) => e.to_mark_id === id).map((e) => (layer[e.from_mark_id] ?? -1) + 1)); });
  g.nodes.forEach((n) => { if (layer[n.id] == null) layer[n.id] = 0; });
  const cols = {};
  g.nodes.forEach((n) => (cols[layer[n.id]] ||= []).push(n));
  const pos = {};
  Object.entries(cols).forEach(([l, ns]) => ns.forEach((n, i) => { pos[n.id] = { x: 20 + Number(l) * 150, y: 20 + i * 44 }; }));
  const W = 40 + Object.keys(cols).length * 150, H = 40 + Math.max(1, ...Object.values(cols).map((c) => c.length)) * 44;
  return (
    <div className="rounded border p-3" data-testid="dep-graph">
      <p className="eyebrow mb-2">{t("Graph")} {g.acyclic ? "" : <span className="text-destructive" data-testid="dep-graph-cycle">· {t("cycle detected")}</span>}</p>
      <div className="overflow-auto">
        <svg width={W} height={H} className="text-xs">
          <defs><marker id="arr" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="currentColor" /></marker></defs>
          {g.edges.map((e) => {
            const a = pos[e.from_mark_id], b = pos[e.to_mark_id];
            if (!a || !b) return null;
            return <line key={e.id} x1={a.x + 110} y1={a.y + 14} x2={b.x} y2={b.y + 14} stroke={e.kind === "safety" ? "hsl(var(--destructive))" : "currentColor"} strokeDasharray={e.kind === "confirm" ? "4 3" : undefined} markerEnd="url(#arr)" className="text-muted-foreground" />;
          })}
          {g.nodes.map((n) => {
            const p = pos[n.id], c = catMap[n.category_id];
            return (
              <g key={n.id} transform={`translate(${p.x},${p.y})`} opacity={n.enabled ? 1 : 0.35} data-testid={`graph-node-${n.id}`} data-enabled={String(n.enabled)}>
                <rect width="110" height="28" rx="3" fill="hsl(var(--card))" stroke={c?.color || "#888"} />
                <text x="8" y="18" fill={c?.color || "currentColor"} className="font-mono font-semibold">{n.display}</text>
                {!n.enabled && <text x="70" y="18" className="fill-muted-foreground text-[9px]">{t("off")}</text>}
              </g>
            );
          })}
        </svg>
      </div>
      {!g.nodes.length && <p className="text-xs text-muted-foreground">{t("Add dependencies or groups to see the graph.")}</p>}
    </div>
  );
}
