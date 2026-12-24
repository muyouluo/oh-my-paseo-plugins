import assert from "node:assert/strict";
import { schemeFor, palettes } from "./themes/t3code/client/palettes.ts";
import { forgetPhoto, readAppearance } from "./themes/t3code/client/appearance.ts";
import { wallpapers } from "./themes/t3code/client/wallpapers.ts";

assert.deepEqual(Object.keys(wallpapers).sort(), ["mist", "snow"]);
for (const url of Object.values(wallpapers)) {
  assert.match(url, /^data:image\/webp;base64,UklGR/);
  const bytes = Buffer.from(url.split(",")[1], "base64");
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  assert(bytes.length < 250000, "ship static artwork, keep animation off native clients");
}
for (const [id, c] of Object.entries(palettes)) {
  const tokens = {
    surface0: c.background,
    surface1: c.raised,
    surface2: c.control,
    accent: c.accent,
    foreground: c.foreground,
  };
  assert.equal(schemeFor(tokens), id);
  assert.equal(schemeFor({ ...tokens, accent: "#abcdef" }), undefined);
  for (const borderless of [true, false]) {
    for (const wallpaper of ["solid", "snow", "mist", "custom"]) {
      const pref = { wallpaper, motion: false, borderless };
      const prefs = readAppearance(JSON.stringify({ [id]: pref }), true);
      assert.deepEqual(prefs[id], pref);
      assert.deepEqual(prefs[id === "dark" ? "light" : "dark"], {
        wallpaper: "solid",
        borderless: false,
        motion: true,
      });
    }
  }
}
const shared = JSON.stringify({
  dark: { wallpaper: "custom", borderless: true },
  light: { wallpaper: "mist", motion: false },
});
const saved = readAppearance(shared, true);
assert.deepEqual(forgetPhoto(saved), readAppearance(shared, false));
assert.equal(saved.dark.wallpaper, "custom");
assert.equal(forgetPhoto(saved).dark.borderless, true);
assert.equal(forgetPhoto(saved).light.wallpaper, "mist");
assert.deepEqual(readAppearance("broken", true), readAppearance(null, false));
assert.deepEqual(
  readAppearance('{"light":{"wallpaper":"bogus","borderless":"false"}}', false),
  readAppearance(null, false)
);
