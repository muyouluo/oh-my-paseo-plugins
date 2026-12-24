import type { PluginServerContext } from "@getpaseo/plugin/server";
import { projectIcons } from "./shared/projectIcons";
import { namedRequest } from "./shared/naming";
import { removeSession } from "./shared/deleteSession";
import {
  authorizeDeletion,
  cleanupDeadline,
  deleteSession,
  deletionHost,
  withCleanupLock,
} from "./server/deleteSession";
import { advanceCleanup, inspectCleanup } from "./shared/cleanup";
import { advance, inspect } from "./server/cleanup";

// The new workspace form accepts metadata, while the creation request accepts a title.
export default function register(server: PluginServerContext) {
  server.registerSettings(projectIcons);
  server.handle(removeSession, deleteSession);
  server.handle(inspectCleanup, async (target, context) => {
    await authorizeDeletion(target.hostId, context, true);
    return inspect(target, context.paseo);
  });
  server.handle(advanceCleanup, (input, context) =>
    withCleanupLock(input.target.workspaceId, async () => {
      const checkTime = cleanupDeadline();
      await authorizeDeletion(input.target.hostId, context, true);
      const remove =
        input.completed < input.plan.sessions.length
          ? await deletionHost(input.target.hostId)
          : undefined;
      return advance(input, context.paseo, remove, checkTime);
    }),
  );
  return server.addHook("workspace.create.before", async ({ request }) => namedRequest(request));
}
