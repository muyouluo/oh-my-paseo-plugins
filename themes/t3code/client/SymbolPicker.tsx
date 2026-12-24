import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  useHosts,
  usePaseo,
  type PluginSidebarViewProps,
  type ProjectRef,
} from "@getpaseo/plugin/client";
import { Icon, Modal, ProjectIcon, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import type { Mark } from "../shared/projectIcons";
import { choices, groups, groupFor, type ProjectSymbol } from "./symbols";
import { colorSample, darkSurface, projectArtwork, type Tint } from "./artwork";
import { sourceName } from "./scope";
import { fieldOutline, hint } from "./web";

const colors = [
  ["original", "原彩"],
  ["accent", "蓝色"],
  ["statusSuccess", "绿色"],
  ["statusWarning", "琥珀色"],
  ["statusDanger", "红色"],
  ["foreground", "黑白"],
] as const;

const center = { alignItems: "center", justifyContent: "center" } as const;
const line = { flexDirection: "row", alignItems: "center" } as const;

// Sidebar views span hosts. The installation supplying this sidebar owns its
// settings, regardless of the active conversation or project being edited.
function useSyncLabel() {
  const api = usePaseo();
  const hosts = useHosts();
  const { data } = useQuery({
    queryKey: ["t3code", "icon-settings-host"],
    queryFn: async () => (await api.hosts.list()).self.serverId,
    retry: false,
    staleTime: Infinity,
  });
  return data
    ? "通过「" + sourceName(hosts, data) + "」同步到其他设备"
    : "同步到使用同一份 T3 Code 的设备";
}

export function SymbolPicker({
  view,
  label,
  initial,
  fallback,
  project,
  canReset,
  busy,
  save,
  close,
}: {
  view: PluginSidebarViewProps;
  label: string;
  initial?: { symbol: ProjectSymbol; tint: Tint };
  fallback?: ProjectSymbol;
  project: ProjectRef;
  canReset: boolean;
  busy: boolean;
  save: (mark: Mark | null) => void;
  close: () => void;
}) {
  const [symbol, choose] = useState(initial?.symbol ?? fallback);
  const [color, tint] = useState<Tint>(initial?.tint ?? "original");
  const [group, select] = useState(() => groupFor(symbol ?? "Folder"));
  const [term, search] = useState("");
  const [focused, focus] = useState(false);
  const [original, remember] = useState(initial);
  const changed = original?.symbol !== initial?.symbol || original?.tint !== initial?.tint;
  const shown = choices(group, term);
  const scope = useSyncLabel();
  const { colors: c, fontSize } = view.theme;
  const dark = darkSurface(c.surface0);
  const size = fontSize?.base ?? 14;
  const small = fontSize?.sm ?? 12;

  function loadLatest() {
    remember(initial);
    const name = initial?.symbol ?? fallback;
    choose(name);
    tint(initial?.tint ?? "original");
    select(groupFor(name ?? "Folder"));
    search("");
  }
  const cell = (selected: boolean, pressed: boolean) => ({
    ...center,
    height: 44,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: selected ? c.accent : "transparent",
    backgroundColor: selected || pressed ? c.surface2 : "transparent",
  });
  const compact = view.layout.compact;
  const picker = (
    <>
      <View style={[line, { gap: 12 }]}>
        <View
          style={[center, { width: 46, height: 46, borderRadius: 13, backgroundColor: c.surface2 }]}
        >
          {symbol ? (
            <Icon icon={projectArtwork(symbol, color, dark)} size={32} />
          ) : (
            <ProjectIcon project={project} size={32} />
          )}
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text
            numberOfLines={1}
            style={{ color: c.foreground, fontSize: size, fontWeight: "600" }}
          >
            {label}
          </Text>
          <Text testID="t3-icon-scope" style={{ color: c.foregroundMuted, fontSize: small }}>
            {scope}
          </Text>
        </View>
      </View>
      <View
        style={[
          line,
          {
            gap: 8,
            paddingLeft: 12,
            minHeight: 44,
            borderRadius: 11,
            borderWidth: 1,
            borderColor: focused ? c.accent : c.border,
            backgroundColor: c.surface1,
          },
        ]}
      >
        <Icon name="Search" size={16} color={c.foregroundMuted} />
        <TextInput
          testID="t3-icon-search"
          accessibilityLabel="搜索图标"
          placeholder="搜索图标，如游戏、AI、Git"
          placeholderTextColor={c.foregroundMuted}
          value={term}
          onChangeText={search}
          onFocus={() => focus(true)}
          onBlur={() => focus(false)}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          style={[
            fieldOutline,
            { flex: 1, minWidth: 0, height: 42, padding: 0, color: c.foreground, fontSize: size },
          ]}
        />
        {term ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="清除搜索"
            onPress={() => search("")}
            style={[center, { width: 44, height: 42 }]}
          >
            <Icon name="X" size={16} color={c.foregroundMuted} />
          </Pressable>
        ) : null}
      </View>
      {term.trim() ? (
        <View style={[line, { height: 50, paddingHorizontal: 6 }]}>
          <Text style={{ color: c.foregroundMuted, fontSize: small }}>
            {"全部分类 · " + shown.length + " 个结果"}
          </Text>
        </View>
      ) : (
        <View
          accessibilityRole="tablist"
          style={[
            line,
            { borderRadius: 11, backgroundColor: c.surface1, padding: 3, flexWrap: "wrap" },
          ]}
        >
          {groups.map((section) => {
            const active = section === group;
            return (
              <Pressable
                key={section.title}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => select(section)}
                style={[
                  center,
                  {
                    flexGrow: 1,
                    flexBasis: 0,
                    minWidth: Math.max(44, small * 2 + 8),
                    minHeight: 44,
                    borderRadius: 9,
                    backgroundColor: active ? c.surface2 : "transparent",
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: small,
                    fontWeight: active ? "600" : "400",
                    color: active ? c.foreground : c.foregroundMuted,
                  }}
                >
                  {section.title}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="项目图标符号"
        style={[line, { flexWrap: "wrap", minHeight: 132, alignContent: "flex-start" }]}
      >
        {shown.map(([name, title]) => (
          <Pressable
            key={name}
            ref={hint(title)}
            accessibilityRole="radio"
            accessibilityLabel={title}
            aria-checked={symbol === name}
            accessibilityState={{ checked: symbol === name }}
            testID={"t3-symbol-" + name}
            disabled={busy}
            onPress={() => {
              choose(name);
              if (term.trim()) select(groupFor(name));
            }}
            style={({ pressed }) => [
              cell(symbol === name, pressed),
              { width: "16.666%", minWidth: 44 },
            ]}
          >
            <Icon icon={projectArtwork(name, color, dark)} size={25} />
          </Pressable>
        ))}
        {!shown.length ? (
          <View style={[center, { flex: 1, minHeight: 132 }]}>
            <Text style={{ fontSize: size, color: c.foregroundMuted }}>没有匹配的图标</Text>
          </View>
        ) : null}
      </View>
      <View
        accessibilityRole="radiogroup"
        accessibilityLabel="项目图标颜色"
        style={[
          line,
          { alignSelf: "center", justifyContent: "center", gap: compact ? 0 : 6, flexWrap: "wrap" },
        ]}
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
            ref={hint(title)}
            style={({ pressed }) => [cell(color === value, pressed), { width: 44 }]}
          >
            <Icon icon={colorSample(value, dark)} size={22} />
          </Pressable>
        ))}
      </View>
    </>
  );
  return (
    <Modal
      open
      title={changed ? "其他设备已更改此图标" : "项目图标"}
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Modal.Content
        scrollable={!compact}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingVertical: compact ? 8 : 16,
          gap: compact ? 6 : 10,
        }}
      >
        {compact ? (
          <ScrollView
            style={{ flex: 1, minHeight: 0 }}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
          >
            {picker}
          </ScrollView>
        ) : (
          picker
        )}
        <View
          style={[
            line,
            {
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 6,
              borderTopWidth: 1,
              borderColor: c.border,
              paddingTop: compact ? 8 : 12,
            },
          ]}
        >
          {changed ? (
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              style={[center, { minHeight: 44 }]}
              onPress={loadLatest}
            >
              <Text style={{ color: c.accent, fontSize: size }}>载入最新</Text>
            </Pressable>
          ) : (
            <Pressable
              testID="t3-icon-reset"
              accessibilityRole="button"
              disabled={!canReset || busy}
              onPress={() => save(null)}
              style={[center, { minHeight: 44, opacity: canReset ? 1 : 0.5 }]}
            >
              <Text style={{ color: c.foregroundMuted, fontSize: size }}>恢复默认</Text>
            </Pressable>
          )}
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
              disabled={busy || !symbol}
              onPress={() => {
                if (symbol)
                  save(
                    color === "original"
                      ? { symbol, color: "accent", original: true }
                      : { symbol, color },
                  );
              }}
              style={[
                center,
                {
                  minHeight: 44,
                  paddingHorizontal: 18,
                  borderRadius: 12,
                  backgroundColor: c.accent,
                  opacity: symbol ? 1 : 0.5,
                },
              ]}
            >
              <Text style={{ color: c.accentForeground, fontWeight: "600", fontSize: size }}>
                {changed ? "覆盖保存" : "保存"}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal.Content>
    </Modal>
  );
}
