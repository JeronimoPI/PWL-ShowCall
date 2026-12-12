import { useEffect, useState } from "react";
import { Plus, Lock, MessageSquare, CheckCheck, Archive } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http } from "@/lib/api";
import { markLabel } from "./util";

const PRI = { low: "text-muted-foreground", normal: "", high: "text-[hsl(var(--gold))]", critical: "text-destructive font-semibold" };
const Sel = ({ value, onChange, items, testid, w = "w-36", ph }) => (
  <Select value={value} onValueChange={onChange}>
    <SelectTrigger className={`h-8 text-xs ${w}`} data-testid={testid}><SelectValue placeholder={ph} /></SelectTrigger>
    <SelectContent>{items.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
  </Select>
);

function Detail({ task, t, err, users, statuses, onChange }) {
  const [reply, setReply] = useState("");
  const [mention, setMention] = useState("none");
  const name = (id) => users.find((u) => u.id === id)?.name || "—";
  const patch = (body) => http.patch(`/tasks/${task.id}`, { ...body, expected_revision: task.revision }).then(onChange).catch(err);
  return (
    <div className="space-y-3 rounded border p-3" data-testid="task-detail">
      <div className="flex items-start gap-2">
        <h3 className="flex-1 text-base font-semibold" data-testid="task-detail-title">{task.title}</h3>
        {task.visibility === "private" && <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid="task-private-badge"><Lock className="h-3 w-3" />{t("private")}</span>}
      </div>
      {task.body && <p className="whitespace-pre-wrap text-sm">{task.body}</p>}
      <p className="text-xs text-muted-foreground">{task.author} · {new Date(task.created_at).toLocaleString()} · {t(task.target_type)}</p>
      {task.kind === "task" && (
        <div className="flex flex-wrap items-center gap-2">
          <Sel value={task.status} onChange={(v) => patch({ status: v })} items={statuses.map((s) => [s, t(`status.${s}`)])} testid="task-status-select" />
          <Sel value={task.assignee_id || "none"} onChange={(v) => patch({ assignee_id: v === "none" ? null : v })} items={[["none", t("Unassigned")], ...users.map((u) => [u.id, u.name])]} testid="task-assignee-select" w="w-44" />
          <Input type="date" defaultValue={task.due?.slice(0, 10) || ""} className="h-8 w-40 text-xs" data-testid="task-due-input" onBlur={(e) => e.target.value !== (task.due || "").slice(0, 10) && patch({ due: e.target.value || null })} />
          {task.approval_required && (task.approved_by
            ? <span className="text-xs text-emerald-400" data-testid="task-approved">{t("Approved by")} {task.approved_by}</span>
            : <Button size="sm" variant="outline" className="h-8 text-xs" data-testid="task-approve-btn" onClick={() => http.post(`/tasks/${task.id}/approve`).then(onChange).catch(err)}><CheckCheck className="mr-1 h-3.5 w-3.5" />{t("Approve")}</Button>)}
          <Button size="sm" variant="ghost" className="h-8 text-xs" data-testid="task-archive-btn" onClick={() => patch({ archived: !task.archived })}><Archive className="mr-1 h-3.5 w-3.5" />{task.archived ? t("Restore") : t("Archive")}</Button>
        </div>
      )}
      <div className="space-y-2 border-t pt-2" data-testid="task-thread">
        {(task.replies || []).map((r) => (
          <div key={r.id} className="rounded bg-secondary/50 p-2 text-sm"><p className="text-[11px] text-muted-foreground">{r.author} · {new Date(r.at).toLocaleString()}{r.mentions?.length ? ` · @${r.mentions.map(name).join(", @")}` : ""}</p>{r.body}</div>
        ))}
        <div className="flex gap-2">
          <Input className="h-8 text-xs" placeholder={t("Reply…")} value={reply} onChange={(e) => setReply(e.target.value)} data-testid="task-reply-input" />
          <Sel value={mention} onChange={setMention} items={[["none", "@ —"], ...users.map((u) => [u.id, `@${u.name}`])]} testid="task-mention-select" />
          <Button size="sm" className="h-8" disabled={!reply.trim()} data-testid="task-reply-btn"
            onClick={() => http.post(`/tasks/${task.id}/replies`, { body: reply, mentions: mention === "none" ? [] : [mention] }).then(() => { setReply(""); onChange(); }).catch(err)}><MessageSquare className="h-3.5 w-3.5" /></Button>
        </div>
      </div>
    </div>
  );
}

export function Tasks({ pid, t, err, marks, sections, users }) {
  const [list, setList] = useState([]);
  const [dash, setDash] = useState(null);
  const [view, setView] = useState("all");
  const [sel, setSel] = useState(null);
  const blank = { kind: "task", title: "", body: "", visibility: "shared", target_type: "project", target_id: "", priority: "normal", assignee_id: "none", due: "", approval_required: false };
  const [f, setF] = useState(blank);
  const load = () => Promise.all([
    http.get(`/productions/${pid}/tasks`, { params: { archived: view === "archive", mine: view === "mine" } }).then((r) => setList(r.data)),
    http.get(`/productions/${pid}/task-dashboard`).then((r) => setDash(r.data)),
  ]).catch(err);
  useEffect(() => { load(); }, [view]); // eslint-disable-line react-hooks/exhaustive-deps
  const create = () => http.post(`/productions/${pid}/tasks`, { ...f, target_id: f.target_type === "project" ? null : f.target_id, assignee_id: f.assignee_id === "none" ? null : f.assignee_id, due: f.due || null })
    .then((r) => { setF(blank); setSel(r.data.id); load(); }).catch(err);
  const targets = f.target_type === "mark" ? marks.map((m) => [m.id, markLabel(m)]) : sections.map((s) => [s.id, s.name]);
  const task = list.find((x) => x.id === sel);
  const statuses = dash?.statuses || ["open", "in_progress", "review", "done"];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_420px] gap-4" data-testid="tasks">
      <div className="space-y-3">
        {dash && (
          <div className="flex flex-wrap gap-2 text-xs" data-testid="task-dashboard">
            <span className="rounded border px-2 py-1">{t("Tasks")} <b>{dash.total}</b></span>
            {statuses.map((s) => <span key={s} className="rounded border px-2 py-1" data-testid={`dash-status-${s}`}>{t(`status.${s}`)} <b>{dash.by_status[s] || 0}</b></span>)}
            <span className="rounded border border-destructive/50 px-2 py-1 text-destructive" data-testid="dash-overdue">{t("Overdue")} <b>{dash.overdue.length}</b></span>
            <span className="rounded border px-2 py-1" data-testid="dash-inbox">{t("My inbox")} <b>{dash.inbox.length}</b></span>
          </div>
        )}
        <div className="space-y-2 rounded border p-3" data-testid="task-form">
          <div className="flex flex-wrap gap-2">
            <Sel value={f.kind} onChange={(v) => setF({ ...f, kind: v })} items={[["task", t("Task")], ["note", t("Note")]]} testid="task-kind-select" w="w-28" />
            <Input className="h-8 min-w-[200px] flex-1 text-sm" placeholder={t("Title")} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="task-title-input" />
            <Sel value={f.target_type} onChange={(v) => setF({ ...f, target_type: v, target_id: "" })} items={[["project", t("Project")], ["mark", "Mark"], ["section", t("Scene")]]} testid="task-target-type-select" w="w-28" />
            {f.target_type !== "project" && <Sel value={f.target_id} onChange={(v) => setF({ ...f, target_id: v })} items={targets} testid="task-target-select" w="w-48" ph={t("Choose…")} />}
          </div>
          <Textarea rows={2} className="text-sm" placeholder={t("Details")} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid="task-body-input" />
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {f.kind === "task" && <>
              <Sel value={f.assignee_id} onChange={(v) => setF({ ...f, assignee_id: v })} items={[["none", t("Unassigned")], ...users.map((u) => [u.id, u.name])]} testid="task-new-assignee" w="w-40" />
              <Input type="date" className="h-8 w-40 text-xs" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} data-testid="task-new-due" />
              <Sel value={f.priority} onChange={(v) => setF({ ...f, priority: v })} items={["low", "normal", "high", "critical"].map((p) => [p, t(`priority.${p}`)])} testid="task-priority-select" w="w-28" />
              <label className="flex items-center gap-1.5"><Switch checked={f.approval_required} onCheckedChange={(v) => setF({ ...f, approval_required: v })} data-testid="task-approval-switch" />{t("Needs approval")}</label>
            </>}
            <label className="flex items-center gap-1.5"><Switch checked={f.visibility === "private"} onCheckedChange={(v) => setF({ ...f, visibility: v ? "private" : "shared" })} data-testid="task-private-switch" /><Lock className="h-3 w-3" />{t("Private (only you)")}</label>
            <span className="flex-1" />
            <Button size="sm" className="h-8" disabled={!f.title.trim() || (f.target_type !== "project" && !f.target_id)} onClick={create} data-testid="task-create-btn"><Plus className="mr-1 h-4 w-4" />{t("Add")}</Button>
          </div>
        </div>
        <div className="flex gap-1">{[["all", "All"], ["mine", "Assigned to me / mentions"], ["archive", "Archive"]].map(([k, l]) => (
          <Button key={k} size="sm" variant={view === k ? "secondary" : "ghost"} className="h-7 text-xs" data-testid={`task-view-${k}`} onClick={() => setView(k)}>{t(l)}</Button>))}</div>
        <div className="divide-y rounded border" data-testid="task-list">
          {list.map((x) => (
            <button key={x.id} onClick={() => setSel(x.id)} data-testid={`task-row-${x.id}`} className={`flex w-full items-center gap-3 p-2 text-left text-sm ${sel === x.id ? "bg-secondary" : "hover:bg-secondary/50"}`}>
              <span className="w-12 font-mono text-[10px] uppercase text-muted-foreground">{t(x.kind)}</span>
              <span className={`min-w-0 flex-1 truncate ${PRI[x.priority]}`}>{x.visibility === "private" && <Lock className="mr-1 inline h-3 w-3" />}{x.title}</span>
              {x.kind === "task" && <span className="rounded bg-secondary px-1.5 font-mono text-[10px]">{t(`status.${x.status}`)}</span>}
              {x.due && <span className={`font-mono text-[11px] ${dash?.overdue.includes(x.id) ? "text-destructive" : "text-muted-foreground"}`}>{x.due.slice(0, 10)}</span>}
              {x.replies?.length > 0 && <span className="text-[11px] text-muted-foreground"><MessageSquare className="inline h-3 w-3" /> {x.replies.length}</span>}
            </button>
          ))}
          {!list.length && <p className="p-4 text-sm text-muted-foreground" data-testid="task-list-empty">{t("Nothing here yet.")}</p>}
        </div>
      </div>
      <div>{task ? <Detail task={task} t={t} err={err} users={users} statuses={statuses} onChange={load} /> : <p className="p-4 text-sm text-muted-foreground">{t("Select a note or task to see the thread.")}</p>}</div>
    </div>
  );
}
