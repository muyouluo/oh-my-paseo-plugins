import type { usePaseo } from "@getpaseo/plugin/client";

type Agent = ReturnType<ReturnType<typeof usePaseo>["agents"]["ref"]>;
type Page = Awaited<ReturnType<Agent["timeline"]["refetch"]>>;
type Tool = Extract<Page["entries"][number]["item"], { type: "tool_call" }>;
export interface EditLine {
  kind: "add" | "remove" | "same" | "header";
  text: string;
  line?: number;
  oldPath?: string;
  truncated?: boolean;
}
export interface FileChange {
  id: string;
  label: string;
  lines: EditLine[];
  clipped: boolean;
  added: number;
  removed: number;
}
interface Step {
  id: string;
  label: string;
  kind: string;
  status: Tool["status"];
}
export interface Turn {
  id: string;
  prompt: string;
  steps: Step[];
  changes: FileChange[];
}

const MAX_LINES = 300;
const MAX_CHARS = 1000;
function split(text: string) {
  return text
    ? text
        .replace(/\r\n/g, "\n")
        .replace(/\n$/, "")
        .split("\n", MAX_LINES + 1)
    : [];
}

function file(id: string, label: string, lines: EditLine[], partial = false): FileChange {
  const visible = lines
    .slice(0, MAX_LINES)
    .map((l) =>
      l.text.length > MAX_CHARS ? { ...l, text: l.text.slice(0, MAX_CHARS), truncated: true } : l,
    );
  return {
    id,
    label,
    lines: visible,
    clipped: partial || lines.length > MAX_LINES || visible.some((l) => l.truncated),
    added: visible.filter((l) => l.kind === "add").length,
    removed: visible.filter((l) => l.kind === "remove").length,
  };
}

function pathOf(header: string) {
  const path = header.slice(4).split("\t")[0];
  return path === "/dev/null" ? "" : path.replace(/^[ab]\//, "");
}

// Codex can pack multiple Git patches into one tool row. File headers only
// have special meaning outside hunks, where "---" and "+++" may also be code.
function patch(text: string, id: string, fallback: string) {
  const result: FileChange[] = [];
  const rows = split(text);
  let before: number | undefined, after: number | undefined;
  let oldRemaining = 0,
    newRemaining = 0;
  let oldPath = "",
    newPath = "",
    inHunk = false,
    partial = false;
  let lines: EditLine[] = [];
  function flush() {
    if (lines.some((l) => l.kind !== "header")) {
      result.push(file(id + "/" + result.length, newPath || oldPath || fallback, lines, partial));
    }
    oldPath = newPath = "";
    lines = [];
    inHunk = partial = false;
  }
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i];
    const git = line.match(/^diff --git a\/(.*?) b\/(.+)$/);
    if (line.startsWith("diff --git ")) {
      flush();
      oldPath = git?.[1] ?? "";
      newPath = git?.[2] ?? "";
      continue;
    }
    const completedHunk = before != null && oldRemaining === 0 && newRemaining === 0;
    const nextFile =
      rows[i + 2]?.startsWith("@@") &&
      (completedHunk ||
        rows[i - 1] === "" ||
        (before == null && line.startsWith("--- a/") && rows[i + 1]?.startsWith("+++ b/")));
    if (line.startsWith("--- ") && rows[i + 1]?.startsWith("+++ ") && (!inHunk || nextFile)) {
      if (inHunk) flush();
      // Some providers send literal "--- a" / "+++ b" placeholders.
      if (line !== "--- a" || rows[i + 1] !== "+++ b") {
        oldPath = pathOf(line);
        newPath = pathOf(rows[i + 1]);
      }
      i++;
      continue;
    }
    if (line.startsWith("@@")) {
      const coords = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/);
      before = coords ? Number(coords[1]) : undefined;
      after = coords ? Number(coords[3]) : undefined;
      oldRemaining = Number(coords?.[2] ?? 1);
      newRemaining = Number(coords?.[4] ?? 1);
      inHunk = true;
      lines.push({ kind: "header", text: line });
      continue;
    }
    if (/^\.\.\.\[(truncated|\d+ more files omitted)\]/.test(line)) {
      partial = true;
      continue;
    }
    if (!inHunk || !/^[ +-]/.test(line)) continue;
    const kind = line[0] === "+" ? "add" : line[0] === "-" ? "remove" : "same";
    lines.push({
      kind,
      text: line.slice(1),
      line: kind === "remove" ? before : after,
      oldPath: kind === "remove" && oldPath ? oldPath : undefined,
    });
    if (kind !== "add" && before != null) {
      before++;
      oldRemaining--;
    }
    if (kind !== "remove" && after != null) {
      after++;
      newRemaining--;
    }
  }

  flush();
  if (rows.length > MAX_LINES && result.length) result[result.length - 1].clipped = true;
  return result;
}

