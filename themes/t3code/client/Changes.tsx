import { useState } from "react";
import { Pressable, Text, View, Platform } from "react-native";
import { useComposers, type PluginAgentPanelProps } from "@getpaseo/plugin/client";
import { Icon, useToast } from "@getpaseo/plugin/client/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { citation, type FileChange, type EditLine } from "./history";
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
  if (!plus && !minus) return null;
  const style = { fontSize: theme.fontSize?.sm ?? 12, fontFamily: mono };
  return (
    <View style={row}>
      <Text style={[style, { color: theme.colors.statusSuccess }]}>+{plus}</Text>
      <Text style={[style, { color: theme.colors.statusDanger }]}>−{minus}</Text>
    </View>
  );
}

export function useSelection() {
  const [picked, set] = useState(new Set<string>());
  function toggle(key: string) {
    set((old) => {
      const next = new Set(old);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return { picked, toggle, clear: () => set(new Set()) };
}
type Selection = ReturnType<typeof useSelection>;

export interface DraftTarget {
  agentId: string;
  hostId: string;
  theme: Theme;
  compact: boolean;
  close?: () => void;
}

export function DraftActions({
  target,
  files,
  selection,
  defaultFile,
}: {
  target: DraftTarget;
  files: FileChange[];
  selection: Selection;
  defaultFile?: FileChange;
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
  const height = compact ? 44 : 34;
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
  let label = count ? "引用所选 · " + count : "引用文件";
  if (count === 1) {
    const [key] = picked;
    const file = files.find((f) => key.startsWith(f.id + ":"));
    const line = file?.lines[Number(key.split(":").pop())]?.line;
    label = line != null ? "引用第 " + line + " 行" : file ? "引用所选行" : "引用文件";
  }
  return (
    <View style={[row, { gap: 12, minHeight: height }]}>
      {count || canUndo ? (
        <Pressable
          accessibilityRole="button"
          onPress={count ? clear : undo}
          style={[row, { minHeight: height }]}
        >
          <Text style={{ fontSize: size, color: c.foregroundMuted }}>
            {count ? "清空选择" : "撤销引用"}
          </Text>
        </Pressable>
      ) : null}
      {count || defaultFile ? (
        <Pressable
          testID="t3-quote"
          accessibilityRole="button"
          onPress={insert}
          style={[row, { minHeight: height, gap: 5 }]}
        >
          <Icon name="Quote" size={14} color={c.accent} />
          <Text style={{ fontSize: size, color: c.accent, fontWeight: "600" }}>{label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function CodeRow({
  line,
  theme,
  chosen,
  toggle,
  compact,
  preview,
}: {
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
  const size = theme.fontSize?.sm ?? 12;
  const code = line.text + (line.truncated ? "…" : "");
  const disabled = header || !line.text.trim();
  return (
    <Pressable
      accessibilityRole={disabled ? "text" : "checkbox"}
      accessibilityLabel={disabled ? undefined : (line.line ?? "") + " " + sign + " " + code}
      accessibilityState={disabled ? undefined : { checked: chosen }}
      disabled={disabled}
      onPress={toggle}
      style={({ pressed }) => [
        row,
        {
          minHeight: compact && !disabled ? 44 : header ? 25 : 29,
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
            opacity: chosen ? 0.17 : 0.085,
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
        {header
          ? code
          : (code || " ")
              .split(
                /(\b(?:function|const|return|if|else|false|true|export|let|async|await|import|from)\b)/g,
              )
              .map((token, i) =>
                i % 2 ? (
                  <Text key={i} style={{ color: c.accent, fontWeight: "600" }}>
                    {token}
                  </Text>
                ) : (
                  token
                ),
              )}
      </Text>
      {chosen ? <Icon name="Check" size={14} color={c.accent} /> : null}
    </Pressable>
  );
}

export function Lines({
  file,
  target,
  selection,
  preview = false,
}: {
  file: FileChange;
  target: DraftTarget;
  selection: Selection;
  preview?: boolean;
}) {
  const [limit, more] = useState(32);
  const { theme, compact } = target;
  const size = theme.fontSize?.sm ?? 12;
  const c = theme.colors;
  const indexed = file.lines.map((line, i) => ({ line, i }));
  const changed = indexed.filter(({ line }) => line.kind === "add" || line.kind === "remove");
  const sample = changed.length ? changed : indexed.filter(({ line }) => line.kind === "same");
  const visible = preview ? sample.slice(0, compact ? 3 : 5) : indexed.slice(0, limit);
  return (
    <View>
      {visible.map(({ line, i }) => {
        const key = file.id + ":" + i;
        return (
          <CodeRow
            key={key}
            line={line}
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
      {file.clipped ? (
        <Text style={{ color: c.foregroundMuted, fontSize: size, padding: 8 }}>
          片段已截断，统计仅含可见内容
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
  const [expanded, expand] = useState(first);
  const { theme, compact } = target;
  const c = theme.colors;
  const size = theme.fontSize?.sm ?? 12;
  const selected = selection.picked.has(file.id);
  return (
    <View style={{ borderWidth: 1, borderColor: c.border, borderRadius: 10, overflow: "hidden" }}>
      <Pressable
        accessibilityRole="button"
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
