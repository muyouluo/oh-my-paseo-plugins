import { Rename } from "./Naming";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import {
  useAgent,
  useAgents,
  useHosts,
  useProject,
  useProjects,
  useWorkspace,
  useWorkspaces,
  type AgentRef,
  type PluginSidebarViewProps,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, ProjectIcon, ProviderIcon, FlatList, TextInput } from "@getpaseo/plugin/client/ui";

import { ApprovalWatch, type Requests } from "./approvals";
import { activity, needsAttention, timestamp, workspaceApproval } from "./status";

function touch(view: PluginSidebarViewProps) {
  return view.layout.compact || view.layout.platform !== "web";
}
const row = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
const flex = { flex: 1, minWidth: 0 };
const filters = ["全部", "运行中", "待处理"] as const;
type Filter = (typeof filters)[number];
type Entry =
  | { kind: "project"; ref: ProjectRef; expanded: boolean; host?: string }
  | { kind: "workspace"; ref: WorkspaceRef; online: boolean; unresolved: boolean }
  | { kind: "agent"; ref: AgentRef; online: boolean; pending: boolean };

function Conversation({
  reference,
  view,
  online,
  pending,
}: {
  reference: AgentRef;
  view: PluginSidebarViewProps;
  online: boolean;
  pending: boolean;
}) {
  const agent = useAgent(reference, (a) => ({
    status: a.status,
    attentionReason: a.attentionReason,
    requiresAttention: a.requiresAttention,
    backgroundWork: a.backgroundWork,
    lastActivityAt: a.lastActivityAt,
    provider: a.provider,
    title: a.title,
    model: a.model,
  }));
  const { colors: c, fontSize } = view.theme;
  const active = view.active.agent?.key === reference.key;
  if (!agent) return null;
  const state = pending ? "permission" : activity(agent, online);
  const status = {
    offline: "",
    permission: "待确认",
    error: "失败",
    running: "运行中",
    waiting: "后台等待",
    unread: "未读",
    done: "",
  }[state];
  const color =
    state === "permission"
      ? c.statusWarning
      : state === "error"
        ? c.statusDanger
        : state === "running" || state === "unread"
          ? c.accent
          : c.foregroundMuted;
  return (
    <Pressable
      accessibilityRole="button"
      aria-selected={active}
      accessibilityState={{ selected: active }}
      onPress={() => view.navigation.openAgent(reference)}
      style={({ pressed }) => [
        row,
        {
          minHeight: touch(view) ? 44 : 35,
          borderRadius: 8,
          paddingRight: 10,
          paddingLeft: 26,
          backgroundColor: active ? c.accent + "20" : pressed ? c.surface2 : "transparent",
        },
      ]}
    >
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: 16,
          width: 1,
          backgroundColor: active ? c.accent : c.border,
        }}
      />
      <ProviderIcon
        provider={agent.provider}
        hostId={reference.hostId}
        size={14}
        color={active ? c.accent : c.foregroundMuted}
      />
      <Text
        numberOfLines={1}
        style={[
          flex,
          {
            color: active ? c.foreground : c.foregroundMuted,
            fontSize: fontSize?.base ?? 14,
            fontWeight: active ? "600" : "400",
          },
        ]}
      >
        {agent.title || agent.model || agent.provider}
      </Text>
      <View
        style={[
          row,
          { gap: 4 },
          (state === "permission" || state === "error") && {
            paddingHorizontal: 7,
            paddingVertical: 3,
            backgroundColor: color + "19",
            borderRadius: 6,
          },
        ]}
      >
        {state === "unread" || state === "running" ? (
          <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color }} />
        ) : null}
        <Text
          style={{
            color: status ? color : c.foregroundMuted,
            fontSize: fontSize?.sm ?? 12,
            fontWeight: state === "permission" ? "500" : "400",
            fontVariant: ["tabular-nums"],
          }}
        >
          {status || timestamp(agent.lastActivityAt)}
        </Text>
      </View>
    </Pressable>
  );
}

