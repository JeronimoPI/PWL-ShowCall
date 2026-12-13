import { useCallback, useEffect, useRef, useState } from "react";
import { Send, Plus, BellOff, Bell, Megaphone, Lock, Hash, Users, CheckCheck, Link2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fmtDateTime } from "@/components/plan/util";
import { Ptt } from "./Ptt";

const ICON = { group: Hash, discipline: Users, private: Lock, announce: Megaphone };
const PRIO = { normal: "", high: "border-l-[hsl(var(--gold))]", urgent: "border-l-destructive bg-destructive/5" };
const Sel = ({ value, onChange, items, testid, w }) => (
  <Select value={value} onValueChange={onChange}><SelectTrigger className={`h-8 text-xs ${w}`} data-testid={testid}><SelectValue /></SelectTrigger>
    <SelectContent>{items.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
);

function NewChannel({ client, pid, cats, t, err, done }) {
  const [f, setF] = useState({ name: "", kind: "group", category_id: "" });
  return (
    <div className="space-y-1.5 border-b p-3" data-testid="channel-new-form">
      <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={t("Channel name")} className="h-8 text-xs" data-testid="channel-name-input" />
      <div className="flex gap-1.5">
        <Sel value={f.kind} onChange={(k) => setF({ ...f, kind: k })} items={["group", "discipline", "private", "announce"].map((k) => [k, t(`ch.${k}`)])} testid="channel-kind-select" w="flex-1" />
        {f.kind === "discipline" && <Sel value={f.category_id} onChange={(c) => setF({ ...f, category_id: c })} items={cats.map((c) => [c.id, c.prefix])} testid="channel-category-select" w="w-20" />}
      </div>
      <Button size="sm" className="h-8 w-full text-xs" disabled={!f.name} data-testid="channel-create-btn"
        onClick={() => client.post(`/productions/${pid}/channels`, { ...f, category_id: f.category_id || null }).then((r) => done(r.data.id)).catch(err)}>{t("Create channel")}</Button>
    </div>
  );
}

// Intercom chat (F20): channels with rights, priority, announcements, Mark links, read receipts, do-not-disturb and history.
export function Chat({ client, pid, cats, marks, people, t, err, tick, compact }) {
  const [chs, setChs] = useState([]);
  const [cid, setCid] = useState(null);
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState("");
  const [prio, setPrio] = useState("normal");
  const [mark, setMark] = useState("none");
  const [prefs, setPrefs] = useState({ dnd: false, muted: [] });
  const [adding, setAdding] = useState(false);
  const seen = useRef(null);
  const endRef = useRef(null);
  const ch = chs.find((c) => c.id === cid);
  const loadChs = useCallback(() => client.get(`/productions/${pid}/channels`).then((r) => {
    setChs(r.data);
    setCid((c) => c || r.data[0]?.id || null);
    const urgent = r.data.reduce((n, c) => n + c.urgent_unread, 0);
    if (seen.current !== null && urgent > seen.current && !prefs.dnd) toast.warning(t("Urgent message"), { description: r.data.filter((c) => c.urgent_unread).map((c) => c.name).join(", ") });
    seen.current = urgent;
  }).catch(err), [client, pid, err, prefs.dnd, t]);
  const loadMsgs = useCallback(() => cid && client.get(`/channels/${cid}/messages`).then((r) => { setMsgs(r.data); client.post(`/channels/${cid}/read`).catch(() => {}); }).catch(err), [client, cid, err]);
  useEffect(() => { client.get(`/productions/${pid}/chat/prefs`).then((r) => setPrefs(r.data)).catch(() => {}); }, [client, pid]);
  useEffect(() => { loadChs(); }, [loadChs, tick]);
  useEffect(() => { loadMsgs(); }, [loadMsgs, tick]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  const send = () => client.post(`/channels/${cid}/messages`, { text, priority: prio, mark_id: mark === "none" ? null : mark })
    .then(() => { setText(""); setPrio("normal"); setMark("none"); loadMsgs(); loadChs(); }).catch(err);
  const setDnd = (dnd) => client.put(`/productions/${pid}/chat/prefs`, { ...prefs, dnd }).then((r) => setPrefs(r.data)).catch(err);
  const markName = Object.fromEntries((marks || []).map((m) => [m.id, m.display]));
  return (
    <div className={`grid min-h-0 flex-1 ${compact ? "grid-rows-[auto_1fr]" : "md:grid-cols-[260px_1fr]"}`} data-testid="chat">
      <aside className={`flex min-h-0 flex-col border-r ${compact ? "max-h-40 border-b" : ""}`}>
        <div className="flex items-center gap-2 border-b p-3">
          <p className="eyebrow flex-1">{t("Channels")}</p>
          <label className="flex items-center gap-1 text-[11px] text-muted-foreground" title={t("Do not disturb")}>{prefs.dnd ? <BellOff className="h-3.5 w-3.5" /> : <Bell className="h-3.5 w-3.5" />}<Switch checked={prefs.dnd} onCheckedChange={setDnd} data-testid="chat-dnd-switch" /></label>
          <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={t("New channel")} onClick={() => setAdding(!adding)} data-testid="channel-add-btn"><Plus className="h-4 w-4" /></Button>
        </div>
        {adding && <NewChannel client={client} pid={pid} cats={cats} t={t} err={err} done={(id) => { setAdding(false); setCid(id); loadChs(); }} />}
        <ul className="flex-1 overflow-y-auto" data-testid="channel-list">
          {chs.map((c) => { const I = ICON[c.kind]; return (
            <li key={c.id}><button onClick={() => setCid(c.id)} data-testid={`channel-${c.id}`} className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm transition-colors hover:bg-accent/30 ${c.id === cid ? "bg-accent/40" : ""}`}>
              <I className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="flex-1 truncate">{c.name}</span>
              {c.talkers?.length > 0 && <span className="font-mono text-[10px] text-destructive">{t("live")}</span>}
              {c.unread > 0 && <span data-testid={`channel-unread-${c.id}`} className={`rounded-full px-1.5 font-mono text-[10px] ${c.urgent_unread ? "bg-destructive text-white" : "bg-primary/20 text-primary"}`}>{c.unread}</span>}
            </button></li>); })}
        </ul>
      </aside>
      <section className="flex min-h-0 flex-col">
        {ch ? <>
          <ol className="flex-1 space-y-2 overflow-y-auto p-4" data-testid="message-list">
            {msgs.map((m) => (
              <li key={m.id} data-testid={`message-${m.id}`} className={`rounded border border-l-4 px-3 py-2 ${PRIO[m.priority]} ${m.announcement ? "border-l-primary" : ""}`}>
                <p className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground"><b className="text-foreground">{m.author}</b>{fmtDateTime(m.at)}
                  {m.priority !== "normal" && <span className="font-mono uppercase text-[hsl(var(--gold))]">{t(`prio.${m.priority}`)}</span>}
                  {m.mark_id && <span className="flex items-center gap-0.5 font-mono"><Link2 className="h-3 w-3" />{markName[m.mark_id] || "Mark"}</span>}</p>
                <p className="whitespace-pre-wrap text-sm">{m.text}</p>
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground" data-testid={`message-read-${m.id}`}><CheckCheck className="h-3 w-3" />{t("Read by")} {m.read_by.length}{people ? `: ${m.read_by.map((u) => people[u] || t("former member")).join(", ")}` : ""}</p>
              </li>
            ))}
            <li ref={endRef} />
          </ol>
          {ch.can_post ? (
            <div className="flex flex-wrap gap-2 border-t p-3" data-testid="message-composer">
              <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && text.trim() && send()} placeholder={ch.kind === "announce" ? t("Announcement…") : t("Message…")} className="h-9 min-w-[200px] flex-1" data-testid="message-input" />
              <Sel value={prio} onChange={setPrio} items={["normal", "high", "urgent"].map((p) => [p, t(`prio.${p}`)])} testid="message-priority-select" w="w-28" />
              {marks?.length > 0 && <Sel value={mark} onChange={setMark} items={[["none", t("No Mark")], ...marks.slice(0, 300).map((m) => [m.id, `${m.display} ${m.title || ""}`])]} testid="message-mark-select" w="w-40" />}
              <Button className="h-9" disabled={!text.trim()} onClick={send} data-testid="message-send-btn"><Send className="h-4 w-4" /></Button>
            </div>
          ) : <p className="border-t p-3 text-xs text-muted-foreground" data-testid="message-readonly">{t("Read-only channel.")}</p>}
          {compact ? <details className="border-t" data-testid="ptt-collapsed"><summary className="cursor-pointer px-3 py-2 text-xs text-muted-foreground">{t("Push-to-talk")}</summary><Ptt client={client} channel={ch} t={t} /></details> : <Ptt client={client} channel={ch} t={t} />}
        </> : <p className="p-6 text-sm text-muted-foreground" data-testid="chat-empty">{t("No channels yet.")}</p>}
      </section>
    </div>
  );
}
