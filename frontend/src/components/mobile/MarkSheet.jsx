import { Fragment, useState } from "react";
import { Lock } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export function MarkSheet({ mark, cat, canEdit, onClose, onSave, t }) {
  const [title, setTitle] = useState(mark.title || "");
  const [description, setDescription] = useState(mark.description || "");
  const [busy, setBusy] = useState(false);
  const dirty = title !== (mark.title || "") || description !== (mark.description || "");
  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto" data-testid="mobile-mark-sheet">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2 font-mono" style={{ color: cat?.color }}>{mark.display} <span className="font-sans text-xs text-muted-foreground">{cat?.name} · r{mark.revision || 1}</span></SheetTitle>
        </SheetHeader>
        <div className="mt-4 space-y-3">
          {!canEdit && <p data-testid="mobile-readonly-note" className="flex items-center gap-2 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" />{t("Read only — your role cannot edit this category.")}</p>}
          <label className="eyebrow">{t("Title")}</label>
          <Input data-testid="mobile-mark-title" value={title} disabled={!canEdit} onChange={(e) => setTitle(e.target.value)} className="h-11" />
          <label className="eyebrow">{t("Description")}</label>
          <Textarea data-testid="mobile-mark-description" value={description} disabled={!canEdit} onChange={(e) => setDescription(e.target.value)} rows={3} />
          {Object.entries(mark.fields || {}).length > 0 && (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded border p-3 text-xs">
              {Object.entries(mark.fields).map(([k, v]) => <Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="truncate font-mono">{String(v)}</dd></Fragment>)}
            </dl>
          )}
          {canEdit && (
            <Button data-testid="mobile-mark-save" className="h-11 w-full" disabled={!dirty || busy} onClick={async () => { setBusy(true); await onSave({ title, description }); }}>
              {navigator.onLine ? t("Save") : t("Save to outbox (offline)")}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
