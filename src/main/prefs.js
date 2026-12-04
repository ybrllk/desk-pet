const fs = require("fs");
const path = require("path");

const DEFAULT_PREFS = {
  petName: "Collar",
  themeId: "collar-cat",
  scale: 1.0,
  roamingEnabled: true,
  miniMode: false,
  dnd: false,
  statusPillEnabled: true,
  permissionBubblesEnabled: true,
  openAtLogin: false,
  dockEnabled: true,
  bedStyle: "house", // "house" | "plush" | "castle"
  dockX: null,
  greetingsEnabled: true,
  hydrationIntervalMinutes: 90,
  borderClingEnabled: true,
  bottomOffset: 6,
  sleepAfterMinutes: 5,
  port: 47821,
  lastPosition: null,
};

function readPrefs(filePath) {
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

function writePrefs(filePath, prefs) {
  const merged = { ...DEFAULT_PREFS, ...prefs };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, filePath);
  return merged;
}

module.exports = {
  DEFAULT_PREFS,
  readPrefs,
  writePrefs,
};
