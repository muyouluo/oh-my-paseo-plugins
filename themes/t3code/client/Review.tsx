import { useReadMarks } from "./Preferences";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useHistory } from "./timeline";
import {
  useWorkspaceLayout,
  type PluginAgentPanelProps,
  type PluginChatFooterItemProps,
  type PluginWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { type Turn } from "./history";
import { reviewTarget } from "./session";
import {
  Change,
  DraftActions,
  Lines,
  Stats,
  basename,
  row,
  flex,
  useSelection,
  type DraftTarget,
} from "./Changes";

const labels: Record<string, string> = {
  read: "读取",
  edit: "编辑",
  write: "写入",
  search: "搜索",
  shell: "命令",
};

export function openReview(layout: PluginWorkspaceLayout, agentId: string, turnId?: string) {
  layout.open(
    { panelId: "review", params: turnId ? { agentId, turnId } : { agentId } },
    { placement: { type: "explorer" } },
  );
}

export function Review(props: PluginAgentPanelProps<{ turnId?: string }>) {
  const focused = useWorkspaceLayout(props.workspaceId, (state) => {
    const tab = state.tabs.find((t) => t.id === state.focusedTabId);
    return tab?.panelId === "paseo/agent" && typeof tab.params.agentId === "string"
      ? tab.params.agentId
      : null;
  });
  const { agentId } = props.params;
  const [binding, setBinding] = useState(() =>
    reviewTarget(null, agentId, props.revision, focused),
  );
  const current = reviewTarget(binding, agentId, props.revision, focused);
  if (current !== binding) setBinding(current);
  return (
    <Panel
      key={current.agentId}
      {...props}
      id={current.agentId}
      initial={current.agentId === agentId ? props.params.turnId : undefined}
    />
  );
}

export function ReviewLink({ theme, agentId, host, layout }: PluginChatFooterItemProps) {
  const { agent, query, busy, online } = useHistory(agentId, host.id);
  const turns = query.data;
  if (agent && online && !busy && query.isError)
    return (
      <Pressable
        accessibilityRole="button"
        style={[row, { padding: 12 }]}
        onPress={() => void query.refetch()}
      >
        <Icon name="RefreshCw" size={15} color={theme.colors.accent} />
        <Text style={{ color: theme.colors.accent }}>无法读取审阅记录，点此重试</Text>
      </Pressable>
    );
  if (!agent || !online || busy || !turns?.at(-1)?.changes.length) return null;
  return (
    <Desk
      key={agentId}
      workspaceId={agent.workspaceId}
      turns={turns}
      title={agent.title || "会话"}
      target={{ theme, agentId, hostId: host.id, compact: layout.compact, inline: true }}
    />
  );
}
function Panel({
  theme,
  id,
  host,
  layout,
  workspaceId,
  revision,
  initial,
}: PluginAgentPanelProps & { id: string; initial?: string }) {
  const { agent, query, busy, online } = useHistory(id, host.id);
  const workspace = useWorkspaceLayout(workspaceId);
  const c = theme.colors;
  const size = theme.fontSize?.base ?? 14;
  if (!online || !agent || busy || query.isError || !query.data?.length) {
    const message = !online
      ? "主机离线，连接后可继续审阅。"
      : !agent
        ? "会话暂不可用。"
        : busy
          ? "本轮正在执行，结束后可审阅。"
          : query.isError
            ? "暂时无法读取记录。"
            : query.isPending
              ? "正在读取记录…"
              : "这个会话还没有记录。";
    return (
      <View style={{ padding: 18, gap: 14 }}>
        <Text style={{ fontSize: size, color: c.foregroundMuted }}>{message}</Text>
        {query.isError ? (
          <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
            <Text style={{ fontSize: size, color: c.accent }}>重试</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }
  return (
    <Desk
      key={revision}
      initial={initial}
      workspaceId={workspaceId}
      turns={query.data}
      title={agent.title || "会话"}
      target={{
        theme,
        agentId: id,
        hostId: host.id,
        compact: layout.compact,
        close: layout.compact ? () => workspace.explorer.hide() : undefined,
      }}
    />
  );
}
type Mode = "summary" | "full" | "closed";
function Desk({
  turns,
  title,
  target,
  workspaceId,
  initial,
}: {
  turns: Turn[];
  title: string;
  target: DraftTarget;
  workspaceId: string;
  initial?: string;
}) {
  const workspace = useWorkspaceLayout(workspaceId);
  const [wanted, pick] = useState<string | undefined>(initial);
  const selected = turns.findIndex((t) => t.id === wanted);
  const index = selected < 0 ? turns.length - 1 : selected;
  const turn = turns[index];
  const { theme, inline, agentId } = target;
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const size = theme.fontSize?.base ?? 14;
  const [mode, show] = useState<Mode>(inline ? "closed" : "full");
  const [menu, setMenu] = useState(false);
  const [width, resize] = useState(inline ? 740 : 370);
  const compact = target.compact;
  const small = compact || width < 532;
  const height = compact ? 44 : 38;
  const full = mode === "full";

  const atEnd = index === turns.length - 1;
  const summary = inline && !full;
  const count = turn.changes.length;
  const failure = turn.steps.filter((s) => s.status === "failed").length;
  const selection = useSelection(target, turn);
  const chosen = turn.changes.filter((file) =>
    [...selection.picked].some((key) => key === file.id || key.startsWith(file.id + ":")),
  );
  const file = chosen[0] ?? turn.changes[0];
  const grouped = chosen.length > 1 || chosen.some((f) => selection.picked.has(f.id));
  const read = useReadMarks(target.hostId, agentId, turn.id);
  function jump(i: number) {
    pick(i === turns.length - 1 ? undefined : turns[i].id);
    setMenu(false);
    if (mode === "closed") show("summary");
  }
  function pin() {
    openReview(workspace, agentId, atEnd ? undefined : turn.id);
    show("closed");
    setMenu(false);
  }
  const actionStyle = {
    minHeight: height,
    justifyContent: "center",
    alignItems: "center",
    minWidth: compact ? 44 : 29,
  } as const;
  const openLabel = full ? "收起" : file ? "完整审阅" : turn.steps.length ? "查看操作" : "历史审阅";
  function open() {
    if (!full && !file && !turn.steps.length) {
      setMenu(true);
      return;
    }
    show(full ? (file ? "closed" : "summary") : "full");
  }
  // Keep the resting footer to one line. Navigation and code actions belong
  // in the expanded review, where the user has the context to use them.
  if (inline && mode === "closed" && file) {
    const paths = new Set(turn.changes.map((change) => change.label));
    const name = paths.size === 1 ? basename(file.label) : paths.size + " 个文件";
    return (
      <View
        style={[
          row,
          {
            marginVertical: 8,
            borderRadius: 10,
            backgroundColor: c.surface1,
            paddingHorizontal: 12,
            gap: 6,
          },
        ]}
      >
        <Pressable
          onPress={() => show("summary")}
          accessibilityRole="button"
          accessibilityLabel={"展开改动预览 " + name}
          accessibilityState={{ expanded: false }}
          testID="t3-preview"
          style={[row, flex, { minHeight: compact ? 44 : 40, gap: 8 }]}
        >
          <Icon name="FileCode2" size={16} color={c.foregroundMuted} />
          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            style={{ color: c.foreground, fontSize: sm, fontWeight: "500", flexShrink: 1 }}
          >
            {name}
          </Text>
          <Stats files={turn.changes} theme={theme} />
          {!compact && selection.picked.size > 0 ? (
            <Text style={{ fontSize: sm, color: c.accent }}>已选 {selection.picked.size}</Text>
          ) : null}
        </Pressable>
        <Pressable
          testID="t3-review-open"
          accessibilityRole="button"
          accessibilityLabel="完整审阅"
          onPress={open}
          style={[row, { minHeight: compact ? 44 : 40, gap: 3 }]}
        >
          <Text style={{ fontSize: sm, color: c.foregroundMuted }}>审阅</Text>
          <Icon name="ChevronRight" size={14} color={c.foregroundMuted} />
        </Pressable>
      </View>
    );
  }
  const actions = (
    <View style={[row, { gap: 3 }]}>
      {inline && !compact ? (
        <Pressable
          style={actionStyle}
          testID="t3-dock"
          accessibilityRole="button"
          accessibilityLabel="在侧栏审阅"
          onPress={pin}
        >
          <Icon name="PanelRightOpen" size={16} color={c.foregroundMuted} />
        </Pressable>
      ) : null}
      {inline ? (
        <Pressable
          testID="t3-review-open"
          accessibilityRole="button"
          accessibilityLabel={openLabel}
          onPress={open}
          style={[row, { minHeight: height, gap: 5, paddingHorizontal: 4 }]}
        >
          <Icon
            name={full ? "Minimize2" : file ? "Maximize2" : "List"}
            size={14}
            color={c.accent}
          />
          <Text style={{ fontSize: sm, fontWeight: "500", color: c.accent }}>{openLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
  const switcher = (
    <View style={[row, { gap: 0 }]}>
      {!summary ? (
        <Pressable
          style={actionStyle}
          accessibilityRole="button"
          accessibilityLabel="上一轮"
          disabled={!index}
          onPress={() => jump(index - 1)}
        >
          <Icon size={15} color={index ? c.foreground : c.border} name="ChevronLeft" />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="选择审阅轮次"
        aria-expanded={menu}
        accessibilityState={{ expanded: menu }}
        testID={menu ? undefined : "t3-turns"}
        style={[row, { gap: 5, minHeight: height, paddingHorizontal: 3 }]}
        onPress={() => setMenu(!menu)}
      >
        {summary ? <Icon name="History" size={15} color={c.foregroundMuted} /> : null}
        <Text style={{ fontSize: sm, fontVariant: ["tabular-nums"], color: c.foreground }}>
          {index + 1} / {turns.length}
        </Text>
        <Icon name={menu ? "ChevronUp" : "ChevronDown"} size={13} color={c.foregroundMuted} />
      </Pressable>
      {!summary ? (
        <Pressable
          style={actionStyle}
          accessibilityRole="button"
          accessibilityLabel="下一轮"
          disabled={atEnd}
          onPress={() => jump(index + 1)}
        >
          <Icon size={15} color={!atEnd ? c.foreground : c.border} name="ChevronRight" />
        </Pressable>
      ) : null}
    </View>
  );
  const label =
    summary && file
      ? grouped
        ? "已选 " + chosen.length + " 处改动"
        : basename(file.label)
      : summary
        ? turn.steps.length
          ? turn.steps.length + " 次操作"
          : "本轮无改动"
        : title;
  return (
    <View
      onLayout={(e) => resize(e.nativeEvent.layout.width)}
      style={
        inline
          ? {
              marginVertical: 10,
              borderWidth: 1,
              borderColor: c.border,
              borderRadius: 13,
              backgroundColor: c.surface1,
              overflow: "hidden",
            }
          : [flex, { backgroundColor: c.surface0 }]
      }
    >
      {menu ? (
        <>
          <Pressable
            testID="t3-turns"
            accessibilityRole="button"
            accessibilityLabel="返回审阅"
            aria-expanded={true}
            onPress={() => setMenu(false)}
            style={[row, { minHeight: height + 6, paddingHorizontal: 14 }]}
          >
            <Icon name="History" color={c.foregroundMuted} size={16} />
            <Text style={[flex, { color: c.foreground, fontSize: size, fontWeight: "600" }]}>
              选择轮次
            </Text>
            <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
              {index + 1} / {turns.length}
            </Text>
            <Icon name="X" color={c.foregroundMuted} size={16} />
          </Pressable>
          <TurnList turns={turns} index={index} jump={jump} target={target} />
        </>
      ) : null}
      <View style={[!inline && flex, menu && { display: "none" }]}>
        <View
          style={[
            row,
            { paddingHorizontal: small ? 9 : 13, minHeight: height + 5, gap: small ? 5 : 12 },
          ]}
        >
          {summary ? (
            <Pressable
              testID="t3-preview"
              accessibilityRole="button"
              aria-expanded={file ? mode !== "closed" : undefined}
              accessibilityState={file ? { expanded: mode !== "closed" } : undefined}
              style={[row, flex, { minHeight: height, gap: 7 }]}
              onPress={file ? () => show(mode === "closed" ? "summary" : "closed") : open}
            >
              {file ? (
                <Icon
                  name={mode === "closed" ? "ChevronRight" : "ChevronDown"}
                  size={14}
                  color={c.foregroundMuted}
                />
              ) : null}
              {!small || !file ? (
                <Icon
                  name={file ? "FileCode2" : turn.steps.length ? "Terminal" : "History"}
                  color={c.accent}
                  size={17}
                />
              ) : null}
              <Text
                numberOfLines={1}
                ellipsizeMode="middle"
                style={{ fontSize: size, color: c.foreground, fontWeight: "600", flexShrink: 1 }}
              >
                {label}
              </Text>
              {count > 1 && !grouped ? (
                <Text style={{ color: c.foregroundMuted, fontSize: sm }}>等 {count} 处</Text>
              ) : null}
              {!small ? <Stats files={turn.changes} theme={theme} /> : null}
              {failure && !small ? (
                <Text style={{ fontSize: sm, color: c.statusDanger }}>{failure} 失败</Text>
              ) : null}
            </Pressable>
          ) : null}
          {full && (!inline || !small) ? (
            <Text numberOfLines={1} style={[flex, { fontSize: sm, color: c.foregroundMuted }]}>
              {label}
            </Text>
          ) : null}
          {!summary || !small || !file || mode === "closed" ? switcher : null}
          {inline && full && small ? <View style={flex} /> : null}
          {actions}
        </View>

        {!atEnd || full ? (
          <View style={[row, { paddingHorizontal: 14, paddingBottom: 9 }]}>
            <Text
              numberOfLines={compact ? 1 : 2}
              style={[
                flex,
                {
                  fontSize: full ? size : sm,
                  color: full ? c.foreground : c.foregroundMuted,
                  fontWeight: full ? "600" : "400",
                },
              ]}
            >
              {turn.prompt || "较早的记录"}
            </Text>
            {!atEnd ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => jump(turns.length - 1)}
                style={{ paddingVertical: 6 }}
              >
                <Text style={{ fontSize: sm, color: c.accent }}>回到本轮</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {mode === "summary" && file ? (
          <View style={{ borderTopWidth: 1, borderColor: c.border }}>
            <ScrollView
              key={turn.id}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              style={{ maxHeight: compact ? 208 : 252 }}
            >
              {grouped ? (
                chosen.map((f) => {
                  const checked = selection.picked.has(f.id);
                  return (
                    <View key={f.id}>
                      <Pressable
                        accessibilityRole="checkbox"
                        aria-checked={checked}
                        accessibilityLabel={"引用文件 " + f.label}
                        onPress={() => selection.toggle(f.id)}
                        style={[row, { minHeight: compact ? 44 : 34, paddingHorizontal: 12 }]}
                      >
                        <Icon
                          name={checked ? "CircleCheck" : "FileCode2"}
                          size={15}
                          color={checked ? c.accent : c.foregroundMuted}
                        />
                        <Text
                          ellipsizeMode="middle"
                          numberOfLines={1}
                          style={[flex, { color: c.foreground, fontSize: sm }]}
                        >
                          {f.label}
                        </Text>
                        <Text
                          style={{ fontSize: sm, color: checked ? c.accent : c.foregroundMuted }}
                        >
                          {checked ? "已选文件" : "选择文件"}
                        </Text>
                      </Pressable>
                      <Lines file={f} target={target} selection={selection} preview selectedOnly />
                    </View>
                  );
                })
              ) : (
                <Lines key={file.id} file={file} target={target} selection={selection} preview />
              )}
            </ScrollView>
            <View
              style={[
                row,
                {
                  paddingHorizontal: small ? 9 : 14,
                  paddingVertical: 4,
                  borderTopWidth: 1,
                  borderColor: c.border,
                  minHeight: height,
                  gap: 8,
                  flexWrap: "wrap",
                },
              ]}
            >
              {small ? switcher : null}
              <View style={[row, flex]}>
                {small && !selection.picked.size ? (
                  <>
                    {width >= 360 ? <Stats files={turn.changes} theme={theme} /> : null}
                    <Text
                      style={{ fontSize: sm, color: c.foregroundMuted, flexShrink: 1 }}
                      numberOfLines={1}
                    >
                      点行多选
                    </Text>
                  </>
                ) : null}
                {!small ? (
                  <Text
                    numberOfLines={1}
                    style={[flex, { fontSize: sm, color: c.foregroundMuted }]}
                  >
                    {selection.picked.size
                      ? "已选 " + selection.picked.size + " 项 · 追加到原草稿"
                      : "点击代码行，可多选"}
                  </Text>
                ) : null}
              </View>
              <DraftActions
                target={{ ...target, compact: small }}
                files={turn.changes}
                selection={selection}
                defaultFile={file}
                preview
              />
            </View>
          </View>
        ) : null}
        {full ? (
          <TurnBody
            key={turn.id}
            turn={turn}
            target={target}
            narrow={small}
            read={read.picked}
            toggle={read.toggle}
            selection={selection}
          />
        ) : null}
      </View>
    </View>
  );
}
function TurnList({
  turns,
  index,
  jump,
  target,
}: {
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
        maxHeight: compact ? 206 : 246,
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
          return (
            <Pressable
              key={t.id}
              testID={"t3-turn-" + i}
              accessibilityRole="button"
              aria-selected={active}
              accessibilityState={{ selected: active }}
              onPress={() => jump(i)}
              style={({ pressed }) => [
                row,
                {
                  borderRadius: 7,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  minHeight: 48,
                  backgroundColor: active ? c.accent + "16" : pressed ? c.surface2 : "transparent",
                },
              ]}
            >
              <Text
                style={{
                  fontSize: sm,
                  color: active ? c.accent : c.foregroundMuted,
                  width: 22,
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
                  style={{ fontSize: sm, color: failed ? c.statusDanger : c.foregroundMuted }}
                >
                  {failed ? "有失败操作 · " : ""}
                  {t.changes.length
                    ? basename(t.changes[0].label) + " · " + t.changes.length + " 处改动"
                    : t.steps.length + " 次操作"}
                </Text>
              </View>
              <Stats files={t.changes} theme={theme} />
              {active ? <Icon name="Check" color={c.accent} size={15} /> : null}
            </Pressable>
          );
        })}
    </ScrollView>
  );
}
function TurnBody({
  turn,
  target,
  read,
  toggle,
  selection,
  narrow,
}: {
  selection: ReturnType<typeof useSelection>;
  narrow: boolean;
  turn: Turn;
  target: DraftTarget;
  read: Set<string>;
  toggle: (key: string) => void;
}) {
  const { theme, compact } = target;
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const size = theme.fontSize?.base ?? 14;
  const { steps, changes } = turn;
  const [log, showLog] = useState(!changes.length);
  const single = changes.length === 1 ? changes[0] : undefined;

  const reviewed = changes.filter((f) => read.has(f.id)).length;
  const failed = steps.filter((s) => s.status === "failed").length;
  return (
    <View style={target.inline ? { backgroundColor: c.surface0 } : flex}>
      <View
        style={[
          row,
          { gap: 16, paddingHorizontal: 13, borderBottomWidth: 1, borderColor: c.border },
        ]}
      >
        {["改动 " + changes.length, "操作 " + steps.length].map((label, i) => {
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
        <Stats files={changes} theme={theme} />
      </View>
      <ScrollView
        key={String(log)}
        nestedScrollEnabled
        style={target.inline ? { maxHeight: compact ? 315 : 368 } : flex}
        contentContainerStyle={{ padding: !log && single ? 0 : 11, gap: 9 }}
        keyboardShouldPersistTaps="handled"
      >
        {log ? (
          steps.map((step) => (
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
        ) : single ? (
          <View>
            <View style={[row, { paddingHorizontal: 14, paddingVertical: 10 }]}>
              <Icon name="FileCode2" color={c.accent} size={16} />
              <Text
                numberOfLines={1}
                ellipsizeMode="middle"
                style={[flex, { color: c.foreground, fontSize: sm, fontWeight: "600" }]}
              >
                {single.label}
              </Text>
            </View>
            <Lines file={single} selection={selection} target={target} flat />
          </View>
        ) : (
          changes.map((file, i) => (
            <Change
              key={file.id}
              file={file}
              target={target}
              selection={selection}
              first={i === 0}
              read={read.has(file.id)}
              toggle={() => toggle(file.id)}
            />
          ))
        )}
        {!(log ? steps : changes).length ? (
          <Text style={{ color: c.foregroundMuted, fontSize: size, padding: 6 }}>
            {log ? "本轮没有工具记录。" : "本轮没有可展示的编辑片段。可在「更改」查看工作区差异。"}
          </Text>
        ) : null}
      </ScrollView>
      {!log && changes.length ? (
        <View
          style={[
            row,
            {
              borderTopWidth: 1,
              borderColor: c.border,
              paddingHorizontal: 13,
              paddingVertical: 5,
              flexWrap: "wrap",
            },
          ]}
        >
          {single ? (
            <Pressable
              accessibilityRole="button"
              testID="t3-read"
              onPress={() => toggle(single.id)}
              style={[row, flex, { minHeight: compact ? 44 : 36, gap: 6 }]}
            >
              <Icon
                name={reviewed ? "CircleCheck" : "Check"}
                size={16}
                color={reviewed ? c.statusSuccess : c.foregroundMuted}
              />
              <Text
                numberOfLines={1}
                style={{ color: reviewed ? c.statusSuccess : c.foregroundMuted, fontSize: sm }}
              >
                {reviewed ? "撤销已阅" : "标为已阅"}
              </Text>
            </Pressable>
          ) : (
            <View style={[flex, { gap: 5 }]}>
              <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
                {reviewed}/{changes.length} 已阅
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
                    width: `${(100 * reviewed) / changes.length}%`,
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
            files={changes}
            defaultFile={single}
            selection={selection}
          />
        </View>
      ) : null}
    </View>
  );
}
