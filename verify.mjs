import "./verify-scroll.mjs";
import "./verify-archive.mjs";
import "./verify-colors.mjs";
import "./verify-appearance.mjs";
import "./verify-review.mjs";
import "./verify-switcher.mjs";
import { choices, groupFor, groups, knownSymbol, suggestedSymbol, symbolNames } from "./themes/t3code/client/symbols.ts";
import { colorSample, darkSurface, projectArtwork } from "./themes/t3code/client/artwork.ts";
import { projectRows, entryKey, groupByHost, stickyHosts, taskRows, workspaceRows } from "./themes/t3code/client/entries.ts";
import { applyModel, discovering, availableModels } from "./themes/t3code/client/models.ts";
import {
  archiveDestination,
  newestCreated,
  directoryKey,
  displayTitle,
  sharedDirectories,
  flip,
} from "./themes/t3code/client/navigation.ts";
import { namedRequest, titleKey } from "./themes/t3code/shared/naming.ts";
import fs from "node:fs";
import assert from "node:assert/strict";
import { focusedAgent, reviewTarget, appendQuote, undoQuote } from "./themes/t3code/client/session.ts";
import {
  activity,
  activityTime,
  archiveBlockedReason,
  needsAttention,
  workspaceApproval,
} from "./themes/t3code/client/status.ts";
import { citation, partner, projectHistory } from "./themes/t3code/client/history.ts";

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
    const themeIds = entry.id === "t3code" ? ["dark", "light"] : ["light", "dark"];
    assert.deepEqual(manifest.media, themeIds.map((id) => id + ".png"));
    for (const image of [...manifest.media, ...(manifest.translations?.["zh-CN"]?.media ?? [])]) {
      fs.accessSync(new URL(entry.path + "/" + image, import.meta.url));
    }
    const palette = entry.id === "t3code" ? "client/palettes.ts" : "index.client.ts";
    const { default: register } = await import(`./${entry.path}/${palette}`);
    verifyThemes(register, themeIds);
  }
}

assert(ids.has("antigravity"));
assert(ids.has("t3code"));

