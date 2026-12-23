import type { PluginClientContext } from "@getpaseo/plugin/client";

export default function register(client: PluginClientContext) {
  const light = client.addTheme({
    id: "light",
    name: "T3 Code Light",
    appearance: "light",
    colors: {
      background: "#fcfcfc",
      foreground: "#27272a",
      raised: "#ffffff",
      control: "#f4f4f5",
      surface3: "#ededf0",
      surface4: "#d4d4d8",
      sidebar: "#fafafa",
      sidebarHover: "#f0f0f2",
      sidebarSelected: "#e0e6f7",
      border: "#e4e4e7",
      accent: "#1b4ed8",
      mutedForeground: "#60606b",
      foregroundExtraMuted: "#656572",
      ring: "#1b4ed8",
    },
  });
  const dark = client.addTheme({
    id: "dark",
    name: "T3 Code Dark",
    appearance: "dark",
    colors: {
      background: "#0a0a0a",
      foreground: "#f5f5f5",
      raised: "#111111",
      control: "#1e1e1e",
      surface3: "#252525",
      surface4: "#363636",
      sidebar: "#000000",
      sidebarHover: "#131313",
      sidebarSelected: "#121b34",
      border: "#292929",
      // Paseo uses the canvas color for text on filled accent buttons.
      accent: "#5283ff",
      mutedForeground: "#a3a3a3",
      foregroundExtraMuted: "#919191",
      ring: "#346bf1",
    },
  });

  return () => {
    dark();
    light();
  };
}
