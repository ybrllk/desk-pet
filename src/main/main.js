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
  powerMonitor,
  shell,
} = require("electron");

const { CollarStateMachine } = require("./state-machine");
const { CollarServer } = require("./server");
const { CollarGreetings } = require("./greetings");
const { syncLoginItem, getLoginItemStatus } = require("./startup");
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
const DOCK_WIDTH = 216;
const DOCK_HEIGHT = 104;

let prefsPath = null;
let userThemesDir = null;
let prefs = null;
let themes = [];
let stateMachine = null;
let server = null;
let greetings = null;

let petWindow = null;
let dockWindow = null;
let bubbleWindow = null;
let settingsWindow = null;
let tray = null;
let pruneTimer = null;
let greetingTimer = null;
let hotkeysRegistered = false;
let sleepingInBed = false;
let prevAgentState = "idle";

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
  for (const win of [petWindow, dockWindow, bubbleWindow, settingsWindow]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send(channel, payload);
    }
  }
}

function sendPetCommand(cmd) {
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.webContents.send("collar:pet-command", cmd);
  }
}

function dispatchGreeting(payload) {
  if (!payload || !petWindow || petWindow.isDestroyed()) return;
  petWindow.webContents.send("collar:greeting", payload);
}

function getDockPosition() {
  const wa = getWorkArea();
  const minX = wa.x + 8;
  const maxX = Math.max(minX, wa.x + wa.width - DOCK_WIDTH - 8);
  const rawX = typeof prefs.dockX === "number" ? prefs.dockX : wa.x + 24;
  const x = Math.round(Math.max(minX, Math.min(maxX, rawX)));
  const y = Math.round(wa.y + wa.height - DOCK_HEIGHT + 4);
  return { x, y, width: DOCK_WIDTH, height: DOCK_HEIGHT };
}

