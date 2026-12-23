import { Platform } from "react-native";

// Only for inputs whose enclosing field already draws the focus ring.
export const fieldOutline = Platform.OS === "web" ? { outlineWidth: 0 } : undefined;

// The sidebar SDK has no tooltip primitive. On web give the browser a title
// only on the plugin's own element. Accessibility labels remain cross-platform.
export function hint(label: string) {
  if (Platform.OS !== "web") return undefined;
  return (element: unknown) => {
    const node = element as { setAttribute?: (key: string, value: string) => void } | null;
    node?.setAttribute?.("title", label);
  };
}

type Choice = { focus(): void };
type KeyEvent = {
  key: string;
  target?: { tagName?: string };
  currentTarget?: { querySelectorAll?: (selector: string) => ArrayLike<Choice> };
  preventDefault(): void;
  stopPropagation(): void;
};

// Only inspect controls inside the plugin's own open menu. Leave editing
// shortcuts, Tab and Escape to the platform.
export const menuKeys =
  Platform.OS === "web"
    ? {
        onKeyDown: (e: KeyEvent) => {
          if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") return;
          if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
          const buttons = Array.from(
            e.currentTarget?.querySelectorAll?.(
              '[role="button"]:not([aria-disabled="true"]),[role="radio"]:not([aria-disabled="true"])',
            ) ?? [],
          );
          if (!buttons.length) return;
          const i = buttons.findIndex((button) => Object.is(button, e.target));
          const n = buttons.length;
          const next =
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? n - 1
                : e.key === "ArrowDown"
                  ? (i + 1) % n
                  : i <= 0
                    ? n - 1
                    : i - 1;
          e.preventDefault();
          e.stopPropagation();
          buttons[next].focus();
        },
      }
    : {};
