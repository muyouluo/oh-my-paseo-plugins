import { SwitchPill, DraftChoice } from "./client/Switcher";
import { WorkspaceName } from "./client/Naming";
import { z } from "zod";
import { Preferences, preferences } from "./client/Preferences";
import {
  useSettings,
  type PluginSurfaceProps,
  type PluginComposerItemProps,
  type PluginComposerPillItemProps,
  type PluginNewWorkspaceItemProps,
} from "@getpaseo/plugin/client";
import { useSyncExternalStore } from "react";
import type { PluginClientContext, PluginChatFooterItemProps } from "@getpaseo/plugin/client";
import palettes, { schemeFor } from "./client/palettes";
import { useSessionHeader } from "./client/TabActions";
import { useBackdrop } from "./client/web";
import { Threads } from "./client/Threads";
import { ComposerPill } from "@getpaseo/plugin/client/ui";
import { archives } from "./client/archiveWindow";
import { useArchives } from "./client/ArchiveNotice";
import { Review, ReviewLink, openReview } from "./client/Review";

export default function register(client: PluginClientContext) {
  const { sidebarView } = client;
  const subscribe = (notify: () => void) => sidebarView.subscribe(notify);
  const enabled = () => sidebarView.isActive("threads");
  function useFeatures() {
    const active = useSyncExternalStore(subscribe, enabled);
    const state = useSettings(preferences);
    return active && state.status === "ready" ? state.values : null;
  }
  function Display(props: PluginSurfaceProps) {
    useBackdrop(schemeFor(props.theme.colors), props.layout.compact);
    const active = useSyncExternalStore(subscribe, enabled);
    return (
      <Preferences
        {...props}
        active={active}
        selectView={(active) =>
          active ? sidebarView.select("threads") : sidebarView.selectDefault()
        }
      />
    );
  }
  function Footer(props: PluginChatFooterItemProps) {
    return useFeatures()?.review ? <ReviewLink {...props} /> : null;
  }
  function Pill(props: PluginComposerPillItemProps) {
    const flags = useFeatures();
    useBackdrop(schemeFor(props.theme.colors), props.layout.compact);
    useSessionHeader(client, props, !!flags);
    return flags?.switcher &&
      (props.layout.compact || props.layout.platform !== "web" || flags.desktopPill) ? (
      <SwitchPill {...props} client={client} />
    ) : null;
  }
  function UndoPill(props: PluginComposerPillItemProps) {
    const { pending } = useArchives();
    if (
      pending.some(
        (item) =>
          item.hostId === props.host.id &&
          item.workspaceId === props.workspaceId &&
          (!item.agentId || item.agentId === props.agentId),
      )
    )
      return (
        <ComposerPill
          icon="Undo2"
          label={pending.length > 1 ? "恢复全部待归档项" : "恢复 · 取消归档"}
          onPress={() => archives.restore(pending)}
        />
      );
    return null;
  }
  function Draft(props: PluginComposerItemProps) {
    useBackdrop(schemeFor(props.theme.colors), props.layout.compact);
    const flags = useFeatures();
    return flags && (flags.starter || flags.switcher) ? (
      <DraftChoice {...props} starter={flags.starter} switcher={flags.switcher} />
    ) : null;
  }
  function Name(props: PluginNewWorkspaceItemProps) {
    const flags = useFeatures();
    return flags ? <WorkspaceName {...props} visible={flags.naming} /> : null;
  }
  const cleanup = [
    sidebarView.subscribe(() => {
      if (!enabled()) archives.reset();
    }),
    palettes(client),
    client.addComposerPillItem({
      id: "archive-undo",
      title: "恢复待归档项",
      Component: UndoPill,
    }),
    client.addSettingsScreen({
      id: "display",
      title: "显示与交互",
      icon: "Settings",
      Component: Display,
    }),
    client.addCommandCenterItem({
      id: "settings",
      title: "T3 Code · 功能设置",
      icon: "Settings",
      context: "global",
      onSelect: () => client.openSettings("display"),
    }),
    client.addComposerPillItem({
      id: "switch",
      title: "切换会话或模型",
      Component: Pill,
    }),
    client.addComposerItem({ id: "choose", Component: Draft }),
    client.addNewWorkspaceItem({ id: "name", Component: Name }),
    client.addSidebarView({
      id: "threads",
      title: "T3 Code",
      description: "按项目切换会话，筛选运行中和待处理任务。在对话末尾审阅代码。",
      Component: function ThemedThreads(props) {
        useBackdrop(schemeFor(props.theme.colors), props.layout.compact);
        return <Threads {...props} />;
      },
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
    archives.reset();
    for (let i = cleanup.length - 1; i >= 0; i--) await cleanup[i]();
  };
}
