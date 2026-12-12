import { Box, Tv, Zap, Flame, PanelTop, Move, Volume2, Crosshair, Megaphone, Tag, Music, Camera, Wind, Sparkles, Lightbulb, Clapperboard } from "lucide-react";

export const ICONS = { Box, Tv, Zap, Flame, PanelTop, Move, Volume2, Crosshair, Megaphone, Tag, Music, Camera, Wind, Sparkles, Lightbulb, Clapperboard };

export const CategoryIcon = ({ name, ...p }) => {
  const I = ICONS[name] || Tag;
  return <I {...p} />;
};

// Category colour as text/line ink: darkened in light theme so white/yellow categories stay readable on paper.
export const ink = (color) => (document.documentElement.classList.contains("dark") ? color : `color-mix(in srgb, ${color} 55%, #000)`);

export const CategoryBadge = ({ cat, label, className = "", testid }) => {
  if (!cat) return null;
  return (
    <span data-testid={testid} className={`inline-flex items-center gap-1 rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wide ${className}`}
      style={{ color: ink(cat.color), borderColor: `${cat.color}88`, background: `${cat.color}1f` }}>
      <CategoryIcon name={cat.icon} className="h-3 w-3" />
      {label ?? cat.prefix}
    </span>
  );
};

export const Logo = ({ compact = false }) => (
  <div className="flex items-center gap-2.5" data-testid="pwl-logo">
    <img src={`${process.env.PUBLIC_URL}/pwl-icon.svg`} alt="PWL" className="h-7 w-auto" />
    {!compact && <img src={`${process.env.PUBLIC_URL}/pwl-wordmark.svg`} alt="Painting with Light" className="wordmark h-3.5 w-auto" />}
  </div>
);
