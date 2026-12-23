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

// Activity and read timestamps can change when a tab is selected.
// Keep the order deterministic even for imported sessions with equal timestamps.
export function newestCreated(
  a: { createdAt: string | null; ref: { key: string } },
  b: { createdAt: string | null; ref: { key: string } },
) {
  const delta = (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  return delta || a.ref.key.localeCompare(b.ref.key);
}
export function mergeSingle(enabled: boolean, total: number, matched: number) {
  return enabled && total === 1 && matched === 1;
}
