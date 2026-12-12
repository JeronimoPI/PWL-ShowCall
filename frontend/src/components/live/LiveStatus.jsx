import { useState } from "react";
import { Wifi, WifiOff, ShieldCheck, ShieldOff, Ban, Play, Pause, RotateCcw, Square, Crown, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { fmtClock, useTicker } from "@/lib/liveapi";

const Pill = ({ ok, icon: Icon, children, testid, warn }) => (
  <span data-testid={testid} className={`flex items-center gap-1.5 rounded-sm border px-2 py-1 font-mono text-[10px] uppercase tracking-wider ${ok ? "border-emerald-500/50 text-emerald-400" : warn ? "border-destructive/60 text-destructive" : "border-border text-muted-foreground"}`}>
    <Icon className="h-3.5 w-3.5" />{children}
  </span>
);

export function LiveStatus({ v, conn, t, run, onArm, onBlock, onEnd }) {
  const { elapsed, timer } = useTicker(v);
  const [ask, setAsk] = useState(null);
  const [tc, setTc] = useState("");
  const practice = v.mode === "practice";
  return (
    <section className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b bg-card/60 px-4 py-3" data-testid="live-status">
      <div className="flex flex-wrap items-center gap-2">
        <span data-testid="live-mode" className={`rounded-sm px-2 py-1 font-mono text-[11px] font-bold uppercase tracking-widest ${v.mode === "show" ? "bg-destructive text-white" : practice ? "bg-sky-500/20 text-sky-300" : "bg-[hsl(var(--gold))]/20 text-[hsl(var(--gold))]"}`}>{t(`mode.${v.mode}`)}</span>
        <Pill ok={conn === "live"} icon={conn === "live" ? Wifi : WifiOff} testid="live-conn" warn={conn !== "live"}>{conn === "live" ? t("Host connected") : t("No host connection")}</Pill>
        <Pill ok={v.authority_here} icon={Crown} testid="live-authority" warn={!v.authority_here}>{v.authority_here ? t("Authority: this host") : t("No output authority")}</Pill>
        <Pill ok icon={FileText} testid="live-version">{v.script_name ? `${v.script_name} · v${v.script_version}` : t("No script")}</Pill>
        {practice ? <Pill icon={ShieldOff} testid="live-outputs">{t("Simulation only")}</Pill> : (
          <button data-testid="live-arm-toggle" disabled={v.state !== "running"} onClick={() => (v.armed ? onArm(false) : setAsk("arm"))}
            className={`flex items-center gap-1.5 rounded-sm border px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition-colors ${v.armed ? "border-destructive bg-destructive/20 text-destructive" : "border-border text-muted-foreground hover:bg-accent/40"}`}>
            {v.armed ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldOff className="h-3.5 w-3.5" />}{v.armed ? t("Outputs armed") : t("Outputs disarmed")}
          </button>)}
        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><Switch checked={v.outputs_blocked} onCheckedChange={onBlock} data-testid="live-global-block" /><Ban className="h-3.5 w-3.5" />{t("Block all outputs")}</label>
      </div>
      <div className="ml-auto flex items-center gap-5">
        <div className="text-right">
          <p className="eyebrow">{t("Showtimer")}</p>
          <p className="font-mono text-2xl font-semibold tabular-nums leading-none" data-testid="live-showtimer">{fmtClock(timer)}</p>
        </div>
        <div className="flex gap-1">
          <Button size="icon" variant="outline" className="h-8 w-8" aria-label={t("Start timer")} data-testid="live-timer-start" onClick={() => run("timer_start")}><Play className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="outline" className="h-8 w-8" aria-label={t("Pause timer")} data-testid="live-timer-pause" onClick={() => run("timer_pause")}><Pause className="h-3.5 w-3.5" /></Button>
          <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t("Reset timer")} data-testid="live-timer-reset" onClick={() => run("timer_reset")}><RotateCcw className="h-3.5 w-3.5" /></Button>
        </div>
        <div className="text-right">
          <p className="eyebrow">{t("Session clock")}</p>
          <p className="font-mono text-sm tabular-nums text-muted-foreground" data-testid="live-elapsed">{fmtClock(elapsed)}</p>
        </div>
        <div>
          <p className="eyebrow">{t("Timecode")} <span className="normal-case tracking-normal">({v.timecode?.source === "manual" ? t("manual") : t("no source")})</span></p>
          <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); run("timecode", [], { value: tc || null }); }}>
            <Input value={tc} onChange={(e) => setTc(e.target.value)} placeholder={v.timecode?.value || "hh:mm:ss:ff"} className="h-7 w-28 font-mono text-xs" data-testid="live-timecode-input" />
          </form>
        </div>
        {v.state === "running" && <Button size="sm" variant="outline" className="h-8 text-xs" data-testid="live-end-btn" onClick={() => setAsk("end")}><Square className="mr-1 h-3.5 w-3.5" />{t("End session")}</Button>}
      </div>
      <AlertDialog open={!!ask} onOpenChange={(o) => !o && setAsk(null)}>
        <AlertDialogContent data-testid="live-confirm-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{ask === "arm" ? t("Arm outputs for this session?") : t("End this session?")}</AlertDialogTitle>
            <AlertDialogDescription>{ask === "arm" ? t("arm.explain") : t("end.explain")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="live-confirm-cancel">{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction data-testid="live-confirm-ok" onClick={() => (ask === "arm" ? onArm(true) : onEnd())}>{ask === "arm" ? t("Arm outputs") : t("End session")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
