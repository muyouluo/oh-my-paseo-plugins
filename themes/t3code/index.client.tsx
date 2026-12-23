import { SwitchPill, DraftChoice } from "./client/Switcher";
import { WorkspaceName } from "./client/Naming";
import { z } from "zod";
import { useSyncExternalStore } from "react";
import type { PluginClientContext, PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import palettes from "./client/palettes";
import { Threads } from "./client/Threads";
import { Review, ReviewLink, openReview } from "./client/Review";

export default function register(client: PluginClientContext) {
  const { sidebarView } = client;
  const subscribe = (notify: () => void) => sidebarView.subscribe(notify);
  const enabled = () => sidebarView.isActive("threads");
  function Footer(props: PluginChatFooterItemProps) {
    const active = useSyncExternalStore(subscribe, enabled);
    return active ? <ReviewLink {...props} /> : null;
  }
  const cleanup = [
    palettes(client),
    client.addComposerPillItem({
      id: "switch",
      title: "切换会话或模型",
      Component: (props) => <SwitchPill {...props} client={client} />,
    }),
    client.addComposerItem({ id: "choose", Component: DraftChoice }),
    client.addNewWorkspaceItem({ id: "name", Component: WorkspaceName }),
    client.addSidebarView({
      id: "threads",
      title: "T3 Code",
      description: "按项目切换会话，筛选运行中和待处理任务。在对话末尾审阅代码。",
      Component: Threads,
    }),
    client.addChatFooterItem({ id: "changes", Component: Footer }),
    client.addAgentPanel({
      id: "review",
      title: "逐轮审阅",
      icon: "GitCompare",
      locations: ["explorer"],
      minWidth: 370,
      params: z.object({ turnId: z.string().optional() }),
      identity: () => "review",
      Component: Review,
    }),
    client.addCommandCenterItem({
      id: "toggle",
      title: "切换 T3 Code 侧栏",
      icon: "PanelLeft",
      context: "global",
      keywords: ["t3", "sidebar"],
      onSelect: () => sidebarView.toggle("threads"),
    }),
    client.addCommandCenterItem({
      id: "review",
      title: "T3 Code · 逐轮审阅",
      icon: "GitCompare",
      context: "agent",
      keywords: ["t3", "review"],
      onSelect({ agent, workspaceLayout }) {
        openReview(workspaceLayout, agent.id);
      },
    }),
  ];
  return async () => {
    for (let i = cleanup.length - 1; i >= 0; i--) await cleanup[i]();
  };
}
