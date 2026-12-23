import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useAgent,
  useHosts,
  usePaseo,
  useWorkspaceLayout,
  type PluginAgentPanelProps,
  type PluginChatFooterItemProps,
  type PluginWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView } from "@getpaseo/plugin/client/ui";
import { projectHistory, type Turn } from "./history";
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

export function openReview(layout: PluginWorkspaceLayout, agentId: string) {
  layout.open({ panelId: "review", params: { agentId } }, { placement: { type: "explorer" } });
}

function useHistory(agentId: string, hostId: string) {
  const paseo = usePaseo();
  const cache = useQueryClient();
  const agent = useAgent(agentId, (a) => ({
    title: a.title,
    workspaceId: a.workspaceId,
    status: a.status,
    last: a.lastActivityAt,
  }));
  const busy = agent?.status === "running" || agent?.status === "initializing";
  const online = useHosts().some((h) => h.serverId === hostId && h.status === "online");
  const enabled = !!agent && !busy && online;
  const query = useQuery({
    queryKey: ["t3code", "review", hostId, agentId, agent?.last],
    enabled,
    staleTime: 15000,
    gcTime: 60000,
    retry: 1,
    queryFn: async () => {
      const page = await paseo.agents
        .ref(agentId)
        .timeline.refetch({ direction: "tail", limit: 120, wholeTurns: true });
      if (page.error) throw new Error(page.error);
      return projectHistory(page);
    },
  });
  useEffect(() => {
    if (!enabled) return;
    const reset = () =>
      void cache.resetQueries({ queryKey: ["t3code", "review", hostId, agentId] });
    const stop = paseo.agents.ref(agentId).timeline.subscribe(({ event }) => {
      if (
        event.type === "rewind" ||
        event.type === "replacement" ||
        event.type === "subscription_restored"
      )
        reset();
    });
    void stop.ready.catch(reset);
    return () => stop();
  }, [paseo, cache, agentId, hostId, enabled]);
  return { agent, query, busy, online };
}

export function ReviewLink({ theme, agentId, host, layout }: PluginChatFooterItemProps) {
  const { agent, query, busy, online } = useHistory(agentId, host.id);
  const turn = query.data?.at(-1);
  if (!online || !agent || busy || query.isError || !turn?.steps.length) return null;
  return (
    <Inline
      key={agentId + ":" + turn.id}
      workspaceId={agent.workspaceId}
      turn={turn}
      target={{ theme, agentId, hostId: host.id, compact: layout.compact }}
    />
  );
}

