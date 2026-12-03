const fs = require("fs");
const os = require("os");
const path = require("path");
const childProcess = require("child_process");

const CLAUDE_EVENTS = [
  "SessionStart",
  "SessionEnd",
  "UserPromptSubmit",
  "PreToolUse",
  "PostToolUse",
  "SubagentStart",
  "SubagentStop",
  "PermissionRequest",
  "Notification",
  "Stop",
];

const ANTIGRAVITY_EVENTS = [
  "PreInvocation",
  "PostToolUse",
  "PostInvocation",
  "Stop",
];

const ANTIGRAVITY_GROUP_ID = "collar";

function resolveUnpackedHookPath(filename) {
  const raw = path.join(__dirname, filename);
  return raw.replace(/app\.asar([\\/])/, "app.asar.unpacked$1");
}

function resolveNodeBin(explicitNodeBin) {
  if (explicitNodeBin) return explicitNodeBin;
  try {
    const cmd = process.platform === "win32" ? "where.exe" : "which";
    const out = childProcess.execFileSync(cmd, ["node"], {
      encoding: "utf8",
      timeout: 1500,
      windowsHide: true,
    });
    const first = out
      .split(/\r?\n/)
      .map((s) => s.trim())
      .find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    // Fall back to common paths or bare "node"
  }
  if (process.platform === "win32") {
    const winDefault = path.join(process.env.ProgramFiles || "C:\\Program Files", "nodejs", "node.exe");
    if (fs.existsSync(winDefault)) return winDefault;
  }
  return "node";
}

function quoteArg(value) {
  return `"${String(value).replace(/"/g, '\\"')}"`;
}

