import { useEffect, useRef, useState } from "react";

export const opId = () => `op-${(window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/[^A-Za-z0-9-]/g, "")}`;

// Live actions go straight to the host or fail visibly. They are never put in the offline outbox (spec 02: live GO never queued).
export function liveAction(client, sid, action, markIds = [], extra = {}) {
  if (navigator.onLine === false) return Promise.reject({ response: { data: { detail: { code: "ERR_0x1043", message: "Offline: live actions are never queued" } } } });
  return client.post(`/sessions/${sid}/actions`, { operation_id: opId(), action, mark_ids: markIds, issued_at: new Date().toISOString(), ...extra }).then((r) => r.data);
}

export const FROM = {
  standby: ["pending"], go: ["standby"], ack: ["called", "acknowledged", "unknown"], complete: ["called", "acknowledged"],
  skip: ["pending", "standby"], fail: ["called", "acknowledged"], recall: ["called", "acknowledged", "completed", "skipped", "failed", "unknown"], verify: ["unknown", "failed"],
};

export const STATE_CLS = {
  pending: "border-border text-muted-foreground",
  standby: "border-[hsl(var(--gold))] text-[hsl(var(--gold))]",
  called: "border-primary bg-primary/15 text-primary",
  acknowledged: "border-sky-400 bg-sky-400/10 text-sky-300",
  completed: "border-emerald-500/60 text-emerald-400",
  skipped: "border-border text-muted-foreground line-through",
  failed: "border-destructive bg-destructive/15 text-destructive",
  unknown: "border-fuchsia-400 bg-fuchsia-400/15 text-fuchsia-300",
};

export const StateChip = ({ state, t, testid }) => (
  <span data-testid={testid} className={`inline-flex items-center rounded-sm border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider ${STATE_CLS[state] || ""}`}>{t(`live.${state}`)}</span>
);

export const fmtClock = (ms) => {
  if (ms == null) return "—";
  const neg = ms < 0;
  const s = Math.floor(Math.abs(ms) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60, d = Math.floor((Math.abs(ms) % 1000) / 100);
  return `${neg ? "−" : ""}${h ? `${h}:` : ""}${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}.${d}`;
};

// Local ticking between host updates: host values + time since the view was fetched (display only; the host clock is authoritative).
export function useTicker(v) {
  const [, setN] = useState(0);
  const at = useRef(performance.now());
  useEffect(() => { at.current = performance.now(); }, [v]);
  useEffect(() => { const i = setInterval(() => setN((n) => n + 1), 200); return () => clearInterval(i); }, []);
  if (!v) return { elapsed: 0, timer: 0 };
  const d = v.state === "running" ? performance.now() - at.current : 0;
  return { elapsed: v.elapsed_ms + d, timer: v.timer_ms + (v.timer?.running ? d : 0) };
}
