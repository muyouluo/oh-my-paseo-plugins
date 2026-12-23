import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePaseo } from "@getpaseo/plugin/client";
import { availableModels, discovering } from "./models";

// Discovery is local to a panel visit. A previous visit's cached update count
// must not suppress polling for a service that has just started loading.
export function useModelCatalog(
  hostId: string,
  cwd: string | undefined,
  provider: string | null,
  active: boolean,
  browse: boolean,
) {
  const api = usePaseo();
  const started = useRef(Date.now());
  const options = cwd ? { cwd } : undefined;
  const catalog = useQuery({
    queryKey: ["t3code", "services", hostId, cwd],
    enabled: active,
    retry: 1,
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: (q) =>
      !q.state.error &&
      discovering(q.state.data?.entries ?? []) &&
      Date.now() - started.current < 24000
        ? 2000
        : false,
    queryFn: () => api.providers.snapshot(options),
  });
  const { refetch } = catalog;
  const resolved = catalog.data?.cwd;
  useEffect(() => {
    if (!active) return;
    started.current = Date.now();
    return api.providers.subscribe((update) => {
      if (update.cwd === resolved) void refetch({ cancelRefetch: false });
    });
  }, [api, refetch, resolved, active]);
  const entries = catalog.data?.entries ?? [];
  const available = entries.filter((p) => p.enabled !== false && p.status === "ready");
  const service = available.find((p) => p.provider === provider);
  const models = useQuery({
    queryKey: ["t3code", "models", hostId, provider, cwd],
    enabled: active && !browse && !!service && !catalog.isError,
    staleTime: 0,
    refetchOnMount: "always",
    retry: 1,
    queryFn: async () => {
      if (!service) throw new Error("服务商尚未就绪");
      return availableModels(await api.providers.listModels(service.provider, options));
    },
  });
  const refresh = () => {
    started.current = Date.now();
    void catalog.refetch({ cancelRefetch: false });
    if (!browse && service && !catalog.isError) void models.refetch({ cancelRefetch: false });
  };
  return { entries, available, service, catalog, models, refresh };
}