function Inline({
  workspaceId,
  turn,
  target,
}: {
  workspaceId: string;
  turn: Turn;
  target: DraftTarget;
}) {
  const workspace = useWorkspaceLayout(workspaceId);
  const { theme, compact, agentId } = target;
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const [open, setOpen] = useState(true);
  const selection = useSelection();
  const files = turn.changes;
  const file = files[0];
  const failed = turn.steps.filter((s) => s.status === "failed").length;
  const height = compact ? 44 : 38;
  function full() {
    openReview(workspace, agentId);
    if (!compact && !selection.picked.size) setOpen(false);
  }
  const more =
    files.length > 1 ||
    file?.lines.some((l) => l.kind === "same") ||
    file?.lines.filter((l) => l.kind !== "header").length > (compact ? 3 : 5);
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: 12,
        overflow: "hidden",
        marginVertical: 9,
        backgroundColor: c.surface1,
      }}
    >
      <View style={[row, { paddingHorizontal: 12 }]}>
        <Pressable
          testID="t3-preview"
          accessibilityRole="button"
          accessibilityState={{ expanded: !!file && open }}
          onPress={file ? () => setOpen(!open) : full}
          style={[row, flex, { minHeight: height }]}
        >
          <Icon
            name={file ? (open ? "ChevronDown" : "ChevronRight") : "Terminal"}
            size={15}
            color={c.foregroundMuted}
          />
          {file && !compact ? (
            <Text style={{ fontSize: sm, color: c.foregroundMuted }}>本轮改动</Text>
          ) : null}
          <Text
            numberOfLines={1}
            ellipsizeMode="middle"
            style={{
              flexShrink: 1,
              color: c.foreground,
              fontSize: theme.fontSize?.base ?? 14,
              fontWeight: "600",
            }}
          >
            {file ? basename(file.label) : turn.steps.length + " 次操作"}
          </Text>
          {files.length > 1 ? (
            <Text style={{ color: c.foregroundMuted, fontSize: sm }}>等 {files.length} 处</Text>
          ) : null}
          {failed ? (
            <Text style={{ fontSize: sm, color: c.statusDanger }}>{failed} 失败</Text>
          ) : null}
          {!compact ? <Stats files={files} theme={theme} /> : null}
        </Pressable>
        <Pressable
          testID="t3-review-open"
          accessibilityRole="button"
          accessibilityLabel="审阅本轮操作"
          onPress={full}
          style={[row, { gap: 4, minHeight: height }]}
        >
          <Text style={{ color: c.accent, fontSize: sm, fontWeight: "500" }}>
            {file ? "完整审阅" : "查看操作"}
          </Text>
          <Icon name="ArrowUpRight" color={c.accent} size={14} />
        </Pressable>
      </View>
      {file && open ? (
        <View style={{ borderTopWidth: 1, borderColor: c.border }}>
          <Lines file={file} target={target} selection={selection} preview />
          <View
            style={[
              row,
              {
                borderTopWidth: 1,
                borderColor: c.border,
                paddingHorizontal: 12,
                minHeight: height,
              },
            ]}
          >
            <View style={[row, flex]}>
              {compact ? <Stats files={files} theme={theme} /> : null}
              {!compact ? (
                <Text
                  numberOfLines={1}
                  ellipsizeMode="middle"
                  style={[flex, { fontSize: sm, color: c.foregroundMuted }]}
                >
                  {selection.picked.size
                    ? "已选 " + selection.picked.size + " 行 · 将追加到草稿"
                    : (more ? "部分改动 · " : "") + "点选代码行引用到草稿"}
                </Text>
              ) : null}
            </View>
            <DraftActions target={target} files={[file]} selection={selection} defaultFile={file} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

export function Review(props: PluginAgentPanelProps) {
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
  return <Session key={current.agentId} {...props} id={current.agentId} />;
}

function Session({
  theme,
  id,
  host,
  layout,
  workspaceId,
  revision,
}: PluginAgentPanelProps & { id: string }) {
  const { agent, query, busy, online } = useHistory(id, host.id);
  const workspace = useWorkspaceLayout(workspaceId);
  const { picked: read, toggle } = useSelection();
  const [pick, select] = useState<{ revision: number; id: string } | null>(null);
  const turns = query.data ?? [];
  const selected = pick?.revision === revision ? turns.findIndex((t) => t.id === pick.id) : -1;
  const index = selected < 0 ? turns.length - 1 : selected;
  const turn = turns[index];
  const c = theme.colors;
  const compact = layout.compact;
  const size = theme.fontSize?.base ?? 14;
  const sm = theme.fontSize?.sm ?? 12;
  if (!online || !agent || busy || !turn || query.isError) {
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
  const target = {
    theme,
    agentId: id,
    hostId: host.id,
    compact,
    close: () => workspace.explorer.hide(),
  };
  function jump(i: number) {
    select(i === turns.length - 1 ? null : { revision, id: turns[i].id });
  }
  return (
    <View style={[flex, { backgroundColor: c.surface0 }]}>
      <View style={{ paddingHorizontal: 13, paddingTop: 6 }}>
        <View style={[row, { gap: 2 }]}>
          <Text numberOfLines={1} style={[flex, { fontSize: sm, color: c.foregroundMuted }]}>
            {agent.title || "会话"}
          </Text>
          {[-1, 1].map((delta) => {
            const disabled = !turns[index + delta];
            return (
              <View key={delta} style={row}>
                {delta === 1 ? (
                  <Text
                    style={{ fontSize: sm, color: c.foreground, fontVariant: ["tabular-nums"] }}
                  >
                    {index + 1} / {turns.length}
                  </Text>
                ) : null}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={delta < 0 ? "上一轮" : "下一轮"}
                  disabled={disabled}
                  onPress={() => jump(index + delta)}
                  style={{ padding: compact ? 14 : 9, opacity: disabled ? 0.32 : 1 }}
                >
                  <Icon
                    name={delta < 0 ? "ChevronLeft" : "ChevronRight"}
                    color={c.foreground}
                    size={16}
                  />
                </Pressable>
              </View>
            );
          })}
        </View>
        <Text
          numberOfLines={compact ? 1 : 2}
          style={{ fontSize: size, fontWeight: "600", color: c.foreground, paddingVertical: 4 }}
        >
          {turn.prompt || "较早的记录"}
        </Text>
      </View>
      <TurnBody
        key={revision + ":" + turn.id}
        turn={turn}
        target={target}
        read={read}
        toggle={toggle}
      />
    </View>
  );
}

function TurnBody({
  turn,
  target,
  read,
  toggle,
}: {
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
  const selection = useSelection();
  const reviewed = changes.filter((f) => read.has(f.id)).length;
  const failed = steps.filter((s) => s.status === "failed").length;
  return (
    <View style={flex}>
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
        style={flex}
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
          : changes.map((file, i) => (
              <Change
                key={file.id}
                file={file}
                target={target}
                selection={selection}
                first={i === 0}
                read={read.has(file.id)}
                toggle={() => toggle(file.id)}
              />
            ))}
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
            { borderTopWidth: 1, borderColor: c.border, paddingHorizontal: 13, paddingVertical: 5 },
          ]}
        >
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
          {!selection.picked.size ? (
            <Text style={{ fontSize: sm, color: c.foregroundMuted }}>点选代码行引用</Text>
          ) : null}
          <DraftActions target={target} files={changes} selection={selection} />
        </View>
      ) : null}
    </View>
  );
}
