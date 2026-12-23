import assert from "node:assert/strict";
import register, { accentInk, sidebarColors } from "./themes/t3code/client/palettes.ts";

const themes = {};
const close = register({
  addTheme({ id, colors }) {
    themes[id] = colors;
    return () => {};
  },
});
close();

function luminance(hex) {
  const linear = hex
    .slice(1)
    .match(/../g)
    .map((part) => {
      const c = parseInt(part, 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}
function legible(text, bg) {
  const light = luminance(text) + 0.05;
  const dark = luminance(bg) + 0.05;
  const ratio = Math.max(light / dark, dark / light);
  assert(ratio >= 4.5, text + " over " + bg + " has contrast " + ratio.toFixed(2));
}

// Web and desktop override the shared palette's canvas and message surface.
for (const [id, canvas, sidebar, message, primary, hover, active] of [
  ["dark", "#000000", "#000000", "#1e1e1e", "#346bf1", "#131313", "#1a1b1b"],
  ["light", "#fcfcfc", "#fafafa", "#ebebed", "#1b4ed8", "#fcfcfc", "#ffffff"],
]) {
  const palette = themes[id];
  assert.deepEqual(
    [
      palette.background,
      palette.sidebar,
      palette.surface3,
      palette.accent,
      palette.sidebarHover,
      palette.sidebarSelected,
    ],
    [canvas, sidebar, message, primary, hover, active],
  );
  // The SDK omits sidebar-specific colors and derives accentForeground from the canvas.
  const c = {
    surface0: canvas,
    surface1: palette.raised,
    surface2: palette.control,
    foreground: palette.foreground,
    foregroundMuted: palette.mutedForeground,
    accent: primary,
  };
  const ink = sidebarColors(c);
  assert.equal(ink.active, active);
  assert.equal(ink.hover, hover);
  assert.notEqual(ink.work, ink.unread);
  assert.notEqual(ink.normal, ink.detail);
  legible(canvas, primary);
  legible(c.foreground, message);
  for (const base of [sidebar, hover, active]) {
    for (const text of [
      ink.text,
      ink.normal,
      ink.detail,
      ink.failure,
      ink.work,
      ink.approval,
      ink.input,
      ink.unread,
    ])
      legible(text, base);
  }
  for (const surface of [canvas, c.surface1, c.surface2]) legible(accentInk(c), surface);
  const host = { ...c, accent: "#ff0000", statusSuccess: "#13579b" };
  assert.equal(sidebarColors(host).work, host.accent);
  assert.equal(sidebarColors(host).unread, host.statusSuccess);
  assert.equal(accentInk(host), host.accent);
}
