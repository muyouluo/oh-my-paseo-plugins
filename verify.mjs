import fs from "node:fs";
import assert from "node:assert/strict";
import { citation, projectHistory } from "./themes/t3code/client/history.ts";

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
  if (entry.path.startsWith("themes/")) {
    assert.equal(manifest.media.length, 2);
    for (const image of manifest.media) {
      fs.accessSync(new URL(entry.path + "/" + image, import.meta.url));
    }
    const palette = entry.id === "t3code" ? "client/palettes.ts" : "index.client.ts";
    const { default: register } = await import(`./${entry.path}/${palette}`);
    verifyThemes(register);
  }
}

assert(ids.has("antigravity"));
assert(ids.has("t3code"));

function verifyThemes(register) {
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
    for (const key of [
      "background",
      "foreground",
      "raised",
      "control",
      "border",
      "mutedForeground",
      "ring",
    ]) {
      assert.ok(theme.colors[key], `Missing ${id} theme color: ${key}`);
    }
    for (const color of Object.values(theme.colors)) assert.match(color, /^#[0-9a-f]{6}$/i);
  }
  assert.equal(themes.size, 2);
  cleanup();
  assert.equal(themes.size, 0);
}

function verifyReview() {
  const edit = {
    type: "tool_call",
    callId: "a",
    name: "edit",
    status: "completed",
    detail: {
      type: "edit",
      filePath: "src/main.ts",
      unifiedDiff: "--- a\n+++ b\n@@ -4,2 +6,3 @@\n keep\n-old\n+new\n+more\n@@ -20 +24 @@\n-x\n+y",
    },
  };
  const entries = [
    { type: "user_message", text: "First" },
    { ...edit, status: "running" },
    edit,
    { type: "user_message", text: "Second" },
    { ...edit, callId: "b", status: "failed" },
    {
      ...edit,
      callId: "c",
      detail: { type: "edit", filePath: "b", oldString: "a", newString: "b" },
    },
  ].map((item, seqStart) => ({ item, seqStart }));
  const turns = projectHistory({ entries });
  assert.deepEqual(
    turns.map((t) => [t.prompt, t.steps.length]),
    [
      ["First", 1],
      ["Second", 2],
    ],
  );
  const [step] = turns[0].steps;
  assert.deepEqual(
    step.lines.map((l) => l.line),
    [undefined, 6, 5, 7, 8, undefined, 20, 24],
  );
  assert.equal(citation(step.label, step.lines[2]), "src/main.ts:5（修改前）\n> old");
  assert.equal(citation(step.label, step.lines[3]), "src/main.ts:7\n> new");
  assert.equal(turns[1].steps[0].lines, undefined);
  assert.equal(citation("b", turns[1].steps[1].lines[1]), "b\n> b");
}

verifyReview();
console.log("Catalog, themes and review passed");
