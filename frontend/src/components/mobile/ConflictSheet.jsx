import { GitMerge } from "lucide-react";
import { Button } from "@/components/ui/button";

const Col = ({ label, m, testid }) => (
  <div className="min-w-0 flex-1 rounded border p-2" data-testid={testid}>
    <p className="eyebrow">{label}</p>
    <p className="mt-1 break-words text-sm font-medium">{m?.title ?? "—"}</p>
    {m?.description && <p className="mt-0.5 break-words text-xs text-muted-foreground">{m.description}</p>}
  </div>
);

export function ConflictSheet({ ops, onResolve, t }) {
  return (
    <div className="space-y-3 border-b border-destructive/40 bg-destructive/5 p-3" data-testid="mobile-conflicts">
      {ops.map((op) => (
        <div key={op.operation_id} className="space-y-2" data-testid={`mobile-conflict-${op.target_id}`}>
          <p className="flex items-center gap-2 text-sm font-semibold"><GitMerge className="h-4 w-4 text-destructive" />
            {op.state === "rejected" ? t("Edit rejected by host") : op.reason === "deleted" ? t("Mark was deleted elsewhere") : t("Changed elsewhere while you were offline")} · <span className="font-mono">{op.title}</span>
          </p>
          {op.state === "rejected" ? <p className="text-xs text-muted-foreground">{op.reason} {op.message}</p> : (
            <div className="flex gap-2"><Col label={t("Host version")} m={op.server} testid="conflict-server" /><Col label={t("Your offline edit")} m={op.payload} testid="conflict-local" /></div>
          )}
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" className="flex-1" data-testid="conflict-keep-server" onClick={() => onResolve(op, "server")}>{op.state === "rejected" ? t("Discard") : t("Keep host version")}</Button>
            {op.state === "conflict" && op.server && <Button size="sm" className="flex-1" data-testid="conflict-use-mine" onClick={() => onResolve(op, "mine")}>{t("Use my edit")}</Button>}
          </div>
        </div>
      ))}
    </div>
  );
}
