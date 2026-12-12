import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { mhttp } from "@/lib/sync";
import { liveAction } from "@/lib/liveapi";
import { OperatorView } from "@/components/live/OperatorView";

// Tablet operator mode (F07): follows the running session and sends receipt/execution. Needs the host; nothing is queued offline.
export function MobileLive({ pid, catMap, t, online }) {
  const [v, setV] = useState(null);
  const [none, setNone] = useState(false);
  const load = useCallback(async () => {
    try {
      const ss = (await mhttp.get(`/productions/${pid}/sessions`)).data;
      const s = ss.find((x) => x.state === "running" && x.mode !== "practice") || ss.find((x) => x.state === "running");
      setNone(!s);
      setV(s ? (await mhttp.get(`/sessions/${s.id}`)).data : null);
    } catch { /* host unreachable: keep last view, actions are disabled below */ }
  }, [pid]);
  useEffect(() => { load(); const i = setInterval(load, 1500); return () => clearInterval(i); }, [load]);
  const run = (action, ids, extra) => liveAction(mhttp, v.id, action, ids, extra).then(load)
    .catch((e) => toast.error(e.response?.data?.detail ? `${e.response.data.detail.code} · ${t(e.response.data.detail.message.split(":")[0])}` : t("Host not reachable")));
  if (!online) return <p className="p-6 text-sm text-[hsl(var(--gold))]" data-testid="mobile-live-offline">{t("Offline: live confirmations need the host and are never queued.")}</p>;
  if (none || !v) return <p className="p-6 text-sm text-muted-foreground" data-testid="mobile-live-none">{t("No session running.")}</p>;
  return (
    <div data-testid="mobile-live">
      <p className="px-4 pt-3 font-mono text-[10px] uppercase tracking-widest text-muted-foreground" data-testid="mobile-live-session">{t(`mode.${v.mode}`)} · {v.name}</p>
      <OperatorView v={v} catMap={catMap} run={run} t={t} />
    </div>
  );
}
