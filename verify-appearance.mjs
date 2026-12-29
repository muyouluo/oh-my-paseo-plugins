import assert from "node:assert/strict";
import { schemeFor, palettes } from "./themes/t3code/client/palettes.ts";
import {
  animatedPhoto,
  animationHeader,
  maskStrength,
  photoMask,
  validPhotoSize,
  maxPhotoBytes,
  changeAppearance,
  forgetPhoto,
  layoutFor,
  readAppearance,
} from "./themes/t3code/client/appearance.ts";
import { boatPose, createScene, sceneWidth, sceneHeight } from "./themes/t3code/client/scenes.ts";
import { foxPose } from "./themes/t3code/client/fox.ts";
import {
  makeWater,
  waterWidth,
  waterHeight,
  waterX,
  waterY,
} from "./themes/t3code/client/water.ts";
import { wallpapers } from "./themes/t3code/client/wallpapers.ts";

assert.deepEqual(Object.keys(wallpapers).sort(), ["mist", "mistDay", "snow", "snowDay"]);
for (const url of Object.values(wallpapers)) {
  assert.match(url, /^data:image\/webp;base64,UklGR/);
  const bytes = Buffer.from(url.split(",")[1], "base64");
  assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
  assert.equal(bytes.readUInt32LE(4) + 8, bytes.length);
  assert.equal(animatedPhoto(url), false);
  assert.equal(bytes.toString("ascii", 12, 16), "VP8 ");
  assert.equal(bytes.readUInt16LE(26), sceneWidth);
  assert.equal(bytes.readUInt16LE(28), sceneHeight);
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
      const pref = { wallpaper, motion: false, borderless, maskEnabled: true, maskPercent: null };
      const prefs = readAppearance(JSON.stringify({ [id]: pref }), true);
      const lighting = id === "dark" ? "night" : "day";
      assert.deepEqual(layoutFor(prefs, id), { ...pref, lighting });
      const other = id === "dark" ? "light" : "dark";
      assert.deepEqual(layoutFor(prefs, other), { ...pref, lighting, borderless: false });
      const toggled = changeAppearance(prefs, other, { lighting: "day", motion: true });
      assert.deepEqual(layoutFor(toggled, id), { ...pref, motion: true, lighting: "day" });
      assert.deepEqual(readAppearance(JSON.stringify(toggled), true, other), toggled);
    }
  }
}
const old = JSON.stringify({
  dark: { wallpaper: "custom", borderless: true },
  light: { wallpaper: "mist", motion: false },
});
const dark = readAppearance(old, true, "dark"),
  light = readAppearance(old, true, "light");
assert.equal(dark.wallpaper, "custom");
assert.equal(light.wallpaper, "mist");
assert.equal(light.lighting, "day");
assert.equal(light.motion, false);
assert.deepEqual(forgetPhoto(dark), readAppearance(old, false, "dark"));
assert.equal(forgetPhoto(dark).borderless.dark, true);
assert.equal(forgetPhoto(light).wallpaper, "mist");
assert.deepEqual(readAppearance("broken", true), readAppearance(null, false));
assert.deepEqual(
  readAppearance('{"borderless":{"light":"yes"},"wallpaper":"broken","lighting":"invalid"}', false),
  readAppearance(null, false)
);

assert.equal(maskStrength(dark, "dark"), 84);
assert.equal(maskStrength(dark, "light"), 88);
assert.equal(photoMask(dark, "dark"), "rgba(15,24,32,0.84)");
assert.equal(photoMask(dark, "light"), "rgba(249,250,248,0.88)");
const adjusted = changeAppearance(dark, "dark", { maskPercent: 37 });
const disabled = changeAppearance(adjusted, "light", { maskEnabled: false });
const restored = readAppearance(JSON.stringify(disabled), true);
assert.equal(photoMask(restored, "dark"), "rgba(15,24,32,0)");
assert.equal(photoMask(restored, "light"), "rgba(249,250,248,0)");
assert.equal(restored.maskPercent, 37);
assert.equal(
  photoMask(changeAppearance(restored, "light", { maskEnabled: true }), "light"),
  "rgba(249,250,248,0.37)",
);
const defaults = changeAppearance(adjusted, "light", { maskPercent: null });
assert.equal(maskStrength(defaults, "dark"), 84);
assert.equal(maskStrength(defaults, "light"), 88);
for (const maskPercent of [-1, 101, 12.2, null, "70", false]) {
  assert.equal(readAppearance(JSON.stringify({ maskPercent }), true).maskPercent, null);
}
assert.equal(maxPhotoBytes, 32 * 1024 * 1024);
assert(validPhotoSize(7680, 4320));
assert(validPhotoSize(8000, 6000));
assert(!validPhotoSize(8000, 6001));
assert(!validPhotoSize(0, 900));
assert(!validPhotoSize(NaN, 900));

