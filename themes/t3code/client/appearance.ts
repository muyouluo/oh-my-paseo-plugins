import type { Scheme } from "./palettes";

export type Wallpaper = "solid" | "mist" | "snow" | "custom";
export type Lighting = "night" | "day";
type Background = {
  wallpaper: Wallpaper;
  motion: boolean;
  lighting: Lighting;
  maskEnabled: boolean;
  maskPercent: number | null;
};

export const maxPhotoBytes = 32 * 1024 * 1024;
export const maxPhotoPixels = 48_000_000;
export function validPhotoSize(width: number, height: number) {
  return width > 0 && height > 0 && width * height <= maxPhotoPixels;
}
export function maskStrength(layout: Pick<Background, "maskPercent">, scheme: Scheme) {
  return layout.maskPercent ?? (scheme === "light" ? 88 : 84);
}
export function photoMask(layout: Pick<Background, "maskEnabled" | "maskPercent">, scheme: Scheme) {
  const percent = layout.maskEnabled ? maskStrength(layout, scheme) : 0;
  return "rgba(" + (scheme === "light" ? "249,250,248" : "15,24,32") + "," + percent / 100 + ")";
}
export type Layout = Background & { borderless: boolean };
export type Appearance = Background & { borderless: Record<Scheme, boolean> };

// Only the layout belongs to a theme. Keep one source of truth for the artwork,
// including its day/night edition and playback state.
export function layoutFor(a: Appearance, id: Scheme): Layout {
  return { ...a, borderless: a.borderless[id] };
}
export function changeAppearance(
  previous: Appearance,
  id: Scheme,
  patch: Partial<Layout>
): Appearance {
  const { borderless, ...background } = patch;
  return {
    ...previous,
    ...background,
    borderless:
      borderless === undefined ? previous.borderless : { ...previous.borderless, [id]: borderless },
  };
}
export function readAppearance(
  value: string | null,
  custom: boolean,
  first: Scheme = "dark"
): Appearance {
  let saved;
  try {
    saved = JSON.parse(value ?? "null");
  } catch {
    /* Keep defaults when a preference is damaged. */
  }
  // Older versions stored a complete copy per theme. Start with the active one.
  const legacy = !!(saved?.dark || saved?.light);
  const background = legacy ? saved[first] ?? saved[first === "dark" ? "light" : "dark"] : saved;
  const wallpaper = background?.wallpaper;
  const lighting = legacy ? (background === saved.light ? "day" : "night") : background?.lighting;
  return {
    borderless: {
      dark: (legacy ? saved.dark?.borderless : saved?.borderless?.dark) === true,
      light: (legacy ? saved.light?.borderless : saved?.borderless?.light) === true,
    },
    wallpaper:
      wallpaper === "mist" || wallpaper === "snow" || (custom && wallpaper === "custom")
        ? wallpaper
        : "solid",
    maskEnabled: background?.maskEnabled !== false,
    maskPercent:
      Number.isInteger(background?.maskPercent) &&
      background.maskPercent >= 0 &&
      background.maskPercent <= 100
        ? background.maskPercent
        : null,
    motion: background?.motion !== false,
    lighting:
      lighting === "day" || lighting === "night" ? lighting : first === "light" ? "day" : "night",
  };
}
export function forgetPhoto(previous: Appearance): Appearance {
  return previous.wallpaper === "custom" ? { ...previous, wallpaper: "solid" } : previous;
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
  return animationHeader(url.startsWith("data:image/webp"), size, byte);
}

export function animationHeader(webp: boolean, size: number, byte: (offset: number) => number) {
  const tag = (i: number) => String.fromCharCode(byte(i), byte(i + 1), byte(i + 2), byte(i + 3));
  if (webp) return size > 20 && tag(12) === "VP8X" && !!(byte(20) & 2);
  for (let p = 8; p + 12 <= size; ) {
    const type = tag(p + 4);
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND") return false;
    const length = byte(p) * 0x1000000 + byte(p + 1) * 65536 + byte(p + 2) * 256 + byte(p + 3);
    p += 12 + length;
  }
  return false;
}
