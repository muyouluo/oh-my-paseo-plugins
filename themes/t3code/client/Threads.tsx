import { useArchivePreview } from "./archivePreview";
import { ProjectIcons } from "./ProjectMark";
import { ArchiveNotice, useArchives } from "./ArchiveNotice";
import { Rename } from "./Naming";
import { WorkspaceCleanup, type CleanupTarget } from "./WorkspaceCleanup";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { SidebarMotion, SidebarRow, measure } from "./Rows";
import { Toolbar, type Filter } from "./Toolbar";
import {
  type Entry,
  type Group,
  type TreeEntry,
  entryKey,
  projectRows,
  workspaceRows,
  groupByHost,
  taskRows,
  stickyHosts,
} from "./entries";
import { useListPosition } from "./useListPosition";
import { WorkspaceScope } from "./scope";
import {
  archiveDestination,
  directoryKey,
  sharedDirectories,
  displayTitle,
  newestCreated,
} from "./navigation";
import { preferences, bookmarks, removedWorkspaces } from "./Preferences";
import { Text, View } from "react-native";
import {
  useSettings,
  useAgents,
  useHosts,
  useProjects,
  useWorkspaces,
  type PluginSidebarViewProps,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { FlatList, useToast } from "@getpaseo/plugin/client/ui";
import { ApprovalWatch, type Requests } from "./approvals";
import { activity, needsAttention, workspaceApproval } from "./status";

const flex = { flex: 1, minWidth: 0 };
const empty = new Set<string>();

export function Threads(view: PluginSidebarViewProps) {
  const { colors: c, fontSize } = view.theme;
  const [editing, rename] = useState<WorkspaceRef | null>(null);
  const [cleanup, showCleanup] = useState<CleanupTarget | null>(null);
  const [term, setTerm] = useState("");
  const [filter, setFilter] = useState<Filter>("全部");
  const hosts = useHosts();
  const settings = useSettings(preferences);
  const flags = settings.status === "ready" ? settings.values : null;
  const pins = useSettings(bookmarks);
  const removal = useSettings(removedWorkspaces);
  const removed = new Set(removal.status === "ready" ? removal.values.keys : []);
  const jobs = useArchives();
  const { pending: scheduled, sending } = jobs;
  const archiving = new Set([...scheduled, ...sending].map((item) => item.key));
  const toast = useToast();
  async function changeRemoval(ref: WorkspaceRef, hide: boolean) {
    if (removal.status !== "ready" || removal.saving)
      throw new Error("侧栏设置暂不可写，请稍后重试");
    if (removed.has(ref.key) === hide) return;
    const keys = new Set(removed);
    if (hide) keys.add(ref.key);
    else keys.delete(ref.key);
    if (!(await removal.save({ keys: [...keys] }, removal.revision))) {
      void removal.reload();
      throw new Error("侧栏设置有变化，请重试");
    }
    toast.show(hide ? "已从本设备的「全部」移除，可在「筛选与排序」里恢复" : "已恢复到「全部」");
  }
  const projectsPinned = new Set(pins.status === "ready" ? pins.values.projects : []);
  const agentsPinned = new Set(pins.status === "ready" ? pins.values.agents : []);
  const [hostChoice, selectHost] = useState<string | null>(null);
  const hostId = hosts.some((h) => h.serverId === hostChoice) ? hostChoice : null;
  const query = term.trim().toLowerCase();
  const scope = JSON.stringify([hostId, filter, query]);
  const [folds, setFolds] = useState(new Map<string, Set<string>>());
  const closed = folds.get(scope) ?? empty;
  // Keep processed rows until this view is left or explicitly refreshed. Closing one item must not
  // move the next target under the pointer as read receipts arrive.
  const [kept, keep] = useState<Set<string>>(empty);
  function open(key: string) {
    if (filter !== "全部") keep((old) => new Set(old).add(key));
  }
  function toggle(keys: string[]) {
    setFolds((prev) => {
      const next = new Map(prev);
      const toggled = new Set(next.get(scope));
      const expand = keys.every((key) => toggled.has(key));
      for (const key of keys) {
        if (expand) toggled.delete(key);
        else toggled.add(key);
      }
      if (toggled.size) next.set(scope, toggled);
      else next.delete(scope);
      if (next.size > 64) next.delete(next.keys().next().value!);
      return next;
    });
  }

  const connections = new Map(hosts.map((h) => [h.serverId, h]));
  const online = (id: string) => connections.get(id)?.status === "online";
  const [confirmed, publish] = useState<Requests>(() => new Map());
  const hostName = (id: string) => {
    const label = connections.get(id)?.label || id;
    return hosts.some((h) => h.serverId !== id && h.label === label)
      ? label + " · " + id.slice(-5)
      : label;
  };
  const catalog = useProjects({
    groupBy: (p) => ({ key: p.ref.key, title: JSON.stringify([p.displayName, p.rootPath]) }),
  }).map(({ items, title }) => {
    const [name, path] = JSON.parse(title!) as [string, string];
    const ref = items[0];
    const host = hostName(ref.hostId);
    const matched = !query || [name, path, host].some((s) => s.toLowerCase().includes(query));
    return { name, path, ref, host, matched };
  });
  const matchingProjects = new Set(catalog.filter((p) => p.matched).map((p) => p.ref.key));
  const [finished, archived] = useState<WorkspaceRef | null>(null);
  const [awaitingSync, waitForSync] = useState<Set<string>>(empty);
  // A reconnect or a quick undo can skip the event where the row is absent.
  useEffect(() => {
    if (!awaitingSync.size) return;
    const timeout = setTimeout(() => waitForSync(empty), 5000);
    return () => clearTimeout(timeout);
  }, [awaitingSync]);
  const workspaceGroups = useWorkspaces({
    where: (w) => !w.background,
    orderBy: newestCreated,
    groupBy: (w) => {
      if (awaitingSync.has(w.ref.key) || w.ref.key === finished?.key) return ["syncing"];
      if (hostId && hostId !== w.hostId) return ["ordered", "project/" + (w.project?.key ?? "")];
      const keys = ["ordered", "all", "project/" + (w.project?.key ?? "")];
      if (w.indicator === "done" && !w.archivingAt && online(w.hostId)) keys.push("idle");
      if (w.directory) keys.push("dir/" + directoryKey(w.hostId, w.directory));
      if (w.pinnedAt) keys.push("pinned");
      if (w.diffStat && w.diffStat.additions + w.diffStat.deletions > 0) keys.push("dirty");
      if (
        !query ||
        matchingProjects.has(w.project?.key ?? "") ||
        [w.projectDisplayName, w.title, w.name, w.branch, w.directory, hostName(w.hostId)].some(
          (value) => value?.toLowerCase().includes(query),
        )
      )
        keys.push("matched");
      if (workspaceApproval(w.indicator, online(w.hostId))) keys.push("approval");
      return keys;
    },
  });
  const groups = new Map(workspaceGroups.map((g) => [g.key, g.items]));
  // Only bridge a confirmed archive until the active-workspace feed catches
  // up. An unarchive from Paseo should come back without a local restore.
  const history = useRef<{ current?: string; previous?: string }>({});
  useLayoutEffect(() => {
    const active = view.active.workspace;
    const syncing = groups.get("syncing") ?? [];
    if (finished || syncing.length !== awaitingSync.size) {
      waitForSync(new Set(syncing.map((ref) => ref.key)));
    }
    if (finished) {
      archived(null);
      const next = archiveDestination(
        finished,
        active,
        history.current.previous,
        (groups.get("idle") ?? []).filter((ref) => !archiving.has(ref.key)),
        removed,
      );
      if (next) view.navigation.openWorkspace(next);
    }
    if (active && active.key !== history.current.current)
      history.current = { current: active.key, previous: history.current.current };
  });
  const shared = sharedDirectories(workspaceGroups);
  const pinned = new Set(groups.get("pinned")?.map((w) => w.key));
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
      if (state === "done" && (a.status === "idle" || a.status === "closed"))
        keys.push("idle/" + key);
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
  useArchivePreview(
    view,
    jobs,
    history.current.previous,
    (groups.get("idle") ?? []).filter((ref) => !archiving.has(ref.key)), removed,
    (byWorkspace.get("idle/" + view.active.workspace?.key) ?? []).filter(
      (ref) => !archiving.has(ref.key),
    ),
  );
  const running = new Set(byWorkspace.get("running")?.map((a) => a.key));
  const attention = new Set(byWorkspace.get("attention")?.map((a) => a.key));
  const pending = new Set<string>();

  const pendingByHost = new Map<string, number>();
  function addPending(id: string) {
    pendingByHost.set(id, (pendingByHost.get(id) ?? 0) + 1);
  }
  for (const agent of byWorkspace.get("attention") ?? []) addPending(agent.hostId);
  for (const w of approvals) {
    const key = w.key;
    if (
      byWorkspace.has("permission/" + key) ||
      (!matches.has(key) && !byWorkspace.has("match/" + key))
    )
      continue;
    pending.add(key);
    addPending(w.hostId);
  }
  const counts = [0, running.size, attention.size + pending.size];
  const allowed = filter === "全部" ? null : filter === "运行中" ? running : attention;
  // In the project tree a merged row represents the workspace, including
  // its pin and sort order. Per-device conversation pins stay on sessions.
  const compact = flags?.compactRows ?? true;
  let retainedCount = 0;
  const byProject = new Map<string, TreeEntry[]>();
  const dirty = new Set(groups.get("dirty")?.map((w) => w.key));
  const priority = (set: Set<string>) => (a: { key: string }, b: { key: string }) =>
    Number(set.has(b.key)) - Number(set.has(a.key));
  for (const group of workspaceGroups) {
    if (!group.key.startsWith("project/")) continue;
    const list: TreeEntry[] = [];
    for (const ref of [...group.items].sort(priority(pinned))) {
      // Removing a tree row must never conceal a pending request or a running task.
      if (!allowed && (removed.has(ref.key) || archiving.has(ref.key))) continue;
      const agents = (byWorkspace.get("match/" + ref.key) ?? []).filter((a) => {
        if (allowed?.has(a.key)) return true;
        if (archiving.has(ref.key) || archiving.has(a.key)) return false;
        return !allowed || (online(a.hostId) && kept.has(a.key));
      });
      if (allowed) for (const a of agents) if (!allowed.has(a.key)) retainedCount++;
      const showWorkspace =
        (!allowed && matches.has(ref.key)) || (filter === "待处理" && pending.has(ref.key));
      if (!agents.length && !showWorkspace) continue;
      const connected = online(ref.hostId);
      const isShared = shared.has(ref.key);
      const expanded = !!allowed || !closed.has(ref.key);
      const host = hostName(ref.hostId);
      const allAgents = byWorkspace.get("all/" + ref.key) ?? [];
      const workspace: Group = {
        count: allAgents.length,
        sessionIds: allAgents.map((a) => a.id).sort(),
        visibleCount: agents.length,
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
      const sessions = agents.sort(priority(agentsPinned)).map((a) => ({
        kind: "agent" as const,
        ref: a,
        online: connected,
        host,
        pinned: agentsPinned.has(a.key),
        pending: hasRequest(ref.key, a.id),
        retained:
          allowed && !allowed.has(a.key) ? (filter === "运行中" ? "已结束" : "已读") : undefined,
      }));
      list.push(...workspaceRows(workspace, sessions, compact, !!allowed));
    }
    if (list.length) byProject.set(group.key.slice("project/".length), list);
  }
  // Sort before filtering. Searching across hosts keeps the same groups
  // and ordering even if a result is the only visible member of its group.
  const ranks = new Map(groups.get("ordered")?.map((w, index) => [w.key, index]));
  const tree = projectRows(
    catalog.map(({ ref, name, path, host, matched }) => {
      const newest = groups.get("project/" + ref.key)?.[0];
      return {
        ref,
        name,
        path,
        host,
        online: online(ref.hostId),
        pinned: projectsPinned.has(ref.key),
        visible:
          (!hostId || hostId === ref.hostId) &&
          (byProject.has(ref.key) || (!allowed && !!query && matched)),
        rank: newest ? (ranks.get(newest.key) ?? Infinity) : Infinity,
      };
    }),
    byProject,
    allowed ? empty : closed,
    flags?.mergeProjects ?? true,
    flags?.projectOrder ?? "created",
  );
  // Respect the host registry order. Receiving a reply or switching tabs must
  // never move another machine's projects under the pointer.
  const machines = hosts.map((h) => ({
    id: h.serverId,
    label: hostName(h.serverId),
    online: online(h.serverId),
  }));
  const unassigned = byProject.get("") ?? [];
  const grouped = !hostId && machines.length > 1 && !allowed;
  const rows: Entry[] = allowed
    ? [...taskRows(tree, filter === "待处理"), ...taskRows(unassigned, filter === "待处理")].sort(
        (a, b) => Number(b.pinned) - Number(a.pinned),
      )
    : grouped
      ? groupByHost([...tree, ...unassigned], machines, closed, pendingByHost, !!query)
      : [...tree, ...unassigned];
  const hostKeys = rows.flatMap((item) =>
    item.kind === "host" && item.hasItems ? [item.foldKey] : [],
  );
  // Choose after filtering, folding and sorting so a hidden row cannot own the only badge.
  const used = new Set<string>();
  for (const entry of rows) {
    const item =
      entry.kind === "workspace" ? entry : entry.kind === "agent" ? entry.workspace : undefined;
    if (!item?.shared || !item.stats) continue;
    const dir = shared.get(item.ref.key);
    if (!dir) continue;
    item.stats = !used.has(dir);
    used.add(dir);
  }

  const sizes = measure(view);
  let offset = 0;
  const layout = rows.map((item, index) => {
    const length =
      item.kind === "project" || item.kind === "host"
        ? sizes.section
        : allowed
          ? sizes.task
          : sizes.height;
    const frame = { index, length, offset };
    offset += length;
    return frame;
  });
  const paddingBottom = view.layout.compact && !archiving.size ? 85 : 10;
  const keys = rows.map(entryKey);
  const { keepHeader, ...position } = useListPosition(scope, keys, layout, paddingBottom);
  function render({ item }: { item: Entry }) {
    return (
      <SidebarRow
        item={item}
        view={view}
        rename={rename}
        cleanup={showCleanup}
        remove={(ref) => changeRemoval(ref, true)}
        archived={archived}
        fold={(key) => {
          if (item.kind === "host" && item.expanded) keepHeader(key);
          toggle([key]);
        }}
        onOpen={open}
        multi={grouped}
        showProvider={flags?.showProvider ?? false}
      />
    );
  }
  const noItems = filter === "全部" ? "暂无可见工作区" : "暂无" + filter + "的会话";

  return (
    <View style={[flex, { paddingHorizontal: 9, gap: 2 }]}>
      {cleanup ? (
        <WorkspaceCleanup
          target={cleanup}
          view={view}
          archived={archived}
          close={() => showCleanup(null)}
        />
      ) : null}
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
          finish={() => rename((active) => (active === editing ? null : active))}
        />
      ) : (
        <Toolbar
          view={view}
          term={term}
          filter={filter}
          counts={counts}
          retainedCount={retainedCount}
          hostId={hostId}
          hosts={machines}
          removed={(groups.get("all") ?? [])
            .filter((ref) => removed.has(ref.key))
            .map((ref) => {
              const agents = byWorkspace.get("all/" + ref.key);
              return {
                ref,
                host: hostName(ref.hostId),
                single: compact && agents?.length === 1 ? agents[0] : undefined,
              };
            })}
          restore={(ref) => changeRemoval(ref, false)}
          hostFold={
            hostKeys.length > 1
              ? {
                  collapsed: hostKeys.every((key) => closed.has(key)),
                  toggle: () => toggle(hostKeys),
                }
              : undefined
          }
          onSearch={(v) => {
            if (v.trim().toLowerCase() !== query) keep(empty);
            setTerm(v);
          }}
          onFilter={(v) => {
            keep(empty);
            setFilter(v);
          }}
          onHost={(v) => {
            if (v !== hostId) keep(empty);
            selectHost(v);
          }}
        />
      )}
      <ProjectIcons>
        <SidebarMotion view={view}>
          <FlatList
            {...position}
            stickyHeaderIndices={grouped ? stickyHosts(rows, view.layout.platform) : undefined}
            getItemLayout={(_, index) => layout[index]}
            contentContainerStyle={{ paddingBottom }}
            data={rows}
            keyExtractor={entryKey}
            renderItem={render}
            keyboardShouldPersistTaps="handled"
            style={flex}
            ListEmptyComponent={
              <Text
                style={{ padding: 14, color: c.foregroundMuted, fontSize: fontSize?.base ?? 14 }}
              >
                {query ? "没有匹配的会话" : noItems}
              </Text>
            }
          />
        </SidebarMotion>
      </ProjectIcons>
      <ArchiveNotice view={view} />
    </View>
  );
}
