import { useEffect, useState, useSyncExternalStore } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
import { archives } from "./archiveWindow";
import { accentInk } from "./palettes";

export function useArchives() {
  return useSyncExternalStore(archives.subscribe, archives.snapshot);
}

// Outside the virtual list: undo stays mounted when the selected row disappears.
// Tick only the notice, never the project tree.
export function ArchiveNotice({ view }: { view: PluginSidebarViewProps }) {
  const { pending, sending, deadline } = useArchives();
  const [, tick] = useState(0);
  useEffect(() => {
    if (!deadline) return;
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [deadline]);
  const undo = pending.length > 0;
  const items = undo ? pending : sending;
  if (!items.length) return null;
  const { colors: c, fontSize } = view.theme;
  const color = accentInk(c);
  const seconds = Math.max(1, Math.ceil((deadline - Date.now()) / 1000));
  const label = items.length === 1 ? items[0].label : items.length + " 项";
  const subject = items.length === 1 ? (items[0].agentId ? "会话" : "工作区") : "";
  const action = items.length > 1 ? "全部恢复" : "恢复";
  return (
    <View
      testID="t3-archive-notice"
      style={{
        flexDirection: "row",
        alignItems: "center",
        paddingLeft: 12,
        paddingRight: 4,
        paddingVertical: 4,
        gap: 8,
        backgroundColor: c.surface1,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: c.border,
        marginBottom: view.layout.compact ? 78 : 6,
      }}
    >
      {undo ? (
        <Icon name="Archive" color={c.foregroundMuted} size={15} />
      ) : (
        <ActivityIndicator size="small" color={color} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }} accessibilityLiveRegion="polite">
        <Text numberOfLines={1} style={{ fontSize: fontSize?.sm ?? 12, color: c.foreground }}>
          {label}
        </Text>
        <Text
          style={{
            fontSize: fontSize?.sm ?? 12,
            color: c.foregroundMuted,
            fontVariant: ["tabular-nums"],
          }}
        >
          {undo ? seconds + " 秒后归档" + subject : "正在核对并归档…"}
        </Text>
      </View>
      {undo ? (
        <Pressable
          testID="t3-undo-archive"
          accessibilityRole="button"
          accessibilityLabel={action + " · " + label}
          onPress={() => archives.restore(pending)}
          style={({ pressed }) => ({
            minHeight: 44,
            minWidth: 60,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            borderRadius: 9,
            paddingHorizontal: 8,
            backgroundColor: pressed ? c.surface2 : "transparent",
          })}
        >
          <Icon name="Undo2" color={color} size={15} />
          <Text style={{ fontSize: fontSize?.base ?? 14, fontWeight: "600", color }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