function changes(item: Tool, id: string): FileChange[] {
  const d = item.detail;
  if (item.status !== "completed") return [];
  if (d.type === "write" && d.content) {
    return [
      file(
        id,
        d.filePath,
        split(d.content).map((text, i) => ({ kind: "same", text, line: i + 1 })),
      ),
    ];
  }
  if (d.type !== "edit") return [];
  if (d.unifiedDiff) {
    const files = patch(d.unifiedDiff, id, d.filePath);
    if (files.length) return files;
  }
  const lines: EditLine[] = [
    ...split(d.oldString ?? "").map((text) => ({ kind: "remove" as const, text })),
    ...split(d.newString ?? "").map((text) => ({ kind: "add" as const, text })),
  ];
  return lines.length ? [file(id, d.filePath, lines)] : [];
}

function describe(item: Tool, id: string): Step {
  const detail = item.detail;
  let label = item.name;
  if ("filePath" in detail) label = detail.filePath;
  if (detail.type === "shell") label = detail.command;
  if (detail.type === "search") label = detail.query;
  return { id, label, kind: detail.type, status: item.status };
}

const triggers = new Set([
  "heartbeat",
  "agent_message",
  "agent_finished",
  "agent_errored",
  "agent_needs_permission",
  "agent_closed",
]);
export function projectHistory(page: Page) {
  const turns: Turn[] = [];
  const known = new Map<string, Turn>();
  const pending = new Map<string, Step>();
  for (const { item, seqStart, turnId } of page.entries) {
    const id = page.epoch + ":" + seqStart;
    const trigger =
      item.type === "user_message" ||
      item.type === "provider_switch" ||
      (item.type === "tool_call" && triggers.has(item.name));
    let turn = turnId ? known.get(turnId) : trigger ? undefined : turns.at(-1);
    if (!turn) {
      turn = {
        id: turnId ? page.epoch + ":turn:" + turnId : id,
        prompt: "",
        steps: [],
        changes: [],
      };
      turns.push(turn);
      if (turnId) known.set(turnId, turn);
    }
    if (item.type === "user_message") turn.prompt = item.text.slice(0, 200);
    if (item.type !== "tool_call") continue;
    if (!turn.prompt && trigger) turn.prompt = item.name;
    // The daemon already projects completed rows. Replace only an unfinished
    // update in this turn, never a completed call with a reused provider ID.
    const key = JSON.stringify([turn.id, item.callId]);
    const previous = pending.get(key);
    const step = describe(item, id);
    if (previous) turn.steps[turn.steps.indexOf(previous)] = step;
    else turn.steps.push(step);
    if (item.status === "running") pending.set(key, step);
    else pending.delete(key);
    turn.changes.push(...changes(item, id));
  }
  return turns.filter((t) => t.prompt || t.steps.length);
}

export function citation(path: string, line?: EditLine) {
  if (!line) return path;
  const location = line.line != null ? ":" + line.line : "";
  const before = line.kind === "remove" ? "（修改前）" : "";
  return (
    (line.oldPath || path) +
    location +
    before +
    "\n> " +
    line.text +
    (line.truncated ? "…（已截断）" : "")
  );
}
