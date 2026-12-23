import { Rename } from "./Naming";
import { useState } from "react";
import { ActionRow, type WorkspaceTarget } from "./Actions";
import { WorkspaceScope } from "./scope";
import {
  directoryKey,
  sharedDirectories,
  displayTitle,
  aliasKey,
  mergeSingle,
  newestCreated,
} from "./navigation";
import { preferences, bookmarks } from "./Preferences";
import { Pressable, Text, View } from "react-native";
import {
  useAgent,
  useSettings,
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
import {
  Icon,
  ProjectIcon,
  ProviderIcon,
  FlatList,
  TextInput,
  Modal,
} from "@getpaseo/plugin/client/ui";

import { ApprovalWatch, type Requests } from "./approvals";
import { activity, needsAttention, timestamp, workspaceApproval } from "./status";

function touch(view: PluginSidebarViewProps) {
  return view.layout.compact || view.layout.platform !== "web";
}
const row = { flexDirection: "row", alignItems: "center", gap: 8 } as const;
const flex = { flex: 1, minWidth: 0 };
const filters = ["全部", "运行中", "待处理"] as const;
type Filter = (typeof filters)[number];
type Extra = { host: string; pinned: boolean; online: boolean };
type Group = Extra & {
  kind: "workspace";
  ref: WorkspaceRef;
  shared: boolean;
  stats: boolean;
  expanded: boolean;
  hasChildren: boolean;
  unresolved: boolean;
};
type Session = Extra & { kind: "agent"; ref: AgentRef; pending: boolean; single?: Group };
type Entry = Group | Session | (Extra & { kind: "project"; ref: ProjectRef; expanded: boolean });
type ViewProps = { view: PluginSidebarViewProps; rename: (ref: WorkspaceRef) => void };
function measure(view: PluginSidebarViewProps) {
  const height = Math.max(
    touch(view) ? 44 : 33,
    Math.ceil((view.theme.fontSize?.base ?? 14) * 1.85),
  );
  return { height, section: height + 12 };
}
function GitStat({ view, diff }: { view: PluginSidebarViewProps; diff: WorkspaceTarget["diff"] }) {
  if (!diff || !(diff.additions + diff.deletions)) return null;
  const { colors: c, fontSize } = view.theme;
  const size = fontSize?.sm ?? 12;
  return (
    <View style={[row, { gap: 4 }]}>
      <Text style={{ fontSize: size, color: c.statusSuccess }}>+{diff.additions}</Text>
      <Text style={{ fontSize: size, color: c.statusDanger }}>−{diff.deletions}</Text>
    </View>
  );
}
function Conversation({
  item,
  view,
  workspace,
}: {
  item: Session;
  view: PluginSidebarViewProps;
  workspace?: WorkspaceTarget & { title?: string | null };
}) {
  const { ref: reference, pending, online, host, pinned } = item;
  const agent = useAgent(reference, (a) => ({
    status: a.status,
    attentionReason: a.attentionReason,
    requiresAttention: a.requiresAttention,
    backgroundWork: a.backgroundWork,
    lastActivityAt: a.lastActivityAt,
    provider: a.provider,
    title: displayTitle(a),
    alias: typeof a.metadata[aliasKey] === "string" ? a.metadata[aliasKey] : "",
    cwd: a.cwd,
    model: a.model,
  }));
  const { colors: c, fontSize } = view.theme;
  if (!agent) return null;
  const active =
    view.active.agent?.key === reference.key ||
    (!view.active.agent && !!workspace && view.active.workspace?.key === workspace.ref.key);
  const state = pending ? "permission" : activity(agent, online);
  const urgent = state === "permission" || item.single?.unresolved;
  const color = urgent
    ? c.statusWarning
    : state === "error"
      ? c.statusDanger
      : state === "waiting"
        ? c.foregroundMuted
        : c.accent;
  const label = urgent
    ? pending || state === "permission"
      ? "待确认"
      : "需输入"
    : state === "error"
      ? "失败"
      : state === "running"
        ? "运行中"
        : state === "waiting"
          ? "等待"
          : state === "unread"
            ? "未读"
            : null;
  const name = agent.alias || workspace?.title || agent.title || agent.model || agent.provider;
  const title = agent.title || agent.model || agent.provider;
  const height = measure(view).height;
  return (
    <ActionRow
      view={view}
      target={{
        ref: reference,
        name: title,
        path: agent.cwd,
        online,
        host,
        pinned,
        alias: agent.alias,
        workspace,
      }}
    >
      {(menu, hover) => (
        <Pressable
          onLongPress={menu}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          accessibilityLabel={[name, label].filter(Boolean).join(" · ")}
          onPress={() => view.navigation.openAgent(reference)}
          style={({ pressed }) => [
            row,
            flex,
            {
              height,
              paddingLeft: workspace ? 11 : 29,
              paddingRight: 9,
              gap: 8,
              borderRadius: 8,
              backgroundColor: active ? c.surface2 : pressed || hover ? c.surface1 : "transparent",
            },
          ]}
        >
          {!workspace && !active ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                left: 14,
                height,
                width: 1,
                backgroundColor: c.border,
              }}
            />
          ) : null}
          {active ? (
            <View
              style={{
                position: "absolute",
                left: 1,
                width: 3,
                height: 15,
                borderRadius: 2,
                backgroundColor: c.accent,
              }}
            />
          ) : null}
          <View style={{ width: 15, alignItems: "center", justifyContent: "center" }}>
            {pinned || workspace?.pinned ? (
              <Icon name="Pin" size={13} color={c.accent} />
            ) : (
              <ProviderIcon
                provider={agent.provider}
                hostId={reference.hostId}
                size={14}
                color={active ? c.foreground : c.foregroundMuted}
              />
            )}
          </View>
          <Text
            numberOfLines={1}
            style={[
              flex,
              {
                fontSize: fontSize?.base ?? 14,
                fontWeight: active ? "500" : "400",
                color: active ? c.foreground : c.foregroundMuted,
              },
            ]}
          >
            {name}
          </Text>
          {workspace && item.single?.stats ? <GitStat view={view} diff={workspace.diff} /> : null}
          <View
            style={[
              row,
              { gap: 4, minWidth: 32, justifyContent: "flex-end", opacity: hover ? 0 : 1 },
            ]}
          >
            <Text
              numberOfLines={1}
              style={{
                fontSize: fontSize?.sm ?? 12,
                fontVariant: ["tabular-nums"],
                color: label ? color : c.foregroundMuted,
              }}
            >
              {label || timestamp(agent.lastActivityAt)}
            </Text>
          </View>
        </Pressable>
      )}
    </ActionRow>
  );
}

