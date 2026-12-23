import assert from "node:assert/strict";
import {
  appendTemplate,
  applyModel,
  currentModel,
  modelRows,
} from "./themes/t3code/client/models.ts";

assert.equal(appendTemplate("", "模板"), "模板");
assert.equal(appendTemplate("请先阅读 📄", "模板"), "请先阅读 📄\n模板");
assert.equal(appendTemplate("草稿\n", "模板"), "草稿\n模板");
assert.equal(appendTemplate("草稿\n\n", "模板"), "草稿\n\n模板");

const old = { id: "old", label: "旧模型", aliases: ["foo", "prev"], legacy: true };
const foo = { id: "foo", label: "Foo", description: "Light" };
const bar = { id: "bar", label: "Bar" };
const more = { id: "extra", label: "Extra" };
const models = Object.freeze([foo, old, bar, more]);
assert.equal(currentModel([old, foo], "foo"), foo);
assert.equal(currentModel(models, "prev"), old);
assert.equal(currentModel(models, null), undefined);
const pick = (search = "", expanded = false, shown = ["bar", "foo"]) =>
  modelRows(models, shown, "prev", search, expanded);
assert.deepEqual(pick(), { rows: [bar, foo, old], current: old, more: 1 });
assert.deepEqual(pick("", true).rows, [bar, foo, old, more]);
assert.deepEqual(pick("", false, ["bar", "bar", "foo"]).rows, [bar, foo, old]);
assert.deepEqual(pick("light").rows, [foo]);
assert.deepEqual(pick("extra").rows, [more]);
assert.equal(pick("extra").more, 0);
assert.deepEqual(modelRows(models, undefined, null, "prev", false).rows, [old]);
assert.deepEqual(modelRows(models, ["removed"], null, "", false).rows, [foo, bar, more]);
assert.deepEqual(modelRows([old], [], null, "", false).rows, [old]);
assert.deepEqual(modelRows(models, [], "extra", "", false).rows, [more, foo, bar]);
assert.deepEqual(modelRows(models, [], "prev", "", false).rows, [old, foo, bar, more]);
assert.deepEqual(modelRows(models, [], "extra", "a", false).rows, [bar, more]);
assert.deepEqual(modelRows([], [], "foo", "", false).rows, []);
const indirect = {
  id: "thirty",
  label: "Thirty minutes",
  description: "An alternative to ten seconds",
};
const direct = { id: "ten-stream", label: "Ten seconds" };
assert.deepEqual(modelRows([indirect, direct], ["thirty"], "thirty", "ten", false).rows, [
  direct,
  indirect,
]);
assert.deepEqual(modelRows([old, foo], [], null, "foo", false).rows, [foo, old]);

// Never continue an earlier selection or recovery into a different project.
const calls = [];
let active = true;
const draft = {
  context: "new-workspace",
  agent: { provider: "a", model: "1", mode: "ask", thinking: "low", options: { plan: true } },
  setProvider: async (id) => {
    calls.push(id);
    active = false;
  },
  setModel: async (id) => {
    calls.push(id);
  },
};
const switchTo = (overrides = {}) => applyModel({ ...draft, ...overrides }, "b", "2", () => active);
await assert.rejects(switchTo(), /草稿已切换/);
assert.deepEqual(calls, ["b"]);
await assert.rejects(switchTo(), /草稿已切换/);
assert.deepEqual(calls, ["b"]);

active = true;
calls.length = 0;
await assert.rejects(
  switchTo({
    setProvider: async (id) => {
      calls.push(id);
    },
    setModel: async (id) => {
      calls.push(id);
      active = false;
      throw Error("rejected");
    },
  }),
  /草稿已切换/,
);
assert.deepEqual(calls, ["b", "2"]);

active = true;
calls.length = 0;
await assert.rejects(
  switchTo({
    setProvider: async (id) => {
      calls.push(id);
      if (id === "a") active = false;
    },
    setModel: async (id) => {
      calls.push(id);
      throw Error("rejected");
    },
  }),
  /草稿已切换/,
);
assert.deepEqual(calls, ["b", "2", "a"]);
console.log("T3 Code draft, model selection and target changes passed");
