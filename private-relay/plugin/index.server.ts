import type { PluginServerContext } from "@getpaseo/plugin/server";
import { relay } from "./shared/relay";
import { createSettings } from "./server/settings";

export default function contribute(server: PluginServerContext) {
  const home = process.env.PASEO_HOME;
  if (!home) throw new Error("PASEO_HOME is required for this host");
  const settings = createSettings(home);
  server.handle(relay, settings.handle);
  return settings.close;
}
