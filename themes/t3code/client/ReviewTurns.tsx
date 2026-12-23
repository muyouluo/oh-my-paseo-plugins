import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { groupFiles, type Turn, type FileGroup } from "./history";
import { accentInk } from "./palettes";
import type { ReviewHistory } from "./timeline";
import {
  Change,
  DraftActions,
  Edits,
  ReadAction,
  Stats,
  flex,
  row,
  type DraftTarget,
  type useSelection,
} from "./Changes";

const labels: Record<string, string> = {
  read: "读取",
  edit: "编辑",
  write: "写入",
  search: "搜索",
  shell: "命令",
};

export function Older({
  older,
  theme,
}: {
  older: ReviewHistory["older"];
  theme: DraftTarget["theme"];
}) {
  if (!older) return null;
  const c = theme.colors;
  const style = { color: accentInk(c), fontSize: theme.fontSize?.sm ?? 12 };
  return (
    <View style={[row, { justifyContent: "center", flexWrap: "wrap" }]}>
      <Pressable
        testID="t3-older"
        accessibilityRole="button"
        onPress={older.load}
        disabled={older.pending}
        style={[row, { minHeight: 44, paddingHorizontal: 8 }]}
      >
        <Text style={style}>
          {older.pending ? "正在读取…" : older.error ? "加载失败，重试" : "加载更早的轮次"}
        </Text>
      </Pressable>
      {older.error && !older.pending ? (
        <Pressable
          accessibilityRole="button"
          onPress={older.refresh}
          style={[row, { minHeight: 44 }]}
        >
          <Text style={style}>刷新记录</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function TurnList({
  turns,
  index,
  jump,
  target,
  older,
}: {
  older?: ReviewHistory["older"];
  turns: Turn[];
  index: number;
  jump: (i: number) => void;
  target: DraftTarget;
}) {
  const { theme, compact } = target;
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  return (
    <ScrollView
      testID="t3-turn-list"
      nestedScrollEnabled
      style={{
        maxHeight: target.short ? 146 : compact ? 206 : 246,
        backgroundColor: c.surface0,
        borderColor: c.border,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        flexShrink: 0,
      }}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 6, gap: 3 }}
    >
      {turns
        .map((t, i) => ({ t, i }))
        .reverse()
        .map(({ t, i }) => {
          const active = i === index;
          const failed = t.steps.some((s) => s.status === "failed");
          const groups = groupFiles(t.changes);
          return (
            <Pressable
              key={t.id}
              testID={"t3-turn-" + i}
              accessibilityRole="button"
              accessibilityLabel={`第 ${i + 1} 轮 · ${t.prompt || "较早的记录"} · ${groups.length} 个文件${failed ? " · 有失败操作" : ""}`}
              aria-selected={active}
              accessibilityState={{ selected: active }}
              onPress={() => jump(i)}
              style={({ pressed }) => [
                row,
                {
                  borderRadius: 7,
                  paddingHorizontal: target.tight ? 7 : 10,
                  paddingVertical: 8,
                  minHeight: 48,
                  backgroundColor: active ? c.accent + "16" : pressed ? c.surface2 : "transparent",
                },
              ]}
            >
              <Text
                style={{
                  fontSize: sm,
                  color: active ? accentInk(c) : c.foregroundMuted,
                  width: Math.max(22, String(turns.length).length * sm * 0.72),
                  fontVariant: ["tabular-nums"],
                }}
              >
                {String(i + 1).padStart(2, "0")}
              </Text>
              <View style={[flex, { gap: 3 }]}>
                <Text
                  numberOfLines={1}
                  style={{
                    color: c.foreground,
                    fontWeight: active ? "600" : "400",
                    fontSize: theme.fontSize?.base ?? 14,
                  }}
                >
                  {t.prompt || "较早的记录"}
                </Text>
                <Text
                  numberOfLines={1}
                  ellipsizeMode="middle"
                  style={{ fontSize: sm, color: failed ? c.statusDanger : c.foregroundMuted }}
                >
                  {failed ? "有失败操作 · " : ""}
                  {groups.length
                    ? groups.length === 1
                      ? groups[0].title
                      : groups[0].title + " 等 " + groups.length + " 个文件"
                    : t.steps.length
                      ? t.steps.length + " 次操作"
                      : "无改动"}
                </Text>
              </View>
              {!target.tight ? <Stats files={t.changes} theme={theme} /> : null}
              {active ? <Icon name="Check" color={c.accent} size={15} /> : null}
            </Pressable>
          );
        })}
      <Older theme={theme} older={older} />
    </ScrollView>
  );
}

function FileHeading({ group, target }: { group: FileGroup; target: DraftTarget }) {
  const [expanded, setExpanded] = useState(false);
  const { theme, compact, tight } = target;
  const c = theme.colors;
  const shortName = compact || tight ? group.title : group.label;
  const canExpand = group.label !== shortName || shortName.length > (tight ? 16 : 36);
  return (
    <Pressable
      accessibilityRole={canExpand ? "button" : "text"}
      accessibilityLabel={group.label}
      accessibilityHint={canExpand ? "展开或收起完整路径" : undefined}
      accessibilityState={canExpand ? { expanded } : undefined}
      disabled={!canExpand}
      onPress={() => setExpanded(!expanded)}
      style={[
        row,
        { paddingHorizontal: tight ? 10 : 14, paddingVertical: 7, minHeight: compact ? 44 : 38 },
      ]}
    >
      <Icon name="FileCode2" color={c.accent} size={16} />
      <Text
        numberOfLines={expanded ? undefined : 1}
        ellipsizeMode="middle"
        style={[
          flex,
          { color: c.foreground, fontSize: theme.fontSize?.sm ?? 12, fontWeight: "600" },
        ]}
      >
        {expanded ? group.label : shortName}
      </Text>
      {canExpand ? (
        <Icon name={expanded ? "ChevronUp" : "ChevronDown"} size={15} color={c.foregroundMuted} />
      ) : null}
    </Pressable>
  );
}

export function TurnBody({
  turn,
  groups,
  target,
  read,
  toggle,
  selection,
  narrow,
}: {
  selection: ReturnType<typeof useSelection>;
  narrow: boolean;
  turn: Turn;
  groups: FileGroup[];
  target: DraftTarget;
  read: Set<string>;
  toggle: (key: string) => Promise<boolean>;
}) {
  const { theme, compact } = target;
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const size = theme.fontSize?.base ?? 14;
  const { steps, changes } = turn;
  const [log, showLog] = useState(!changes.length);
  const single = groups.length === 1 ? groups[0] : undefined;
  const bodyHeight = target.short ? 140 : compact ? 315 : 368;

  const reviewed = groups.filter((f) => read.has(f.mark)).length;
  const failed = steps.filter((s) => s.status === "failed").length;
  return (
    <View style={target.inline ? { backgroundColor: c.surface0 } : flex}>
      <View
        style={[
          row,
          {
            gap: narrow ? 8 : 16,
            flexWrap: "wrap",
            paddingHorizontal: narrow ? 10 : 13,
            borderBottomWidth: 1,
            borderColor: c.border,
          },
        ]}
      >
        {["文件 " + groups.length, "操作 " + steps.length].map((label, i) => {
          const active = log === !!i;
          return (
            <Pressable
              accessibilityRole="button"
              aria-selected={active}
              accessibilityState={{ selected: active }}
              key={i}
              onPress={() => showLog(!!i)}
              style={{
                justifyContent: "center",
                minHeight: compact ? 44 : 38,
                borderBottomWidth: 2,
                borderColor: active ? c.accent : "transparent",
              }}
            >
              <Text style={{ fontSize: size, color: active ? c.foreground : c.foregroundMuted }}>
                {label}
              </Text>
            </Pressable>
          );
        })}
        <View style={flex} />
        {failed ? <Text style={{ color: c.statusDanger, fontSize: sm }}>{failed} 失败</Text> : null}
        {!log ? <Stats files={changes} theme={theme} /> : null}
      </View>
      <ScrollView
        nestedScrollEnabled
        style={[target.inline ? { maxHeight: bodyHeight } : flex, !log && { display: "none" }]}
        contentContainerStyle={{ padding: 11, gap: 9 }}
        keyboardShouldPersistTaps="handled"
      >
        {log
          ? steps.map((step) => (
              <View
                key={step.id}
                style={[row, { paddingVertical: 8, borderBottomWidth: 1, borderColor: c.border }]}
              >
                <Icon
                  name={
                    {
                      failed: "CircleAlert",
                      completed: "Check",
                      running: "Clock",
                      canceled: "Minus",
                    }[step.status]
                  }
                  color={
                    step.status === "failed"
                      ? c.statusDanger
                      : step.status === "completed"
                        ? c.statusSuccess
                        : c.foregroundMuted
                  }
                  size={15}
                />
                <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
                  {labels[step.kind] || step.kind}
                </Text>
                <Text selectable style={[flex, { fontSize: sm, color: c.foreground }]}>
                  {step.label}
                </Text>
              </View>
            ))
          : null}
        {!steps.length ? (
          <Text style={{ color: c.foregroundMuted, fontSize: size, padding: 6 }}>
            本轮没有工具记录。
          </Text>
        ) : null}
      </ScrollView>
      <ScrollView
        nestedScrollEnabled
        style={[target.inline ? { maxHeight: bodyHeight } : flex, log && { display: "none" }]}
        contentContainerStyle={{ padding: single ? 0 : 11, gap: 9 }}
        keyboardShouldPersistTaps="handled"
      >
        {changes.length > groups.length ? (
          <Text
            style={{
              color: c.foregroundMuted,
              fontSize: sm,
              paddingHorizontal: single ? 14 : 0,
              paddingTop: single ? 10 : 0,
            }}
          >
            {changes.length} 次编辑 · 增删行数按编辑累计
          </Text>
        ) : null}
        {single ? (
          <View>
            <FileHeading key={single.id} group={single} target={target} />
            <Edits group={single} selection={selection} target={target} />
          </View>
        ) : (
          groups.map((file, i) => (
            <Change
              key={file.id}
              group={file}
              target={target}
              selection={selection}
              first={i === 0}
              read={read.has(file.mark)}
              toggle={() => toggle(file.mark)}
            />
          ))
        )}
        {!changes.length ? (
          <Text style={{ color: c.foregroundMuted, fontSize: size, padding: 6 }}>
            本轮没有可展示的编辑片段。可在「更改」查看工作区差异。
          </Text>
        ) : null}
      </ScrollView>
      {!log && changes.length && !target.readOnly ? (
        <View
          style={[
            row,
            {
              borderTopWidth: 1,
              borderColor: c.border,
              paddingHorizontal: target.tight ? 9 : 13,
              paddingVertical: compact ? 2 : 5,
              gap: target.tight ? 4 : 8,
              rowGap: 0,
              flexWrap: "wrap",
            },
          ]}
        >
          {single ? (
            <View style={{ flexGrow: 1, flexShrink: 0, alignItems: "flex-start" }}>
              <ReadAction
                target={target}
                read={!!reviewed}
                toggle={() => toggle(single.mark)}
                single
              />
            </View>
          ) : (
            <View style={{ flexGrow: 1, flexShrink: 0, gap: 5 }}>
              <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
                {reviewed}/{groups.length} 已阅
              </Text>
              <View
                style={{
                  height: 3,
                  borderRadius: 2,
                  overflow: "hidden",
                  backgroundColor: c.surface2,
                }}
              >
                <View
                  style={{
                    height: 3,
                    width: `${(100 * reviewed) / groups.length}%`,
                    backgroundColor: c.statusSuccess,
                  }}
                />
              </View>
            </View>
          )}
          {!selection.picked.size && !narrow ? (
            <Text style={{ fontSize: sm, color: c.foregroundMuted }}>点选代码行引用</Text>
          ) : null}
          <DraftActions
            target={{ ...target, compact: narrow }}
            groups={groups}
            defaultFile={single?.edits[0]}
            selection={selection}
          />
        </View>
      ) : null}
    </View>
  );
}
