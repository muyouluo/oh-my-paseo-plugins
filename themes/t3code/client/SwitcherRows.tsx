import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  useAgent,
  useAgents,
  useSettings,
  type AgentRef,
  type usePaseo,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, ProviderIcon } from "@getpaseo/plugin/client/ui";
import { ApprovalWatch, type Requests } from "./approvals";
import { flex, row, type Theme } from "./Changes";
import { currentModel, matches, modelRows } from "./models";
import { displayTitle, newestCreated } from "./navigation";
import { accentInk, sidebarColors } from "./palettes";
import { bookmarks } from "./Preferences";
import { activity, timestamp } from "./status";

export type Provider = Awaited<
  ReturnType<ReturnType<typeof usePaseo>["providers"]["snapshot"]>
>["entries"][number];
export type Model = NonNullable<Provider["models"]>[number];

export function Note({ theme, text, retry }: { theme: Theme; text: string; retry?: () => void }) {
  return (
    <View style={{ padding: 16, alignItems: "center", gap: 4 }}>
      <Text
        style={{
          textAlign: "center",
          fontSize: theme.fontSize?.base ?? 14,
          color: theme.colors.foregroundMuted,
        }}
      >
        {text}
      </Text>
      {retry ? (
        <Pressable accessibilityRole="button" onPress={retry} style={{ padding: 12 }}>
          <Text style={{ color: accentInk(theme.colors), fontSize: theme.fontSize?.base ?? 14 }}>
            重试
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Choice({
  theme,
  provider,
  hostId,
  title,
  detail,
  selected,
  disabled,
  onPress,
  tail,
  tone,
  next,
  icon,
}: {
  theme: Theme;
  provider?: string;
  hostId?: string;
  title: string;
  detail?: string | null;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  tail?: string;
  tone?: string;
  next?: boolean;
  icon?: string;
}) {
  const c = theme.colors,
    sm = theme.fontSize?.sm ?? 12;
  return (
    <Pressable
      accessibilityRole="button"
      aria-selected={selected}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed, ...state }) => [
        row,
        {
          gap: 10,
          minHeight: 44,
          paddingHorizontal: 10,
          paddingVertical: 9,
          borderRadius: 9,
          opacity: disabled ? 0.55 : 1,
          backgroundColor:
            pressed || selected
              ? c.surface2
              : "hovered" in state && state.hovered
                ? c.surface1
                : "transparent",
        },
      ]}
    >
      {provider && hostId ? (
        <ProviderIcon hostId={hostId} provider={provider} size={17} color={c.foregroundMuted} />
      ) : icon ? (
        <Icon name={icon} size={17} color={c.foregroundMuted} />
      ) : null}
      <View style={[flex, { gap: 3 }]}>
        <Text
          numberOfLines={2}
          style={{
            fontWeight: selected ? "600" : "500",
            color: c.foreground,
            fontSize: theme.fontSize?.base ?? 14,
          }}
        >
          {title}
        </Text>
        {detail ? (
          <Text numberOfLines={1} style={{ fontSize: sm, color: c.foregroundMuted }}>
            {detail}
          </Text>
        ) : null}
      </View>
      {tail ? (
        <Text numberOfLines={1} style={{ fontSize: sm, color: tone || c.foregroundMuted }}>
          {tail}
        </Text>
      ) : null}
      {next ? (
        <Icon name="ChevronRight" color={c.foregroundMuted} size={16} />
      ) : selected ? (
        <Icon name="Check" color={accentInk(c)} size={17} />
      ) : null}
    </Pressable>
  );
}

const templates = [
  [
    "Map",
    "了解项目",
    "梳理目录、入口和测试方式",
    "请梳理当前项目的目录、入口和测试方式，先只读分析。",
  ],
  [
    "GitPullRequest",
    "审查更改",
    "按影响评估当前 Git 变更",
    "请审查当前工作区的 Git 变更，按影响排序说明问题和建议。",
  ],
  [
    "ListChecks",
    "制定计划",
    "列出步骤和风险，确认后再修改",
    "请先给出实施步骤、风险和验证方法，等我确认后再修改。",
  ],
] as const;

export function Templates({ theme, insert }: { theme: Theme; insert: (text: string) => void }) {
  return (
    <>
      {templates.map(([icon, name, description, text]) => (
        <Choice
          key={name}
          theme={theme}
          icon={icon}
          title={name}
          detail={description}
          onPress={() => insert(text)}
        />
      ))}
      <Text
        style={{
          color: theme.colors.foregroundMuted,
          fontSize: theme.fontSize?.sm ?? 12,
          padding: 10,
        }}
      >
        追加到草稿末尾，不会自动发送
      </Text>
    </>
  );
}

function describeModel(profiles: Provider[], provider: string, id?: string | null) {
  const profile = profiles.find((entry) => entry.provider === provider);
  return {
    service: profile?.label || provider,
    label: currentModel(profile?.models ?? [], id)?.label || id,
  };
}

type Threads = {
  theme: Theme;
  current: string;
  profiles: Provider[];
  busy: boolean;
  choose: (id: string) => void;
};

function ThreadChoice({
  reference,
  pending,
  profiles,
  current,
  choose,
  theme,
  busy,
}: Threads & { reference: AgentRef; pending: boolean }) {
  const agent = useAgent(
    reference,
    (a) =>
      ({
        provider: a.provider,
        title: displayTitle(a),
        model: a.model,
        last: a.lastActivityAt,
        status: activity(a, true),
      }) as const,
  );
  if (!agent) return null;
  const selected = current === reference.id;
  const { service, label } = describeModel(profiles, agent.provider, agent.model);
  const ink = sidebarColors(theme.colors);
  const labels: Record<ReturnType<typeof activity>, [string | undefined, string | undefined]> = {
    permission: ["待确认", ink.approval],
    error: ["失败", ink.failure],
    running: ["运行中", ink.work],
    waiting: ["等待", ink.detail],
    unread: ["未读", ink.unread],
    offline: ["离线", ink.detail],
    done: [selected ? undefined : timestamp(agent.last), undefined],
  };
  const [tail, tone] = labels[pending ? "permission" : agent.status];
  return (
    <Choice
      theme={theme}
      provider={agent.provider}
      hostId={reference.hostId}
      title={agent.title || "新会话"}
      detail={label || service}
      tail={tail}
      tone={tone}
      disabled={busy}
      selected={selected}
      onPress={() => choose(reference.id)}
    />
  );
}

export function Conversations({
  workspace,
  search,
  needsInput,
  ...props
}: Threads & { workspace: WorkspaceRef; search: string; needsInput: boolean }) {
  const bookmarksState = useSettings(bookmarks);
  const pinned = new Set(bookmarksState.status === "ready" ? bookmarksState.values.agents : []);
  const [requests, publish] = useState<Requests>(() => new Map());
  const agents = useAgents({
    hosts: [workspace.hostId],
    where: (a) =>
      a.workspace.key === workspace.key &&
      !a.background &&
      (matches(search, displayTitle(a), a.title, a.provider, a.model) ||
        matches(search, ...Object.values(describeModel(props.profiles, a.provider, a.model)))),
    orderBy: (a, b) =>
      Number(pinned.has(b.ref.key)) - Number(pinned.has(a.ref.key)) || newestCreated(a, b),
  });
  return (
    <>
      {needsInput ? <ApprovalWatch workspace={workspace} publish={publish} /> : null}
      {agents.length ? (
        agents.map((ref) => (
          <ThreadChoice
            key={ref.key}
            {...props}
            reference={ref}
            pending={needsInput && requests.get(workspace.key)?.has(ref.id) === true}
          />
        ))
      ) : (
        <Note theme={props.theme} text="没有匹配的会话" />
      )}
    </>
  );
}

export function Models({
  theme,
  entries,
  search,
  current,
  pinned,
  choose,
  busy,
  retry,
}: {
  theme: Theme;
  entries: Model[];
  search: string;
  current: string | null;
  pinned?: string[];
  choose: (model: Model) => void;
  busy: boolean;
  retry: () => void;
}) {
  const [expanded, expand] = useState(false);
  const { rows, more, current: applied } = modelRows(entries, pinned, current, search, expanded);
  const titles = new Set<string>();
  const duplicate = new Set<string>();
  for (const m of entries) {
    const label = m.label || m.id;
    if (titles.has(label)) duplicate.add(label);
    titles.add(label);
  }
  if (!rows.length)
    return (
      <Note
        text={search ? "没有匹配的模型" : "当前服务商未提供可切换的模型"}
        theme={theme}
        retry={search ? undefined : retry}
      />
    );
  return (
    <>
      {rows.map((m) => (
        <Choice
          key={m.id}
          theme={theme}
          title={m.label || m.id}
          detail={duplicate.has(m.label) && m.label !== m.id ? m.id : undefined}
          tail={
            m.contextWindowMaxTokens
              ? Math.round(m.contextWindowMaxTokens / 1000) + "k"
              : m.isDefault
                ? "默认"
                : undefined
          }
          selected={m === applied}
          disabled={busy}
          onPress={() => choose(m)}
        />
      ))}
      {more > 0 ? (
        <Pressable
          accessibilityRole="button"
          style={[row, { justifyContent: "center", minHeight: 44 }]}
          onPress={() => expand(!expanded)}
        >
          <Text style={{ color: accentInk(theme.colors), fontSize: theme.fontSize?.sm ?? 12 }}>
            {expanded ? "收起其他模型" : "显示其他 " + more + " 个模型"}
          </Text>
        </Pressable>
      ) : null}
    </>
  );
}
