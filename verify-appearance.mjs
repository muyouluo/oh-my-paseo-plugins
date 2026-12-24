import assert from "node:assert/strict";
import { schemeFor, palettes } from "./themes/t3code/client/palettes.ts";
import { animatedPhoto, forgetPhoto, readAppearance } from "./themes/t3code/client/appearance.ts";
import { createScene, sceneWidth, sceneHeight } from "./themes/t3code/client/scenes.ts";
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

function sample(kind, light) {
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
      arc: record("arc", 5),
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
      for (const type of kind === "mist" ? ["glow", "oval", "arc"] : ["glow", "oval"]) {
        const select = (items) => items.filter((item) => item[0] === type);
        assert(select(frame).length > 0);
        assert.notDeepEqual(select(frame), select(first));
      }
    }
    if (kind === "mist") {
      assert.equal(first.filter(([type]) => type === "wing").length, 3);
      assert(!draw(16).some(([type]) => type === "wing"));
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
assert(!animatedPhoto("data:image/jpeg;base64,/9j/"));
