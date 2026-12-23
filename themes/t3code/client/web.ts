import { Platform } from "react-native";

// The sidebar SDK has no tooltip primitive. On web give the browser a title
// only on the plugin's own element. Accessibility labels remain cross-platform.
export function hint(label: string) {
  if (Platform.OS !== "web") return undefined;
  return (element: unknown) => {
    const node = element as { setAttribute?: (key: string, value: string) => void } | null;
    node?.setAttribute?.("title", label);
  };
}
