import { Wifi, WifiOff, CloudUpload, ShieldX, RefreshCw } from "lucide-react";

const fmt = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");

export function StatusStrip({ sync, t }) {
  const { conn, outbox, lastSync, stale } = sync;
  const pending = outbox.filter((o) => o.state === "pending").length;
  if (conn === "revoked") {
    return (
      <div data-testid="mobile-revoked-banner" className="flex items-center gap-2 bg-destructive px-3 py-2 text-sm font-medium text-destructive-foreground">
        <ShieldX className="h-4 w-4" />{t("This device was revoked. Ask the production admin for a new pairing code.")}
      </div>
    );
  }
  return (
    <>
      <div className="flex items-center gap-3 px-3 pb-2 text-xs">
        <span data-testid="mobile-conn-status" data-state={conn} className={`inline-flex items-center gap-1.5 font-mono uppercase tracking-wider ${conn === "live" ? "text-emerald-400" : "text-[hsl(var(--gold))]"}`}>
          {conn === "live" ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}{conn === "live" ? t("Live") : conn === "connecting" ? t("Connecting") : t("Offline")}
        </span>
        <span className="text-muted-foreground" data-testid="mobile-last-sync">{t("Synced")} {fmt(lastSync)}</span>
        <span className="flex-1" />
        {pending > 0 && <span data-testid="mobile-outbox-count" className="inline-flex items-center gap-1 rounded bg-secondary px-2 py-0.5 font-mono"><CloudUpload className="h-3.5 w-3.5" />{pending}</span>}
        <button data-testid="mobile-sync-btn" onClick={sync.sync} className="text-muted-foreground"><RefreshCw className="h-4 w-4" /></button>
      </div>
      {stale && conn !== "connecting" && (
        <div data-testid="mobile-stale-banner" className="border-y border-[hsl(var(--gold))]/40 bg-[hsl(var(--gold))]/10 px-3 py-2 text-xs text-[hsl(var(--gold))]">
          <b className="font-semibold">{t("STALE")}</b> · {t("Showing the cached copy from {time}. Edits wait in the outbox; live calls are never queued or replayed.", { time: fmt(lastSync) })}
        </div>
      )}
    </>
  );
}
