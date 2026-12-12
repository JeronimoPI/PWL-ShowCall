import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { http, notifyError } from "@/lib/api";
import { useWs } from "@/pages/Workspace";
import { MembersTab } from "./collab/MembersTab";
import { RolesTab } from "./collab/RolesTab";
import { DevicesTab } from "./collab/DevicesTab";

export function CollabDialog({ open, onOpenChange }) {
  const ws = useWs();
  const { t, pid } = ws;
  const [roles, setRoles] = useState([]);
  const [members, setMembers] = useState([]);
  const [users, setUsers] = useState([]);
  const err = (e) => notifyError(e, t);
  const load = () => Promise.all([
    http.get(`/productions/${pid}/roles`).then((r) => setRoles(r.data)),
    http.get(`/productions/${pid}/members`).then((r) => setMembers(r.data)),
    http.get("/users").then((r) => setUsers(r.data)),
  ]).catch(err);
  useEffect(() => { if (open) load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const ctx = { ws, t, pid, roles, members, users, load, err, cats: ws.cats };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl" data-testid="collab-dialog">
        <DialogHeader><DialogTitle>{t("Collaboration & access")}</DialogTitle></DialogHeader>
        <p className="-mt-2 text-xs text-muted-foreground">{t("The host enforces every right on every request (deny by default). Hiding a category in your view is not access control.")}</p>
        <Tabs defaultValue="members">
          <TabsList>
            <TabsTrigger value="members" data-testid="collab-tab-members">{t("People")}</TabsTrigger>
            <TabsTrigger value="roles" data-testid="collab-tab-roles">{t("Roles & rights")}</TabsTrigger>
            <TabsTrigger value="devices" data-testid="collab-tab-devices">{t("Devices & pairing")}</TabsTrigger>
          </TabsList>
          <TabsContent value="members"><MembersTab {...ctx} /></TabsContent>
          <TabsContent value="roles"><RolesTab {...ctx} /></TabsContent>
          <TabsContent value="devices"><DevicesTab {...ctx} /></TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
