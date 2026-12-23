import { useLayoutEffect, useSyncExternalStore } from "react";
import {
  useNewWorkspace,
  useProject,
  useWorkspace,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";

export function sourceName(
  hosts: readonly { serverId: string; label: string }[],
  id: string,
  fallback?: string,
) {
  const label = hosts.find((h) => h.serverId === id)?.label || fallback || id;
  return hosts.some((h) => h.serverId !== id && h.label === label)
    ? label + " · " + id.slice(-5)
    : label;
}

// The SDK gives draft controls a host but no workspace or project ID. Never
// borrow another mounted draft's identity, even if their directories coincide.
export type Scope = {
  key: string;
  name: string;
  directory?: string;
  branch?: string | null;
  worktree?: boolean;
};
const scopes = new Map<string, Set<Scope>>();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function usePublish(slot: string, { key, name, directory, branch, worktree }: Scope) {
  useLayoutEffect(() => {
    const entries = scopes.get(slot) ?? new Set<Scope>();
    const entry = { key, name, directory, branch, worktree };
    entries.add(entry);
    scopes.set(slot, entries);
    listeners.forEach((notify) => notify());
    return () => {
      entries.delete(entry);
      if (!entries.size) scopes.delete(slot);
      listeners.forEach((notify) => notify());
    };
  }, [slot, key, name, directory, branch, worktree]);
}
export function WorkspaceScope({ reference }: { reference: WorkspaceRef }) {
  const w = useWorkspace(reference);
  usePublish("draft/" + reference.hostId, {
    key: reference.key,
    name: w?.title || w?.name || "",
    directory: w?.directory || undefined,
    branch: w?.branch,
  });
  return null;
}
export function ProjectScope({ reference }: { reference: ProjectRef }) {
  const project = useProject(reference);
  const setup = useNewWorkspace();
  const worktree = setup.isolation === "worktree";
  const base = setup.baseRef;
  usePublish("new-workspace/" + reference.hostId, {
    key: reference.key,
    name: project?.displayName || setup.project?.name || "",
    directory: project?.rootPath || undefined,
    worktree,
    branch: worktree && base ? (base.type === "branch" ? base.name : "#" + base.number) : null,
  });
  return null;
}
export function useScope(context: string, hostId: string) {
  return useSyncExternalStore(subscribe, () => {
    const entries = scopes.get(context + "/" + hostId);
    if (!entries) return;
    const [first, ...others] = entries;
    if (
      others.every(
        (e) =>
          e.key === first.key &&
          e.directory === first.directory &&
          e.worktree === first.worktree &&
          e.branch === first.branch,
      )
    )
      return first;
  });
}
