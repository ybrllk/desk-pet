const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const { discoverThemes } = require("../src/main/themes");

test("discovers built-in collar-cat and retro-pixel themes with all 21 states and 5 furniture PNGs present", () => {
  const rootDir = path.resolve(__dirname, "..");
  const themesDir = path.join(rootDir, "themes");
  const themes = discoverThemes(themesDir, null);
  const ids = themes.map((t) => t.id);

  assert.ok(ids.includes("collar-cat"), "expected collar-cat theme");
  assert.ok(ids.includes("retro-pixel"), "expected retro-pixel theme");

  const collarTheme = themes.find((t) => t.id === "collar-cat");
  const expectedStates = [
    "idle", "walk", "drag", "falling", "sleep", "happy",
    "grooming", "thinking", "typing", "juggling", "alert", "error", "mini",
    "eat", "drink", "hang-top", "hang-side", "stretch", "loaf", "belly-rub", "box-sit",
  ];

  for (const state of expectedStates) {
    assert.ok(collarTheme.states[state], `missing state ${state}`);
    assert.ok(collarTheme.states[state].frames.length > 0, `no frames for ${state}`);
    for (const frame of collarTheme.states[state].frames) {
      assert.equal(frame.exists, true, `missing sprite file ${frame.abs}`);
    }
  }

  for (const prop of ["bed-house.png", "bed-plush.png", "bed-castle.png", "bowl-food.png", "bowl-water.png"]) {
    const p = path.join(rootDir, "assets", "furniture", prop);
    assert.equal(fs.existsSync(p), true, `missing furniture asset ${p}`);
  }
});
