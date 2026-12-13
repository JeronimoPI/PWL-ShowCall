import { useEffect, useState } from "react";
import { History, RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { http, notifyError } from "@/lib/api";
import { useWs } from "@/pages/Workspace";

const MODULES = [["scripts", []], ["annotations", []], ["data_import", []], ["adapters", ["data_import"]], ["export", []], ["ocr", ["scripts"]]];
const join = (a) => (a || []).join(", ");
const split = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);

export function Backups({ ws, t }) {
  const [rows, setRows] = useState([]);
  const load = () => http.get(`/productions/${ws.pid}/backups`).then((r) => setRows(r.data)).catch((e) => notifyError(e, t));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const make = async () => { try { await http.post(`/productions/${ws.pid}/backups`); load(); toast.success(t("Backup written")); } catch (e) { notifyError(e, t); } };
  const verify = async (b) => {
    try { const r = await http.post(`/backups/${b.id}/verify`); r.data.ok ? toast.success(t("Backup intact")) : toast.error(`ERR_0x100E · ${t("Backup integrity check failed")}`); } catch (e) { notifyError(e, t); }
  };
  const restore = async (b) => { try { const r = await http.post(`/backups/${b.id}/restore`); toast.success(`${t("Restored as")} ${r.data.name}`); } catch (e) { notifyError(e, t); } };
  return (
    <div className="space-y-3" data-testid="backups">
      <p className="text-xs text-muted-foreground">{t("A backup is a full project package (sources, Marks, annotations) written to the local data folder with a SHA-256 check. Restoring creates a new production; nothing is overwritten.")}</p>
      <Button size="sm" data-testid="backup-create" onClick={make}>{t("Create backup")}</Button>
      <div className="max-h-[40vh] overflow-auto">
        {rows.map((b) => (
          <div key={b.id} className="flex items-center gap-3 border-b py-2 text-sm" data-testid={`backup-${b.id}`}>
            <span className="font-mono text-xs text-muted-foreground">{new Date(b.at).toLocaleString()}</span>
            <span className="flex-1 truncate font-mono text-xs">{b.file} · {(b.size / 1024).toFixed(0)} KB</span>
            <Button size="sm" variant="outline" data-testid={`backup-verify-${b.id}`} onClick={() => verify(b)}>{t("Verify")}</Button>
            <Button size="sm" variant="outline" aria-label={t("Restore")} data-testid={`backup-restore-${b.id}`} onClick={() => restore(b)}><RotateCcw className="h-3.5 w-3.5" /></Button>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">{t("No backups yet.")}</p>}
      </div>
    </div>
  );
}

export function ProductionDialog({ open, onOpenChange }) {
  const ws = useWs();
  const { t } = ws;
  const p = ws.production;
  const [f, setF] = useState(null);
  const [rps, setRps] = useState([]);
  const [audit, setAudit] = useState([]);
  const [rpLabel, setRpLabel] = useState("");
  const loadRps = () => http.get(`/productions/${ws.pid}/restore-points`).then((r) => setRps(r.data));
  useEffect(() => {
    if (!open || !p) return;
    setF({ name: p.name, description: p.description, venues: join(p.venues), run_periods: join(p.run_periods), variants: join(p.variants) });
    loadRps();
    http.get(`/productions/${ws.pid}/audit`).then((r) => setAudit(r.data));
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async () => {
    try { await http.patch(`/productions/${ws.pid}`, { name: f.name, description: f.description, venues: split(f.venues), run_periods: split(f.run_periods), variants: split(f.variants) }); ws.reload.loadProduction(); toast.success(t("Saved")); } catch (e) { notifyError(e, t); }
  };
  const setModule = async (k, v) => { try { await http.patch(`/productions/${ws.pid}`, { modules: { [k]: v } }); ws.reload.loadProduction(); } catch (e) { notifyError(e, t); } };
  const addRp = async () => { try { await http.post(`/productions/${ws.pid}/restore-points`, { label: rpLabel || t("Manual restore point") }); setRpLabel(""); loadRps(); toast.success(t("Restore point created")); } catch (e) { notifyError(e, t); } };
  const restore = async (rp) => {
    if (!window.confirm(t("Restore this point? The current state is saved as a restore point first."))) return;
    try { await http.post(`/restore-points/${rp.id}/restore`); ["loadProduction", "loadCats", "loadScripts", "loadMarks", "loadAnns"].forEach((k) => ws.reload[k]()); loadRps(); toast.success(t("Restored")); } catch (e) { notifyError(e, t); }
  };
  const saveTpl = async () => { try { await http.post("/templates", { name: `${p.name} (${t("template")})`, kind: "production", source_production_id: ws.pid }); toast.success(t("Saved as template")); } catch (e) { notifyError(e, t); } };
  if (!p || !f) return null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl" data-testid="production-dialog">
        <DialogHeader><DialogTitle>{p.name}</DialogTitle></DialogHeader>
        <Tabs defaultValue="meta">
          <TabsList>
            <TabsTrigger value="meta" data-testid="prod-tab-meta">{t("Details")}</TabsTrigger>
            <TabsTrigger value="modules" data-testid="prod-tab-modules">{t("Modules")}</TabsTrigger>
            <TabsTrigger value="restore" data-testid="prod-tab-restore">{t("Restore points")}</TabsTrigger>
            <TabsTrigger value="backups" data-testid="prod-tab-backups">{t("Backups")}</TabsTrigger>
            <TabsTrigger value="audit" data-testid="prod-tab-audit">{t("Audit trail")}</TabsTrigger>
          </TabsList>
          <TabsContent value="meta" className="space-y-3">
            <div><Label>{t("Name")}</Label><Input data-testid="prod-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div><Label>{t("Description")}</Label><Textarea data-testid="prod-description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
            <div className="grid grid-cols-3 gap-2">
              <div><Label>{t("Venues")}</Label><Input data-testid="prod-venues" value={f.venues} onChange={(e) => setF({ ...f, venues: e.target.value })} /></div>
              <div><Label>{t("Run periods")}</Label><Input data-testid="prod-periods" value={f.run_periods} onChange={(e) => setF({ ...f, run_periods: e.target.value })} /></div>
              <div><Label>{t("Tour variants")}</Label><Input data-testid="prod-variants" value={f.variants} onChange={(e) => setF({ ...f, variants: e.target.value })} /></div>
            </div>
            <div className="flex gap-2"><Button data-testid="prod-save" onClick={save}><Save className="mr-1.5 h-4 w-4" />{t("Save")}</Button><Button variant="outline" data-testid="prod-save-template" onClick={saveTpl}>{t("Save as template")}</Button></div>
          </TabsContent>
          <TabsContent value="modules" className="space-y-2">
            {MODULES.map(([k, deps]) => (
              <div key={k} className="flex items-center justify-between border-b py-2">
                <div><p className="text-sm font-medium">{t(`module.${k}`)}</p>{deps.length > 0 && <p className="text-xs text-muted-foreground">{t("Requires")}: {deps.map((d) => t(`module.${d}`)).join(", ")}</p>}</div>
                <Switch data-testid={`module-${k}`} checked={p.modules?.[k] !== false && (k !== "ocr" || !!p.modules?.ocr)} onCheckedChange={(v) => setModule(k, v)} />
              </div>
            ))}
          </TabsContent>
          <TabsContent value="restore" className="space-y-3">
            <div className="flex gap-2"><Input data-testid="rp-label" placeholder={t("Label")} value={rpLabel} onChange={(e) => setRpLabel(e.target.value)} className="h-8" /><Button size="sm" data-testid="rp-create" onClick={addRp}><History className="mr-1.5 h-4 w-4" />{t("Create restore point")}</Button></div>
            <div className="max-h-[45vh] overflow-auto">
              {rps.map((r) => (
                <div key={r.id} className="flex items-center gap-3 border-b py-2 text-sm" data-testid={`rp-${r.id}`}>
                  <span className="font-mono text-xs text-muted-foreground">{new Date(r.at).toLocaleString()}</span>
                  <span className="flex-1 truncate">{r.label}</span>
                  <span className="eyebrow">{r.auto ? t("auto") : t("manual")}</span>
                  <span className="font-mono text-xs">{r.counts?.marks ?? 0} M</span>
                  <Button size="sm" variant="outline" data-testid={`rp-restore-${r.id}`} onClick={() => restore(r)}><RotateCcw className="h-3.5 w-3.5" /></Button>
                </div>
              ))}
              {rps.length === 0 && <p className="text-sm text-muted-foreground">{t("No restore points yet.")}</p>}
            </div>
          </TabsContent>
          <TabsContent value="backups"><Backups ws={ws} t={t} /></TabsContent>
          <TabsContent value="audit">
            <div className="max-h-[50vh] overflow-auto font-mono text-xs" data-testid="audit-list">
              {audit.map((a) => (
                <div key={a.id} className="grid grid-cols-[150px_80px_90px_1fr] gap-2 border-b py-1"><span className="text-muted-foreground">{new Date(a.at).toLocaleString()}</span><span>{a.action}</span><span>{a.entity}</span><span className="truncate text-muted-foreground">{a.detail}</span></div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
