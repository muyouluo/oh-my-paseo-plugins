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
function contrast(text, bg) {
  const light = luminance(text) + 0.05;
  const dark = luminance(bg) + 0.05;
  return Math.max(light / dark, dark / light);
}
function legible(text, bg) {
  const ratio = contrast(text, bg);
  assert(ratio >= 4.5, text + " over " + bg + " has contrast " + ratio.toFixed(2));
}

// Keep the canvas, sidebar and timeline fills in sync with the preview.
for (const [id, canvas, sidebar, message, primary, hover, active] of [
  ["dark", "#151515", "#292929", "#252525", "#91c9b5", "#333333", "#404040"],
  ["graphite", "#191a1c", "#161719", "#2a2c30", "#80a0ca", "#212326", "#303338"],
  ["glass", "#30333a", "#30333a", "#414b59", "#b2defa", "#393f4b", "#4a5668"],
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
  assert.equal(ink.sidebar, sidebar);
  assert.equal(ink.active, active);
  assert.equal(ink.hover, hover);
  assert.notEqual(ink.work, ink.unread);
  assert.notEqual(ink.normal, ink.detail);
  legible(canvas, primary);
  legible(c.foreground, message);
  if (id !== "light") {
    assert.equal(luminance(sidebar) > luminance(canvas), id === "dark");
    assert.equal(ink.outline, id === "dark" ? "#525252" : "transparent");
    const body = contrast(c.foreground, canvas);
    assert(body >= 9 && body <= 13, "keep dark text clear without the old 19:1 glare");
    assert(contrast(active, hover) >= 1.2, "selection must stand out from hover");
    for (const surface of [canvas, message, c.surface1, c.surface2, ink.field, ink.selectedTab]) {
      legible(c.foregroundMuted, surface);
      legible(primary, surface);
    }
  }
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
  assert.equal(sidebarColors(host).sidebar, host.surface0);
  assert.equal(sidebarColors(host).work, host.accent);
  assert.equal(sidebarColors(host).unread, host.statusSuccess);
  assert.equal(accentInk(host), host.accent);
}
