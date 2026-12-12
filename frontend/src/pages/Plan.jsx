import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ChevronLeft, Download } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Brand";
import { http, notifyError, API } from "@/lib/api";
import { useT } from "@/lib/settings";
import { useLiveEvents } from "@/lib/live";
import { RunningOrder } from "@/components/plan/RunningOrder";
import { Timeline } from "@/components/plan/Timeline";
import { Tasks } from "@/components/plan/Tasks";
import { Checklists } from "@/components/plan/Checklists";
import { Groups } from "@/components/plan/Groups";

export default function Plan() {
  const { pid } = useParams();
  const t = useT();
  const [d, setD] = useState({ prod: null, cats: [], marks: [], sections: [], timings: [], users: [] });
  const err = useCallback((e) => notifyError(e, t), [t]);
  const load = useCallback(async () => {
    try {
      const [prod, cats, marks, sections, timings] = await Promise.all(
        [`/productions/${pid}`, `/productions/${pid}/categories`, `/productions/${pid}/marks`, `/productions/${pid}/sections`, `/productions/${pid}/timings`].map((u) => http.get(u).then((r) => r.data)));
      // Assignees and mentions: members of this production plus the local owner, never every account on the host.
      const members = await http.get(`/productions/${pid}/members`).then((r) => r.data).catch(() => []);
      const users = [{ id: "local-owner", name: t("Local owner") }, ...members.map((m) => m.user).filter(Boolean)];
      setD({ prod, cats, marks, sections, timings, users });
    } catch (e) { err(e); }
  }, [pid, err, t]);
  useEffect(() => { load(); }, [load]);
  const live = useLiveEvents(pid, load);
  const catMap = Object.fromEntries(d.cats.map((c) => [c.id, c]));
  const ctx = { ...d, pid, t, err, reload: load, catMap };
  const exp = (what, fmt = "csv") => window.open(`${API}/productions/${pid}/plan-export?what=${what}&fmt=${fmt}`, "_blank");
  return (
    <div className="min-h-screen bg-background text-foreground" data-testid="plan-page">
      <header className="flex items-center gap-3 border-b px-4 py-2">
        <Link to={`/p/${pid}`} data-testid="plan-back-btn" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /><Logo compact /></Link>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{t("Production planning")}</p>
          <h1 className="truncate text-lg font-semibold" data-testid="plan-production-name">{d.prod?.name}</h1>
        </div>
        <span data-testid="plan-live-status" className="font-mono text-[10px] uppercase text-muted-foreground">{live.state === "live" ? t("Live") : t("Offline")}</span>
        {[["running_order", "Running order"], ["tasks", "Tasks"], ["checklists", "Checklists"], ["graph", "Dependencies"]].map(([w, l]) => (
          <Button key={w} size="sm" variant="ghost" className="h-8 text-xs" data-testid={`plan-export-${w}`} onClick={() => exp(w)}><Download className="mr-1 h-3.5 w-3.5" />{t(l)}</Button>
        ))}
      </header>
      <main className="px-4 py-4">
        <Tabs defaultValue="order">
          <TabsList>
            <TabsTrigger value="order" data-testid="plan-tab-order">{t("Running order")}</TabsTrigger>
            <TabsTrigger value="timeline" data-testid="plan-tab-timeline">{t("Timeline")}</TabsTrigger>
            <TabsTrigger value="tasks" data-testid="plan-tab-tasks">{t("Notes & tasks")}</TabsTrigger>
            <TabsTrigger value="checklists" data-testid="plan-tab-checklists">{t("Checklists")}</TabsTrigger>
            <TabsTrigger value="groups" data-testid="plan-tab-groups">{t("Groups & dependencies")}</TabsTrigger>
          </TabsList>
          <TabsContent value="order"><RunningOrder {...ctx} /></TabsContent>
          <TabsContent value="timeline"><Timeline {...ctx} /></TabsContent>
          <TabsContent value="tasks"><Tasks {...ctx} /></TabsContent>
          <TabsContent value="checklists"><Checklists {...ctx} /></TabsContent>
          <TabsContent value="groups"><Groups {...ctx} /></TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
