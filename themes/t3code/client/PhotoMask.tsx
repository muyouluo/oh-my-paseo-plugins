import { useRef, useState } from "react";
import { Image, Pressable, Text, View, type GestureResponderEvent } from "react-native";
import type { PluginSurfaceProps } from "@getpaseo/plugin/client";
import { SettingsSwitch } from "@getpaseo/plugin/client/ui";
import { maskStrength, photoMask, type Layout } from "./appearance";
import type { Scheme } from "./palettes";
import { maskKeys, useMaskPreview, usePhotoSample } from "./web";

export function PhotoMask({
  theme,
  scheme,
  layout,
  apply,
  source,
}: Pick<PluginSurfaceProps, "theme"> & {
  scheme: Scheme;
  layout: Layout;
  source: string;
  apply: (patch: Partial<Layout>) => Promise<void>;
}) {
  const c = theme.colors;
  const sample = usePhotoSample(source);
  const saved = layout.maskEnabled ? maskStrength(layout, scheme) : 0;
  const [drag, setDrag] = useState<number | null>(null);
  useMaskPreview(source, drag);
  const width = useRef(0);
  const value = drag ?? saved;
  const percent = (event: GestureResponderEvent) =>
    Math.min(100, Math.max(0, Math.round((event.nativeEvent.locationX * 100) / width.current)));
  function setLevel(n: number) {
    // Switching off keeps the last nonzero value for the next time.
    return apply(n === 0 ? { maskEnabled: false } : { maskEnabled: true, maskPercent: n });
  }
  return (
    <>
      <SettingsSwitch
        testID="t3-photo-mask"
        label="纯色遮罩"
        hint="关闭后显示原图。深浅主题共用你的设置。"
        value={layout.maskEnabled}
        onValueChange={(maskEnabled) => apply({ maskEnabled })}
      />
      <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 8 }}>
        {sample && (
          <View style={{ height: 106, overflow: "hidden", borderRadius: 10 }}>
            <Image
              source={{ uri: sample }}
              resizeMode="cover"
              style={{ width: "100%", height: "100%" }}
            />
            <View
              testID="t3-mask-preview"
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                right: 0,
                paddingHorizontal: 18,
                justifyContent: "center",
                gap: 5,
                backgroundColor: photoMask({ maskEnabled: value > 0, maskPercent: value }, scheme),
              }}
            >
              <Text style={{ color: c.foreground, fontSize: 16, fontWeight: "600" }}>会话预览</Text>
              <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>
                拖动滑块，预览文字与壁纸的对比度。
              </Text>
            </View>
          </View>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>强度</Text>
          <View
            testID="t3-mask-strength"
            accessibilityRole="adjustable"
            accessibilityLabel="纯色遮罩强度"
            accessibilityValue={{ min: 0, max: 100, now: value, text: value + "%" }}
            focusable
            {...maskKeys(value, setLevel)}
            onLayout={(e) => {
              width.current = e.nativeEvent.layout.width;
            }}
            onStartShouldSetResponder={() => width.current > 0}
            onResponderGrant={(e) => setDrag(percent(e))}
            onResponderMove={(e) => setDrag(percent(e))}
            onResponderRelease={(e) => {
              const n = percent(e);
              setDrag(n);
              void setLevel(n).finally(() => setDrag(null));
            }}
            onResponderTerminate={() => setDrag(null)}
            style={{ flex: 1, height: 34, justifyContent: "center" }}
          >
            <View
              pointerEvents="none"
              style={{ height: 5, borderRadius: 3, backgroundColor: c.border }}
            >
              <View
                style={{
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: c.accent,
                  width: `${value}%`,
                }}
              />
              <View
                style={{
                  position: "absolute",
                  top: -5,
                  left: `${value}%`,
                  marginLeft: -7,
                  width: 15,
                  height: 15,
                  borderRadius: 8,
                  backgroundColor: c.accent,
                  borderWidth: 2,
                  borderColor: c.surface1,
                }}
              />
            </View>
          </View>
          <Text
            style={{
              color: c.foreground,
              width: 44,
              textAlign: "right",
              fontVariant: ["tabular-nums"],
            }}
          >
            {value}%
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="恢复默认遮罩"
            onPress={() => apply({ maskEnabled: true, maskPercent: null })}
            style={{ paddingVertical: 8 }}
          >
            <Text style={{ color: c.foregroundMuted, fontSize: 13 }}>恢复默认</Text>
          </Pressable>
        </View>
      </View>
    </>
  );
}
