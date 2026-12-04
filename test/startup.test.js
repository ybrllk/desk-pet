const test = require("node:test");
const assert = require("node:assert/strict");
const { buildLoginItemOptions } = require("../src/main/startup");

test("builds packaged login item options without dev args", () => {
  const opts = buildLoginItemOptions(true, {
    isPackaged: true,
    platform: "win32",
    execPath: "C:\\Program Files\\Collar\\Collar.exe",
    appRoot: "C:\\Program Files\\Collar",
  });
  assert.deepEqual(opts, { openAtLogin: true });
});

test("builds dev login item options pointing electron.exe at appRoot", () => {
  const opts = buildLoginItemOptions(true, {
    isPackaged: false,
    platform: "win32",
    execPath: "C:\\desk-pet\\node_modules\\electron\\dist\\electron.exe",
    appRoot: "C:\\desk-pet",
  });
  assert.equal(opts.openAtLogin, true);
  assert.equal(opts.path, "C:\\desk-pet\\node_modules\\electron\\dist\\electron.exe");
  assert.deepEqual(opts.args, ["C:\\desk-pet"]);
});
