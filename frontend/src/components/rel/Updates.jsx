import { useEffect, useState } from "react";
import { PackageCheck, Undo2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { http, notifyError } from "@/lib/api";

// Signed updates (F22): signature check, never during a show, backup of every production first, active only after a manual restart.
export function Updates({ t }) {
  const [u, setU] = useState(null);
  const [m, setM] = useState({ manifest: "", signature: "" });
  const [plugins, setPlugins] = useState([]);
  const err = (e) => notifyError(e, t);
  const load = () => { http.get("/updates").then((r) => setU(r.data)).catch(err); http.get("/plugins").then((r) => setPlugins(r.data)).catch(err); };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stage = () => {
    if (!window.confirm(t("Stage this update? Every production is backed up first; it becomes active after a manual restart."))) return;
    http.post("/updates/stage", m, { params: { confirm: true } }).then((r) => { toast.success(`${t("Update staged")}: ${r.data.staged.version} · ${r.data.backups} ${t("Backups")}`); setM({ manifest: "", signature: "" }); load(); }).catch(err);
  };
  const rollback = () => http.post("/updates/rollback").then(() => { toast.success(t("Staged update removed")); load(); }).catch(err);
  return (
    <section className="space-y-3" data-testid="updates-panel">
      <p className="font-mono text-xs" data-testid="update-version">{t("Version")} {u?.version}{u?.staged ? ` → ${u.staged.version} (${t("after restart")})` : ""}</p>
      <Textarea value={m.manifest} onChange={(e) => setM({ ...m, manifest: e.target.value })} placeholder={t("Update manifest (JSON)")} className="h-24 max-w-xl font-mono text-xs" data-testid="update-manifest-input" />
      <Input value={m.signature} onChange={(e) => setM({ ...m, signature: e.target.value })} placeholder={t("Signature (base64)")} className="h-9 max-w-xl font-mono text-xs" data-testid="update-signature-input" />
      <div className="flex gap-2">
        <Button size="sm" variant="outline" disabled={!m.manifest || !m.signature} onClick={stage} data-testid="update-stage-btn"><PackageCheck className="mr-1.5 h-3.5 w-3.5" />{t("Verify & stage")}</Button>
        {u?.staged && <Button size="sm" variant="ghost" onClick={rollback} data-testid="update-rollback-btn"><Undo2 className="mr-1.5 h-3.5 w-3.5" />{t("Roll back")}</Button>}
      </div>
      <div className="pt-2">
        <p className="eyebrow mb-1">{t("Plugins (isolated)")}</p>
        {plugins.length === 0 && <p className="text-xs text-muted-foreground" data-testid="plugins-empty">{t("No plugins installed.")}</p>}
        {plugins.map((p) => (
          <p key={p.name} className="font-mono text-xs" data-testid={`plugin-${p.name}`}>{p.name} {p.version} · <span className={p.signed ? "text-emerald-500" : "text-red-500"}>{t(p.signed ? "signed" : "not signed — blocked")}</span></p>))}
      </div>
    </section>
  );
}
