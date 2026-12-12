import { useCallback, useRef, useState } from "react";

export function useHistory(onError) {
  const ref = useRef({ past: [], future: [] });
  const busy = useRef(false);
  const [, force] = useState(0);
  const rerender = () => force((n) => n + 1);

  const push = useCallback((cmd) => {
    ref.current = { past: [...ref.current.past.slice(-199), cmd], future: [] };
    rerender();
  }, []);

  const step = useCallback(async (dir) => {
    const from = dir === "undo" ? "past" : "future";
    const to = dir === "undo" ? "future" : "past";
    const cmd = ref.current[from].at(-1);
    if (!cmd || busy.current) return null;
    busy.current = true;
    try {
      await cmd[dir]();
      ref.current = { ...ref.current, [from]: ref.current[from].slice(0, -1), [to]: [...ref.current[to], cmd] };
      return cmd;
    } catch (e) { onError?.(e); return null; } finally { busy.current = false; rerender(); }
  }, [onError]);

  return {
    push,
    undo: () => step("undo"),
    redo: () => step("redo"),
    canUndo: ref.current.past.length > 0,
    canRedo: ref.current.future.length > 0,
    undoLabel: ref.current.past.at(-1)?.label,
    redoLabel: ref.current.future.at(-1)?.label,
  };
}