function verifyThemes(register, themeIds) {
  const themes = new Map();
  const cleanup = register({
    addTheme(theme) {
      assert(!themes.has(theme.id));
      themes.set(theme.id, theme);
      return () => assert(themes.delete(theme.id));
    },
  });

  for (const id of themeIds) {
    const theme = themes.get(id);
    assert.equal(theme.appearance, id === "light" ? "light" : "dark");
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
  assert.equal(themes.size, themeIds.length);
  assert.equal(new Set([...themes.values()].map((theme) => theme.name)).size, themeIds.length);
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
  const [step] = turns[0].changes;
  assert.deepEqual(
    step.lines.map((l) => l.line),
    [undefined, 6, 5, 7, 8, undefined, 20, 24],
  );
  assert.equal(citation(step.label, step.lines[2]), "src/main.ts:5（修改前）\n> old");
  assert.equal(citation(step.label, step.lines[3]), "src/main.ts:7\n> new");
  assert.equal(turns[1].changes.length, 1);
  assert.equal(citation("b", turns[1].changes[0].lines[1]), "b\n> b");
  function tool(seqStart, turnId, detail) {
    return {
      seqStart,
      turnId,
      item: { ...edit, detail: { type: "edit", filePath: "alpha.txt", ...detail } },
    };
  }
  const large = projectHistory({
    entries: [
      tool(0, "large", { oldString: "old\n".repeat(300), newString: "new\n".repeat(300) }),
      tool(1, "large", {
        unifiedDiff: "@@ -1,300 +1,300 @@\n" + "-old\n".repeat(300) + "+new\n".repeat(300),
      }),
      tool(2, "large", { unifiedDiff: "@@\n+x\n...[2 more files omitted]" }),
    ],
  })[0].changes;
  for (const change of large.slice(0, 2)) {
    assert.deepEqual([change.added, change.removed, change.lines.length], [300, 300, 300]);
    assert.equal(change.clipped, true);
    assert.equal(change.incomplete, false);
  }
  assert.equal(large[2].incomplete, true);
  const multi = [
    "diff --git a/alpha.txt b/alpha.txt",
    "--- a/alpha.txt",
    "+++ b/alpha.txt",
    "@@ -1 +1 @@",
    "-old",
    "+new",
    "",
    "diff --git a/beta.txt b/beta.txt",
    "--- a/beta.txt",
    "+++ b/beta.txt",
    "@@ -7 +7 @@",
    "-small",
    "+large",
  ].join("\n");
  const [first, second] = projectHistory({
    epoch: "one",
    entries: [
      { seqStart: 0, turnId: "A", item: { type: "user_message", text: "initial" } },
      tool(1, "A", { unifiedDiff: multi }),
      { seqStart: 2, turnId: "A", item: { type: "user_message", text: "steer" } },
      { seqStart: 3, turnId: "B", item: { type: "user_message", text: "follow" } },
      tool(4, "B", { newString: "abc\ndef\n", filePath: "new.ts" }),
      tool(5, "A", { unifiedDiff: "@@\n-x\n+y", filePath: "late.ts" }),
    ],
  });
  assert.equal(first.steps.length, 2);
  assert.deepEqual(
    first.changes.map((f) => f.label),
    ["alpha.txt", "beta.txt", "late.ts"],
  );
  assert.equal(first.changes[1].lines.length, 3);
  assert.equal(citation(first.changes[1].label, first.changes[1].lines[2]), "beta.txt:7\n> large");
  assert.equal(citation("late.ts", first.changes[2].lines.at(-1)), "late.ts\n> y");
  assert.equal(second.changes[0].lines.length, 2);
  assert.notEqual(first.changes[0].id, second.changes[0].id);
  const [extra] = projectHistory({
    entries: [
      tool(1, "A", {
        unifiedDiff:
          "diff --git a/old file.ts b/new file.ts\n--- a/old file.ts\n+++ b/new file.ts\n@@ -1 +3 @@\n-before\n+after",
      }),
      tool(2, "A", { oldString: "gone" }),
      tool(3, "A", { newString: "x".repeat(3500) }),
      tool(4, "A", { unifiedDiff: "@@ -1 +1 @@\n--- old\n+++ new" }),
    ],
  });
  assert.equal(
    citation(extra.changes[0].label, extra.changes[0].lines[1]),
    "old file.ts:1（修改前）\n> before",
  );
  assert.equal(
    citation(extra.changes[0].label, extra.changes[0].lines[2]),
    "new file.ts:3\n> after",
  );
  assert.equal(extra.changes[1].lines[0].kind, "remove");
  assert.match(citation("long", extra.changes[2].lines[0]), /已截断/);
  assert.equal(extra.changes[3].lines[2].text, "++ new");
  const plain = projectHistory({
    entries: [
      tool(1, "F", {
        unifiedDiff:
          "--- a/one\n+++ b/one\n@@ -1 +1 @@\n-a\n+b\n--- a/two\n+++ b/two\n@@ -8 +9 @@\n-x\n+y",
      }),
    ],
  });
  assert.deepEqual(
    plain[0].changes.map((f) => [f.label, f.added, f.removed]),
    [
      ["one", 1, 1],
      ["two", 1, 1],
    ],
  );
  const filesFor = (unifiedDiff) =>
    projectHistory({ entries: [tool(1, "F", { unifiedDiff })] })[0].changes;
  const [created] = filesFor(
    "diff --git a/new.ts b/new.ts\n--- /dev/null\n+++ b/new.ts\n+foo\n+bar",
  );
  assert.equal(created.added, 2);
  assert.equal(citation(created.label, created.lines[1]), "new.ts:2\n> bar");
  const [han] = filesFor(
    '--- "a/src/\\344\\270\\255.ts"\n+++ "b/src/\\344\\270\\255.ts"\n@@ -1 +1 @@\n-x\n+y',
  );
  assert.equal(han.label, "src/中.ts");
  const [moved, empty] = filesFor(
    "diff --git a/orig b/dest\nrename from orig\nrename to dest\ndiff --git a/blank b/blank\n--- /dev/null\n+++ b/blank",
  );
  assert.equal(moved.label, "dest");
  assert.equal(moved.previous, "orig");
  assert.equal(empty.label, "blank");
  const [conflict] = filesFor(
    "diff --git a/before b/after\n--- a/before\n+++ b/before\n@@ -1 +1 @@\n-1\n+2",
  );
  assert.equal(citation(conflict.label, conflict.lines[2]), "after:1\n> 2");
  const [partial] = filesFor("@@ -0,0 +1,2 @@\n+hello\n+partial\n...[truncated 57 chars]");
  assert.equal(partial.clipped, true);
  assert.match(citation(partial.label, partial.lines[2]), /已截断/);
  const mixed = projectHistory({
    entries: [
      { item: { type: "user_message", text: "first" }, seqStart: 1 },
      tool(2, "B", { newString: "now" }),
    ],
  });
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].prompt, "first");
  const [two] = filesFor("@@\n-first\n-second\n+one\n+two");
  assert.deepEqual(
    two.lines.map((_, i) => partner(two.lines, i)),
    [-1, 3, 4, 1, 2],
  );
  const [odd] = filesFor("@@\n-first\n-second\n+one");
  assert.equal(partner(odd.lines, 2), -1);
  const [spaced] = filesFor(
    "diff --git a/Project b/index.ts b/Project b/index.ts\n--- a/Project b/index.ts\n+++ b/Project b/index.ts\n@@ -1 +1 @@\n-a\n+b",
  );
  assert.equal(spaced.label, "Project b/index.ts");
  assert.equal(spaced.previous, undefined);
  assert.equal(spaced.lines[1].oldPath, "Project b/index.ts");
  const scheduled = projectHistory({
    entries: [
      { seqStart: 0, item: { type: "user_message", text: "user" } },
      tool(1, undefined, { newString: "A" }),
      {
        seqStart: 2,
        item: {
          type: "tool_call",
          name: "heartbeat",
          callId: "trigger",
          status: "completed",
          detail: { type: "unknown" },
        },
      },
      tool(3, undefined, { newString: "B" }),
    ],
  });
  assert.deepEqual(
    scheduled.map((t) => t.changes.length),
    [1, 1],
  );
}

