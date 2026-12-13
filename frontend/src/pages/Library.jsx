import { useEffect, useState, useCallback } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Plus, FolderOpen, Copy, Archive, ArchiveRestore, Trash2, PackageOpen, Download, Settings2, FileText, Layers, MapPin, HelpCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/Brand";
import { http, notifyError, downloadBlob } from "@/lib/api";
import { useT } from "@/lib/settings";
import { SettingsDialog } from "@/components/ws/SettingsDialog";

const list = (s) => s.split(",").map((x) => x.trim()).filter(Boolean);

function NewProductionDialog({ open, onOpenChange, onCreated }) {
  const t = useT();
  const [f, setF] = useState({ name: "", description: "", venues: "", run_periods: "", variants: "", template_id: "none" });
  const [templates, setTemplates] = useState([]);
  useEffect(() => { if (open) http.get("/templates").then((r) => setTemplates(r.data.filter((x) => x.kind === "production"))); }, [open]);
  const submit = async () => {
    if (!f.name.trim()) return;
    try {
      const r = await http.post("/productions", { name: f.name, description: f.description, venues: list(f.venues), run_periods: list(f.run_periods), variants: list(f.variants), template_id: f.template_id === "none" ? null : f.template_id });
      onCreated(r.data);
    } catch (e) { notifyError(e, t); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="new-production-dialog">
        <DialogHeader><DialogTitle>{t("New production")}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div><Label>{t("Name")}</Label><Input data-testid="new-production-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></div>
          <div><Label>{t("Description")}</Label><Textarea data-testid="new-production-description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <div className="grid grid-cols-3 gap-2">
            <div><Label>{t("Venues")}</Label><Input data-testid="new-production-venues" placeholder="a, b" value={f.venues} onChange={(e) => setF({ ...f, venues: e.target.value })} /></div>
            <div><Label>{t("Run periods")}</Label><Input data-testid="new-production-periods" value={f.run_periods} onChange={(e) => setF({ ...f, run_periods: e.target.value })} /></div>
            <div><Label>{t("Tour variants")}</Label><Input data-testid="new-production-variants" value={f.variants} onChange={(e) => setF({ ...f, variants: e.target.value })} /></div>
          </div>
          <div><Label>{t("Template")}</Label>
            <Select value={f.template_id} onValueChange={(v) => setF({ ...f, template_id: v })}>
              <SelectTrigger data-testid="new-production-template"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("PWL starter set (9 categories)")}</SelectItem>
                {templates.map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter><Button data-testid="new-production-submit" onClick={submit} disabled={!f.name.trim()}>{t("Create")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportPackageDialog({ open, onOpenChange, onDone }) {
  const t = useT();
  const [file, setFile] = useState(null);
  const [pw, setPw] = useState("");
  const go = async () => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("password", pw);
    try { const r = await http.post("/packages/import", fd); onDone(r.data); } catch (e) { notifyError(e, t); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="import-package-dialog">
        <DialogHeader><DialogTitle>{t("Open project package")}</DialogTitle></DialogHeader>
        <p className="text-sm text-muted-foreground">{t("Opens .ssm / .ssmx packages from macOS or Windows as a new production.")}</p>
        <Input data-testid="import-package-file" type="file" accept=".ssm,.ssmx,.zip" onChange={(e) => setFile(e.target.files[0])} />
        <Input data-testid="import-package-password" type="password" placeholder={t("Password (only for encrypted packages)")} value={pw} onChange={(e) => setPw(e.target.value)} />
        <DialogFooter><Button data-testid="import-package-submit" disabled={!file} onClick={go}>{t("Open")}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ProductionCard({ p, i, onAction }) {
  const t = useT();
  return (
    <div data-testid={`production-card-${p.id}`} style={{ animationDelay: `${i * 50}ms` }}
      className="fade-up group relative flex flex-col justify-between border border-border bg-card/70 p-5 backdrop-blur-sm transition-colors hover:border-primary/60">
      <button className="absolute inset-0" aria-label={t("Open")} data-testid={`open-production-${p.id}`} onClick={() => onAction("open", p)} />
      <div className="pointer-events-none relative">
        <div className="mb-3 flex items-center gap-2">
          {p.sample && <span className="eyebrow rounded-sm border border-[hsl(var(--gold))]/50 px-1.5 py-0.5 !text-[hsl(var(--gold))]">{t("Sample")}</span>}
          {p.archived && <span className="eyebrow rounded-sm border px-1.5 py-0.5">{t("Archived")}</span>}
        </div>
        <h3 className="text-xl font-semibold tracking-tight">{p.name}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{p.description || "—"}</p>
        {p.venues?.length > 0 && <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="h-3 w-3" />{p.venues.join(" · ")}</p>}
      </div>
      <div className="relative mt-6 flex items-end justify-between">
        <div className="pointer-events-none flex gap-5 font-mono text-xs text-muted-foreground">
          <span><FileText className="mr-1 inline h-3 w-3" />{p.counts?.scripts ?? 0}</span>
          <span><Layers className="mr-1 inline h-3 w-3" />{p.counts?.marks ?? 0} {t("Marks")}</span>
          <span>{new Date(p.updated_at).toLocaleDateString()}</span>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="ghost" data-testid={`production-menu-${p.id}`} className="relative z-10 h-7 px-2"><Settings2 className="h-4 w-4" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem data-testid="production-open" onClick={() => onAction("open", p)}><FolderOpen className="mr-2 h-4 w-4" />{t("Open")}</DropdownMenuItem>
            <DropdownMenuItem data-testid="production-dup-structure" onClick={() => onAction("dup-structure", p)}><Copy className="mr-2 h-4 w-4" />{t("Duplicate (structure only)")}</DropdownMenuItem>
            <DropdownMenuItem data-testid="production-dup-full" onClick={() => onAction("dup-full", p)}><Copy className="mr-2 h-4 w-4" />{t("Duplicate (full)")}</DropdownMenuItem>
            <DropdownMenuItem data-testid="production-export-package" onClick={() => onAction("package", p)}><Download className="mr-2 h-4 w-4" />{t("Export project package")}</DropdownMenuItem>
            <DropdownMenuItem data-testid="production-archive" onClick={() => onAction("archive", p)}>{p.archived ? <ArchiveRestore className="mr-2 h-4 w-4" /> : <Archive className="mr-2 h-4 w-4" />}{p.archived ? t("Reopen") : t("Archive")}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem data-testid="production-delete" className="text-destructive" onClick={() => onAction("delete", p)}><Trash2 className="mr-2 h-4 w-4" />{t("Delete")}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export default function Library() {
  const t = useT();
  const nav = useNavigate();
  const [tab, setTab] = useState("active");
  const [prods, setProds] = useState(null);
  const [newOpen, setNewOpen] = useState(false);
  const [pkgOpen, setPkgOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const load = useCallback(() => http.get("/productions", { params: { archived: tab === "archived" } }).then((r) => setProds(r.data)).catch((e) => notifyError(e, t)), [tab, t]);
  useEffect(() => { load(); }, [load]);

  const onAction = async (a, p) => {
    try {
      if (a === "open") return nav(`/p/${p.id}`);
      if (a === "dup-structure" || a === "dup-full") {
        await http.post(`/productions/${p.id}/duplicate`, { mode: a === "dup-full" ? "full" : "structure" });
        toast.success(t("Production duplicated"));
      }
      if (a === "archive") await http.patch(`/productions/${p.id}`, { archived: !p.archived });
      if (a === "package") return downloadBlob(`/productions/${p.id}/export`, { fmt: "package" }, `${p.name}.ssm`);
      if (a === "delete") {
        if (!window.confirm(t("Delete this production permanently?"))) return;
        await http.delete(`/productions/${p.id}`);
      }
      load();
    } catch (e) { notifyError(e, t); }
  };

  return (
    <div className="grain light-bleed min-h-screen">
      <header className="relative z-10 flex items-center justify-between border-b px-8 py-4">
        <Logo />
        <div className="flex items-center gap-3">
          <span data-testid="offline-status" className="flex items-center gap-1.5 rounded-full border border-emerald-500/40 px-2.5 py-1 font-mono text-[11px] text-emerald-500"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />{t("Standalone · offline")}</span>
          <Button asChild variant="ghost" size="sm" data-testid="library-help-btn"><Link to="/help" title={t("Help")} aria-label={t("Help")}><HelpCircle className="h-4 w-4" /></Link></Button>
          <Button variant="ghost" size="sm" data-testid="library-settings-btn" onClick={() => setSettingsOpen(true)}><Settings2 className="h-4 w-4" /></Button>
        </div>
      </header>
      <main className="relative z-10 mx-auto max-w-7xl px-8 py-14">
        <p className="eyebrow mb-3">PWL Show Script Manager</p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl lg:text-6xl">{t("Productions")}</h1>
        <p className="mt-4 max-w-xl text-base text-muted-foreground">{t("Import scripts, place cue Marks and prepare your show. Original files are never changed.")}</p>
        <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger data-testid="tab-active" value="active">{t("Recent")}</TabsTrigger>
              <TabsTrigger data-testid="tab-archived" value="archived">{t("Archived")}</TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="flex gap-2">
            <Button variant="outline" data-testid="open-package-btn" onClick={() => setPkgOpen(true)}><PackageOpen className="mr-2 h-4 w-4" />{t("Open package")}</Button>
            <Button data-testid="new-production-btn" onClick={() => setNewOpen(true)}><Plus className="mr-2 h-4 w-4" />{t("New production")}</Button>
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="production-list">
          {prods?.map((p, i) => <ProductionCard key={p.id} p={p} i={i} onAction={onAction} />)}
          {prods && prods.length === 0 && <p className="text-sm text-muted-foreground" data-testid="production-empty">{t("No productions yet.")}</p>}
        </div>
      </main>
      <NewProductionDialog open={newOpen} onOpenChange={setNewOpen} onCreated={(p) => nav(`/p/${p.id}`)} />
      <ImportPackageDialog open={pkgOpen} onOpenChange={setPkgOpen} onDone={(p) => { setPkgOpen(false); nav(`/p/${p.id}`); }} />
      <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  );
}
