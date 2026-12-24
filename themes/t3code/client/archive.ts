import type { AgentRef, WorkspaceRef, getPaseoClient } from "@getpaseo/plugin/client";
import { checkWorkspace, finishArchive } from "../shared/workspaceGuard";
import { checkSession, type SessionIdentity } from "../shared/sessionGuard";
import { checkActiveIds, checkAll, listSessions } from "../shared/inventory";

type Api = ReturnType<typeof getPaseoClient>;
type Session = { ref: AgentRef; workspaceId: string; path: string; updatedAt: string };
type Workspace = {
  ref: WorkspaceRef;
  path: string;
  worktree: boolean;
  sessionIds: readonly string[];
};

// A filtered list can unmount and remount the same row during a request.
// Serialize the request across both the menu and the row, including its workspace.
const active = new Set<string>();
async function exclusive(host: string, workspace: string, fn: () => Promise<void>) {
  const key = JSON.stringify([host, workspace]);
  if (active.has(key)) throw new Error("这个工作区正在归档或删除会话，请稍候");
  active.add(key);
  try {
    await fn();
  } finally {
    active.delete(key);
  }
}

export type RemoveSession = (
  target: SessionIdentity & { updatedAt: string },
) => Promise<{ deletedId: string }>;

function runSessionAction(
  api: Api,
  target: Session,
  stillEligible: () => boolean,
  action: "archive" | RemoveSession,
) {
  const { ref, workspaceId, path } = target;
  return exclusive(ref.hostId, workspaceId, async () => {
    const handle = api.agents.ref(ref.id);
    const identity = { hostId: ref.hostId, agentId: ref.id, workspaceId, path };
    if (action === "archive") await listSessions(api, identity, { parentId: ref.id });
    await checkSession(handle, identity, { updatedAt: target.updatedAt, archivedAt: null });
    if (!stillEligible()) throw new Error("会话状态已改变，已取消操作");
    if (action !== "archive") {
      const result = await action({ ...identity, updatedAt: target.updatedAt });
      if (result.deletedId !== ref.id) throw new Error("未收到删除确认，请检查会话状态");
      return;
    }
    const result = await handle.archive();
    if (!result.archivedAt) throw new Error("未收到归档确认，请检查会话状态");
  });
}

export function archiveSession(api: Api, target: Session, stillEligible: () => boolean) {
  return runSessionAction(api, target, stillEligible, "archive");
}

export function deleteSession(
  api: Api,
  target: Session,
  stillEligible: () => boolean,
  remove: RemoveSession,
) {
  return runSessionAction(api, target, stillEligible, remove);
}

export function archiveWorkspace(api: Api, target: Workspace, stillEligible: () => boolean) {
  const { ref, path, worktree } = target;
  return exclusive(ref.hostId, ref.id, async () => {
    const handle = api.workspaces.ref(ref.id);
    const identity = { hostId: ref.hostId, workspaceId: ref.id, path, worktree };
    const sessions = await listSessions(api, identity, "archive");
    checkActiveIds(target.sessionIds, sessions);
    await checkAll(sessions, (item) =>
      checkSession(api.agents.ref(item.id), { ...identity, agentId: item.id }, item, true),
    );
    await checkWorkspace(handle, identity);
    checkActiveIds(target.sessionIds, await listSessions(api, identity, "archive"));
    if (!stillEligible()) throw new Error("工作区已改变，请重新确认归档范围");
    await finishArchive(handle);
  });
}
