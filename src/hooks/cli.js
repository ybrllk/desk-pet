#!/usr/bin/env node
const {
  installClaudeHooks,
  uninstallClaudeHooks,
  installAntigravityHooks,
  uninstallAntigravityHooks,
} = require("./installer");

const [action, target] = process.argv.slice(2);

if (!["install", "uninstall"].includes(action) || !["claude", "antigravity"].includes(target)) {
  console.error("Usage: node src/hooks/cli.js <install|uninstall> <claude|antigravity>");
  process.exit(1);
}

const fn =
  target === "claude"
    ? action === "install"
      ? installClaudeHooks
      : uninstallClaudeHooks
    : action === "install"
      ? installAntigravityHooks
      : uninstallAntigravityHooks;

const res = fn();
console.log(JSON.stringify(res, null, 2));
