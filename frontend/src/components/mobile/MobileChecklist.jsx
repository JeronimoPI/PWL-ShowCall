import { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { mhttp, cacheGet, cacheSet } from "@/lib/sync";
import { RunView } from "@/components/plan/Checklists";
import { localDate } from "@/components/plan/util";

// Checklist mode (F15/F13): runs per session; ticking needs the host (checklists are not queued offline).
export function MobileChecklist({ pid, t, online }) {
  const [lists, setLists] = useState([]);
  const [runs, setRuns] = useState([]);
  const session = `${localDate()} ${t("show")}`;
  const load = async () => {
    try {
      const [l, r] = await Promise.all([mhttp.get(`/productions/${pid}/checklists`), mhttp.get(`/productions/${pid}/checklist-runs`)]);
      setLists(l.data); setRuns(r.data);
      await cacheSet(`cl:${pid}`, { lists: l.data, runs: r.data });
    } catch {
      const c = await cacheGet(`cl:${pid}`);
      if (c) { setLists(c.lists); setRuns(c.runs); }
    }
  };
  useEffect(() => { load(); }, [pid, online]); // eslint-disable-line react-hooks/exhaustive-deps
  const err = (e) => toast.error(e.response?.data?.detail?.message || t("Host not reachable"));
  const start = (c) => mhttp.post(`/checklists/${c.id}/runs`, { session }).then(load).catch(err);
  return (
    <div className="space-y-3 p-4" data-testid="mobile-checklists">
      {!online && <p className="text-xs text-[hsl(var(--gold))]" data-testid="mobile-checklist-offline">{t("Offline: showing the last known state. Ticking items needs the host.")}</p>}
      {lists.map((c) => {
        const run = runs.find((r) => r.checklist_id === c.id && r.session === session);
        return run ? <RunView key={c.id} run={run} t={t} err={err} onChange={load} client={mhttp} testPrefix="mobile-run" /> : (
          <div key={c.id} className="flex items-center justify-between rounded border p-3">
            <span className="text-sm font-medium">{c.name} <span className="text-xs text-muted-foreground">{c.items.length}</span></span>
            <Button size="sm" disabled={!online} onClick={() => start(c)} data-testid={`mobile-checklist-start-${c.id}`}><Play className="mr-1 h-4 w-4" />{t("Start")}</Button>
          </div>
        );
      })}
      {!lists.length && <p className="text-sm text-muted-foreground">{t("No checklists in this production.")}</p>}
    </div>
  );
}
