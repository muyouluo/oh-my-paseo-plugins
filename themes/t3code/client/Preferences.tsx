import { PhotoMask } from "./PhotoMask";
import { schemeFor } from "./palettes";
import type { Layout, Lighting, Wallpaper } from "./appearance";
import { useWallpaperPrefs } from "./web";
import { useRef, useState } from "react";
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
import { Text, View, Platform } from "react-native";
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
export const removedWorkspaces = defineSettings({
  id: "removed-workspaces",
  scope: "device",
  version: 1,
  schema: z.object({ keys: z.array(z.string()).default([]) }),
});
const progress = defineSettings({
  id: "reviewed",
  scope: "device",
  version: 1,
  schema: z.object({ files: z.array(z.string()).default([]) }),
});

export function useReadMarks(host: string, agent: string, turn: string) {
  const state = useSettings(progress);
  const writing = useRef(false);
  const toast = useToast();
  const prefix = JSON.stringify([host, agent, turn]) + "/";
  const ids = state.status === "ready" ? state.values.files : [];
  const picked = new Set(
    ids.filter((id) => id.startsWith(prefix)).map((id) => id.slice(prefix.length))
  );
  async function toggle(file: string): Promise<boolean> {
    if (writing.current) return false;
    if (state.status !== "ready" || state.saving) {
      toast.show("审阅进度暂不可写，请稍后重试");
      return false;
    }
    const key = prefix + file;
    const files = picked.has(file) ? ids.filter((id) => id !== key) : [...ids, key].slice(-300);
    writing.current = true;
    try {
      if (await state.save({ files }, state.revision)) return true;
    } catch {
      // Reconcile with the host even if a transport error interrupted the reply.
    } finally {
      writing.current = false;
    }
    toast.error("未能保存已阅标记，请重试");
    void state.reload();
    return false;
  }
  return { picked, toggle };
}

export const sortOptions = [
  { value: "created", label: "最新创建工作区优先" },
  { value: "name", label: "项目名称" },
] as const;
const sections = [
  [
    "侧栏",
    [
      ["mergeProjects", "合并同一主机的同名项目", "按目录区分同名项目。不同主机始终分开显示。"],
      ["compactRows", "合并单会话工作区", "只显示工作区行，点击直达会话。关闭后可单独管理会话行。"],
      ["showProvider", "会话显示服务商图标", "运行、审批和未读状态优先显示。"],
      ["inlineStats", "侧栏显示 Git 增删数", "同一目录只显示一次。"],
    ],
  ],
  [
    "新建与切换",
    [
      ["naming", "新建工作区时命名", "名称留空时沿用自动命名。"],
      ["starter", "新会话快捷操作", "查看工作位置，把任务模板追加到草稿。"],
      ["switcher", "增强模型选择器", "新会话可选服务商，已有会话可切换同一服务商的模型。"],
      ["desktopPill", "桌面会话快捷按钮", "在输入框上方显示「会话与模型」。"],
    ],
  ],
  ["审阅", [["review", "对话内审阅", "在对话末尾查看改动，选中代码后可引用到草稿。"]]],
] as const;

interface Activation {
  active: boolean;
  selectView: (active: boolean) => Promise<void>;
}

export function Preferences(props: PluginSurfaceProps & Activation) {
  return (
    <View style={{ gap: 6 }}>
      {!props.layout.compact && Platform.OS === "web" && <LocalAppearance theme={props.theme} />}
      <FeaturePreferences {...props} />
    </View>
  );
}

