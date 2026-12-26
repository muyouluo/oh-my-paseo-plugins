import { useLayoutEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import type {
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import type { Entry } from "./entries";
import { createListPositions, type Frame } from "./scrollAnchor";

export function useListPosition(
  scope: string,
  keys: readonly string[],
  layout: readonly Frame[],
  paddingBottom: number,
) {
  const ref = useRef<FlatList<Entry>>(null);
  const [positions] = useState(createListPositions);
  const viewport = useRef(0);
  const content = useRef(0);
  const pending = useRef<number | null>(null);
  const interacting = useRef(false);
  const previousScope = useRef(scope);
  const retry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useLayoutEffect(() => () => clearTimeout(retry.current), []);

  useLayoutEffect(() => {
    const switching = previousScope.current !== scope;
    previousScope.current = scope;
    const offset = positions.update(
      { scope, keys, layout },
      viewport.current,
      paddingBottom,
      interacting.current,
    );
    if (switching) clearTimeout(retry.current);
    if (offset == null) return;
    if (switching && Platform.OS === "android" && offset > 0) {
      // Fabric can report the new content size before the list accepts scroll
      // commands. Apply the saved offset after layout unless a touch wins.
      retry.current = setTimeout(() => {
        ref.current?.scrollToOffset({ offset, animated: false });
      }, 90);
    }
    // A native scroll request can be clamped to the previous, shorter results.
    // Retry once when the content is large enough, never after a user scroll.
    pending.current = offset > 0 && offset + viewport.current > content.current ? offset : null;
    ref.current?.scrollToOffset({ offset, animated: false });
  }, [positions, scope, keys, layout, paddingBottom]);

  function begin() {
    clearTimeout(retry.current);
    pending.current = null;
    interacting.current = true;
  }
  function end() {
    interacting.current = false;
  }
  return {
    keepHeader: positions.keepHeader,
    ref,
    scrollEventThrottle: 16,
    onScrollBeginDrag: begin,
    onScrollEndDrag: end,
    onMomentumScrollBegin: begin,
    onMomentumScrollEnd: end,
    onLayout({ nativeEvent }: LayoutChangeEvent) {
      viewport.current = nativeEvent.layout.height;
    },
    onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
      pending.current = null;
      viewport.current = nativeEvent.layoutMeasurement.height;
      content.current = nativeEvent.contentSize.height;
      positions.scrolled(nativeEvent.contentOffset.y);
    },
    onContentSizeChange(_width: number, height: number) {
      content.current = height;
      const offset = pending.current;
      if (offset == null || height + 1 < offset + viewport.current) return;
      pending.current = null;
      ref.current?.scrollToOffset({ offset, animated: false });
    },
  };
}
