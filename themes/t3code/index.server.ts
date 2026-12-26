import type { PluginServerContext } from "@getpaseo/plugin/server";
import { projectIcons } from "./shared/projectIcons";
import { namedRequest } from "./shared/naming";
import { prepareRemoval, removeSession } from "./shared/deleteSession";
import {
  authorizeDeletion,
  cleanupDeadline,
  deleteSession,
  deletionProbe,
  withCleanupLock,
} from "./server/deleteSession";
import { advanceCleanup, inspectCleanup } from "./shared/cleanup";
import { advance, inspect } from "./server/cleanup";

// The new workspace form accepts metadata, while the creation request accepts a title.
export default function register(server: PluginServerContext) {
  server.registerSettings(projectIcons);
  server.handle(prepareRemoval, async (target, context) => {
    await authorizeDeletion(target.hostId, context);
    deletionProbe.prepare(target);
    return { started: true };
  });
  server.handle(removeSession, deleteSession);
  server.handle(inspectCleanup, async (target, context) => {
    await authorizeDeletion(target.hostId, context, true);
    const plan = await inspect(target, context.paseo);
    if (plan.sessions.length) deletionProbe.prepare({ ...target, agentId: plan.sessions[0].id });
    return plan;
  });
  server.handle(advanceCleanup, (input, context) =>
    withCleanupLock(input.target.workspaceId, async () => {
      const checkTime = cleanupDeadline();
      await authorizeDeletion(input.target.hostId, context, true);
      const remove =
        input.completed < input.plan.sessions.length
          ? await deletionProbe.take({
              ...input.target,
              agentId: input.plan.sessions[input.completed].id,
            })
          : undefined;
      return advance(input, context.paseo, remove, checkTime);
    }),
  );
  return server.addHook("workspace.create.before", async ({ request }) => namedRequest(request));
}
