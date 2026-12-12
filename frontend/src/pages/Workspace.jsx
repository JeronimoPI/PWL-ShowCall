import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { http, notifyError } from "@/lib/api";
import { useSettings, useT, comboOf } from "@/lib/settings";
import { useHistory } from "@/lib/history";
import { TopBar } from "@/components/ws/TopBar";
import { LeftPanel } from "@/components/ws/LeftPanel";
import { CenterPanel } from "@/components/ws/CenterPanel";
import { Inspector } from "@/components/ws/Inspector";
import { ShowBar } from "@/components/ws/ShowBar";
import { useLiveEvents } from "@/lib/live";

const WsCtx = createContext(null);
export const useWs = () => useContext(WsCtx);

const isTyping = (el) => el && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable || el.getAttribute?.("role") === "combobox");

function useWorkspaceData(pid, sid, t) {
  const [production, setProduction] = useState(null);
  const [cats, setCats] = useState([]);
  const [scripts, setScripts] = useState([]);
  const [script, setScript] = useState(null);
  const [marks, setMarks] = useState([]);
  const [annotations, setAnnotations] = useState([]);
  const err = useCallback((e) => notifyError(e, t), [t]);
  const loadProduction = useCallback(() => http.get(`/productions/${pid}`).then((r) => setProduction(r.data)).catch(err), [pid, err]);
  const loadCats = useCallback(() => http.get(`/productions/${pid}/categories`).then((r) => setCats(r.data)).catch(err), [pid, err]);
  const loadScripts = useCallback(() => http.get(`/productions/${pid}/scripts`).then((r) => { setScripts(r.data); return r.data; }).catch(err), [pid, err]);
  const loadMarks = useCallback(() => http.get(`/productions/${pid}/marks`).then((r) => setMarks(r.data)).catch(err), [pid, err]);
  const loadAnns = useCallback(() => (sid ? http.get(`/scripts/${sid}/annotations`).then((r) => setAnnotations(r.data)).catch(err) : setAnnotations([])), [sid, err]);
  useEffect(() => { loadProduction(); loadCats(); loadScripts(); loadMarks(); }, [loadProduction, loadCats, loadScripts, loadMarks]);
  const loadScript = useCallback(() => sid && http.get(`/scripts/${sid}`).then((r) => setScript(r.data)).catch(err), [sid, err]);
  useEffect(() => {
    setScript(null);
    loadScript();
    loadAnns();
  }, [sid, loadAnns, loadScript]);
  useEffect(() => {
    const f = () => { loadMarks(); loadAnns(); };
    window.addEventListener("focus", f);
    return () => window.removeEventListener("focus", f);
  }, [loadMarks, loadAnns]);
  return { production, cats, scripts, script, marks, annotations, loadScript, loadProduction, loadCats, loadScripts, loadMarks, loadAnns, setMarks, setAnnotations };
}

