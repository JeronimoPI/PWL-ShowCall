import { Fragment, useMemo, useState } from "react";
import { BookmarkPlus } from "lucide-react";
import { useWs } from "@/pages/Workspace";
import { useSettings } from "@/lib/settings";
import { AnnotationLayer } from "./AnnotationLayer";
import { MarkPill, effectiveMode, useSize } from "./common";
import { ink } from "@/components/Brand";

const BASE_W = 760;

const snapToWord = (a) => {
  if (a.end !== a.start) return a;
  const el = document.querySelector(`[data-block-id="${a.block_id}"]`);
  const text = el?.getAttribute("data-text") || "";
  let i = a.start;
  while (i > 0 && /\S/.test(text[i - 1])) i -= 1;
  return { ...a, start: i, end: i };
};

function offsetIn(root, node, off) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let total = 0;
  for (let tn = walker.nextNode(); tn; tn = walker.nextNode()) {
    if (tn.parentElement.closest("[data-pill]")) continue;
    if (tn === node) return total + off;
    const r = document.createRange();
    r.selectNodeContents(tn);
    const c = r.comparePoint(node, off);
    if (c < 0) return total;
    if (c === 0) {
      const s = document.createRange();
      s.setStart(tn, 0);
      return s.comparePoint(node, off) === 0 ? total : total + tn.length;
    }
    total += tn.length;
  }
  return total;
}

function anchorFrom(node, off, endNode, endOff) {
  const el = (node.nodeType === 3 ? node.parentElement : node)?.closest("[data-block-id]");
  if (!el) return null;
  const root = el.querySelector("[data-text-root]");
  const text = el.getAttribute("data-text");
  const start = offsetIn(root, node, off);
  const endEl = endNode && (endNode.nodeType === 3 ? endNode.parentElement : endNode)?.closest("[data-block-id]");
  const end = endNode ? (endEl === el ? offsetIn(root, endNode, endOff) : text.length) : start;
  const [a, b] = [Math.min(start, end), Math.max(start, end)];
  return { type: "text", block_id: el.getAttribute("data-block-id"), page: Number(el.getAttribute("data-page")), start: a, end: b, quote: text.slice(a, b) };
}

function Block({ b, marks, q }) {
  const ws = useWs();
  const text = b.text;
  const modes = marks.map((m) => [m, effectiveMode(m, ws.catMap[m.category_id], ws.display)]);
  const inlinePills = modes.filter(([, md]) => md === "inline");
  const marginPills = modes.filter(([, md]) => md === "margin" || md === "mixed");
  const highlights = modes.filter(([m, md]) => (md === "highlight" || md === "mixed" || md === "inline") && m.anchor.end > m.anchor.start);
  const hits = [];
  if (q) { let i = text.toLowerCase().indexOf(q); while (i >= 0 && q) { hits.push([i, i + q.length]); i = text.toLowerCase().indexOf(q, i + q.length); } }
  const cuts = new Set([0, text.length]);
  inlinePills.forEach(([m]) => cuts.add(Math.min(m.anchor.start, text.length)));
  highlights.forEach(([m]) => { cuts.add(m.anchor.start); cuts.add(Math.min(m.anchor.end, text.length)); });
  hits.forEach(([a, z]) => { cuts.add(a); cuts.add(z); });
  const pts = [...cuts].sort((x, y) => x - y);
  const segs = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const z = pts[i + 1] ?? a;
    const pills = inlinePills.filter(([m]) => Math.min(m.anchor.start, text.length) === a).map(([m]) => m);
    const hl = highlights.find(([m]) => m.anchor.start <= a && m.anchor.end >= z && z > a);
    const hit = hits.some(([x, y]) => x <= a && y >= z && z > a);
    segs.push({ a, z, pills, hl: hl?.[0], hlMode: hl?.[1], hit });
  }
  const styleCls = { heading: "font-sans text-[0.8em] font-bold uppercase tracking-[0.12em] mt-6", dialogue: "", direction: "italic text-muted-foreground", table: "font-mono text-[0.8em]", body: "" }[b.style] || "";
  return (
    <div className="grid grid-cols-[88px_1fr] gap-3" id={`blk-${b.id}`}>
      <div className="flex flex-wrap content-start justify-end gap-0.5 pt-0.5" data-testid={`margin-${b.id}`}>{marginPills.map(([m]) => <MarkPill key={m.id} m={m} />)}</div>
      <p data-block-id={b.id} data-page={b.page} data-text={text} className={`py-1 leading-[1.65] ${styleCls}`}>
        <span data-text-root="1">
          {segs.map((s, i) => {
            const c = s.hl && ws.catMap[s.hl.category_id];
            const st = c ? (s.hlMode === "inline" ? { textDecoration: `underline ${ink(c.color)}`, textUnderlineOffset: 4, textDecorationThickness: 2 } : { background: `${c.color}38`, boxShadow: `inset 0 -2px 0 ${ink(c.color)}` }) : undefined;
            return (
              <Fragment key={i}>
                {s.pills.map((m) => <MarkPill key={m.id} m={m} />)}
                {s.z > s.a && <span style={st} className={s.hit ? "rounded-[2px] bg-[hsl(var(--gold))]/40" : undefined}>{text.slice(s.a, s.z)}</span>}
              </Fragment>
            );
          })}
        </span>
      </p>
    </div>
  );
}