function readJsonSafe(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, "utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function writeJsonAtomicWithBackup(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  let backupPath = null;
  if (fs.existsSync(filePath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    backupPath = `${filePath}.collar-backup-${stamp}.json`;
    fs.copyFileSync(filePath, backupPath);
  }
  const tmpPath = `${filePath}.collar-tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, filePath);
  return backupPath;
}

function isCollarHookEntry(entry, scriptName) {
  if (!entry || typeof entry !== "object") return false;
  if (typeof entry.command === "string" && entry.command.includes(scriptName)) return true;
  if (Array.isArray(entry.hooks)) {
    return entry.hooks.some(
      (h) => h && typeof h.command === "string" && h.command.includes(scriptName)
    );
  }
  return false;
}

function defaultClaudeSettingsPath() {
  return path.join(os.homedir(), ".claude", "settings.json");
}

function defaultAntigravityHooksPath() {
  return path.join(os.homedir(), ".gemini", "config", "hooks.json");
}

function getClaudeHookStatus(options = {}) {
  const settingsPath = options.settingsPath || defaultClaudeSettingsPath();
  if (!fs.existsSync(settingsPath)) {
    return { installed: false, settingsPath, eventCount: 0 };
  }
  try {
    const json = readJsonSafe(settingsPath);
    const hooks = json.hooks || {};
    let count = 0;
    for (const ev of CLAUDE_EVENTS) {
      if (
        Array.isArray(hooks[ev]) &&
        hooks[ev].some((entry) => isCollarHookEntry(entry, "claude-hook.js"))
      ) {
        count++;
      }
    }
    return {
      installed: count === CLAUDE_EVENTS.length,
      partial: count > 0 && count < CLAUDE_EVENTS.length,
      settingsPath,
      eventCount: count,
    };
  } catch (err) {
    return { installed: false, settingsPath, eventCount: 0, error: err.message };
  }
}

function installClaudeHooks(options = {}) {
  const settingsPath = options.settingsPath || defaultClaudeSettingsPath();
  const nodeBin = resolveNodeBin(options.nodeBin);
  const hookScript = options.hookScript || resolveUnpackedHookPath("claude-hook.js");
  const json = readJsonSafe(settingsPath);

  if (!json.hooks || typeof json.hooks !== "object") {
    json.hooks = {};
  }

  for (const ev of CLAUDE_EVENTS) {
    const existing = Array.isArray(json.hooks[ev]) ? json.hooks[ev] : [];
    const cleaned = existing.filter((entry) => !isCollarHookEntry(entry, "claude-hook.js"));
    cleaned.push({
      matcher: "",
      hooks: [
        {
          type: "command",
          command: `${quoteArg(nodeBin)} ${quoteArg(hookScript)} ${ev}`,
          timeout: ev === "PermissionRequest" ? 130 : 5,
        },
      ],
    });
    json.hooks[ev] = cleaned;
  }

  const backupPath = writeJsonAtomicWithBackup(settingsPath, json);
  return { ok: true, installed: true, settingsPath, backupPath, events: CLAUDE_EVENTS };
}

function uninstallClaudeHooks(options = {}) {
  const settingsPath = options.settingsPath || defaultClaudeSettingsPath();
  if (!fs.existsSync(settingsPath)) {
    return { ok: true, installed: false, settingsPath, backupPath: null };
  }
  const json = readJsonSafe(settingsPath);
  if (json.hooks && typeof json.hooks === "object") {
    for (const ev of Object.keys(json.hooks)) {
      if (!Array.isArray(json.hooks[ev])) continue;
      json.hooks[ev] = json.hooks[ev].filter(
        (entry) => !isCollarHookEntry(entry, "claude-hook.js")
      );
      if (json.hooks[ev].length === 0) delete json.hooks[ev];
    }
  }
  const backupPath = writeJsonAtomicWithBackup(settingsPath, json);
  return { ok: true, installed: false, settingsPath, backupPath };
}

function getAntigravityHookStatus(options = {}) {
  const hooksPath = options.hooksPath || defaultAntigravityHooksPath();
  if (!fs.existsSync(hooksPath)) {
    return { installed: false, hooksPath, eventCount: 0 };
  }
  try {
    const json = readJsonSafe(hooksPath);
    const group = json[ANTIGRAVITY_GROUP_ID];
    if (!group || typeof group !== "object" || Array.isArray(group)) {
      return { installed: false, hooksPath, eventCount: 0 };
    }
    let count = 0;
    for (const ev of ANTIGRAVITY_EVENTS) {
      if (
        Array.isArray(group[ev]) &&
        group[ev].some((entry) => isCollarHookEntry(entry, "antigravity-hook.js"))
      ) {
        count++;
      }
    }
    return {
      installed: count === ANTIGRAVITY_EVENTS.length,
      partial: count > 0 && count < ANTIGRAVITY_EVENTS.length,
      hooksPath,
      eventCount: count,
    };
  } catch (err) {
    return { installed: false, hooksPath, eventCount: 0, error: err.message };
  }
}

function installAntigravityHooks(options = {}) {
  const hooksPath = options.hooksPath || defaultAntigravityHooksPath();
  const nodeBin = resolveNodeBin(options.nodeBin);
  const hookScript = options.hookScript || resolveUnpackedHookPath("antigravity-hook.js");
  const json = readJsonSafe(hooksPath);

  // Clean up legacy mistaken "hooks" entries if any existed from v0.1.0
  if (json.hooks && typeof json.hooks === "object") {
    for (const ev of Object.keys(json.hooks)) {
      if (!Array.isArray(json.hooks[ev])) continue;
      json.hooks[ev] = json.hooks[ev].filter(
        (entry) => !isCollarHookEntry(entry, "antigravity-hook.js")
      );
      if (json.hooks[ev].length === 0) delete json.hooks[ev];
    }
    if (Object.keys(json.hooks).length === 0) delete json.hooks;
  }

  const cmdFor = (ev) => `${quoteArg(nodeBin)} ${quoteArg(hookScript)} ${ev}`;
  json[ANTIGRAVITY_GROUP_ID] = {
    PreInvocation: [{ type: "command", command: cmdFor("PreInvocation"), timeout: 10 }],
    PostToolUse: [
      {
        matcher: "*",
        hooks: [{ type: "command", command: cmdFor("PostToolUse"), timeout: 10 }],
      },
    ],
    PostInvocation: [{ type: "command", command: cmdFor("PostInvocation"), timeout: 10 }],
    Stop: [{ type: "command", command: cmdFor("Stop"), timeout: 10 }],
  };

  const backupPath = writeJsonAtomicWithBackup(hooksPath, json);
  return { ok: true, installed: true, hooksPath, backupPath, events: ANTIGRAVITY_EVENTS };
}

function uninstallAntigravityHooks(options = {}) {
  const hooksPath = options.hooksPath || defaultAntigravityHooksPath();
  if (!fs.existsSync(hooksPath)) {
    return { ok: true, installed: false, hooksPath, backupPath: null };
  }
  const json = readJsonSafe(hooksPath);
  if (json[ANTIGRAVITY_GROUP_ID]) {
    delete json[ANTIGRAVITY_GROUP_ID];
  }
  if (json.hooks && typeof json.hooks === "object") {
    for (const ev of Object.keys(json.hooks)) {
      if (!Array.isArray(json.hooks[ev])) continue;
      json.hooks[ev] = json.hooks[ev].filter(
        (entry) => !isCollarHookEntry(entry, "antigravity-hook.js")
      );
      if (json.hooks[ev].length === 0) delete json.hooks[ev];
    }
    if (Object.keys(json.hooks).length === 0) delete json.hooks;
  }
  const backupPath = writeJsonAtomicWithBackup(hooksPath, json);
  return { ok: true, installed: false, hooksPath, backupPath };
}

module.exports = {
  CLAUDE_EVENTS,
  ANTIGRAVITY_EVENTS,
  defaultClaudeSettingsPath,
  defaultAntigravityHooksPath,
  resolveNodeBin,
  getClaudeHookStatus,
  installClaudeHooks,
  uninstallClaudeHooks,
  getAntigravityHookStatus,
  installAntigravityHooks,
  uninstallAntigravityHooks,
};
