import assert from "node:assert/strict";
import {
  groupFiles,
  projectHistory,
  quoteSelection,
  reviewIndex,
  reviewWindow,
} from "./themes/t3code/client/history.ts";
import { appendQuote, undoQuote, reviewTarget } from "./themes/t3code/client/session.ts";

const prompt = (seqStart, turnId) => ({
  seqStart,
  turnId,
  item: { type: "user_message", text: turnId },
});
function call(seqStart, filePath, detail, turnId = "edit") {
  return {
    seqStart,
    turnId,
    item: {
      type: "tool_call",
      callId: String(seqStart),
      name: "edit",
      status: "completed",
      detail: { type: "edit", filePath, ...detail },
    },
  };
}
function page(entries, direction = "tail", hasOlder = false) {
  return {
    entries,
    direction,
    agentId: "A",
    epoch: "e",
    hasOlder,
    startCursor: entries.length ? { epoch: "e", seq: entries[0].seqStart } : null,
  };
}

// The latest turn was a question. Keep the previous edit reachable, while
// the full panel and an explicit "back to this turn" refer to that question.
const tail = reviewWindow(
  page(
    [
      prompt(121, "edit"),
      call(122, "lib/main.ts", { unifiedDiff: "@@ -9 +9 @@\n-first\n+second" }),
      call(123, "src/main.ts", { oldString: "x", newString: "y" }),
      call(124, "lib/main.ts", { unifiedDiff: "@@ -9 +9 @@\n-second\n+third" }),
      prompt(125, "explain"),
    ],
    "tail",
    true,
  ),
  "A",
);
const [edit, question] = tail.turns;
assert.equal(reviewIndex(tail.turns, undefined, true), 0);
assert.equal(reviewIndex(tail.turns, undefined, false), 1);
assert.equal(reviewIndex(tail.turns, question.id, true), 1);
assert.equal(reviewIndex(tail.turns, "retired", false), -1);
const older = page([prompt(40, "old")], "before", true);
const merged = reviewWindow(older, "A", tail);
assert.deepEqual(
  merged.turns.map((t) => t.prompt),
  ["old", "edit", "explain"],
);
assert.equal(reviewIndex(merged.turns, edit.id, false), 1);
assert.equal(merged.cursor.seq, 40);
assert.equal(tail.cursor.seq, 121);
const first = reviewWindow(page([prompt(1, "first")], "before"), "A", merged);
assert.equal(first.cursor, null);
assert.equal(first.turns.length, 4);
assert.throws(() => reviewWindow(older, "A", first));
assert.throws(() => reviewWindow(older, "A", merged));
for (const invalid of [
  { epoch: "other" },
  { agentId: "B" },
  { gap: true },
  { staleCursor: true },
  { reset: true },
  { direction: "tail" },
  { startCursor: null },
  { startCursor: { epoch: "other", seq: 2 } },
  { entries: [prompt(41, "edit")] },
  { entries: [prompt(121, "overlap")] },
  { error: "offline" },
]) {
  assert.throws(() => reviewWindow({ ...older, ...invalid }, "A", tail));
}

const groups = groupFiles(edit.changes);
assert.deepEqual(
  groups.map((g) => [g.title, g.edits.length]),
  [
    ["lib/main.ts", 2],
    ["src/main.ts", 1],
  ],
);
assert.equal(groups[1].mark, edit.changes[1].id);
assert.notEqual(groups[0].mark, edit.changes[0].id);
assert.equal(groupFiles(edit.changes)[0].mark, groups[0].mark);
const [a, b] = groups[0].edits;
const quoted = quoteSelection(
  groups,
  new Set([a.id, b.id, a.id + ":1", b.id + ":2"]),
  undefined,
  1,
);
assert.equal(
  quoted,
  [
    "历史改动（1 轮前）",
    "lib/main.ts",
    "第 1 次编辑（共 2 次）",
    "lib/main.ts:9（修改前）",
    "> first",
    "第 2 次编辑（共 2 次）",
    "lib/main.ts:9",
    "> third",
  ].join("\n"),
);
assert.equal(quoteSelection(groups, new Set(["stale"]), a, 0), "");
assert.equal(quoteSelection(groups, new Set(), a, 0), "lib/main.ts");
assert.equal(quoteSelection(groups, new Set([a.id + ":0"]), undefined, 1), "");

const [empty, partial, missing, valid] = projectHistory(
  page([
    call(1, "empty", { type: "write", content: "" }),
    call(2, "partial", { unifiedDiff: "@@ -1,12 +1,12 @@\n-a\n+b" }),
    call(3, "missing", { unifiedDiff: "@@ -1,2 +1,2 @@\n-a\n+b\n@@ -5 +5 @@\n-z\n+x" }),
    call(4, "valid", { unifiedDiff: "@@ -1 +1 @@\n-a\n+b\n@@ -5 +5 @@\n-z\n+x" }),
  ]),
)[0].changes;
assert.equal(empty.operation, "write");
assert.equal(empty.lines.length, 0);
assert.ok(partial.clipped && partial.incomplete);
assert.ok(missing.incomplete);
assert.equal(valid.incomplete, false);

const [missingWrite, cutWrite, cutEdit, cutPatch] = projectHistory(
  page([
    call(1, "write", { type: "write" }),
    call(2, "cut", { type: "write", content: "const x…[truncated 1.0 KB]" }),
    call(3, "strings", { oldString: "old…[truncated 18 B]", newString: "new" }),
    call(4, "diff", { unifiedDiff: "@@ -1 +1 @@\n-a\n+b…[truncated 3.0 MB]" }),
  ]),
)[0].changes;
assert.ok(missingWrite.incomplete && !missingWrite.lines.length);
for (const change of [cutWrite, cutEdit, cutPatch]) {
  assert.ok(change.incomplete);
  const index = change.lines.findIndex((line) => line.truncated);
  assert.ok(index >= 0);
  const quote = quoteSelection(
    groupFiles([change]),
    new Set([change.id + ":" + index]),
    undefined,
    0,
  );
  assert.match(quote, /已截断/);
  assert.doesNotMatch(quote, /truncated/);
}

for (const [before, after, expected] of [
  ["draft", "", "draft"],
  ["draft", "next", "draft\nnext"],
  ["draft\n", "next", "draft\nnext"],
  ["draft", "\nnext", "draft\nnext"],
  ["", "next", "next"],
  ["原始草稿", "追问", "原始草稿\n追问"],
]) {
  const insertion = appendQuote(before, quoted);
  assert.equal(undoQuote(before + insertion.text + after, insertion), expected);
  assert.equal(undoQuote(before + insertion.text.replace("third", "edited"), insertion), null);
  assert.equal(undoQuote("prefix" + before + insertion.text, insertion), null);
}
const pinned = reviewTarget(null, "A", 1, "B");
assert.equal(reviewTarget(pinned, "A", 1, "C").agentId, "C");
assert.equal(reviewTarget(pinned, "A", 2, "C").agentId, "A");
console.log("Review history, pagination, grouped edits, progress identity and draft quotes passed");