function LocalAppearance({ theme }: Pick<PluginSurfaceProps, "theme">) {
  const toast = useToast();
  const scheme = schemeFor(theme.colors);
  const wall = useWallpaperPrefs(scheme);
  async function apply(patch: Partial<Layout>) {
    try {
      await wall?.change(patch);
    } catch {
      toast.error("无法保存外观设置，请检查本机存储空间");
    }
  }

  if (!wall)
    return (
      <SettingsSection title="桌面外观">
        <SettingsCard>
          <Text style={{ padding: 14, color: theme.colors.foregroundMuted }}>
            在「设置 → 外观」选 T3 Code Dark 或 Light，回到这里切换无边界和壁纸。
          </Text>
        </SettingsCard>
      </SettingsSection>
    );
  return (
    <SettingsSection title="桌面外观 · 本机">
      <SettingsCard>
        <SettingsSwitch
          testID="t3-borderless"
          label="无边界"
          hint={
            scheme === "dark"
              ? "隐藏分隔线。此项只影响深色主题。"
              : "隐藏分隔线。此项只影响浅色主题。"
          }
          value={wall.borderless}
          onValueChange={(borderless) => apply({ borderless })}
        />
        <SettingsSelect<Wallpaper>
          testID="t3-background"
          label="背景"
          hint={
            wall.suppressed
              ? "系统当前限制透明效果，暂时使用纯色。"
              : "切换深浅主题时保留当前壁纸和动效。"
          }
          value={wall.wallpaper}
          options={[
            { value: "solid", label: "纯色" },
            { value: "mist", label: "雾湖" },
            { value: "snow", label: "圣诞初雪" },
            ...(wall.custom ? [{ value: "custom" as const, label: "我的图片" }] : []),
          ]}
          onValueChange={(wallpaper) => apply({ wallpaper })}
        />
        {(wall.wallpaper === "mist" || wall.wallpaper === "snow") && (
          <SettingsSelect<Lighting>
            testID="t3-lighting"
            label="壁纸光线"
            value={wall.lighting}
            options={[
              { value: "day", label: "晨光" },
              { value: "night", label: "夜色" },
            ]}
            onValueChange={(lighting) => apply({ lighting })}
          />
        )}
        {wall.animated && (
          <SettingsSwitch
            testID="t3-motion"
            label="背景动效"
            hint={
              wall.suppressed
                ? "系统已停用透明效果，暂不显示背景。"
                : wall.reduced
                ? "系统已开启减少动态效果，背景已暂停。"
                : wall.wallpaper === "mist"
                ? "湖水、倒影、薄雾和飞鸟。"
                : wall.wallpaper === "snow"
                ? "小狐狸、飘雪和树灯。"
                : "播放本地动图。"
            }
            disabled={wall.reduced || wall.suppressed}
            value={wall.motion && !wall.reduced && !wall.suppressed}
            onValueChange={(motion) => apply({ motion })}
          />
        )}
        <SettingsAction
          testID="t3-image"
          label="本地图片"
          hint={
            wall.broken
              ? "已保存的图片无法读取，请更换或移除。"
              : "支持 JPG、PNG、APNG 和 WebP，最大 32 MB、4800 万像素。仅保存在本机。"
          }
          actionLabel={wall.importing ? "正在导入…" : wall.custom ? "更换图片" : "选择图片"}
          disabled={wall.importing}
          onPress={() => {
            try {
              wall.choose((reason) => toast.error(reason));
            } catch {
              toast.error("无法选择图片");
            }
          }}
        />
        {scheme && wall.wallpaper === "custom" && !wall.broken && (
          <PhotoMask
            theme={theme}
            scheme={scheme}
            layout={wall}
            source={wall.suppressed ? "" : wall.preview}
            apply={apply}
          />
        )}
        {wall.custom && (
          <SettingsAction
            testID="t3-clear-image"
            label="移除已保存的图片"
            hint="若正在使用这张图片，移除后将恢复纯色。"
            actionLabel="移除"
            onPress={async () => {
              try {
                await wall.reset();
              } catch {
                toast.error("无法清除本地壁纸");
              }
            }}
          />
        )}
      </SettingsCard>
    </SettingsSection>
  );
}

