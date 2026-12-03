const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  installClaudeHooks,
  uninstallClaudeHooks,
  getClaudeHookStatus,
  installAntigravityHooks,
  uninstallAntigravityHooks,
  getAntigravityHookStatus,
} = require("../src/hooks/installer");

test("Claude Code installer backs up existing settings, uses valid matcher schema, and preserves user hooks on uninstall", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "collar-cc-test-"));
  const settingsPath = path.join(dir, "settings.json");

  fs.writeFileSync(
    settingsPath,
    JSON.stringify({
      theme: "dark",
      hooks: {
        PreToolUse: [{ matcher: "", hooks: [{ type: "command", command: "echo user-hook" }] }],
      },
    }),
    "utf8"
  );

  const install1 = installClaudeHooks({ settingsPath });
  assert.equal(install1.installed, true);
  assert.ok(install1.backupPath && fs.existsSync(install1.backupPath));
  assert.equal(getClaudeHookStatus({ settingsPath }).installed, true);

  // Re-install must not duplicate Collar entries and must avoid non-standard keys
  installClaudeHooks({ settingsPath });
  const afterSecond = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  assert.equal(afterSecond.hooks.PreToolUse.length, 2);
  assert.equal(afterSecond.hooks.PreToolUse[1].matcher, "");
  assert.equal(afterSecond.hooks.PreToolUse[1]._collarMarker, undefined);
  assert.equal(afterSecond.theme, "dark");

  // Uninstall removes only Collar hooks and preserves user hook
  uninstallClaudeHooks({ settingsPath });
  assert.equal(getClaudeHookStatus({ settingsPath }).installed, false);
  const afterUninstall = JSON.parse(fs.readFileSync(settingsPath, "utf8"));
  assert.equal(afterUninstall.hooks.PreToolUse.length, 1);
  assert.equal(afterUninstall.hooks.PreToolUse[0].hooks[0].command, "echo user-hook");
  assert.equal(afterUninstall.theme, "dark");
});

test("Antigravity installer writes collar group in hooks.json schema and uninstalls cleanly", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "collar-agy-test-"));
  const hooksPath = path.join(dir, "hooks.json");

  assert.equal(getAntigravityHookStatus({ hooksPath }).installed, false);

  const res = installAntigravityHooks({ hooksPath });
  assert.equal(res.installed, true);
  assert.equal(getAntigravityHookStatus({ hooksPath }).installed, true);

  const parsed = JSON.parse(fs.readFileSync(hooksPath, "utf8"));
  assert.ok(parsed.collar, "expected top-level collar group");
  assert.equal(parsed.collar.PreInvocation[0].type, "command");
  assert.equal(parsed.collar.PostToolUse[0].matcher, "*");
  assert.ok(Array.isArray(parsed.collar.PostToolUse[0].hooks));
  assert.equal(parsed.collar.PostInvocation[0].type, "command");
  assert.equal(parsed.collar.Stop[0].type, "command");
  assert.equal(parsed.collar.PreToolUse, undefined);

  uninstallAntigravityHooks({ hooksPath });
  assert.equal(getAntigravityHookStatus({ hooksPath }).installed, false);
  const afterUninstall = JSON.parse(fs.readFileSync(hooksPath, "utf8"));
  assert.equal(afterUninstall.collar, undefined);
});
