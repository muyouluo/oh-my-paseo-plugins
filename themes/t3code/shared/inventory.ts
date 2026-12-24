import type { CleanupPlan } from "./cleanup";

// Both public SDK clients expose this subset. Shared bundles cannot import
// either the client or the server entry point, even for type declarations.
interface SessionDirectory {
  agents: {
    ref(id: string): { address: { serverId: string } };
    list(input: {
      filter: {
        workspaceId: string;
        includeArchived: boolean;
        includeBackground: boolean;
        includeInternal: boolean;
      };
      page: { limit: number; cursor?: string };
    }): Promise<{
      entries: readonly {
        agent: {
          id: string;
          workspaceId?: string | null;
          updatedAt?: string;
          archivedAt?: string | null;
          background?: boolean;
          internal?: boolean;
          labels?: Readonly<Record<string, string>>;
        };
      }[];
      pageInfo: { totalCount?: number | null; hasMore: boolean; nextCursor?: string | null };
    }>;
  };
}

const changed = "工作区或会话已变化，请重新核对范围";

export function checkActiveIds(ids: readonly string[], sessions: CleanupPlan["sessions"]) {
  const active = new Set(sessions.filter((item) => !item.archivedAt).map((item) => item.id));
  if (active.size !== ids.length || ids.some((id) => !active.delete(id))) throw new Error(changed);
}

// Use the same paging and identity checks before archiving and deleting.
// A host can omit unavailable providers, even when includeArchived is set.
export async function listSessions(
  api: SessionDirectory,
  { workspaceId, hostId }: { workspaceId: string; hostId: string },
  purpose: "delete" | "archive" | { parentId: string },
) {
  const sessions: CleanupPlan["sessions"] = [];
  const ids = new Set<string>();
  const pages = new Set<string>();
  let cursor: string | undefined;
  let total: number | undefined;
  for (;;) {
    const page = await api.agents.list({
      filter: {
        workspaceId,
        includeArchived: purpose === "delete",
        includeBackground: true,
        includeInternal: true,
      },
      page: { limit: 200, cursor },
    });
    const info = page.pageInfo;
    if (typeof info.totalCount === "number") {
      if (total !== undefined && total !== info.totalCount) throw new Error(changed);
      total = info.totalCount;
    }
    for (const { agent } of page.entries) {
      const id = agent.id;
      if (
        !id ||
        !agent.updatedAt ||
        ids.has(id) ||
        agent.workspaceId !== workspaceId ||
        api.agents.ref(id).address.serverId !== hostId
      )
        throw new Error(changed);
      if (typeof purpose === "object") {
        if (!agent.archivedAt && agent.labels?.["paseo.parent-agent-id"] === purpose.parentId)
          throw new Error("归档可能同时关闭子会话，请先处理同一工作区的子会话");
      } else if (agent.background || agent.internal)
        throw new Error("工作区包含后台或内部会话，请先处理后再试");
      ids.add(id);
      sessions.push({ id, updatedAt: agent.updatedAt, archivedAt: agent.archivedAt ?? null });
    }
    if (info.hasMore === false && !info.nextCursor) break;
    if (!info.nextCursor || pages.has(info.nextCursor) || !page.entries.length)
      throw new Error(changed);
    cursor = info.nextCursor;
    pages.add(cursor);
  }
  if (total !== undefined && total !== sessions.length) throw new Error(changed);
  sessions.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sessions;
}

// Bound concurrent lookups on large workspaces.
export async function checkAll<T>(items: readonly T[], check: (item: T) => Promise<void>) {
  for (let i = 0; i < items.length; i += 4) {
    await Promise.all(items.slice(i, i + 4).map(check));
  }
}
