import { useEffect, useState } from "react";
import { Crosshair, Move, Copy, Trash2, Lock, Unlock, Paperclip, Link2, Group, Ungroup, Keyboard } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategoryBadge, CategoryIcon } from "@/components/Brand";
import { API, http, notifyError } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import { useWs } from "@/pages/Workspace";

const NONE = "__none";

function FieldInput({ f, value, onCommit }) {
  const ws = useWs();
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  const tid = `field-${f.key}`;
  const blur = () => { if ((value ?? "") !== v) onCommit(v); };
  if (f.type === "checkbox") return <Switch data-testid={tid} checked={!!value} onCheckedChange={onCommit} />;
  if (f.type === "choice") return (
    <Select value={value || NONE} onValueChange={(x) => onCommit(x === NONE ? "" : x)}>
      <SelectTrigger data-testid={tid} className="h-8"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value={NONE}>—</SelectItem>{(f.options || []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
    </Select>
  );
  if (f.type === "markref") return (
    <Select value={value || NONE} onValueChange={(x) => onCommit(x === NONE ? "" : x)}>
      <SelectTrigger data-testid={tid} className="h-8"><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value={NONE}>—</SelectItem>{ws.marks.filter((m) => m.id !== ws.selectedMark?.id).map((m) => <SelectItem key={m.id} value={m.id}>{m.display} {m.title}</SelectItem>)}</SelectContent>
    </Select>
  );
  if (f.type === "attachment") {
    const upload = async (file) => {
      const fd = new FormData();
      fd.append("file", file);
      try { const r = await http.post("/attachments", fd); onCommit(r.data); } catch (e) { notifyError(e, ws.t); }
    };
    return (
      <div className="flex items-center gap-2">
        {value?.sha256 ? <a className="truncate text-xs text-primary underline" href={`${API}/attachments/${value.sha256}?name=${encodeURIComponent(value.name)}`} target="_blank" rel="noreferrer" data-testid={`${tid}-link`}><Paperclip className="mr-1 inline h-3 w-3" />{value.name}</a> : <span className="text-xs text-muted-foreground">—</span>}
        <Input type="file" data-testid={tid} className="h-8 text-xs" onChange={(e) => e.target.files[0] && upload(e.target.files[0])} />
      </div>
    );
  }
  const type = f.type === "number" ? "number" : f.type === "link" ? "url" : "text";
  return (
    <div className="flex items-center gap-1.5">
      <Input data-testid={tid} type={type} value={v} onChange={(e) => setV(e.target.value)} onBlur={blur} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        placeholder={f.type === "timecode" ? "HH:MM:SS:FF" : f.type === "user" ? "naam" : ""} pattern={f.type === "timecode" ? "\\d{2}:\\d{2}:\\d{2}[:;]\\d{2}" : undefined} className="h-8 font-mono text-sm" />
      {f.unit && <span className="font-mono text-xs text-muted-foreground">{f.unit}</span>}
      {f.type === "link" && value && <a href={value} target="_blank" rel="noreferrer"><Link2 className="h-3.5 w-3.5" /></a>}
    </div>
  );
}

function TextCommit({ value, onCommit, multiline, testid, className }) {
  const [v, setV] = useState(value ?? "");
  useEffect(() => setV(value ?? ""), [value]);
  const C = multiline ? Textarea : Input;
  return <C data-testid={testid} value={v} className={className} onChange={(e) => setV(e.target.value)} onBlur={() => v !== (value ?? "") && Promise.resolve(onCommit(v)).then((r) => r == null && setV(value ?? ""))} onKeyDown={(e) => !multiline && e.key === "Enter" && e.currentTarget.blur()} />;
}

function MarkInspector({ m }) {
  const ws = useWs();
  const { t } = ws;
  const c = ws.catMap[m.category_id];
  const up = (patch) => ws.ops.updateMark(m, patch);
  const fields = (c?.fields || []).filter((f) => f.visible !== false);
  const numStr = m.major == null ? "" : `${m.major}${m.minor != null ? "." + m.minor : ""}`;
  return (
    <div className="space-y-5 p-4" data-testid="mark-inspector">
      <div>
        <p className="eyebrow mb-2">{t("Mark")}</p>
        <div className="flex items-center gap-3">
          <span className="font-mono text-3xl font-semibold tracking-tight" style={{ color: c?.color }} data-testid="inspector-mark-number">{m.display}</span>
          <Button size="sm" variant="ghost" className="h-7 px-2" data-testid="inspector-lock-toggle" onClick={() => up({ locked: !m.locked })} title={t("Lock number")}>{m.locked ? <Lock className="h-4 w-4 text-[hsl(var(--gold))]" /> : <Unlock className="h-4 w-4" />}</Button>
        </div>
        <div className="mt-2"><CategoryBadge cat={c} label={t(c?.name || "")} /></div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div><Label className="text-xs">{t("Number")}</Label><TextCommit testid="inspector-number" value={numStr} onCommit={(v) => up({ number: v })} className="h-8 font-mono" /></div>
        <div><Label className="text-xs">{t("Category")}</Label>
          <Select value={m.category_id} onValueChange={(v) => up({ category_id: v })} disabled={m.locked}>
            <SelectTrigger className="h-8" data-testid="inspector-category"><SelectValue /></SelectTrigger>
            <SelectContent>{ws.cats.map((x) => <SelectItem key={x.id} value={x.id}><CategoryIcon name={x.icon} className="mr-1 inline h-3 w-3" style={{ color: x.color }} />{x.prefix} · {t(x.name)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      <div><Label className="text-xs">{t("Title")}</Label><TextCommit testid="inspector-title" value={m.title} onCommit={(v) => up({ title: v })} className="h-8" /></div>
      <div><Label className="text-xs">{t("Description")}</Label><TextCommit multiline testid="inspector-description" value={m.description} onCommit={(v) => up({ description: v })} className="min-h-[64px] text-sm" /></div>
      <details className="rounded border px-2 py-1" data-testid="inspector-translations">
        <summary className="cursor-pointer text-xs text-muted-foreground">{t("Title in other languages")}{Object.keys(m.translations || {}).length ? ` (${Object.keys(m.translations).join(", ")})` : ""}</summary>
        <div className="space-y-1 py-1">{["nl", "en", "fr", "de"].map((l) => (
          <div key={l} className="flex items-center gap-2"><span className="w-6 font-mono text-[10px] uppercase text-muted-foreground">{l}</span>
            <TextCommit testid={`inspector-tr-${l}`} value={m.translations?.[l]?.title || ""} className="h-7 text-xs"
              onCommit={(v) => up({ translations: { ...(m.translations || {}), [l]: { title: v } } })} /></div>))}</div>
      </details>
      <div className="grid grid-cols-2 gap-2">
        <div><Label className="text-xs">{t("External cue ref")}</Label><TextCommit testid="inspector-external-ref" value={m.external_ref} onCommit={(v) => up({ external_ref: v })} className="h-8 font-mono" /></div>
        <div><Label className="text-xs">{t("Display")}</Label>
          <Select value={m.display_mode || NONE} onValueChange={(v) => up({ display_mode: v === NONE ? "" : v })}>
            <SelectTrigger className="h-8" data-testid="inspector-display-mode"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>{t("Category default")}</SelectItem>{["inline", "margin", "highlight", "mixed"].map((x) => <SelectItem key={x} value={x}>{t(`display.${x}`)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      </div>
      {fields.length > 0 && (
        <div className="space-y-3 border-t pt-4" data-testid="inspector-fields">
          <p className="eyebrow">{t("Fields")} · {c.prefix}</p>
          {fields.map((f) => (
            <div key={f.key}><Label className="text-xs">{f.label}{f.required && <span className="text-destructive"> *</span>}</Label>
              <FieldInput f={f} value={m.fields?.[f.key]} onCommit={(v) => up({ fields: { [f.key]: v } })} /></div>
          ))}
        </div>
      )}
      <div className="border-t pt-4 text-xs text-muted-foreground">
        <p className="eyebrow mb-1">{t("Position")}</p>
        <p data-testid="inspector-anchor">{m.anchor?.type === "text" ? <>p{m.anchor.page} · “<span className="font-script">{m.anchor.quote || "▏"}</span>”</> : m.anchor?.type === "point" ? `p${m.anchor.page} · x ${Math.round(m.anchor.x * 100)}% y ${Math.round(m.anchor.y * 100)}%` : t("not placed")}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" data-testid="inspector-jump" onClick={() => ws.jumpTo(m)}><Crosshair className="mr-1.5 h-3.5 w-3.5" />{t("Jump")}</Button>
        <Button size="sm" variant="outline" data-testid="inspector-move" onClick={() => { ws.setMoving(m.id); }}><Move className="mr-1.5 h-3.5 w-3.5" />{t("Move")}</Button>
        <Button size="sm" variant="outline" data-testid="inspector-copy" onClick={async () => { const n = await ws.ops.copyMark(m); if (n) ws.setSelected({ type: "mark", ids: [n.id] }); }}><Copy className="mr-1.5 h-3.5 w-3.5" />{t("Copy")}</Button>
        <Button size="sm" variant="outline" className="text-destructive" data-testid="inspector-delete" onClick={ws.deleteSelected}><Trash2 className="mr-1.5 h-3.5 w-3.5" />{t("Delete")}</Button>
      </div>
    </div>
  );
}

function AnnotationInspector({ list }) {
  const ws = useWs();
  const { t } = ws;
  const a = list[0];
  const st = { opacity: 1, width: 3, rotation: 0, scale: 1, size: 18, ...a.style };
  const setStyle = (p) => ws.ops.updateAnns(list, (x) => ({ style: { ...x.style, ...p } }));
  const layerVal = a.layer === "shared" ? `shared:${a.category_id || ""}` : "personal";
  return (
    <div className="space-y-4 p-4" data-testid="annotation-inspector">
      <p className="eyebrow">{t("Annotation")} · {list.length > 1 ? `${list.length}×` : t(a.tool)}</p>
      <div><Label className="text-xs">{t("Colour")}</Label><Input type="color" data-testid="ann-color" value={st.color || "#00E5FF"} onChange={(e) => setStyle({ color: e.target.value })} className="h-8 w-20 p-1" /></div>
      {[["opacity", t("Transparency"), 0.1, 1, 0.05], ["width", t("Thickness"), 1, 16, 1], ["rotation", t("Rotation"), -180, 180, 5], ["scale", t("Scale"), 0.3, 3, 0.1], ["size", t("Text size"), 8, 72, 1]].map(([k, label, min, max, step]) => (
        <div key={k}><Label className="text-xs">{label} <span className="font-mono text-muted-foreground">{st[k]}</span></Label>
          <Slider data-testid={`ann-${k}`} min={min} max={max} step={step} defaultValue={[st[k]]} key={`${a.id}-${k}-${st[k]}`} onValueCommit={([v]) => setStyle({ [k]: v })} /></div>
      ))}
      <div><Label className="text-xs">{t("Layer")}</Label>
        <Select value={layerVal} onValueChange={(v) => ws.ops.updateAnns(list, () => (v === "personal" ? { layer: "personal", category_id: null } : { layer: "shared", category_id: v.split(":")[1] }))}>
          <SelectTrigger className="h-8" data-testid="ann-layer"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="personal">{t("Personal")}</SelectItem>{ws.cats.map((c) => <SelectItem key={c.id} value={`shared:${c.id}`}>{t("Shared")} · {c.prefix}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div><Label className="text-xs">{t("Linked Mark")}</Label>
        <Select value={a.mark_id || NONE} onValueChange={(v) => ws.ops.updateAnns(list, () => ({ mark_id: v === NONE ? null : v }))}>
          <SelectTrigger className="h-8" data-testid="ann-mark-link"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={NONE}>—</SelectItem>{ws.marks.map((m) => <SelectItem key={m.id} value={m.id}>{m.display} {m.title}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" variant="outline" data-testid="ann-group" disabled={list.length < 2} onClick={() => { const g = crypto.randomUUID(); ws.ops.updateAnns(list, () => ({ group_id: g })); }}><Group className="mr-1.5 h-3.5 w-3.5" />{t("Group")}</Button>
        <Button size="sm" variant="outline" data-testid="ann-ungroup" disabled={!list.some((x) => x.group_id)} onClick={() => ws.ops.updateAnns(list, () => ({ group_id: null }))}><Ungroup className="mr-1.5 h-3.5 w-3.5" />{t("Ungroup")}</Button>
        {a.mark_id && <Button size="sm" variant="outline" data-testid="ann-jump-mark" onClick={() => { const m = ws.marks.find((x) => x.id === a.mark_id); m && ws.jumpTo(m); }}><Crosshair className="mr-1.5 h-3.5 w-3.5" />{t("Linked Mark")}</Button>}
        <Button size="sm" variant="outline" className="text-destructive" data-testid="ann-delete" onClick={ws.deleteSelected}><Trash2 className="mr-1.5 h-3.5 w-3.5" />{t("Delete")}</Button>
      </div>
    </div>
  );
}

function EmptyInspector() {
  const ws = useWs();
  const { t } = ws;
  const s = useSettings();
  const rows = [["mark", "Place Mark"], ["select", "Select"], ["pen", "Pen"], ["next", "Next Mark"], ["prev", "Previous Mark"], ["undo", "Undo"], ["redo", "Redo"], ["search", "Search"], ["delete", "Delete"]];
  return (
    <div className="p-5 text-sm text-muted-foreground" data-testid="inspector-empty">
      <p className="eyebrow mb-3">{t("Inspector")}</p>
      <p>{t("Select a Mark or annotation to edit it. Pick a category in the categories panel, then select text or click a spot in the script.")}</p>
      <p className="eyebrow mb-2 mt-8"><Keyboard className="mr-1 inline h-3 w-3" />{t("Shortcuts")}</p>
      <div className="space-y-1">{rows.map(([k, l]) => <div key={k} className="flex justify-between"><span>{t(l)}</span><kbd className="rounded-sm border px-1.5 font-mono text-[11px]">{s.shortcuts[k]}</kbd></div>)}</div>
    </div>
  );
}

export function Inspector() {
  const ws = useWs();
  return (
    <aside className="h-full border-l bg-card/40" data-testid="inspector">
      <ScrollArea className="h-full">
        {ws.selectedMark ? <MarkInspector key={ws.selectedMark.id} m={ws.selectedMark} /> : ws.selectedAnns.length ? <AnnotationInspector list={ws.selectedAnns} /> : <EmptyInspector />}
      </ScrollArea>
    </aside>
  );
}
