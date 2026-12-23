import { useEffect, useSyncExternalStore } from "react";
import {
  useProject,
  useWorkspace,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";

// Draft controls do not receive a workspace ID. Share only a mounted selection
// from the same host. Multiple conflicting sources must not pick an arbitrary cwd.
type Scope = { name: string; directory: string; branch?: string | null };
const scopes = new Map<string, Set<Scope>>();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function usePublish(key: string, name: string, directory: string, branch?: string | null) {
  useEffect(() => {
    if (!directory) return;
    const entries = scopes.get(key) ?? new Set<Scope>();
    const entry = { name, directory, branch };
    entries.add(entry);
    scopes.set(key, entries);
    listeners.forEach((notify) => notify());
    return () => {
      entries.delete(entry);
      if (!entries.size) scopes.delete(key);
      listeners.forEach((notify) => notify());
    };
  }, [key, name, directory, branch]);
}
export function WorkspaceScope({ reference }: { reference: WorkspaceRef }) {
  const w = useWorkspace(reference);
  usePublish("draft/" + reference.hostId, w?.title || w?.name || "", w?.directory ?? "", w?.branch);
  return null;
}
export function ProjectScope({ reference }: { reference: ProjectRef }) {
  const project = useProject(reference);
  usePublish(
    "new-workspace/" + reference.hostId,
    project?.displayName ?? "",
    project?.rootPath ?? "",
  );
  return null;
}
export function useScope(context: string, hostId: string) {
  return useSyncExternalStore(subscribe, () => {
    const entries = scopes.get(context + "/" + hostId);
    if (!entries) return;
    const [first, ...others] = entries;
    if (others.every((e) => e.directory === first.directory)) return first;
  });
}
