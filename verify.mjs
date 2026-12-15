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
const { default: register } = await import("./themes/antigravity/index.client.ts");
const themes = [];
const cleanup = register({ addTheme(theme) { themes.push(theme); return () => themes.splice(themes.indexOf(theme), 1); } });
assert.equal(typeof cleanup,"function");
assert.deepEqual(themes.map(t => t.appearance).sort(), ["dark", "light"]);
for (const {composer,colors} of themes) {
  assert.equal(composer.effect, "frost");
  for (const key of ["snow", "ice", "surface", "edge", "rim", "crease"]) assert.match(composer[key], /^#[0-9a-f]{6}$/i);
  for (const color of Object.values(colors)) assert.match(color, /^#[0-9a-f]{6}$/i);
}
cleanup();
assert.equal(themes.length, 0);
console.log("Catalog and Antigravity themes passed");
