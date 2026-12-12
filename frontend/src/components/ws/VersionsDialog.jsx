import { useEffect, useState } from "react";
import { Upload, Lock, Unlock, Rocket, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { http, notifyError } from "@/lib/api";
import { useWs } from "@/pages/Workspace";
import { ReviewList } from "./versions/ReviewList";
import { DiffView } from "./versions/DiffView";
import { ReviewQueue } from "./versions/ReviewQueue";

const BADGE = { active: "bg-emerald-500/15 text-emerald-400", draft: "bg-[hsl(var(--gold))]/15 text-[hsl(var(--gold))]", superseded: "bg-secondary text-muted-foreground" };

export function VersionsDialog({ open, onOpenChange }) {
  const ws = useWs();
  const { t, sid } = ws;
  const [data, setData] = useState(null);
  const [sel, setSel] = useState(null);
  const [review, setReview] = useState(null);
  const [file, setFile] = useState(null);
  const [desc, setDesc] = useState("");
  const [busy, setBusy] = useState(false);
  const err = (e) => notifyError(e, t);
  const load = () => sid && http.get(`/scripts/${sid}/versions`).then((r) => { setData(r.data); return r.data; }).catch(err);
  const loadReview = (vid) => http.get(`/versions/${vid}/review`).then((r) => setReview(r.data)).catch(err);
  useEffect(() => {
    if (!open) return;
    load()?.then((d) => { const v = d?.versions.find((x) => x.status === "draft") || d?.versions[0]; if (v) { setSel(v.id); loadReview(v.id); } });
  }, [open, sid]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (v) => { setSel(v.id); loadReview(v.id); };
  const upload = async () => {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("description", desc);
      const r = await http.post(`/scripts/${sid}/versions`, fd);
      setReview(r.data); setSel(r.data.version.id); setFile(null); setDesc("");
      await load();
      toast.success(t("Draft version added — review the matches before release"));
    } catch (e) { err(e); }
    setBusy(false);
  };
  const activate = async (v) => {
    try {
      const r = await http.post(`/versions/${v.id}/activate`);
      const c = r.data.counts || {};
      toast.success(`${t("Version active")} · ${c.migrated || 0} ${t("migrated")}, ${c.review || 0} ${t("to review")}, ${c.orphan || 0} ${t("orphaned")}`);
      await load(); loadReview(v.id); ws.reload.loadMarks(); ws.reload.loadScript(); ws.reload.loadAnns();
    } catch (e) { err(e); }
  };
  const lock = (on) => http.post(`/scripts/${sid}/show-lock`, { locked: on }).then(load).catch(err);
  const selV = data?.versions.find((v) => v.id === sel);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl" data-testid="versions-dialog">
        <DialogHeader><DialogTitle>{t("Script versions")} · <span className="font-mono text-sm">{data?.script?.name}</span></DialogTitle></DialogHeader>
        <div className="grid grid-cols-[280px_1fr] gap-5">
          <aside className="space-y-3">
            <label className="flex items-center gap-2 rounded border p-2 text-sm" data-testid="show-lock">
              {data?.script?.show_locked ? <Lock className="h-4 w-4 text-destructive" /> : <Unlock className="h-4 w-4 text-muted-foreground" />}
              <span className="flex-1">{t("Lock active version (show)")}</span>
              <Switch checked={!!data?.script?.show_locked} onCheckedChange={lock} data-testid="show-lock-switch" />
            </label>
            <div className="space-y-1.5 rounded border p-2">
              <p className="eyebrow">{t("New version (draft beside active)")}</p>
              <Input type="file" accept=".pdf,.docx,.txt,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] || null)} data-testid="version-file-input" className="h-9 text-xs" />
              <Input placeholder={t("What changed?")} value={desc} onChange={(e) => setDesc(e.target.value)} data-testid="version-desc-input" className="h-8 text-xs" />
              <Button size="sm" className="w-full" disabled={!file || busy} onClick={upload} data-testid="version-upload-btn"><Upload className="mr-1.5 h-4 w-4" />{busy ? t("Matching…") : t("Upload & match Marks")}</Button>
            </div>
            <div className="max-h-[40vh] space-y-1 overflow-auto">
              {data?.versions.map((v) => (
                <button key={v.id} onClick={() => pick(v)} data-testid={`version-item-${v.version}`}
                  className={`w-full rounded border p-2 text-left text-xs ${sel === v.id ? "border-primary" : ""}`}>
                  <div className="flex items-center gap-2"><span className="font-mono font-semibold">v{v.version}</span>
                    <span className={`rounded px-1.5 font-mono uppercase ${BADGE[v.status]}`} data-testid={`version-status-${v.version}`}>{t(v.status)}</span></div>
                  <p className="mt-1 truncate">{v.description || v.name}</p>
                  <p className="text-muted-foreground">{v.author} · {new Date(v.created_at).toLocaleString()}</p>
                </button>
              ))}
            </div>
          </aside>
          <section className="min-w-0">
            {selV && (
              <div className="mb-3 flex items-center gap-2">
                <p className="flex-1 text-sm font-semibold">v{selV.version} · {selV.name}</p>
                {selV.status === "draft" && <Button size="sm" onClick={() => activate(selV)} disabled={data?.script?.show_locked} data-testid="version-activate-btn"><Rocket className="mr-1.5 h-4 w-4" />{t("Release as active")}</Button>}
                {selV.status === "superseded" && <Button size="sm" variant="outline" onClick={() => activate(selV)} disabled={data?.script?.show_locked} data-testid="version-rollback-btn"><RotateCcw className="mr-1.5 h-4 w-4" />{t("Roll back to this version")}</Button>}
              </div>
            )}
            <Tabs defaultValue="review">
              <TabsList>
                <TabsTrigger value="review" data-testid="versions-tab-review">{t("Mark transfer")}</TabsTrigger>
                <TabsTrigger value="diff" data-testid="versions-tab-diff">{t("Side-by-side diff")}</TabsTrigger>
                <TabsTrigger value="queue" data-testid="versions-tab-queue">{t("Review queue")}</TabsTrigger>
              </TabsList>
              <TabsContent value="review">{review && <ReviewList review={review} ws={ws} onChange={() => loadReview(review.version.id)} />}</TabsContent>
              <TabsContent value="diff">{selV && <DiffView vid={selV.id} t={t} />}</TabsContent>
              <TabsContent value="queue"><ReviewQueue ws={ws} close={() => onOpenChange(false)} /></TabsContent>
            </Tabs>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
