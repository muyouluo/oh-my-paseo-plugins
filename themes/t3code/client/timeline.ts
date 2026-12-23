import { useEffect, useState } from "react";
import { useAgent, useHosts, usePaseo } from "@getpaseo/plugin/client";
import { useQuery } from "@tanstack/react-query";
import { projectHistory } from "./history";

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
  const query = useQuery({
    queryKey: ["t3code", "review", hostId, agentId, version, agent?.last],
    enabled: enabled && !!version,
    staleTime: 15000,
    gcTime: 30000,
    retry: 1,
    queryFn: async () => {
      const page = await paseo.agents
        .ref(agentId)
        .timeline.refetch({ direction: "tail", limit: 120, wholeTurns: true });
      if (page.error) throw new Error(page.error);
      return projectHistory(page);
    },
  });
  return { agent, online, busy, query };
}
