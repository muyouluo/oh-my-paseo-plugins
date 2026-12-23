import fs from "node:fs";
import assert from "node:assert/strict";

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url), "utf8"));
const { version, plugins } = read("catalog.json");
assert.equal(version, 1);
const ids = new Set();
for (const entry of plugins) {
  assert.match(entry.path, /^[a-z0-9-]+\/[a-z0-9-]+$/);
  assert(!ids.has(entry.id));
  ids.add(entry.id);
  const manifest = read(entry.path + "/paseo-plugin.json");
  assert.equal(manifest.id, entry.id);
  assert.equal(manifest.name, entry.name);
  assert(entry.summary && entry.summaryZh);
  if (entry.preview) {
    assert.match(entry.preview, /^[a-z0-9-]+\.(png|gif|webp)$/);
    fs.accessSync(new URL(entry.path + "/" + entry.preview, import.meta.url));
  }
}

const folder = new URL("./themes/antigravity/", import.meta.url);
const manifest = read(new URL("paseo-plugin.json", folder));
assert.equal(manifest.id, "antigravity");
assert.equal(manifest.media.length, 2);
for (const image of manifest.media) fs.accessSync(new URL(image, folder));

const { default: register } = await import("./themes/antigravity/index.client.ts");
const themes = new Map();
const cleanup = register({
  addTheme(theme) {
    assert(!themes.has(theme.id));
    themes.set(theme.id, theme);
    return () => assert(themes.delete(theme.id));
  },
});

for (const id of ["light", "dark"]) {
  const theme = themes.get(id);
  assert.equal(theme.appearance, id);
  // Paseo ignores unknown theme fields and logs a warning for each registration.
  assert.deepEqual(Object.keys(theme).sort(), ["appearance", "colors", "id", "name"]);
  for (const key of ["background", "foreground", "raised", "control", "border", "mutedForeground", "ring"]) {
    assert.ok(theme.colors[key], `Missing ${id} theme color: ${key}`);
  }
  for (const color of Object.values(theme.colors)) assert.match(color, /^#[0-9a-f]{6}$/i);
}
assert.equal(themes.size, 2);
cleanup();
assert.equal(themes.size, 0);
console.log("Catalog and Antigravity themes passed");
