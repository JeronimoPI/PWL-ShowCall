import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { DICTS } from "./i18n";

const KEY = "pwl.ssm.settings";
export const DEFAULT_SHORTCUTS = {
  select: "v", mark: "m", pen: "d", highlight: "h", arrow: "a", rect: "r", text: "t",
  next: "n", prev: "p", delete: "delete", undo: "mod+z", redo: "mod+shift+z", search: "mod+f", fullscreen: "shift+f",
};
const DEFAULTS = { theme: "dark", lang: "nl", fontSize: 17, zoom: 1, shortcuts: DEFAULT_SHORTCUTS, layoutPresets: [], exportPresets: [], importPresets: [], role: "lighting", userName: "Lokaal" };

const Ctx = createContext(null);

export function SettingsProvider({ children }) {
  const [s, setS] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
      return { ...DEFAULTS, ...saved, shortcuts: { ...DEFAULT_SHORTCUTS, ...(saved.shortcuts || {}) } };
    } catch { return DEFAULTS; }
  });
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(s));
    document.documentElement.classList.toggle("dark", s.theme === "dark");
    document.documentElement.lang = s.lang;
  }, [s]);
  const set = useCallback((patch) => setS((p) => ({ ...p, ...(typeof patch === "function" ? patch(p) : patch) })), []);
  return <Ctx.Provider value={{ ...s, set }}>{children}</Ctx.Provider>;
}

export const useSettings = () => useContext(Ctx);

// Per-production terminology (F23) overrides the dictionary: terms = {lang: {source key: label}}, set by the open production.
let TERMS = {};
export const setTerms = (t) => { TERMS = t || {}; };

export function useT() {
  const { lang, termsRev } = useSettings();
  return useCallback((k, vars) => {
    let s = TERMS[lang]?.[k] || (DICTS[lang] && DICTS[lang][k]) || DICTS.en[k] || k;
    if (vars) Object.entries(vars).forEach(([a, b]) => { s = s.replace(`{${a}}`, b); });
    return s;
  }, [lang, termsRev]); // eslint-disable-line react-hooks/exhaustive-deps
}

export function comboOf(e) {
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push("mod");
  if (e.shiftKey) parts.push("shift");
  if (e.altKey) parts.push("alt");
  const k = (e.key || "").toLowerCase();
  if (!["control", "meta", "shift", "alt"].includes(k)) parts.push(k === " " ? "space" : k);
  return parts.join("+");
}
