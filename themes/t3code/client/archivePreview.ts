import { useLayoutEffect, useRef } from "react";
import type { AgentRef, PluginSidebarViewProps, WorkspaceRef } from "@getpaseo/plugin/client";
import { archives } from "./archiveWindow";
import { archiveDestination } from "./navigation";
import { collapsePendingTab, neighborTab } from "./web";

type Jobs = ReturnType<typeof archives.snapshot>;
type Job = Jobs["pending"][number];

// Follow a newly queued archive once. A deliberate change of focus wins,
// including while the plugin is waiting for the host to confirm the archive.
export function useArchivePreview(
  view: PluginSidebarViewProps,
  jobs: Jobs,
  previous: string | undefined,
  idle: readonly WorkspaceRef[],
  excluded: ReadonlySet<string>,
  siblings: readonly AgentRef[],
) {
  const { pending, sending } = jobs;
  const { workspace, agent } = view.active;
  const seen = useRef(new WeakSet<Job>());
  const back = useRef<{
    job: Job;
    from: string;
    to: string;
    arrived: boolean;
    undo: () => void;
  } | null>(null);
  useLayoutEffect(() => {
    const route = back.current;
    if (route) {
      const active = route.job.agentId ? agent?.key : workspace?.key;
      if (active === route.to) route.arrived = true;
      if (!pending.includes(route.job)) {
        back.current = null;
        if (archives.wasRestored(route.job) && active === route.to && !excluded.has(route.from))
          route.undo();
      } else if (active !== route.to && (route.arrived || active !== route.from)) {
        back.current = null;
      }
    }
    for (const job of pending) {
      if (seen.current.has(job)) continue;
      seen.current.add(job);
      if (!workspace || workspace.hostId !== job.hostId || workspace.id !== job.workspaceId)
        continue;
      if (!job.agentId) {
        const next = archiveDestination(workspace, workspace, previous, idle, excluded);
        if (!next) continue;
        back.current = {
          job,
          from: workspace.key,
          to: next.key,
          arrived: false,
          undo: () => view.navigation.openWorkspace(workspace),
        };
        view.navigation.openWorkspace(next);
      } else if (agent?.key === job.key) {
        const nextId = neighborTab(
          job.agentId,
          siblings.map((a) => a.id),
        );
        const next = siblings.find((a) => a.id === nextId && a.hostId === job.hostId);
        if (!next) continue;
        back.current = {
          job,
          from: agent.key,
          to: next.key,
          arrived: false,
          undo: () => view.navigation.openAgent(agent),
        };
        view.navigation.openAgent(next);
      }
    }
  });

  useLayoutEffect(() => {
    if (!workspace) return;
    const release = [...pending, ...sending]
      .filter(
        (job) =>
          job.agentId &&
          job.hostId === workspace.hostId &&
          job.workspaceId === workspace.id &&
          job.key !== agent?.key &&
          seen.current.has(job),
      )
      .map((job) => collapsePendingTab(job.agentId!));
    return () => release.forEach((restore) => restore?.());
  }, [workspace?.key, agent?.key, pending, sending]);
}
