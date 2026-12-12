import { useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http } from "@/lib/api";
import { fmtMs, markLabel } from "./util";

// Tracks per category; drag a chip to retime it. Timing lives apart from the text anchor and external cue (T12).
export function Timeline({ t, err, reload, cats, marks, sections, timings, catMap }) {
  const ref = useRef(null);
  const [drag, setDrag] = useState(null);
  const [pick, setPick] = useState("");
  const kids = useMemo(() => new Set(sections.map((s) => s.parent_id).filter(Boolean)), [sections]);
  const leaves = useMemo(() => {
    const byParent = {};
    sections.forEach((s) => (byParent[s.parent_id || "root"] ||= []).push(s));
    const out = [];
    let clock = 0;
    const walk = (p) => (byParent[p] || []).sort((a, b) => a.order_key - b.order_key).forEach((s) => {
      if (kids.has(s.id)) walk(s.id); else { out.push({ ...s, start: clock }); clock += s.planned_ms || 0; }
    });
    walk("root");
    return { list: out, total: Math.max(clock, 60000) };
  }, [sections, kids]);
  const secStart = Object.fromEntries(leaves.list.map((s) => [s.id, s.start]));
  const abs = (tm) => (tm.mode === "absolute" || !tm.section_id ? tm.start_ms : (secStart[tm.section_id] || 0) + tm.start_ms);
  const pct = (ms) => `${(ms / leaves.total) * 100}%`;
  const byMark = Object.fromEntries(marks.map((m) => [m.id, m]));
  const toMs = (clientX) => {
    const r = ref.current.getBoundingClientRect();
    return Math.max(0, Math.round(((clientX - r.left) / r.width) * leaves.total / 500) * 500);
  };
  const drop = (tm, ms) => {
    const sec = [...leaves.list].reverse().find((s) => s.start <= ms) || null;
    const len = (tm.end_ms ?? tm.start_ms) - tm.start_ms;
    const start = sec ? ms - sec.start : ms;
    http.put(`/marks/${tm.mark_id}/timing`, { section_id: sec?.id || null, mode: sec ? "relative" : "absolute", start_ms: start, end_ms: start + len,
      planned_ms: tm.planned_ms, timecode: tm.timecode, fps: tm.fps, expected_revision: tm.revision }).then(reload).catch(err);
  };
  const add = () => {
    const s = leaves.list[0];
    http.put(`/marks/${pick}/timing`, { section_id: s?.id || null, mode: s ? "relative" : "absolute", start_ms: 0, end_ms: 5000, planned_ms: 5000 }).then(() => { setPick(""); reload(); }).catch(err);
  };
  const timed = new Set(timings.map((x) => x.mark_id));
  return (
    <div className="space-y-3" data-testid="timeline">
      <div className="flex items-center gap-2">
        <Select value={pick} onValueChange={setPick}>
          <SelectTrigger className="h-9 w-72" data-testid="timeline-add-mark-select"><SelectValue placeholder={t("Put a Mark on the timeline…")} /></SelectTrigger>
          <SelectContent>{marks.filter((m) => !timed.has(m.id)).map((m) => <SelectItem key={m.id} value={m.id}>{markLabel(m)}</SelectItem>)}</SelectContent>
        </Select>
        <Button size="sm" className="h-9" disabled={!pick} onClick={add} data-testid="timeline-add-btn"><Plus className="mr-1 h-4 w-4" />{t("Add")}</Button>
        <p className="text-xs text-muted-foreground">{t("Drag a chip to retime it. The text anchor and external cue number never change.")}</p>
      </div>
      <div className="overflow-x-auto rounded border bg-card/40 p-3">
        <div ref={ref} className="relative ml-10 min-w-[900px]" onPointerMove={(e) => drag && setDrag({ ...drag, ms: toMs(e.clientX) })}
          onPointerUp={() => { if (drag) { drop(drag.tm, drag.ms); setDrag(null); } }} onPointerLeave={() => setDrag(null)}>
          <div className="relative h-8 border-b" data-testid="timeline-sections">
            {leaves.list.map((s) => (
              <div key={s.id} className="absolute top-0 h-7 truncate border-l px-1 text-[11px] text-muted-foreground" style={{ left: pct(s.start), width: pct(s.planned_ms || 0) }} title={s.name}>
                {s.name} <span className="font-mono">{fmtMs(s.planned_ms)}</span>
              </div>
            ))}
          </div>
          {cats.map((c) => {
            const ts = timings.filter((x) => x.category_id === c.id);
            return (
              <div key={c.id} className="relative h-9 border-b border-dashed" data-testid={`timeline-track-${c.prefix}`}>
                <span className="absolute -left-10 top-2 w-9 font-mono text-[10px] font-semibold" style={{ color: c.color }}>{c.prefix}</span>
                {ts.map((tm) => {
                  const m = byMark[tm.mark_id];
                  const start = drag?.tm.id === tm.id ? drag.ms : abs(tm);
                  const len = Math.max(1500, (tm.end_ms ?? tm.start_ms + 3000) - tm.start_ms);
                  const meas = tm.measured_ms?.length ? tm.measured_ms[tm.measured_ms.length - 1].ms : null;
                  return (
                    <button key={tm.id} data-testid={`timeline-chip-${tm.mark_id}`} onPointerDown={(e) => { e.preventDefault(); setDrag({ tm, ms: abs(tm) }); }}
                      className="absolute top-1.5 h-6 cursor-grab touch-none truncate rounded-sm border px-1 text-left font-mono text-[10px] font-semibold active:cursor-grabbing"
                      style={{ left: pct(start), width: `max(52px, ${pct(len)})`, borderColor: c.color, color: c.color, background: `${c.color}22` }}
                      title={`${m ? markLabel(m) : ""} · ${t("start")} ${fmtMs(start)} · ${t("planned")} ${fmtMs(tm.planned_ms)} · ${t("measured")} ${fmtMs(meas)}`}>
                      {m?.display || "?"}
                    </button>
                  );
                })}
              </div>
            );
          })}
          <div className="mt-1 flex justify-between font-mono text-[10px] text-muted-foreground"><span>00:00</span><span data-testid="timeline-total">{fmtMs(leaves.total)}</span></div>
        </div>
      </div>
      <div className="max-h-64 overflow-auto rounded border text-xs" data-testid="timing-list">
        <table className="w-full"><thead className="bg-card text-left text-muted-foreground"><tr><th className="p-2">Mark</th><th className="p-2">{t("Section")}</th><th className="p-2">{t("Start")}</th><th className="p-2">{t("Planned")}</th><th className="p-2">{t("Measured (last / avg)")}</th></tr></thead>
          <tbody>{timings.map((tm) => {
            const ms = tm.measured_ms || [];
            const avg = ms.length ? ms.reduce((a, x) => a + x.ms, 0) / ms.length : null;
            return (
              <tr key={tm.id} className="border-t" data-testid={`timing-row-${tm.mark_id}`}>
                <td className="p-2 font-mono" style={{ color: catMap[tm.category_id]?.color }}>{byMark[tm.mark_id]?.display}</td>
                <td className="p-2">{sections.find((s) => s.id === tm.section_id)?.name || t("absolute")}</td>
                <td className="p-2 font-mono">{fmtMs(tm.start_ms)}</td><td className="p-2 font-mono">{fmtMs(tm.planned_ms)}</td>
                <td className="p-2 font-mono">{fmtMs(ms.length ? ms[ms.length - 1].ms : null)} / {fmtMs(avg)}</td>
              </tr>
            );
          })}</tbody></table>
      </div>
    </div>
  );
}
