import { useState } from "react";
import { Pressable, Text, View, Platform } from "react-native";
import { useComposers, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { citation, partner, type FileChange, type EditLine, type Turn } from "./history";
import { appendQuote, undoQuote, type Insertion } from "./session";

export type Theme = PluginAgentPanelProps["theme"];
export const row = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
export const flex = { flex: 1, minWidth: 0 };
const mono = Platform.OS === "ios" ? "Menlo" : "monospace";

export function basename(path: string) {
  return path.split(/[\\/]/).pop() || path;
}

export function Stats({ files, theme }: { files: FileChange[]; theme: Theme }) {
  const plus = files.reduce((sum, f) => sum + f.added, 0);
  const minus = files.reduce((sum, f) => sum + f.removed, 0);
  const partial = files.some((f) => f.incomplete);
  if (!plus && !minus && !partial) return null;
  const style = { fontSize: theme.fontSize?.sm ?? 12, fontFamily: mono };
  return (
    <View style={row}>
      {partial ? (
        <Text style={{ color: theme.colors.statusWarning, fontSize: style.fontSize }}>部分</Text>
      ) : null}
      <Text style={[style, { color: theme.colors.statusSuccess }]}>+{plus}</Text>
      <Text style={[style, { color: theme.colors.statusDanger }]}>−{minus}</Text>
    </View>
  );
}

const empty = new Set<string>();
export function useSelection(target: DraftTarget, turn: Turn) {
  const cache = useQueryClient();
  const key = ["t3code", "pick", target.hostId, target.agentId, turn.id];
  const { data } = useQuery<Set<string>>({
    queryKey: key,
    queryFn: () => empty,
    enabled: false,
    gcTime: 300000,
  });
  const picked = new Set<string>();
  for (const id of data ?? empty) {
    if (
      turn.changes.some(
        (f) =>
          id === f.id || (id.startsWith(f.id + ":") && f.lines[Number(id.slice(f.id.length + 1))]),
      )
    )
      picked.add(id);
  }
  function toggle(id: string) {
    cache.setQueryData<Set<string>>(key, (old) => {
      const next = new Set(old ?? empty);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  return { picked, toggle, clear: () => cache.setQueryData(key, empty) };
}
type Selection = ReturnType<typeof useSelection>;

export interface DraftTarget {
  agentId: string;
  hostId: string;
  theme: Theme;
  compact: boolean;
  close?: () => void;
  inline?: boolean;
}

export function DraftActions({
  target,
  files,
  selection,
  defaultFile,
  preview,
}: {
  target: DraftTarget;
  files: FileChange[];
  selection: Selection;
  defaultFile?: FileChange;
  preview?: boolean;
}) {
  const { agentId, hostId, theme, compact, close } = target;
  const { picked, clear } = selection;
  const toast = useToast();
  const [composer] = useComposers({ agentId });
  const cache = useQueryClient();
  const key = ["t3code", "last-quote", hostId, agentId];
  const { data: last } = useQuery<Insertion | null>({
    queryKey: key,
    queryFn: () => null,
    enabled: false,
    gcTime: 60000,
  });
  const c = theme.colors;
  const size = theme.fontSize?.sm ?? 12;
  const height = compact ? 44 : 36;
  const canUndo = !!(last && composer?.prompt.startsWith(last.text, last.offset));
  const count = picked.size;
  function undo() {
    if (!composer || !last) return;
    const restored = undoQuote(composer.prompt, last);
    if (restored === null) return;
    composer.setPrompt(restored);
    cache.setQueryData(key, null);
  }
  function insert() {
    if (!composer) {
      toast.error("请打开原会话后重试");
      return;
    }
    const quotes: string[] = [];
    for (const file of files) {
      if (picked.has(file.id)) quotes.push(file.label);
      file.lines.forEach((line, i) => {
        if (picked.has(file.id + ":" + i)) quotes.push(citation(file.label, line));
      });
    }
    if (!count && defaultFile) quotes.push(defaultFile.label);
    if (!quotes.length) return;
    const addition = appendQuote(composer.prompt, quotes.join("\n"));
    const next = composer.prompt + addition.text;
    composer.setPrompt(next);
    cache.setQueryData(key, addition);
    clear();
    if (compact) close?.();
    void composer
      .focus({ selection: { start: next.length, end: next.length } })
      .catch(() => toast.show("已追加到原会话的草稿"));
  }
  let label = count ? "引用 " + count + " 项" : "引用文件";
  let pair: string | undefined;
  let peer: EditLine | undefined;
  let delta: string[] | undefined;
  let quick: string[] | undefined;
  if (!count && !compact && preview && defaultFile && !canUndo) {
    // Offer a one-click comparison only for a short replacement visible in the preview.
    const { lines, id } = defaultFile;
    const sample = lines
      .map((line, i) => ({ line, i }))
      .filter(({ line }) => line.kind === "add" || line.kind === "remove")
      .slice(0, 5);
    for (const { line, i } of sample) {
      if (line.kind !== "remove" || !line.text.trim()) continue;
      const j = partner(lines, i);
      if (!sample.some((entry) => entry.i === j)) continue;
      delta = shortChange(line.text, lines[j].text);
      if (!delta) continue;
      quick = [id + ":" + i, id + ":" + j];
      break;
    }
  }
  if (count === 1) {
    const [key] = picked;
    const file = files.find((f) => key.startsWith(f.id + ":"));
    const index = Number(key.split(":").pop());
    const line = file?.lines[index];
    if (line) {
      const which = line.kind === "remove" ? "修改前" : line.kind === "add" ? "修改后" : "原文";
      label = "引用" + which + (line.line != null ? " · " + line.line : "");
      if (file && (line.kind === "remove" || line.kind === "add")) {
        const otherIndex = partner(file.lines, index);
        if (otherIndex >= 0) {
          pair = file.id + ":" + otherIndex;
          peer = file.lines[otherIndex];
          delta =
            line.kind === "remove"
              ? shortChange(line.text, peer.text)
              : shortChange(peer.text, line.text);
        }
      }
    }
  }
  return (
    <View style={[row, { gap: compact ? 9 : 13, minHeight: height, flexShrink: 1 }]}>
      {(pair || quick) && !compact ? (
        <Pressable
          accessibilityRole="button"
          testID={quick ? "t3-compare" : "t3-pair"}
          accessibilityLabel={
            quick ? "选中前后两行" : peer?.kind === "remove" ? "补选修改前" : "补选修改后"
          }
          onPress={() => {
            if (quick) quick.forEach(selection.toggle);
            else if (pair) selection.toggle(pair);
          }}
          style={[row, { gap: 5, minHeight: height }]}
        >
          {delta ? (
            <View
              style={[
                row,
                {
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 3,
                  borderRadius: 6,
                  backgroundColor: c.surface2,
                },
              ]}
            >
              <Text
                style={{
                  fontFamily: mono,
                  fontSize: size,
                  fontWeight: "600",
                  color: c.statusDanger,
                }}
              >
                {delta[0]}
              </Text>
              <Icon name="ArrowRight" size={13} color={c.foregroundMuted} />
              <Text
                style={{
                  fontFamily: mono,
                  fontSize: size,
                  fontWeight: "600",
                  color: c.statusSuccess,
                }}
              >
                {delta[1]}
              </Text>
            </View>
          ) : (
            <Icon name="ArrowLeftRight" size={14} color={c.foregroundMuted} />
          )}
          <Text style={{ fontSize: size, color: c.foregroundMuted }}>
            {quick ? "选中前后两行" : peer?.kind === "remove" ? "补选修改前" : "补选修改后"}
          </Text>
        </Pressable>
      ) : null}
      {count || canUndo ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={count ? "清空选择" : "撤销引用"}
          onPress={count ? clear : undo}
          style={[
            row,
            {
              minHeight: height,
              minWidth: compact ? 44 : undefined,
              justifyContent: "center",
              gap: 4,
            },
          ]}
        >
          {count && compact ? (
            <Icon name="X" size={17} color={c.foregroundMuted} />
          ) : (
            <Text style={{ fontSize: size, color: c.foregroundMuted }}>
              {count ? "清空" : "撤销引用"}
            </Text>
          )}
        </Pressable>
      ) : null}
      {count || defaultFile ? (
        <Pressable
          testID="t3-quote"
          accessibilityRole="button"
          onPress={insert}
          style={{ minHeight: height, justifyContent: "center", flexShrink: 1 }}
        >
          <View
            style={[
              row,
              {
                borderRadius: 7,
                paddingHorizontal: count ? 10 : 0,
                paddingVertical: 6,
                gap: 5,
                backgroundColor: count ? c.accent : "transparent",
              },
            ]}
          >
            <Icon name="Quote" size={14} color={count ? c.accentForeground : c.accent} />
            <Text
              numberOfLines={1}
              style={{
                fontSize: size,
                color: count ? c.accentForeground : c.accent,
                fontWeight: "600",
                flexShrink: 1,
              }}
            >
              {label}
            </Text>
          </View>
        </Pressable>
      ) : null}
    </View>
  );
}

// Emphasize the changed run of an adjacent replacement, at word boundaries.
function changedSpan(text: string, other: string) {
  let a = 0,
    b = 0;
  const length = Math.min(text.length, other.length);
  while (a < length && text[a] === other[a]) a++;
  while (b < length - a && text[text.length - 1 - b] === other[other.length - 1 - b]) b++;
  while (a > 0 && /\w/.test(text[a - 1]) && /\w/.test(text[a] ?? "")) a--;
  while (b > 0 && /\w/.test(text[text.length - b]) && /\w/.test(text[text.length - b - 1] ?? ""))
    b--;
  if (a + b < 4 || a + b >= text.length) return;
  return [text.slice(0, a), text.slice(a, text.length - b), text.slice(text.length - b)];
}

function shortChange(before: string, after: string) {
  const old = changedSpan(before, after)?.[1].trim(),
    next = changedSpan(after, before)?.[1].trim();
  if (old && next && old !== next && old.length + next.length <= 18) return [old, next];
}

function CodeRow({
  line,
  theme,
  chosen,
  toggle,
  compact,
  preview,
  compare,
}: {
  compare?: string;
  line: EditLine;
  theme: Theme;
  chosen: boolean;
  toggle: () => void;
  compact: boolean;
  preview: boolean;
}) {
  const c = theme.colors;
  const header = line.kind === "header";
  const changed = line.kind === "add" || line.kind === "remove";
  const color =
    line.kind === "add"
      ? c.statusSuccess
      : line.kind === "remove"
        ? c.statusDanger
        : c.foregroundMuted;
  const sign = { add: "+", remove: "−", same: " ", header: "" }[line.kind];
  const size = (theme.fontSize?.sm ?? 12) + (compact ? 0 : 1);
  const code = line.text + (line.truncated ? "…" : "");
  const disabled = header || !line.text.trim();
  const emphasis = compare == null ? undefined : changedSpan(code, compare);
  function codePart(value: string) {
    return value
      .split(
        /(\b(?:function|const|return|if|else|false|true|export|let|async|await|import|from|def|class|type|interface|new|var|for|of|in|fn|pub|use)\b)/g,
      )
      .map((token, i) =>
        i % 2 ? (
          <Text
            key={i}
            style={{ color: c.accent, fontFamily: mono, fontSize: size, fontWeight: "600" }}
          >
            {token}
          </Text>
        ) : (
          token
        ),
      );
  }
  return (
    <Pressable
      accessibilityRole={disabled ? "text" : "checkbox"}
      accessibilityLabel={disabled ? undefined : (line.line ?? "") + " " + sign + " " + code}
      aria-checked={disabled ? undefined : chosen}
      accessibilityState={disabled ? undefined : { checked: chosen }}
      disabled={disabled}
      onPress={toggle}
      style={({ pressed }) => [
        row,
        {
          minHeight: compact && !disabled ? 44 : header ? 25 : 32,
          paddingVertical: 5,
          paddingRight: 9,
          paddingLeft: 7,
          borderLeftWidth: 3,
          borderLeftColor: chosen ? c.accent : "transparent",
          backgroundColor: pressed ? c.surface2 : header ? c.surface1 : c.surface0,
        },
      ]}
    >
      {changed || chosen ? (
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            bottom: 0,
            backgroundColor: chosen ? c.accent : color,
            opacity: chosen ? 0.14 : 0.075,
          }}
        />
      ) : null}
      {!header ? (
        <View style={[row, { minWidth: 43, gap: 6, justifyContent: "flex-end" }]}>
          <Text
            style={{
              fontFamily: mono,
              color: chosen ? c.accent : c.foregroundMuted,
              fontSize: size,
            }}
          >
            {line.line ?? ""}
          </Text>
          <Text style={{ fontSize: size, fontFamily: mono, width: 13, textAlign: "center", color }}>
            {sign}
          </Text>
        </View>
      ) : null}
      <Text
        numberOfLines={preview ? 3 : undefined}
        style={[
          flex,
          {
            color: header ? c.foregroundMuted : c.foreground,
            fontFamily: mono,
            fontSize: size,
            lineHeight: size + 6,
          },
        ]}
      >
        {header ? (
          code
        ) : emphasis ? (
          <>
            {codePart(emphasis[0])}
            <Text
              style={{
                fontFamily: mono,
                fontSize: size,
                fontWeight: "700",
                color,
                backgroundColor: color + "24",
              }}
            >
              {emphasis[1]}
            </Text>
            {codePart(emphasis[2])}
          </>
        ) : (
          codePart(code || " ")
        )}
      </Text>
      {!header ? (
        <View style={{ width: 14 }}>
          {chosen ? <Icon name="Check" size={14} color={c.accent} /> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

export function Lines({
  file,
  target,
  selection,
  preview = false,
  selectedOnly = false,
  flat = false,
}: {
  file: FileChange;
  target: DraftTarget;
  selection: Selection;
  preview?: boolean;
  selectedOnly?: boolean;
  flat?: boolean;
}) {
  const [expanded, more] = useState(32);
  const limit = Math.max(
    expanded,
    ...file.lines.map((_, i) => (selection.picked.has(file.id + ":" + i) ? i + 1 : 0)),
  );
  const { theme, compact } = target;
  const size = theme.fontSize?.sm ?? 12;
  const c = theme.colors;
  const indexed = file.lines.map((line, i) => ({ line, i }));
  const changed = indexed.filter(({ line }) => line.kind === "add" || line.kind === "remove");
  const sample = changed.length ? changed : indexed.filter(({ line }) => line.kind === "same");
  const count = compact ? 3 : 5;
  const first = sample.slice(0, count);
  const singleHeader = flat && indexed.filter(({ line }) => line.kind === "header").length === 1;
  const visible = preview
    ? indexed.filter(
        (item) =>
          (!selectedOnly && first.includes(item)) || selection.picked.has(file.id + ":" + item.i),
      )
    : indexed.slice(0, limit).filter(({ line }) => !singleHeader || line.kind !== "header");
  return (
    <View>
      {file.previous && !selectedOnly ? (
        <Text style={{ padding: 10, color: c.foregroundMuted, fontSize: size }}>
          原路径 {file.previous}
        </Text>
      ) : null}
      {!file.lines.length && !selectedOnly ? (
        <Text style={{ padding: 12, color: c.foregroundMuted, fontSize: size }}>
          {file.operation === "move"
            ? "文件已重命名"
            : file.operation === "delete"
              ? "文件已删除"
              : "新增文件"}{" "}
          · 无可预览的代码
        </Text>
      ) : null}
      {visible.map(({ line, i }) => {
        const key = file.id + ":" + i;
        const other = file.lines[partner(file.lines, i)];
        return (
          <CodeRow
            key={key}
            line={line}
            compare={other?.text}
            theme={theme}
            compact={compact}
            preview={preview}
            chosen={selection.picked.has(key)}
            toggle={() => selection.toggle(key)}
          />
        );
      })}
      {!preview && indexed.length > limit ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => more(limit + 32)}
          style={{ padding: 12 }}
        >
          <Text style={{ fontSize: size, color: c.accent }}>
            继续展开 · 还剩 {indexed.length - limit} 行
          </Text>
        </Pressable>
      ) : null}
      {file.clipped && !selectedOnly ? (
        <Text style={{ color: c.foregroundMuted, fontSize: size, padding: 8 }}>
          {file.incomplete
            ? "上游记录不完整，只统计已收到的内容"
            : "预览已截断，统计包含未展示的行"}
        </Text>
      ) : null}
    </View>
  );
}

export function Change({
  file,
  target,
  selection,
  read,
  toggle,
  first,
}: {
  file: FileChange;
  target: DraftTarget;
  selection: Selection;
  read: boolean;
  toggle: () => void;
  first: boolean;
}) {
  const selectedCount = [...selection.picked].filter(
    (id) => id === file.id || id.startsWith(file.id + ":"),
  ).length;
  const [expanded, expand] = useState(first || selectedCount > 0);
  const { theme, compact } = target;
  const c = theme.colors;
  const size = theme.fontSize?.sm ?? 12;
  const selected = selection.picked.has(file.id);
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 10, overflow: "hidden" }}>
      <Pressable
        accessibilityRole="button"
        aria-expanded={expanded}
        accessibilityState={{ expanded }}
        onPress={() => expand(!expanded)}
        style={[row, { paddingHorizontal: 11, minHeight: 44, backgroundColor: c.surface1 }]}
      >
        <Icon
          name={read ? "CircleCheck" : expanded ? "ChevronDown" : "ChevronRight"}
          color={read ? c.statusSuccess : c.foregroundMuted}
          size={15}
        />
        <Text
          numberOfLines={1}
          style={[
            flex,
            { color: c.foreground, fontSize: theme.fontSize?.base ?? 14, fontWeight: "600" },
          ]}
        >
          {basename(file.label)}
        </Text>
        {selectedCount > 0 ? (
          <Text style={{ fontSize: size, color: c.accent, fontWeight: "500" }}>
            已选 {selectedCount} 项
          </Text>
        ) : null}
        <Stats files={[file]} theme={theme} />
      </Pressable>
      {expanded ? (
        <View>
          {file.label !== basename(file.label) ? (
            <Text
              numberOfLines={1}
              ellipsizeMode="middle"
              style={{ padding: 9, fontSize: size, color: c.foregroundMuted }}
            >
              {file.label}
            </Text>
          ) : null}
          <Lines file={file} target={target} selection={selection} />
          <View
            style={[
              row,
              {
                borderTopWidth: 1,
                borderColor: c.border,
                paddingHorizontal: 12,
                justifyContent: "space-between",
              },
            ]}
          >
            <Pressable
              accessibilityRole="checkbox"
              aria-checked={selected}
              accessibilityState={{ checked: selected }}
              onPress={() => selection.toggle(file.id)}
              style={[row, { minHeight: compact ? 44 : 38 }]}
            >
              <Icon name={selected ? "Check" : "Plus"} color={c.accent} size={14} />
              <Text style={{ fontSize: size, color: c.accent }}>
                {selected ? "已选文件" : "选择文件"}
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                toggle();
                expand(read);
              }}
              style={[row, { minHeight: compact ? 44 : 38 }]}
            >
              <Icon name="Check" color={c.foregroundMuted} size={14} />
              <Text style={{ fontSize: size, color: c.foregroundMuted }}>
                {read ? "撤销已阅" : "标为已阅"}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </View>
  );
}
