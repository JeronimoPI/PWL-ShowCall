import { useEffect, useState } from "react";
import { Routes, Route, useNavigate, useSearchParams, useLocation, Link } from "react-router-dom";
import { Smartphone, ChevronRight, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Logo } from "@/components/Brand";
import { useT } from "@/lib/settings";
import { session, mhttp } from "@/lib/sync";
import { errMsg } from "@/lib/api";
import MobileProduction from "@/components/mobile/MobileProduction";

function Pair() {
  const t = useT();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const [code, setCode] = useState(sp.get("code") || "");
  const [name, setName] = useState(/iPad|Tablet/i.test(navigator.userAgent) ? "Tablet" : "Telefoon");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const redeem = async () => {
    setBusy(true); setErr("");
    try {
      const r = await mhttp.post("/pairing/redeem", { code, device_name: name, profile: /iPad|Tablet/i.test(navigator.userAgent) ? "tablet" : "phone" });
      session.set({ token: r.data.token, device: r.data.device, user: r.data.user, production_id: r.data.production_id });
      nav(`/m/p/${r.data.production_id}`, { replace: true });
    } catch (e) { setErr(e.response ? errMsg(e, t) : t("Host not reachable — are you on the production network?")); }
    setBusy(false);
  };
  return (
    <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 p-6" data-testid="mobile-pair">
      <Logo />
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{t("Pair this device")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("Scan the QR code on the production host, or type the one-time code. Codes expire after a few minutes and work once.")}</p>
      </div>
      <label className="eyebrow">{t("Pairing code")}</label>
      <Input data-testid="pair-code-input" value={code} onChange={(e) => setCode(e.target.value)} className="h-12 font-mono" autoCapitalize="off" autoCorrect="off" />
      <label className="eyebrow">{t("Device name")}</label>
      <Input data-testid="pair-name-input" value={name} onChange={(e) => setName(e.target.value)} className="h-12" />
      {err && <p data-testid="pair-error" className="rounded border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">{err}</p>}
      <Button data-testid="pair-submit-btn" size="lg" className="h-12" disabled={!code || busy} onClick={redeem}><Smartphone className="mr-2 h-4 w-4" />{busy ? t("Pairing…") : t("Pair device")}</Button>
    </div>
  );
}

function Home() {
  const t = useT();
  const nav = useNavigate();
  const s = session.get();
  const [prods, setProds] = useState(null);
  useEffect(() => {
    mhttp.get("/productions").then((r) => setProds(r.data)).catch(() => setProds([]));
  }, []);
  useEffect(() => { if (s?.production_id && prods?.length === 1) nav(`/m/p/${prods[0].id}`, { replace: true }); }, [prods]); // eslint-disable-line
  return (
    <div className="mx-auto max-w-md p-6" data-testid="mobile-home">
      <div className="flex items-center justify-between"><Logo compact /><Button variant="ghost" size="sm" data-testid="mobile-unpair-btn" onClick={() => { session.clear(); nav("/m", { replace: true }); window.location.reload(); }}><LogOut className="h-4 w-4" /></Button></div>
      <p className="eyebrow mt-8">{s?.user?.name} · {s?.device?.name}</p>
      <h1 className="mt-1 text-2xl font-semibold">{t("Productions")}</h1>
      <div className="mt-4 space-y-2">
        {(prods || []).map((p) => (
          <Link key={p.id} to={`/m/p/${p.id}`} data-testid={`mobile-prod-${p.id}`} className="flex items-center justify-between rounded border bg-card p-4">
            <span className="font-medium">{p.name}</span><ChevronRight className="h-4 w-4 text-muted-foreground" />
          </Link>
        ))}
        {s?.production_id && <Link to={`/m/p/${s.production_id}`} data-testid="mobile-open-cached" className="block text-sm text-primary">{t("Open cached production")}</Link>}
      </div>
    </div>
  );
}

export default function Mobile() {
  useLocation();
  const s = session.get();
  return (
    <div className="min-h-screen bg-background text-foreground" data-testid="mobile-app">
      <Routes>
        <Route path="p/:pid" element={s ? <MobileProduction /> : <Pair />} />
        <Route path="*" element={s ? <Home /> : <Pair />} />
      </Routes>
    </div>
  );
}
