import assert from "node:assert/strict";
import { createListPositions } from "./themes/t3code/client/scrollAnchor.ts";

function rows(scope, keys, height = 33) {
  let offset = 0;
  const layout = keys.map((key, index) => {
    const length = key.startsWith("project") ? height + 12 : height;
    const frame = { index, length, offset };
    offset += length;
    return frame;
  });
  return { scope, keys, layout };
}

const keys = ["project", ...Array.from({ length: 79 }, (_, i) => "chat/" + i)];
const list = createListPositions();
const show = (scope, data = keys, dragging = false) =>
  list.update(rows(scope, data), 600, 10, dragging);
assert.equal(show("all"), undefined);
list.scrolled(1170);
assert.equal(show("all", [...keys]), undefined, "focus/label changes must never scroll");
assert.equal(show("search:a", keys.slice(0, 4)), 0);
for (let i = 0; i < 80; i++) assert.equal(show("search:" + i, []), undefined);
assert.equal(show("all"), 1170);
assert.equal(show("pending"), 0);
list.scrolled(370);
assert.equal(show("home:running"), 0);
list.scrolled(161);
assert.equal(show("pending"), 370);
assert.equal(show("all"), 1170);
assert.equal(show("home:running"), 161);
assert.equal(show("all"), 1170);

const inserted = ["project/new", "chat/new", ...keys];
assert.equal(show("all", inserted), 1170 + 45 + 33);
assert.equal(show("all"), 1170);
const withoutFirstVisible = keys.filter((key) => key !== "chat/34");
assert.equal(show("all", withoutFirstVisible), 1170 - 33, "next survivor keeps its own position");
assert.equal(show("all"), undefined, "the insertion now lies below the first visible row");
assert.equal(show("all", inserted, true), undefined);
list.scrolled(1180);
assert.equal(show("all", inserted), undefined, "drag position wins over structural changes");
assert.equal(show("all", keys.slice(0, 20)), 20 * 33 + 12 + 10 - 600);
assert.equal(show("all", []), 0);
assert.equal(show("all", inserted), undefined, "new rows at top remain discoverable");

const limited = createListPositions(2);
const sticky = createListPositions();
const nextHost = ["host:second", ...keys.map((k) => "other/" + k)];
sticky.update(rows("all", ["host:first", ...keys, ...nextHost]), 500, 10, false);
sticky.scrolled(1200);
sticky.keepHeader("host:first");
assert.equal(sticky.update(rows("all", ["host:first", ...nextHost]), 500, 10, false), 0);
sticky.scrolled(850);
assert.equal(sticky.update(rows("all", ["host:first", ...nextHost]), 500, 10, false), undefined);
for (const scope of ["a", "b", "c", "d"]) {
  limited.update(rows(scope, keys), 640, 85, false);
  limited.scrolled(215);
}
assert.equal(limited.update(rows("a", keys), 640, 85, false), 0, "oldest scope is evicted");
assert.equal(limited.update(rows("d", keys, 44), 640, 85, false), 215 + 6 * 11);
