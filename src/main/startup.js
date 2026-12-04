/**
 * Cross-platform Launch on Startup helper for Electron (Windows + macOS).
 * Works both for packaged installers (.exe / .app) and cloned source runs (`npm start`).
 */
function buildLoginItemOptions(openAtLogin, context = {}) {
  const isPackaged = Boolean(context.isPackaged);
  const execPath = context.execPath || process.execPath;
  const appRoot = context.appRoot || process.cwd();
  const platform = context.platform || process.platform;

  if (isPackaged) {
    return {
      openAtLogin: Boolean(openAtLogin),
      ...(platform === "darwin" ? { openAsHidden: false } : {}),
    };
  }

  return {
    openAtLogin: Boolean(openAtLogin),
    path: execPath,
    args: [appRoot],
  };
}

function syncLoginItem(app, openAtLogin, appRoot) {
  if (!app || typeof app.setLoginItemSettings !== "function") {
    return { supported: false, openAtLogin: false };
  }
  if (process.platform !== "win32" && process.platform !== "darwin") {
    return { supported: false, openAtLogin: false };
  }
  try {
    const opts = buildLoginItemOptions(openAtLogin, {
      isPackaged: app.isPackaged,
      execPath: process.execPath,
      appRoot,
      platform: process.platform,
    });
    app.setLoginItemSettings(opts);
    return { supported: true, openAtLogin: Boolean(openAtLogin) };
  } catch (err) {
    console.warn("[Collar] Failed to update Launch on Startup:", err.message);
    return { supported: false, openAtLogin: false, error: err.message };
  }
}

function getLoginItemStatus(app, appRoot) {
  if (!app || typeof app.getLoginItemSettings !== "function") {
    return false;
  }
  if (process.platform !== "win32" && process.platform !== "darwin") {
    return false;
  }
  try {
    const query = app.isPackaged
      ? {}
      : { path: process.execPath, args: [appRoot] };
    return Boolean(app.getLoginItemSettings(query).openAtLogin);
  } catch {
    return false;
  }
}

module.exports = {
  buildLoginItemOptions,
  syncLoginItem,
  getLoginItemStatus,
};
