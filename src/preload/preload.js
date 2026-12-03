const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("collarAPI", {
  // Initial bootstrap & state
  getBootstrap: () => ipcRenderer.invoke("collar:get-bootstrap"),
  setIgnoreMouseEvents: (ignore, forward = true) =>
    ipcRenderer.send("collar:set-ignore-mouse", { ignore, forward }),
  setPetBounds: (bounds) => ipcRenderer.send("collar:set-pet-bounds", bounds),
  openContextMenu: () => ipcRenderer.send("collar:open-context-menu"),
  savePosition: (pos) => ipcRenderer.send("collar:save-position", pos),
  toggleMiniMode: () => ipcRenderer.invoke("collar:toggle-mini-mode"),

  // Settings & Themes
  updatePrefs: (patch) => ipcRenderer.invoke("collar:update-prefs", patch),
  setPreviewState: (state) => ipcRenderer.invoke("collar:set-preview-state", state),
  toggleHook: (agent, enable) => ipcRenderer.invoke("collar:toggle-hook", { agent, enable }),
  getHookStatuses: () => ipcRenderer.invoke("collar:get-hook-statuses"),
  openThemesFolder: () => ipcRenderer.invoke("collar:open-themes-folder"),
  triggerDemoPermission: () => ipcRenderer.invoke("collar:trigger-demo-permission"),

  // Permission bubbles
  resolvePermission: (id, decision) =>
    ipcRenderer.invoke("collar:resolve-permission", { id, decision }),

  // Push listeners from main process
  onSnapshot: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("collar:snapshot", fn);
    return () => ipcRenderer.removeListener("collar:snapshot", fn);
  },
  onPrefsChanged: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("collar:prefs-changed", fn);
    return () => ipcRenderer.removeListener("collar:prefs-changed", fn);
  },
  onPermissionsChanged: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("collar:permissions-changed", fn);
    return () => ipcRenderer.removeListener("collar:permissions-changed", fn);
  },
  onDisplayMetrics: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("collar:display-metrics", fn);
    return () => ipcRenderer.removeListener("collar:display-metrics", fn);
  },
  onPetCommand: (cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on("collar:pet-command", fn);
    return () => ipcRenderer.removeListener("collar:pet-command", fn);
  },
});
