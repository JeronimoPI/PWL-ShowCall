const { app, BrowserWindow, screen, ipcMain, safeStorage, shell, session } = require("electron");
const { spawn } = require("child_process");
const http = require("http");
const path = require("path");
const fs = require("fs");
const { guard } = require("./ipc");
const { fitToDisplays } = require("./windowing");

const HOST_PORT = process.env.SSM_HOST_PORT || "8765";
const UI_ROOT = path.join(__dirname, "ui");
const SMOKE = process.argv.includes("--smoke");
const blocked = [];
let host;

if (process.env.SSM_USER_DATA) app.setPath("userData", process.env.SSM_USER_DATA);
const STATE = () => path.join(app.getPath("userData"), "windows.json");

function startHost() {
  const dataDir = path.join(app.getPath("userData"), "data");
  const env = { ...process.env, STORE: "sqlite", DATA_DIR: dataDir, OWNER_ACCESS: "loopback", CORS_ORIGINS: "null,file://" };
  // Dev/smoke: SSM_HOST_CMD="python /path/backend/server.py"; release: PyInstaller binary in resources/host.
  const [cmd, ...args] = process.env.SSM_HOST_CMD
    ? process.env.SSM_HOST_CMD.split(" ")
    : [path.join(process.resourcesPath, "host", process.platform === "win32" ? "ssm-host.exe" : "ssm-host")];
  // LAN mode (gate 2): SSM_LAN_BIND=<interface IP> serves tablets over TLS on SSM_LAN_PORT; loopback stays the owner's port.
  if (process.env.SSM_LAN_BIND) env.UI_DIR = path.join(__dirname, "ui").replace("app.asar", "app.asar.unpacked");
  const lan = process.env.SSM_LAN_BIND ? ["--bind", process.env.SSM_LAN_BIND, "--port", process.env.SSM_LAN_PORT || "8443", "--local-port", HOST_PORT] : ["--port", HOST_PORT];
  host = spawn(cmd, [...args, ...lan], { env, stdio: SMOKE ? "inherit" : "ignore" });
}

const waitForHost = (tries = 60) => new Promise((resolve, reject) => {
  const attempt = (n) => http.get(`http://127.0.0.1:${HOST_PORT}/api/`, (r) => { r.resume(); resolve(); })
    .on("error", () => (n <= 0 ? reject(new Error("ERR_0x1016 host did not start")) : setTimeout(() => attempt(n - 1), 500)));
  attempt(tries);
});

const loadState = () => { try { return JSON.parse(fs.readFileSync(STATE(), "utf8")); } catch { return {}; } };
const saveState = (s) => fs.writeFileSync(STATE(), JSON.stringify(s));
const fit = (b) => fitToDisplays(b, screen.getAllDisplays(), screen.getPrimaryDisplay());

function createWindow(key = "main", hash = "/") {
  const bounds = fit(loadState()[key] || { x: 80, y: 60, width: 1600, height: 1000 });
  const win = new BrowserWindow({ ...bounds, backgroundColor: "#0B0C10", title: "PWL Show Script Manager", show: true,
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true } });
  win.loadFile(path.join(UI_ROOT, "index.html"), { hash });
  const persist = () => { const s = loadState(); s[key] = win.getBounds(); saveState(s); };
  win.on("moved", persist);
  win.on("resized", persist);
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("file://")) e.preventDefault(); });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("file://")) return { action: "allow", overrideBrowserWindowOptions: { backgroundColor: "#0B0C10", webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true } } };
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  return win;
}

function lockDownSession() {
  const s = session.defaultSession;
  s.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  // Offline guarantee: only the bundled UI and the loopback host may be reached.
  s.webRequest.onBeforeRequest((d, cb) => {
    const ok = /^(file|data|blob|devtools|chrome-extension):/.test(d.url) || d.url.startsWith(`http://127.0.0.1:${HOST_PORT}/`);
    if (!ok) blocked.push(d.url);
    cb({ cancel: !ok });
  });
}

function registerIpc() {
  const h = (ch, impl) => ipcMain.handle(ch, guard(ch, impl, UI_ROOT));
  h("app:info", () => ({ version: app.getVersion(), platform: process.platform, arch: process.arch, store: "sqlite", keychain: safeStorage.isEncryptionAvailable() }));
  h("keychain:encrypt", ({ secret }) => {
    if (!safeStorage.isEncryptionAvailable()) throw new Error("ERR_0x1012 OS keychain unavailable");
    return safeStorage.encryptString(secret).toString("base64");
  });
  h("keychain:decrypt", ({ blob }) => safeStorage.decryptString(Buffer.from(blob, "base64")));
  h("window:openScript", ({ productionId, scriptId }) => { createWindow(`script-${scriptId}`, `/p/${productionId}/s/${scriptId}?solo=1`); return true; });
}

async function smoke(win) {
  const out = process.env.SSM_SMOKE_OUT || path.join(app.getPath("userData"), "smoke");
  fs.mkdirSync(out, { recursive: true });
  const js = (code) => win.webContents.executeJavaScript(code, true);
  const waitFor = async (sel, ms = 20000) => {
    for (let t = 0; t < ms; t += 250) { if (await js(`!!document.querySelector('${sel}')`)) return true; await new Promise((r) => setTimeout(r, 250)); }
    throw new Error(`smoke: ${sel} not found`);
  };
  const result = { platform: process.platform, arch: process.arch, steps: [] };
  try {
    await waitFor('[data-testid="production-list"]');
    result.steps.push("library");
    await new Promise((r) => setTimeout(r, 800));
    fs.writeFileSync(path.join(out, "01-library.png"), (await win.webContents.capturePage()).toPNG());
    await js(`document.querySelector('button[data-testid^="open-production-"]').click()`);
    await waitFor('[data-testid^="mark-pill-"]');
    result.steps.push("workspace");
    result.pills = await js(`document.querySelectorAll('[data-testid^="mark-pill-"]').length`);
    result.ipc = await js("window.ssmDesktop.invoke('app:info')");
    result.ipcRejected = await js("window.ssmDesktop.invoke('fs:read', '/etc/passwd').then(() => false, () => true)");
    result.nodeIsolated = await js("typeof require === 'undefined' && typeof process === 'undefined'");
    await new Promise((r) => setTimeout(r, 1500));
    fs.writeFileSync(path.join(out, "02-workspace.png"), (await win.webContents.capturePage()).toPNG());
    result.blocked = blocked;
    result.ok = result.pills > 0 && !!result.ipc?.platform && result.ipcRejected && result.nodeIsolated && blocked.length === 0;
  } catch (e) { result.error = String(e); result.ok = false; }
  fs.writeFileSync(path.join(out, "smoke.json"), JSON.stringify(result, null, 1));
  app.exit(result.ok ? 0 : 1);
}

app.whenReady().then(async () => {
  lockDownSession();
  registerIpc();
  startHost();
  await waitForHost();
  const win = createWindow();
  if (SMOKE) win.webContents.once("did-finish-load", () => smoke(win));
  screen.on("display-removed", () => BrowserWindow.getAllWindows().forEach((w) => w.setBounds(fit(w.getBounds()))));
  screen.on("display-metrics-changed", () => BrowserWindow.getAllWindows().forEach((w) => w.setBounds(fit(w.getBounds()))));
}).catch((e) => { console.error(e); app.exit(2); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("quit", () => host?.kill());
