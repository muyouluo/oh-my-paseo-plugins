import type { usePaseo } from "@getpaseo/plugin/client";

type Agent = ReturnType<ReturnType<typeof usePaseo>["agents"]["ref"]>;
export type Page = Awaited<ReturnType<Agent["timeline"]["refetch"]>>;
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
  incomplete: boolean;
  added: number;
  removed: number;
  previous?: string;
  operation?: "create" | "delete" | "move" | "write";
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
// The daemon can cut a tool field in the middle of a line. That suffix
// belongs to the transport and must not be copied into a code citation.
const daemonCut = /…\[truncated(?: \d+(?:\.\d+)? (?:B|KB|MB))?\]$/;
function lineCount(text: string) {
  if (!text) return 0;
  let count = text.endsWith("\n") ? 0 : 1;
  for (const char of text) if (char === "\n") count++;
  return count;
}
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
    incomplete: partial,
    added: visible.filter((l) => l.kind === "add").length,
    removed: visible.filter((l) => l.kind === "remove").length,
  };
}

// Git quotes non-ASCII path bytes as C-style octal escapes. This decoder
// also works in React Native, where Buffer is not part of the plugin API.
function unquote(path: string) {
  if (!path.startsWith('"') || !path.endsWith('"')) return path;
  const escapes: Record<string, string> = {
    t: "\t",
    n: "\n",
    r: "\r",
    a: "\x07",
    b: "\b",
    f: "\f",
    v: "\v",
    '"': '"',
    "\\": "\\",
  };
  return path.slice(1, -1).replace(/(?:\\[0-7]{1,3})+|\\[abfnrtv"\\]/g, (token) => {
    if (token[1] in escapes) return escapes[token[1]];
    const bytes = token
      .split("\\")
      .slice(1)
      .map((oct) => "%" + parseInt(oct, 8).toString(16).padStart(2, "0"));
    try {
      return decodeURIComponent(bytes.join(""));
    } catch {
      return token;
    }
  });
}
function pathOf(header: string) {
  const path = unquote(header.split("\t")[0]);
  return path === "/dev/null" ? "" : path.replace(/^[ab]\//, "");
}

// Providers may put several files in the same call, omit hunk coordinates,
// or give a rename's old path in both --- and +++ headers.
function patch(text: string, id: string, fallback: string) {
  const result: FileChange[] = [];
  const rows = text.replace(/\r\n/g, "\n").split("\n");
  let before: number | undefined, after: number | undefined;
  let oldRemaining = 0,
    newRemaining = 0;
  let left = "",
    right = "",
    inHunk = false,
    partial = false;
  let added = 0,
    removed = 0,
    clipped = false;
  let operation: FileChange["operation"];
  let lines: EditLine[] = [];
  function finishHunk() {
    if (inHunk && before != null && after != null && (oldRemaining !== 0 || newRemaining !== 0))
      partial = true;
  }
  function flush() {
    finishHunk();
    if (lines.some((l) => l.kind !== "header") || operation || partial) {
      const change = file(id + "/" + result.length, right || left || fallback, lines, partial);
      change.added = added;
      change.removed = removed;
      change.clipped ||= clipped;
      if (left && right && left !== right) change.previous = left;
      if (operation) change.operation = operation;
      result.push(change);
    }
    left = right = "";
    lines = [];
    before = after = operation = undefined;
    added = removed = 0;
    clipped = inHunk = partial = false;
  }
  for (let i = 0; i < rows.length; i++) {
    const line = rows[i];
    if (line.startsWith("diff --git ")) {
      flush();
      const git = line.match(/^diff --git ("(?:\\.|[^"\\])*"|a\/.*?) ("(?:\\.|[^"\\])*"|b\/.*)$/);
      if (git) {
        left = pathOf(git[1]);
        right = pathOf(git[2]);
        if (left !== right) operation = "move";
      }
      continue;
    }
    if (line.startsWith("rename from ")) {
      left = unquote(line.slice(12));
      operation = "move";
      continue;
    }
    if (line.startsWith("rename to ")) {
      right = unquote(line.slice(10));
      operation = "move";
      continue;
    }
    if (line.startsWith("new file mode ")) {
      operation = "create";
      continue;
    }
    if (line.startsWith("deleted file mode ")) {
      operation = "delete";
      continue;
    }
    const complete = before != null && oldRemaining === 0 && newRemaining === 0;
    const nextFile =
      rows[i + 2]?.startsWith("@@") &&
      (complete ||
        rows[i - 1] === "" ||
        (before == null && line.startsWith("--- a/") && rows[i + 1]?.startsWith("+++ b/")));
    if (line.startsWith("--- ") && rows[i + 1]?.startsWith("+++ ") && (!inHunk || nextFile)) {
      if (inHunk) flush();
      const plus = rows[++i];
      if (line !== "--- a" || plus !== "+++ b") {
        const old = pathOf(line.slice(4)),
          next = pathOf(plus.slice(4));
        if (operation !== "move" || old !== next || (old !== left && next !== right)) {
          left = old;
          right = next;
        }
        if (!old) operation = "create";
        else if (!next) operation = "delete";
        else operation = left !== right ? "move" : undefined;
      }
      continue;
    }
    if (line.startsWith("@@")) {
      finishHunk();
      const coords = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/);
      before = coords ? Number(coords[1]) : undefined;
      after = coords ? Number(coords[3]) : undefined;
      oldRemaining = Number(coords?.[2] ?? 1);
      newRemaining = Number(coords?.[4] ?? 1);
      inHunk = true;
      if (lines.length < MAX_LINES) lines.push({ kind: "header", text: line });
      else clipped = true;
      continue;
    }
    if (/^\.\.\.\[(?:truncated(?: \d+ chars)?|\d+ more files omitted)\]/.test(line)) {
      partial = true;
      const last = lines.at(-1);
      if (!clipped && last && last.kind !== "header" && line.includes("truncated"))
        last.truncated = true;
      continue;
    }
    if (!inHunk && operation === "create" && line.startsWith("+")) {
      inHunk = true;
      after = 1;
    }
    if (!inHunk && operation === "delete" && line.startsWith("-")) {
      inHunk = true;
      before = 1;
    }
    if (!inHunk || !/^[ +-]/.test(line)) continue;
    const kind = line[0] === "+" ? "add" : line[0] === "-" ? "remove" : "same";
    if (lines.length < MAX_LINES) {
      lines.push({
        kind,
        text: line.slice(1),
        line: kind === "remove" ? before : after,
        oldPath: kind === "remove" && left ? left : undefined,
      });
    } else clipped = true;
    if (kind === "add") added++;
    if (kind === "remove") removed++;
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
  return result;
}

function changes(item: Tool, id: string): FileChange[] {
  const d = item.detail;
  if (item.status !== "completed") return [];
  if (d.type === "write") {
    const content = d.content?.replace(daemonCut, "") ?? "";
    const incomplete = content !== d.content;
    const rows = split(content);
    const written = file(
      id,
      d.filePath,
      rows.map((text, i) => ({
        kind: "same",
        text,
        line: i + 1,
        truncated: incomplete && i === rows.length - 1 && !content.endsWith("\n"),
      })),
      incomplete,
    );
    written.operation = "write";
    return [written];
  }
  if (d.type !== "edit") return [];
  if (d.unifiedDiff) {
    const files = patch(d.unifiedDiff.replace(daemonCut, "\n...[truncated]"), id, d.filePath);
    if (files.length) return files;
  }
  const original = d.oldString ?? "",
    replacement = d.newString ?? "";
  const oldText = original.replace(daemonCut, ""),
    newText = replacement.replace(daemonCut, "");
  const partial = oldText !== original || newText !== replacement;
  const removed = lineCount(oldText),
    added = lineCount(newText);
  if (!removed && !added)
    return partial || (d.oldString == null && d.newString == null)
      ? [file(id, d.filePath, [], true)]
      : [];
  // Keep examples of both sides even when either half alone exceeds the preview.
  const oldLimit = Math.min(removed, Math.max(MAX_LINES / 2, MAX_LINES - added));
  const lines: EditLine[] = [
    ...split(oldText)
      .slice(0, oldLimit)
      .map((text) => ({ kind: "remove" as const, text })),
    ...split(newText)
      .slice(0, MAX_LINES - oldLimit)
      .map((text) => ({ kind: "add" as const, text })),
  ];
  if (oldText !== original && removed && removed <= oldLimit && !oldText.endsWith("\n"))
    lines[removed - 1].truncated = true;
  if (
    newText !== replacement &&
    added &&
    oldLimit + added <= lines.length &&
    !newText.endsWith("\n")
  )
    lines[oldLimit + added - 1].truncated = true;
  const change = file(id, d.filePath, lines, partial);
  change.clipped ||= removed + added > MAX_LINES;
  return [{ ...change, removed, added }];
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
  let unbound: Turn | undefined;
  const pending = new Map<string, Step>();
  for (const { item, seqStart, turnId } of page.entries) {
    const id = page.epoch + ":" + seqStart;
    const trigger =
      item.type === "user_message" ||
      item.type === "provider_switch" ||
      (item.type === "tool_call" && triggers.has(item.name));
    let turn = turnId
      ? (known.get(turnId) ?? (!trigger ? unbound : undefined))
      : trigger
        ? undefined
        : turns.at(-1);
    if (!turn) {
      turn = {
        id: turnId ? page.epoch + ":turn:" + turnId : id,
        prompt: "",
        steps: [],
        changes: [],
      };
      turns.push(turn);
      unbound = turnId ? undefined : turn;
    }
    if (turnId) {
      known.set(turnId, turn);
      unbound = undefined;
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

export interface ReviewWindow {
  turns: Turn[];
  epoch: string;
  cursor: Page["startCursor"];
}
export class InvalidReviewWindow extends Error {}

// Whole-turn pages meet at an exclusive sequence boundary. A retired
// cursor or changed epoch must never splice two conversation versions.
export function reviewWindow(page: Page, agentId: string, current?: ReviewWindow): ReviewWindow {
  if (page.error) throw new Error("暂时无法读取记录");
  if (
    page.agentId !== agentId ||
    page.gap ||
    page.staleCursor ||
    (!current && page.direction !== "tail")
  )
    throw new InvalidReviewWindow("审阅记录已变更");
  const cursor = page.hasOlder ? page.startCursor : null;
  if (page.hasOlder && (!cursor || cursor.epoch !== page.epoch))
    throw new InvalidReviewWindow("缺少有效的历史位置");
  if (current) {
    const boundary = current.cursor;
    if (
      !boundary ||
      page.direction !== "before" ||
      page.reset ||
      page.epoch !== current.epoch ||
      (cursor && cursor.seq >= boundary.seq) ||
      page.entries.some((entry) => entry.seqStart >= boundary.seq)
    )
      throw new InvalidReviewWindow("历史位置已过期");
  }
  const turns = projectHistory(page);
  if (current) {
    const ids = new Set(current.turns.map((turn) => turn.id));
    if (turns.some((turn) => ids.has(turn.id))) throw new InvalidReviewWindow("历史轮次重叠");
    turns.push(...current.turns);
  }
  return { turns, epoch: page.epoch, cursor };
}

export function reviewIndex(turns: Turn[], wanted: string | undefined, inline: boolean) {
  if (wanted) return turns.findIndex((turn) => turn.id === wanted);
  if (inline) {
    for (let i = turns.length - 1; i >= 0; i--) if (turns[i].changes.length) return i;
  }
  return turns.length - 1;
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

export interface FileGroup {
  label: string;
  title: string;
  edits: FileChange[];
  id: string;
  mark: string;
}

// Keep each edit as separate evidence. Combining their text would imply a
// final Git diff, losing intermediate replacements and original line numbers.
export function groupFiles(changes: FileChange[]): FileGroup[] {
  const paths = new Map<string, FileGroup>();
  for (const edit of changes) {
    const path = edit.label.replace(/\\/g, "/");
    let group = paths.get(path);
    if (!group) {
      group = { label: edit.label, title: path, edits: [], id: edit.id, mark: edit.id };
      paths.set(path, group);
    }
    group.edits.push(edit);
  }
  const groups = [...paths.values()];
  const counts = new Map<string, number>();
  const parts = groups.map((group) => group.title.split("/"));
  for (const names of parts) {
    for (let i = names.length - 1; i >= 0; i--) {
      const suffix = names.slice(i).join("/");
      counts.set(suffix, (counts.get(suffix) ?? 0) + 1);
    }
  }
  groups.forEach((group, index) => {
    const names = parts[index];
    for (let i = names.length - 1; i >= 0; i--) {
      const suffix = names.slice(i).join("/");
      if (counts.get(suffix) === 1) {
        group.title = suffix;
        break;
      }
    }
    // Single-edit files retain their existing persisted progress. A new
    // edit of an already reviewed path must make the group unread again.
    if (group.edits.length > 1) group.mark = JSON.stringify(group.edits.map((edit) => edit.id));
  });
  return groups;
}

export function selectedEdit(file: FileChange, picked: Set<string>) {
  return picked.has(file.id) || [...picked].some((key) => key.startsWith(file.id + ":"));
}

export function quoteSelection(
  groups: FileGroup[],
  picked: Set<string>,
  defaultFile: FileChange | undefined,
  previousTurns: number,
) {
  const quotes: string[] = [];
  if (!picked.size && defaultFile) quotes.push(defaultFile.label);
  for (const group of groups) {
    if (group.edits.some((file) => picked.has(file.id))) quotes.push(group.label);
    group.edits.forEach((file, index) => {
      let first = true;
      file.lines.forEach((line, i) => {
        if (!picked.has(file.id + ":" + i) || line.kind === "header") return;
        if (first && group.edits.length > 1)
          quotes.push("第 " + (index + 1) + " 次编辑（共 " + group.edits.length + " 次）");
        first = false;
        quotes.push(citation(file.label, line));
      });
    });
  }
  if (quotes.length && previousTurns > 0) quotes.unshift("历史改动（" + previousTurns + " 轮前）");
  return quotes.join("\n");
}

// Pair equal blocks by position. For uneven blocks require the same
// explicit line number on both sides of the edit.
export function partner(lines: EditLine[], index: number) {
  const row = lines[index];
  if (!row || (row.kind !== "add" && row.kind !== "remove") || row.truncated) return -1;
  let first = index;
  while (first > 0 && lines[first - 1].kind === row.kind) first--;
  let removed = first;
  if (row.kind === "add") while (removed > 0 && lines[removed - 1].kind === "remove") removed--;
  let added = removed;
  while (lines[added]?.kind === "remove") added++;
  let end = added;
  while (lines[end]?.kind === "add") end++;
  const other = row.kind === "add" ? removed + (index - first) : added + (index - first);
  if (removed === added || added === end || other >= end || (row.kind === "add" && other >= added))
    return -1;
  const opposite = lines[other];
  if (!opposite?.text.trim() || opposite.truncated) return -1;
  if (added - removed !== end - added && (row.line == null || row.line !== opposite.line))
    return -1;
  return other;
}
