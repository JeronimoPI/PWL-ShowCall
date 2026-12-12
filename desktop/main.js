const { app, BrowserWindow, screen, ipcMain, safeStorage, shell } = require("electron");
const { spawn } = require("child_process");
const path = require("path");
const fs = require("fs");

const STATE = path.join(app.getPath("userData"), "windows.json");
const HOST_PORT = process.env.SSM_HOST_PORT || "8765";
let host;

function startHost() {
  // Bundled host (PyInstaller build of backend/) — see docs/adr/0001-stack.md (B-01: local store).
  const bin = path.join(process.resourcesPath, "host", process.platform === "win32" ? "ssm-host.exe" : "ssm-host");
  if (!fs.existsSync(bin)) return;
  host = spawn(bin, ["--port", HOST_PORT], { env: { ...process.env, DATA_DIR: path.join(app.getPath("userData"), "data") }, stdio: "ignore" });
}

const loadState = () => { try { return JSON.parse(fs.readFileSync(STATE, "utf8")); } catch { return {}; } };
const saveState = (s) => fs.writeFileSync(STATE, JSON.stringify(s));

// Keep a window visible: if its saved display is gone (monitor unplugged), move it to the primary display.
function fitToDisplays(b) {
  const visible = screen.getAllDisplays().some((d) => {
    const a = d.workArea;
    return b.x < a.x + a.width - 50 && b.x + b.width > a.x + 50 && b.y < a.y + a.height - 50 && b.y + b.height > a.y;
  });
  if (visible) return b;
  const a = screen.getPrimaryDisplay().workArea;
  return { x: a.x + 40, y: a.y + 40, width: Math.min(b.width, a.width - 80), height: Math.min(b.height, a.height - 80) };
}

function createWindow(key = "main", route = "/") {
  const state = loadState();
  const bounds = fitToDisplays(state[key] || { x: 80, y: 60, width: 1600, height: 1000 });
  const win = new BrowserWindow({ ...bounds, backgroundColor: "#0B0C10", title: "PWL Show Script Manager",
    webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, sandbox: true } });
  win.loadFile(path.join(__dirname, "ui", "index.html"), { hash: route });
  const persist = () => { const s = loadState(); s[key] = win.getBounds(); saveState(s); };
  win.on("moved", persist);
  win.on("resized", persist);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http")) { shell.openExternal(url); return { action: "deny" }; }
    return { action: "allow", overrideBrowserWindowOptions: { backgroundColor: "#0B0C10" } };
  });
  return win;
}

const recover = () => BrowserWindow.getAllWindows().forEach((w) => w.setBounds(fitToDisplays(w.getBounds())));

ipcMain.handle("keychain:encrypt", (_e, text) => safeStorage.encryptString(text).toString("base64"));
ipcMain.handle("keychain:decrypt", (_e, b64) => safeStorage.decryptString(Buffer.from(b64, "base64")));

app.whenReady().then(() => {
  startHost();
  createWindow();
  screen.on("display-removed", recover);
  screen.on("display-metrics-changed", recover);
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("quit", () => host?.kill());
