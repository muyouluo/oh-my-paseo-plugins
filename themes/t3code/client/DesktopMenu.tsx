import { useCallback, useState, type ReactNode, type Ref } from "react";
import { Modal as NativeModal, View, useWindowDimensions } from "react-native";
import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { Modal, ScrollView } from "@getpaseo/plugin/client/ui";
import { menuKeys, showMenuLayer } from "./web";

export type Anchor = { x: number; y: number; alignEnd?: boolean; menuRef?: Ref<View> };
const flex = { flex: 1, minWidth: 0 };
// React Native handles focus return and Escape. Mark the plugin's own layer
// as a popover so Paseo leaves Escape to it instead of interrupting the chat.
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
  const [fallback, setFallback] = useState(false);
  const present = useCallback((element: View | null) => {
    if (element && !showMenuLayer(element)) setFallback(true);
  }, []);
  const c = view.theme.colors;
  const menuWidth = Math.min(anchor.alignEnd ? 244 : 278, width - 20);
  const maxHeight = Math.max(80, height - 20);
  const left = Math.max(
    10,
    Math.min(width - menuWidth - 10, anchor.alignEnd ? anchor.x - menuWidth : anchor.x),
  );
  const top = Math.max(10, Math.min(height - measured - 10, anchor.y));
  if (fallback)
    return (
      <Modal
        open
        title={anchor.alignEnd ? "筛选与排序" : "更多操作"}
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <Modal.Content>
          <View ref={anchor.menuRef} {...menuKeys}>
            {children}
          </View>
        </Modal.Content>
      </Modal>
    );
  return (
    <NativeModal transparent visible onRequestClose={close} animationType="none">
      <View
        ref={present}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: "100%",
          height: "100%",
          margin: 0,
          borderWidth: 0,
          padding: 0,
          backgroundColor: "transparent",
        }}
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
