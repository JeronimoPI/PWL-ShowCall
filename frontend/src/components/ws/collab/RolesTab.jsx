import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { http } from "@/lib/api";

export const ACTIONS = ["read", "create", "update", "delete", "approve", "number", "manage_categories", "manage_scripts", "export", "admin", "call"];
const CAT_ACTIONS = ACTIONS.slice(0, 6);

export function RolesTab({ t, pid, roles, load, err, cats }) {
  const [sel, setSel] = useState(null);
  const [name, setName] = useState("");
  const role = roles.find((r) => r.id === sel) || roles[0];
  const toggle = (key, a, on) => {
    const g = { ...role.grants, [key]: on ? [...new Set([...(role.grants[key] || []), a])] : (role.grants[key] || []).filter((x) => x !== a) };
    if (!g[key].length && key !== "*") delete g[key];
    http.patch(`/roles/${role.id}`, { grants: g }).then(load).catch(err);
  };
  const rows = [{ id: "*", prefix: t("Project"), name: t("all categories + project rights"), color: "#94A3B8" }, ...cats];
  return (
    <div className="grid grid-cols-[170px_minmax(0,1fr)] gap-4" data-testid="roles-tab">
      <div className="space-y-1">
        {roles.map((r) => (
          <button key={r.id} data-testid={`role-item-${r.key || r.id}`} onClick={() => setSel(r.id)}
            className={`block w-full rounded px-2 py-1.5 text-left text-sm ${role?.id === r.id ? "bg-secondary text-foreground" : "text-muted-foreground hover:bg-secondary/60"}`}>{r.name}</button>
        ))}
        <div className="flex gap-1 pt-2">
          <Input className="h-8 text-xs" placeholder={t("New role")} value={name} onChange={(e) => setName(e.target.value)} data-testid="role-new-name" />
          <Button size="sm" className="h-8" disabled={!name.trim()} data-testid="role-new-btn"
            onClick={() => http.post(`/productions/${pid}/roles`, { name, grants: { "*": ["read"] } }).then((r) => { setName(""); setSel(r.data.id); load(); }).catch(err)}><Plus className="h-4 w-4" /></Button>
        </div>
      </div>
      {role && (
        <div className="min-w-0">
          <div className="mb-2 flex items-center gap-2">
            <p className="flex-1 text-sm font-semibold" data-testid="role-selected-name">{role.name}</p>
            {!role.builtin && <Button size="sm" variant="ghost" data-testid="role-delete-btn" onClick={() => http.delete(`/roles/${role.id}`).then(() => { setSel(null); load(); }).catch(err)}><Trash2 className="h-4 w-4" /></Button>}
          </div>
          <div className="max-h-[48vh] overflow-auto rounded border">
            <table className="w-full text-xs" data-testid="role-matrix">
              <thead className="sticky top-0 bg-card">
                <tr><th className="p-2 text-left">{t("Scope")}</th>{ACTIONS.map((a) => <th key={a} className="max-w-[72px] whitespace-normal p-1 [hyphens:auto] text-center text-[10px] font-medium leading-tight text-muted-foreground">{t(`acl.${a}`)}</th>)}</tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id} className="border-t">
                    <td className="p-2"><span className="font-mono font-semibold" style={{ color: c.color }}>{c.prefix}</span> <span className="text-muted-foreground">{c.id === "*" ? c.name : t(c.name)}</span></td>
                    {ACTIONS.map((a) => {
                      const applies = c.id === "*" || CAT_ACTIONS.includes(a);
                      const inherited = c.id !== "*" && (role.grants["*"] || []).includes(a);
                      const on = (role.grants[c.id] || []).includes(a) || inherited;
                      return (
                        <td key={a} className="p-1 text-center">
                          {applies && <Checkbox checked={on} disabled={inherited} data-testid={`grant-${c.id === "*" ? "project" : c.prefix}-${a}`}
                            aria-label={`${c.prefix} ${a}`} onCheckedChange={(v) => toggle(c.id, a, !!v)} />}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{t("Project rights apply to every category. Greyed boxes are inherited from the Project row. Personal overrides per person are set under People; a deny always wins.")}</p>
        </div>
      )}
    </div>
  );
}
