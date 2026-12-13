import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronLeft, FileDown, Lightbulb } from "lucide-react";
import { Logo } from "@/components/Brand";
import { useSettings, useT } from "@/lib/settings";
import MANUAL from "@/lib/manual.json";

const BASE = process.env.PUBLIC_URL || "";

// Step-by-step manual for new users (NL + EN), offline in the app and as printable PDF (scripts/build_manual.py).
export default function HelpPage() {
  const t = useT();
  const nav = useNavigate();
  const { lang } = useSettings();
  const [ml, setMl] = useState(lang === "nl" ? "nl" : "en");
  const m = MANUAL[ml];
  return (
    <div className="min-h-screen bg-background text-foreground" data-testid="help-page">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background/90 px-4 py-2 backdrop-blur">
        <button onClick={() => nav(-1)} data-testid="help-back-btn" className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ChevronLeft className="h-4 w-4" /><Logo compact /></button>
        <div className="min-w-0 flex-1"><p className="eyebrow">{t("Help")}</p><h1 className="truncate text-lg font-semibold" data-testid="help-title">{m.title}</h1></div>
        <div className="flex overflow-hidden rounded border">{["nl", "en"].map((l) => (
          <button key={l} onClick={() => setMl(l)} data-testid={`help-lang-${l}`} className={`px-2.5 py-1.5 font-mono text-xs uppercase transition-colors ${ml === l ? "bg-primary text-primary-foreground" : "hover:bg-accent/40"}`}>{l}</button>))}</div>
        <a href={`${BASE}/manual/manual-${ml}.pdf`} download data-testid="help-pdf-link" className="inline-flex h-8 items-center rounded border px-3 text-xs hover:bg-accent/40"><FileDown className="mr-1.5 h-3.5 w-3.5" />PDF</a>
      </header>
      <div className="mx-auto grid max-w-6xl gap-10 px-6 py-10 lg:grid-cols-[220px_1fr]">
        <nav className="hidden lg:block" data-testid="help-toc"><ol className="sticky top-20 space-y-1 text-sm">{m.chapters.map((c, i) => (
          <li key={c.id}><a href={`#${c.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(c.id)?.scrollIntoView({ behavior: "smooth" }); }} className="flex gap-2 text-muted-foreground hover:text-foreground" data-testid={`help-toc-${c.id}`}><span className="w-5 font-mono text-xs text-primary">{i + 1}</span>{c.title}</a></li>))}</ol></nav>
        <main className="max-w-3xl space-y-14">
          <select aria-label="toc" onChange={(e) => document.getElementById(e.target.value)?.scrollIntoView({ behavior: "smooth" })} defaultValue="" data-testid="help-toc-select"
            className="sticky top-14 z-[5] h-9 w-full rounded border bg-background px-2 text-sm lg:hidden">
            <option value="" disabled>{m.title}</option>{m.chapters.map((c, i) => <option key={c.id} value={c.id}>{i + 1}. {c.title}</option>)}</select>
          <div><p className="text-muted-foreground" data-testid="help-subtitle">{m.subtitle}</p><p className="mt-4 leading-relaxed">{m.intro}</p></div>
          {m.chapters.map((c, i) => <Chapter key={c.id} c={c} n={i + 1} />)}
        </main>
      </div>
    </div>
  );
}

function Chapter({ c, n }) {
  return (
    <section id={c.id} className="scroll-mt-28 space-y-4 lg:scroll-mt-20" data-testid={`help-chapter-${c.id}`}>
      <h2 className="flex items-baseline gap-3 text-base font-semibold md:text-lg"><span className="font-mono text-sm text-primary">{String(n).padStart(2, "0")}</span>{c.title}</h2>
      <ol className="space-y-2.5">{c.steps.map((s, i) => (
        <li key={i} className="flex gap-3 text-sm leading-relaxed"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px]">{i + 1}</span><span>{s}</span></li>))}</ol>
      {c.tip && <p className="flex gap-2 rounded border-l-2 border-primary bg-primary/5 px-3 py-2 text-sm"><Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-primary" />{c.tip}</p>}
      {c.image && <img src={`${BASE}/manual/img/${c.image}`} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} className="w-full rounded border" data-testid={`help-img-${c.id}`} />}
    </section>
  );
}

