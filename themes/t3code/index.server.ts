import type { PluginServerContext } from "@getpaseo/plugin/server";
import { projectIcons } from "./shared/projectIcons";
import { namedRequest } from "./shared/naming";
import { removeSession } from "./shared/deleteSession";
import { deleteSession } from "./server/deleteSession";

// The new workspace form accepts metadata, while the creation request accepts a title.
export default function register(server: PluginServerContext) {
  server.registerSettings(projectIcons);
  server.handle(removeSession, deleteSession);
  return server.addHook("workspace.create.before", async ({ request }) => namedRequest(request));
}
