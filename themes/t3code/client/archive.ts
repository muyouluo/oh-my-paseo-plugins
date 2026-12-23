import type { AgentRef, WorkspaceRef, getPaseoClient } from "@getpaseo/plugin/client";

type Api = ReturnType<typeof getPaseoClient>;
type Session = { ref: AgentRef; workspaceId: string; path: string };
type Workspace = { ref: WorkspaceRef; path: string; worktree: boolean };

// A filtered list can unmount and remount the same row during a request.
// Serialize the request across both the menu and the row, including its workspace.
const active = new Set<string>();
async function exclusive(host: string, workspace: string, fn: () => Promise<void>) {
  const key = JSON.stringify([host, workspace]);
  if (active.has(key)) throw new Error("这个工作区正在归档，请稍候");
  active.add(key);
  try {
    await fn();
  } finally {
    active.delete(key);
  }
}

export function archiveSession(api: Api, target: Session, stillEligible: () => boolean) {
  const { ref, workspaceId, path } = target;
  return exclusive(ref.hostId, workspaceId, async () => {
    const handle = api.agents.ref(ref.id);
    // Paseo reports this specific error when a provider has no inventory,
    // e.g. a closed, stored session. Its live snapshot still reports waitingOn.
    const [fresh, queue, background] = await Promise.all([
      handle.refresh().catch(() => {
        throw new Error("无法确认会话状态，请检查主机连接");
      }),
      handle.queue.list({ timeout: 5000 }).catch(() => {
        throw new Error("无法确认消息队列，请检查主机连接和版本");
      }),
      handle.backgroundWork.list({ timeout: 5000 }).catch((error: unknown) => {
        if (error instanceof Error && error.message === "Background work inventory is unavailable")
          return null;
        throw new Error("无法确认后台任务，请检查主机连接和版本");
      }),
    ]);
    const agent = fresh?.agent;
    if (
      !agent ||
      agent.archivedAt ||
      agent.id !== ref.id ||
      agent.workspaceId !== workspaceId ||
      agent.cwd !== path ||
      handle.address.serverId !== ref.hostId ||
      agent.background ||
      agent.internal
    ) {
      throw new Error("会话位置或状态已改变，请重新选择");
    }
    if (agent.pendingPermissions.length || agent.attentionReason === "permission")
      throw new Error("请先处理会话中的审批请求");
    if (
      (agent.status !== "idle" && agent.status !== "closed") ||
      agent.activeTurn ||
      agent.nextTurnPending
    )
      throw new Error("会话尚未空闲，请稍后再试");
    if (agent.requiresAttention) throw new Error("请先查看会话中的新消息或错误");
    if (
      background?.length ||
      agent.backgroundWork?.count ||
      agent.waitingOn ||
      ("localWaitingOn" in agent && agent.localWaitingOn)
    )
      throw new Error("会话仍有后台任务，请等任务结束后再归档");
    if (background === null && agent.waitingOn !== 0 && agent.backgroundWork?.count !== 0)
      throw new Error("主机未提供后台任务状态，已取消归档");
    if (queue.held || queue.items.length) throw new Error("请先处理会话中的消息队列");
    if (!stillEligible()) throw new Error("会话状态已改变，已取消归档");
    const result = await handle.archive();
    if (!result.archivedAt) throw new Error("未收到归档确认，请检查会话状态");
  });
}

export function archiveWorkspace(api: Api, target: Workspace, stillEligible: () => boolean) {
  const { ref, path, worktree } = target;
  return exclusive(ref.hostId, ref.id, async () => {
    const handle = api.workspaces.ref(ref.id);
    const live = await handle.refresh();
    if (
      !live ||
      live.id !== ref.id ||
      live.workspaceDirectory !== path ||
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
