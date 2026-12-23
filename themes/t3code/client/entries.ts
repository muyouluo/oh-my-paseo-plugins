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
  visibleCount: number;
};
export type Session = Extra & {
  kind: "agent";
  ref: AgentRef;
  pending: boolean;
  single?: Group;
  retained?: string;
};
type ProjectFields = Extra & {
  ref: ProjectRef;
  expanded: boolean;
  foldKey: string;
  merged: boolean;
  label: string;
  iconKey: string;
};
export type ProjectEntry = ProjectFields & ({ kind: "project" } | { kind: "source" });
export type Entry = Group | Session | ProjectEntry;

export function entryKey(item: Entry) {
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
const compare = (a: string, b: string) => a.localeCompare(b) || (a < b ? -1 : a > b ? 1 : 0);

function labels(members: readonly Origin[]) {
  const parts = members.map((m) => m.path.split(/[\\/]+/).filter(Boolean));
  return members.map((member, i) => {
    const siblings = members
      .map((_, j) => j)
      .filter((j) => i !== j && members[j].ref.hostId === member.ref.hostId);
    if (!siblings.length) return member.host;
    for (let size = 1; size <= parts[i].length; size++) {
      const end = parts[i].slice(-size).join("/");
      if (siblings.every((j) => parts[j].slice(-size).join("/") !== end))
        return member.host + " · " + end;
    }
    return member.host + " · " + member.ref.id.slice(-6);
  });
}

// Group the complete catalog before applying filters. A presentation group never
// owns a host action, so an offline or filtered sibling cannot retarget a click.
export function projectRows(
  projects: readonly Origin[],
  contents: ReadonlyMap<string, Entry[]>,
  collapsed: ReadonlySet<string>,
  merge: boolean,
  order: "created" | "name",
) {
  const sections = new Map<string, Section>();
  for (const project of projects) {
    const label = project.name.trim().normalize("NFC");
    const key = merge && label ? "title/" + label : "ref/" + project.ref.key;
    const section = sections.get(key) ?? {
      key,
      label,
      members: [] as Origin[],
      rank: Infinity,
      pinned: false,
    };
    section.members.push(project);
    section.rank = Math.min(section.rank, project.rank);
    section.pinned ||= project.pinned;
    sections.set(key, section);
  }
  const rows: Entry[] = [];
  for (const section of [...sections.values()].sort(
    (a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      (order === "created" ? a.rank - b.rank : 0) ||
      compare(a.label, b.label) ||
      compare(a.key, b.key),
  )) {
    const { key, label, members } = section;
    members.sort(
      (a, b) => compare(a.host, b.host) || compare(a.path, b.path) || compare(a.ref.key, b.ref.key),
    );
    const merged = members.length > 1;
    const first = members.find((m) => m.visible);
    if (!first) continue;
    const expanded = !collapsed.has(key);
    rows.push({
      kind: "project",
      ref: members[0].ref,
      pinned: section.pinned,
      expanded,
      merged,
      foldKey: key,
      host: first.host,
      online: members.some((m) => m.visible && m.online),
      label,
      iconKey: merged ? key : first.ref.key,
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
          iconKey: key,
        });
        if (collapsed.has(foldKey)) continue;
      }
      rows.push(...(contents.get(source.ref.key) ?? []));
    }
  }
  rows.push(...(contents.get("") ?? []));
  return rows;
}
