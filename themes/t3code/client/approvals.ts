import { useEffect, type Dispatch, type SetStateAction } from "react";
import { getPaseoClient, type WorkspaceRef } from "@getpaseo/plugin/client";

export type Requests = Map<string, ReadonlySet<string>>;

// needs_input may come from a terminal. Only positive agent-level evidence
// can turn a running conversation into an approval request.
export function ApprovalWatch({
  workspace,
  publish,
}: {
  workspace: WorkspaceRef;
  publish: Dispatch<SetStateAction<Requests>>;
}) {
  const { hostId, id, key } = workspace;
  useEffect(() => {
    let stopped = false;
    let dispose: (() => void) | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    function report(ids: ReadonlySet<string>) {
      publish((previous) => {
        const old = previous.get(key);
        if ((old?.size ?? 0) === ids.size && [...ids].every((i) => old?.has(i))) return previous;
        const next = new Map(previous);
        if (ids.size) next.set(key, ids);
        else next.delete(key);
        return next;
      });
    }
    function reconnect() {
      if (stopped || retry) return;
      report(new Set());
      retry = setTimeout(() => {
        retry = undefined;
        dispose?.();
        void connect();
      }, 3000);
    }
    async function connect() {
      const controller = new AbortController();
      const { signal } = controller;
      dispose = () => controller.abort();
      try {
        const { agents } = getPaseoClient(hostId);
        type Update = Parameters<Parameters<typeof agents.subscribe>[0]>[0];
        type Page = Awaited<ReturnType<typeof agents.list>>;
        const listOptions = {
          filter: { workspaceId: id },
          sort: [{ key: "status_priority" as const, direction: "asc" as const }],
          signal,
        };
        // The host replays the first snapshot, but not changes received
        // between its arrival and the resolution of list().
        const buffered: Update[] = [];
        const unbind = agents.subscribe((event) => buffered.push(event));
        dispose = () => {
          unbind();
          controller.abort();
        };
        const { subscription, subscriptionId } = await agents.list({
          ...listOptions,
          page: { limit: 200 },
          subscribe: {},
        });
        const release = () => void subscription.release().catch(() => {});
        unbind();
        if (stopped || signal.aborted) {
          release();
          return;
        }
        let current = new Set<string>();
        let changed = new Set<string>();
        function update(p: Update) {
          if (stopped || signal.aborted || retry) return;
          const agentId = p.kind === "upsert" ? p.agent.id : p.agentId;
          changed.add(agentId);
          const pending = p.kind === "upsert" && p.agent.pendingPermissions.length > 0;
          if (current.has(agentId) === pending) return;
          current = new Set(current);
          if (pending) current.add(agentId);
          else current.delete(agentId);
          report(current);
        }
        async function nextPages(page: Page, touched: Set<string>) {
          const seen = new Set<string>();
          while (page.pageInfo?.hasMore && page.pageInfo.nextCursor) {
            // Permission requests sort first. Stop once we reach lower priorities.
            const last = page.entries.at(-1)?.agent;
            if (!last || (!last.pendingPermissions.length && last.attentionReason !== "permission"))
              break;
            const cursor = page.pageInfo.nextCursor;
            if (seen.has(cursor)) break;
            seen.add(cursor);
            page = await agents.list({ ...listOptions, page: { limit: 200, cursor } });
            if (stopped || signal.aborted || retry || touched !== changed) return;
            current = new Set(current);
            for (const { agent } of page.entries) {
              if (!touched.has(agent.id) && agent.pendingPermissions.length) current.add(agent.id);
            }
            report(current);
          }
        }
        const unsubscribe = subscription.subscribe({
          snapshot(page) {
            if (stopped || signal.aborted || retry) return;
            changed = new Set();
            current = new Set(
              page.entries
                .filter(({ agent }) => agent.pendingPermissions.length > 0)
                .map(({ agent }) => agent.id),
            );
            report(current);
            for (const event of buffered.splice(0)) {
              if (event.subscriptionId === subscriptionId) update(event);
            }
            const generation = changed;
            void nextPages(page, generation).catch(() => {
              if (!signal.aborted && generation === changed) reconnect();
            });
          },
          update(message) {
            if (message.type === "agent_update") update(message.payload);
          },
          error: () => {
            if (!signal.aborted) reconnect();
          },
        });
        dispose = () => {
          unsubscribe();
          controller.abort();
          release();
        };
      } catch {
        dispose?.();
        reconnect();
      }
    }
    void connect();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      dispose?.();
      report(new Set());
    };
  }, [hostId, id, key, publish]);
  return null;
}