function Workspace({
  rename,
  reference,
  view,
  online,
  unresolved,
}: {
  reference: WorkspaceRef;
  view: PluginSidebarViewProps;
  online: boolean;
  unresolved: boolean;
  rename: (ref: WorkspaceRef) => void;
}) {
  const workspace = useWorkspace(reference, (w) => ({
    name: w.name,
    title: w.title,
    branch: w.branch,
    diffStat: w.diffStat,
  }));
  const { colors: c, fontSize } = view.theme;
  if (!workspace) return null;
  const name = workspace.title || workspace.name;
  const current = view.active.workspace?.key === reference.key && !view.active.agent;
  return (
    <View style={[row, { gap: 0 }]}>
      <Pressable
        accessibilityRole="button"
        onPress={() => view.navigation.openWorkspace(reference)}
        aria-selected={current}
        accessibilityState={{ selected: current }}
        style={[
          row,
          flex,
          {
            paddingHorizontal: 10,
            minHeight: touch(view) ? 44 : 30,
            borderRadius: 7,
            backgroundColor: current ? c.accent + "17" : "transparent",
          },
        ]}
      >
        <Icon
          name={workspace.branch ? "GitBranch" : "Layers"}
          size={13}
          color={current ? c.accent : c.foregroundMuted}
        />
        <Text
          numberOfLines={1}
          style={[
            flex,
            {
              fontSize: fontSize?.sm ?? 12,
              color: current ? c.accent : c.foregroundMuted,
            },
          ]}
        >
          {name}
          {workspace.branch && workspace.branch !== name ? "  /  " + workspace.branch : ""}
        </Text>
        {unresolved ? (
          <Text style={{ fontSize: fontSize?.sm ?? 12, color: c.statusWarning }}>需输入</Text>
        ) : online &&
          workspace.diffStat &&
          workspace.diffStat.additions + workspace.diffStat.deletions > 0 ? (
          <View style={row}>
            <Text style={{ color: c.statusSuccess, fontSize: fontSize?.sm ?? 12 }}>
              +{workspace.diffStat.additions}
            </Text>
            <Text style={{ color: c.statusDanger, fontSize: fontSize?.sm ?? 12 }}>
              −{workspace.diffStat.deletions}
            </Text>
          </View>
        ) : null}
      </Pressable>
      <Pressable
        testID="t3-rename"
        accessibilityRole="button"
        accessibilityLabel={"重命名工作区 " + name}
        disabled={!online}
        onPress={() => rename(reference)}
        style={({ pressed }) => ({
          width: touch(view) ? 44 : 32,
          minHeight: touch(view) ? 44 : 32,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 8,
          backgroundColor: pressed ? c.surface2 : "transparent",
          opacity: online ? 1 : 0.4,
        })}
      >
        <Icon
          name="Pencil"
          color={current ? c.accent : c.foregroundMuted}
          size={touch(view) ? 16 : 14}
        />
      </Pressable>
    </View>
  );
}

function Project({
  reference,
  view,
  expanded,
  expand,
  host,
}: {
  reference: ProjectRef;
  view: PluginSidebarViewProps;
  expanded: boolean;
  expand: () => void;
  host?: string;
}) {
  const project = useProject(reference);
  const { colors: c, fontSize } = view.theme;
  if (!project) return null;
  return (
    <View style={{ marginTop: 9 }}>
      <View style={row}>
        <Pressable
          accessibilityRole="button"
          aria-expanded={expanded}
          accessibilityState={{ expanded }}
          onPress={expand}
          style={[row, flex, { minHeight: touch(view) ? 44 : 36, paddingLeft: 9 }]}
        >
          <ProjectIcon project={reference} size={19} />
          <Text
            numberOfLines={1}
            style={[
              flex,
              { color: c.foreground, fontWeight: "600", fontSize: fontSize?.base ?? 14 },
            ]}
          >
            {project.displayName}
          </Text>
          {host ? (
            <Text
              numberOfLines={1}
              style={{ maxWidth: "32%", fontSize: fontSize?.sm ?? 12, color: c.foregroundMuted }}
            >
              {host}
            </Text>
          ) : null}
          <Icon
            name={expanded ? "ChevronDown" : "ChevronRight"}
            size={14}
            color={c.foregroundMuted}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={"在 " + project.displayName + " 新建工作区"}
          onPress={() => view.navigation.openProject(reference)}
          style={{ padding: touch(view) ? 14 : 8 }}
        >
          <Icon name="Plus" size={16} color={c.foregroundMuted} />
        </Pressable>
      </View>
    </View>
  );
}

