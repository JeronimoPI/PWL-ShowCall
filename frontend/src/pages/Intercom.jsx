import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { http, notifyError } from "@/lib/api";
import { useT } from "@/lib/settings";
import { useLiveEvents } from "@/lib/live";
import { useBranding } from "@/hooks/useBranding";
import { PageHeader } from "@/components/PageHeader";
import { Chat } from "@/components/intercom/Chat";

export default function Intercom() {
  const { pid } = useParams();
  const t = useT();
  const err = useCallback((e) => notifyError(e, t), [t]);
  const { branding } = useBranding(pid);
  const [d, setD] = useState({ prod: null, cats: [], marks: [], people: {} });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    Promise.all([`/productions/${pid}`, `/productions/${pid}/categories`, `/productions/${pid}/marks`, `/productions/${pid}/members`].map((u) => http.get(u).then((r) => r.data).catch(() => [])))
      .then(([prod, cats, marks, members]) => setD({ prod, cats, marks, people: { "local-owner": t("Owner"), ...Object.fromEntries((members || []).map((m) => [m.user_id, m.user?.name || m.name])) } }));
  }, [pid, t]);
  useLiveEvents(pid, (ents) => { if (ents.has("message") || ents.has("channel") || ents.has("read")) setTick((x) => x + 1); });
  return (
    <div className="flex h-screen flex-col bg-background text-foreground" data-testid="intercom-page">
      <PageHeader pid={pid} eyebrow={`${t("Intercom")} · ${d.prod?.name || ""}`} title={t("Chat & push-to-talk")} logoUrl={branding?.logoUrl}>
        <p className="hidden max-w-sm text-right text-[11px] text-muted-foreground md:block">{t("Not a replacement for professional intercom.")}</p>
      </PageHeader>
      <Chat client={http} pid={pid} cats={d.cats} marks={d.marks} people={d.people} t={t} err={err} tick={tick} />
    </div>
  );
}
