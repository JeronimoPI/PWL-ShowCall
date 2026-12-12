import { useState } from "react";
import { Hand, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategoryBadge } from "@/components/Brand";
import { StateChip, FROM } from "@/lib/liveapi";

const ACTIVE = ["standby", "called", "acknowledged", "unknown"];

// Operator feedback (F07): individual receipt and execution per operator; works on the desktop and on paired tablets.
export function OperatorView({ v, catMap, run, t }) {
  const [op, setOp] = useState(() => localStorage.getItem("ssm.live.operator") || "");
  const [cat, setCat] = useState(() => localStorage.getItem("ssm.live.opcat") || "all");
  const save = (k, x, f) => { f(x); localStorage.setItem(k, x); };
  const mine = v.marks.filter((x) => cat === "all" || x.snapshot.category_id === cat);
  const active = mine.filter((x) => ACTIVE.includes(x.state));
  const next = mine.filter((x) => x.state === "pending").slice(0, 3);
  const cats = [...new Set(v.marks.map((x) => x.snapshot.category_id))].map((id) => catMap[id]).filter(Boolean);
  const acked = (x) => x.acks.some((a) => a.operator === op);
  return (
    <div className="space-y-4 p-4" data-testid="operator-view">
      <div className="flex flex-wrap gap-2">
        <Input value={op} onChange={(e) => save("ssm.live.operator", e.target.value, setOp)} placeholder={t("Your position (e.g. LX desk)")} className="h-9 w-56" data-testid="operator-name-input" />
        <Select value={cat} onValueChange={(x) => save("ssm.live.opcat", x, setCat)}>
          <SelectTrigger className="h-9 w-44" data-testid="operator-category-select"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="all">{t("All categories")}</SelectItem>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.prefix} · {c.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {!op && <p className="text-xs text-[hsl(var(--gold))]" data-testid="operator-name-hint">{t("Enter your position so the caller sees who confirmed.")}</p>}
      {active.length === 0 && <p className="rounded border border-dashed p-6 text-center text-sm text-muted-foreground" data-testid="operator-idle">{t("Nothing on standby for you.")}</p>}
      {active.map((x) => (
        <div key={x.id} data-testid={`operator-card-${x.mark_id}`} className={`space-y-3 rounded border p-4 ${x.state === "called" ? "border-primary bg-primary/10" : x.state === "unknown" ? "border-fuchsia-400" : ""}`}>
          <div className="flex items-center gap-3">
            <CategoryBadge cat={catMap[x.snapshot.category_id]} label={x.snapshot.display} />
            <span className="flex-1 truncate text-base font-semibold">{x.snapshot.title}</span>
            <StateChip state={x.state} t={t} testid={`operator-state-${x.mark_id}`} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-14 text-base" disabled={!op || acked(x) || !FROM.ack.includes(x.state)} data-testid={`operator-ack-${x.mark_id}`}
              onClick={() => run("ack", [x.mark_id], { operator: op })}><Hand className="mr-2 h-5 w-5" />{acked(x) ? t("Received ✓") : t("Received")}</Button>
            <Button className="h-14 text-base" disabled={!FROM.complete.includes(x.state)} data-testid={`operator-done-${x.mark_id}`}
              onClick={() => run("complete", [x.mark_id], { operator: op })}><CheckCheck className="mr-2 h-5 w-5" />{t("Executed")}</Button>
          </div>
          {x.acks.length > 0 && <p className="font-mono text-[11px] text-sky-300">{x.acks.map((a) => a.operator).join(" · ")}</p>}
        </div>
      ))}
      {next.length > 0 && <div><p className="eyebrow mb-1">{t("Coming up")}</p>{next.map((x) => <p key={x.id} className="text-sm text-muted-foreground">{x.snapshot.display} · {x.snapshot.title}</p>)}</div>}
    </div>
  );
}
