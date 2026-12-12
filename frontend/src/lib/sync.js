// Offline-first client for paired devices (F03/F15): device session, IndexedDB cache + durable outbox, event stream.
import axios from "axios";
import { API } from "@/lib/api";

const KEY = "ssm.device";
export const session = {
  get: () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } },
  set: (s) => localStorage.setItem(KEY, JSON.stringify(s)),
  clear: () => localStorage.removeItem(KEY),
};

export const mhttp = axios.create({ baseURL: API, timeout: 8000 });
mhttp.interceptors.request.use((c) => {
  const s = session.get();
  if (s?.token) c.headers.Authorization = `Bearer ${s.token}`;
  return c;
});

export const uuid = () => (window.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

// ---------- IndexedDB ----------
let dbp;
function idb() {
  dbp = dbp || new Promise((res, rej) => {
    const r = indexedDB.open("ssm-mobile", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("cache");
      r.result.createObjectStore("outbox", { keyPath: "operation_id" });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const db = await idb();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out instanceof IDBRequest ? out.result : out);
    t.onerror = () => rej(t.error);
  });
}
export const cacheGet = (k) => tx("cache", "readonly", (s) => s.get(k));
export const cacheSet = (k, v) => tx("cache", "readwrite", (s) => s.put(v, k));
export const outboxAll = async (pid) => ((await tx("outbox", "readonly", (s) => s.getAll())) || []).filter((o) => !pid || o.pid === pid).sort((a, b) => a.created_at.localeCompare(b.created_at));
export const outboxPut = (o) => tx("outbox", "readwrite", (s) => s.put(o));
export const outboxDel = (id) => tx("outbox", "readwrite", (s) => s.delete(id));
// Revoked device (T21): drop cached production data and queued edits from this device.
export async function wipeDevice() {
  await tx("cache", "readwrite", (s) => s.clear());
  await tx("outbox", "readwrite", (s) => s.clear());
  Object.keys(localStorage).filter((k) => k.startsWith("ssm.seq.")).forEach((k) => localStorage.removeItem(k));
  const s = session.get();
  if (s) session.set({ user: s.user, device: s.device, production_id: s.production_id, token: null, revoked: true });
}

// Live GO / show actions are never queued (spec 02); only Mark edits may wait offline.
export const QUEUEABLE = new Set(["mark.update", "mark.create", "mark.delete"]);

export async function enqueue(pid, kind, target, payload) {
  if (!QUEUEABLE.has(kind)) throw new Error(`ERR_0x1024 · ${kind}`);
  const op = { operation_id: `op-${uuid()}`, pid, kind, target_id: target?.id || null, expected_revision: target ? target.revision ?? 1 : null, payload,
    state: "pending", created_at: new Date().toISOString(), title: target?.display || payload?.title || "" };
  await outboxPut(op);
  return op;
}

// ---------- snapshot ----------
export async function fetchSnapshot(pid) {
  const [prod, cats, marks, scripts, me] = await Promise.all([
    mhttp.get(`/productions/${pid}`), mhttp.get(`/productions/${pid}/categories`), mhttp.get(`/productions/${pid}/marks`),
    mhttp.get(`/productions/${pid}/scripts`), mhttp.get("/auth/me"),
  ]);
  const full = await Promise.all(scripts.data.map((s) => mhttp.get(`/scripts/${s.id}`).then((r) => r.data)));
  const perms = me.data.owner ? null : me.data.productions[pid] || {};
  const snap = { production: prod.data, cats: cats.data, marks: marks.data, scripts: full, perms, principal: me.data.principal, synced_at: new Date().toISOString() };
  await cacheSet(`p:${pid}`, snap);
  return snap;
}
export const readSnapshot = (pid) => cacheGet(`p:${pid}`);

export const canDo = (perms, action, cid) => perms === null || !!(perms?.[cid || "*"] || []).includes(action);

// ---------- outbox flush ----------
const flushing = {};
export function flush(pid, onUpdate) {
  // Serialise flushes: online event and WS reconnect may both trigger one; never send an operation twice in parallel.
  flushing[pid] = (flushing[pid] || Promise.resolve()).catch(() => null).then(() => flushOnce(pid, onUpdate));
  return flushing[pid];
}

async function flushOnce(pid, onUpdate) {
  let applied = 0;
  for (const op of await outboxAll(pid)) {
    if (op.state !== "pending") continue;
    let r;
    try {
      r = (await mhttp.post(`/productions/${pid}/commands`, op)).data;
    } catch (e) {
      if (!e.response) return { applied, offline: true };
      r = { status: "rejected", code: e.response.data?.detail?.code, message: e.response.data?.detail?.message };
    }
    if (r.status === "applied") { await outboxDel(op.operation_id); applied += 1; onUpdate?.(r.mark); }
    else await outboxPut({ ...op, state: r.status, server: r.server ?? null, reason: r.reason || r.code, message: r.message });
  }
  return { applied, offline: false };
}

// ---------- events ----------
export function connectEvents(pid, getAfter, onEvent, onState, { token = null, client = mhttp } = {}) {
  let ws, timer, poll, closed = false, tries = 0, polls = 0;
  const open = () => {
    if (closed) return;
    const base = API.replace(/^http/, "ws");
    try { ws = new WebSocket(`${base}/productions/${pid}/ws?after=${getAfter()}${token ? `&token=${encodeURIComponent(token)}` : ""}`); } catch { return fallback(); }
    ws.onopen = () => { tries = 0; };
    ws.onmessage = (m) => {
      const ev = JSON.parse(m.data);
      if (ev.action === "revoked") return onState("revoked");
      onState("live");
      if (ev.action !== "ping" && ev.action !== "ready") onEvent(ev);
    };
    ws.onclose = (e) => {
      if (closed) return;
      if (e.code === 4401) return onState("revoked");
      onState("offline");
      tries += 1;
      if (tries > 3) return fallback();
      timer = setTimeout(open, Math.min(8000, 1000 * 2 ** tries));
    };
  };
  const fallback = () => {
    clearInterval(poll);
    poll = setInterval(async () => {
      try {
        const r = await client.get(`/productions/${pid}/events`, { params: { after: getAfter() } });
        onState("live");
        r.data.events.forEach(onEvent);
        if (!r.data.events.length && r.data.last_seq > getAfter()) onEvent({ seq: r.data.last_seq, action: "noop" });
        if (++polls % 10 === 0) { tries = 0; clearInterval(poll); open(); }
      } catch (e) { onState(e.response?.status === 401 ? "revoked" : "offline"); }
    }, 3000);
  };
  open();
  const stop = () => { closed = true; clearTimeout(timer); clearInterval(poll); ws?.close(); };
  // Network came back: an open socket is live again; otherwise reconnect immediately (no waiting for backoff).
  stop.wake = () => {
    if (ws?.readyState === 1) return onState("live");
    clearTimeout(timer); clearInterval(poll); tries = 0;
    try { ws?.close(); } catch { /* already closed */ }
    open();
  };
  return stop;
}
