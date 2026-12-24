import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { defineSettings } from "@getpaseo/plugin";
import { useSettings, type PluginSidebarViewProps, type ProjectRef } from "@getpaseo/plugin/client";
import { Icon, Modal, ProjectIcon, useToast } from "@getpaseo/plugin/client/ui";
import { z } from "zod";

const symbols = [
  ["Folder", "文件夹"],
  ["CodeXml", "代码"],
  ["Blocks", "积木"],
  ["Globe", "地球"],
  ["Terminal", "终端"],
  ["Rocket", "火箭"],
  ["BookOpen", "书籍"],
  ["Database", "数据库"],
  ["Leaf", "叶子"],
  ["Heart", "爱心"],
] as const;

// Store the palette role so that an icon follows the current theme.
const colors = [
  ["accent", "主题色"],
  ["statusSuccess", "绿色"],
  ["statusWarning", "琥珀色"],
  ["statusDanger", "红色"],
  ["foreground", "黑白"],
] as const;

const custom = z.object({
  symbol: z.string(),
  color: z.enum(["accent", "statusSuccess", "statusWarning", "statusDanger", "foreground"]),
});
const marks = defineSettings({
  id: "project-icons",
  scope: "device",
  version: 1,
  schema: z.object({
    icons: z.record(z.string(), custom).default({}),
    defaults: z.array(z.string()).default([]),
  }),
});
type Mark = z.infer<typeof custom>;
type Props = {
  view: PluginSidebarViewProps;
  project: ProjectRef;
  label: string;
  iconKey: string;
  legacyIconKey?: string;
  source: boolean;
  editing: boolean;
  setEditing: (value: boolean) => void;
};

const center = { alignItems: "center", justifyContent: "center" } as const;
const line = { flexDirection: "row", alignItems: "center" } as const;

function SymbolPicker({
  view,
  label,
  initial,
  busy,
  save,
  close,
}: Pick<Props, "view" | "label"> & {
  initial?: Mark;
  busy: boolean;
  save: (mark: Mark | null) => void;
  close: () => void;
}) {
  const [symbol, choose] = useState(initial?.symbol ?? symbols[0][0]);
  const [color, tint] = useState(initial?.color ?? colors[0][0]);
  const { colors: c, fontSize } = view.theme;
  const size = fontSize?.base ?? 14;
  const cell = (selected: boolean) => ({
    ...center,
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: selected ? c.accent : "transparent",
    backgroundColor: selected ? c.surface2 : "transparent",
  });
  return (
    <Modal
      open
      title="项目图标"
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Modal.Content contentContainerStyle={{ gap: 14, padding: 16 }}>
        <View style={[line, { gap: 12 }]}>
          <View
            style={[
              center,
              { width: 46, height: 46, borderRadius: 13, backgroundColor: c.surface2 },
            ]}
          >
            <Icon name={symbol} color={c[color]} size={26} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text
              numberOfLines={1}
              style={{ color: c.foreground, fontWeight: "600", fontSize: size }}
            >
              {label}
            </Text>
            <Text style={{ color: c.foregroundMuted, fontSize: fontSize?.sm ?? 12 }}>
              只在本设备的 T3 Code 中显示
            </Text>
          </View>
        </View>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="项目图标符号"
          style={[line, { maxWidth: 244, alignSelf: "center", gap: 6, flexWrap: "wrap" }]}
        >
          {symbols.map(([name, title]) => (
            <Pressable
              key={name}
              accessibilityRole="radio"
              accessibilityLabel={title}
              aria-checked={symbol === name}
              accessibilityState={{ checked: symbol === name }}
              testID={"t3-symbol-" + name}
              disabled={busy}
              onPress={() => choose(name)}
              style={cell(symbol === name)}
            >
              <Icon name={name} size={20} color={symbol === name ? c[color] : c.foreground} />
            </Pressable>
          ))}
        </View>
        <View
          accessibilityRole="radiogroup"
          accessibilityLabel="项目图标颜色"
          style={[line, { alignSelf: "center", gap: 6, flexWrap: "wrap" }]}
        >
          {colors.map(([value, title]) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityLabel={title}
              aria-checked={color === value}
              accessibilityState={{ checked: color === value }}
              testID={"t3-color-" + title}
              disabled={busy}
              onPress={() => tint(value)}
              style={cell(color === value)}
            >
              <View
                style={[
                  center,
                  { width: 24, height: 24, borderRadius: 12, backgroundColor: c[value] },
                ]}
              >
                {color === value ? <Icon name="Check" size={16} color={c.surface0} /> : null}
              </View>
            </Pressable>
          ))}
        </View>
        <View
          style={[
            line,
            {
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 6,
              borderTopWidth: 1,
              borderColor: c.border,
              paddingTop: 12,
            },
          ]}
        >
          <Pressable
            testID="t3-icon-reset"
            accessibilityRole="button"
            disabled={!initial || busy}
            onPress={() => save(null)}
            style={[center, { minHeight: 44, opacity: initial ? 1 : 0.5 }]}
          >
            <Text style={{ color: c.foregroundMuted, fontSize: size }}>恢复默认</Text>
          </Pressable>
          <View style={[line, { gap: 12 }]}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={close}
              style={[center, { minWidth: 44, minHeight: 44 }]}
            >
              <Text style={{ color: c.foregroundMuted, fontSize: size }}>取消</Text>
            </Pressable>
            <Pressable
              testID="t3-icon-save"
              accessibilityRole="button"
              disabled={busy}
              onPress={() => save({ symbol, color })}
              style={[
                center,
                {
                  minHeight: 44,
                  paddingHorizontal: 18,
                  borderRadius: 12,
                  backgroundColor: c.accent,
                },
              ]}
            >
              <Text style={{ color: c.accentForeground, fontWeight: "600", fontSize: size }}>
                保存
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal.Content>
    </Modal>
  );
}

