import { useEffect, useState } from "react";
import { useAgent, useHosts, usePaseo } from "@getpaseo/plugin/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { InvalidReviewWindow, reviewWindow, type ReviewWindow } from "./history";

type Api = ReturnType<typeof usePaseo>;
interface Watch {
  version: number;
  listeners: Set<(version: number) => void>;
  stop: () => void;
}
const watches = new Map<string, Watch>();
let revision = 0;

// Multiple views of a conversation share one timeline observation. Use a
// fresh query generation on each initial connection, even on a quick reconnect.
function observe(api: Api, key: string, agentId: string, notify: (v: number) => void) {
  let watch = watches.get(key);
  if (!watch) {
    const entry: Watch = { version: 0, listeners: new Set(), stop: () => {} };
    watches.set(key, entry);
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let release: (() => void) | undefined;
    function refresh() {
      if (stopped) return;
      entry.version = ++revision;
      entry.listeners.forEach((listener) => listener(entry.version));
    }
    function failed() {
      if (stopped || retry) return;
      refresh();
      retry = setTimeout(() => {
        retry = undefined;
        release?.();
        connect();
      }, 5000);
    }
    function connect() {
      try {
        const sub = api.agents.ref(agentId).timeline.subscribe(({ event }) => {
          if (event.type === "error") failed();
          if (
            event.type === "rewind" ||
            event.type === "replacement" ||
            event.type === "subscription_restored"
          )
            refresh();
        });
        release = sub;
        void sub.ready.then(() => {
          if (!entry.version || retry === undefined) refresh();
        }, failed);
      } catch {
        failed();
      }
    }
    entry.stop = () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      release?.();
    };
    connect();
    watch = entry;
  }
  const bound = watch;
  bound.listeners.add(notify);
  notify(bound.version);
  return () => {
    bound.listeners.delete(notify);
    if (!bound.listeners.size) {
      bound.stop();
      watches.delete(key);
    }
  };
}

export function useHistory(agentId: string, hostId: string) {
  const paseo = usePaseo();
  const cache = useQueryClient();
  const agent = useAgent(agentId, (a) => ({
    title: a.title,
    workspaceId: a.workspaceId,
    status: a.status,
    last: a.lastActivityAt,
  }));
  const busy = agent?.status === "running" || agent?.status === "initializing";
  const online = useHosts().some((h) => h.serverId === hostId && h.status === "online");
  const enabled = !!agent && online && !busy;
  const key = JSON.stringify([hostId, agentId]);
  const [ticket, set] = useState({ key: "", version: 0 });
  useEffect(() => {
    if (!enabled) {
      set({ key: "", version: 0 });
      return;
    }
    return observe(paseo, key, agentId, (version) => set({ key, version }));
  }, [key, paseo, enabled, agentId]);
  const version = ticket.key === key ? ticket.version : 0;
  const queryKey = ["t3code", "review", hostId, agentId, version, agent?.last];
  const query = useQuery({
    queryKey,
    enabled: enabled && !!version,
    // A second view must reuse all loaded pages. Fetching just the tail
    // on mount or focus would drop any older turn being read. Activity, timeline
    // replacement and reconnect all advance the key. Explicit retry still works.
    staleTime: Infinity,
    gcTime: 30000,
    retry: 1,
    queryFn: async () => {
      const page = await paseo.agents
        .ref(agentId)
        .timeline.refetch({ direction: "tail", limit: 120, wholeTurns: true });
      return reviewWindow(page, agentId);
    },
  });
  // Keep the last good view mounted across brief disconnects/refetches.
  // The snapshot is read-only and must never cross host/agent boundaries.
  const [snapshot, remember] = useState<{ key: string; data: ReviewWindow }>();
  const data = query.data ?? (snapshot?.key === key ? snapshot.data : undefined);
  if (query.data && (key !== snapshot?.key || query.data !== snapshot?.data))
    remember({ key, data: query.data });
  const status = !online
    ? "主机离线"
    : !agent
      ? "会话暂不可用"
      : busy
        ? "本轮正在执行"
        : query.isError
          ? "读取记录失败"
          : !version || query.isPending || query.isFetching
            ? "正在更新记录"
            : undefined;

  // Both the footer and explorer observe the same page key. Repeated taps
  // share a request, and a late result can only update the original set of pages.
  const cursor = data?.cursor;
  const earlier = useQuery({
    queryKey: [...queryKey, "before", cursor, query.dataUpdatedAt],
    enabled: false,
    retry: false,
    gcTime: 0,
    queryFn: async () => {
      if (!cursor || !data || status) return false;
      const page = await paseo.agents.ref(agentId).timeline.refetch({
        direction: "before",
        cursor,
        limit: 120,
        wholeTurns: true,
      });
      const merged = reviewWindow(page, agentId, data);
      cache.setQueryData<ReviewWindow>(queryKey, (current) =>
        current === data ? merged : current,
      );
      return true;
    },
  });
  const expired = earlier.error instanceof InvalidReviewWindow;
  return {
    agent,
    turns: data?.turns,
    status: status ?? (expired ? "历史记录已变更" : undefined),
    retry:
      online && agent && !busy && !query.isFetching && (query.isError || expired)
        ? () => void query.refetch()
        : undefined,
    older: cursor
      ? {
          pending: earlier.isFetching,
          error: earlier.isError,
          load: () => void earlier.refetch({ cancelRefetch: false }),
          refresh: () => void query.refetch(),
        }
      : undefined,
  };
}

export type ReviewHistory = ReturnType<typeof useHistory>;
