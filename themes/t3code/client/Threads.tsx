import { Rename } from "./Naming";
import { useEffect, useRef, useState } from "react";
import type { FlatList as NativeList } from "react-native";
import { ActionRow } from "./Actions";
import { WorkspaceScope } from "./scope";
import { directoryKey, sharedDirectories, displayTitle } from "./navigation";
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
  ScrollView,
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
type Group = { shared: boolean; stats: boolean; expanded: boolean; hasChildren: boolean };
type Entry = Extra &
  (
    | { kind: "project"; ref: ProjectRef; expanded: boolean }
    | ({ kind: "workspace"; ref: WorkspaceRef; unresolved: boolean } & Group)
    | { kind: "agent"; ref: AgentRef; pending: boolean }
  );
function Conversation({
  reference,
  view,
  online,
  pending,
  host,
  pinned,
}: Extra & {
  reference: AgentRef;
  view: PluginSidebarViewProps;
  pending: boolean;
}) {
  const agent = useAgent(reference, (a) => ({
    status: a.status,
    attentionReason: a.attentionReason,
    requiresAttention: a.requiresAttention,
    backgroundWork: a.backgroundWork,
    lastActivityAt: a.lastActivityAt,
    provider: a.provider,
    title: displayTitle(a),
    original: a.title,
    cwd: a.cwd,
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
  const name = agent.title || agent.model || agent.provider;
  return (
    <ActionRow
      view={view}
      target={{
        ref: reference,
        name,
        path: agent.cwd,
        online,
        host,
        pinned,
        alias: agent.title && agent.title !== agent.original ? agent.title : "",
      }}
    >
      {(menu) => (
        <Pressable
          onLongPress={menu}
          accessibilityRole="button"
          aria-selected={active}
          accessibilityState={{ selected: active }}
          onPress={() => view.navigation.openAgent(reference)}
          style={({ pressed }) => [
            row,
            flex,
            {
              minHeight: touch(view) ? 44 : 35,
              borderRadius: 8,
              paddingRight: 10,
              paddingLeft: 31,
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
              left: 19,
              width: 1,
              backgroundColor: active ? c.accent : c.border,
            }}
          />
          {pinned ? <Icon name="Pin" size={11} color={c.accent} /> : null}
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
            {name}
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
      )}
    </ActionRow>
  );
}

function Workspace({
  rename,
  reference,
  view,
  online,
  unresolved,
  host,
  pinned,
  expanded,
  hasChildren,
  shared,
  stats,
  expand,
}: Extra &
  Group & {
    reference: WorkspaceRef;
    view: PluginSidebarViewProps;
    unresolved: boolean;
    rename: (ref: WorkspaceRef) => void;
    expand: () => void;
  }) {
  const w = useWorkspace(reference);
  const { colors: c, fontSize } = view.theme;
  if (!w) return null;
  const name = w.title || w.name;
  const active = view.active.workspace?.key === reference.key;
  const current = active && !view.active.agent;
  const diff = stats && online ? w.diffStat : null;
  const h = touch(view) ? 44 : 34;
  const sm = fontSize?.sm ?? 12;
  const detail = [
    shared ? "共享目录" : w.kind === "worktree" ? "Worktree" : null,
    w.branch !== name ? w.branch : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const edit = () => rename(reference);
  return (
    <ActionRow
      view={view}
      target={{
        ref: reference,
        name,
        host,
        pinned,
        online,
        path: w.directory,
        branch: w.branch,
        rename: edit,
      }}
    >
      {(menu, hover) => (
        <View
          style={[
            row,
            flex,
            { gap: 1, borderRadius: 8, backgroundColor: current ? c.accent + "17" : "transparent" },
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
              width: touch(view) ? 38 : 26,
              minHeight: h,
              justifyContent: "center",
              alignItems: "center",
            }}
          >
            <Icon
              name={hasChildren ? (expanded ? "ChevronDown" : "ChevronRight") : "Layers"}
              size={14}
              color={active ? c.accent : c.foregroundMuted}
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ selected: current }}
            onLongPress={menu}
            onPress={() => view.navigation.openWorkspace(reference)}
            style={[
              flex,
              {
                minHeight: h,
                justifyContent: "center",
                gap: 2,
                paddingVertical: 4,
                paddingRight: 4,
              },
            ]}
          >
            <View style={[row, { gap: 5 }]}>
              {pinned ? <Icon name="Pin" color={c.accent} size={12} /> : null}
              <Text
                numberOfLines={1}
                style={[
                  flex,
                  {
                    color: active ? c.accent : c.foreground,
                    fontSize: fontSize?.base ?? 14,
                    fontWeight: "500",
                  },
                ]}
              >
                {name}
              </Text>
              {unresolved ? (
                <Text style={{ color: c.statusWarning, fontSize: sm }}>需输入</Text>
              ) : !expanded && hasChildren && w.indicator !== "done" ? (
                <Text style={{ color: c.accent, fontSize: sm }}>{w.indicatorLabel}</Text>
              ) : null}
            </View>
            {detail || (diff && diff.additions + diff.deletions > 0) ? (
              <View style={[row, { gap: 5 }]}>
                <Text numberOfLines={1} style={[flex, { fontSize: sm, color: c.foregroundMuted }]}>
                  {detail}
                </Text>
                {diff && diff.additions + diff.deletions > 0 ? (
                  <>
                    <Text style={{ fontSize: sm, color: c.statusSuccess }}>+{diff.additions}</Text>
                    <Text style={{ fontSize: sm, color: c.statusDanger }}>−{diff.deletions}</Text>
                  </>
                ) : null}
              </View>
            ) : null}
          </Pressable>
          {hover && online ? (
            <Pressable
              accessibilityRole="button"
              testID="t3-rename"
              accessibilityLabel={"重命名工作区 " + name}
              onPress={edit}
              style={{ width: 25, minHeight: 32, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="Pencil" size={14} color={c.foregroundMuted} />
            </Pressable>
          ) : null}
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
    <View style={{ marginTop: 9 }}>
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
              style={[row, flex, { minHeight: touch(view) ? 44 : 36, paddingLeft: 4, gap: 6 }]}
            >
              <ProjectIcon project={reference} size={18} />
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
                    maxWidth: "35%",
                    borderRadius: 5,
                    paddingHorizontal: 6,
                    paddingVertical: 2,
                    fontSize: fontSize?.sm ?? 12,
                    backgroundColor: online ? c.accent + "16" : c.surface2,
                    color: online ? c.accent : c.foregroundMuted,
                  }}
                >
                  {online ? host : host + " · 离线"}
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
              disabled={!online}
              onPress={() => view.navigation.openProject(reference)}
              style={{ opacity: online ? 1 : 0.35, padding: touch(view) ? 14 : 7 }}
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
  const listRef = useRef<NativeList<Entry>>(null);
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
    orderBy: ["lastPromptAt", "desc"],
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
    orderBy: ["lastActivityAt", "desc"],
    groupBy: (a) => {
      const key = a.workspace.key;
      const keys: string[] = [];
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
  const byProject = new Map<string, Entry[]>();
  const dirty = new Set(groups.get("dirty")?.map((w) => w.key));
  const priority = (set: Set<string>) => (a: { key: string }, b: { key: string }) =>
    Number(set.has(b.key)) - Number(set.has(a.key));
  for (const group of workspaceGroups) {
    if (!group.key.startsWith("project/")) continue;
    const list: Entry[] = [];
    for (const ref of [...group.items].sort(priority(pinned))) {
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
      list.push({
        kind: "workspace",
        ref,
        online: connected,
        host,
        pinned: pinned.has(ref.key),
        expanded,
        hasChildren: agents.length > 0,
        unresolved: pending.has(ref.key),
        shared: isShared,
        stats: !!flags?.stats && dirty.has(ref.key),
      });
      if (expanded)
        for (const a of agents.sort(priority(agentsPinned)))
          list.push({
            kind: "agent",
            ref: a,
            online: connected,
            host,
            pinned: agentsPinned.has(a.key),
            pending: hasRequest(ref.key, a.id),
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
  for (const item of rows) {
    if (item.kind !== "workspace" || !item.shared || !item.stats) continue;
    const dir = shared.get(item.ref.key);
    if (!dir) continue;
    item.stats = !used.has(dir);
    used.add(dir);
  }
  const active = view.active.agent?.key ?? view.active.workspace?.key;
  const parent = view.active.workspace?.key;
  const project = workspaceGroups
    .find((g) => g.key.startsWith("project/") && g.items.some((w) => w.key === parent))
    ?.key.slice(8);
  const follow = flags?.follow;
  useEffect(() => {
    if (!follow || !parent || filtering) return;
    setCollapsed((old) => {
      if (!old.has(parent) && (!project || !old.has(project))) return old;
      const next = new Set(old);
      next.delete(parent);
      if (project) next.delete(project);
      return next;
    });
  }, [active, parent, project, follow, filtering]);
  const index = rows.findIndex((item) => item.ref.key === active);
  const positioned = useRef<string | undefined>(undefined);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const attempts = useRef(0);
  useEffect(() => {
    if (!follow || filtering || index < 0 || !active || positioned.current === active) return;
    const timer = setTimeout(() => {
      if (!listRef.current) return;
      attempts.current = 0;
      positioned.current = active;
      listRef.current.scrollToIndex({ index, animated: false, viewPosition: 0.42 });
    }, 120);
    return () => clearTimeout(timer);
  }, [index, active, follow, filtering]);
  useEffect(() => () => clearTimeout(retry.current), [active, index]);
  function render({ item }: { item: Entry }) {
    const common = { host: item.host, online: item.online, pinned: item.pinned };
    if (item.kind === "project")
      return (
        <Project
          {...common}
          expanded={item.expanded}
          reference={item.ref}
          view={view}
          multi={hosts.length > 1}
          expand={() => fold(item.ref.key)}
        />
      );
    if (item.kind === "workspace")
      return (
        <Workspace
          {...common}
          unresolved={item.unresolved}
          shared={item.shared}
          stats={item.stats}
          expanded={item.expanded}
          hasChildren={item.hasChildren}
          reference={item.ref}
          view={view}
          rename={rename}
          expand={() => fold(item.ref.key)}
        />
      );
    return <Conversation {...common} pending={item.pending} reference={item.ref} view={view} />;
  }
  const noItems = filter === "全部" ? "还没有项目" : "暂无" + filter + "的会话";

  return (
    <View style={[flex, { paddingHorizontal: 10, gap: 10 }]}>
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
          </View>
          {hosts.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0, flexShrink: 0 }}
              contentContainerStyle={[row, { gap: 5 }]}
            >
              {[{ serverId: null, label: "全部主机" }, ...hosts].map((h) => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: h.serverId === hostId }}
                  key={h.serverId ?? "all"}
                  onPress={() => selectHost(h.serverId)}
                  style={{
                    maxWidth: 150,
                    minHeight: touch(view) ? 40 : 28,
                    justifyContent: "center",
                    paddingHorizontal: 8,
                    borderRadius: 7,
                    backgroundColor: h.serverId === hostId ? c.accent + "18" : c.surface1,
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: fontSize?.sm ?? 12,
                      color: h.serverId === hostId ? c.accent : c.foregroundMuted,
                    }}
                  >
                    {h.serverId ? hostName(h.serverId) : h.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          ) : null}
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
        ref={listRef}
        onScrollToIndexFailed={(info) => {
          if (attempts.current++ >= 2 || info.index !== index) return;
          listRef.current?.scrollToOffset({
            offset: info.averageItemLength * info.index,
            animated: false,
          });
          clearTimeout(retry.current);
          retry.current = setTimeout(
            () =>
              listRef.current?.scrollToIndex({
                index: info.index,
                animated: false,
                viewPosition: 0.42,
              }),
            200,
          );
        }}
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
