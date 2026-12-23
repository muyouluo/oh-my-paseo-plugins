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
import { Icon, ProjectIcon, ProviderIcon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";

const row = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
const flex = { flex: 1, minWidth: 0 };
const filters = ["全部", "运行中", "待处理"] as const;
type Filter = (typeof filters)[number];
type ThreadsByWorkspace = Map<string, readonly AgentRef[]>;

function Conversation({ reference, view }: { reference: AgentRef; view: PluginSidebarViewProps }) {
  const agent = useAgent(reference);
  const { colors: c, fontSize } = view.theme;
  const active = view.active.agent?.key === reference.key;
  if (!agent) return null;
  const issue = agent.attentionReason === "permission" || agent.status === "error";
  const running = agent.status === "running" || agent.backgroundWork.count > 0;
  let color = running || active ? c.accent : c.foregroundMuted;
  if (issue) color = agent.status === "error" ? c.statusDanger : c.statusWarning;
  const clock = new Date(agent.lastActivityAt);
  const time =
    String(clock.getHours()).padStart(2, "0") + ":" + String(clock.getMinutes()).padStart(2, "0");
  let status = agent.requiresAttention ? "未读" : "";
  if (running) status = "运行中";
  if (issue) status = agent.status === "error" ? "失败" : "待确认";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => view.navigation.openAgent(reference)}
      style={({ pressed }) => [
        row,
        {
          minHeight: view.layout.compact ? 44 : 35,
          borderRadius: 8,
          paddingRight: 10,
          paddingLeft: 16,
          backgroundColor: active ? c.accent + "20" : pressed ? c.surface2 : "transparent",
        },
      ]}
    >
      <View
        style={{ width: 3, height: active ? 16 : 3, borderRadius: 2, backgroundColor: color }}
      />
      <ProviderIcon provider={agent.provider} hostId={reference.hostId} size={15} color={color} />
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
      <Text
        style={{
          color: status ? color : c.foregroundMuted,
          fontSize: fontSize?.sm ?? 12,
          fontVariant: ["tabular-nums"],
        }}
      >
        {status || time}
      </Text>
    </Pressable>
  );
}

function Workspace({
  reference,
  view,
  agents,
}: {
  reference: WorkspaceRef;
  view: PluginSidebarViewProps;
  agents?: readonly AgentRef[];
}) {
  const workspace = useWorkspace(reference);
  const { colors: c, fontSize } = view.theme;
  if (!workspace) return null;
  const name = workspace.title || workspace.name;
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        onPress={() => view.navigation.openWorkspace(reference)}
        style={[row, { paddingHorizontal: 10, minHeight: view.layout.compact ? 40 : 30 }]}
      >
        <Icon
          name={workspace.branch ? "GitBranch" : "Layers"}
          size={13}
          color={c.foregroundMuted}
        />
        <Text
          numberOfLines={1}
          style={[
            flex,
            {
              fontSize: fontSize?.sm ?? 12,
              color: view.active.workspace?.key === reference.key ? c.accent : c.foregroundMuted,
            },
          ]}
        >
          {name}
        </Text>
        {workspace.diffStat && workspace.diffStat.additions + workspace.diffStat.deletions > 0 ? (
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
      {agents?.map((agent) => (
        <Conversation key={agent.key} reference={agent} view={view} />
      ))}
    </View>
  );
}

function Project({
  reference,
  view,
  workspaces,
  byWorkspace,
  host,
}: {
  reference: ProjectRef;
  view: PluginSidebarViewProps;
  workspaces: readonly WorkspaceRef[];
  byWorkspace: ThreadsByWorkspace;
  host?: string;
}) {
  const [expanded, expand] = useState(true);
  const project = useProject(reference);
  const { colors: c, fontSize } = view.theme;
  if (!project) return null;
  return (
    <View style={{ marginBottom: 14 }}>
      <View style={row}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded }}
          onPress={() => expand(!expanded)}
          style={[row, flex, { minHeight: view.layout.compact ? 44 : 36, paddingLeft: 9 }]}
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
          style={{ padding: 8 }}
        >
          <Icon name="Plus" size={16} color={c.foregroundMuted} />
        </Pressable>
      </View>
      {expanded
        ? workspaces.map((w) => (
            <Workspace key={w.key} reference={w} view={view} agents={byWorkspace.get(w.key)} />
          ))
        : null}
    </View>
  );
}

