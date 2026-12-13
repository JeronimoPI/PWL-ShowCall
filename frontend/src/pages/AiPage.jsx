import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { http, notifyError } from "@/lib/api";
import { useT } from "@/lib/settings";
import { useBranding } from "@/hooks/useBranding";
import { PageHeader } from "@/components/PageHeader";
import { AiSettings } from "@/components/ai/AiSettings";
import { AiAssist, AiUsage } from "@/components/ai/AiAssist";

export default function AiPage() {
  const { pid } = useParams();
  const t = useT();
  const err = useCallback((e) => notifyError(e, t), [t]);
  const { branding } = useBranding(pid);
  const [d, setD] = useState({ prod: null, cats: [], scripts: [], providers: [] });
  const [st, setSt] = useState(null);
  const [tab, setTab] = useState("assist");
  useEffect(() => {
    Promise.all([`/productions/${pid}`, `/productions/${pid}/categories`, `/productions/${pid}/scripts`, "/ai/providers", `/productions/${pid}/ai/settings`].map((u) => http.get(u).then((r) => r.data)))
      .then(([prod, cats, scripts, providers, s]) => { setD({ prod, cats, scripts, providers }); setSt(s); }).catch(err);
  }, [pid, err]);
  return (
    <div className="flex h-screen flex-col bg-background text-foreground" data-testid="ai-page">
      <PageHeader pid={pid} eyebrow={`${t("AI assistant")} · ${d.prod?.name || ""}`} title={t("Suggestions with human review")} logoUrl={branding?.logoUrl}>
        <span data-testid="ai-status" className={`rounded-sm border px-2 py-1 font-mono text-[10px] uppercase ${st?.enabled ? "border-emerald-500/50 text-emerald-400" : "border-border text-muted-foreground"}`}>
          {st?.enabled ? `${t("AI on")} · ${st.provider}${d.prod?.live_lock && st.pause_during_show ? ` · ${t("paused (show)")}` : ""}` : t("AI off — no provider traffic")}
        </span>
      </PageHeader>
      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="mx-4 mt-2 self-start">
          <TabsTrigger value="assist" data-testid="ai-tab-assist">{t("Analyse & review")}</TabsTrigger>
          <TabsTrigger value="settings" data-testid="ai-tab-settings">{t("Settings")}</TabsTrigger>
          <TabsTrigger value="usage" data-testid="ai-tab-usage">{t("Usage & costs")}</TabsTrigger>
        </TabsList>
        <TabsContent value="assist" className="mt-0 min-h-0 flex-1 data-[state=active]:flex"><AiAssist pid={pid} scripts={d.scripts} enabled={!!st?.enabled && !(d.prod?.live_lock && st?.pause_during_show)} paused={!!(st?.enabled && d.prod?.live_lock && st?.pause_during_show)} t={t} err={err} /></TabsContent>
        <TabsContent value="settings" className="min-h-0 flex-1 overflow-y-auto">{d.providers.length > 0 && <AiSettings pid={pid} cats={d.cats} providers={d.providers} t={t} err={err} onChange={setSt} />}</TabsContent>
        <TabsContent value="usage" className="min-h-0 flex-1 overflow-y-auto">{tab === "usage" && <AiUsage pid={pid} t={t} />}</TabsContent>
      </Tabs>
    </div>
  );
}
