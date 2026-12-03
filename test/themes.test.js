const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path");
const { discoverThemes } = require("../src/main/themes");

test("discovers built-in collar-cat and retro-pixel themes with all sprite files present", () => {
  const themesDir = path.resolve(__dirname, "..", "themes");
  const themes = discoverThemes(themesDir, null);
  const ids = themes.map((t) => t.id);

  assert.ok(ids.includes("collar-cat"), "expected collar-cat theme");
  assert.ok(ids.includes("retro-pixel"), "expected retro-pixel theme");

  const collarTheme = themes.find((t) => t.id === "collar-cat");
  const expectedStates = [
    "idle", "walk", "drag", "falling", "sleep", "happy",
    "grooming", "thinking", "typing", "juggling", "alert", "error", "mini",
  ];

  for (const state of expectedStates) {
    assert.ok(collarTheme.states[state], `missing state ${state}`);
    assert.ok(collarTheme.states[state].frames.length > 0, `no frames for ${state}`);
    for (const frame of collarTheme.states[state].frames) {
      assert.equal(frame.exists, true, `missing sprite file ${frame.abs}`);
    }
  }
});
