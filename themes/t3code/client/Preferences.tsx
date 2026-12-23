import { defineSettings } from "@getpaseo/plugin";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  SettingsSection,
  SettingsCard,
  SettingsSwitch,
  SettingsSelect,
  SettingsAction,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { Text, View } from "react-native";
import { z } from "zod";

export const preferences = defineSettings({
  id: "display",
  scope: "device",
  version: 1,
  schema: z.object({
    showProvider: z.boolean().default(false),
    mergeProjects: z.boolean().default(true),
    projectOrder: z.enum(["created", "name"]).default("created"),
    inlineStats: z.boolean().default(false),
    desktopPill: z.boolean().default(false),
    switcher: z.boolean().default(true),
    starter: z.boolean().default(true),
    naming: z.boolean().default(true),
    review: z.boolean().default(true),
    compactRows: z.boolean().default(true),
  }),
});
export const bookmarks = defineSettings({
  id: "favorites",
  scope: "device",
  version: 1,
  schema: z.object({
    projects: z.array(z.string()).default([]),
    agents: z.array(z.string()).default([]),
  }),
});
const progress = defineSettings({
  id: "reviewed",
  scope: "device",
  version: 1,
  schema: z.object({ files: z.array(z.string()).default([]) }),
});

export function useReadMarks(host: string, agent: string, turn: string) {
  const state = useSettings(progress);
  const toast = useToast();
  const prefix = JSON.stringify([host, agent, turn]) + "/";
  const ids = state.status === "ready" ? state.values.files : [];
  const picked = new Set(
    ids.filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length)),
  );
  async function toggle(file: string) {
    if (state.status !== "ready" || state.saving) {
      toast.show("审阅进度暂不可写，请稍后重试");
      return;
    }
    const key = prefix + file;
    const files = picked.has(file) ? ids.filter((id) => id !== key) : [...ids, key].slice(-300);
    if (!(await state.save({ files }, state.revision))) {
      toast.error("未能保存已阅标记，请重试");
      void state.reload();
    }
  }
  return { picked, toggle };
}

export const sortOptions = [
  { value: "created", label: "最新创建工作区优先" },
  { value: "name", label: "项目名称" },
] as const;
const sections = [
  [
    "外观",
    [
      [
        "showProvider",
        "会话显示服务商图标",
        "默认只在有状态时显示标记。点击项目图标可更改本机配色和符号。",
      ],
      ["inlineStats", "侧栏显示 Git 增删数", "同一目录只显示一次。可在工作区菜单查看分支和改动。"],
    ],
  ],
  [
    "导航",
    [
      ["mergeProjects", "合并同名项目", "按主机和目录分段，每个来源单独新建工作区。"],
      ["compactRows", "合并单会话工作区", "只有一个会话时共用一行。右键或长按可管理工作区。"],
    ],
  ],
  [
    "会话",
    [
      ["switcher", "增强模型选择器", "在新会话助手和手机会话中切换模型。"],
      ["desktopPill", "桌面会话快捷按钮", "在桌面输入框上方显示「会话与模型」，需开启增强选择器。"],
      ["starter", "新会话快捷操作", "从草稿工具栏查看目录、插入任务模板。"],
      ["naming", "新建工作区时命名", "在创建表单中显示工作区名称。"],
    ],
  ],
  ["审阅", [["review", "对话内审阅", "仅在本轮有文件改动时显示摘要。分栏可从命令中心打开。"]]],
] as const;
export function Preferences({ theme }: PluginSurfaceProps) {
  const state = useSettings(preferences);
  const history = useSettings(progress);
  if (state.status === "loading")
    return <Text style={{ color: theme.colors.foregroundMuted }}>正在读取设置…</Text>;
  if (state.status !== "ready")
    return (
      <SettingsCard>
        <SettingsAction
          label="读取设置失败"
          error={state.error}
          actionLabel="重试"
          onPress={() => void state.reload()}
        />
      </SettingsCard>
    );
  return (
    <View style={{ gap: 18 }}>
      {sections.map(([section, items]) => (
        <SettingsSection title={section} key={section}>
          <SettingsCard>
            {section === "导航" ? (
              <SettingsSelect<"created" | "name">
                label="项目排序"
                hint="置顶优先。阅读和新消息不会改变顺序。"
                options={sortOptions}
                value={state.values.projectOrder}
                disabled={state.saving}
                onValueChange={(projectOrder) =>
                  void state.save({ ...state.values, projectOrder }, state.revision)
                }
              />
            ) : null}
            {items.map(([key, label, hint]) => (
              <SettingsSwitch
                key={key}
                label={label}
                hint={hint}
                disabled={state.saving || (key === "desktopPill" && !state.values.switcher)}
                value={state.values[key]}
                onValueChange={(value) =>
                  void state.save({ ...state.values, [key]: value }, state.revision)
                }
              />
            ))}
          </SettingsCard>
          {section === "审阅" ? (
            <SettingsCard>
              <SettingsAction
                label="已阅记录"
                hint="仅保留最近 300 个片段的标记，不保存代码。"
                actionLabel="清空标记"
                disabled={
                  history.status !== "ready" || !history.values.files.length || history.saving
                }
                onPress={() => void history.reset()}
                error={history.saveError ?? undefined}
              />
            </SettingsCard>
          ) : null}
        </SettingsSection>
      ))}
      {state.saveError ? (
        <Text style={{ color: theme.colors.statusDanger }}>{state.saveError}</Text>
      ) : null}
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.sm ?? 12 }}>
        偏好保存在本设备。多主机使用时，请分别在各主机更新 T3 Code。
      </Text>
    </View>
  );
}
