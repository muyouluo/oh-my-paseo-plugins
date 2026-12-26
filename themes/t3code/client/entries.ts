import type { AgentRef, ProjectRef, WorkspaceRef } from "@getpaseo/plugin/client";

export type Extra = { host: string; pinned: boolean; online: boolean };
export type Group = Extra & {
  kind: "workspace";
  ref: WorkspaceRef;
  shared: boolean;
  stats: boolean;
  expanded: boolean;
  hasChildren: boolean;
  unresolved: boolean;
  count: number;
  sessionIds: string[];
  visibleCount: number;
  // One-click destination of a compact workspace, never its action target.
  single?: Session;
  // Only task views show a second line. Unassigned workspaces have no project name.
  context?: string;
};
export type Session = Extra & {
  kind: "agent";
  ref: AgentRef;
  pending: boolean;
  workspace?: Group;
  retained?: string;
};
type ProjectFields = Extra & {
  ref: ProjectRef;
  expanded: boolean;
  foldKey: string;
  merged: boolean;
  label: string;
  iconKey: string;
  sharedIconKey: string;
  legacyIconKey?: string;
};
export type ProjectEntry = ProjectFields & ({ kind: "project" } | { kind: "source" });
export type Host = { id: string; label: string; online: boolean };
export type HostEntry = Host & {
  kind: "host";
  foldKey: string;
  expanded: boolean;
  projects: number;
  hasItems: boolean;
  pending: number;
};
export type TreeEntry = Group | Session | ProjectEntry;
export type Entry = TreeEntry | HostEntry;

// Android Fabric can crash in addViewAt when a filtered task list is
// replaced with a tree with sticky headers. Keep native machine rows inline.
export function stickyHosts(rows: readonly Entry[], platform: string) {
  if (platform !== "web") return;
  const indices = rows.flatMap((item, index) => (item.kind === "host" ? [index] : []));
  return indices.length ? indices : undefined;
}

export function workspaceRows(
  workspace: Group,
  sessions: Session[],
  compact: boolean,
  tasks: boolean,
): (Group | Session)[] {
  if (tasks) return [workspace, ...sessions.map((item) => ({ ...item, workspace }))];
  // Matching one of several conversations still needs a separate parent row.
  if (compact && workspace.count === 1 && sessions.length === 1) {
    return [{ ...workspace, single: sessions[0], hasChildren: false }];
  }
  if (!workspace.expanded) return [workspace];
  return [workspace, ...sessions];
}

export function entryKey(item: Entry) {
  if (item.kind === "host") return item.foldKey;
  return item.kind + ":" + (item.kind === "project" ? item.foldKey : item.ref.key);
}

export type Origin = Extra & {
  ref: ProjectRef;
  name: string;
  path: string;
  visible: boolean;
  // Position of the newest workspace in the full creation-ordered list.
  rank: number;
};
type Section = { key: string; label: string; members: Origin[]; rank: number; pinned: boolean };
export const compareLabels = (a: string, b: string) =>
  a.localeCompare(b) || (a < b ? -1 : a > b ? 1 : 0);

// Only directories on a single host can share a header. Use the shortest
// distinct path suffix instead of repeating that host on every directory.
function labels(members: readonly Origin[]) {
  const parts = members.map((m) => m.path.split(/[\\/]+/).filter(Boolean));
  return members.map((member, i) => {
    for (let size = 1; size <= parts[i].length; size++) {
      const end = parts[i].slice(-size).join("/");
      if (parts.every((path, j) => i === j || path.slice(-size).join("/") !== end)) return end;
    }
    return member.ref.id.slice(-6);
  });
}

