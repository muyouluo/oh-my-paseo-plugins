export function directoryKey(hostId: string, directory: string) {
  const windows = /^(?:[a-z]:[\\/]|\\\\)/i.test(directory);
  const path = windows ? directory.replace(/\\/g, "/").toLowerCase() : directory;
  return JSON.stringify([hostId, path.replace(/\/+$/, "") || "/"]);
}
export function sharedDirectories(
  groups: readonly { key: string; items: readonly { key: string }[] }[],
) {
  const shared = new Map<string, string>();
  for (const group of groups) {
    if (group.key.startsWith("dir/") && group.items.length > 1)
      for (const ref of group.items) shared.set(ref.key, group.key);
  }
  return shared;
}

export const aliasKey = "t3code.alias";
export function displayTitle(agent: {
  title: string | null;
  metadata: Readonly<Record<string, unknown>>;
}) {
  const alias = agent.metadata[aliasKey];
  return typeof alias === "string" && alias.trim() ? alias : agent.title;
}
export function flip(keys: readonly string[], key: string) {
  return keys.includes(key) ? keys.filter((x) => x !== key) : [key, ...keys];
}
