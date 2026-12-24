import type { PluginClientContext, PluginSidebarViewProps } from "@getpaseo/plugin/client";

// T3 Code Light follows the web defaults.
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

// Preserve the previous Dark palette for people who prefer a darker sidebar.
const graphite = {
  background: "#191a1c",
  foreground: "#d0d1d4",
  raised: "#202225",
  control: "#27292c",
  surface3: "#2a2c30",
  surface4: "#383b40",
  sidebar: "#161719",
  sidebarHover: "#212326",
  sidebarSelected: "#303338",
  border: "#2c2e32",
  accent: "#80a0ca",
  mutedForeground: "#a3a6ac",
  foregroundExtraMuted: "#999da5",
  ring: "#80a0ca",
};

// Keep the existing Dark id so upgrades retain the selected theme.
const dark = {
  background: "#151515",
  foreground: "#d9d9d9",
  raised: "#1d1d1d",
  control: "#242424",
  surface3: "#252525",
  surface4: "#353535",
  sidebar: "#292929",
  sidebarHover: "#333333",
  sidebarSelected: "#404040",
  border: "#2c2c2c",
  accent: "#91c9b5",
  mutedForeground: "#ababab",
  foregroundExtraMuted: "#aeaeae",
  ring: "#87bdaa",
};

// All tokens remain opaque. Native clients and unsupported layouts use this palette alone.
const glass = {
  background: "#30333a",
  foreground: "#eaf0f7",
  raised: "#353b46",
  control: "#414a5a",
  surface3: "#414b59",
  surface4: "#495465",
  sidebar: "#30333a",
  sidebarHover: "#393f4b",
  sidebarSelected: "#4a5668",
  border: "#4b5566",
  accent: "#b2defa",
  mutedForeground: "#ced8e5",
  foregroundExtraMuted: "#bccad9",
  ring: "#9ed1fa",
};
export default function register(client: PluginClientContext) {
  const removeGlass = client.addTheme({
    id: "glass",
    name: "T3 Code Glass",
    appearance: "dark",
    colors: glass,
  });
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
  const removeGraphite = client.addTheme({
    id: "graphite",
    name: "T3 Code Graphite",
    appearance: "dark",
    colors: graphite,
  });
  return () => {
    removeGlass();
    removeGraphite();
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

// Give small labels a little more contrast than solid controls.
export function accentInk(c: Colors) {
  return matches(c, graphite) ? "#87a8d1" : c.accent;
}

export function isGlass(c: Colors) {
  return matches(c, glass);
}

export function sidebarColors(c: Colors) {
  if (matches(c, glass))
    return {
      sidebar: glass.sidebar,
      hover: glass.sidebarHover,
      active: glass.sidebarSelected,
      outline: "transparent",
      field: glass.raised,
      fieldBorder: "#56647a",
      selectedTab: glass.sidebarSelected,
      text: "#f4f7fe",
      normal: "#e4ecf7",
      detail: "#d0ddee",
      work: glass.accent,
      unread: "#91ebca",
      approval: "#ffdb9e",
      input: "#bedaff",
      failure: "#ffbdb8",
    };
  if (matches(c, dark))
    return {
      sidebar: dark.sidebar,
      hover: dark.sidebarHover,
      active: dark.sidebarSelected,
      outline: "#525252",
      field: "#313131",
      fieldBorder: "#393939",
      selectedTab: dark.sidebarSelected,
      text: "#e3e3e3",
      normal: "#bebebe",
      detail: dark.foregroundExtraMuted,
      work: dark.accent,
      unread: "#6cc7a8",
      approval: "#dcba87",
      input: "#a9c4dd",
      failure: "#e69b93",
    };
  if (matches(c, graphite))
    return {
      sidebar: graphite.sidebar,
      hover: graphite.sidebarHover,
      active: graphite.sidebarSelected,
      outline: "transparent",
      field: "#1d1f22",
      fieldBorder: graphite.border,
      selectedTab: graphite.sidebarSelected,
      text: graphite.foreground,
      normal: "#aeb0b6",
      detail: graphite.foregroundExtraMuted,
      work: accentInk(c),
      unread: "#80b59e",
      approval: "#cda977",
      input: "#ac9ecd",
      failure: "#d99090",
    };
  if (matches(c, light))
    return {
      sidebar: light.sidebar,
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
    sidebar: c.surface0,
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
