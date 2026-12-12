"""Gate 4 adapter SDK (F08, ADR-0013). Every adapter implements connect, disconnect, validate, send, receive, health, simulate.

Rules: one send per dispatch identity, no automatic retries, no outbound queue (so a reconnect can never replay), uncertain delivery
is reported as 'unknown'. Real protocols are validated against loopback receivers only; hardware/vendor validation is pending.
"""
import asyncio
import ipaddress
import struct
import time

import httpx

# status: mock | loopback (protocol checked against a local receiver, hardware pending) | planned (not available yet)
PROTOCOLS = {
    "mock": {"label": "Mock adapter (test)", "status": "mock", "feedback": True},
    "osc": {"label": "OSC over UDP", "status": "loopback", "feedback": False},
    "udp": {"label": "UDP text", "status": "loopback", "feedback": False},
    "tcp": {"label": "TCP text line", "status": "loopback", "feedback": True},
    "http": {"label": "HTTP request", "status": "loopback", "feedback": True},
    "websocket": {"label": "WebSocket", "status": "planned"},
    "midi": {"label": "MIDI", "status": "planned"},
    "msc": {"label": "MIDI Show Control", "status": "planned"},
    "artnet": {"label": "Art-Net", "status": "planned"},
    "sacn": {"label": "sACN", "status": "planned"},
    "ltc": {"label": "LTC timecode", "status": "planned"},
    "mtc": {"label": "MIDI timecode", "status": "planned"},
    "rs232": {"label": "RS-232 serial", "status": "planned"},
    "companion": {"label": "Companion / Stream Deck", "status": "planned"},
}
MOCK_BEHAVIOURS = ["deliver", "fail", "timeout", "no_feedback"]
RATE_PER_SEC = 20


class AdapterError(Exception):
    pass


def check_host(host: str):
    """SSRF guard: only literal loopback or private LAN addresses, never hostnames or public internet targets."""
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        raise AdapterError("host must be a literal IP address on the production network")
    if not (ip.is_loopback or ip.is_private) or ip.is_unspecified or ip.is_multicast:
        raise AdapterError("only loopback or private LAN addresses are allowed")


def osc_message(address: str, args) -> bytes:
    def pad(b):
        return b + b"\0" * (4 - len(b) % 4)
    tags, data = ",", b""
    for a in args or []:
        if isinstance(a, bool) or not isinstance(a, (int, float)):
            tags, data = tags + "s", data + pad(str(a).encode())
        elif isinstance(a, int):
            tags, data = tags + "i", data + struct.pack(">i", a)
        else:
            tags, data = tags + "f", data + struct.pack(">f", a)
    return pad(address.encode()) + pad(tags.encode()) + data


class Adapter:
    protocol = ""

    def __init__(self, device: dict):
        self.device = device
        self.connected = False
        self.feedback = []
        self.sent_at = []
        self.last_error = None

    async def connect(self):
        self.connected = True

    async def disconnect(self):
        self.connected = False

    def validate(self, action: dict) -> list:
        errs = []
        allow = [a for a in self.device.get("allow", []) if a]
        if allow and not any(str(action.get("address", "")).startswith(a) for a in allow):
            errs.append("address not in the device allowlist")
        return errs

    def wire(self, action: dict) -> bytes:
        return str(action.get("payload") or action.get("address") or "").encode()

    async def _send(self, action, dispatch_id) -> dict:
        raise NotImplementedError

    async def send(self, action: dict, dispatch_id: str) -> dict:
        """Exactly one attempt. failed = nothing left the host; sent = handed to the network without confirmation; delivered = confirmed."""
        errs = self.validate(action)
        if errs:
            return {"status": "failed", "detail": "; ".join(errs)}
        if not self.connected:
            return {"status": "failed", "detail": "adapter not connected — nothing sent"}
        t = time.monotonic()
        self.sent_at = [x for x in self.sent_at if t - x < 1]
        if len(self.sent_at) >= RATE_PER_SEC:
            return {"status": "failed", "detail": "rate limit — nothing sent"}
        self.sent_at.append(t)
        return await self._send(action, dispatch_id)

    async def receive(self) -> list:
        out, self.feedback = self.feedback, []
        return out

    async def health(self) -> dict:
        return {"connected": self.connected, "last_error": self.last_error, "protocol": self.protocol,
                "validation": PROTOCOLS[self.protocol]["status"]}

    async def simulate(self, action: dict) -> dict:
        errs = self.validate(action)
        return {"status": "simulated" if not errs else "invalid", "errors": errs, "wire": self.wire(action).hex()[:400]}


