import type { usePaseo } from "@getpaseo/plugin/client";

type Agent = ReturnType<ReturnType<typeof usePaseo>["agents"]["ref"]>;
type Page = Awaited<ReturnType<Agent["timeline"]["refetch"]>>;
type Tool = Extract<Page["entries"][number]["item"], { type: "tool_call" }>;
export interface EditLine {
  kind: "add" | "remove" | "same" | "header";
  text: string;
  line?: number;
}
export interface Step {
  id: string;
  label: string;
  kind: string;
  status: Tool["status"];
  lines?: EditLine[];
  clipped?: boolean;
}
export interface Turn {
  id: number;
  prompt: string;
  steps: Step[];
}

function split(text: string) {
  return text ? text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n", 301) : [];
}

function patch(text: string) {
  const result: EditLine[] = [];
  let before = 0,
    after = 0,
    started = false;
  for (const line of split(text)) {
    const hunk = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)/);
    if (hunk) {
      before = Number(hunk[1]);
      after = Number(hunk[2]);
      started = true;
      result.push({ kind: "header", text: line });
    } else if (started) {
      const body = line.slice(1);
      if (line === "") {
        result.push({ kind: "same", line: after++, text: "" });
        before++;
      }
      if (line.startsWith("-")) result.push({ kind: "remove", line: before++, text: body });
      if (line.startsWith("+")) result.push({ kind: "add", line: after++, text: body });
      if (line.startsWith(" ")) {
        result.push({ kind: "same", line: after++, text: body });
        before++;
      }
    }
  }
  return result;
}

function describe(item: Tool): Step {
  const detail = item.detail;
  let label = item.name;
  if ("filePath" in detail) label = detail.filePath;
  if (detail.type === "shell") label = detail.command;
  if (detail.type === "search") label = detail.query;
  const step: Step = { id: item.callId, label, kind: detail.type, status: item.status };
  if (item.status !== "completed") return step;
  let lines: EditLine[] = [];
  if (detail.type === "write" && detail.content) {
    lines = split(detail.content).map((text, i) => ({ kind: "same", text, line: i + 1 }));
  }
  if (detail.type === "edit") {
    if (detail.unifiedDiff) lines = patch(detail.unifiedDiff);
    if (!lines.length && detail.oldString != null && detail.newString != null) {
      lines.push(...split(detail.oldString).map((text) => ({ kind: "remove" as const, text })));
      lines.push(...split(detail.newString).map((text) => ({ kind: "add" as const, text })));
    }
  }
  if (lines.length) {
    step.clipped =
      lines.length > 300 ||
      lines.some((line) => line.text.length > 1000) ||
      (detail.type === "edit" && !!detail.unifiedDiff && split(detail.unifiedDiff).length > 300);
    step.lines = lines
      .slice(0, 300)
      .map(({ kind, line, text }) => ({ kind, line, text: text.slice(0, 1000) }));
  }
  return step;
}

export function projectHistory(page: Page) {
  const turns: Turn[] = [];
  const calls = new Map<string, Tool>();
  for (const { item } of page.entries) {
    if (item.type === "tool_call") calls.set(item.callId, item);
  }
  for (const { item, seqStart } of page.entries) {
    if (item.type === "user_message" || !turns.length)
      turns.push({
        id: seqStart,
        prompt: item.type === "user_message" ? item.text.slice(0, 200) : "较早的记录",
        steps: [],
      });
    if (item.type === "tool_call" && calls.get(item.callId) === item)
      turns[turns.length - 1].steps.push(describe(item));
  }
  return turns;
}

export function citation(file: string, line?: EditLine) {
  if (!line) return file;
  const location = line.line != null ? ":" + line.line : "";
  const before = line.kind === "remove" ? "（修改前）" : "";
  return file + location + before + "\n> " + line.text;
}
