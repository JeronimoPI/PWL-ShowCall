import { useCallback, useEffect, useRef, useState } from "react";
import { session, mhttp, fetchSnapshot, readSnapshot, flush, outboxAll, outboxDel, outboxPut, enqueue, connectEvents, cacheSet, wipeDevice } from "@/lib/sync";

const STALE_MS = 60_000;

async function battery() {
  try { const b = await navigator.getBattery?.(); return b ? { battery: b.level, charging: b.charging } : {}; } catch { return {}; }
}

export function useMobileSync(pid, mode) {
  const [snap, setSnap] = useState(null);
  const [conn, setConn] = useState(session.get()?.revoked ? "revoked" : "connecting");
  const [outbox, setOutbox] = useState([]);
  const [lastSync, setLastSync] = useState(null);
  const [now, setNow] = useState(Date.now());
  const seq = useRef(Number(localStorage.getItem(`ssm.seq.${pid}`) || 0));
  const debounce = useRef(null);
  const snapRef = useRef(null);
  snapRef.current = snap;

  const loadOutbox = useCallback(async () => setOutbox(await outboxAll(pid)), [pid]);
  const refresh = useCallback(async () => {
    try {
      const s = await fetchSnapshot(pid);
      setSnap(s);
      setLastSync(s.synced_at);
      return true;
    } catch (e) {
      if (e.response?.status === 401) { setConn("revoked"); await wipeDevice(); setSnap(null); }
      return false;
    }
  }, [pid]);

  const sync = useCallback(async () => {
    const r = await flush(pid);
    await loadOutbox();
    if (!r.offline) await refresh();
  }, [pid, loadOutbox, refresh]);

  useEffect(() => {
    let stop;
    if (session.get()?.revoked) return undefined;
    (async () => {
      const cached = await readSnapshot(pid);
      if (cached) { setSnap(cached); setLastSync(cached.synced_at); }
      await loadOutbox();
      await sync();
      stop = connectEvents(pid, () => seq.current, (ev) => {
        seq.current = Math.max(seq.current, ev.seq || 0);
        localStorage.setItem(`ssm.seq.${pid}`, String(seq.current));
        clearTimeout(debounce.current);
        debounce.current = setTimeout(refresh, 250);
      }, (st) => {
        if (st === "revoked") wipeDevice().then(() => setSnap(null));
        setConn((prev) => {
          if (prev === "revoked") return prev;
          if (st === "live" && prev !== "live") setTimeout(sync, 0);
          return st;
        });
      }, { token: session.get()?.token });
    })();
    const on = () => { stop?.wake?.(); sync(); };
    const off = () => setConn("offline");
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    const tick = setInterval(() => setNow(Date.now()), 5000);
    return () => { stop?.(); clearInterval(tick); window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const beat = async () => {
      try { await mhttp.post("/devices/me/heartbeat", { ...(await battery()), online: navigator.onLine, mode, outbox: outbox.length, last_seq: seq.current }); } catch { /* offline */ }
    };
    beat();
    const t = setInterval(beat, 30_000);
    return () => clearInterval(t);
  }, [mode, outbox.length]);

  const edit = useCallback(async (mark, payload) => {
    await enqueue(pid, "mark.update", mark, payload);
    const cur = snapRef.current;
    const next = { ...cur, marks: cur.marks.map((m) => (m.id === mark.id ? { ...m, ...payload, _pending: true } : m)) };
    snapRef.current = next;
    setSnap(next);
    await cacheSet(`p:${pid}`, next);
    await loadOutbox();
    if (navigator.onLine) await sync();
  }, [pid, loadOutbox, sync]);

  const resolve = useCallback(async (op, choice) => {
    if (choice === "mine" && op.server) {
      await outboxPut({ ...op, operation_id: `op-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`, state: "pending", expected_revision: op.server.revision, server: null });
    }
    await outboxDel(op.operation_id);
    await loadOutbox();
    await sync();
  }, [loadOutbox, sync]);

  const stale = conn !== "live" || (lastSync && now - new Date(lastSync).getTime() > STALE_MS && outbox.some((o) => o.state === "pending"));
  return { snap, conn, outbox, lastSync, stale, edit, resolve, refresh, sync };
}
