// Normal vectors for a rounded rectangle. Precompute the displacement, edge light
// and diffusion mask from geometry only, so scrolling costs no pixel work in JS.
export function profile(
  w: number,
  h: number,
  r: number,
  map: Uint8ClampedArray,
  spec: Uint8ClampedArray,
  mask: Uint8ClampedArray,
) {
  const { max, min, sqrt, exp, pow, abs, sign } = Math;
  // The bevel scales with the available corner radius. All elements use this same profile.
  const width = min(h * 0.37, r * 0.7, 22),
    bend = min(32, width * 1.6),
    distance = (d: number, c: number, s: number) => exp(-(((d - c) / s) ** 2));
  const lobe = (nx: number, ny: number, ux: number, uy: number, p: number) =>
    pow(max(0, nx * ux + ny * uy), p);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4,
        dx = x + 0.5 - w * 0.5,
        dy = y + 0.5 - h * 0.5,
        bx = abs(dx) - w * 0.5 + r,
        by = abs(dy) - h * 0.5 + r;
      const vx = max(0, bx),
        vy = max(0, by),
        len = sqrt(vx * vx + vy * vy),
        d = r - len - min(0, max(bx, by));
      map[i] = map[i + 1] = 128;
      map[i + 3] = 255;
      mask[i + 3] = 255;
      if (d > width * 2 || d < -0.85) continue;
      const nx = sign(dx) * (len ? vx / len : +(bx > by)),
        ny = sign(dy) * (len ? vy / len : +(by >= bx));
      const t = min(1, max(0, d / width)),
        slope = (1 - t) * (1 - t) * (1 + 0.58 * t);
      const shift = bend * slope;
      map[i] = 127.5 - (127.5 * nx * shift) / 33;
      map[i + 1] = 127.5 - (127.5 * ny * shift) / 33;
      // Scatter fine texture in the center but keep a clear, refracting perimeter.
      const a = min(1, max(0, (t - 0.07) / 0.82));
      mask[i + 3] = 255 * a * a * (3 - 2 * a);
      const key = lobe(nx, ny, -0.61, -0.7924, 6),
        bounce = lobe(nx, ny, 0.73, 0.6834, 9);
      const top = pow(max(-ny, 0), 3) * distance(dx, -w * 0.29, w * 0.27);
      const foot = pow(max(ny, 0), 5) * distance(dx, w * 0.34, w * 0.19);
      const size = min(1, h / 84),
        glint =
          (0.09 + 0.7 * key + 0.64 * bounce + 0.48 * top + 0.36 * foot) * (0.69 + size * 0.31);
      const rim = glint * distance(d, 0.64, 0.63);
      const caustic =
        (0.017 + 0.096 * key + 0.09 * bounce + 0.039 * foot) *
        distance(d, 1.9, 1.65) *
        (0.48 + size * 0.52);
      const fade = distance(d, 0, width * 0.85) * (1 - t * t);
      const shade =
        (0.055 + 0.022 * max(0, ny) - 0.033 * key) * distance(d, 3.5, 2.15) * (0.48 + size * 0.52);
      const v = rim + caustic + 0.028 * fade - shade;
      spec[i] = v < 0 ? 12 : 249;
      spec[i + 1] = v < 0 ? 19 : 253;
      spec[i + 2] = v < 0 ? 32 : 255;
      spec[i + 3] = 255 * abs(v);
    }
}
