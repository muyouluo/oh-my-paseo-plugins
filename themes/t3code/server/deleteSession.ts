import { execCommand, type PluginHandlerContext } from "@getpaseo/plugin/server";
import { z } from "zod";
import { checkSession, type SessionIdentity } from "../shared/sessionGuard";

const status = z.object({ serverId: z.string(), home: z.string().min(1) });
const result = z.object({ deletedCount: z.literal(1), agentIds: z.tuple([z.string()]) });

const active = new Set<string>();
export async function withCleanupLock<T>(workspaceId: string, run: () => Promise<T>) {
  if (active.has(workspaceId)) throw new Error("工作区正在清理，请稍候");
  active.add(workspaceId);
  try {
    return await run();
  } finally {
    active.delete(workspaceId);
  }
}

// The public 0.22 SDK has archive(), but only the official CLI exposes hard delete.
// Plugin RPCs run on the installation host, even in a multi-host sidebar.
export async function deletionHost(hostId: string, context: PluginHandlerContext) {
  if ("account" in context) {
    const account = z
      .object({ service: z.boolean(), permissions: z.array(z.string()) })
      .safeParse(context.account);
    if (
      !account.success ||
      account.data.service ||
      !account.data.permissions.includes("workspace.write")
    )
      throw new Error("当前账号无权删除会话");
  }
  const cli = process.env.PASEO_CLI || "paseo";
  const options = { timeout: 10000, maxBuffer: 1024 * 1024 };
  const daemon = await execCommand(cli, ["daemon", "status", "--json"], options)
    .then(({ stdout }) => status.parse(JSON.parse(stdout)))
    .catch(() => {
      throw new Error("无法确认主机，请检查官方 Paseo 命令行是否可用");
    });
  if (daemon.serverId !== hostId) throw new Error("请在目标所在主机的 T3 Code 侧栏中删除");
  return async (agentId: string) => {
    if (!z.string().uuid().safeParse(agentId).success) throw new Error("会话 ID 无效");
    const deleted = await execCommand(
      cli,
      ["delete", agentId, "--home", daemon.home, "--json"],
      options,
    )
      .then(({ stdout }) => result.parse(JSON.parse(stdout)))
      .catch(() => null);
    if (deleted?.agentIds[0] !== agentId) throw new Error("主机未确认删除，请刷新会话列表后检查");
    return { deletedId: agentId };
  };
}

export async function deleteSession(target: SessionIdentity, context: PluginHandlerContext) {
  const { agentId, hostId } = target;
  const handle = context.paseo.agents.ref(agentId);
  if (handle.address.serverId !== hostId)
    throw new Error("请在该会话所在主机的 T3 Code 侧栏中删除");
  return withCleanupLock(target.workspaceId, async () => {
    const remove = await deletionHost(hostId, context);
    await checkSession(handle, target);
    return remove(agentId);
  });
}
