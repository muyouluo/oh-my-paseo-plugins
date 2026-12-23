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

export function needsAttention(status: ReturnType<typeof activity>) {
  return status === "error" || status === "permission" || status === "unread";
}

// The public agent snapshot may omit the pending permission; the workspace
// can still tell us an approval is blocking progress.
export function workspaceApproval(indicator: string, online: boolean) {
  return online && indicator === "needs_input";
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
