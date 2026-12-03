const path = require("path");
const fs = require("fs");
const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  screen,
  ipcMain,
  globalShortcut,
  nativeImage,
  shell,
} = require("electron");

const { CollarStateMachine } = require("./state-machine");
const { CollarServer } = require("./server");
const { readPrefs, writePrefs } = require("./prefs");
const { discoverThemes } = require("./themes");
const {
  getClaudeHookStatus,
  installClaudeHooks,
  uninstallClaudeHooks,
  getAntigravityHookStatus,
  installAntigravityHooks,
  uninstallAntigravityHooks,
} = require("../hooks/installer");

const APP_ROOT = path.resolve(__dirname, "..", "..");
const BUILTIN_THEMES_DIR = path.join(APP_ROOT, "themes");
const PRELOAD_PATH = path.join(APP_ROOT, "src", "preload", "preload.js");

let prefsPath = null;
let userThemesDir = null;
let prefs = null;
let themes = [];
let stateMachine = null;
let server = null;

let petWindow = null;
let bubbleWindow = null;
let settingsWindow = null;
let tray = null;
let pruneTimer = null;
let hotkeysRegistered = false;

function getIconPath(name) {
  return path.join(APP_ROOT, "assets", "icons", name);
}

function getWorkArea() {
  const display = screen.getPrimaryDisplay();
  return display.workArea;
}

function reloadThemes() {
  themes = discoverThemes(BUILTIN_THEMES_DIR, userThemesDir);
  if (!themes.find((t) => t.id === prefs.themeId) && themes.length > 0) {
    prefs.themeId = themes[0].id;
  }
  return themes;
}

function getActiveTheme() {
  return themes.find((t) => t.id === prefs.themeId) || themes[0] || null;
}