function syncDockWindow() {
  if (!dockWindow || dockWindow.isDestroyed()) return;
  if (!prefs.dockEnabled) {
    dockWindow.hide();
    return;
  }
  dockWindow.setBounds(getDockPosition());
  dockWindow.showInactive();
  if (petWindow && !petWindow.isDestroyed()) {
    petWindow.moveTop();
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
  const winW = Math.max(300, petSize + 124);
  const padTop = 60;
  const padBottom = 60;
  const winH = petSize + padTop + padBottom;
  return { petSize, winW, winH, padTop, padBottom };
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

function createDockWindow() {
  const pos = getDockPosition();
  dockWindow = new BrowserWindow({
    x: pos.x,
    y: pos.y,
    width: pos.width,
    height: pos.height,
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
    show: Boolean(prefs.dockEnabled),
    backgroundColor: "#00000000",
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (process.platform === "darwin") {
    dockWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    dockWindow.setAlwaysOnTop(true, "floating");
  } else {
    dockWindow.setAlwaysOnTop(true, "pop-up-menu");
  }

  dockWindow.loadFile(path.join(APP_ROOT, "src", "renderer", "dock.html"));
  dockWindow.on("closed", () => {
    dockWindow = null;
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
    width: 740,
    height: 690,
    minWidth: 540,
    minHeight: 520,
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

function triggerDockAction(action, offsetX = 42) {
  const wa = getWorkArea();
  const dockPos = getDockPosition();
  const targetCenterX = dockPos.x - wa.x + offsetX;
  sendPetCommand({ type: "dock-action", action, targetCenterX });
}

function buildContextMenu() {
  const ccStatus = getClaudeHookStatus();
  const agyStatus = getAntigravityHookStatus();

  return Menu.buildFromTemplate([
    { label: `${prefs.petName} (port ${server ? server.port : prefs.port})`, enabled: false },
    { type: "separator" },
    {
      label: "Settings & Animation Tester...",
      click: () => openSettingsWindow(),
    },
    {
      label: "Pet / Blep!",
      click: () => sendPetCommand({ type: "pet" }),
    },
    {
      label: "Care & Cozy Corner",
      submenu: [
        {
          label: sleepingInBed ? "Wake Up from Bed" : "Send to Bed (Sleep)",
          click: () => triggerDockAction("toggle-sleep", 42),
        },
        {
          label: "Feed Kibble",
          click: () => triggerDockAction("feed", 116),
        },
        {
          label: "Give Water",
          click: () => triggerDockAction("water", 172),
        },
        { type: "separator" },
        {
          label: "Show Cozy Corner Dock",
          type: "checkbox",
          checked: prefs.dockEnabled,
          click: (item) => applyPrefsPatch({ dockEnabled: item.checked }),
        },
      ],
    },
    {
      label: "Hang on Screen Border",
      submenu: [
        { label: "Hang from Top Edge", click: () => sendPetCommand({ type: "hang", edge: "top" }) },
        { label: "Peek from Left Edge", click: () => sendPetCommand({ type: "hang", edge: "left" }) },
        { label: "Peek from Right Edge", click: () => sendPetCommand({ type: "hang", edge: "right" }) },
        { type: "separator" },
        { label: "Drop Back to Taskbar", click: () => sendPetCommand({ type: "drop" }) },
      ],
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
      label: "Do Not Disturb (Silent)",
      type: "checkbox",
      checked: prefs.dnd,
      click: (item) => applyPrefsPatch({ dnd: item.checked }),
    },
    {
      label: "Launch on Startup",
      type: "checkbox",
      checked: prefs.openAtLogin,
      click: (item) => applyPrefsPatch({ openAtLogin: item.checked }),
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
  const prevOpenAtLogin = prefs.openAtLogin;
  prefs = writePrefs(prefsPath, { ...prefs, ...patch });

  if (typeof patch.openAtLogin === "boolean" && patch.openAtLogin !== prevOpenAtLogin) {
    syncLoginItem(app, prefs.openAtLogin, APP_ROOT);
  }

  stateMachine.setDnd(prefs.dnd);
  stateMachine.setMiniMode(prefs.miniMode);
  reloadThemes();
  syncDockWindow();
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
    sleepingInBed,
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

  ipcMain.on("collar:sleeping-in-bed", (_event, isSleeping) => {
    sleepingInBed = Boolean(isSleeping);
    broadcast("collar:dock-state", { sleeping: sleepingInBed });
    refreshTrayMenu();
  });

  ipcMain.on("collar:dock-action", (_event, payload) => {
    if (!payload) return;
    triggerDockAction(payload.action, payload.offsetX ?? 42);
  });

  ipcMain.on("collar:move-dock-x", (_event, rawX) => {
    if (typeof rawX !== "number" || !Number.isFinite(rawX)) return;
    const wa = getWorkArea();
    const minX = wa.x + 8;
    const maxX = Math.max(minX, wa.x + wa.width - DOCK_WIDTH - 8);
    const clamped = Math.round(Math.max(minX, Math.min(maxX, rawX)));
    prefs = writePrefs(prefsPath, { ...prefs, dockX: clamped });
    if (dockWindow && !dockWindow.isDestroyed()) {
      dockWindow.setBounds(getDockPosition());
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
      prefs = writePrefs(prefsPath, {
        ...prefs,
        lastPosition: { x: Math.round(pos.x), y: Math.round(pos.y) },
      });
    }
  });

  ipcMain.handle("collar:toggle-mini-mode", () => applyPrefsPatch({ miniMode: !prefs.miniMode }));
  ipcMain.handle("collar:update-prefs", (_event, patch) => applyPrefsPatch(patch));

  ipcMain.handle("collar:set-preview-state", (_event, state) => {
    stateMachine.setManualPreview(state || null, 0);
    return stateMachine.getSnapshot();
  });

  ipcMain.handle("collar:send-pet-command", (_event, cmd) => {
    if (cmd && cmd.type === "dock-action") {
      triggerDockAction(cmd.action, cmd.offsetX ?? 42);
    } else if (cmd) {
      sendPetCommand(cmd);
    }
    return { ok: true };
  });

  ipcMain.handle("collar:trigger-greeting", (_event, kind) => {
    let payload;
    if (kind === "morning") payload = greetings.getLaunchGreeting();
    else if (kind === "welcome") payload = greetings.getWelcomeBackGreeting();
    else if (kind === "uptime") {
      payload = {
        text: "You've been up for 5 hours — good job! Take a stretch!",
        icon: "sun",
        style: "warm",
        pose: "stretch",
        durationMs: 5500,
      };
    } else if (kind === "hydrate") {
      payload = {
        text: "Stay hydrated! Take a sip of water!",
        icon: "water",
        style: "water",
        durationMs: 5000,
      };
    } else {
      payload = greetings.getTaskCompleteCheer();
    }
    dispatchGreeting(payload);
    return payload;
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
    // Sync persisted openAtLogin with actual OS login-item state if supported
    const actualLogin = getLoginItemStatus(app, APP_ROOT);
    if (prefs.openAtLogin && !actualLogin) {
      syncLoginItem(app, true, APP_ROOT);
    }

    reloadThemes();
    greetings = new CollarGreetings();

    stateMachine = new CollarStateMachine();
    stateMachine.setDnd(prefs.dnd);
    stateMachine.setMiniMode(prefs.miniMode);
    stateMachine.on("change", (snap) => {
      broadcast("collar:snapshot", snap);
      if (
        prefs.greetingsEnabled &&
        !prefs.dnd &&
        prevAgentState !== "happy" &&
        snap.state === "happy" &&
        !snap.isManualPreview
      ) {
        dispatchGreeting(greetings.getTaskCompleteCheer());
      }
      prevAgentState = snap.state;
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
    createDockWindow();
    createPetWindow();
    createBubbleWindow();
    createTray();

    // Launch greeting shortly after pet finishes rendering
    setTimeout(() => {
      if (prefs.greetingsEnabled && !prefs.dnd) {
        dispatchGreeting(greetings.getLaunchGreeting());
      }
    }, 1200);

    powerMonitor.on("resume", () => {
      if (prefs.greetingsEnabled && !prefs.dnd) {
        setTimeout(() => dispatchGreeting(greetings.getWelcomeBackGreeting()), 1500);
      }
    });

    screen.on("display-metrics-changed", () => {
      const wa = getWorkArea();
      if (petWindow && !petWindow.isDestroyed()) {
        petWindow.webContents.send("collar:display-metrics", wa);
      }
      syncDockWindow();
      syncBubbleWindow();
    });

    pruneTimer = setInterval(() => stateMachine.prune(), 1000);
    greetingTimer = setInterval(() => {
      const snap = stateMachine.getSnapshot();
      const due = greetings.tick({
        enabled: prefs.greetingsEnabled,
        dnd: prefs.dnd,
        isAgentBusy: snap.isAgentBusy,
        hydrationIntervalMinutes: prefs.hydrationIntervalMinutes,
      });
      if (due) dispatchGreeting(due);
    }, 30000);
  });

  app.on("before-quit", async () => {
    if (pruneTimer) clearInterval(pruneTimer);
    if (greetingTimer) clearInterval(greetingTimer);
    globalShortcut.unregisterAll();
    if (server) await server.stop();
  });

  app.on("window-all-closed", (e) => {
    e.preventDefault();
  });
}
