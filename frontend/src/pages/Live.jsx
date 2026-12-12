import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, ListPlus } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Brand";
import { http, notifyError } from "@/lib/api";
import { useT } from "@/lib/settings";
import { useLiveEvents } from "@/lib/live";
import { liveAction } from "@/lib/liveapi";
import { StartPanel } from "@/components/live/StartPanel";
import { LiveStatus } from "@/components/live/LiveStatus";
import { CueList } from "@/components/live/CueList";
import { CallerBar } from "@/components/live/CallerBar";
import { OperatorView } from "@/components/live/OperatorView";
import { SessionLog } from "@/components/live/SessionLog";
import { Outputs } from "@/components/live/Outputs";
import { Report } from "@/components/live/Report";

export default function Live() {
  const { pid } = useParams();
  const [qs, setQs] = useSearchParams();
  const t = useT();
  const err = useCallback((e) => notifyError(e, t), [t]);
  const [d, setD] = useState({ prod: null, cats: [], marks: [], variants: [], scripts: [], sessions: [] });
  const [v, setV] = useState(null);
  const [selected, setSelected] = useState([]);
  const [autoscroll, setAutoscroll] = useState(true);
  const sid = qs.get("s");
  const autoOpened = useRef(false);
  const loadBase = useCallback(async () => {
    try {
      const [prod, cats, marks, variants, scripts, sessions] = await Promise.all([`/productions/${pid}`, `/productions/${pid}/categories`, `/productions/${pid}/marks`,
        `/productions/${pid}/variants`, `/productions/${pid}/scripts`, `/productions/${pid}/sessions`].map((u) => http.get(u).then((r) => r.data)));
      setD({ prod, cats, marks, variants, scripts, sessions });
      // Open the running rehearsal/show only once, on the first load of a URL without ?s — never while the user picks or starts another session.
      if (!autoOpened.current) {
        autoOpened.current = true;
        const run = sessions.find((s) => s.state === "running" && s.mode !== "practice");
        if (run && !new URLSearchParams(window.location.search).get("s")) setQs({ s: run.id }, { replace: true });
      }
    } catch (e) { err(e); }
  }, [pid, err, setQs]);
  const loadView = useCallback(() => (sid ? http.get(`/sessions/${sid}`).then((r) => setV(r.data)).catch(err) : setV(null)), [sid, err]);
  useEffect(() => { loadBase(); }, [loadBase]);
  useEffect(() => { loadView(); setSelected([]); }, [loadView]);
  const live = useLiveEvents(pid, (ents) => { if (ents.has("session")) { loadView(); loadBase(); } });
  const catMap = Object.fromEntries(d.cats.map((c) => [c.id, c]));
  const run = (action, ids = [], extra = {}) => liveAction(http, sid, action, ids, extra).then(() => { if (action !== "ack") setSelected([]); loadView(); }).catch(err);
  const start = (body) => http.post(`/productions/${pid}/sessions`, body).then((r) => { setQs({ s: r.data.id }); loadBase(); }).catch(err);
  const arm = (armed) => http.post(`/sessions/${sid}/arm`, { armed, confirm: true }).then(loadView).catch(err);
  const block = (blocked) => http.post(`/productions/${pid}/outputs-block`, { blocked }).then(loadView).catch(err);
  const end = () => http.post(`/sessions/${sid}/end`).then(() => { loadView(); loadBase(); }).catch(err);
  return (
    <div className="flex h-screen flex-col bg-background text-foreground" data-testid="live-page">
      <header className="flex items-center gap-3 border-b px-4 py-2">
        <Link to={`/p/${pid}`} data-testid="live-back-btn" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /><Logo compact /></Link>
        <div className="min-w-0 flex-1">
          <p className="eyebrow">{t("Showcalling")} · {d.prod?.name}</p>
          <h1 className="truncate text-lg font-semibold" data-testid="live-session-name">{v ? v.name : t("No session open")}</h1>
        </div>
        {v && <Button size="sm" variant="ghost" className="h-8 text-xs" data-testid="live-new-session-btn" onClick={() => setQs({})}><ListPlus className="mr-1 h-3.5 w-3.5" />{t("Sessions")}</Button>}
      </header>
      {v && <LiveStatus v={v} conn={live.state} t={t} run={run} onArm={arm} onBlock={block} onEnd={end} />}
      <Tabs defaultValue="caller" className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-4 mt-2 self-start">
          <TabsTrigger value="caller" data-testid="live-tab-caller">{t("Caller")}</TabsTrigger>
          <TabsTrigger value="operator" data-testid="live-tab-operator">{t("Operator")}</TabsTrigger>
          <TabsTrigger value="report" data-testid="live-tab-report">{t("Report")}</TabsTrigger>
          <TabsTrigger value="outputs" data-testid="live-tab-outputs">{t("Outputs")}</TabsTrigger>
        </TabsList>
        {["caller", "operator", "report"].map((k) => !v && (
          <TabsContent key={k} value={k} className="min-h-0 flex-1 overflow-y-auto">
            <StartPanel sessions={d.sessions} variants={d.variants} scripts={d.scripts} onStart={start} onOpen={(id) => setQs({ s: id })} t={t} />
          </TabsContent>
        ))}
        {v && <>
          <TabsContent value="caller" className="mt-0 min-h-0 flex-1 data-[state=active]:flex">
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="min-h-0 flex-1"><CueList v={v} catMap={catMap} selected={selected} setSelected={setSelected} autoscroll={autoscroll} t={t} /></div>
              <CallerBar v={v} selected={selected} run={run} autoscroll={autoscroll} setAutoscroll={setAutoscroll} t={t} />
            </div>
            <div className="hidden w-[340px] lg:block"><SessionLog v={v} t={t} /></div>
          </TabsContent>
          <TabsContent value="operator" className="min-h-0 flex-1 overflow-y-auto"><OperatorView v={v} catMap={catMap} run={run} t={t} /></TabsContent>
          <TabsContent value="report" className="min-h-0 flex-1 overflow-y-auto"><Report v={v} t={t} /></TabsContent>
        </>}
        <TabsContent value="outputs" className="min-h-0 flex-1 overflow-y-auto"><Outputs pid={pid} marks={d.marks} cats={d.cats} t={t} err={err} /></TabsContent>
      </Tabs>
    </div>
  );
}
