import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { CleanupPlan } from "../shared/cleanup";
import { checkAll, listSessions } from "../shared/inventory";
import { checkSession } from "../shared/sessionGuard";
import { checkWorkspace, finishArchive, type WorkspaceIdentity } from "../shared/workspaceGuard";

type Api = PluginHandlerContext["paseo"];
type Request = { target: WorkspaceIdentity; plan: CleanupPlan; completed: number };
type Remove = (id: string) => Promise<{ deletedId: string }>;

const changed = "工作区或会话已变化，请重新核对删除范围";

export async function inspect(target: WorkspaceIdentity, api: Api) {
  const { workspaceId, hostId } = target;
  const workspace = api.workspaces.ref(workspaceId);
  const [live, sessions] = await Promise.all([
    checkWorkspace(workspace, target),
    listSessions(api, { hostId, workspaceId }, "delete"),
  ]);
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
export async function advance(
  { target, plan, completed }: Request,
  api: Api,
  remove: Remove | undefined,
  checkTime: () => void,
) {
  const current = await inspect(target, api);
  verifyRemaining(current, plan, completed);
  const next = current.sessions[0];
  if (!next) {
    checkTime();
    await finishArchive(api.workspaces.ref(target.workspaceId));
    return { kind: "archived" as const, workspaceId: target.workspaceId };
  }
  if (!remove) throw new Error(changed);
  async function check(item: CleanupPlan["sessions"][number]) {
    try {
      await checkSession(api.agents.ref(item.id), { ...target, agentId: item.id }, item);
    } catch (e) {
      if (e instanceof Error) throw new Error("会话 " + item.id.slice(0, 8) + " · " + e.message);
      throw e;
    }
  }
  if (completed === 0 && current.sessions.length > 1) {
    await checkAll(current.sessions.slice(1), async (item) => {
      checkTime();
      await check(item);
    });
    verifyRemaining(await inspect(target, api), plan, completed);
  }
  await check(next);
  checkTime();
  const result = await remove(next.id);
  if (result.deletedId !== next.id) throw new Error("未收到正确的删除回执，请刷新核对");
  return { kind: "deleted" as const, deletedId: next.id };
}
