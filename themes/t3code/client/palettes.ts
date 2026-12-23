import type { PluginClientContext } from "@getpaseo/plugin/client";

export default function register(client: PluginClientContext) {
  const light = client.addTheme({
    id: "light",
    name: "T3 Code Light",
    appearance: "light",
    colors: {
      background: "#fdfdfd",
      foreground: "#27272a",
      raised: "#ffffff",
      control: "#eceef2",
      surface3: "#ededf0",
      surface4: "#d4d4d8",
      sidebar: "#f5f6f8",
      sidebarHover: "#f0f0f2",
      sidebarSelected: "#e3ebfc",
      border: "#e4e4e7",
      accent: "#215fce",
      mutedForeground: "#60606b",
      foregroundExtraMuted: "#656572",
      ring: "#215fce",
    },
  });
  const dark = client.addTheme({
    id: "dark",
    name: "T3 Code Dark",
    appearance: "dark",
    colors: {
      background: "#101113",
      foreground: "#edeef0",
      raised: "#1a1c20",
      control: "#26282e",
      surface3: "#2c2e35",
      surface4: "#3b3e46",
      sidebar: "#151619",
      sidebarHover: "#202227",
      sidebarSelected: "#212e46",
      border: "#303239",
      // Paseo uses the canvas color for text on filled accent buttons.
      accent: "#78a6ff",
      mutedForeground: "#a8acb6",
      foregroundExtraMuted: "#9398a3",
      ring: "#6999ef",
    },
  });

  return () => {
    dark();
    light();
  };
}
