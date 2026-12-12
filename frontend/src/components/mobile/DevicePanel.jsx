import { useEffect, useState } from "react";
import { Check, X, Vibrate, Volume2, Sun, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { session } from "@/lib/sync";

const caps = () => [
  ["Secure context (needed for offline app)", window.isSecureContext],
  ["Service worker / offline shell", "serviceWorker" in navigator && window.isSecureContext],
  ["Offline storage (IndexedDB)", "indexedDB" in window],
  ["Vibration", "vibrate" in navigator],
  ["Battery level", "getBattery" in navigator],
  ["Keep screen awake", "wakeLock" in navigator],
  ["Background notifications (never guaranteed)", false],
];

function beep() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  const ctx = new C();
  const o = ctx.createOscillator();
  o.frequency.value = 880;
  o.connect(ctx.destination);
  o.start();
  o.stop(ctx.currentTime + 0.15);
}

export function DevicePanel({ sync, t }) {
  const s = session.get();
  const [flash, setFlash] = useState(false);
  const [bat, setBat] = useState(null);
  useEffect(() => { navigator.getBattery?.().then((b) => setBat(b)).catch(() => {}); }, []);
  return (
    <div className="space-y-6 p-4" data-testid="mobile-device-panel">
      {flash && <div className="fixed inset-0 z-50 bg-white" onClick={() => setFlash(false)} />}
      <section>
        <p className="eyebrow">{t("Device profile")}</p>
        <p className="mt-1 text-lg font-semibold" data-testid="mobile-device-name">{s?.device?.name}</p>
        <p className="text-sm text-muted-foreground">{s?.user?.name} · {s?.device?.profile}{s?.device?.guest ? ` · ${t("guest until")} ${new Date(s.device.expires_at).toLocaleString()}` : ""}</p>
        <p className="mt-1 font-mono text-xs text-muted-foreground" data-testid="mobile-battery">{t("Battery")}: {bat ? `${Math.round(bat.level * 100)}%${bat.charging ? " ⚡" : ""}` : t("not available in this browser")}</p>
      </section>
      <section>
        <p className="eyebrow">{t("Signals (if supported)")}</p>
        <div className="mt-2 grid grid-cols-3 gap-2">
          <Button variant="secondary" data-testid="test-visual-btn" onClick={() => { setFlash(true); setTimeout(() => setFlash(false), 250); }}><Sun className="mr-1 h-4 w-4" />{t("Visual")}</Button>
          <Button variant="secondary" data-testid="test-audio-btn" onClick={beep}><Volume2 className="mr-1 h-4 w-4" />{t("Audio")}</Button>
          <Button variant="secondary" data-testid="test-vibrate-btn" disabled={!("vibrate" in navigator)} onClick={() => navigator.vibrate?.([120, 60, 120])}><Vibrate className="mr-1 h-4 w-4" />{t("Vibrate")}</Button>
        </div>
      </section>
      <section>
        <p className="eyebrow">{t("Browser limits on this device")}</p>
        <ul className="mt-2 space-y-1.5 text-sm" data-testid="mobile-capabilities">
          {caps().map(([k, ok]) => (
            <li key={k} className="flex items-center gap-2">{ok ? <Check className="h-4 w-4 text-emerald-400" /> : <X className="h-4 w-4 text-destructive" />}{t(k)}</li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">{t("The browser may pause this page when the screen locks. Do not rely on it for cue alerts; keep the app in the foreground.")}</p>
      </section>
      <section>
        <p className="eyebrow">{t("Outbox")}</p>
        <p className="mt-1 font-mono text-sm" data-testid="mobile-outbox-summary">{sync.outbox.length} · {sync.outbox.map((o) => o.state).join(", ") || t("empty")}</p>
      </section>
      <Button variant="ghost" className="text-destructive" data-testid="mobile-forget-device-btn" onClick={() => { session.clear(); window.location.assign(`${window.location.pathname.split("/m")[0]}/m`); }}>
        <LogOut className="mr-2 h-4 w-4" />{t("Forget this device")}
      </Button>
    </div>
  );
}
