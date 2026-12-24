import type { AgentRef, WorkspaceRef, getPaseoClient } from "@getpaseo/plugin/client";
import { checkWorkspace, finishArchive } from "../shared/workspaceGuard";
import { checkSession, type SessionIdentity } from "../shared/sessionGuard";

type Api = ReturnType<typeof getPaseoClient>;
type Session = { ref: AgentRef; workspaceId: string; path: string };
type Workspace = { ref: WorkspaceRef; path: string; worktree: boolean };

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

export type RemoveSession = (target: SessionIdentity) => Promise<{ deletedId: string }>;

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
    await checkSession(handle, identity);
    if (!stillEligible()) throw new Error("会话状态已改变，已取消操作");
    if (action !== "archive") {
      const result = await action(identity);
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
    await checkWorkspace(handle, { hostId: ref.hostId, workspaceId: ref.id, path, worktree });
    if (!stillEligible()) throw new Error("工作区已改变，请重新确认归档范围");
    await finishArchive(handle);
  });
}
