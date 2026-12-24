import { useLayoutEffect } from "react";
import {
  useHosts,
  useSettings,
  useWorkspace,
  useWorkspaceLayout,
  type PluginButtonContentProps,
  type PluginClientContext,
  type PluginComposerPillItemProps,
} from "@getpaseo/plugin/client";
import { Options, sessionTarget, useSessionInfo } from "./Actions";
import { bookmarks } from "./Preferences";
import { sourceName } from "./scope";
import { focusedAgent } from "./session";

// Paseo owns the tab's context menu and close button. A composer pill item
// mounts for each visible agent, but only the focused chat owns this button.
export function useSessionHeader(
  client: PluginClientContext,
  { workspaceId, agentId }: PluginComposerPillItemProps,
  enabled: boolean,
) {
  const focused = useWorkspaceLayout(workspaceId, focusedAgent);
  useLayoutEffect(() => {
    if (!enabled || focused !== agentId) return;
    const button = client.addHeaderButton({
      id: "session-actions",
      workspaceId,
      button: {
        title: "当前会话操作",
        label: "会话",
        icon: "MessageSquareMore",
        behavior: {
          kind: "popover",
          Content: (props) => <TabActions {...props} agentId={agentId} />,
        },
      },
    });
    return () => button.remove();
  }, [client, enabled, workspaceId, agentId, focused]);
}

function TabActions(props: PluginButtonContentProps & { agentId: string }) {
  const { workspaceId, agentId, host, close } = props;
  const focused = useWorkspaceLayout(workspaceId, focusedAgent);
  const workspace = useWorkspace(workspaceId, (w) => ({
    hostId: w.hostId,
    needsInput: w.indicator === "needs_input",
  }));
  const agent = useSessionInfo(agentId);
  const hosts = useHosts();
  const pins = useSettings(bookmarks);
  const valid =
    focused === agentId &&
    workspace?.hostId === host.id &&
    agent?.ref.hostId === host.id &&
    agent.ref.id === agentId &&
    agent.workspaceId === workspaceId &&
    !agent.background;
  useLayoutEffect(() => {
    if (!valid) close();
  }, [valid, close]);
  if (!valid) return null;

  const target = sessionTarget(
    agent,
    sourceName(hosts, host.id, host.label),
    hosts.some((h) => h.serverId === host.id && h.status === "online"),
    pins.status === "ready" && pins.values.agents.includes(agent.ref.key),
    workspace.needsInput,
  );
  return (
    <Options
      key={JSON.stringify([target.ref.key, workspaceId, target.path])}
      header
      view={props}
      target={target}
      anchor={null}
      close={close}
    />
  );
}
