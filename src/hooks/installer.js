const fs = require("fs");
const os = require("os");
const path = require("path");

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

const CLAUDE_MARKER = "collar-claude-hook";
const ANTIGRAVITY_MARKER = "collar-antigravity-hook";

function resolveUnpackedHookPath(filename) {
  const raw = path.join(__dirname, filename);
  return raw.replace(/app\.asar([\\/])/, "app.asar.unpacked$1");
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

function isCollarHookEntry(entry, marker, scriptName) {
  if (!entry || typeof entry !== "object") return false;
  if (entry._collarMarker === marker) return true;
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
        hooks[ev].some((entry) => isCollarHookEntry(entry, CLAUDE_MARKER, "claude-hook.js"))
      ) {
        count++;
      }
    }
    return { installed: count === CLAUDE_EVENTS.length, partial: count > 0 && count < CLAUDE_EVENTS.length, settingsPath, eventCount: count };
  } catch (err) {
    return { installed: false, settingsPath, eventCount: 0, error: err.message };
  }
}

function installClaudeHooks(options = {}) {
  const settingsPath = options.settingsPath || defaultClaudeSettingsPath();
  const nodeBin = options.nodeBin || "node";
  const hookScript = options.hookScript || resolveUnpackedHookPath("claude-hook.js");
  const json = readJsonSafe(settingsPath);

  if (!json.hooks || typeof json.hooks !== "object") {
    json.hooks = {};
  }

  for (const ev of CLAUDE_EVENTS) {
    const existing = Array.isArray(json.hooks[ev]) ? json.hooks[ev] : [];
    const cleaned = existing.filter((entry) => !isCollarHookEntry(entry, CLAUDE_MARKER, "claude-hook.js"));
    cleaned.push({
      _collarMarker: CLAUDE_MARKER,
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
        (entry) => !isCollarHookEntry(entry, CLAUDE_MARKER, "claude-hook.js")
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
    const hooks = json.hooks || json;
    let count = 0;
    for (const ev of ANTIGRAVITY_EVENTS) {
      if (
        Array.isArray(hooks[ev]) &&
        hooks[ev].some((entry) =>
          isCollarHookEntry(entry, ANTIGRAVITY_MARKER, "antigravity-hook.js")
        )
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
  const nodeBin = options.nodeBin || "node";
  const hookScript = options.hookScript || resolveUnpackedHookPath("antigravity-hook.js");
  const json = readJsonSafe(hooksPath);

  if (!json.hooks || typeof json.hooks !== "object") {
    json.hooks = {};
  }

  for (const ev of ANTIGRAVITY_EVENTS) {
    const existing = Array.isArray(json.hooks[ev]) ? json.hooks[ev] : [];
    const cleaned = existing.filter(
      (entry) => !isCollarHookEntry(entry, ANTIGRAVITY_MARKER, "antigravity-hook.js")
    );
    cleaned.push({
      _collarMarker: ANTIGRAVITY_MARKER,
      hooks: [
        {
          type: "command",
          command: `${quoteArg(nodeBin)} ${quoteArg(hookScript)} ${ev}`,
          timeout: 5,
        },
      ],
    });
    json.hooks[ev] = cleaned;
  }

  const backupPath = writeJsonAtomicWithBackup(hooksPath, json);
  return { ok: true, installed: true, hooksPath, backupPath, events: ANTIGRAVITY_EVENTS };
}

function uninstallAntigravityHooks(options = {}) {
  const hooksPath = options.hooksPath || defaultAntigravityHooksPath();
  if (!fs.existsSync(hooksPath)) {
    return { ok: true, installed: false, hooksPath, backupPath: null };
  }
  const json = readJsonSafe(hooksPath);
  if (json.hooks && typeof json.hooks === "object") {
    for (const ev of Object.keys(json.hooks)) {
      if (!Array.isArray(json.hooks[ev])) continue;
      json.hooks[ev] = json.hooks[ev].filter(
        (entry) => !isCollarHookEntry(entry, ANTIGRAVITY_MARKER, "antigravity-hook.js")
      );
      if (json.hooks[ev].length === 0) delete json.hooks[ev];
    }
  }
  const backupPath = writeJsonAtomicWithBackup(hooksPath, json);
  return { ok: true, installed: false, hooksPath, backupPath };
}

module.exports = {
  CLAUDE_EVENTS,
  ANTIGRAVITY_EVENTS,
  defaultClaudeSettingsPath,
  defaultAntigravityHooksPath,
  getClaudeHookStatus,
  installClaudeHooks,
  uninstallClaudeHooks,
  getAntigravityHookStatus,
  installAntigravityHooks,
  uninstallAntigravityHooks,
};
