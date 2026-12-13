import { useEffect, useState } from "react";
import { http } from "@/lib/api";
import { setTerms, useSettings } from "@/lib/settings";

const hexToHsl = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  const h = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return `${Math.round(((h * 60) + 360) % 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
};

// Applies the open production's terminology, house-style preset, accent colour and logo; resets them when the page closes.
export function useBranding(pid, client = http) {
  const { set } = useSettings();
  const [b, setB] = useState(null);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    if (!pid) return undefined;
    let url = null;
    let live = true;
    client.get(`/productions/${pid}/branding`).then(async (r) => {
      if (!live) return;
      const d = r.data;
      setTerms(d.terminology);
      set({ termsRev: Date.now() });
      const root = document.documentElement;
      root.dataset.preset = d.preset;
      if (d.accent) root.style.setProperty("--primary", hexToHsl(d.accent)); else root.style.removeProperty("--primary");
      if (d.logo) {
        const img = await client.get(`/productions/${pid}/branding/logo`, { responseType: "blob" }).catch(() => null);
        if (img && live) url = URL.createObjectURL(img.data);
      }
      if (live) setB({ ...d, logoUrl: url });
    }).catch(() => {});
    return () => {
      live = false;
      setTerms({});
      delete document.documentElement.dataset.preset;
      document.documentElement.style.removeProperty("--primary");
      if (url) URL.revokeObjectURL(url);
    };
  }, [pid, rev]); // eslint-disable-line react-hooks/exhaustive-deps
  return { branding: b, reload: () => setRev((x) => x + 1) };
}
