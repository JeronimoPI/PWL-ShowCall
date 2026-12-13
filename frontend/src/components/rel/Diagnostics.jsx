import { useState } from "react";
import { Activity, FileDown, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { http, notifyError, downloadBlob } from "@/lib/api";
import { useSettings } from "@/lib/settings";

// Host detail text is English (stable); known fragments are translated for display, numbers and dates stay as they are.
const FRAG = ["no backup yet", "CORRUPT or missing", "verified", "unknown deliveries to verify", "GB free", "enabled", "global output block ON", "not blocked",
  "no show running", "show running", "applies on next restart", "staged", "version", "last sync", "never", "primary, epoch", "read"];
const TONE = { ok: "border-emerald-500/50 text-emerald-500", warn: "border-[hsl(var(--gold))] text-[hsl(var(--gold))]", fail: "border-red-500 text-red-500" };

// Pre-show diagnostics (F16) + printable stage-manager sign-off sheet (PDF, NL/EN), signed by hand.
export function Diagnostics({ pid, t }) {
  const { lang } = useSettings();
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sheetLang, setSheetLang] = useState(lang === "nl" ? "nl" : "en");
  const detail = (x) => FRAG.reduce((acc, f) => acc.replace(f, t(f)), x);
  const run = () => { setBusy(true); http.get(`/productions/${pid}/diagnostics`).then((r) => setD(r.data)).catch((e) => notifyError(e, t)).finally(() => setBusy(false)); };
  const sheet = () => downloadBlob(`/productions/${pid}/diagnostics/signoff.pdf`, { lang: sheetLang }, "preshow-signoff.pdf")
    .then(() => toast.success(t("Sign-off sheet downloaded — print and sign it"))).catch((e) => notifyError(e, t));
  return (
    <section className="space-y-4" data-testid="diagnostics-panel">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={run} disabled={busy} data-testid="diag-run-btn">{busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Activity className="mr-1.5 h-4 w-4" />}{t("Run diagnostics")}</Button>
        <div className="flex overflow-hidden rounded border" role="group" aria-label={t("Sheet language")}>
          {["nl", "en"].map((l) => (
            <button key={l} onClick={() => setSheetLang(l)} data-testid={`signoff-lang-${l}`} className={`px-2.5 py-1.5 font-mono text-xs uppercase transition-colors ${sheetLang === l ? "bg-primary text-primary-foreground" : "hover:bg-accent/40"}`}>{l}</button>))}
        </div>
        <Button variant="outline" onClick={sheet} data-testid="signoff-pdf-btn"><FileDown className="mr-1.5 h-4 w-4" />{t("Sign-off sheet (PDF)")}</Button>
      </div>
      <p className="max-w-2xl text-xs text-muted-foreground">{t("signoff.explain")}</p>
      {d && (
        <div className="space-y-2" data-testid="diag-result">
          <p data-testid="diag-verdict" className={`inline-block rounded border px-3 py-1 font-mono text-sm font-semibold ${d.ready ? TONE.ok : TONE.fail}`}>{d.ready ? t("READY FOR SHOW") : t("NOT READY — resolve the failures first")}</p>
          <div className="divide-y rounded border">
            {d.checks.map((c) => (
              <div key={c.key} className="flex items-center gap-3 px-3 py-2 text-sm" data-testid={`diag-check-${c.key}`}>
                <span className={`w-20 shrink-0 rounded border px-1.5 py-0.5 text-center font-mono text-[10px] uppercase ${TONE[c.status]}`}>{t(`diag.status.${c.status}`)}</span>
                <span className="w-56 shrink-0">{t(`diag.${c.key}`)}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">{detail(c.detail)}</span>
              </div>))}
          </div>
          <p className="font-mono text-[11px] text-muted-foreground">{new Date(d.at).toLocaleString()} · {d.node_id.slice(0, 12)}</p>
        </div>)}
    </section>
  );
}
