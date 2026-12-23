import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  useAgent,
  useComposers,
  usePaseo,
  useWorkspaceLayout,
  type PluginAgentPanelProps,
  type PluginChatFooterItemProps,
  type PluginWorkspaceLayout,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView, useToast } from "@getpaseo/plugin/client/ui";
import { projectHistory, type Turn } from "./history";
import { Change, Stats, Trace, row, flex } from "./Changes";

const labels: Record<string, string> = {
  read: "读取",
  edit: "编辑",
  write: "写入",
  search: "搜索",
  shell: "命令",
};
const edits = (turn: Turn) => turn.steps.filter((step) => step.lines?.length);

export function openReview(layout: PluginWorkspaceLayout, agentId: string) {
  layout.open({ panelId: "review", params: { agentId } }, { placement: { type: "explorer" } });
}

function useHistory(agentId: string, hostId: string) {
  const paseo = usePaseo();
  const agent = useAgent(agentId, (a) => ({
    title: a.title,
    workspaceId: a.workspaceId,
    status: a.status,
    last: a.lastActivityAt,
  }));
  const busy = agent?.status === "running" || agent?.status === "initializing";
  const query = useQuery({
    queryKey: ["t3code", "review", hostId, agentId, busy ? null : agent?.last],
    enabled: !busy,
    staleTime: 15000,
    gcTime: 60000,
    retry: 1,
    queryFn: async () =>
      projectHistory(
        await paseo.agents.ref(agentId).timeline.refetch({ direction: "tail", limit: 120 }),
      ),
  });
  return { query, agent, busy };
}

export function ReviewLink({ theme, agentId, host, layout }: PluginChatFooterItemProps) {
  const { agent, query, busy } = useHistory(agentId, host.id);
  const turn = query.data?.at(-1);
  if (!agent || busy || !turn?.steps.length) return null;
  return (
    <LinkBody
      workspaceId={agent.workspaceId}
      turn={turn}
      theme={theme}
      agentId={agentId}
      compact={layout.compact}
    />
  );
}

function LinkBody({
  workspaceId,
  turn,
  theme,
  agentId,
  compact,
}: {
  workspaceId: string;
  turn: Turn;
  theme: PluginAgentPanelProps["theme"];
  agentId: string;
  compact: boolean;
}) {
  const layout = useWorkspaceLayout(workspaceId);
  const c = theme.colors;
  const count = edits(turn).length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="审阅本轮操作"
      testID="t3-review-open"
      onPress={() => openReview(layout, agentId)}
      style={({ pressed }) => [
        row,
        {
          paddingHorizontal: 13,
          minHeight: compact ? 48 : 42,
          borderRadius: 12,
          backgroundColor: pressed ? c.surface2 : c.surface1,
          borderColor: c.border,
          borderWidth: 1,
          marginVertical: 8,
        },
      ]}
    >
      <Trace steps={turn.steps} theme={theme} />
      <Text
        numberOfLines={1}
        style={[
          flex,
          { fontSize: theme.fontSize?.base ?? 14, fontWeight: "500", color: c.foreground },
        ]}
      >
        {count ? count + " 处改动" : turn.steps.length + " 次操作"}
      </Text>
      <Stats steps={turn.steps} theme={theme} />
      <Text style={{ fontSize: theme.fontSize?.sm ?? 12, color: c.accent }}>审阅</Text>
      <Icon name="ChevronRight" color={c.accent} size={15} />
    </Pressable>
  );
}

export function Review(props: PluginAgentPanelProps) {
  // The Explorer outlives individual conversations. Resolve the draft and the
  // review from the same tab when the user changes conversations.
  const focused = useWorkspaceLayout(props.workspaceId, (state) => {
    const tab = state.tabs.find((item) => item.id === state.focusedTabId);
    return tab?.panelId === "paseo/agent" && typeof tab.params.agentId === "string"
      ? tab.params.agentId
      : null;
  });
  const id = focused ?? props.params.agentId;
  return <Session key={id} {...props} id={id} />;
}