export function Threads(view: PluginSidebarViewProps) {
  const { colors: c, fontSize } = view.theme;
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("全部");
  const hosts = useHosts();
  const query = term.trim().toLowerCase();
  const hostNames = new Map(hosts.map((h) => [h.serverId, h.label]));
  const matched = new Set(
    useWorkspaces({
      where: (w) =>
        [w.projectDisplayName, w.title, w.name, w.branch, hostNames.get(w.hostId)].some((value) =>
          value?.toLowerCase().includes(query),
        ),
    }).map((w) => w.key),
  );
  const running = useAgents({
    where: (a) => !a.background && (a.status === "running" || a.backgroundWork.count > 0),
  });
  const attention = useAgents({
    where: (a) =>
      !a.background &&
      (a.requiresAttention || a.status === "error" || a.attentionReason === "permission"),
  });
  const subset = filter === "运行中" ? running : attention;
  const allowed = filter === "全部" ? null : new Set(subset.map((a) => a.key));
  const groups = useAgents({
    where: (a) =>
      !a.background &&
      (!allowed || allowed.has(a.ref.key)) &&
      (matched.has(a.workspace.key) || (a.title || a.provider).toLowerCase().includes(query)),
    groupBy: (a) => a.workspace.key,
    orderBy: ["lastActivityAt", "desc"],
  });
  const byWorkspace = new Map(groups.map((group) => [group.key, group.items]));
  const byProject = new Map(
    useWorkspaces({
      where: (w) =>
        !w.background && (byWorkspace.has(w.ref.key) || (!allowed && matched.has(w.ref.key))),
      groupBy: (w) => w.project?.key ?? "",
      orderBy: ["lastPromptAt", "desc"],
    }).map((group) => [group.key, group.items]),
  );
  const projects = useProjects({
    where: (p) =>
      byProject.has(p.ref.key) || (!allowed && p.displayName.toLowerCase().includes(query)),
    orderBy: "displayName",
  });
  const loose = byProject.get("") || [];
  const counts = [0, running.length, attention.length];
  const noItems = filter === "全部" ? "还没有项目" : "暂无" + filter + "的会话";

  return (
    <View style={[flex, { paddingHorizontal: 10, gap: 10 }]}>
      <View
        style={[
          row,
          {
            borderRadius: 10,
            backgroundColor: c.surface1,
            borderColor: c.border,
            borderWidth: 1,
            height: view.layout.compact ? 44 : 36,
            paddingHorizontal: 10,
          },
        ]}
      >
        <Icon name="Search" size={16} color={c.foregroundMuted} />
        <TextInput
          style={[flex, { fontSize: fontSize?.base ?? 14, color: c.foreground, padding: 0 }]}
          value={term}
          onChangeText={setTerm}
          placeholder="搜索项目或会话"
          placeholderTextColor={c.foregroundMuted}
          accessibilityLabel="搜索项目或会话"
        />
        {term ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清空搜索"
            onPress={() => setTerm("")}
          >
            <Icon name="X" size={16} color={c.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>
      <View style={[row, { gap: 3 }]}>
        {filters.map((label, i) => (
          <Pressable
            key={label}
            onPress={() => setFilter(label)}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === label }}
            style={[
              flex,
              {
                alignItems: "center",
                paddingVertical: 7,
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
      <ScrollView style={flex} keyboardShouldPersistTaps="handled">
        {projects.map((p) => (
          <Project
            key={p.key + String(!!query) + filter}
            view={view}
            reference={p}
            byWorkspace={byWorkspace}
            workspaces={byProject.get(p.key) || []}
            host={hosts.length > 1 ? hostNames.get(p.hostId) : undefined}
          />
        ))}
        {loose.map((w) => (
          <Workspace key={w.key} view={view} reference={w} agents={byWorkspace.get(w.key)} />
        ))}
        {!projects.length && !loose.length ? (
          <Text
            style={{
              padding: 14,
              color: c.foregroundMuted,
              fontSize: fontSize?.base ?? 14,
              textAlign: "center",
            }}
          >
            {query ? "没有匹配的会话" : noItems}
          </Text>
        ) : null}
      </ScrollView>
    </View>
  );
}
