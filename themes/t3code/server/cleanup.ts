import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { CleanupPlan } from "../shared/cleanup";
import { checkSession } from "../shared/sessionGuard";
import { checkWorkspace, finishArchive, type WorkspaceIdentity } from "../shared/workspaceGuard";

type Api = PluginHandlerContext["paseo"];
type Request = { target: WorkspaceIdentity; plan: CleanupPlan; completed: number };
type Remove = (id: string) => Promise<{ deletedId: string }>;

const changed = "工作区或会话已变化，请重新核对删除范围";

export async function inspect(target: WorkspaceIdentity, api: Api) {
  const { workspaceId, hostId } = target;
  const workspace = api.workspaces.ref(workspaceId);
  const live = await checkWorkspace(workspace, target);
  const sessions: CleanupPlan["sessions"] = [];
  const ids = new Set<string>();
  const pages = new Set<string>();
  let cursor: string | undefined;
  let total: number | undefined;
  for (;;) {
    const page = await api.agents.list({
      filter: {
        workspaceId,
        includeArchived: true,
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
      if (agent.background || agent.internal)
        throw new Error("工作区包含后台或内部会话，无法安全批量删除");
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
  return { title: live.title ?? null, sessions };
}

function verifyRemaining(current: CleanupPlan, plan: CleanupPlan, completed: number) {
  if (
    completed > plan.sessions.length ||
    current.title !== plan.title ||
    current.sessions.length !== plan.sessions.length - completed ||
    current.sessions.some((s, i) => {
      const before = plan.sessions[i + completed];
      return (
        s.id !== before.id || s.updatedAt !== before.updatedAt || s.archivedAt !== before.archivedAt
      );
    })
  )
    throw new Error(changed);
}

// Check the entire batch before the first irreversible step. Refresh again
// for every step, even if a previous step just checked this particular ID.
export async function advance({ target, plan, completed }: Request, api: Api, remove: Remove) {
  const current = await inspect(target, api);
  verifyRemaining(current, plan, completed);
  const next = current.sessions[0];
  if (!next) {
    await finishArchive(api.workspaces.ref(target.workspaceId));
    return { kind: "archived" as const, workspaceId: target.workspaceId };
  }
  async function check(item: CleanupPlan["sessions"][number]) {
    try {
      await checkSession(api.agents.ref(item.id), { ...target, agentId: item.id }, item);
    } catch (e) {
      if (e instanceof Error) throw new Error("会话 " + item.id.slice(0, 8) + " · " + e.message);
      throw e;
    }
  }
  if (completed === 0 && current.sessions.length > 1) {
    for (const item of current.sessions.slice(1)) await check(item);
    verifyRemaining(await inspect(target, api), plan, completed);
  }
  await check(next);
  const result = await remove(next.id);
  if (result.deletedId !== next.id) throw new Error("未收到正确的删除回执，请刷新核对");
  return { kind: "deleted" as const, deletedId: next.id };
}
