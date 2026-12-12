import { useEffect, useRef, useState } from "react";
import { http } from "@/lib/api";
import { connectEvents } from "@/lib/sync";

// Desktop workspace: follow host events (other desktops, tablets) and refresh the affected data (F03 live changes).
export function useLiveEvents(pid, onChange) {
  const [state, setState] = useState("connecting");
  const [last, setLast] = useState(null);
  const seq = useRef(0);
  const cb = useRef(onChange);
  cb.current = onChange;
  useEffect(() => {
    let stop, timer, closed = false;
    const pending = new Set();
    http.get(`/productions/${pid}/events`, { params: { tail: true } }).then((r) => {
      if (closed) return;
      seq.current = r.data.last_seq;
      stop = connectEvents(pid, () => seq.current, (ev) => {
        seq.current = Math.max(seq.current, ev.seq || 0);
        setLast(ev);
        pending.add(ev.entity);
        clearTimeout(timer);
        timer = setTimeout(() => { cb.current?.(new Set(pending)); pending.clear(); }, 300);
      }, setState, { client: http });
    }).catch(() => setState("offline"));
    return () => { closed = true; stop?.(); clearTimeout(timer); };
  }, [pid]);
  return { state, last };
}
