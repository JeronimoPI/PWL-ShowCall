import { useRef, useState } from "react";
import { useWs } from "@/pages/Workspace";
import { layerKey } from "./CenterPanel";

const DRAW = ["pen", "highlight", "underline", "line", "arrow", "rect", "ellipse", "text", "symbol"];

const bbox = (pts) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

function Shape({ a, toPx, k, dx = 0, dy = 0, selected, onDown, interactive }) {
  const st = { color: "#00E5FF", opacity: 1, width: 3, rotation: 0, scale: 1, size: 18, ...a.style };
  const pts = a.points.map(([x, y]) => toPx([x + dx, y + dy]));
  if (!pts.length) return null;
  const sw = st.width * k;
  const b = bbox(pts);
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const tf = `rotate(${st.rotation || 0} ${cx} ${cy}) translate(${cx} ${cy}) scale(${st.scale || 1}) translate(${-cx} ${-cy})`;
  const common = { stroke: st.color, strokeWidth: sw, fill: "none", strokeLinecap: "round", strokeLinejoin: "round" };
  const [p0, p1] = [pts[0], pts[pts.length - 1]];
  let el;
  if (a.tool === "pen" || a.tool === "highlight") {
    const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0]},${p[1]}`).join(" ");
    el = <path d={d} {...common} strokeWidth={a.tool === "highlight" ? sw * 4 : sw} strokeOpacity={a.tool === "highlight" ? 0.35 : 1} />;
  } else if (["line", "underline", "arrow"].includes(a.tool)) {
    const ang = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const hl = 10 * k + sw * 2;
    el = <g><line x1={p0[0]} y1={p0[1]} x2={p1[0]} y2={p1[1]} {...common} />
      {a.tool === "arrow" && <polygon fill={st.color} points={`${p1[0]},${p1[1]} ${p1[0] - hl * Math.cos(ang - 0.45)},${p1[1] - hl * Math.sin(ang - 0.45)} ${p1[0] - hl * Math.cos(ang + 0.45)},${p1[1] - hl * Math.sin(ang + 0.45)}`} />}</g>;
  } else if (a.tool === "rect") {
    el = <rect x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} {...common} />;
  } else if (a.tool === "ellipse") {
    el = <ellipse cx={cx} cy={cy} rx={(b.x1 - b.x0) / 2} ry={(b.y1 - b.y0) / 2} {...common} />;
  } else {
    el = <text x={p0[0]} y={p0[1]} fill={st.color} fontSize={(st.size || 18) * k * (a.tool === "symbol" ? 1.4 : 1)} fontFamily="IBM Plex Sans, sans-serif" dominantBaseline="middle">{a.text}</text>;
  }
  return (
    <g transform={tf} opacity={st.opacity} data-testid={`annotation-${a.id}`} style={{ pointerEvents: interactive ? "visiblePainted" : "none", cursor: interactive ? "move" : undefined }}
      onPointerDown={interactive ? (e) => onDown(e, a) : undefined}>
      {el}
      {(a.tool === "text" || a.tool === "symbol") && interactive && <rect x={p0[0]} y={p0[1] - 12 * k} width={Math.max(20, a.text.length * 9 * k)} height={24 * k} fill="transparent" />}
      {selected && <rect x={b.x0 - 6} y={b.y0 - (a.tool === "text" || a.tool === "symbol" ? 16 * k : 6)} width={Math.max(12, b.x1 - b.x0 + 12 + (a.tool === "text" ? a.text.length * 9 * k : 0))} height={Math.max(12, b.y1 - b.y0 + 12 + (a.tool === "text" || a.tool === "symbol" ? 20 * k : 0))} fill="none" stroke="hsl(var(--primary))" strokeDasharray="4 3" strokeWidth={1} />}
      {a.mark_id && <circle cx={b.x1 + 6} cy={b.y0 - 6} r={4} fill="hsl(var(--gold))" />}
    </g>
  );
}

export function AnnotationLayer({ surface, page, w, h }) {
  const ws = useWs();
  const svg = useRef(null);
  const [draft, setDraft] = useState(null);
  const [drag, setDrag] = useState(null);
  const [textDraft, setTextDraft] = useState(null);
  const ny = surface === "inline" ? w : h;
  const k = w / 800;
  const toPx = ([x, y]) => [x * w, y * ny];
  const toN = (e) => { const r = svg.current.getBoundingClientRect(); return [(e.clientX - r.left) / w, (e.clientY - r.top) / ny]; };
  const lstate = (a) => ws.layerState[layerKey(a)] || {};
  const anns = ws.annotations.filter((a) => a.surface === surface && (surface === "inline" || a.page === page) && !lstate(a).hidden);
  const drawing = DRAW.includes(ws.tool);
  const sel = ws.selected.type === "ann" ? ws.selected.ids : [];

  const base = () => ({ surface, page, style: { ...ws.annStyle }, layer: ws.activeLayer.layer, category_id: ws.activeLayer.category_id });
  const down = (e) => {
    if (!drawing) return;
    e.preventDefault();
    const p = toN(e);
    if (ws.tool === "text") { setTextDraft({ p, value: "" }); return; }
    if (ws.tool === "symbol") { ws.ops.createAnn({ ...base(), tool: "symbol", points: [p], text: ws.annStyle.symbol || "★" }); return; }
    svg.current.setPointerCapture(e.pointerId);
    setDraft({ tool: ws.tool, points: [p, p], pressure: [e.pressure || 0.5], pen: e.pointerType === "pen" });
  };
  const move = (e) => {
    if (drag) { const p = toN(e); setDrag({ ...drag, dx: p[0] - drag.start[0], dy: p[1] - drag.start[1] }); return; }
    if (!draft) return;
    let p = toN(e);
    if (draft.tool === "underline") p = [p[0], draft.points[0][1]];
    setDraft((d) => ({ ...d, points: ["pen", "highlight"].includes(d.tool) ? [...d.points, p] : [d.points[0], p], pressure: [...d.pressure, e.pressure || 0.5] }));
  };
  const up = async () => {
    if (drag) {
      const { ids, dx = 0, dy = 0 } = drag;
      setDrag(null);
      if (Math.abs(dx) + Math.abs(dy) > 0.002) await ws.ops.updateAnns(ws.annotations.filter((a) => ids.includes(a.id)), (a) => ({ points: a.points.map(([x, y]) => [x + dx, y + dy]) }));
      return;
    }
    if (!draft) return;
    const d = draft;
    setDraft(null);
    const b = bbox(d.points);
    if (d.tool !== "pen" && d.tool !== "highlight" && Math.abs(b.x1 - b.x0) + Math.abs(b.y1 - b.y0) < 0.004) return;
    const style = { ...ws.annStyle };
    if (d.pen) style.width = +(style.width * (0.5 + d.pressure.reduce((s, x) => s + x, 0) / d.pressure.length)).toFixed(2);
    await ws.ops.createAnn({ ...base(), style, tool: d.tool, points: d.points.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)]) });
  };
  const shapeDown = (e, a) => {
    if (ws.tool !== "select" || lstate(a).locked) return;
    e.stopPropagation();
    const group = a.group_id ? ws.annotations.filter((x) => x.group_id === a.group_id).map((x) => x.id) : [a.id];
    const ids = e.shiftKey ? [...new Set([...sel, ...group])] : sel.includes(a.id) ? sel : group;
    ws.setSelected({ type: "ann", ids });
    svg.current.setPointerCapture(e.pointerId);
    setDrag({ ids, start: toN(e), dx: 0, dy: 0 });
  };
  const commitText = () => {
    if (textDraft?.value.trim()) ws.ops.createAnn({ ...base(), tool: "text", points: [textDraft.p], text: textDraft.value.trim() });
    setTextDraft(null);
  };

  return (
    <>
      <svg ref={svg} data-ann="1" data-testid={`annotation-layer-${surface}-${page}`} width={w} height={h} className="absolute left-0 top-0 z-20"
        style={{ pointerEvents: drawing || drag ? "all" : "none", cursor: drawing ? "crosshair" : undefined, touchAction: drawing ? "none" : undefined }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onMouseUp={(e) => e.stopPropagation()}>
        {anns.map((a) => (
          <Shape key={a.id} a={a} toPx={toPx} k={k} selected={sel.includes(a.id)} onDown={shapeDown} interactive={ws.tool === "select" && !lstate(a).locked}
            dx={drag?.ids.includes(a.id) ? drag.dx : 0} dy={drag?.ids.includes(a.id) ? drag.dy : 0} />
        ))}
        {draft && <Shape a={{ id: "draft", tool: draft.tool, points: draft.points, style: ws.annStyle, text: "" }} toPx={toPx} k={k} />}
      </svg>
      {textDraft && (
        <input autoFocus data-testid="annotation-text-input" value={textDraft.value} placeholder={ws.t("Type and press Enter")}
          onChange={(e) => setTextDraft({ ...textDraft, value: e.target.value })} onBlur={commitText}
          onKeyDown={(e) => { if (e.key === "Enter") commitText(); if (e.key === "Escape") setTextDraft(null); }}
          className="absolute z-30 rounded-sm border border-primary bg-card px-2 py-1 font-sans text-sm text-foreground"
          style={{ left: textDraft.p[0] * w, top: textDraft.p[1] * ny - 16 }} />
      )}
    </>
  );
}