function FeaturePreferences({ theme, active, selectView }: PluginSurfaceProps & Activation) {
  const [switching, setSwitching] = useState(false);
  const [confirmClear, setConfirmClear] = useState<string | null>(null);
  const toast = useToast();
  const state = useSettings(preferences);
  const history = useSettings(progress);
  async function changeView(value: boolean) {
    if (switching || value === active) return;
    setSwitching(true);
    try {
      await selectView(value);
      toast.show(value ? "已启用 T3 Code 侧栏" : "已恢复默认侧栏");
    } catch {
      toast.error("未能切换侧栏，请重试");
    } finally {
      setSwitching(false);
    }
  }
  const records = history.status === "ready" ? history.values.files.length : 0;
  async function clearMarks() {
    if (history.status !== "ready" || history.saving || !records) return;
    if (confirmClear !== history.revision) {
      setConfirmClear(history.revision);
      return;
    }
    setConfirmClear(null);
    // Do not clear marks made in another surface after the confirmation appeared.
    if (await history.save({ files: [] }, history.revision)) toast.show("已清空本设备的已阅标记");
    else {
      toast.error("未能清空标记，记录可能已更新");
      void history.reload();
    }
  }
  const confirming = history.status === "ready" && !!records && confirmClear === history.revision;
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
    <View style={{ gap: 6 }}>
      {sections.map(([section, items]) => (
        <SettingsSection title={section} key={section}>
          <SettingsCard>
            {section === "侧栏" ? (
              <>
                <SettingsSwitch
                  label="使用 T3 Code 侧栏"
                  hint={
                    active
                      ? "深浅主题与侧栏可分别设置。"
                      : "开启后可使用下方功能。主题在「外观」中选择。"
                  }
                  testID="t3-setting-active"
                  value={active}
                  disabled={switching}
                  onValueChange={(value) => void changeView(value)}
                />
                <SettingsSelect<"created" | "name">
                  testID="t3-setting-order"
                  label="项目排序"
                  hint="始终优先显示置顶项目。"
                  options={sortOptions}
                  value={state.values.projectOrder}
                  disabled={state.saving}
                  onValueChange={(projectOrder) =>
                    void state.save({ ...state.values, projectOrder }, state.revision)
                  }
                />
              </>
            ) : null}
            {items.map(([key, label, hint]) => (
              <SettingsSwitch
                key={key}
                testID={"t3-setting-" + key}
                label={label}
                hint={
                  key === "desktopPill" && !state.values.switcher
                    ? "开启增强模型选择器后可用。"
                    : hint
                }
                disabled={state.saving || (key === "desktopPill" && !state.values.switcher)}
                value={key === "desktopPill" && !state.values.switcher ? false : state.values[key]}
                onValueChange={(value) =>
                  void state.save({ ...state.values, [key]: value }, state.revision)
                }
              />
            ))}
          </SettingsCard>
          {section === "审阅" ? (
            <SettingsCard>
              <SettingsAction
                testID={confirming ? "t3-cancel-clear" : "t3-clear-read"}
                label={confirming ? "清空本设备的已阅标记？" : "已阅记录"}
                hint={
                  confirming
                    ? "清空后无法恢复。会话和文件不受影响。"
                    : records
                    ? "本设备已保存 " + records + " 条标记，最多保留 300 条。"
                    : "仅在此设备保存标记，不保存代码。"
                }
                actionLabel={confirming ? "取消" : "清空标记"}
                disabled={!records || history.saving}
                onPress={() => (confirming ? setConfirmClear(null) : void clearMarks())}
                error={
                  history.status === "error" || history.status === "invalid"
                    ? history.error
                    : history.saveError ?? undefined
                }
              />
              {confirming ? (
                <SettingsAction
                  label={"移除 " + records + " 条已阅标记"}
                  actionLabel="确认清空"
                  testID="t3-confirm-clear"
                  disabled={history.saving}
                  onPress={() => void clearMarks()}
                />
              ) : null}
            </SettingsCard>
          ) : null}
        </SettingsSection>
      ))}
      {state.saveError ? (
        <Text style={{ color: theme.colors.statusDanger }}>{state.saveError}</Text>
      ) : null}
      <Text style={{ color: theme.colors.foregroundMuted, fontSize: theme.fontSize?.sm ?? 12 }}>
        设置保存在本设备。使用多台主机时，请分别更新插件。
      </Text>
    </View>
  );
}
