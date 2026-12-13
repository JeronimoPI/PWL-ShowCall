// Strict, typed IPC boundary (spec 02): renderer has no Node access; only these channels exist.
const path = require("path");

const MAX = 64 * 1024;

const isStr = (v, max = MAX) => typeof v === "string" && v.length <= max;
const isUuid = (v) => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v);

const CHANNELS = {
  "app:info": { validate: (p) => p === undefined || p === null },
  "keychain:encrypt": { validate: (p) => p && isStr(p.key, 128) && /^[\w.-]+$/.test(p.key) && isStr(p.secret, 4096) },
  "keychain:decrypt": { validate: (p) => p && isStr(p.key, 128) && isStr(p.blob, 16384) },
  "window:openScript": { validate: (p) => p && isUuid(p.productionId) && isUuid(p.scriptId) },
};

class IpcError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

// file:// URL -> absolute path for the given platform (Windows: drive letters, UNC hosts, backslashes).
function fileUrlToPath(u, platform) {
  const pathname = decodeURIComponent(u.pathname);
  if (pathname.includes("\0")) return null;
  if (platform !== "win32") return u.hostname ? null : pathname;
  if (u.hostname) return `\\\\${u.hostname}${pathname.replace(/\//g, "\\")}`;
  if (!/^\/[A-Za-z]:/.test(pathname)) return null;
  return pathname.slice(1).replace(/\//g, "\\");
}

// Only the app's own screens (files inside uiRoot) may call desktop channels. Path-based, not text-prefix based.
function trustedSender(frameUrl, uiRoot, platform = process.platform) {
  if (typeof frameUrl !== "string" || typeof uiRoot !== "string") return false;
  try {
    const u = new URL(frameUrl);
    if (u.protocol !== "file:") return false;
    const p = platform === "win32" ? path.win32 : path.posix;
    const file = fileUrlToPath(u, platform);
    if (!file || !p.isAbsolute(file)) return false;
    const fold = (x) => (platform === "win32" ? p.resolve(x).toLowerCase() : p.resolve(x));
    const rel = p.relative(fold(uiRoot), fold(file));
    return rel !== "" && !rel.startsWith("..") && !p.isAbsolute(rel);
  } catch { return false; }
}

// Returns an async handler that rejects unknown senders and invalid payloads before calling impl.
function guard(channel, impl, uiRoot) {
  const spec = CHANNELS[channel];
  if (!spec) throw new IpcError("ERR_0x1013", `unknown channel ${channel}`);
  return async (event, payload) => {
    const url = event?.senderFrame?.url;
    if (!trustedSender(url, uiRoot)) throw new IpcError("ERR_0x1014", "untrusted sender");
    if (!spec.validate(payload)) throw new IpcError("ERR_0x1015", `invalid payload for ${channel}`);
    return impl(payload, event);
  };
}

module.exports = { CHANNELS, guard, trustedSender, IpcError };
