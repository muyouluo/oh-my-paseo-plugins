import assert from "node:assert/strict";
import { profile } from "./themes/t3code/client/glass.ts";
import { wallpapers } from "./themes/t3code/client/wallpapers.ts";
import palettes, { isGlass } from "./themes/t3code/client/palettes.ts";

const unregister = palettes({
  addTheme({ id, colors: c }) {
    const tokens = {
      surface0: c.background,
      surface1: c.raised,
      surface2: c.control,
      accent: c.accent,
      foreground: c.foreground,
    };
    assert.equal(isGlass(tokens), id === "glass");
    assert(!isGlass({ ...tokens, accent: "#000000" }));
    return () => {};
  },
});
unregister();

assert.deepEqual(Object.keys(wallpapers).sort(), ["aqua", "dusk", "snow"]);
for (const image of Object.values(wallpapers)) {
  assert.match(image, /^data:image\/webp;base64,UklGR/);
}

// A tab, composer and popup use the same profile. The center must have
// no displacement or specular overlay, with opposite shifts at opposing edges.
for (const [width, height, radius] of [
  [84, 26, 13],
  [818, 118, 34],
  [276, 180, 17],
]) {
  const [map, shine, mask] = Array.from(
    { length: 3 },
    () => new Uint8ClampedArray(width * height * 4),
  );
  profile(width, height, radius, map, shine, mask);
  const pixel = (x, y) => (y * width + x) * 4;
  const center = pixel(width / 2, height / 2);
  assert.deepEqual([...map.slice(center, center + 4)], [128, 128, 0, 255]);
  assert.equal(mask[center + 3], 255);
  assert.equal(shine[center + 3], 0);
  const left = pixel(0, height / 2);
  const right = pixel(width - 1, height / 2);
  assert(map[left] > 128 && map[right] < 128);
  assert.equal(map[left] + map[right], 255);
  assert(mask[left + 3] < 20 && shine[left + 3] > 0);
  assert(map[pixel(width / 2, 0) + 1] > 128);
  assert(map[pixel(width / 2, height - 1) + 1] < 128);
}
