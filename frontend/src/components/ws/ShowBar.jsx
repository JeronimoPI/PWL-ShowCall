import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CategoryBadge } from "@/components/Brand";
import { useWs } from "@/pages/Workspace";

function Slot({ m, label, accent }) {
  const ws = useWs();
  const c = m && ws.catMap[m.category_id];
  return (
    <button disabled={!m} onClick={() => m && ws.jumpTo(m)} data-testid={`showbar-${label}`}
      className={`flex min-w-0 flex-1 items-center gap-3 border-l px-4 text-left transition-colors hover:bg-accent/40 ${accent ? "bg-accent/30" : ""}`}>
      <span className="eyebrow w-16 shrink-0">{ws.t(label)}</span>
      {m ? <><CategoryBadge cat={c} label={m.display} /><span className="truncate text-sm">{m.title}</span></> : <span className="text-xs text-muted-foreground">—</span>}
    </button>
  );
}

export function ShowBar() {
  const ws = useWs();
  const [clock, setClock] = useState(new Date());
  useEffect(() => { const i = setInterval(() => setClock(new Date()), 1000); return () => clearInterval(i); }, []);
  const list = ws.ordered;
  const i = ws.selectedMark ? list.findIndex((m) => m.id === ws.selectedMark.id) : -1;
  return (
    <footer className="flex h-14 shrink-0 items-stretch border-t bg-card/70" data-testid="show-bar">
      <div className="flex items-center gap-1 px-3">
        <Button size="sm" variant="ghost" className="h-8 w-8 p-0" data-testid="showbar-prev-btn" onClick={() => ws.stepMark(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <Button size="sm" variant="ghost" className="h-8 w-8 p-0" data-testid="showbar-next-btn" onClick={() => ws.stepMark(1)}><ChevronRight className="h-4 w-4" /></Button>
      </div>
      <Slot m={list[i - 1]} label="Previous" />
      <Slot m={i >= 0 ? list[i] : null} label="Current" accent />
      <Slot m={list[i + 1] ?? (i < 0 ? list[0] : null)} label="Next" />
      <div className="flex items-center gap-3 border-l px-4">
        <span className="flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-muted-foreground" title={ws.t("Phase 1: navigation only. No cue outputs are connected.")} data-testid="showbar-outputs-disarmed"><ShieldOff className="h-3.5 w-3.5" />{ws.t("Outputs disarmed")}</span>
        <span className="font-mono text-sm tabular-nums" data-testid="showbar-clock">{clock.toLocaleTimeString()}</span>
      </div>
    </footer>
  );
}
