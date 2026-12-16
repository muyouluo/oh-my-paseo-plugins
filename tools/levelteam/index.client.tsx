import type { PluginClientContext } from "@getpaseo/plugin/client";
import { LevelTeamPanel, LevelTeamSettings } from "./client/surfaces";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({
    id: "levelteam",
    title: "LevelTeam 团队经验",
    icon: "BookOpen",
    Component: LevelTeamPanel,
  });
  client.addSettingsScreen({
    id: "levelteam",
    title: "团队经验",
    icon: "SlidersHorizontal",
    Component: LevelTeamSettings,
  });
  client.addSlashCommand({
    name: "levelteam",
    context: "workspace",
    description: "打开团队经验，查询和同步已审核内容",
    argumentHint: "",
    onSubmit({ workspaceLayout }) {
      workspaceLayout.open({ panelId: "levelteam" });
    },
  });
  return () => {};
}