function Workspace({
  item,
  view,
  expand,
  rename,
  single,
}: ViewProps & { item: Group; expand: () => void; single?: Session }) {
  const { ref: reference, host, pinned, online, unresolved, expanded, hasChildren } = item;
  const w = useWorkspace(reference);
  const { colors: c, fontSize } = view.theme;
  if (!w) return null;
  const name = w.title || w.name;
  const target: WorkspaceTarget = {
    ref: reference,
    path: w.directory,
    name,
    host,
    pinned,
    online,
    branch: w.branch,
    shared: item.shared,
    worktree: w.kind === "worktree",
    diff: w.diffStat,
    rename: () => rename(reference),
  };
  if (single)
    return <Conversation item={single} view={view} workspace={{ ...target, title: w.title }} />;
  const current = view.active.workspace?.key === reference.key && !view.active.agent;
  const height = measure(view).height;
  return (
    <ActionRow view={view} target={target}>
      {(menu, hover) => (
        <View
          style={[
            row,
            flex,
            {
              height,
              gap: 0,
              borderRadius: 8,
              backgroundColor: current ? c.surface2 : hover ? c.surface1 : "transparent",
            },
          ]}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={(expanded ? "折叠" : "展开") + name}
            accessibilityState={{ expanded }}
            onPress={expand}
            onLongPress={menu}
            disabled={!hasChildren}
            style={{
              height,
              width: touch(view) ? 38 : 30,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Icon
              name={hasChildren ? (expanded ? "ChevronDown" : "ChevronRight") : "Layers"}
              size={14}
              color={c.foregroundMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: current }}
            onLongPress={menu}
            onPress={() => view.navigation.openWorkspace(reference)}
            style={[row, flex, { height, paddingRight: touch(view) ? 9 : 30, gap: 5 }]}
          >
            {pinned ? <Icon name="Pin" color={c.accent} size={12} /> : null}
            <Text
              numberOfLines={1}
              style={[
                flex,
                {
                  fontSize: fontSize?.base ?? 14,
                  color: hasChildren ? c.foreground : c.foregroundMuted,
                  fontWeight: "500",
                },
              ]}
            >
              {name}
            </Text>
            {unresolved ? (
              <Text style={{ fontSize: fontSize?.sm ?? 12, color: c.statusWarning }}>需输入</Text>
            ) : !expanded && w.indicator !== "done" ? (
              <Text style={{ fontSize: fontSize?.sm ?? 12, color: c.accent }}>
                {w.indicatorLabel}
              </Text>
            ) : null}
            {item.stats ? <GitStat view={view} diff={w.diffStat} /> : null}
          </Pressable>
        </View>
      )}
    </ActionRow>
  );
}

function Project({
  reference,
  view,
  expanded,
  expand,
  host,
  pinned,
  online,
  multi,
}: Extra & {
  reference: ProjectRef;
  view: PluginSidebarViewProps;
  expanded: boolean;
  expand: () => void;
  multi: boolean;
}) {
  const project = useProject(reference);
  const { colors: c, fontSize } = view.theme;
  if (!project) return null;
  return (
    <View style={{ height: measure(view).section, paddingTop: 12 }}>
      <ActionRow
        view={view}
        target={{
          ref: reference,
          name: project.displayName,
          path: project.rootPath,
          host,
          pinned,
          online,
        }}
      >
        {(menu) => (
          <>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              onPress={expand}
              onLongPress={menu}
              style={[row, flex, { height: measure(view).height, paddingLeft: 8, gap: 8 }]}
            >
              {expanded ? (
                <ProjectIcon project={reference} size={17} />
              ) : (
                <Icon name="ChevronRight" size={17} color={c.foregroundMuted} />
              )}
              <Text
                numberOfLines={1}
                style={[
                  flex,
                  { color: c.foreground, fontSize: fontSize?.base ?? 14, fontWeight: "600" },
                ]}
              >
                {project.displayName}
              </Text>
              {pinned ? <Icon name="Pin" color={c.accent} size={13} /> : null}
              {multi || !online ? (
                <Text
                  numberOfLines={1}
                  style={{
                    maxWidth: "32%",
                    fontSize: fontSize?.sm ?? 12,
                    color: c.foregroundMuted,
                  }}
                >
                  {online ? host : host + " · 离线"}
                </Text>
              ) : null}
              {!touch(view) ? <View style={{ width: 20 }} /> : null}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={"在 " + project.displayName + " 新建工作区"}
              disabled={!online}
              onPress={() => view.navigation.openProject(reference)}
              style={{
                opacity: online ? 1 : 0.35,
                width: touch(view) ? 44 : 30,
                height: measure(view).height,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon name="Plus" size={16} color={c.foregroundMuted} />
            </Pressable>
          </>
        )}
      </ActionRow>
    </View>
  );
}

export function Threads(view: PluginSidebarViewProps) {
  const { colors: c, fontSize } = view.theme;
  const [editing, rename] = useState<WorkspaceRef | null>(null);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("全部");
  const hosts = useHosts();
  const settings = useSettings(preferences);
  const flags = settings.status === "ready" ? settings.values : null;
  const pins = useSettings(bookmarks);
  const projectsPinned = new Set(pins.status === "ready" ? pins.values.projects : []);
  const agentsPinned = new Set(pins.status === "ready" ? pins.values.agents : []);
  const [hostChoice, selectHost] = useState<string | null>(null);
  const hostId = hosts.some((h) => h.serverId === hostChoice) ? hostChoice : null;
  const [options, showOptions] = useState(false);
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
    where: (w) => !w.background && (!hostId || hostId === w.hostId),
    orderBy: newestCreated,
    groupBy: (w) => {
      const keys = ["all", "project/" + (w.project?.key ?? "")];
      if (w.directory) keys.push("dir/" + directoryKey(w.hostId, w.directory));
      if (w.pinnedAt) keys.push("pinned");
      if (w.diffStat && w.diffStat.additions + w.diffStat.deletions > 0) keys.push("dirty");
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
  const shared = sharedDirectories(workspaceGroups);
  const pinned = new Set(groups.get("pinned")?.map((w) => w.key));
  const hostName = (id: string) => {
    const label = connections.get(id)?.label || id;
    return hosts.some((h) => h.serverId !== id && h.label === label)
      ? label + " · " + id.slice(-5)
      : label;
  };
  const visible = new Set(groups.get("all")?.map((w) => w.key));
  const matches = new Set(groups.get("matched")?.map((w) => w.key));
  const approvals = groups.get("approval") ?? [];
  const waiting = new Set(approvals.map((w) => w.key));
  function hasRequest(key: string, id: string) {
    return waiting.has(key) && confirmed.get(key)?.has(id) === true;
  }
  const conversations = useAgents({
    where: (a) => !a.background && visible.has(a.workspace.key),
    orderBy: newestCreated,
    groupBy: (a) => {
      const key = a.workspace.key;
      const keys: string[] = ["all/" + key];
      const state = hasRequest(key, a.id) ? "permission" : activity(a, online(a.hostId));
      if (state === "permission") keys.push("permission/" + key);
      if (
        matches.has(key) ||
        [displayTitle(a), a.title, a.model, a.provider].some((value) =>
          value?.toLowerCase().includes(query),
        )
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
  // A merged session competes with workspaces for its position. Keep its
  // device bookmark separate from the workspace pin synced by the host.
  const compact = flags?.compactRows ?? true;
  const topRows = new Set(pinned);
  if (compact && agentsPinned.size) {
    for (const key of visible) {
      const all = byWorkspace.get("all/" + key);
      if (all?.length === 1 && agentsPinned.has(all[0].key)) topRows.add(key);
    }
  }
  const byProject = new Map<string, Entry[]>();
  const dirty = new Set(groups.get("dirty")?.map((w) => w.key));
  const priority = (set: Set<string>) => (a: { key: string }, b: { key: string }) =>
    Number(set.has(b.key)) - Number(set.has(a.key));
  for (const group of workspaceGroups) {
    if (!group.key.startsWith("project/")) continue;
    const list: Entry[] = [];
    for (const ref of [...group.items].sort(priority(topRows))) {
      const agents = (byWorkspace.get("match/" + ref.key) ?? []).filter(
        (a) => !allowed || allowed.has(a.key),
      );
      const showWorkspace =
        (!allowed && matches.has(ref.key)) || (filter === "待处理" && pending.has(ref.key));
      if (!agents.length && !showWorkspace) continue;
      const connected = online(ref.hostId);
      const isShared = shared.has(ref.key);
      const expanded = !closed.has(ref.key);
      const host = hostName(ref.hostId);
      const workspace: Group = {
        kind: "workspace",
        ref,
        online: connected,
        host,
        pinned: pinned.has(ref.key),
        expanded,
        hasChildren: agents.length > 0,
        unresolved: pending.has(ref.key),
        shared: isShared,
        stats: !!flags?.inlineStats && connected && dirty.has(ref.key),
      };
      const single = mergeSingle(
        compact,
        byWorkspace.get("all/" + ref.key)?.length ?? 0,
        agents.length,
      );
      if (!single) list.push(workspace);
      if (single || expanded)
        for (const a of agents.sort(priority(agentsPinned)))
          list.push({
            kind: "agent",
            ref: a,
            online: connected,
            host,
            pinned: agentsPinned.has(a.key),
            pending: hasRequest(ref.key, a.id),
            single: single ? workspace : undefined,
          });
    }
    if (list.length) byProject.set(group.key.slice("project/".length), list);
  }
  const projects = useProjects({
    where: (p) =>
      (!hostId || hostId === p.hostId) &&
      (byProject.has(p.ref.key) || (!allowed && p.displayName.toLowerCase().includes(query))),
    orderBy: "displayName",
  });
  const rows: Entry[] = [];
  for (const ref of [...projects].sort(priority(projectsPinned))) {
    const expanded = !closed.has(ref.key);
    rows.push({
      kind: "project",
      ref,
      expanded,
      host: hostName(ref.hostId),
      online: online(ref.hostId),
      pinned: projectsPinned.has(ref.key),
    });
    if (expanded) rows.push(...(byProject.get(ref.key) ?? []));
  }
  rows.push(...(byProject.get("") ?? []));
  // Choose after filtering, folding and sorting so a hidden row cannot own the only badge.
  const used = new Set<string>();
  for (const entry of rows) {
    const item =
      entry.kind === "workspace" ? entry : entry.kind === "agent" ? entry.single : undefined;
    if (!item?.shared || !item.stats) continue;
    const dir = shared.get(item.ref.key);
    if (!dir) continue;
    item.stats = !used.has(dir);
    used.add(dir);
  }

  // No scroll command or expansion on focus changes. The selected row and
  // its siblings keep exactly the same height, even as badges change.
  const sizes = measure(view);
  let offset = 0;
  const layout = rows.map((item, index) => {
    const length = item.kind === "project" ? sizes.section : sizes.height;
    const frame = { index, length, offset };
    offset += length;
    return frame;
  });
  function render({ item }: { item: Entry }) {
    if (item.kind === "project")
      return (
        <Project
          expanded={item.expanded}
          reference={item.ref}
          online={item.online}
          host={item.host}
          pinned={item.pinned}
          view={view}
          multi={!hostId && hosts.length > 1}
          expand={() => fold(item.ref.key)}
        />
      );
    if (item.kind === "workspace")
      return (
        <Workspace item={item} view={view} rename={rename} expand={() => fold(item.ref.key)} />
      );
    if (item.single)
      return (
        <Workspace
          item={item.single}
          single={item}
          view={view}
          rename={rename}
          expand={() => fold(item.ref.key)}
        />
      );
    return <Conversation item={item} view={view} />;
  }
  const noItems = filter === "全部" ? "还没有项目" : "暂无" + filter + "的会话";

  return (
    <View style={[flex, { paddingHorizontal: 9, gap: 2 }]}>
      {view.active.workspace ? <WorkspaceScope reference={view.active.workspace} /> : null}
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
            {!query && filter === "全部"
              ? filters.slice(1).map((label, i) =>
                  counts[i + 1] ? (
                    <Pressable
                      key={label}
                      accessibilityRole="button"
                      accessibilityLabel={label + " " + counts[i + 1]}
                      onPress={() => {
                        setFilter(label);
                        setResults(new Set());
                      }}
                      style={[
                        row,
                        { gap: 4, minHeight: 32, minWidth: 26, justifyContent: "center" },
                      ]}
                    >
                      <View
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: 3,
                          backgroundColor: i ? c.statusWarning : c.accent,
                        }}
                      />
                      <Text style={{ fontSize: fontSize?.sm ?? 12, color: c.foregroundMuted }}>
                        {counts[i + 1]}
                      </Text>
                    </Pressable>
                  ) : null,
                )
              : null}
            <Pressable
              testID="t3-filters"
              accessibilityRole="button"
              accessibilityLabel="筛选主机和状态"
              onPress={() => showOptions(true)}
              style={{ width: 26, minHeight: 32, alignItems: "center", justifyContent: "center" }}
            >
              <Icon
                name="SlidersHorizontal"
                size={15}
                color={hostId || filter !== "全部" ? c.accent : c.foregroundMuted}
              />
            </Pressable>
          </View>
          {hostId || filter !== "全部" ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清除筛选"
              onPress={() => {
                selectHost(null);
                setFilter("全部");
                setResults(new Set());
              }}
              style={[row, { paddingHorizontal: 9, minHeight: 32 }]}
            >
              <Text
                numberOfLines={1}
                style={[flex, { color: c.accent, fontSize: fontSize?.sm ?? 12 }]}
              >
                {[hostId ? hostName(hostId) : null, filter === "全部" ? null : filter]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
              <Icon name="X" size={14} color={c.foregroundMuted} />
            </Pressable>
          ) : null}
          <Modal open={options} title="筛选会话" onOpenChange={showOptions}>
            <Modal.Content contentContainerStyle={{ gap: 4, padding: 14 }}>
              {filters.map((label, i) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  accessibilityState={{ selected: label === filter }}
                  onPress={() => {
                    setFilter(label);
                    setResults(new Set());
                    showOptions(false);
                  }}
                  style={[row, { height: 44, paddingHorizontal: 10 }]}
                >
                  <Text style={[flex, { color: label === filter ? c.accent : c.foreground }]}>
                    {label}
                    {i ? "  " + counts[i] : ""}
                  </Text>
                  {label === filter ? <Icon name="Check" size={16} color={c.accent} /> : null}
                </Pressable>
              ))}
              {hosts.length > 1 ? (
                <View style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: 4 }}>
                  {[{ serverId: null }, ...hosts].map((h) => (
                    <Pressable
                      key={h.serverId ?? "all"}
                      accessibilityRole="button"
                      accessibilityState={{ selected: h.serverId === hostId }}
                      onPress={() => {
                        selectHost(h.serverId);
                        setResults(new Set());
                        showOptions(false);
                      }}
                      style={[row, { height: 44, paddingHorizontal: 10 }]}
                    >
                      <Icon name="Server" size={15} color={c.foregroundMuted} />
                      <Text
                        numberOfLines={1}
                        style={[flex, { color: h.serverId === hostId ? c.accent : c.foreground }]}
                      >
                        {h.serverId ? hostName(h.serverId) : "全部主机"}
                      </Text>
                      {h.serverId === hostId ? (
                        <Icon name="Check" size={16} color={c.accent} />
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </Modal.Content>
          </Modal>
        </>
      )}

      <FlatList
        getItemLayout={(_, index) => layout[index]}
        contentContainerStyle={{ paddingBottom: view.layout.compact ? 85 : 10 }}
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