export function groupByHost(
  rows: readonly TreeEntry[],
  hosts: readonly Host[],
  collapsed: ReadonlySet<string>,
  pending: ReadonlyMap<string, number>,
  searching: boolean,
) {
  const groups = new Map<string, TreeEntry[]>();
  for (const row of rows) {
    const id = row.ref.hostId;
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  const result: Entry[] = [];
  for (const host of hosts) {
    const items = groups.get(host.id) ?? [];
    if (searching && !items.length) continue;
    const foldKey = "host:" + host.id;
    const expanded = !collapsed.has(foldKey);
    result.push({
      ...host,
      kind: "host",
      foldKey,
      expanded,
      projects: items.filter((item) => item.kind === "project").length,
      hasItems: items.length > 0,
      pending: pending.get(host.id) ?? 0,
    });
    if (expanded) result.push(...items);
  }
  return result;
}

// The task queue consumes the fully expanded tree. Preserve the exact workspace
// for context even when its header is omitted or its project has a namesake.
export function taskRows(tree: readonly TreeEntry[], showRequests: boolean) {
  const result: (Group | Session)[] = [];
  let context = "";
  for (const item of tree) {
    if (item.kind === "workspace") {
      // A request not attributed to any particular agent still needs an entry.
      if (showRequests && item.unresolved) result.push({ ...item, context, hasChildren: false });
    } else if (item.kind === "agent") {
      if (!item.workspace) throw new Error("任务列表缺少会话所属的工作区");
      result.push({ ...item, workspace: { ...item.workspace, context, hasChildren: false } });
    } else {
      context = item.label;
    }
  }
  return result;
}

// Group the complete catalog before applying filters. A presentation group never
// owns a host action, so an offline or filtered sibling cannot retarget a click.
export function projectRows(
  projects: readonly Origin[],
  contents: ReadonlyMap<string, TreeEntry[]>,
  collapsed: ReadonlySet<string>,
  merge: boolean,
  order: "created" | "name",
) {
  const sections = new Map<string, Section>();
  for (const project of projects) {
    const label = project.name.trim().normalize("NFC");
    const key =
      merge && label
        ? "host-title/" + JSON.stringify([project.ref.hostId, label])
        : "ref/" + project.ref.key;
    const section = sections.get(key) ?? {
      key,
      label,
      members: [] as Origin[],
      rank: Infinity,
      pinned: false,
    };
    section.members.push(project);
    section.rank = Math.min(section.rank, project.rank);
    section.pinned ||= project.visible && project.pinned;
    sections.set(key, section);
  }
  const rows: TreeEntry[] = [];
  for (const section of [...sections.values()].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      (order === "created" ? a.rank - b.rank : 0) ||
      compareLabels(a.label, b.label) ||
      compareLabels(a.key, b.key),
  )) {
    const { key, label, members } = section;
    members.sort((a, b) => compareLabels(a.path, b.path) || compareLabels(a.ref.key, b.ref.key));
    // The default icon stays tied to the same origin through a pin or filter.
    const representative = members[0].ref;
    if (section.pinned) members.sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const merged = members.length > 1;
    // Sync only stable IDs. A source row edits the same icon as its header.
    const sharedIconKey = JSON.stringify([
      representative.hostId,
      representative.id,
      merged ? "group" : "project",
    ]);
    const legacyIconKey = merge && label ? "title/" + label : undefined;
    const first = members.find((m) => m.visible);
    if (!first) continue;
    const expanded = !collapsed.has(key);
    rows.push({
      kind: "project",
      ref: representative,
      pinned: section.pinned,
      expanded,
      merged,
      foldKey: key,
      host: first.host,
      online: members.some((m) => m.visible && m.online),
      label,
      sharedIconKey,
      iconKey: merged ? key : first.ref.key,
      legacyIconKey,
    });
    if (!expanded) continue;
    const sourceLabels = merged ? labels(members) : [];
    for (const [i, source] of members.entries()) {
      if (!source.visible) continue;
      if (merged) {
        const foldKey = source.ref.key;
        rows.push({
          kind: "source",
          ref: source.ref,
          pinned: source.pinned,
          online: source.online,
          host: source.host,
          foldKey,
          label: sourceLabels[i],
          expanded: !collapsed.has(foldKey),
          merged,
          sharedIconKey,
          iconKey: key,
          legacyIconKey,
        });
        if (collapsed.has(foldKey)) continue;
      }
      rows.push(...(contents.get(source.ref.key) ?? []));
    }
  }
  return rows;
}
