import { hint } from "./web";
import { useState } from "react";
import { View, Text, Pressable } from "react-native";
import { useSettings, type PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { Icon, TextInput, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { preferences, sortOptions } from "./Preferences";

export const filters = ["全部", "运行中", "待处理"] as const;
export type Filter = (typeof filters)[number];
type Host = { id: string; label: string; online: boolean };
const line = { flexDirection: "row", alignItems: "center" } as const;
const flex = { flex: 1, minWidth: 0 };
type Props = {
  view: PluginSidebarViewProps;
  term: string;
  filter: Filter;
  counts: number[];
  hostId: string | null;
  hosts: Host[];
  onSearch: (v: string) => void;
  onFilter: (v: Filter) => void;
  onHost: (v: string | null) => void;
};

export function Toolbar({
  view,
  term,
  filter,
  counts,
  hosts,
  hostId,
  onSearch,
  onFilter,
  onHost,
}: Props) {
  const [options, showOptions] = useState(false);
  const [focused, focus] = useState(false);
  const state = useSettings(preferences);
  const toast = useToast();
  const { colors: c, fontSize } = view.theme;
  const touch = view.layout.compact || view.layout.platform !== "web";
  const size = fontSize?.base ?? 14;
  const sm = fontSize?.sm ?? 12;
  const h = Math.max(touch ? 44 : 34, Math.ceil(size * 1.95));
  const host = hosts.find((h) => h.id === hostId);
  const [width, setWidth] = useState(300);
  const compactNumbers = width < size * 18;
  const tabFont = Math.min(Math.max(12, size - 1), Math.max(12, Math.floor((width - 22) / 15)));
  async function setOrder(projectOrder: "created" | "name") {
    if (state.status !== "ready" || state.saving) return;
    if (
      state.values.projectOrder !== projectOrder &&
      !(await state.save({ ...state.values, projectOrder }, state.revision))
    ) {
      toast.error("未能保存排序，请重试");
      void state.reload();
      return;
    }
    showOptions(false);
  }
  function choice(
    key: string,
    label: string,
    selected: boolean,
    choose: () => void,
    icon: string,
    subtitle?: string,
  ) {
    return (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={choose}
        style={({ pressed }) => [
          line,
          {
            minHeight: 44,
            gap: 10,
            paddingHorizontal: 10,
            borderRadius: 8,
            backgroundColor: pressed ? c.surface2 : "transparent",
          },
        ]}
      >
        <Icon name={icon} size={16} color={c.foregroundMuted} />
        <View style={flex}>
          <Text numberOfLines={1} style={{ color: c.foreground, fontSize: size }}>
            {label}
          </Text>
          {subtitle ? (
            <Text style={{ color: c.foregroundMuted, fontSize: sm }}>{subtitle}</Text>
          ) : null}
        </View>
        {selected ? <Icon name="Check" size={17} color={c.accent} /> : null}
      </Pressable>
    );
  }
  const heading = {
    color: c.foregroundMuted,
    fontSize: sm,
    paddingHorizontal: 10,
    paddingVertical: 5,
  };
  return (
    <View
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ gap: 7, paddingTop: 3, paddingBottom: 4 }}
    >
      <View style={[line, { gap: 5 }]}>
        <View
          style={[
            flex,
            line,
            {
              height: h,
              paddingLeft: 10,
              gap: 7,
              backgroundColor: c.surface1,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: focused ? c.accent : c.border,
            },
          ]}
        >
          <Icon name="Search" size={15} color={c.foregroundMuted} />
          <TextInput
            accessibilityLabel="搜索项目或会话"
            placeholder="搜索项目或会话"
            placeholderTextColor={c.foregroundMuted}
            value={term}
            onChangeText={onSearch}
            onFocus={() => focus(true)}
            onBlur={() => focus(false)}
            autoCorrect={false}
            autoCapitalize="none"
            style={[flex, { fontSize: size, padding: 0, color: c.foreground }]}
          />
          {term ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="清空搜索"
              onPress={() => onSearch("")}
              style={{ justifyContent: "center", alignItems: "center", height: h, width: h }}
            >
              <Icon name="X" size={15} color={c.foregroundMuted} />
            </Pressable>
          ) : null}
        </View>
        <Pressable
          ref={hint("筛选主机和排序")}
          testID="t3-filters"
          accessibilityRole="button"
          accessibilityLabel="筛选主机和排序"
          onPress={() => showOptions(true)}
          style={({ pressed }) => [
            line,
            {
              backgroundColor: pressed || host ? c.surface2 : "transparent",
              borderRadius: 9,
              height: h,
              width: touch ? 44 : 28,
              justifyContent: "center",
            },
          ]}
        >
          <Icon name="SlidersHorizontal" size={17} color={host ? c.accent : c.foregroundMuted} />
        </Pressable>
      </View>
      <View
        accessibilityRole="tablist"
        style={[line, { backgroundColor: c.surface1, borderRadius: 10, padding: 3, gap: 2 }]}
      >
        {filters.map((label, i) => {
          const selected = filter === label;
          const count = counts[i] ?? 0;
          const number = count > 99 ? "99+" : String(count);
          return (
            <Pressable
              key={label}
              accessibilityRole="tab"
              aria-selected={selected}
              accessibilityState={{ selected }}
              accessibilityLabel={label + (i ? " " + count : "")}
              testID={"t3-tab-" + i}
              onPress={() => onFilter(label)}
              style={({ pressed }) => [
                flex,
                line,
                {
                  minHeight: touch ? 44 : Math.max(28, size * 1.75),
                  borderRadius: 7,
                  gap: compactNumbers ? 2 : 5,
                  justifyContent: "center",
                  backgroundColor: selected || pressed ? c.surface2 : "transparent",
                },
              ]}
            >
              <Text
                numberOfLines={1}
                adjustsFontSizeToFit
                style={{
                  color: selected ? c.foreground : c.foregroundMuted,
                  fontSize: tabFont,
                  fontWeight: selected ? "600" : "400",
                  flexShrink: 1,
                }}
              >
                {label}
              </Text>
              {i > 0 && count > 0 ? (
                <Text
                  numberOfLines={1}
                  style={{
                    fontSize: Math.min(sm, tabFont),
                    fontWeight: "600",
                    fontVariant: ["tabular-nums"],
                    color: i === 2 ? c.statusWarning : c.accent,
                  }}
                >
                  {number}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </View>
      {host ? (
        <Pressable
          onPress={() => onHost(null)}
          accessibilityRole="button"
          accessibilityLabel="清除主机筛选"
          style={[line, { paddingHorizontal: 8, gap: 7, minHeight: touch ? 44 : 25 }]}
        >
          <Icon name="Server" size={14} color={c.accent} />
          <Text numberOfLines={1} style={[flex, { fontSize: sm, color: c.accent }]}>
            {host.label}
          </Text>
          <Icon name="X" size={15} color={c.foregroundMuted} />
        </Pressable>
      ) : null}
      <Modal open={options} title="侧栏显示" onOpenChange={showOptions}>
        <Modal.Content contentContainerStyle={{ padding: 14 }}>
          <Text style={heading}>项目排序 · 置顶优先</Text>
          {sortOptions.map((option) =>
            choice(
              option.value,
              option.label,
              (state.status === "ready" ? state.values.projectOrder : "created") === option.value,
              () => void setOrder(option.value),
              option.value === "name" ? "ArrowDownAZ" : "Clock",
            ),
          )}
          {hosts.length > 1 ? (
            <View style={{ paddingTop: 8, marginTop: 6, borderTopWidth: 1, borderColor: c.border }}>
              <Text style={heading}>主机</Text>
              {choice(
                "all",
                "全部主机",
                !hostId,
                () => {
                  onHost(null);
                  showOptions(false);
                },
                "Layers",
              )}
              {hosts.map((h) =>
                choice(
                  h.id,
                  h.label,
                  h.id === hostId,
                  () => {
                    onHost(h.id);
                    showOptions(false);
                  },
                  "Server",
                  h.online ? undefined : "离线",
                ),
              )}
            </View>
          ) : null}
        </Modal.Content>
      </Modal>
    </View>
  );
}
