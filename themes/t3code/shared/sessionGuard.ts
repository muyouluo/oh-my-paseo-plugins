export type SessionIdentity = {
  hostId: string;
  agentId: string;
  workspaceId: string;
  path: string;
};

// Match the app's normalized directory against the host's native path.
// Keep POSIX case and literal backslashes, and never resolve ".." or symlinks.
function directory(path: string) {
  if (/^(?:[a-z]:[\\/]|[\\/]{2}[^\\/])/i.test(path)) {
    path = path
      .replace(/\\/g, "/")
      .replace(/^\/\/\?\/UNC\//i, "//")
      .replace(/^\/\/\?\/(?=[a-z]:\/)/i, "")
      .toLowerCase();
  }
  return path.replace(/\/+$/, "") || "/";
}

export function sameDirectory(left: string, right: string) {
  return !!left && !!right && directory(left) === directory(right);
}

// Common subset of the client and server SDK handles. Both runtimes check
// current state independently before a permanent deletion.
interface SessionHandle {
  address: { serverId: string };
  refresh(): Promise<{
    agent: {
      id: string;
      updatedAt?: string;
      workspaceId?: string | null;
      cwd: string;
      archivedAt?: string | null;
      background?: boolean;
      internal?: boolean;
      pendingPermissions: readonly unknown[];
      attentionReason?: string | null;
      status: string;
      activeTurn?: unknown;
      nextTurnPending?: boolean;
      requiresAttention?: boolean;
      backgroundWork?: { count: number } | null;
      waitingOn?: number;
      localWaitingOn?: number;
    };
  } | null>;
  queue: {
    list(options: { timeout: number }): Promise<{ held: boolean; items: readonly unknown[] }>;
  };
  backgroundWork: { list(options: { timeout: number }): Promise<readonly unknown[]> };
}

// Only a confirmed workspace inventory may include an already archived session.
// Paseo rejects queue and background queries on archived agents.
export async function checkSession(
  handle: SessionHandle,
  target: SessionIdentity,
  expected?: { updatedAt: string; archivedAt: string | null },
  workspaceArchive = false,
) {
  const { hostId, agentId, workspaceId, path } = target;
  const archived = expected?.archivedAt;
  // Paseo reports this specific error when a provider has no inventory,
  // e.g. a closed, stored session. Its live snapshot still reports waitingOn.
  const [fresh, queue, background] = await Promise.all([
    handle.refresh().catch(() => {
      throw new Error("无法确认会话状态，请检查主机连接");
    }),
    archived
      ? null
      : handle.queue.list({ timeout: 5000 }).catch(() => {
          throw new Error("无法确认消息队列，请检查主机连接和版本");
        }),
    archived
      ? null
      : handle.backgroundWork.list({ timeout: 5000 }).catch((error: unknown) => {
          if (
            error instanceof Error &&
            error.message === "Background work inventory is unavailable"
          )
            return null;
          throw new Error("无法确认后台任务，请检查主机连接和版本");
        }),
  ]);
  const agent = fresh?.agent;
  if (
    !agent ||
    (agent.archivedAt ?? null) !== (archived ?? null) ||
    (expected && agent.updatedAt !== expected.updatedAt) ||
    agent.id !== agentId ||
    agent.workspaceId !== workspaceId ||
    !sameDirectory(agent.cwd, path) ||
    handle.address.serverId !== hostId ||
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
  if (agent.requiresAttention && !workspaceArchive) throw new Error("请先查看会话中的新消息或错误");
  if (background?.length || agent.backgroundWork?.count || agent.waitingOn || agent.localWaitingOn)
    throw new Error("会话仍有后台任务，请等任务结束后再操作");
  if (archived) return;
  if (background === null && agent.waitingOn !== 0 && agent.backgroundWork?.count !== 0)
    throw new Error("主机未提供后台任务状态，已取消操作");
  if (!queue || queue.held || queue.items.length) throw new Error("请先处理会话中的消息队列");
}
