import { useReadMarks } from "./Preferences";
import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Pressable, Text, View, useWindowDimensions } from "react-native";
import { useHistory, type ReviewHistory } from "./timeline";
import { accentInk } from "./palettes";
import {
  useWorkspaceLayout,
  type PluginAgentPanelProps,
  type PluginChatFooterItemProps,
  type PluginWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { groupFiles, reviewIndex, selectedEdit, type Turn } from "./history";
import { Older, TurnBody, TurnList } from "./ReviewTurns";
import { reviewTarget } from "./session";
import { DraftActions, Lines, Stats, row, flex, useSelection, type DraftTarget } from "./Changes";

export function openReview(layout: PluginWorkspaceLayout, agentId: string, turnId?: string) {
  layout.open(
    { panelId: "review", params: turnId ? { agentId, turnId } : { agentId } },
    { placement: { type: "explorer" } },
  );
}

// Tab params are the original open request. The Explorer can subsequently
// follow another conversation without changing that request.
const bindings = new Map<string, string>();
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function displayKey(host: string, workspace: string, tab: string) {
  return JSON.stringify([host, workspace, tab]);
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
  const key = displayKey(props.host.id, props.workspaceId, props.tab.id);
  useLayoutEffect(() => {
    bindings.set(key, current.agentId);
    listeners.forEach((notify) => notify());
    return () => {
      bindings.delete(key);
      listeners.forEach((notify) => notify());
    };
  }, [key, current.agentId]);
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
  const history = useHistory(agentId, host.id);
  const { agent, turns, retry } = history;
  if (!turns?.length && retry)
    return (
      <Pressable accessibilityRole="button" style={[row, { padding: 12 }]} onPress={retry}>
        <Icon name="RefreshCw" size={15} color={theme.colors.accent} />
        <Text style={{ color: accentInk(theme.colors), fontSize: theme.fontSize?.sm ?? 12 }}>
          无法读取审阅记录，点此重试
        </Text>
      </Pressable>
    );
  if (!agent || !turns?.length) return null;
  return (
    <Desk
      key={JSON.stringify([host.id, agentId])}
      history={history}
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
  const history = useHistory(id, host.id);
  const { agent, turns, status, retry } = history;
  const workspace = useWorkspaceLayout(workspaceId);
  const c = theme.colors;
  const size = theme.fontSize?.base ?? 14;
  if (!turns?.length) {
    const message = status ?? (history.older ? "这页没有可审阅的内容。" : "这个会话还没有记录。");
    return (
      <View style={{ padding: 18, gap: 14 }}>
        <Text style={{ fontSize: size, color: c.foregroundMuted }}>{message}</Text>
        {retry ? (
          <Pressable accessibilityRole="button" onPress={retry}>
            <Text style={{ fontSize: size, color: accentInk(c) }}>重试</Text>
          </Pressable>
        ) : null}
        {!status ? <Older older={history.older} theme={theme} /> : null}
      </View>
    );
  }
  return (
    <Desk
      key={JSON.stringify([host.id, id, revision])}
      initial={initial}
      history={history}
      workspaceId={workspaceId}
      turns={turns}
      title={agent?.title || "会话"}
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
interface DeskProps {
  history: ReviewHistory;
  turns: Turn[];
  title: string;
  target: DraftTarget;
  workspaceId: string;
  initial?: string;
}

function Desk(props: DeskProps) {
  const { turns, target, history, initial } = props;
  const [wanted, pick] = useState<string | undefined>(initial);
  const index = reviewIndex(turns, wanted, !!target.inline);
  const { theme } = target;
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const { status, retry, older } = history;
  if (index < 0)
    return (
      <View style={{ padding: 12, gap: 6 }}>
        <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
          {status ?? (older ? "已载入的记录中没有这一轮。" : "这一轮已失效，记录可能已回退。")}
        </Text>
        <View style={[row, { flexWrap: "wrap" }]}>
          <Pressable
            accessibilityRole="button"
            onPress={() => pick(turns[turns.length - 1].id)}
            style={[row, { minHeight: 44 }]}
          >
            <Text style={{ color: accentInk(c), fontSize: sm }}>回到本轮</Text>
          </Pressable>
          {retry ? (
            <Pressable accessibilityRole="button" onPress={retry} style={[row, { minHeight: 44 }]}>
              <Text style={{ color: accentInk(c), fontSize: sm }}>重试</Text>
            </Pressable>
          ) : null}
          {!status ? <Older older={older} theme={theme} /> : null}
        </View>
      </View>
    );
  return (
    <ReviewContent
      {...props}
      index={index}
      pick={pick}
      explicit={!!wanted}
      target={{ ...target, readOnly: !!status, previousTurns: turns.length - index - 1 }}
    />
  );
}

function ReviewContent({
  turns,
  title,
  target: input,
  workspaceId,
  history,
  index,
  pick,
  explicit,
}: DeskProps & {
  index: number;
  explicit: boolean;
  pick: (id: string | undefined) => void;
}) {
  const workspace = useWorkspaceLayout(workspaceId);
  const turn = turns[index];
  const { theme, inline, agentId, compact } = input;
  const explorerTab = useWorkspaceLayout(workspaceId, (state) =>
    inline && !compact ? state.panes.find((pane) => pane.kind === "explorer")?.activeTabId : null,
  );
  const alreadyVisible = useSyncExternalStore(
    subscribe,
    () =>
      !!explorerTab && bindings.get(displayKey(input.hostId, workspaceId, explorerTab)) === agentId,
  );
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const size = theme.fontSize?.base ?? 14;
  const [mode, show] = useState<Mode>(inline && !explicit ? "closed" : "full");
  const [menu, setMenu] = useState(false);
  const viewport = useWindowDimensions();
  const [width, resize] = useState(Math.min(viewport.width, inline ? 740 : 370));
  // Use the surface width, including when a desktop panel is pulled narrow.
  const tight = width < 150 + 13 * sm * (viewport.fontScale || 1);
  const short = viewport.height < 480;
  const target = { ...input, tight, short };
  const small = compact || width < 532;
  const height = compact ? 44 : 38;
  const full = mode === "full";

  const atEnd = index === turns.length - 1;
  const summary = inline && !full;
  const groups = useMemo(() => groupFiles(turn.changes), [turn.changes]);
  const count = groups.length;
  const failure = turn.steps.filter((s) => s.status === "failed").length;
  const selection = useSelection(target, turn);
  const chosen = groups.filter((g) => g.edits.some((edit) => selectedEdit(edit, selection.picked)));
  const primary = chosen[0] ?? groups[0];
  const file =
    primary?.edits.find((edit) => selectedEdit(edit, selection.picked)) ?? primary?.edits.at(-1);
  const grouped =
    chosen.length > 1 ||
    chosen.some(
      (g) =>
        selection.picked.has(g.id) ||
        g.edits.filter((edit) => selectedEdit(edit, selection.picked)).length > 1,
    );
  const read = useReadMarks(target.hostId, agentId, turn.id);
  const position =
    history.older || (tight && summary && !atEnd)
      ? atEnd
        ? "本轮"
        : turns.length - index - 1 + " 轮前"
      : index + 1 + " / " + turns.length;
  const readCount = groups.filter((group) => read.picked.has(group.mark)).length;
  function jump(i: number) {
    pick(turns[i].id);
    setMenu(false);
    if (mode === "closed" || (mode === "summary" && !turns[i].changes.length))
      show(turns[i].changes.length ? "summary" : "full");
  }
  function collapse() {
    if (atEnd) pick(undefined);
    show("closed");
    setMenu(false);
  }
  function pin() {
    openReview(workspace, agentId, turn.id);
    collapse();
  }
  const actionStyle = {
    minHeight: height,
    justifyContent: "center",
    alignItems: "center",
    minWidth: compact ? 44 : 29,
  } as const;
  const openLabel = full ? "收起" : "完整审阅";
  function open() {
    if (full) return collapse();
    pick(turn.id);
    show("full");
  }
  // Keep the resting footer to one line. Navigation and code actions belong
  // in the expanded review, where the user has the context to use them.
  if (inline && mode === "closed") {
    if (alreadyVisible || (!file && atEnd)) return null;
    const name = !file ? turn.prompt || "无改动" : count === 1 ? primary.title : count + " 个文件";
    return (
      <View
        onLayout={(e) => resize(e.nativeEvent.layout.width)}
        style={[
          row,
          {
            marginVertical: 8,
            borderRadius: 10,
            backgroundColor: c.surface1,
            paddingHorizontal: tight ? 8 : 12,
            gap: tight ? 4 : 6,
          },
        ]}
      >
        <Pressable
          onPress={() => {
            pick(turn.id);
            show(file ? "summary" : "full");
          }}
          accessibilityRole="button"
          accessibilityLabel={
            (atEnd ? "" : "历史 · ") + (file ? "展开改动预览 " : "查看轮次 ") + name
          }
          accessibilityState={{ expanded: false }}
          testID="t3-preview"
          style={[row, flex, { minHeight: compact ? 44 : 40, gap: tight ? 4 : 8 }]}
        >
          <Icon
            name={atEnd ? (readCount === count ? "CircleCheck" : "FileCode2") : "History"}
            size={16}
            color={readCount === count && atEnd ? c.statusSuccess : c.foregroundMuted}
          />
          {!atEnd ? (
            <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
              {turns.length - index - 1} 轮前
            </Text>
          ) : null}
          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            style={{ color: c.foreground, fontSize: sm, fontWeight: "500", flexShrink: 1 }}
          >
            {name}
          </Text>
          {history.status ? (
            <Text
              numberOfLines={1}
              style={{ color: c.foregroundMuted, fontSize: sm, flexShrink: 1 }}
            >
              {history.status}
            </Text>
          ) : !tight && (atEnd || !small) ? (
            <Stats files={turn.changes} theme={theme} />
          ) : null}
          {!small && readCount > 0 && count > 1 ? (
            <Text style={{ fontSize: sm, color: c.foregroundMuted }}>
              {readCount}/{count} 已阅
            </Text>
          ) : null}
          {!small && selection.picked.size > 0 ? (
            <Text style={{ fontSize: sm, color: accentInk(c) }}>已选 {selection.picked.size}</Text>
          ) : null}
        </Pressable>
        {!atEnd ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => jump(turns.length - 1)}
            style={[row, { minHeight: height }]}
          >
            <Text style={{ fontSize: sm, color: accentInk(c) }}>回到本轮</Text>
          </Pressable>
        ) : null}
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
  // Leave room for the 320px project list, a readable conversation, and
  // the 370px review. On narrower screens use the inline review. The
  // explicit command to open an Explorer tab remains available.
  const roomForPanel = viewport.width >= 320 + 430 + 370;
  const actions = (
    <View style={[row, { gap: 3 }]}>
      {inline && !compact && roomForPanel ? (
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
          <Text style={{ fontSize: sm, fontWeight: "500", color: accentInk(c) }}>
            {!full && width < 350 ? "审阅" : openLabel}
          </Text>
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
          {tight && position.length > 8
            ? atEnd
              ? "本轮"
              : turns.length - index - 1 + " 轮前"
            : position}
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
        ? "已选 " + chosen.length + " 个文件"
        : primary.title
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
      {history.status ? (
        <View
          style={[row, { paddingHorizontal: 12, paddingVertical: 7, backgroundColor: c.surface1 }]}
        >
          <Text style={[flex, { color: c.foregroundMuted, fontSize: sm }]}>
            {history.status} · 仅显示上次记录
          </Text>
          {history.retry ? (
            <Pressable
              accessibilityRole="button"
              onPress={history.retry}
              style={[row, { minHeight: height }]}
            >
              <Text style={{ fontSize: sm, color: accentInk(c) }}>重试</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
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
            <Text numberOfLines={1} style={{ color: c.foregroundMuted, fontSize: sm }}>
              {history.older ? "已载入 " + turns.length + " 轮" : position}
            </Text>
            <Icon name="X" color={c.foregroundMuted} size={16} />
          </Pressable>
          <TurnList
            turns={turns}
            index={index}
            jump={jump}
            target={target}
            older={history.status ? undefined : history.older}
          />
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
              aria-expanded={true}
              accessibilityState={{ expanded: true }}
              style={[row, flex, { minHeight: height, gap: 7 }]}
              onPress={collapse}
            >
              {file ? <Icon name="ChevronDown" size={14} color={c.foregroundMuted} /> : null}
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
                <Text style={{ color: c.foregroundMuted, fontSize: sm }}>
                  {tight ? "+" + (count - 1) : "等 " + count + " 个文件"}
                </Text>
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
          {!summary || !small || !file ? switcher : null}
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
              {!atEnd ? "历史 · " : ""}
              {turn.prompt || "较早的记录"}
            </Text>
            {!atEnd ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => jump(turns.length - 1)}
                style={[row, { minHeight: compact ? 44 : 30 }]}
              >
                <Text style={{ fontSize: sm, color: accentInk(c) }}>回到本轮</Text>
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
              style={{ maxHeight: short ? 112 : compact ? 208 : 252 }}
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
                          {small ? f.title : f.label}
                        </Text>
                        <Text
                          style={{
                            fontSize: sm,
                            color: checked ? accentInk(c) : c.foregroundMuted,
                          }}
                        >
                          {checked ? "已选文件" : "选择文件"}
                        </Text>
                      </Pressable>
                      {f.edits.map((edit, i) => {
                        if (![...selection.picked].some((key) => key.startsWith(edit.id + ":")))
                          return null;
                        return (
                          <View key={edit.id}>
                            {f.edits.length > 1 ? (
                              <Text
                                style={{
                                  fontSize: sm,
                                  color: c.foregroundMuted,
                                  paddingHorizontal: 12,
                                }}
                              >
                                第 {i + 1} 次编辑
                              </Text>
                            ) : null}
                            <Lines
                              file={edit}
                              target={target}
                              selection={selection}
                              preview
                              selectedOnly
                            />
                          </View>
                        );
                      })}
                    </View>
                  );
                })
              ) : (
                <View>
                  {primary.edits.length > 1 ? (
                    <Text style={{ padding: 8, color: c.foregroundMuted, fontSize: sm }}>
                      预览第 {primary.edits.indexOf(file) + 1} 次编辑 · 共 {primary.edits.length} 次
                    </Text>
                  ) : null}
                  <Lines key={file.id} file={file} target={target} selection={selection} preview />
                </View>
              )}
            </ScrollView>
            <View
              style={[
                row,
                {
                  paddingHorizontal: tight ? 7 : small ? 9 : 14,
                  paddingVertical: small ? 2 : 4,
                  borderTopWidth: 1,
                  borderColor: c.border,
                  minHeight: height,
                  gap: tight ? 3 : 8,
                  rowGap: 0,
                  flexWrap: "wrap",
                },
              ]}
            >
              {small ? switcher : null}
              {!target.readOnly ? (
                <View style={[row, flex]}>
                  {small && !selection.picked.size ? (
                    <>
                      {!tight && width >= 420 ? <Stats files={turn.changes} theme={theme} /> : null}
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
              ) : null}
              <DraftActions
                target={{ ...target, compact: small }}
                groups={groups}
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
            groups={groups}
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
