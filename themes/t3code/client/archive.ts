import type { AgentRef, WorkspaceRef, getPaseoClient } from "@getpaseo/plugin/client";
import { checkSession, sameDirectory, type SessionIdentity } from "../shared/sessionGuard";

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
    const live = await handle.refresh();
    if (
      !live ||
      live.id !== ref.id ||
      !sameDirectory(live.workspaceDirectory, path) ||
      live.archivingAt ||
      (live.workspaceKind === "worktree") !== worktree ||
      !stillEligible()
    )
      throw new Error("工作区已改变，请重新确认归档范围");
    if (
      live.status === "running" ||
      live.status === "needs_input" ||
      live.status === "waiting" ||
      live.setupStatus === "running" ||
      live.waitingOn
    )
      throw new Error("工作区仍有任务或输入请求，请先处理");
    // Let Paseo apply every archive warning, including third-party plugin checks.
    // 0.21.x returns only the outcome. Newer hosts can also explain a refusal.
    const result: {
      archivedAt: string | null;
      warnings?: readonly { code?: string; plugin?: { name: string } }[];
    } = await handle.archive();
    if (!result.archivedAt) {
      const warning = result.warnings
        ?.map((item) => {
          if (item.plugin) return item.plugin.name + " 已阻止归档，请在默认侧栏查看原因";
          switch (item.code) {
            case "agents.running":
              return "还有任务运行中，请等任务结束后再归档";
            case "directory.not_empty":
              return "归档会删除托管目录中的文件，请先备份或移走文件";
            case "worktree.uncommitted_changes":
              return "工作树有未提交的修改，请先提交或备份";
            case "check_failed":
              return "主机无法完成归档检查，请稍后重试";
            default:
              return "Paseo 已阻止归档，请在默认侧栏查看原因";
          }
        })
        .join("\n");
      throw new Error(warning || "工作区未归档，请检查主机状态");
    }
  });
}
