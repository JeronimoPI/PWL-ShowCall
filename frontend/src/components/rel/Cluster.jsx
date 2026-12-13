import { useEffect, useState } from "react";
import { RefreshCw, ShieldAlert, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { http, notifyError } from "@/lib/api";

// Primary/standby (F16): replication of verified snapshots, MANUAL takeover only (user decision), fencing of the old primary.
export function Cluster({ t }) {
  const [c, setC] = useState(null);
  const [f, setF] = useState({ peer_url: "", secret: "" });
  const [open, setOpen] = useState(false);
  const err = (e) => notifyError(e, t);
  const load = () => http.get("/cluster").then((r) => { setC(r.data); setF((x) => ({ ...x, peer_url: r.data.peer_url || "" })); }).catch(err);
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return <section data-testid="cluster-panel" />;
  const save = (role) => http.put("/cluster", { role, peer_url: f.peer_url, secret: f.secret }).then((r) => { setC(r.data); setF({ ...f, secret: "" }); toast.success(t("Saved")); }).catch(err);
  const sync = () => http.post("/cluster/sync").then((r) => { toast.success(`${t("Replicated")}: ${r.data.replicated} · ${r.data.ms} ms`); load(); }).catch((e) => { err(e); load(); });
  const standby = c.role === "standby";
  return (
    <section className="space-y-3" data-testid="cluster-panel">
      <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
        <span data-testid="cluster-role" className={`rounded border px-2 py-1 uppercase ${standby ? "border-[hsl(var(--gold))] text-[hsl(var(--gold))]" : "border-primary text-primary"}`}>{t(standby ? "Standby" : "Primary")}</span>
        <span data-testid="cluster-epoch" className="rounded border px-2 py-1">{t("Epoch")} {c.epoch}</span>
        {c.fenced && <span data-testid="cluster-fenced" className="rounded border border-red-500 px-2 py-1 text-red-500">{t("Fenced")}</span>}
        <span data-testid="cluster-authority" className="text-muted-foreground">{c.output_block ? `${t("No output authority")}: ${c.output_block}` : t("Authority: this host")}</span>
      </div>
      <div className="grid max-w-xl gap-2 sm:grid-cols-2">
        <Input value={f.peer_url} onChange={(e) => setF({ ...f, peer_url: e.target.value })} placeholder={t("Other host address (https://…)")} className="h-9" data-testid="cluster-peer-input" />
        <Input type="password" value={f.secret} onChange={(e) => setF({ ...f, secret: e.target.value })} placeholder={c.has_secret ? t("Cluster secret (set — leave empty to keep)") : t("Shared cluster secret")} className="h-9" data-testid="cluster-secret-input" />
      </div>
      <div className="flex flex-wrap gap-2">
        {!standby && <Button size="sm" variant="outline" onClick={() => save("primary")} data-testid="cluster-save-primary"><Save className="mr-1.5 h-3.5 w-3.5" />{t("Save as primary")}</Button>}
        <Button size="sm" variant="outline" onClick={() => save("standby")} data-testid="cluster-save-standby">{t("Make this host standby")}</Button>
        {standby && <Button size="sm" variant="outline" onClick={sync} data-testid="cluster-sync-btn"><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{t("Sync now")}</Button>}
        {standby && <Button size="sm" variant="destructive" onClick={() => setOpen(true)} data-testid="cluster-takeover-btn"><ShieldAlert className="mr-1.5 h-3.5 w-3.5" />{t("Take over")}</Button>}
      </div>
      {standby && <p className="font-mono text-[11px] text-muted-foreground" data-testid="cluster-last-sync">{t("Last sync")}: {c.last_sync ? `${new Date(c.last_sync).toLocaleString()} · ${c.last_sync_ok ? "OK" : t("failed")}` : t("never")}</p>}
      <Takeover open={open} setOpen={setOpen} t={t} done={load} />
    </section>
  );
}

function Takeover({ open, setOpen, t, done }) {
  const [down, setDown] = useState(false);
  const [reason, setReason] = useState("");
  const go = () => http.post("/cluster/takeover", { confirm: true, primary_confirmed_down: down, reason })
    .then((r) => { toast.success(`${t("Takeover complete")} · ${t("Epoch")} ${r.data.epoch} · ${r.data.fenced_ack ? t("old primary fenced") : t("old primary confirmed down")}`); setOpen(false); done(); })
    .catch((e) => notifyError(e, t));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent data-testid="takeover-dialog">
        <DialogHeader><DialogTitle>{t("Take over leadership?")}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{t("takeover.explain")}</p>
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("Reason (logged)")} className="h-9" data-testid="takeover-reason" />
        <label className="flex items-start gap-2 text-sm"><Checkbox checked={down} onCheckedChange={(v) => setDown(!!v)} data-testid="takeover-confirm-down" />{t("I have confirmed the old primary is really down (only needed if it cannot be fenced)")}</label>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setOpen(false)} data-testid="takeover-cancel">{t("Cancel")}</Button>
          <Button variant="destructive" onClick={go} data-testid="takeover-confirm-btn">{t("Take over")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