// A merged header and its source menus share a presentation key. The actual
// project ref is only used to draw Paseo's own icon when no override is set.
export function ProjectMark({
  view,
  project,
  label,
  iconKey,
  legacyIconKey,
  editing,
  setEditing,
  source,
}: Props) {
  const state = useSettings(marks);
  const toast = useToast();
  // Pre-split icons were keyed only by title. Keep their appearance on
  // upgrade, but save and reset each host's icon independently.
  const saved = state.status === "ready" ? state.values : undefined;
  const inherited = legacyIconKey && saved?.icons[legacyIconKey];
  const initial =
    saved?.icons[iconKey] ??
    (inherited && !saved?.defaults.includes(iconKey) ? inherited : undefined);
  const touch = view.layout.compact || view.layout.platform !== "web";
  function close() {
    setEditing(false);
  }
  async function save(mark: Mark | null) {
    if (state.status !== "ready" || state.saving) return;
    const icons = { ...state.values.icons };
    if (mark) icons[iconKey] = mark;
    else delete icons[iconKey];
    const defaults = state.values.defaults.filter((key) => key !== iconKey);
    if (!mark && inherited) defaults.push(iconKey);
    if (await state.save({ icons, defaults }, state.revision)) close();
    else {
      toast.error("图标未保存，请重试");
      void state.reload();
    }
  }
  return (
    <>
      {source ? null : (
        <Pressable
          testID="t3-project-icon"
          accessibilityRole="button"
          accessibilityLabel={"更换项目图标 · " + label}
          onPress={() => setEditing(true)}
          style={({ pressed }) => [
            center,
            { height: "100%", width: touch ? 44 : 34, opacity: pressed ? 0.6 : 1 },
          ]}
        >
          {initial ? (
            <Icon name={initial.symbol} color={view.theme.colors[initial.color]} size={18} />
          ) : (
            <ProjectIcon project={project} displayName={label} size={17} />
          )}
        </Pressable>
      )}
      {editing && state.status === "ready" ? (
        <SymbolPicker
          key={iconKey}
          view={view}
          label={label}
          initial={initial}
          busy={state.saving}
          save={(value) => void save(value)}
          close={close}
        />
      ) : editing ? (
        <Modal
          open
          title="项目图标"
          onOpenChange={(open) => {
            if (!open) close();
          }}
        >
          <Modal.Content>
            {state.status === "loading" ? (
              <Text style={{ color: view.theme.colors.foregroundMuted }}>正在读取图标…</Text>
            ) : (
              <Pressable
                accessibilityRole="button"
                style={{ minHeight: 44 }}
                onPress={() => void state.reload()}
              >
                <Text style={{ color: view.theme.colors.accent }}>无法读取图标，点此重试</Text>
              </Pressable>
            )}
          </Modal.Content>
        </Modal>
      ) : null}
    </>
  );
}
