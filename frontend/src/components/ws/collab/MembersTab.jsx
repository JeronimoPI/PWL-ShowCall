import { useState } from "react";
import { UserPlus, Trash2, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http } from "@/lib/api";
import { ACTIONS } from "./RolesTab";

function Overrides({ m, cats, t, onSave }) {
  const [o, setO] = useState({ category_id: "*", action: "read", effect: "deny" });
  const name = (cid) => (cid === "*" ? t("Project") : cats.find((c) => c.id === cid)?.prefix || "?");
  return (
    <div className="mt-2 space-y-1.5 rounded border bg-background/50 p-2" data-testid={`overrides-${m.user_id}`}>
      {m.overrides.map((x, i) => (
        <div key={i} className="flex items-center gap-2 text-xs">
          <span className={`rounded px-1.5 font-mono ${x.effect === "deny" ? "bg-destructive/20 text-destructive" : "bg-emerald-500/15 text-emerald-400"}`}>{t(x.effect)}</span>
          <span className="font-mono">{t(`acl.${x.action}`)}</span><span className="text-muted-foreground">@ {name(x.category_id)}</span>
          <button aria-label={t("Remove")} data-testid={`override-remove-${m.user_id}-${i}`} onClick={() => onSave(m.overrides.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></button>
        </div>
      ))}
      <div className="flex items-center gap-1.5">
        {[["effect", [["allow", t("allow")], ["deny", t("deny")]]], ["action", ACTIONS.map((a) => [a, t(`acl.${a}`)])],
          ["category_id", [["*", t("Project")], ...cats.map((c) => [c.id, c.prefix])]]].map(([k, opts]) => (
          <Select key={k} value={o[k]} onValueChange={(v) => setO({ ...o, [k]: v })}>
            <SelectTrigger className="h-7 w-[130px] text-xs" data-testid={`override-${k}-${m.user_id}`}><SelectValue /></SelectTrigger>
            <SelectContent>{opts.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
          </Select>
        ))}
        <Button size="sm" variant="outline" className="h-7" data-testid={`override-add-${m.user_id}`} onClick={() => onSave([...m.overrides, o])}><Plus className="h-3.5 w-3.5" /></Button>
      </div>
    </div>
  );
}

export function MembersTab({ t, pid, roles, members, users, load, err, cats }) {
  const [form, setForm] = useState({ name: "", email: "", password: "", role_id: "" });
  const [openO, setOpenO] = useState(null);
  const put = (uid, role_id, overrides) => http.put(`/productions/${pid}/members/${uid}`, { role_id, overrides }).then(load).catch(err);
  const add = async () => {
    try {
      const existing = users.find((u) => form.email && u.email === form.email.toLowerCase());
      const u = existing || (await http.post("/users", { name: form.name, email: form.email, password: form.password })).data;
      await put(u.id, form.role_id || roles[0]?.id, []);
      setForm({ name: "", email: "", password: "", role_id: form.role_id });
      toast.success(t("Added to production"));
    } catch (e) { err(e); }
  };
  return (
    <div className="space-y-4" data-testid="members-tab">
      <div className="grid grid-cols-[1fr_1fr_1fr_180px_auto] gap-2">
        <Input placeholder={t("Name")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="member-name-input" />
        <Input placeholder={t("E-mail (optional)")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} data-testid="member-email-input" />
        <Input type="password" placeholder={t("Password (optional, 8+)")} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} data-testid="member-password-input" />
        <Select value={form.role_id || roles[0]?.id || ""} onValueChange={(v) => setForm({ ...form, role_id: v })}>
          <SelectTrigger data-testid="member-role-select"><SelectValue placeholder={t("Role")} /></SelectTrigger>
          <SelectContent>{roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button data-testid="member-add-btn" disabled={!form.name.trim()} onClick={add}><UserPlus className="mr-1.5 h-4 w-4" />{t("Add")}</Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("Without a password a person signs in only by pairing a device with a QR code. Passwords are stored as Argon2id hashes.")}</p>
      <div className="max-h-[46vh] divide-y overflow-auto rounded border">
        {members.map((m) => (
          <div key={m.user_id} className="p-3" data-testid={`member-row-${m.user_id}`}>
            <div className="flex items-center gap-3">
              <span className="flex-1 text-sm font-medium">{m.user?.name}<span className="ml-2 text-xs text-muted-foreground">{m.user?.email}</span></span>
              <Select value={m.role_id} onValueChange={(v) => put(m.user_id, v, m.overrides)}>
                <SelectTrigger className="h-8 w-[180px] text-xs" data-testid={`member-role-${m.user_id}`}><SelectValue /></SelectTrigger>
                <SelectContent>{roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
              </Select>
              <Button size="sm" variant="outline" className="h-8 text-xs" data-testid={`member-overrides-btn-${m.user_id}`} onClick={() => setOpenO(openO === m.user_id ? null : m.user_id)}>
                {t("Overrides")} ({m.overrides.length})
              </Button>
              <Button size="sm" variant="ghost" className="h-8" aria-label={t("Remove")} data-testid={`member-remove-${m.user_id}`}
                onClick={() => http.delete(`/productions/${pid}/members/${m.user_id}`).then(load).catch(err)}><Trash2 className="h-4 w-4" /></Button>
            </div>
            {openO === m.user_id && <Overrides m={m} cats={cats} t={t} onSave={(ov) => put(m.user_id, m.role_id, ov)} />}
          </div>
        ))}
        {!members.length && <p className="p-4 text-sm text-muted-foreground" data-testid="members-empty">{t("Only you (the local owner) have access. Add people to share this production over the LAN.")}</p>}
      </div>
    </div>
  );
}