function useOps(d, ctx, history, t) {
  const { pid, sid } = ctx;
  const act = useCallback(async (label, doIt, undo, redo) => {
    try {
      const res = await doIt();
      history.push({ label, undo, redo: redo || doIt });
      return res;
    } catch (e) { notifyError(e, t); d.loadMarks(); return null; }
  }, [history, t, d]);

  const refresh = useCallback(() => { d.loadMarks(); d.loadAnns(); }, [d]);
  const revs = useRef({});
  const queue = useRef({});
  const remember = (m) => { revs.current[m.id] = m; d.setMarks((ms) => ms.map((x) => (x.id === m.id ? m : x))); return m; };
  const restoreMark = async (m, expected) => {
    const r = await http.post("/marks/restore", m, { params: expected ? { expected_revision: expected } : {} });
    remember(r.data);
    refresh();
    return r.data;
  };
  const restoreAnn = async (a) => { await http.post("/annotations/restore", a); refresh(); };

  return useMemo(() => ({
    createMark: async (payload) => {
      let created;
      const res = await act(t("Place Mark"), async () => {
        if (created) { await restoreMark(created); return created; }
        created = (await http.post("/marks", { production_id: pid, script_id: sid, ...payload })).data;
        refresh();
        return created;
      }, async () => { await http.delete(`/marks/${created.id}`); refresh(); });
      return res;
    },
    updateMark: async (m, patch) => {
      let next;
      let base = m;
      // Serialise edits per Mark so a second quick edit waits for the first revision (no false ERR_0x100D).
      const prev = queue.current[m.id] || Promise.resolve();
      const run = prev.catch(() => null).then(() => act(t("Edit Mark"), async () => {
        if (next) { next = await restoreMark(next, revs.current[m.id]?.revision); return next; }
        const known = revs.current[m.id];
        base = known && known.revision >= (m.revision || 1) ? known : m;
        next = remember((await http.patch(`/marks/${m.id}`, { ...patch, expected_revision: base.revision || 1 })).data);
        refresh();
        return next;
      }, async () => { await restoreMark(base, revs.current[m.id]?.revision); }));
      queue.current[m.id] = run;
      return run;
    },
    deleteMark: async (m) => act(t("Delete Mark"), async () => { await http.delete(`/marks/${m.id}`); refresh(); }, () => restoreMark(m)),
    copyMark: async (m, anchor) => {
      let created;
      return act(t("Copy Mark"), async () => {
        if (created) { await restoreMark(created); return created; }
        created = (await http.post(`/marks/${m.id}/copy`, anchor || null)).data;
        refresh();
        return created;
      }, async () => { await http.delete(`/marks/${created.id}`); refresh(); });
    },
    createAnn: async (payload) => {
      let created;
      return act(t("Draw"), async () => {
        if (created) { await restoreAnn(created); return created; }
        created = (await http.post("/annotations", { production_id: pid, script_id: sid, ...payload })).data;
        refresh();
        return created;
      }, async () => { await http.delete(`/annotations/${created.id}`); refresh(); });
    },
    updateAnns: async (list, patchFn) => {
      const olds = list.map((a) => ({ ...a }));
      let news;
      return act(t("Edit annotation"), async () => {
        if (news) { await Promise.all(news.map((a) => http.post("/annotations/restore", a))); refresh(); return news; }
        news = await Promise.all(olds.map((a) => http.patch(`/annotations/${a.id}`, patchFn(a)).then((r) => r.data)));
        refresh();
        return news;
      }, async () => { await Promise.all(olds.map((a) => http.post("/annotations/restore", a))); refresh(); });
    },
    deleteAnns: async (list) => act(t("Delete annotation"), async () => { await Promise.all(list.map((a) => http.delete(`/annotations/${a.id}`))); refresh(); },
      async () => { await Promise.all(list.map((a) => http.post("/annotations/restore", a))); refresh(); }),
    refresh,
  }), [act, pid, sid, refresh, t]); // eslint-disable-line react-hooks/exhaustive-deps
}