for (const day of [false, true]) {
  assert.equal(sceneWidth - waterX, waterWidth * 2);
  assert.equal(sceneHeight - waterY, waterHeight);
  const a = new Uint8ClampedArray(waterWidth * waterHeight * 4);
  const b = new Uint8ClampedArray(a.length);
  const source = new Uint8ClampedArray(a.length).fill(day ? 165 : 58);
  const draw = makeWater(day, source);
  const boat = boatPose(0);
  draw(0, a, boat.x, boat.lamp);
  draw(0.68, b, boatPose(0.68).x, boatPose(0.68).lamp);
  let changed = 0,
    flashes = 0;
  for (let i = 1; i < a.length; i += 4) {
    const delta = Math.abs(a[i] - b[i]);
    if (delta >= 3) changed++;
    if (delta >= 32) flashes++;
  }
  assert(changed > waterWidth * waterHeight * 0.18, "the lake itself must move");
  assert(flashes < waterWidth * waterHeight * 0.01, "avoid large patches of flashing water");
  const alpha = (x, y) => a[4 * ((y - waterY) * waterWidth + Math.floor((x - waterX) / 2)) + 3];
  assert.equal(alpha(1550, 680), 0, "keep the rocks still");
  assert.equal(alpha(1357, 652), 255, "avoid a second, stationary boat");
  draw(0, b, boat.x, boat.lamp);
  assert.deepEqual(a, b);
  draw(0, b, boat.x, 0);
  const warmest = (y) => {
    const row = waterWidth * (y - waterY);
    let best = 0;
    for (let x = 1; x < waterWidth; x++) {
      if (a[4 * (row + x)] - b[4 * (row + x)] > a[4 * (row + best)] - b[4 * (row + best)]) best = x;
    }
    return waterX + 2 * best + 1;
  };
  assert(Math.abs(warmest(665) - boat.x - 6) < 10, "lamp reflection follows the skiff");
}
const poses = Array.from({ length: 160 }, (_, i) => foxPose(i / 20));
for (const [joint, range] of [
  ["head", 0.29],
  ["paw", 1],
  ["tail", 0.3],
  ["tip", 0.48],
  ["ribbon", 7],
  ["eye", 0.9],
]) {
  const values = poses.map((pose) => pose[joint]);
  assert(Math.max(...values) - Math.min(...values) > range, joint + " needs a visible change");
}
function sample(kind, light, hasWater = true) {
  let frame;
  const record =
    (type, index) =>
    (...args) => {
      const alpha = args[index];
      assert(alpha >= 0 && alpha <= 1);
      for (const arg of args) if (typeof arg === "number") assert(Number.isFinite(arg));
      assert(args[2] > 0);
      if (type === "glow" || type === "oval") assert(args[3] > 0);
      frame.push([type, ...args]);
    };
  const draw = createScene(
    kind,
    {
      glow: record("glow", 4),
      oval: record("oval", 4),
      skiff: hasWater ? (...args) => frame.push(["skiff", ...args]) : undefined,
      wing: record("wing", 4),
    },
    light
  );
  return (t) => {
    frame = [];
    draw(t);
    return frame;
  };
}
for (const light of [false, true]) {
  for (const kind of ["mist", "snow"]) {
    const draw = sample(kind, light);
    const first = draw(0);
    assert.deepEqual(first, sample(kind, light)(0));
    for (const t of [0.2, 1, 7, 13, 25.99, 26, 1837, 86400]) {
      const frame = draw(t);
      assert(frame.length < 600);
      for (const type of kind === "mist" ? ["glow", "oval", "wing", "skiff"] : ["glow", "oval"]) {
        const select = (items) => items.filter((item) => item[0] === type);
        assert(select(frame).length > 0);
        assert.notDeepEqual(select(frame), select(first));
      }
    }
    if (kind === "mist") {
      const fallback = sample(kind, light, false);
      for (const time of [0, 6, 16, 28]) {
        const frame = fallback(time);
        assert.equal(frame.filter(([type]) => type === "wing").length, 3);
        assert.deepEqual(frame.find(([type]) => type === "oval").slice(1, 3), [1363, 651]);
      }
      // Cover several orbits, including the old 12-second gap and the wrap.
      for (let i = 0; i <= 600; i++) {
        const frame = draw(i / 10);
        const birds = frame.filter(([type]) => type === "wing");
        assert.equal(birds.length, 3);
        for (const [, x, y, width, , alpha] of birds) {
          assert(x - width > 1290 && x + width < 1474 && y > 150 && y < 288 && alpha > 0.5);
        }
        const [, x, y] = frame.find(([type]) => type === "skiff");
        const lamp = frame.find(([type]) => type === "oval");
        assert.equal(lamp[1], x + 6);
        assert(Math.abs(lamp[2] - y + 8) < 0.4);
      }
    }
  }
}

// Headers used by the motion control, independent of Image.decode on import.
function png(...chunks) {
  const parts = [Buffer.from("89504e470d0a1a0a", "hex")];
  for (const [type, data = ""] of chunks) {
    const chunk = Buffer.alloc(data.length + 12);
    chunk.writeUInt32BE(data.length);
    chunk.write(type, 4);
    chunk.write(data, 8);
    parts.push(chunk);
  }
  return "data:image/png;base64," + Buffer.concat(parts).toString("base64");
}
assert(!animatedPhoto(png(["tEXt", "acTL"], ["IDAT"])));
assert(animatedPhoto(png(["tEXt", "IDAT" + "x".repeat(65000)], ["acTL"], ["IDAT"])));
const header = Buffer.alloc(24);
header.write("VP8X", 12);
header[20] = 2;
assert(animatedPhoto("data:image/webp;base64," + header.toString("base64")));
assert(animationHeader(true, header.length, (i) => header[i]));
assert(!animatedPhoto("data:image/jpeg;base64,/9j/"));
