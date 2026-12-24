import { useState, type ReactNode, type Ref } from "react";
import { Modal as NativeModal, View, useWindowDimensions } from "react-native";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { ScrollView } from "@getpaseo/plugin/client/ui";
import { menuKeys } from "./web";

export type Anchor = { x: number; y: number; alignEnd?: boolean; menuRef?: Ref<View> };
const flex = { flex: 1, minWidth: 0 };
// The sidebar view has no SDK popover anchor. React Native's transparent modal
// supplies focus trapping, focus return and Escape without reaching into the DOM.
export function DesktopMenu({
  view,
  anchor,
  close,
  children,
}: {
  view: Pick<PluginSidebarViewProps, "theme">;
  anchor: Anchor;
  close: () => void;
  children: ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const [measured, measure] = useState(0);
  const c = view.theme.colors;
  const menuWidth = Math.min(anchor.alignEnd ? 244 : 278, width - 20);
  const maxHeight = Math.max(80, height - 20);
  const left = Math.max(
    10,
    Math.min(width - menuWidth - 10, anchor.alignEnd ? anchor.x - menuWidth : anchor.x),
  );
  const top = Math.max(10, Math.min(height - measured - 10, anchor.y));
  return (
    <NativeModal transparent visible onRequestClose={close} animationType="none">
      <View
        style={flex}
        {...{ onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(), ...menuKeys }}
      >
        <View
          testID="t3-dismiss-menu"
          style={flex}
          onStartShouldSetResponder={() => true}
          onResponderRelease={close}
        />
        <View
          ref={anchor.menuRef}
          testID={anchor.alignEnd ? "t3-display-menu" : "t3-context-menu"}
          onLayout={(event) => measure(event.nativeEvent.layout.height)}
          style={{
            position: "absolute",
            left,
            top,
            width: menuWidth,
            maxHeight,
            opacity: measured ? 1 : 0,
            borderWidth: 1,
            borderColor: c.border,
            borderRadius: 12,
            backgroundColor: c.surface1,
            shadowColor: c.surface0,
            shadowOpacity: 0.28,
            shadowOffset: { width: 0, height: 6 },
            shadowRadius: 18,
          }}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            style={{ flexGrow: 0, borderRadius: 12 }}
            contentContainerStyle={{ padding: 6, gap: 2 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </NativeModal>
  );
}
