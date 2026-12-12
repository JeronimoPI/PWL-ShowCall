const { contextBridge, ipcRenderer } = require("electron");

// Project keys are protected by the OS keychain (macOS Keychain / Windows DPAPI) via safeStorage.
contextBridge.exposeInMainWorld("ssmDesktop", {
  platform: process.platform,
  keychain: {
    encrypt: (text) => ipcRenderer.invoke("keychain:encrypt", text),
    decrypt: (b64) => ipcRenderer.invoke("keychain:decrypt", b64),
  },
});