export function Threads(view: PluginSidebarViewProps) {
  const { colors: c, fontSize } = view.theme;
  const [editing, rename] = useState<WorkspaceRef | null>(null);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("全部");
  const hosts = useHosts();
  const query = term.trim().toLowerCase();
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [foldedResults, setResults] = useState(new Set<string>());
  const filtering = !!query || filter !== "全部";
  const closed = filtering ? foldedResults : collapsed;
  function fold(key: string) {
    const next = new Set(closed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    (filtering ? setResults : setCollapsed)(next);
  }

  const connections = new Map(hosts.map((h) => [h.serverId, h]));
  const online = (id: string) => connections.get(id)?.status === "online";
  const [confirmed, publish] = useState<Requests>(() => new Map());
  const matchingProjects = new Set(
    useProjects({ where: (p) => !!query && p.displayName.toLowerCase().includes(query) }).map(
      (p) => p.key,
    ),
  );
  const workspaceGroups = useWorkspaces({
    where: (w) => !w.background,
    orderBy: ["lastPromptAt", "desc"],
    groupBy: (w) => {
      const keys = ["all", "project/" + (w.project?.key ?? "")];
      if (
        !query ||
        matchingProjects.has(w.project?.key ?? "") ||
        [w.projectDisplayName, w.title, w.name, w.branch, connections.get(w.hostId)?.label].some(
          (value) => value?.toLowerCase().includes(query),
        )
      )
        keys.push("matched");
      if (workspaceApproval(w.indicator, online(w.hostId))) keys.push("approval");
      return keys;
    },
  });
  const groups = new Map(workspaceGroups.map((g) => [g.key, g.items]));
  const visible = new Set(groups.get("all")?.map((w) => w.key));
  const matches = new Set(groups.get("matched")?.map((w) => w.key));
  const approvals = groups.get("approval") ?? [];
  const waiting = new Set(approvals.map((w) => w.key));
  function hasRequest(key: string, id: string) {
    return waiting.has(key) && confirmed.get(key)?.has(id) === true;
  }
  const conversations = useAgents({
    where: (a) => !a.background && visible.has(a.workspace.key),
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (a) => {
      const key = a.workspace.key;
      const keys: string[] = [];
      const state = hasRequest(key, a.id) ? "permission" : activity(a, online(a.hostId));
      if (state === "permission") keys.push("permission/" + key);
      if (
        matches.has(key) ||
        [a.title, a.model, a.provider].some((value) => value?.toLowerCase().includes(query))
      ) {
        keys.push("match/" + key);
        if (needsAttention(state)) keys.push("attention");
        if (state === "running") keys.push("running");
      }
      return keys;
    },
  });
  const byWorkspace = new Map(conversations.map((g) => [g.key, g.items]));
  const running = new Set(byWorkspace.get("running")?.map((a) => a.key));
  const attention = new Set(byWorkspace.get("attention")?.map((a) => a.key));
  const pending = new Set<string>();

  let unresolved = 0;
  for (const w of approvals) {
    const key = w.key;
    if (
      byWorkspace.has("permission/" + key) ||
      (!matches.has(key) && !byWorkspace.has("match/" + key))
    )
      continue;
    pending.add(key);
    unresolved++;
  }
  const counts = [0, running.size, attention.size + unresolved];
  const allowed = filter === "全部" ? null : filter === "运行中" ? running : attention;
  const byProject = new Map<string, Entry[]>();
  for (const group of workspaceGroups) {
    if (!group.key.startsWith("project/")) continue;
    const list: Entry[] = [];
    for (const ref of group.items) {
      const agents = (byWorkspace.get("match/" + ref.key) ?? []).filter(
        (a) => !allowed || allowed.has(a.key),
      );
      const showWorkspace =
        (!allowed && matches.has(ref.key)) || (filter === "待处理" && pending.has(ref.key));
      if (!agents.length && !showWorkspace) continue;
      const connected = online(ref.hostId);
      list.push({
        kind: "workspace",
        ref,
        online: connected,
        unresolved: pending.has(ref.key),
      });
      for (const a of agents)
        list.push({
          kind: "agent",
          ref: a,
          online: connected,
          pending: hasRequest(ref.key, a.id),
        });
    }
    if (list.length) byProject.set(group.key.slice("project/".length), list);
  }
  const projects = useProjects({
    where: (p) =>
      byProject.has(p.ref.key) || (!allowed && p.displayName.toLowerCase().includes(query)),
    orderBy: "displayName",
  });
  const rows: Entry[] = [];
  for (const ref of projects) {
    const expanded = !closed.has(ref.key);
    const host = connections.get(ref.hostId);
    const name = hosts.length > 1 ? host?.label : "";
    rows.push({
      kind: "project",
      ref,
      expanded,
      host: online(ref.hostId) ? name : [name, "离线"].filter(Boolean).join(" · "),
    });
    if (expanded) rows.push(...(byProject.get(ref.key) ?? []));
  }
  rows.push(...(byProject.get("") ?? []));
  function render({ item }: { item: Entry }) {
    if (item.kind === "project")
      return (
        <Project
          reference={item.ref}
          host={item.host}
          view={view}
          expanded={item.expanded}
          expand={() => fold(item.ref.key)}
        />
      );
    if (item.kind === "workspace")
      return (
        <Workspace
          rename={rename}
          reference={item.ref}
          view={view}
          online={item.online}
          unresolved={item.unresolved}
        />
      );
    return (
      <Conversation reference={item.ref} view={view} online={item.online} pending={item.pending} />
    );
  }
  const noItems = filter === "全部" ? "还没有项目" : "暂无" + filter + "的会话";

  return (
    <View style={[flex, { paddingHorizontal: 10, gap: 10 }]}>
      {approvals.map((workspace) => (
        <ApprovalWatch key={workspace.key} workspace={workspace} publish={publish} />
      ))}
      {editing ? (
        <Rename
          key={editing.key}
          target={editing}
          online={online(editing.hostId)}
          theme={view.theme}
          finish={() => rename(null)}
        />
      ) : (
        <>
          <View
            style={[
              row,
              {
                borderRadius: 10,
                backgroundColor: c.surface1,
                borderColor: c.border,
                borderWidth: 1,
                height: touch(view) ? 44 : 36,
                paddingHorizontal: 10,
              },
            ]}
          >
            <Icon name="Search" size={16} color={c.foregroundMuted} />
            <TextInput
              style={[flex, { fontSize: fontSize?.base ?? 14, color: c.foreground, padding: 0 }]}
              value={term}
              onChangeText={(value) => {
                setTerm(value);
                setResults(new Set());
              }}
              placeholder="搜索项目或会话"
              placeholderTextColor={c.foregroundMuted}
              accessibilityLabel="搜索项目或会话"
            />
            {term ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="清空搜索"
                hitSlop={10}
                onPress={() => {
                  setTerm("");
                  setResults(new Set());
                }}
              >
                <Icon name="X" size={16} color={c.foregroundMuted} />
              </Pressable>
            ) : null}
          </View>
          <View style={[row, { gap: 3 }]}>
            {filters.map((label, i) => (
              <Pressable
                key={label}
                onPress={() => {
                  setFilter(label);
                  setResults(new Set());
                }}
                accessibilityRole="button"
                aria-selected={filter === label}
                accessibilityState={{ selected: filter === label }}
                style={[
                  flex,
                  {
                    alignItems: "center",
                    minHeight: touch(view) ? 44 : 30,
                    justifyContent: "center",
                    borderRadius: 8,
                    backgroundColor: label === filter ? c.accent + "20" : "transparent",
                  },
                ]}
              >
                <Text
                  style={{
                    color: label === filter ? c.accent : c.foregroundMuted,
                    fontSize: fontSize?.sm ?? 12,
                    fontWeight: "500",
                  }}
                >
                  {label}
                  {counts[i] ? "  " + counts[i] : ""}
                </Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <FlatList
        data={rows}
        keyExtractor={(item) => item.kind + ":" + item.ref.key}
        renderItem={render}
        keyboardShouldPersistTaps="handled"
        style={flex}
        ListEmptyComponent={
          <Text style={{ padding: 14, color: c.foregroundMuted, fontSize: fontSize?.base ?? 14 }}>
            {query ? "没有匹配的会话" : noItems}
          </Text>
        }
      />
    </View>
  );
}