function Session({ theme, id, host, layout, workspaceId }: PluginAgentPanelProps & { id: string }) {
  const { agent, query, busy } = useHistory(id, host.id);
  const [picked, setPicked] = useState<number | null>(null);
  const [log, showLog] = useState(false);
  const [read, mark] = useState(new Set<string>());
  const turns = query.data || [];
  const turn = turns.find((t) => t.id === picked) || turns.at(-1);
  const index = turn ? turns.indexOf(turn) : -1;
  const c = theme.colors;
  const sm = theme.fontSize?.sm ?? 12;
  const size = theme.fontSize?.base ?? 14;
  const toast = useToast();
  const workspace = useWorkspaceLayout(workspaceId);
  const [composer] = useComposers({ agentId: id });
  function insert(text: string) {
    if (!composer) {
      toast.error("请打开原会话后重试");
      return;
    }
    composer.insertText((composer.prompt ? "\n" : "") + text + "\n");
    if (layout.compact) workspace.explorer.hide();
    void composer.focus().catch(() => toast.show("已插入原会话的草稿"));
  }
  function pick(t: Turn) {
    setPicked(t === turns.at(-1) ? null : t.id);
    showLog(false);
  }
  function toggle(key: string) {
    const next = new Set(read);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    mark(next);
  }
  const changes = turn ? edits(turn) : [];
  const reviewed = changes.filter((s) => read.has(s.id)).length;
  let placeholder = query.isPending ? "正在读取记录…" : "这个会话还没有记录。";
  if (query.isError) placeholder = "暂时无法读取记录。";
  if (busy) placeholder = "正在执行，结束后可审阅本轮记录。";
  if (!turn || query.isError || busy)
    return (
      <View style={{ padding: 20, gap: 14 }}>
        <Text style={{ color: c.foregroundMuted, fontSize: size }}>{placeholder}</Text>
        {query.isError ? (
          <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
            <Text style={{ color: c.accent, fontSize: size }}>重试</Text>
          </Pressable>
        ) : null}
      </View>
    );
  const start = Math.max(0, Math.min(index - 4, turns.length - 8));
  return (
    <View style={[flex, { backgroundColor: c.surface0 }]}>
      <View style={{ padding: 15, gap: 10, borderBottomWidth: 1, borderColor: c.border }}>
        <View style={row}>
          <Icon name="History" size={14} color={c.foregroundMuted} />
          <Text style={[flex, { fontSize: sm, color: c.foregroundMuted }]} numberOfLines={1}>
            {agent?.title || "会话"}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="上一轮"
            disabled={index <= 0}
            onPress={() => pick(turns[index - 1])}
            style={{ padding: 6, opacity: index <= 0 ? 0.35 : 1 }}
          >
            <Icon name="ChevronLeft" size={16} color={c.foreground} />
          </Pressable>
          <Text style={{ color: c.foreground, fontSize: sm }}>
            {index + 1} / {turns.length}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="下一轮"
            disabled={index >= turns.length - 1}
            onPress={() => pick(turns[index + 1])}
            style={{ padding: 6, opacity: index >= turns.length - 1 ? 0.35 : 1 }}
          >
            <Icon name="ChevronRight" size={16} color={c.foreground} />
          </Pressable>
        </View>
        <Text
          style={{ fontWeight: "600", fontSize: theme.fontSize?.lg ?? 16, color: c.foreground }}
          numberOfLines={3}
        >
          {turn.prompt || "本轮对话"}
        </Text>
        {turns.length > 1 ? (
          <View style={[row, { gap: 5 }]}>
            {turns.slice(start, start + 8).map((t) => (
              <Pressable
                key={t.id}
                accessibilityRole="button"
                accessibilityLabel={t.prompt}
                accessibilityState={{ selected: t === turn }}
                onPress={() => pick(t)}
                style={[
                  flex,
                  {
                    height: 34,
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 6,
                    overflow: "hidden",
                    borderWidth: 1,
                    borderColor: t === turn ? c.accent : c.border,
                    backgroundColor: t === turn ? c.surface2 : c.surface1,
                  },
                ]}
              >
                {t.steps.length ? (
                  <Trace theme={theme} steps={t.steps.slice(-4)} />
                ) : (
                  <View
                    style={{
                      height: 3,
                      width: 10,
                      borderRadius: 2,
                      backgroundColor: t === turn ? c.accent : c.border,
                    }}
                  />
                )}
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={[row, { gap: 14 }]}>
          {["改动 " + changes.length, "操作 " + turn.steps.length].map((label, i) => (
            <Pressable
              key={label}
              accessibilityRole="button"
              accessibilityState={{ selected: log === !!i }}
              onPress={() => showLog(!!i)}
              style={{
                paddingVertical: 6,
                borderBottomWidth: 2,
                borderColor: log === !!i ? c.accent : "transparent",
              }}
            >
              <Text
                style={{
                  fontSize: size,
                  fontWeight: "500",
                  color: log === !!i ? c.foreground : c.foregroundMuted,
                }}
              >
                {label}
              </Text>
            </Pressable>
          ))}
          <View style={flex} />
          <Stats steps={changes} theme={theme} />
        </View>
      </View>
      <ScrollView
        key={turn.id + String(log)}
        style={flex}
        contentContainerStyle={{ padding: 12, gap: 10 }}
      >
        {log
          ? turn.steps.map((step) => (
              <View
                key={step.id}
                style={[row, { paddingVertical: 9, borderBottomWidth: 1, borderColor: c.border }]}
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
                  size={15}
                  color={
                    {
                      failed: c.statusDanger,
                      completed: c.statusSuccess,
                      running: c.accent,
                      canceled: c.foregroundMuted,
                    }[step.status]
                  }
                />
                <Text style={{ fontSize: sm, color: c.foregroundMuted }}>
                  {labels[step.kind] || step.kind}
                </Text>
                <Text selectable style={[flex, { fontSize: sm, color: c.foreground }]}>
                  {step.label}
                </Text>
              </View>
            ))
          : changes.map((step) => (
              <Change
                key={step.id}
                step={step}
                theme={theme}
                read={read.has(step.id)}
                toggle={() => toggle(step.id)}
                insert={insert}
              />
            ))}
        {!(log ? turn.steps : changes).length ? (
          <Text style={{ color: c.foregroundMuted, fontSize: size, padding: 6 }}>
            {log ? "本轮没有工具记录。" : "本轮没有可展示的编辑片段。可在「更改」查看工作区差异。"}
          </Text>
        ) : null}
      </ScrollView>
      {!log && changes.length ? (
        <View style={[row, { padding: 14, borderTopWidth: 1, borderColor: c.border }]}>
          <Text style={{ fontSize: sm, color: c.foregroundMuted }}>
            {reviewed}/{changes.length} 已阅
          </Text>
          <View style={[flex, row, { gap: 3 }]}>
            {changes.slice(0, 14).map((s) => (
              <View
                key={s.id}
                style={[
                  flex,
                  {
                    height: 4,
                    borderRadius: 2,
                    backgroundColor: read.has(s.id) ? c.statusSuccess : c.surface2,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={{ color: c.foregroundMuted, fontSize: sm }}>点代码行插入草稿</Text>
        </View>
      ) : null}
    </View>
  );
}
