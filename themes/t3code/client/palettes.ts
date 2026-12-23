import type { PluginClientContext, PluginSidebarViewProps } from "@getpaseo/plugin/client";

// T3 Code's web defaults override the shared canvas and message surface.
// apps/web/src/{themePalette.ts,index.css}, packages/shared/src/themePalettes.ts
const light = {
  background: "#fcfcfc",
  foreground: "#18181b",
  raised: "#ffffff",
  control: "#f4f4f5",
  surface3: "#ebebed",
  surface4: "#d4d4d8",
  sidebar: "#fafafa",
  sidebarHover: "#fcfcfc",
  sidebarSelected: "#ffffff",
  border: "#e4e4e7",
  accent: "#1b4ed8",
  mutedForeground: "#71717b",
  foregroundExtraMuted: "#71717b",
  ring: "#1b4ed8",
};
const dark = {
  background: "#000000",
  foreground: "#f5f5f5",
  raised: "#111111",
  control: "#1a1b1b",
  surface3: "#1e1e1e",
  surface4: "#2e2e2e",
  sidebar: "#000000",
  sidebarHover: "#131313",
  sidebarSelected: "#1a1b1b",
  border: "#191919",
  accent: "#346bf1",
  mutedForeground: "#a3a3a3",
  foregroundExtraMuted: "#8f8f8f",
  ring: "#346bf1",
};

export default function register(client: PluginClientContext) {
  const removeLight = client.addTheme({
    id: "light",
    name: "T3 Code Light",
    appearance: "light",
    colors: light,
  });
  const removeDark = client.addTheme({
    id: "dark",
    name: "T3 Code Dark",
    appearance: "dark",
    colors: dark,
  });
  return () => {
    removeDark();
    removeLight();
  };
}

type Colors = PluginSidebarViewProps["theme"]["colors"];

// Paseo supplies just the three surface colors and no theme id or sidebar
// states to plugin views. Only apply the extra T3 roles to our own palettes.
function matches(c: Colors, palette: typeof light) {
  return (
    c.surface0 === palette.background &&
    c.surface1 === palette.raised &&
    c.surface2 === palette.control &&
    c.accent === palette.accent &&
    c.foreground === palette.foreground
  );
}

// The saturated action blue is for filled controls, never small text over gray.
export function accentInk(c: Colors) {
  return matches(c, dark) ? "#51a2ff" : c.accent;
}

export function sidebarColors(c: Colors) {
  if (matches(c, dark))
    return {
      hover: dark.sidebarHover,
      active: dark.sidebarSelected,
      outline: "transparent",
      field: "#0a0a0a",
      fieldBorder: dark.border,
      selectedTab: dark.control,
      text: "#f1f3f7",
      normal: "#b5b6b9",
      detail: dark.foregroundExtraMuted,
      work: accentInk(c),
      unread: "#00d492",
      approval: "#ffb900",
      input: "#a3b3ff",
      failure: "#ff6467",
    };
  if (matches(c, light))
    return {
      hover: light.sidebarHover,
      active: light.sidebarSelected,
      outline: light.border,
      field: light.control,
      fieldBorder: light.border,
      selectedTab: light.raised,
      text: light.foreground,
      normal: "#515153",
      detail: light.mutedForeground,
      work: "#1447e6",
      unread: "#007a55",
      approval: "#bb4d00",
      input: "#4f39f6",
      failure: "#c10007",
    };
  return {
    hover: c.surface1,
    active: c.surface2,
    outline: "transparent",
    field: c.surface1,
    fieldBorder: c.border,
    selectedTab: c.surface2,
    text: c.foreground,
    normal: c.foregroundMuted,
    detail: c.foregroundMuted,
    work: c.accent,
    unread: c.statusSuccess,
    approval: c.statusWarning,
    input: c.accent,
    failure: c.statusDanger,
  };
}