function verifySession() {
  const first = reviewTarget(null, "B", 1, "A");
  assert.equal(first.agentId, "B");
  assert.equal(reviewTarget(first, "B", 1, "A"), first);
  const switched = reviewTarget(first, "B", 1, "C");
  assert.equal(switched.agentId, "C");
  assert.equal(reviewTarget(switched, "B", 1, null).agentId, "C");
  assert.equal(reviewTarget(switched, "B", 2, "C").agentId, "B");
  const addition = appendQuote("draft", "file:1\n> code");
  assert.equal(undoQuote("draft" + addition.text + "more", addition), "draft\nmore");
  assert.equal(undoQuote("draft\nmodified", addition), null);
}
verifySession();
function verifyActivity() {
  assert.equal(activityTime("2026-04-02T08:05:42"), "最近活动 2026/4/2 08:05");
  assert.equal(activityTime("invalid"), undefined);
  const read = { status: "error", requiresAttention: false, backgroundWork: { count: 0 } };
  const idle = { ...read, status: "idle" };
  assert.equal(archiveBlockedReason(idle, true, false), undefined);
  assert.equal(archiveBlockedReason({ ...idle, status: "closed" }, true, false), undefined);
  assert.ok(archiveBlockedReason(idle, false, false));
  assert.ok(archiveBlockedReason(idle, true, true));
  for (const patch of [
    { status: "running" },
    { status: "initializing" },
    { status: "error" },
    { requiresAttention: true },
    { attentionReason: "permission" },
    { backgroundWork: { count: 1 } },
  ]) {
    assert.ok(archiveBlockedReason({ ...idle, ...patch }, true, false));
  }
  assert.equal(activity(read, true), "done");
  assert.equal(needsAttention(activity(read, true)), false);
  assert.equal(
    activity(
      { ...read, status: "running", requiresAttention: true, attentionReason: "error" },
      true,
    ),
    "error",
  );
  assert.equal(
    activity({ ...read, status: "running", attentionReason: "permission" }, true),
    "permission",
  );
  assert.equal(activity({ ...read, status: "running" }, false), "offline");
  assert.equal(workspaceApproval("needs_input", true), true);
  assert.equal(workspaceApproval("needs_input", false), false);
  assert.equal(
    activity({ ...read, status: "idle", backgroundWork: { count: 1 } }, true),
    "waiting",
  );
}
function verifyWorkspaceNaming() {
  const source = {
    kind: "worktree",
    cwd: "/app",
    action: "branch-off",
    branchName: "feature/demo",
  };
  const original = { source, metadata: { "other.foo": 42 }, title: "from host" };
  assert.equal(namedRequest(original), undefined);
  assert.equal(namedRequest({ source }), undefined);
  assert.equal(namedRequest({ source, metadata: { [titleKey]: false } }), undefined);
  const request = Object.freeze({
    ...original,
    metadata: Object.freeze({ ...original.metadata, [titleKey]: "  移动端 · 滚动体验  " }),
  });
  const result = namedRequest(request);
  assert.deepEqual(result, { ...original, title: "移动端 · 滚动体验" });
  assert.equal(result.source, source);
  assert.equal(namedRequest(result), undefined);
  assert.deepEqual(
    namedRequest({ ...original, metadata: { ...original.metadata, [titleKey]: "    " } }),
    original,
  );
  assert.deepEqual(namedRequest({ source, metadata: { [titleKey]: "测试" } }), {
    source,
    metadata: {},
    title: "测试",
  });
}
verifyWorkspaceNaming();
verifyActivity();
verifyReview();
function verifyIconCatalog() {
  const icons = groups.flatMap(({ items }) => items);
  assert.equal(icons.length, 108);
  assert.equal(symbolNames.size, icons.length);
  const tints = ["original", "accent", "statusSuccess", "statusWarning", "statusDanger", "foreground"];
  assert(darkSurface("#000000"));
  assert(!darkSurface("#fcfcfc"));
  for (const dark of [false, true]) {
    const originals = new Set();
    for (const tint of tints) {
      assert.match(colorSample(tint, dark).svg, /^<svg /);
      for (const [id] of icons) {
        const { svg } = projectArtwork(id, tint, dark);
        assert.match(svg, /^<svg [^>]*viewBox="0 0 24 24">.*<\/svg>$/);
        assert.doesNotMatch(svg, /@|undefined|<script|<style|href=|\son\w+=/i);
        if (tint === "original") originals.add(svg);
      }
    }
    assert.equal(originals.size, icons.length);
  }
  for (const [name, icon] of [
    ["home", "House"], ["小说", "Feather"], ["LevelTeam-Pilot", "Users"],
    ["oh-my-paseo", "Blocks"], ["paseo_plugins", "Puzzle"], ["ＡＩ Lab", "Bot"],
  ]) {
    assert.equal(suggestedSymbol(name, null), icon);
    assert.equal(suggestedSymbol(name, "automatic:none:v1"), icon);
    for (const logo of ["automatic:abc", "custom:abc", "unknown-revision"]) {
      assert.equal(suggestedSymbol(name, logo), undefined);
    }
  }
  assert(knownSymbol(suggestedSymbol("project-x")));
  assert.equal(suggestedSymbol(" Project-X  "), suggestedSymbol("project-x"));
  assert.notEqual(suggestedSymbol("mail"), "Bot");
  assert(!knownSymbol("__proto__"));
  for (const group of groups) {
    assert.equal(choices(group, "  ").length, 18);
    for (const [symbol, title] of group.items) {
      assert.equal(groupFor(symbol), group);
      assert(choices(groups[0], title).some(([name]) => name === symbol));
    }
  }
  assert.equal(groupFor("Unknown"), groups[0]);
  assert.deepEqual(choices(groups[1], "ai").map(([name]) => name), ["Bot", "Brain", "Sparkles"]);
  assert.deepEqual(choices(groups[0], "  AI  助手 ").map(([name]) => name), ["Bot"]);
  assert(choices(groups[0], "游戏").some(([name]) => name === "Gamepad2"));
  assert(choices(groups[3], "GitBranch").some(([name]) => name === "GitBranch"));
  assert.deepEqual(choices(groups[0], "没有这个图标"), []);
}
verifyIconCatalog();

