const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

function loadThemesFromDir(baseDir, source = "builtin") {
  if (!baseDir || !fs.existsSync(baseDir)) return [];
  const entries = fs.readdirSync(baseDir, { withFileTypes: true });
  const themes = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const themeDir = path.join(baseDir, entry.name);
    const manifestPath = path.join(themeDir, "theme.json");
    if (!fs.existsSync(manifestPath)) continue;

    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      const id = manifest.id || entry.name;
      const resolvedStates = {};

      for (const [stateName, spec] of Object.entries(manifest.states || {})) {
        const frames = (spec.frames || []).map((rel) => {
          const abs = path.join(themeDir, rel);
          return {
            rel,
            abs,
            url: pathToFileURL(abs).href,
            exists: fs.existsSync(abs),
          };
        });
        resolvedStates[stateName] = {
          ...spec,
          frames,
        };
      }

      themes.push({
        id,
        name: manifest.name || id,
        author: manifest.author || "unknown",
        version: manifest.version || "1.0.0",
        description: manifest.description || "",
        renderMode: manifest.renderMode || "sprites",
        defaultSize: manifest.defaultSize || 168,
        miniSize: manifest.miniSize || 124,
        pixelated: manifest.pixelated !== false,
        palette: manifest.palette || null,
        source,
        dir: themeDir,
        states: resolvedStates,
      });
    } catch (err) {
      console.warn(`[Collar] Skipping invalid theme at ${manifestPath}:`, err.message);
    }
  }

  return themes;
}

function discoverThemes(builtinDir, userDir) {
  const byId = new Map();
  for (const theme of loadThemesFromDir(builtinDir, "builtin")) {
    byId.set(theme.id, theme);
  }
  for (const theme of loadThemesFromDir(userDir, "user")) {
    byId.set(theme.id, theme);
  }
  return Array.from(byId.values());
}

module.exports = {
  loadThemesFromDir,
  discoverThemes,
};
