import { useMemo, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { FileText, ListOrdered, ListChecks, Smartphone, ChevronLeft } from "lucide-react";
import { useT } from "@/lib/settings";
import { useMobileSync } from "@/hooks/useMobileSync";
import { canDo } from "@/lib/sync";
import { StatusStrip } from "./StatusStrip";
import { MobileScript } from "./MobileScript";
import { MobileCues } from "./MobileCues";
import { MarkSheet } from "./MarkSheet";
import { ConflictSheet } from "./ConflictSheet";
import { DevicePanel } from "./DevicePanel";

const MODES = [["script", FileText, "Script"], ["cues", ListOrdered, "Cues"], ["checklist", ListChecks, "Checklist"], ["device", Smartphone, "Device"]];

export default function MobileProduction() {
  const { pid } = useParams();
  const nav = useNavigate();
  const t = useT();
  const [mode, setMode] = useState(localStorage.getItem("ssm.mobile.mode") || "cues");
  const sync = useMobileSync(pid, mode);
  const { snap } = sync;
  const [open, setOpen] = useState(null);
  const catMap = useMemo(() => Object.fromEntries((snap?.cats || []).map((c) => [c.id, c])), [snap]);
  const conflicts = sync.outbox.filter((o) => o.state === "conflict" || o.state === "rejected");
  const pick = (m) => { setMode(m); localStorage.setItem("ssm.mobile.mode", m); };
  const mark = open && snap?.marks.find((m) => m.id === open);

  return (
    <div className="flex min-h-screen flex-col" data-testid="mobile-production">
      <header className="sticky top-0 z-20 border-b bg-background/85 backdrop-blur-xl">
        <div className="flex items-center gap-2 px-3 py-2">
          <button data-testid="mobile-back-btn" onClick={() => nav("/m")} className="p-1 text-muted-foreground"><ChevronLeft className="h-5 w-5" /></button>
          <div className="min-w-0 flex-1">
            <p className="eyebrow truncate">{snap?.principal?.name}</p>
            <h1 data-testid="mobile-production-name" className="truncate text-base font-semibold">{snap?.production?.name || "…"}</h1>
          </div>
        </div>
        <StatusStrip sync={sync} t={t} />
      </header>
      <main className="flex-1 pb-24">
        {!snap && <p className="p-6 text-sm text-muted-foreground" data-testid="mobile-loading">{t("Loading… (no cached copy on this device yet)")}</p>}
        {snap && conflicts.length > 0 && <ConflictSheet ops={conflicts} snap={snap} onResolve={sync.resolve} t={t} />}
        {snap && mode === "script" && <MobileScript snap={snap} catMap={catMap} onOpen={setOpen} />}
        {snap && mode === "cues" && <MobileCues snap={snap} catMap={catMap} onOpen={setOpen} t={t} />}
        {snap && mode === "checklist" && (
          <div className="p-6" data-testid="mobile-checklist-placeholder">
            <p className="eyebrow">F13 · {t("planned for gate 3")}</p>
            <p className="mt-2 text-sm text-muted-foreground">{t("Checklists (pre/post-show, per session) arrive with the task module in gate 3. This tab is reserved so device profiles stay stable.")}</p>
          </div>
        )}
        {mode === "device" && <DevicePanel sync={sync} t={t} />}
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl" data-testid="mobile-mode-nav">
        {MODES.map(([k, Icon, label]) => (
          <button key={k} data-testid={`mobile-mode-${k}`} onClick={() => pick(k)} className={`flex flex-col items-center gap-1 py-3 text-[11px] transition-colors ${mode === k ? "text-primary" : "text-muted-foreground"}`}>
            <Icon className="h-5 w-5" />{t(label)}
          </button>
        ))}
      </nav>
      {mark && <MarkSheet mark={mark} cat={catMap[mark.category_id]} canEdit={canDo(snap.perms, "update", mark.category_id)} onClose={() => setOpen(null)}
        onSave={async (p) => { await sync.edit(mark, p); setOpen(null); }} t={t} />}
    </div>
  );
}
