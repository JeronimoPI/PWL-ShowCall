const { contextBridge, ipcRenderer } = require("electron");

const ALLOWED = ["app:info", "keychain:encrypt", "keychain:decrypt", "window:openScript"];

// Only a fixed allowlist is exposed; main validates sender and payload again (defence in depth).
contextBridge.exposeInMainWorld("ssmDesktop", {
  platform: process.platform,
  invoke: (channel, payload) => (ALLOWED.includes(channel) ? ipcRenderer.invoke(channel, payload) : Promise.reject(new Error("ERR_0x1013 unknown channel"))),
});
