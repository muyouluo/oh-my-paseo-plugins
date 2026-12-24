import { sameDirectory } from "./sessionGuard";

interface Handle {
  refresh(): Promise<{
    id: string;
    title?: string | null;
    workspaceDirectory: string;
    workspaceKind: string;
    background?: boolean;
    archivingAt?: string | null;
    status: string;
    setupStatus?: string | null;
    waitingOn?: number | null;
  } | null>;
  archive(): Promise<{
    archivedAt: string | null;
    warnings?: readonly { code?: string; plugin?: { name: string } }[];
  }>;
}
export type WorkspaceIdentity = {
  hostId: string;
  workspaceId: string;
  path: string;
  worktree: boolean;
};

export async function checkWorkspace(handle: Handle, target: WorkspaceIdentity) {
  const live = await handle.refresh();
  if (
    !live ||
    live.id !== target.workspaceId ||
    !sameDirectory(live.workspaceDirectory, target.path) ||
    live.archivingAt ||
    (live.workspaceKind === "worktree") !== target.worktree ||
    live.background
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

  return live;
}

export async function finishArchive(handle: Handle) {
  // Let Paseo apply every archive warning, including third-party plugin checks.
  // 0.21.x returns only the outcome. Newer hosts can also explain a refusal.
  const result = await handle.archive();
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
}
