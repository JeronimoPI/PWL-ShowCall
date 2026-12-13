import { useParams } from "react-router-dom";
import { useT } from "@/lib/settings";
import { useBranding } from "@/hooks/useBranding";
import { PageHeader } from "@/components/PageHeader";
import { Backups } from "@/components/ws/ProductionDialog";
import { Diagnostics } from "@/components/rel/Diagnostics";
import { Cluster } from "@/components/rel/Cluster";
import { Updates } from "@/components/rel/Updates";

const Block = ({ n, title, children }) => (
  <div className="space-y-3"><p className="eyebrow"><span className="mr-2 font-mono text-primary">{n}</span>{title}</p>{children}</div>
);

// Gate 6 reliability (F16, F22): pre-show diagnostics + sign-off sheet, backups, standby/takeover, signed updates and plugins.
export default function ReliabilityPage() {
  const { pid } = useParams();
  const t = useT();
  const { branding } = useBranding(pid);
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground" data-testid="reliability-page">
      <PageHeader pid={pid} eyebrow={t("Reliability")} title={t("Pre-show check, backups, standby and updates")} logoUrl={branding?.logoUrl} />
      <div className="grid gap-12 p-6 xl:grid-cols-2">
        <Block n="01" title={t("Pre-show check")}><Diagnostics pid={pid} t={t} /></Block>
        <Block n="02" title={t("Backups")}><Backups ws={{ pid }} t={t} /></Block>
        <Block n="03" title={t("Standby host")}><Cluster t={t} /></Block>
        <Block n="04" title={t("Safe updates")}><Updates t={t} /></Block>
      </div>
    </div>
  );
}
