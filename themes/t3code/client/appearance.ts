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

// Inspect header fields only. PNG metadata can contain arbitrary text or large profiles.
export function animatedPhoto(url: string) {
  if (!url || url.startsWith("data:image/jpeg")) return false;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const start = url.indexOf(",") + 1,
    size = Math.floor(((url.length - start) * 3) / 4);
  const byte = (index: number) => {
    const group = start + Math.floor((index * 4) / 3);
    const pair = alphabet.indexOf(url[group]) * 64 + alphabet.indexOf(url[group + 1]);
    return (pair >> (4 - (index % 3) * 2)) & 255;
  };
  const tag = (i: number) => String.fromCharCode(byte(i), byte(i + 1), byte(i + 2), byte(i + 3));
  if (url.startsWith("data:image/webp")) return size > 20 && tag(12) === "VP8X" && !!(byte(20) & 2);
  for (let p = 8; p + 12 <= size; ) {
    const type = tag(p + 4);
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND") return false;
    const length = byte(p) * 0x1000000 + byte(p + 1) * 65536 + byte(p + 2) * 256 + byte(p + 3);
    p += 12 + length;
  }
  return false;
}
