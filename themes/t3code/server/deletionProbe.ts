type Request = { hostId: string; workspaceId: string; agentId: string };

// Speculate only on the read-only CLI status lookup. The result is single-use,
// scoped to the exact target, and expires even if the lookup is still in flight.
// Permissions and the live session are checked separately on every actual write.
export function createDeletionProbe<T>(
  lookup: (hostId: string) => Promise<T>,
  now = () => performance.now(),
) {
  let pending: { key: string; until: number; result: Promise<T> } | undefined;
  const keyOf = ({ hostId, workspaceId, agentId }: Request) =>
    JSON.stringify([hostId, workspaceId, agentId]);
  return {
    prepare(target: Request) {
      const key = keyOf(target);
      if (pending?.key === key && now() < pending.until) return;
      const result = lookup(target.hostId);
      pending = { key, until: now() + 2000, result };
      void result.catch(() => {
        if (pending?.result === result) pending = undefined;
      });
    },
    take(target: Request) {
      if (pending?.key !== keyOf(target)) return lookup(target.hostId);
      const probe = pending;
      pending = undefined;
      return now() < probe.until ? probe.result : lookup(target.hostId);
    },
  };
}
