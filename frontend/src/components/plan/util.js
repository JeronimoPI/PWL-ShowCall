export const fmtMs = (ms) => {
  if (ms == null) return "—";
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

export const parseMs = (v) => {
  const p = String(v || "").trim().split(":").map(Number);
  if (p.some(Number.isNaN)) return null;
  return p.reduce((a, x) => a * 60 + x, 0) * 1000;
};

export const localDate = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export const markLabel = (m) => `${m.display}${m.title ? ` · ${m.title}` : ""}`;

export const fmtDateTime = (iso) => { if (!iso) return ""; const d = new Date(iso); const p = (n) => String(n).padStart(2, "0"); return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };

export const fmtDate = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("-") : "");
