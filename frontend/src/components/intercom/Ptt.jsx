import { Component, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Headphones, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

// LAN push-to-talk (F20): WebRTC mesh, signalling through the host (in memory), no STUN/TURN, nothing recorded.
// Fully isolated: any audio/WebRTC failure stays inside this panel (error boundary) and never touches showcalling.
class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p className="p-3 text-xs text-destructive" data-testid="ptt-failed">{this.props.t("Push-to-talk stopped. Chat and showcalling keep working.")}</p> : this.props.children; }
}

function usePtt(client, cid, deviceId, t) {
  const [state, setState] = useState("idle");
  const [peers, setPeers] = useState([]);
  const [talking, setTalking] = useState(false);
  const r = useRef({ id: null, pcs: {}, stream: null, timer: null, audio: {} });
  const sig = (type, extra = {}) => client.post(`/channels/${cid}/ptt`, { peer_id: r.current.id, type, ...extra }).then((x) => x.data);
  const pc = (peer) => {
    const c = r.current;
    if (c.pcs[peer]) return c.pcs[peer];
    const p = new RTCPeerConnection({ iceServers: [] });
    if (c.stream) c.stream.getTracks().forEach((tr) => p.addTrack(tr, c.stream)); else p.addTransceiver("audio", { direction: "recvonly" });
    p.onicecandidate = (e) => e.candidate && sig("ice", { to: peer, data: e.candidate.toJSON() }).catch(() => {});
    p.ontrack = (e) => { const a = c.audio[peer] || new Audio(); a.srcObject = e.streams[0] || new MediaStream([e.track]); a.autoplay = true; a.play().catch(() => {}); c.audio[peer] = a; };
    c.pcs[peer] = p;
    return p;
  };
  const handle = async (s) => {
    if (s.type === "offer") { const p = pc(s.from); await p.setRemoteDescription(s.data); const a = await p.createAnswer(); await p.setLocalDescription(a); await sig("answer", { to: s.from, data: p.localDescription.toJSON() }); }
    if (s.type === "answer") await r.current.pcs[s.from]?.setRemoteDescription(s.data);
    if (s.type === "ice") await r.current.pcs[s.from]?.addIceCandidate(s.data).catch(() => {});
    if (s.type === "leave") { r.current.pcs[s.from]?.close(); delete r.current.pcs[s.from]; }
  };
  const join = async () => {
    const c = r.current;
    c.id = `peer-${Math.random().toString(36).slice(2, 12)}`;
    setState("joining");
    try { c.stream = await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { deviceId: { exact: deviceId } } : true }); c.stream.getAudioTracks().forEach((tr) => { tr.enabled = false; }); }
    catch { c.stream = null; }
    try {
      const res = await sig("join");
      setPeers(res.peers);
      for (const p of res.peers) { const x = pc(p.peer_id); const o = await x.createOffer(); await x.setLocalDescription(o); await sig("offer", { to: p.peer_id, data: x.localDescription.toJSON() }); }
      setState(c.stream ? "ready" : "listen");
      c.timer = setInterval(() => client.get(`/channels/${cid}/ptt/${c.id}`).then(async (x) => { setPeers(x.data.peers); for (const s of x.data.signals) await handle(s).catch(() => {}); })
        .catch(() => setState("lost")), 600);
    } catch { setState("unavailable"); }
  };
  const leave = () => {
    const c = r.current;
    clearInterval(c.timer);
    if (c.id) sig("leave").catch(() => {});
    Object.values(c.pcs).forEach((p) => p.close());
    c.stream?.getTracks().forEach((tr) => tr.stop());
    Object.assign(c, { id: null, pcs: {}, stream: null, audio: {} });
    setState("idle"); setPeers([]); setTalking(false);
  };
  const talk = (on) => {
    const c = r.current;
    if (!c.stream || !c.id || on === talking) return;
    c.stream.getAudioTracks().forEach((tr) => { tr.enabled = on; });
    setTalking(on);
    sig(on ? "talk" : "stop").catch((e) => { c.stream.getAudioTracks().forEach((tr) => { tr.enabled = false; }); setTalking(false); if (e.response?.status === 403) setState("listen"); });
  };
  useEffect(() => leave, [cid]); // eslint-disable-line react-hooks/exhaustive-deps
  return { state, peers, talking, join, leave, talk };
}

function PttInner({ client, channel, t }) {
  const [devs, setDevs] = useState([]);
  const [dev, setDev] = useState(localStorage.getItem("ssm.ptt.mic") || "default");
  const p = usePtt(client, channel.id, dev === "default" ? "" : dev, t);
  useEffect(() => { navigator.mediaDevices?.enumerateDevices?.().then((d) => setDevs(d.filter((x) => x.kind === "audioinput"))).catch(() => {}); }, [p.state]);
  useEffect(() => {
    const down = (e) => { if (e.code === "Space" && e.target.tagName !== "INPUT" && e.target.tagName !== "TEXTAREA" && p.state === "ready") { e.preventDefault(); p.talk(true); } };
    const up = (e) => { if (e.code === "Space") p.talk(false); };
    window.addEventListener("keydown", down); window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down); window.removeEventListener("keyup", up); };
  }, [p]);
  if (!channel.ptt) return null;
  return (
    <div className="space-y-2 border-t p-3" data-testid="ptt-panel">
      <div className="flex items-center gap-2">
        <p className="eyebrow flex-1">{t("Push-to-talk")} · <span data-testid="ptt-state">{t(`ptt.${p.state}`)}</span></p>
        {p.state === "idle" ? <Button size="sm" variant="outline" className="h-7 text-xs" onClick={p.join} data-testid="ptt-join-btn"><Headphones className="mr-1 h-3.5 w-3.5" />{t("Join audio")}</Button>
          : <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={p.leave} data-testid="ptt-leave-btn"><PhoneOff className="mr-1 h-3.5 w-3.5" />{t("Leave")}</Button>}
      </div>
      <Select value={dev} onValueChange={(v) => { setDev(v); localStorage.setItem("ssm.ptt.mic", v); }}>
        <SelectTrigger className="h-7 text-xs" data-testid="ptt-device-select"><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value="default">{t("Default microphone")}</SelectItem>{devs.filter((d) => d.deviceId && d.deviceId !== "default").map((d, i) => <SelectItem key={d.deviceId} value={d.deviceId}>{d.label || `${t("Microphone")} ${i + 1}`}</SelectItem>)}</SelectContent>
      </Select>
      <button disabled={p.state !== "ready"} data-testid="ptt-talk-btn"
        onPointerDown={() => p.talk(true)} onPointerUp={() => p.talk(false)} onPointerLeave={() => p.talk(false)}
        className={`flex h-14 w-full select-none items-center justify-center gap-2 rounded border text-sm font-semibold transition-colors disabled:opacity-40 ${p.talking ? "border-destructive bg-destructive/20 text-destructive" : "hover:bg-accent/40"}`}>
        {p.talking ? <Mic className="h-5 w-5" /> : <MicOff className="h-5 w-5" />}{p.talking ? t("Talking…") : t("Hold to talk (or Space)")}
      </button>
      <p className="text-[11px] text-muted-foreground" data-testid="ptt-peers">{p.peers.length ? p.peers.map((x) => `${x.name}${x.talking ? ` (${t("talking")})` : ""}`).join(" · ") : t("Nobody else connected")}</p>
      <p className="text-[10px] text-muted-foreground">{t("ptt.disclaimer")}</p>
    </div>
  );
}

export const Ptt = (props) => <Boundary t={props.t}><PttInner {...props} /></Boundary>;
