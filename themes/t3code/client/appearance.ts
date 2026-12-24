import type { Scheme } from "./palettes";

export type Wallpaper = "solid" | "mist" | "snow" | "custom";
export type Layout = { borderless: boolean; wallpaper: Wallpaper; motion: boolean };
export type Appearance = Record<Scheme, Layout>;
const initial = (): Layout => ({ borderless: false, wallpaper: "solid", motion: true });
export function readAppearance(value: string | null, custom: boolean): Appearance {
  const result = { dark: initial(), light: initial() };
  if (!value) return result;
  try {
    const stored = JSON.parse(value);
    for (const id of ["dark", "light"] as const) {
      const layout = stored?.[id];
      if (!layout) continue;
      const { wallpaper } = layout;
      result[id] = {
        borderless: layout.borderless === true,
        motion: layout.motion !== false,
        wallpaper:
          wallpaper === "mist" || wallpaper === "snow" || (custom && wallpaper === "custom")
            ? wallpaper
            : "solid",
      };
    }
  } catch {
    /* A damaged preference must not prevent the client from starting. */
  }
  return result;
}

export function forgetPhoto(previous: Appearance): Appearance {
  const next = { ...previous };
  for (const id of ["dark", "light"] as const) {
    if (previous[id].wallpaper === "custom") next[id] = { ...previous[id], wallpaper: "solid" };
  }
  return next;
}
