import { useState } from "react";
import { Radio, Zap, CheckCheck, SkipForward, XCircle, RotateCcw, BadgeCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { FROM } from "@/lib/liveapi";

const BTNS = [
  ["standby", Radio, "STANDBY", "border-[hsl(var(--gold))] text-[hsl(var(--gold))] hover:bg-[hsl(var(--gold))]/15"],
  ["go", Zap, "GO", "border-primary bg-primary text-primary-foreground hover:bg-primary/85 text-base font-bold"],
  ["complete", CheckCheck, "Done", "border-emerald-500/60 text-emerald-400 hover:bg-emerald-500/10"],
  ["skip", SkipForward, "Skip", "border-border"],
  ["fail", XCircle, "Failed", "border-destructive/60 text-destructive hover:bg-destructive/10"],
  ["recall", RotateCcw, "Recall", "border-fuchsia-400/60 text-fuchsia-300 hover:bg-fuchsia-400/10"],
];

// Caller console: actions apply to the selection, or to the follow position when nothing is selected. All-or-nothing on the host.
export function CallerBar({ v, selected, run, autoscroll, setAutoscroll, t }) {
  const [recall, setRecall] = useState(false);
  const ids = selected.length ? selected : v.follow_mark_id ? [v.follow_mark_id] : [];
  const states = ids.map((id) => v.marks.find((x) => x.mark_id === id)?.state);
  const ok = (a) => ids.length > 0 && v.state === "running" && states.every((s) => FROM[a].includes(s));
  const label = ids.map((id) => v.marks.find((x) => x.mark_id === id)?.snapshot.display).join(", ");
  return (
    <div className="flex flex-wrap items-center gap-2 border-t bg-card/80 px-4 py-3 backdrop-blur" data-testid="caller-bar">
      <div className="mr-2 min-w-[140px]">
        <p className="eyebrow">{selected.length ? t("Selection") : t("Follow position")}</p>
        <p className="truncate font-mono text-sm" data-testid="caller-target">{label || "—"}</p>
      </div>
      {BTNS.map(([a, Icon, l, cls]) => (
        <Button key={a} variant="outline" disabled={!ok(a)} data-testid={`caller-${a}-btn`} className={`h-11 px-4 ${cls}`}
          onClick={() => (a === "recall" ? setRecall(true) : run(a, ids))}><Icon className="mr-1.5 h-4 w-4" />{t(l)}</Button>
      ))}
      {states.some((s) => s === "unknown" || s === "failed") && <>
        <Button variant="outline" className="h-11" data-testid="caller-verify-done-btn" disabled={!ok("verify")} onClick={() => run("verify", ids, { outcome: "completed" })}><BadgeCheck className="mr-1.5 h-4 w-4" />{t("Verified: executed")}</Button>
        <Button variant="outline" className="h-11" data-testid="caller-verify-failed-btn" disabled={!ok("verify")} onClick={() => run("verify", ids, { outcome: "failed" })}>{t("Verified: not executed")}</Button>
      </>}
      <label className="ml-auto flex items-center gap-1.5 text-xs text-muted-foreground"><Switch checked={autoscroll} onCheckedChange={setAutoscroll} data-testid="caller-autoscroll" />{t("Autoscroll")}</label>
      <AlertDialog open={recall} onOpenChange={setRecall}>
        <AlertDialogContent data-testid="recall-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("Recall")} {label}?</AlertDialogTitle>
            <AlertDialogDescription>{t("recall.explain")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="recall-cancel">{t("Cancel")}</AlertDialogCancel>
            <AlertDialogAction data-testid="recall-confirm" onClick={() => run("recall", ids, { confirm: true })}>{t("Recall explicitly")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
