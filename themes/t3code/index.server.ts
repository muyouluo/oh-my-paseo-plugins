import type { PluginServerContext } from "@getpaseo/plugin/server";
import { projectIcons } from "./shared/projectIcons";
import { namedRequest } from "./shared/naming";
import { removeSession } from "./shared/deleteSession";
import { deleteSession, deletionHost, withCleanupLock } from "./server/deleteSession";
import { advanceCleanup, inspectCleanup } from "./shared/cleanup";
import { advance, inspect } from "./server/cleanup";

// The new workspace form accepts metadata, while the creation request accepts a title.
export default function register(server: PluginServerContext) {
  server.registerSettings(projectIcons);
  server.handle(removeSession, deleteSession);
  server.handle(inspectCleanup, async (target, context) => {
    await deletionHost(target.hostId, context);
    return inspect(target, context.paseo);
  });
  server.handle(advanceCleanup, (input, context) =>
    withCleanupLock(input.target.workspaceId, async () => {
      const remove = await deletionHost(input.target.hostId, context);
      return advance(input, context.paseo, remove);
    }),
  );
  return server.addHook("workspace.create.before", async ({ request }) => namedRequest(request));
}
