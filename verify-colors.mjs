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
  ["dark", "#191a1b", "#222426", "#292c2e", "#98cdbb", "#2b2e30", "#3b4143"],
  ["light", "#f9faf8", "#f1f3f1", "#edf0ee", "#206b58", "#e7ebe8", "#d7e3de"],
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
    [canvas, sidebar, message, primary, hover, active]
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
  const soft = sidebarColors(c, true);
  assert.equal(soft.sidebar, "transparent");
  assert.equal(soft.fieldBorder, "transparent");
  assert.notEqual(soft.hover, soft.active);
  for (const color of [soft.text, soft.normal, soft.detail, soft.work, soft.unread, soft.failure]) {
    legible(color, id === "dark" ? "#344750" : "#cbd9d9");
  }
  const ink = sidebarColors(c);
  assert.equal(ink.sidebar, sidebar);
  assert.equal(ink.active, active);
  assert.equal(ink.hover, hover);
  assert.notEqual(ink.work, ink.unread);
  assert.notEqual(ink.normal, ink.detail);
  legible(canvas, primary);
  legible(c.foreground, message);
  assert.equal(ink.outline, "transparent");
  assert.equal(luminance(sidebar) > luminance(canvas), id === "dark");
  for (const surface of [canvas, message, c.surface1, c.surface2, ink.field, ink.selectedTab]) {
    legible(c.foregroundMuted, surface);
    legible(primary, surface);
  }
  if (id === "dark") {
    const body = contrast(c.foreground, canvas);
    assert(body >= 9 && body <= 13, "keep dark text clear without the old 19:1 glare");
    assert(contrast(active, hover) >= 1.2, "selection must stand out from hover");
  } else {
    assert(contrast(active, hover) >= 1.08, "Light selection must stand out from hover");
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
  assert.deepEqual(sidebarColors(host, true), sidebarColors(host));
  assert.equal(sidebarColors(host).sidebar, host.surface0);
  assert.equal(sidebarColors(host).work, host.accent);
  assert.equal(sidebarColors(host).unread, host.statusSuccess);
  assert.equal(accentInk(host), host.accent);
}
