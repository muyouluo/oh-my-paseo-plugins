import type { PluginClientContext, PluginSidebarViewProps } from "@getpaseo/plugin/client";

// Keep the stable Dark / Light IDs. Layout and local wallpaper are independent of the catalog.
export const palettes = {
  dark: {
    background: "#191a1b",
    foreground: "#d8dada",
    raised: "#242628",
    control: "#2b2e30",
    surface3: "#292c2e",
    surface4: "#393d40",
    sidebar: "#222426",
    sidebarHover: "#2b2e30",
    sidebarSelected: "#3b4143",
    border: "#323537",
    accent: "#98cdbb",
    mutedForeground: "#aeb6b8",
    foregroundExtraMuted: "#aab3b6",
    ring: "#8cc2b1",
  },
  light: {
    background: "#f9faf8",
    foreground: "#292e30",
    raised: "#ffffff",
    control: "#ecefed",
    surface3: "#edf0ee",
    surface4: "#d8dfdc",
    sidebar: "#f1f3f1",
    sidebarHover: "#e7ebe8",
    sidebarSelected: "#d7e3de",
    border: "#dfe4e0",
    accent: "#206b58",
    mutedForeground: "#54625f",
    foregroundExtraMuted: "#56615e",
    ring: "#23715e",
  },
};

export type Scheme = keyof typeof palettes;
const ids: Scheme[] = ["dark", "light"];
export default function register(client: PluginClientContext) {
  const cleanup = ids.map((id) =>
    client.addTheme({
      id,
      name: id === "dark" ? "T3 Code Dark" : "T3 Code Light",
      appearance: id,
      colors: palettes[id],
    })
  );
  return () => {
    for (const remove of cleanup) remove();
  };
}

type Colors = PluginSidebarViewProps["theme"]["colors"];

// The plugin API gives surfaces, not the selected theme id.
export function schemeFor(c: Colors): Scheme | undefined {
  return ids.find((id) => {
    const p = palettes[id];
    return (
      c.surface0 === p.background &&
      c.surface1 === p.raised &&
      c.surface2 === p.control &&
      c.foreground === p.foreground &&
      c.accent === p.accent
    );
  });
}
export function accentInk(c: Colors) {
  return c.accent;
}

export function sidebarColors(c: Colors, soft = false) {
  const scheme = schemeFor(c);
  if (scheme) {
    const p = palettes[scheme];
    const dark = scheme === "dark";
    return {
      sidebar: soft ? "transparent" : p.sidebar,
      hover: soft ? (dark ? "rgba(228,243,255,.064)" : "rgba(23,76,61,.055)") : p.sidebarHover,
      active: soft ? (dark ? "rgba(222,241,255,.124)" : "rgba(14,74,58,.116)") : p.sidebarSelected,
      outline: "transparent",
      field: soft
        ? dark
          ? "rgba(217,235,248,.038)"
          : "rgba(25,77,69,.038)"
        : dark
        ? "#292c2e"
        : "#e9edea",
      fieldBorder: soft ? "transparent" : dark ? "#343739" : "#dfe5e1",
      selectedTab: soft
        ? dark
          ? "rgba(240,250,255,.12)"
          : "rgba(255,255,255,.76)"
        : dark
        ? p.sidebarSelected
        : p.raised,
      text: dark ? "#e2e5e4" : "#202b29",
      normal: dark ? "#c2c8c8" : "#414d4b",
      detail: soft ? (dark ? "#c1cfd1" : "#434e4a") : p.foregroundExtraMuted,
      work: soft && !dark ? "#1c5d4d" : p.accent,
      unread: dark ? "#78d4ac" : "#156454",
      approval: dark ? "#eac18f" : "#8a480f",
      input: dark ? "#b4cbe1" : "#444f91",
      failure: soft ? (dark ? "#ffc1b8" : "#8f2929") : dark ? "#f1a7a0" : "#a13734",
    };
  }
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
