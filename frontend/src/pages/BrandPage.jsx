import { useCallback, useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Upload, Trash2, Save, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http, notifyError } from "@/lib/api";
import { useSettings, useT } from "@/lib/settings";
import { LANGS, DICTS } from "@/lib/i18n";
import { useBranding } from "@/hooks/useBranding";
import { PageHeader } from "@/components/PageHeader";

const PRESETS = ["pwl", "contrast", "stage", "paper"];
const COMMON = ["Mark", "Marks", "Planning", "Live", "Intercom", "Category", "Running order", "Showcalling", "Caller", "Operator"];
const L = LANGS.map(([c]) => c);

// Language & branding (F23): house-style preset, accent, logo, export header, default language and terminology per language.
export default function BrandPage() {
  const { pid } = useParams();
  const t = useT();
  const s = useSettings();
  const err = useCallback((e) => notifyError(e, t), [t]);
  const { branding, reload } = useBranding(pid);
  const [f, setF] = useState(null);
  const [extra, setExtra] = useState("");
  useEffect(() => { if (branding) setF((x) => (x ? { ...x, logo: branding.logo } : { ...branding, terminology: branding.terminology || {} })); }, [branding]);
  if (!f) return <div className="h-screen bg-background" data-testid="brand-page" />;
  const keys = [...new Set([...COMMON, ...L.flatMap((l) => Object.keys(f.terminology[l] || {}))])];
  const setTerm = (l, k, v) => setF({ ...f, terminology: { ...f.terminology, [l]: { ...(f.terminology[l] || {}), [k]: v } } });
  const save = () => http.put(`/productions/${pid}/branding`, { preset: f.preset, accent: f.accent, export_header: f.export_header, terminology: f.terminology, default_lang: f.default_lang })
    .then(() => { toast.success(t("Saved")); reload(); }).catch(err);
  const upload = (file) => { const fd = new FormData(); fd.append("file", file); http.post(`/productions/${pid}/branding/logo`, fd).then(reload).catch(err); };
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground" data-testid="brand-page">
      <PageHeader pid={pid} eyebrow={t("Language & branding")} title={t("House style, terminology and languages")} logoUrl={branding?.logoUrl}>
        <Button onClick={save} data-testid="brand-save-btn"><Save className="mr-1.5 h-4 w-4" />{t("Save")}</Button>
      </PageHeader>
      <div className="grid gap-10 p-6 xl:grid-cols-[minmax(0,420px)_1fr]">
        <section className="space-y-5">
          <div><p className="eyebrow mb-2">{t("Preset")}</p>
            <div className="grid grid-cols-2 gap-2">{PRESETS.map((p) => (
              <button key={p} onClick={() => setF({ ...f, preset: p })} data-testid={`brand-preset-${p}`} className={`rounded border px-3 py-3 text-left text-sm transition-colors ${f.preset === p ? "border-primary bg-primary/10" : "hover:bg-accent/40"}`}>{t(`preset.${p}`)}</button>))}</div></div>
          <div className="flex items-center gap-3"><p className="eyebrow w-28">{t("Accent colour")}</p>
            <input type="color" value={f.accent || "#00d4ff"} onChange={(e) => setF({ ...f, accent: e.target.value })} className="h-8 w-12 rounded border bg-transparent" data-testid="brand-accent-input" />
            <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => setF({ ...f, accent: "" })} data-testid="brand-accent-reset">{t("Preset colour")}</Button></div>
          <div className="space-y-2"><p className="eyebrow">{t("Logo")} <span className="normal-case tracking-normal">(PNG, JPEG, WebP ≤ 2 MB)</span></p>
            <div className="flex items-center gap-3">
              {branding?.logoUrl ? <img src={branding.logoUrl} alt="" className="h-12 max-w-[160px] rounded border object-contain p-1" data-testid="brand-logo-preview" /> : <span className="text-xs text-muted-foreground">{t("No logo")}</span>}
              <label className="cursor-pointer"><input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => e.target.files[0] && upload(e.target.files[0])} data-testid="brand-logo-input" />
                <span className="inline-flex h-8 items-center rounded border px-3 text-xs hover:bg-accent/40"><Upload className="mr-1 h-3.5 w-3.5" />{t("Upload")}</span></label>
              {f.logo && <Button size="sm" variant="ghost" className="h-8 text-xs" onClick={() => http.delete(`/productions/${pid}/branding/logo`).then(reload).catch(err)} data-testid="brand-logo-delete"><Trash2 className="h-3.5 w-3.5" /></Button>}
            </div></div>
          <div className="space-y-1"><p className="eyebrow">{t("Export header")}</p><Input value={f.export_header} onChange={(e) => setF({ ...f, export_header: e.target.value })} className="h-9" data-testid="brand-export-header-input" /></div>
          <div className="space-y-1"><p className="eyebrow">{t("Default language for this production")}</p>
            <Select value={f.default_lang} onValueChange={(v) => setF({ ...f, default_lang: v })}><SelectTrigger className="h-9" data-testid="brand-default-lang"><SelectValue /></SelectTrigger>
              <SelectContent>{LANGS.map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1"><p className="eyebrow">{t("My language")}</p>
            <div className="flex flex-wrap gap-1.5">{LANGS.map(([c, l, ready]) => (
              <button key={c} onClick={() => s.set({ lang: c })} data-testid={`brand-my-lang-${c}`} className={`rounded border px-3 py-1.5 text-xs ${s.lang === c ? "border-primary bg-primary/10" : ""}`}>{l}{ready === "draft" ? " *" : ""}</button>))}</div>
            <p className="text-[11px] text-muted-foreground">* {t("machine translation, review pending")}</p></div>
        </section>
        <section className="min-w-0 space-y-2">
          <p className="eyebrow">{t("Terminology per language")}</p>
          <p className="text-xs text-muted-foreground">{t("terms.explain")}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs" data-testid="terms-table">
              <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-2 font-medium">{t("Term")}</th>{L.map((l) => <th key={l} className="py-1 pr-2 font-mono font-medium uppercase">{l}</th>)}</tr></thead>
              <tbody>{keys.map((k) => (
                <tr key={k} className="border-t"><td className="py-1 pr-2 font-mono">{k}</td>
                  {L.map((l) => <td key={l} className="py-1 pr-2"><Input value={f.terminology[l]?.[k] || ""} placeholder={DICTS[l]?.[k] || DICTS.en[k] || k} onChange={(e) => setTerm(l, k, e.target.value)} className="h-7 min-w-[110px] text-xs" data-testid={`term-${l}-${k.replace(/\W+/g, "_")}`} /></td>)}</tr>))}</tbody>
            </table>
          </div>
          <div className="flex gap-2"><Input value={extra} onChange={(e) => setExtra(e.target.value)} placeholder={t("Other interface text (exact English source)")} className="h-8 max-w-sm text-xs" data-testid="term-new-key" />
            <Button size="sm" variant="outline" className="h-8 text-xs" disabled={!extra} onClick={() => { setTerm(s.lang, extra, t(extra)); setExtra(""); }} data-testid="term-add-btn"><Plus className="mr-1 h-3.5 w-3.5" />{t("Add term")}</Button></div>
        </section>
      </div>
    </div>
  );
}