function verifyProjectListing() {
  const origin = (key, host, name, path, rank) => ({
    ref: { kind: "project", key, id: key, hostId: host },
    host,
    name,
    path,
    rank,
    visible: true,
    online: true,
    pinned: false,
  });
  const one = origin("1", "Home", "Orbit", "/work/core/Orbit", 4);
  const two = origin("2", "Office", "Orbit", "/team/Orbit", 1);
  const three = origin("3", "Home", "Orbit", "/dev/Orbit", 2);
  const four = origin("4", "Home", "Atlas", "/dev/Atlas", 3);
  const all = [one, two, three, four];
  const listing = (origins, merge = true, order = "created", fold = new Set()) =>
    projectRows(origins, new Map(), fold, merge, order);
  const rows = listing(all);
  assert.deepEqual(
    rows.map((r) => r.label),
    ["Orbit", "Orbit", "dev/Orbit", "core/Orbit", "Atlas"],
  );
  assert.deepEqual(
    rows.filter((r) => r.kind === "source").map((r) => r.ref.key),
    ["3", "1"],
  );
  assert.equal(new Set(rows.map(entryKey)).size, rows.length);
  assert.deepEqual(listing([...all].reverse()).map(entryKey), rows.map(entryKey));
  const pinnedOffice = listing([one, { ...two, pinned: true }, three, four]);
  assert.equal(pinnedOffice[0].ref.key, two.ref.key);
  assert.equal(pinnedOffice[1].pinned, false);
  assert.equal(rows[0].host, "Office");
  assert.equal(rows[1].host, "Home");
  assert.equal(rows[1].sharedIconKey, rows[2].sharedIconKey);
  assert.equal(rows[1].sharedIconKey, rows[3].sharedIconKey);
  assert(!rows[1].sharedIconKey.includes("Orbit"));
  const sameId = listing([one, { ...two, ref: { ...two.ref, id: one.ref.id } }]);
  assert.notEqual(sameId[0].sharedIconKey, sameId[1].sharedIconKey);
  assert.equal(listing([{ ...one, name: "New title" }])[0].sharedIconKey, sameId[1].sharedIconKey);
  assert.equal(rows[1].iconKey, rows[2].iconKey);
  assert.notEqual(rows[0].iconKey, rows[1].iconKey);
  const pair = listing([one, two]);
  assert.deepEqual(pair.map((entry) => entry.kind), ["project", "project"]);
  assert.deepEqual(pair.map((entry) => entry.iconKey), ["2", "1"]);
  assert.deepEqual(pair.map((entry) => entry.legacyIconKey), ["title/Orbit", "title/Orbit"]);
  const hosts = ["Home", "Office", "Lab"].map((id) => ({ id, label: id, online: id !== "Lab" }));
  const counts = new Map([["Office", 2]]);
  const grouped = groupByHost(rows, hosts, new Set(), counts, false);
  for (const platform of ["android", "ios", "native"]) {
    assert.equal(stickyHosts([], platform), undefined);
    assert.equal(stickyHosts(grouped, platform), undefined);
  }
  assert.deepEqual(stickyHosts(grouped, "web"), [0, 5, 7]);
  assert.equal(stickyHosts(rows, "web"), undefined);
  assert.deepEqual(
    grouped.filter((r) => r.kind === "host").map((h) => [h.label, h.projects, h.pending, h.online]),
    [
      ["Home", 2, 0, true],
      ["Office", 1, 2, true],
      ["Lab", 0, 0, false],
    ],
  );
  assert.deepEqual(
    grouped.filter((r) => r.kind !== "host").map(entryKey),
    [rows[1], rows[2], rows[3], rows[4], rows[0]].map(entryKey),
  );
  assert.equal(new Set(grouped.map(entryKey)).size, grouped.length);
  const folded = groupByHost(rows, hosts, new Set([grouped[0].foldKey]), counts, true);
  assert.deepEqual(
    folded.map((r) => r.label),
    ["Home", "Office", "Orbit"],
  );
  assert.equal(folded[0].projects, 2);
  assert.deepEqual(groupByHost([], hosts, new Set(), counts, true), []);
  const group = {
    kind: "workspace",
    ref: { key: "w", hostId: "Home" },
    count: 2,
    expanded: true,
    hasChildren: true,
  };
  const agent = { kind: "agent", ref: { key: "a", hostId: "Home" }, workspace: group };
  const oneChat = { ...group, count: 1 };
  const child = { ...agent, workspace: undefined };
  const compact = workspaceRows(oneChat, [child], true, false);
  assert.equal(compact.length, 1);
  assert.equal(compact[0].kind, "workspace");
  assert.equal(compact[0].single.ref, child.ref);
  assert.equal(entryKey(compact[0]), entryKey(group));
  assert.deepEqual(workspaceRows(oneChat, [child], false, false), [oneChat, child]);
  assert.deepEqual(workspaceRows(group, [child], true, false), [group, child]);
  const empty = { ...group, count: 0, hasChildren: false };
  assert.deepEqual(workspaceRows(empty, [], true, false), [empty]);
  assert.equal(taskRows(workspaceRows(oneChat, [child], true, true), false)[0].kind, "agent");
  const tabs = [
    { id: "first", panelId: "paseo/agent", params: { agentId: "a" } },
    { id: "second", panelId: "paseo/agent", params: { agentId: "b" } },
    { id: "review", panelId: "t3code/review", params: { agentId: "a" } },
  ];
  for (const [focusedTabId, expected] of [
    ["first", "a"], ["second", "b"], ["review", null], ["closed", null], [null, null],
  ]) assert.equal(focusedAgent({ tabs, focusedTabId }), expected);
  const inbox = taskRows([rows[1], rows[2], group, agent], true);
  assert.equal(inbox.length, 1);
  assert.equal(inbox[0].workspace.context, "dev/Orbit");
  assert.equal(inbox[0].workspace.count, 2);
  assert.equal(inbox[0].workspace.hasChildren, false);
  assert.deepEqual(
    taskRows([rows[0], { ...group, unresolved: true }, agent], false).map((r) => r.kind),
    ["agent"],
  );
  assert.equal(taskRows([agent], true)[0].workspace.context, "");
  const separateRequest = { ...group, unresolved: true };
  const queue = taskRows([separateRequest, { ...agent, workspace: separateRequest }], true);
  assert.equal(queue[0].unresolved, true);
  assert.equal(queue[1].workspace.unresolved, true);
  assert.equal(queue[1].workspace.ref, group.ref);
  assert.equal(queue[1].workspace.hasChildren, false);
  assert.equal(separateRequest.hasChildren, true);
  const sameHostLabel = listing([one, { ...two, host: "Home" }]);
  assert.equal(sameHostLabel.length, 2);
  assert.equal(groupByHost(sameHostLabel, hosts, new Set(), counts, true).length, 4);
  const contents = new Map([["1", [{kind: "workspace", ref: {key:"home"}}]], ["2", [{kind: "workspace", ref: {key:"office"}}]]]);
  const separate = projectRows([one,two], contents, new Set([pair[0].foldKey]), true, "created");
  assert.deepEqual(separate.map((e) => e.ref.key), ["2", "1", "home"]);
  assert.equal(pinnedOffice[0].ref.key, rows[0].ref.key);
  const hiddenPin = listing(
    [one, { ...two, pinned: true, visible: false }, three, four],
    true,
    "name",
  );
  assert.equal(hiddenPin[0].label, "Atlas");
  assert.equal(hiddenPin[1].pinned, false);
  assert.equal(listing(all, false).length, 4);
  assert.equal(listing(all, true, "name")[0].label, "Atlas");
  assert.equal(listing([...all.slice(0, 3), { ...four, pinned: true }])[0].label, "Atlas");
  const filtered = listing([one, { ...two, visible: false }, { ...three, visible: false }, four]);
  assert.equal(filtered[0].sharedIconKey, rows[1].sharedIconKey);
  assert.equal(entryKey(filtered[0]), entryKey(rows[1]));
  assert.equal(filtered[0].ref.key, rows[1].ref.key); // Filtering keeps the same group icon.
  assert.equal(filtered[1].label, "core/Orbit");
  assert.equal(filtered[1].ref.key, "1");
  assert.equal(listing(all, true, "created", new Set([rows[1].foldKey])).length, 3);
  assert.equal(listing([one, { ...three, name: "orbit" }]).length, 2);
  assert.equal(listing([one, { ...two, online: false }])[0].online, false);
}
verifyProjectListing();
function verifySidebar() {
  const row = (key, day) => ({
    ref: { key },
    createdAt: "2026-12-" + day,
    lastActivityAt: "",
    lastPromptAt: "",
  });
  const threads = [row("A", "03"), row("C", "04"), row("B", "04")];
  const ordered = () =>
    threads
      .slice()
      .sort(newestCreated)
      .map((t) => t.ref.key);
  assert.deepEqual(ordered(), ["B", "C", "A"]);
  threads[0].lastActivityAt = threads[0].lastPromptAt = "2026-12-24";
  assert.deepEqual(ordered(), ["B", "C", "A"]);

  const home = directoryKey("home", "C:\\Work\\Repo\\");
  assert.equal(home, directoryKey("home", "c:/work/repo"));
  assert.notEqual(home, directoryKey("office", "C:\\Work\\Repo"));
  assert.notEqual(home, directoryKey("home", "C:\\Work\\Repo-branch"));
  assert.notEqual(directoryKey("office", "/Work"), directoryKey("office", "/work"));
  const grouped = sharedDirectories([
    { key: "dir/" + home, items: [{ key: "a" }, { key: "b" }] },
    { key: "dir/other", items: [{ key: "c" }] },
    { key: "project/a", items: [{ key: "a" }, { key: "c" }] },
  ]);
  assert.deepEqual([...grouped.keys()], ["a", "b"]);
  assert.deepEqual(flip(flip(["a"], "b"), "b"), ["a"]);
  const archived = { hostId: "home", key: "one" };
  const remote = { hostId: "office", key: "office/two" };
  const idle = { hostId: "home", key: "two" };
  const prior = { hostId: "home", key: "three" };
  const ready = [remote, archived, idle, prior];
  const next = (active, excluded = []) =>
    archiveDestination(archived, active, prior.key, ready, new Set(excluded));
  assert.equal(next(archived), prior);
  assert.equal(next(archived, [prior.key]), idle);
  assert.equal(next(archived, [prior.key, idle.key]), undefined);
  assert.equal(next(null), undefined);
  assert.equal(next(idle), undefined);
  assert.equal(displayTitle({ title: "original", metadata: { "t3code.alias": "alias" } }), "alias");
  assert.equal(displayTitle({ title: "original", metadata: {} }), "original");
}
async function verifyModels() {
  assert(discovering([{ status: "ready" }, { status: "loading" }]));
  assert(!discovering([{ status: "ready" }, { status: "loading", enabled: false }]));
  assert.throws(() => availableModels({ models: [{ id: "cached" }], error: "offline" }), /offline/);
  assert.deepEqual(
    availableModels({ models: [{ id: "old", isSelectable: false }, { id: "new" }] }),
    [{ id: "new" }],
  );
  assert.deepEqual(availableModels({ models: [] }), []);
  const calls = [];
  const draft = {
    context: "draft",
    agent: { provider: "old", model: "a", mode: "ask", thinking: "high", options: { plan: true } },
    setProvider: async (value) => calls.push(["provider", value]),
    setModel: async (value) => {
      calls.push(["model", value]);
      if (value === "bad") throw Error("refused");
    },
    setMode: async (value) => calls.push(["mode", value]),
    setThinking: async (value) => calls.push(["thinking", value]),
    setOptions: async (value) => calls.push(["options", value]),
  };
  await assert.rejects(applyModel(draft, "new", "bad"), /refused/);
  assert.deepEqual(calls, [
    ["provider", "new"],
    ["model", "bad"],
    ["provider", "old"],
    ["model", "a"],
    ["mode", "ask"],
    ["thinking", "high"],
    ["options", { plan: true }],
  ]);
  calls.length = 0;
  await assert.rejects(applyModel({ ...draft, context: "agent" }, "new", "ok"), /已有会话/);
  assert.deepEqual(calls, []);
  await applyModel(draft, "old", "good");
  assert.deepEqual(calls, [["model", "good"]]);
  await assert.rejects(
    applyModel(
      {
        ...draft,
        setMode: async () => {
          throw Error("invalid");
        },
      },
      "new",
      "bad",
    ),
    /部分参数未恢复/,
  );
  assert.deepEqual(calls.at(-1), ["options", { plan: true }]);
}
verifySidebar();
await verifyModels();
console.log("Catalog, themes, sidebar, model switching and review passed");
