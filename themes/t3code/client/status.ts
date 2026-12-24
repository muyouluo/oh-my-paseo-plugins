interface Activity {
  status: string;
  attentionReason?: string | null;
  requiresAttention: boolean;
  backgroundWork: { count: number };
}

export function activity(agent: Activity, online: boolean) {
  if (!online) return "offline";
  if (agent.attentionReason === "permission") return "permission";
  if (agent.requiresAttention && agent.attentionReason === "error") return "error";
  if (agent.status === "running" || agent.status === "initializing") return "running";
  if (agent.requiresAttention) return "unread";
  if (agent.backgroundWork.count > 0) return "waiting";
  return "done";
}

// Use the same eligibility for the hover shortcut and the context menu.
// Recheck the actual session and queue before archiving or deleting.
export function archiveBlockedReason(agent: Activity, online: boolean, pending: boolean) {
  if (!online) return "请先连接主机";
  if (pending || agent.attentionReason === "permission") return "请先处理会话中的输入或审批请求";
  if (agent.status === "running" || agent.status === "initializing")
    return "运行结束后可归档或删除";
  if (agent.requiresAttention) return "请先查看会话中的新消息或错误";
  if (agent.backgroundWork.count) return "请先等待后台任务结束";
  if (agent.status !== "idle" && agent.status !== "closed") return "会话空闲后可归档或删除";
}

export function needsAttention(status: ReturnType<typeof activity>) {
  return status === "error" || status === "permission" || status === "unread";
}

// The public agent snapshot may omit the pending permission; the workspace
// can still tell us an approval is blocking progress.
export function workspaceApproval(indicator: string, online: boolean) {
  return online && indicator === "needs_input";
}

export function activityTime(value: string) {
  const time = new Date(value);
  if (Number.isNaN(time.getTime())) return undefined;
  const hh = String(time.getHours()).padStart(2, "0");
  const mm = String(time.getMinutes()).padStart(2, "0");
  return `最近活动 ${time.getFullYear()}/${time.getMonth() + 1}/${time.getDate()} ${hh}:${mm}`;
}

export function timestamp(value: string) {
  const time = new Date(value);
  const today = new Date();
  if (time.toDateString() !== today.toDateString())
    return time.getMonth() + 1 + "/" + time.getDate();
  return (
    String(time.getHours()).padStart(2, "0") + ":" + String(time.getMinutes()).padStart(2, "0")
  );
}