export default function Workspace() {
  const { pid, sid: routeSid } = useParams();
  const [sp] = useSearchParams();
  const solo = sp.get("solo") === "1";
  const nav = useNavigate();
  const t = useT();
  const settings = useSettings();
  const panels = settings.panels || { left: true, right: true, bar: true };
  const [localPanels, setLocalPanels] = useState(solo ? { left: false, right: false, bar: false } : null);
  const shown = localPanels || panels;
  const setPanels = (p) => (localPanels ? setLocalPanels({ ...shown, ...p }) : settings.set({ panels: { ...panels, ...p } }));

  const [sidState, setSidState] = useState(routeSid || null);
  const d = useWorkspaceData(pid, sidState, t);
  const sid = sidState;
  useEffect(() => { if (!sidState && d.scripts.length) setSidState(d.scripts[0].id); }, [d.scripts, sidState]);
  const setSid = (id) => { setSidState(id); if (routeSid) nav(`/p/${pid}/s/${id}${solo ? "?solo=1" : ""}`, { replace: true }); };

  const live = useLiveEvents(pid, (ents) => {
    if (ents.has("mark") || ents.has("marks") || ents.has("script_version")) d.loadMarks();
    if (ents.has("annotation") || ents.has("script_version")) d.loadAnns();
    if (ents.has("category")) d.loadCats();
    if (ents.has("script") || ents.has("script_version")) { d.loadScripts(); d.loadScript(); }
    if (ents.has("production")) d.loadProduction();
  });
  const history = useHistory(useCallback((e) => notifyError(e, t), [t]));
  const ops = useOps(d, { pid, sid }, history, t);

  const [tool, setTool] = useState("select");
  const [activeCat, setActiveCat] = useState(null);
  const [hidden, setHidden] = useState(() => new Set(JSON.parse(sessionStorage.getItem(`ssm.hidden.${pid}`) || "[]")));
  const [selected, setSelected] = useState({ type: null, ids: [] });
  const [display, setDisplay] = useState("auto");
  const [view, setView] = useState("inline");
  const [search, setSearch] = useState("");
  const [moving, setMoving] = useState(null);
  const [annStyle, setAnnStyle] = useState({ color: "#00E5FF", opacity: 1, width: 3, rotation: 0, scale: 1, size: 18 });
  const [activeLayer, setActiveLayer] = useState({ layer: "personal", category_id: null });
  const [layerState, setLayerState] = useState({});
  const [pendingJump, setPendingJump] = useState(null);
  const panelGroup = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => { sessionStorage.setItem(`ssm.hidden.${pid}`, JSON.stringify([...hidden])); }, [hidden, pid]);
  useEffect(() => { if (!activeCat && d.cats.length) setActiveCat(d.cats.find((c) => c.prefix === "LX")?.id || d.cats[0].id); }, [d.cats, activeCat]);
  useEffect(() => { if (d.script?.format === "image") setView("original"); }, [d.script]);
  const catMap = useMemo(() => Object.fromEntries(d.cats.map((c) => [c.id, c])), [d.cats]);
  const visibleMarks = useMemo(() => d.marks.filter((m) => !hidden.has(m.category_id) && catMap[m.category_id]?.visible !== false), [d.marks, hidden, catMap]);
  const scriptMarks = useMemo(() => visibleMarks.filter((m) => m.script_id === sid), [visibleMarks, sid]);
  const selectedMark = selected.type === "mark" ? d.marks.find((m) => m.id === selected.ids[0]) : null;
  const selectedAnns = selected.type === "ann" ? d.annotations.filter((a) => selected.ids.includes(a.id)) : [];

  const placeMark = async (anchor) => {
    if (moving) {
      const m = d.marks.find((x) => x.id === moving);
      setMoving(null);
      if (m) { await ops.updateMark(m, { anchor }); toast.success(t("Mark moved")); }
      return;
    }
    if (!activeCat) return;
    const m = await ops.createMark({ category_id: activeCat, anchor });
    if (m) setSelected({ type: "mark", ids: [m.id] });
  };

  const jumpTo = (m) => {
    setSelected({ type: "mark", ids: [m.id] });
    if (m.script_id && m.script_id !== sid) setSid(m.script_id);
    setPendingJump(m);
  };
  useEffect(() => {
    if (!pendingJump || !d.script || d.script.id !== pendingJump.script_id) return;
    const a = pendingJump.anchor || {};
    const el = document.getElementById(a.type === "text" && view === "inline" ? `blk-${a.block_id}` : `page-${a.page || 1}`) || document.getElementById(`pill-${pendingJump.id}`);
    el?.scrollIntoView({ behavior: "smooth", block: "center" });
    setPendingJump(null);
  }, [pendingJump, d.script, view]);

  const ordered = useMemo(() => [...scriptMarks].sort((a, b) => a.sort_key - b.sort_key), [scriptMarks]);
  const stepMark = (dir) => {
    if (!ordered.length) return;
    const i = selectedMark ? ordered.findIndex((m) => m.id === selectedMark.id) : -1;
    const n = ordered[Math.min(ordered.length - 1, Math.max(0, i + dir))];
    if (n) jumpTo(n);
  };

  const doUndo = async () => { const c = await history.undo(); if (c) toast(`${t("Undo")}: ${c.label}`); };
  const doRedo = async () => { const c = await history.redo(); if (c) toast(`${t("Redo")}: ${c.label}`); };
  const deleteSelected = () => {
    if (selectedMark) { ops.deleteMark(selectedMark); setSelected({ type: null, ids: [] }); }
    else if (selectedAnns.length) { ops.deleteAnns(selectedAnns); setSelected({ type: null, ids: [] }); }
  };
  const fullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());

  const actionsRef = useRef({});
  actionsRef.current = {
    select: () => setTool("select"), mark: () => setTool("mark"), pen: () => setTool("pen"), highlight: () => setTool("highlight"),
    arrow: () => setTool("arrow"), rect: () => setTool("rect"), text: () => setTool("text"),
    next: () => stepMark(1), prev: () => stepMark(-1), delete: deleteSelected, undo: doUndo, redo: doRedo,
    search: () => { setPanels({ left: true }); setTimeout(() => searchRef.current?.focus(), 50); }, fullscreen,
  };
  useEffect(() => {
    const onKey = (e) => {
      if (isTyping(e.target)) return;
      const combo = comboOf(e);
      const sc = settings.shortcuts;
      const hit = Object.keys(sc).find((k) => sc[k] === combo || (k === "delete" && combo === "backspace" && sc.delete === "delete"));
      if (hit) { e.preventDefault(); actionsRef.current[hit]?.(); }
      if (combo === "escape") { setMoving(null); setTool("select"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settings.shortcuts]);

  const ws = {
    pid, sid, setSid, solo, production: d.production, cats: d.cats, catMap, scripts: d.scripts, script: d.script, marks: d.marks,
    visibleMarks, scriptMarks, ordered, annotations: d.annotations, reload: d, ops, history, doUndo, doRedo, tool, setTool, activeCat,
    setActiveCat, hidden, setHidden, selected, setSelected, selectedMark, selectedAnns, display, setDisplay, view, setView, search,
    setSearch, searchRef, moving, setMoving, placeMark, jumpTo, stepMark, annStyle, setAnnStyle, activeLayer, setActiveLayer,
    layerState, setLayerState, shown, setPanels, panelGroup, fullscreen, deleteSelected, t, live,
  };

  return (
    <WsCtx.Provider value={ws}>
      <div className="flex h-screen flex-col overflow-hidden bg-background" data-testid="workspace">
        <TopBar />
        <div className="min-h-0 flex-1">
          <ResizablePanelGroup ref={panelGroup} direction="horizontal" autoSaveId={`ssm-ws-${shown.left ? 1 : 0}${shown.right ? 1 : 0}`}>
            {shown.left && <>
              <ResizablePanel id="left" order={1} defaultSize={21} minSize={14} maxSize={40}>{shown.swap ? <Inspector /> : <LeftPanel />}</ResizablePanel>
              <ResizableHandle withHandle data-testid="left-resize-handle" />
            </>}
            <ResizablePanel id="center" order={2} minSize={30} defaultSize={56}><CenterPanel /></ResizablePanel>
            {shown.right && <>
              <ResizableHandle withHandle data-testid="right-resize-handle" />
              <ResizablePanel id="right" order={3} defaultSize={23} minSize={16} maxSize={42}>{shown.swap ? <LeftPanel /> : <Inspector />}</ResizablePanel>
            </>}
          </ResizablePanelGroup>
        </div>
        {shown.bar && <ShowBar />}
      </div>
    </WsCtx.Provider>
  );
}