function broadcast(channel, payload) {
  for (const win of [petWindow, bubbleWindow, settingsWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function updatePermissionHotkeys() {
  const hasPending = stateMachine.pendingPermissions.size > 0 && !prefs.dnd;
  if (hasPending && !hotkeysRegistered) {
    globalShortcut.register("CommandOrControl+Shift+Y", () => {
      const latest = Array.from(stateMachine.pendingPermissions.values()).at(-1);
      if (latest) resolvePermissionById(latest.id, "allow");
    });
    globalShortcut.register("CommandOrControl+Shift+N", () => {
      const latest = Array.from(stateMachine.pendingPermissions.values()).at(-1);
      if (latest) resolvePermissionById(latest.id, "deny");
    });
    hotkeysRegistered = true;
  } else if (!hasPending && hotkeysRegistered) {
    globalShortcut.unregister("CommandOrControl+Shift+Y");
    globalShortcut.unregister("CommandOrControl+Shift+N");
    hotkeysRegistered = false;
  }
}

function resolvePermissionById(id, decision) {
  if (server && server.resolvePermission(id, decision)) {
    syncBubbleWindow();
    return true;
  }
  // Demo permission fallback (not backed by a live hook HTTP waiter)
  if (stateMachine.resolvePendingPermission(id)) {
    if (decision === "allow") {
      stateMachine.ingestEvent({
        agent: "claude-code",
        sessionId: "demo",
        event: "PreToolUse",
        toolName: "Bash",
        detail: "Approved demo command",
      });
      setTimeout(() => {
        stateMachine.ingestEvent({
          agent: "claude-code",
          sessionId: "demo",
          event: "Stop",
          detail: "Demo complete!",
        });
      }, 2400);
    }
    syncBubbleWindow();
    return true;
  }
  return false;
}

function syncBubbleWindow() {
  const pending = prefs.dnd ? [] : Array.from(stateMachine.pendingPermissions.values());
  updatePermissionHotkeys();

  if (bubbleWindow && !bubbleWindow.isDestroyed()) {
    bubbleWindow.webContents.send("collar:permissions-changed", pending);
    if (pending.length === 0) {
      bubbleWindow.hide();
    } else {
      const wa = getWorkArea();
      const width = 348;
      const height = Math.min(440, 12 + pending.length * 142);
      bubbleWindow.setBounds({
        x: wa.x + wa.width - width - 16,
        y: wa.y + wa.height - height - 16,
        width,
        height,
      });
      bubbleWindow.showInactive();
    }
  }
}

function computePetWindowDimensions() {
  const theme = getActiveTheme();
  const base =
    prefs.miniMode && !stateMachine.getSnapshot().isAgentBusy
      ? theme?.miniSize || 124
      : theme?.defaultSize || 168;
  const petSize = Math.round(base * (prefs.scale || 1.0));
  const winW = Math.max(288, petSize + 112);
  const padTop = 58;
  const winH = petSize + padTop;
  return { petSize, winW, winH, padTop };
}

function createPetWindow() {
  const wa = getWorkArea();
  const { petSize, winW, winH, padTop } = computePetWindowDimensions();
  const catX = prefs.lastPosition ? prefs.lastPosition.x : wa.width - petSize - 80;
  const catY = prefs.lastPosition
    ? prefs.lastPosition.y
    : wa.height - petSize + (prefs.bottomOffset ?? 6);
  const initX = Math.round(wa.x + catX - (winW - petSize) / 2);
  const initY = Math.round(wa.y + catY - padTop);

  petWindow = new BrowserWindow({
    x: initX,
    y: initY,
    width: winW,
    height: winH,
    transparent: true,
    frame: false,
    thickFrame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    focusable: false,
    backgroundColor: "#00000000",
    icon: getIconPath(process.platform === "win32" ? "icon.ico" : "icon.png"),
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform === "darwin") {
    petWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    petWindow.setAlwaysOnTop(true, "floating");
  } else {
    petWindow.setAlwaysOnTop(true, "pop-up-menu");
  }

  petWindow.setIgnoreMouseEvents(true, { forward: true });
  petWindow.loadFile(path.join(APP_ROOT, "src", "renderer", "pet.html"));

  petWindow.on("closed", () => {
    petWindow = null;
  });
}

function createBubbleWindow() {
  const wa = getWorkArea();
  bubbleWindow = new BrowserWindow({
    x: wa.x + wa.width - 364,
    y: wa.y + wa.height - 170,
    width: 348,
    height: 156,
    transparent: true,
    frame: false,
    thickFrame: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    hasShadow: false,
    show: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform === "darwin") {
    bubbleWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  bubbleWindow.loadFile(path.join(APP_ROOT, "src", "renderer", "bubble.html"));
  bubbleWindow.on("closed", () => {
    bubbleWindow = null;
  });
}

function openSettingsWindow() {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show();
    settingsWindow.focus();
    return;
  }

  settingsWindow = new BrowserWindow({
    width: 680,
    height: 620,
    minWidth: 520,
    minHeight: 480,
    title: `${prefs.petName} — Settings`,
    backgroundColor: "#14161f",
    icon: getIconPath(process.platform === "win32" ? "icon.ico" : "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  settingsWindow.loadFile(path.join(APP_ROOT, "src", "renderer", "settings.html"));
  settingsWindow.on("closed", () => {
    settingsWindow = null;
  });
}

function buildContextMenu() {
  const ccStatus = getClaudeHookStatus();
  const agyStatus = getAntigravityHookStatus();

  return Menu.buildFromTemplate([
    { label: `${prefs.petName} (port ${server ? server.port : prefs.port})`, enabled: false },
    { type: "separator" },
    {
      label: "Settings & State Tester...",
      click: () => openSettingsWindow(),
    },
    {
      label: "Pet / Blep!",
      click: () => {
        if (petWindow && !petWindow.isDestroyed()) {
          petWindow.webContents.send("collar:pet-command", { type: "pet" });
        }
      },
    },
    {
      label: "Drop from Top",
      click: () => {
        if (petWindow && !petWindow.isDestroyed()) {
          petWindow.webContents.send("collar:pet-command", { type: "drop" });
        }
      },
    },
    { type: "separator" },
    {
      label: "Roaming Enabled",
      type: "checkbox",
      checked: prefs.roamingEnabled,
      click: (item) => applyPrefsPatch({ roamingEnabled: item.checked }),
    },
    {
      label: "Mini Edge-Peek Mode",
      type: "checkbox",
      checked: prefs.miniMode,
      click: (item) => applyPrefsPatch({ miniMode: item.checked }),
    },
    {
      label: "Do Not Disturb (Sleep)",
      type: "checkbox",
      checked: prefs.dnd,
      click: (item) => applyPrefsPatch({ dnd: item.checked }),
    },
    { type: "separator" },
    {
      label: "AI Coding Hooks",
      submenu: [
        {
          label: `Claude Code Hooks (${ccStatus.installed ? "Installed" : "Off"})`,
          type: "checkbox",
          checked: ccStatus.installed,
          click: () => {
            if (ccStatus.installed) uninstallClaudeHooks();
            else installClaudeHooks();
            refreshTrayMenu();
          },
        },
        {
          label: `Antigravity Hooks (${agyStatus.installed ? "Installed" : "Off"})`,
          type: "checkbox",
          checked: agyStatus.installed,
          click: () => {
            if (agyStatus.installed) uninstallAntigravityHooks();
            else installAntigravityHooks();
            refreshTrayMenu();
          },
        },
      ],
    },
    { type: "separator" },
    {
      label: `Quit ${prefs.petName}`,
      click: () => app.quit(),
    },
  ]);
}

function refreshTrayMenu() {
  if (!tray) return;
  // Defer menu rebuild slightly so Windows finishes closing the current tray menu first
  setImmediate(() => {
    if (!tray) return;
    tray.setToolTip(`${prefs.petName} — Desktop Pet`);
    tray.setContextMenu(buildContextMenu());
  });
}

function createTray() {
  const icon = nativeImage.createFromPath(getIconPath("tray.png"));
  tray = new Tray(icon.resize({ width: 20, height: 20 }));
  tray.setToolTip(`${prefs.petName} — Desktop Pet`);
  tray.setContextMenu(buildContextMenu());
  tray.on("double-click", () => openSettingsWindow());
}

function applyPrefsPatch(patch) {
  prefs = writePrefs(prefsPath, { ...prefs, ...patch });
  stateMachine.setDnd(prefs.dnd);
  stateMachine.setMiniMode(prefs.miniMode);
  reloadThemes();
  refreshTrayMenu();
  syncBubbleWindow();
  broadcast("collar:prefs-changed", {
    prefs,
    theme: getActiveTheme(),
    themes,
  });
  return { prefs, theme: getActiveTheme(), themes };
}

function registerIpc() {
  ipcMain.handle("collar:get-bootstrap", () => ({
    prefs,
    theme: getActiveTheme(),
    themes,
    snapshot: stateMachine.getSnapshot(),
    workArea: getWorkArea(),
    port: server ? server.port : prefs.port,
    hooks: {
      claude: getClaudeHookStatus(),
      antigravity: getAntigravityHookStatus(),
    },
  }));

  ipcMain.on("collar:set-ignore-mouse", (_event, { ignore, forward }) => {
    if (petWindow && !petWindow.isDestroyed()) {
      petWindow.setIgnoreMouseEvents(Boolean(ignore), { forward: forward !== false });
    }
  });

  ipcMain.on("collar:set-pet-bounds", (_event, bounds) => {
    if (petWindow && !petWindow.isDestroyed() && bounds) {
      petWindow.setBounds({
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.max(100, Math.round(bounds.width)),
        height: Math.max(100, Math.round(bounds.height)),
      });
    }
  });

  ipcMain.on("collar:open-context-menu", () => {
    if (petWindow && !petWindow.isDestroyed()) {
      const menu = buildContextMenu();
      if (process.platform === "darwin") {
        menu.popup({ window: petWindow });
      } else {
        menu.popup();
      }
    }
  });

  ipcMain.on("collar:save-position", (_event, pos) => {
    if (pos && typeof pos.x === "number" && typeof pos.y === "number") {
      prefs = writePrefs(prefsPath, { ...prefs, lastPosition: { x: Math.round(pos.x), y: Math.round(pos.y) } });
    }
  });

  ipcMain.handle("collar:toggle-mini-mode", () => applyPrefsPatch({ miniMode: !prefs.miniMode }));

  ipcMain.handle("collar:update-prefs", (_event, patch) => applyPrefsPatch(patch));

  ipcMain.handle("collar:set-preview-state", (_event, state) => {
    stateMachine.setManualPreview(state || null, state ? 0 : 0);
    return stateMachine.getSnapshot();
  });

  ipcMain.handle("collar:get-hook-statuses", () => ({
    claude: getClaudeHookStatus(),
    antigravity: getAntigravityHookStatus(),
  }));

  ipcMain.handle("collar:toggle-hook", (_event, { agent, enable }) => {
    let result;
    if (agent === "claude") {
      result = enable ? installClaudeHooks() : uninstallClaudeHooks();
    } else if (agent === "antigravity") {
      result = enable ? installAntigravityHooks() : uninstallAntigravityHooks();
    } else {
      return { ok: false, error: "Unknown agent" };
    }
    refreshTrayMenu();
    return {
      ...result,
      hooks: {
        claude: getClaudeHookStatus(),
        antigravity: getAntigravityHookStatus(),
      },
    };
  });

  ipcMain.handle("collar:open-themes-folder", () => {
    fs.mkdirSync(userThemesDir, { recursive: true });
    shell.openPath(userThemesDir);
    return userThemesDir;
  });

  ipcMain.handle("collar:trigger-demo-permission", () => {
    const id = `demo-${Date.now()}`;
    stateMachine.addPendingPermission({
      id,
      agent: "claude-code",
      sessionId: "demo",
      toolName: "Bash",
      summary: "npm test -- --reporter=spec",
      cwd: APP_ROOT,
    });
    syncBubbleWindow();
    return { ok: true, id };
  });

  ipcMain.handle("collar:resolve-permission", (_event, { id, decision }) => {
    return { ok: resolvePermissionById(id, decision) };
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    openSettingsWindow();
  });

  app.whenReady().then(async () => {
    prefsPath = path.join(app.getPath("userData"), "collar-prefs.json");
    userThemesDir = path.join(app.getPath("userData"), "themes");
    fs.mkdirSync(userThemesDir, { recursive: true });

    prefs = readPrefs(prefsPath);
    reloadThemes();

    stateMachine = new CollarStateMachine();
    stateMachine.setDnd(prefs.dnd);
    stateMachine.setMiniMode(prefs.miniMode);
    stateMachine.on("change", (snap) => {
      broadcast("collar:snapshot", snap);
    });

    server = new CollarServer({
      port: prefs.port,
      stateMachine,
      getPrefs: () => prefs,
      onPermissionRequest: () => syncBubbleWindow(),
      onPermissionResolved: () => syncBubbleWindow(),
    });

    try {
      await server.start();
    } catch (err) {
      console.warn(`[Collar] Port ${prefs.port} busy, falling back to ephemeral port:`, err.message);
      server.port = 0;
      await server.start();
    }

    registerIpc();
    createPetWindow();
    createBubbleWindow();
    createTray();

    screen.on("display-metrics-changed", () => {
      const wa = getWorkArea();
      if (petWindow && !petWindow.isDestroyed()) {
        petWindow.webContents.send("collar:display-metrics", wa);
      }
      syncBubbleWindow();
    });

    pruneTimer = setInterval(() => stateMachine.prune(), 1000);
  });

  app.on("before-quit", async () => {
    if (pruneTimer) clearInterval(pruneTimer);
    globalShortcut.unregisterAll();
    if (server) await server.stop();
  });

  app.on("window-all-closed", (e) => {
    // Keep alive in system tray
    e.preventDefault();
  });
}