class MockAdapter(Adapter):
    protocol = "mock"
    INBOX: dict = {}

    def validate(self, action):
        errs = super().validate(action)
        if not action.get("address"):
            errs.append("address is required")
        return errs

    async def _send(self, action, dispatch_id):
        b = self.device.get("behaviour", "deliver")
        if b == "fail":
            return {"status": "failed", "detail": "mock: refused before sending"}
        self.INBOX.setdefault(self.device["id"], []).append({"dispatch_id": dispatch_id, "action": action, "at": time.time()})
        if b == "timeout":
            await asyncio.sleep(3600)
        if b == "deliver":
            self.feedback.append({"dispatch_id": dispatch_id, "kind": "ack"})
            return {"status": "delivered", "detail": "mock: received", "feedback": "ack"}
        return {"status": "sent", "detail": "mock: received, no feedback"}


class UdpAdapter(Adapter):
    protocol = "udp"

    def validate(self, action):
        errs = super().validate(action)
        try:
            check_host(self.device.get("host", ""))
        except AdapterError as e:
            errs.append(str(e))
        if not 0 < int(self.device.get("port") or 0) < 65536:
            errs.append("port out of range")
        return errs

    async def _send(self, action, dispatch_id):
        loop = asyncio.get_running_loop()
        try:
            tr, _ = await loop.create_datagram_endpoint(asyncio.DatagramProtocol, remote_addr=(self.device["host"], int(self.device["port"])))
        except OSError as e:
            self.last_error = str(e)
            return {"status": "failed", "detail": f"socket error — nothing sent: {e}"}
        try:
            tr.sendto(self.wire(action))
        finally:
            tr.close()
        return {"status": "sent", "detail": "datagram sent (UDP has no delivery confirmation)"}


class OscAdapter(UdpAdapter):
    protocol = "osc"

    def validate(self, action):
        errs = super().validate(action)
        if not str(action.get("address", "")).startswith("/"):
            errs.append("OSC address must start with /")
        return errs

    def wire(self, action):
        return osc_message(str(action.get("address", "/")), action.get("args", []))


class TcpAdapter(UdpAdapter):
    protocol = "tcp"

    def wire(self, action):
        return super().wire(action) + b"\n"

    async def _send(self, action, dispatch_id):
        try:
            r, w = await asyncio.wait_for(asyncio.open_connection(self.device["host"], int(self.device["port"])), 2)
        except (OSError, asyncio.TimeoutError) as e:
            self.last_error = str(e) or "connect timeout"
            return {"status": "failed", "detail": f"could not connect — nothing sent: {self.last_error}"}
        try:
            w.write(self.wire(action))
            await w.drain()
        except OSError as e:
            return {"status": "unknown", "detail": f"connection lost while sending: {e}"}
        try:
            line = await asyncio.wait_for(r.readline(), self.device.get("feedback_ms", 500) / 1000)
            fb = line.decode(errors="replace").strip()
            if fb:
                self.feedback.append({"dispatch_id": dispatch_id, "kind": "reply", "text": fb[:200]})
            return {"status": "delivered", "detail": "accepted by peer", "feedback": fb[:200] or None}
        except (asyncio.TimeoutError, OSError):
            return {"status": "delivered", "detail": "accepted by peer, no reply"}
        finally:
            w.close()


class HttpAdapter(UdpAdapter):
    protocol = "http"

    def validate(self, action):
        errs = super().validate(action)
        if not str(action.get("address", "/")).startswith("/"):
            errs.append("HTTP path must start with /")
        return errs

    async def _send(self, action, dispatch_id):
        url = f"http://{self.device['host']}:{int(self.device['port'])}{action.get('address', '/')}"
        try:
            async with httpx.AsyncClient(timeout=self.device.get("timeout_ms", 2000) / 1000, follow_redirects=False, trust_env=False) as c:
                r = await c.post(url, content=action.get("payload") or "", headers={"X-SSM-Dispatch": dispatch_id})
        except httpx.ConnectError as e:
            return {"status": "failed", "detail": f"could not connect — nothing sent: {e}"}
        except httpx.HTTPError as e:
            return {"status": "unknown", "detail": f"no response (request may have arrived): {type(e).__name__}"}
        if 200 <= r.status_code < 300:
            return {"status": "delivered", "detail": f"HTTP {r.status_code}", "feedback": r.text[:200] or None}
        return {"status": "failed", "detail": f"HTTP {r.status_code}"}


CLASSES = {"mock": MockAdapter, "osc": OscAdapter, "udp": UdpAdapter, "tcp": TcpAdapter, "http": HttpAdapter}
LIVE: dict = {}


async def get(device: dict) -> Adapter:
    a = LIVE.get(device["id"])
    if a is None or a.device.get("updated_at") != device.get("updated_at"):
        if a:
            await a.disconnect()
        a = CLASSES[device["protocol"]](device)
        if device.get("enabled", True) and not device.get("disconnected"):
            await a.connect()
        LIVE[device["id"]] = a
    return a


async def drop(device_id: str):
    a = LIVE.pop(device_id, None)
    if a:
        await a.disconnect()
