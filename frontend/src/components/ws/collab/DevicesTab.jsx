import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { QrCode, Ban, ShieldCheck, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { http, ORIGIN } from "@/lib/api";

const ago = (iso) => (iso ? `${Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000))} s` : "—");

function devState(d) {
  if (d.revoked_at) return "revoked";
  if (d.expires_at && d.expires_at < new Date().toISOString()) return "expired";
  return Date.now() - new Date(d.last_seen) < 90_000 ? "online" : "idle";
}

export function DevicesTab({ t, pid, members, err }) {
  const [devs, setDevs] = useState([]);
  const [lan, setLan] = useState(null);
  const [who, setWho] = useState("");
  const [guest, setGuest] = useState(false);
  const [pair, setPair] = useState(null);
  const load = () => http.get(`/productions/${pid}/devices`).then((r) => setDevs(r.data)).catch(err);
  useEffect(() => {
    load();
    http.get("/lan/info").then((r) => setLan(r.data)).catch(() => {});
    const i = setInterval(load, 10_000);
    return () => clearInterval(i);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const base = lan?.public_url || ORIGIN;
  const url = pair ? `${base}/m?code=${encodeURIComponent(pair.code)}` : "";
  const make = () => http.post(`/productions/${pid}/pairings`, { user_id: who || members[0]?.user_id, guest, ttl_minutes: 10 }).then((r) => setPair(r.data)).catch(err);
  const names = Object.fromEntries(members.map((m) => [m.user_id, m.user?.name]));
  return (
    <div className="grid grid-cols-[300px_1fr] gap-5" data-testid="devices-tab">
      <div className="space-y-3">
        <p className="eyebrow">{t("Pair a tablet or phone")}</p>
        <Select value={who || members[0]?.user_id || ""} onValueChange={setWho}>
          <SelectTrigger data-testid="pair-user-select"><SelectValue placeholder={t("Choose a person first (People tab)")} /></SelectTrigger>
          <SelectContent>{members.map((m) => <SelectItem key={m.user_id} value={m.user_id}>{m.user?.name}</SelectItem>)}</SelectContent>
        </Select>
        <label className="flex items-center gap-2 text-sm"><Switch checked={guest} onCheckedChange={setGuest} data-testid="pair-guest-switch" />{t("Temporary guest (expires after 8 h)")}</label>
        <Button className="w-full" disabled={!members.length} onClick={make} data-testid="pair-create-btn"><QrCode className="mr-2 h-4 w-4" />{t("Show pairing QR")}</Button>
        {pair && (
          <div className="space-y-2 rounded border bg-white p-3 text-center text-black" data-testid="pair-qr">
            <QRCodeSVG value={url} size={220} className="mx-auto" />
            <p className="break-all font-mono text-[11px]" data-testid="pair-code">{pair.code}</p>
            <p className="text-[11px]">{t("Single use · expires")} {new Date(pair.expires_at).toLocaleTimeString()}</p>
          </div>
        )}
        <div className="rounded border p-3 text-xs" data-testid="lan-info">
          <p className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="h-3.5 w-3.5 text-primary" />{lan?.mode === "lan" ? t("LAN host with TLS") : t("Standalone / preview host")}</p>
          <p className="mt-1 break-all font-mono text-muted-foreground">{base}</p>
          {lan?.ca_fingerprint && <p className="mt-1 break-all font-mono text-[10px] text-muted-foreground" data-testid="lan-ca-fingerprint">CA SHA-256 {lan.ca_fingerprint}</p>}
          {lan?.ca_fingerprint && <a className="mt-2 inline-flex items-center gap-1 text-primary" href={`${base}/api/lan/ca.crt`} data-testid="lan-ca-download"><Download className="h-3.5 w-3.5" />{t("Download CA certificate for tablets")}</a>}
          {lan?.mode !== "lan" && <p className="mt-1 text-muted-foreground">{t("Start the LAN host to share on a network without internet (see README).")}</p>}
        </div>
      </div>
      <div className="max-h-[56vh] overflow-auto rounded border">
        <table className="w-full text-xs" data-testid="devices-table">
          <thead className="sticky top-0 bg-card text-left text-muted-foreground">
            <tr>{["Device", "Person", "Status", "Last seen", "Battery", "Mode", "Outbox", ""].map((h) => <th key={h} className="p-2 font-medium">{t(h)}</th>)}</tr>
          </thead>
          <tbody>
            {devs.map((d) => {
              const st = devState(d);
              return (
                <tr key={d.id} className="border-t" data-testid={`device-row-${d.id}`}>
                  <td className="p-2 font-medium">{d.name} <span className="text-muted-foreground">{d.profile}{d.guest ? ` · ${t("guest")}` : ""}</span></td>
                  <td className="p-2">{names[d.user_id] || "—"}</td>
                  <td className="p-2"><span data-testid={`device-status-${d.id}`} className={`rounded px-1.5 py-0.5 font-mono uppercase ${st === "online" ? "bg-emerald-500/15 text-emerald-400" : st === "idle" ? "bg-secondary" : "bg-destructive/20 text-destructive"}`}>{t(st)}</span></td>
                  <td className="p-2 font-mono">{ago(d.last_seen)}</td>
                  <td className="p-2 font-mono">{d.status?.battery != null ? `${Math.round(d.status.battery * 100)}%` : "—"}</td>
                  <td className="p-2">{d.status?.mode || "—"}</td>
                  <td className="p-2 font-mono">{d.status?.outbox ?? "—"}</td>
                  <td className="p-2 text-right">{!d.revoked_at && <Button size="sm" variant="outline" className="h-7 text-xs" data-testid={`device-revoke-${d.id}`}
                    onClick={() => http.post(`/devices/${d.id}/revoke`, null, { params: { production_id: pid } }).then(load).catch(err)}><Ban className="mr-1 h-3.5 w-3.5" />{t("Revoke")}</Button>}</td>
                </tr>
              );
            })}
            {!devs.length && <tr><td colSpan={8} className="p-4 text-muted-foreground">{t("No paired devices yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
