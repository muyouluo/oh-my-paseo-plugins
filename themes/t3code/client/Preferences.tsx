import { defineSettings } from "@getpaseo/plugin";
import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import {
  SettingsSection,
  SettingsCard,
  SettingsSwitch,
  SettingsAction,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { Text } from "react-native";
import { z } from "zod";

export const preferences = defineSettings({
  id: "display",
  scope: "device",
  version: 1,
  schema: z.object({
    stats: z.boolean().default(true),
    switcher: z.boolean().default(true),
    starter: z.boolean().default(true),
    naming: z.boolean().default(true),
    review: z.boolean().default(true),
    follow: z.boolean().default(true),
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

const items = [
  ["stats", "显示 Git 增删数", "共用目录只展示一次统计。"],
  ["follow", "定位当前会话", "切换会话时展开对应工作区并滚动到当前行。"],
  ["switcher", "会话与模型", "在已有会话和新建草稿中提供增强选择器。"],
  ["starter", "新会话快捷操作", "从草稿工具栏查看目录、插入任务模板。"],
  ["naming", "新建工作区时命名", "在创建表单中显示工作区名称。"],
  ["review", "对话内审阅", "在对话末尾显示改动和操作。分栏仍可从命令中心打开。"],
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
    <SettingsSection title="本设备 · 使用 T3 Code 侧栏时生效">
      <SettingsCard>
        {items.map(([key, label, hint]) => (
          <SettingsSwitch
            key={key}
            label={label}
            hint={hint}
            disabled={state.saving}
            value={state.values[key]}
            onValueChange={(value) =>
              void state.save({ ...state.values, [key]: value }, state.revision)
            }
          />
        ))}
      </SettingsCard>
      {state.saveError ? (
        <Text style={{ color: theme.colors.statusDanger }}>{state.saveError}</Text>
      ) : null}
      <SettingsCard>
        <SettingsAction
          label="已阅记录"
          hint="仅保留最近 300 个片段的标记，不保存代码。"
          actionLabel="清空标记"
          disabled={history.status !== "ready" || !history.values.files.length || history.saving}
          onPress={() => void history.reset()}
          error={history.saveError ?? undefined}
        />
      </SettingsCard>
    </SettingsSection>
  );
}
