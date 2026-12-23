import type { PluginServerContext } from "@getpaseo/plugin/server";
import { namedRequest } from "./shared/naming";

// The new workspace form accepts metadata, while the creation request accepts a title.
export default function register(server: PluginServerContext) {
  return server.addHook("workspace.create.before", async ({ request }) => namedRequest(request));
}