export function InlineView() {
  const ws = useWs();
  const s = useSettings();
  const [setRef, size] = useSize();
  const [floating, setFloating] = useState(null);
  const blocks = ws.script.blocks;
  const byBlock = useMemo(() => {
    const out = {};
    ws.scriptMarks.forEach((m) => { if (m.anchor?.type === "text") (out[m.anchor.block_id] = out[m.anchor.block_id] || []).push(m); });
    return out;
  }, [ws.scriptMarks]);
  const pointByPage = useMemo(() => {
    const out = {};
    ws.scriptMarks.forEach((m) => { if (m.anchor?.type === "point") (out[m.anchor.page] = out[m.anchor.page] || []).push(m); });
    return out;
  }, [ws.scriptMarks]);
  const q = ws.search.trim().toLowerCase().length >= 2 ? ws.search.trim().toLowerCase() : "";
  const placing = ws.tool === "mark" || !!ws.moving;
  const ac = ws.catMap[ws.activeCat];

  const onMouseUp = (e) => {
    const sel = window.getSelection();
    if (!e.currentTarget.contains(e.target) || e.target.closest?.("[data-pill]") || e.target.closest?.("svg[data-ann]")) return;
    if (sel && !sel.isCollapsed && sel.rangeCount) {
      const r = sel.getRangeAt(0);
      const anchor = anchorFrom(r.startContainer, r.startOffset, r.endContainer, r.endOffset);
      if (!anchor || !anchor.quote.trim()) return;
      if (placing) { ws.placeMark(anchor); sel.removeAllRanges(); return; }
      const rect = r.getBoundingClientRect();
      const host = e.currentTarget.getBoundingClientRect();
      setFloating({ anchor, x: rect.left - host.left + rect.width / 2, y: rect.top - host.top - 34 });
      return;
    }
    setFloating(null);
    if (placing) {
      const pos = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
      const cp = pos ? [pos.startContainer, pos.startOffset] : (() => { const p = document.caretPositionFromPoint?.(e.clientX, e.clientY); return p ? [p.offsetNode, p.offset] : null; })();
      const anchor = cp && anchorFrom(cp[0], cp[1]);
      if (anchor) ws.placeMark(snapToWord(anchor));
    } else if (ws.tool === "select") ws.setSelected({ type: null, ids: [] });
  };

  let lastPage = 0;
  const width = BASE_W * s.zoom;
  return (
    <div className="px-6 py-10">
      <div ref={setRef} data-testid="inline-view" onMouseUp={onMouseUp}
        className={`relative mx-auto rounded-sm border bg-[hsl(var(--paper))] px-8 py-10 font-script text-[hsl(var(--paper-ink))] shadow-2xl ${placing ? "cursor-crosshair" : ""}`}
        style={{ width, fontSize: s.fontSize * s.zoom }}>
        {blocks.map((b) => {
          const sep = b.page !== lastPage && (ws.script.page_count > 1 || pointByPage[b.page]);
          lastPage = b.page;
          return (
            <Fragment key={b.id}>
              {sep && (
                <div id={`page-${b.page}`} className="my-3 flex items-center gap-3 font-mono text-[11px] text-muted-foreground">
                  <span className="w-[88px] text-right">p. {b.page}</span><span className="h-px flex-1 bg-border" />
                  {(pointByPage[b.page] || []).map((m) => <MarkPill key={m.id} m={m} />)}
                </div>
              )}
              <Block b={b} marks={byBlock[b.id] || []} q={q} />
            </Fragment>
          );
        })}
        {floating && !placing && ac && (
          <button data-testid="floating-mark-btn" onMouseUp={(e) => e.stopPropagation()} onMouseDown={(e) => e.preventDefault()}
            onClick={() => { ws.placeMark(floating.anchor); setFloating(null); window.getSelection()?.removeAllRanges(); }}
            className="pill-pop absolute z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border bg-card px-3 py-1 font-sans text-xs font-semibold shadow-lg"
            style={{ left: floating.x, top: floating.y, color: ac.color, borderColor: ac.color }}>
            <BookmarkPlus className="h-3.5 w-3.5" /> {ws.t("Mark")} {ac.prefix}
          </button>
        )}
        {size.w > 0 && <AnnotationLayer surface="inline" page={1} w={size.w} h={size.h} />}
      </div>
    </div>
  );
}
