import type {
  AgentRef,
  WorkspaceRef,
  getPaseoClient,
  PluginWorkspaceLayout,
  usePaseo,
} from "@getpaseo/plugin/client";
import { checkWorkspace, finishArchive } from "../shared/workspaceGuard";
import { checkSession, type SessionIdentity } from "../shared/sessionGuard";
import { checkActiveIds, checkAll, listSessions } from "../shared/inventory";
import { archives } from "./archiveWindow";

type Api = ReturnType<typeof getPaseoClient>;
type Session = { ref: AgentRef; workspaceId: string; path: string; updatedAt: string };
type Workspace = {
  ref: WorkspaceRef;
  path: string;
  worktree: boolean;
  sessionIds: readonly string[];
  title: string | null;
};

// A filtered list can unmount and remount the same row during a request.
// Serialize the request across both the menu and the row, including its workspace.
const active = new Set<string>();
export function checkAvailable(host: string, workspace: string, allowSiblings = false) {
  if (
    active.has(JSON.stringify([host, workspace])) ||
    (!allowSiblings && archives.busy(host, workspace))
  )
    throw new Error("这个工作区正在归档或删除会话，请稍候");
}
export async function exclusive(host: string, workspace: string, fn: () => Promise<void>) {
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
  closeTab?: () => void,
) {
  const { ref, workspaceId, path } = target;
  return exclusive(ref.hostId, workspaceId, async () => {
    const handle = api.agents.ref(ref.id);
    const identity = { hostId: ref.hostId, agentId: ref.id, workspaceId, path };
    await Promise.all([
      action === "archive" ? listSessions(api, identity, { parentId: ref.id }) : undefined,
      checkSession(handle, identity, { updatedAt: target.updatedAt, archivedAt: null }),
    ]);
    if (!stillEligible()) throw new Error("会话状态已改变，已取消操作");
    if (action !== "archive") {
      const result = await action({ ...identity, updatedAt: target.updatedAt });
      if (result.deletedId !== ref.id) throw new Error("未收到删除确认，请检查会话状态");
      return;
    }
    if (closeTab) return closeTab();
    const result = await handle.archive();
    if (!result.archivedAt) throw new Error("未收到归档确认，请检查会话状态");
  });
}

// Paseo's close command archives a root agent and supplies its own undo.
// Never also call agent.archive(), or use close for deletion, sheets or child agents.
export function tabArchive(
  source: ReturnType<typeof usePaseo>,
  layout: PluginWorkspaceLayout,
  target: Session & { child: boolean },
) {
  if (target.child || layout.workspaceId !== target.workspaceId) return;
  const { ref } = target;
  function candidate() {
    const matches = layout
      .get()
      .tabs.filter((tab) => tab.panelId === "paseo/agent" && tab.params.agentId === ref.id);
    if (matches.length !== 1 || !matches[0].paneId || matches[0].modified) return;
    return matches[0].id;
  }
  const id = candidate();
  if (!id) return;
  return async (valid: () => boolean) => {
    const host = await source.hosts.list().then(
      ({ self }) => self.serverId,
      () => null,
    );
    if (host !== ref.hostId || !valid()) return false;
    await runSessionAction(source, target, valid, "archive", () => {
      if (candidate() !== id) throw new Error("会话页签已改变，请重新选择");
      layout.close(id);
    });
    return true;
  };
}

export function archiveSession(api: Api, target: Session, stillEligible: () => boolean) {
  return runSessionAction(api, target, stillEligible, "archive");
}

export async function deleteSession(
  api: Api,
  target: Session,
  stillEligible: () => boolean,
  remove: RemoveSession,
) {
  checkAvailable(target.ref.hostId, target.workspaceId);
  return runSessionAction(api, target, stillEligible, remove);
}

// Read the scope during the undo window. Capture failures too so a canceled
// operation cannot produce an unhandled rejection.
export function archiveScope(api: Api, target: Workspace) {
  return listSessions(api, { hostId: target.ref.hostId, workspaceId: target.ref.id }, "archive")
    .then((sessions) => {
      checkActiveIds(target.sessionIds, sessions);
      return { sessions };
    })
    .catch((error: unknown) => ({ error }));
}

export function archiveWorkspace(
  api: Api,
  target: Workspace,
  stillEligible: () => boolean,
  scope?: ReturnType<typeof archiveScope>,
) {
  const { ref, path, worktree } = target;
  return exclusive(ref.hostId, ref.id, async () => {
    const handle = api.workspaces.ref(ref.id);
    const identity = { hostId: ref.hostId, workspaceId: ref.id, path, worktree };
    const snapshot = await (scope ?? archiveScope(api, target));
    if ("error" in snapshot) throw snapshot.error;
    const { sessions } = snapshot;
    const [live] = await Promise.all([
      checkWorkspace(handle, identity),
      checkAll(sessions, (item) =>
        checkSession(api.agents.ref(item.id), { ...identity, agentId: item.id }, item, true),
      ),
    ]);
    if ((live.title ?? null) !== target.title) throw new Error("工作区名称已改变，已取消归档");
    const final = await listSessions(api, identity, "archive");
    checkActiveIds(target.sessionIds, final);
    if (
      sessions.length !== final.length ||
      sessions.some(
        (s, i) =>
          s.id !== final[i].id ||
          s.updatedAt !== final[i].updatedAt ||
          s.archivedAt !== final[i].archivedAt,
      )
    )
      throw new Error("会话状态已改变，已取消归档");
    if (!stillEligible()) throw new Error("工作区已改变，请重新确认归档范围");
    await finishArchive(handle);
  });
}
