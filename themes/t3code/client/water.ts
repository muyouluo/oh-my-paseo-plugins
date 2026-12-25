// A shallow perspective grid at the lower right of the 1672 × 941 painting.
// Long swells carry shorter capillary waves. Their combined slope determines
// whether each sample reflects bright sky, the shaded shore or the boat light.
export const waterWidth = 248,
  waterHeight = 200,
  waterX = 928,
  waterY = 661;
const saturate = (n: number) => Math.min(1, Math.max(0, n));
export function makeWater(day: boolean) {
  const width = waterWidth,
    height = waterHeight;
  const waves = [
    // lateral frequency, longitudinal frequency, angular speed, slope weight
    [0.039, 0.36, 2.6, 0.37],
    [-0.076, 0.53, 3.4, 0.23],
    [0.138, 0.84, 4.5, 0.15],
    [0.033, 0.132, 1.55, 0.25],
    [-0.21, 1.13, 5.3, 0.12],
  ].map(([kx, ky, speed, weight]) => ({
    ky,
    speed,
    weight,
    xs: Float32Array.from({ length: width }, (_, i) => Math.sin(i * 1.5 * kx)),
    xc: Float32Array.from({ length: width }, (_, i) => Math.cos(i * 1.5 * kx)),
  }));
  const slope = new Float32Array(width);
  const depth = Float32Array.from({ length: height }, (_, y) => Math.log1p((y * 1.4) / 103) * 210);
  const visibility = Float32Array.from({ length: width }, (_, x) => saturate(x / 105));
  const sky = day ? [255, 253, 240] : [123, 177, 192];
  const shadow = day ? [33, 76, 87] : [0, 17, 27];
  return (time: number, pixels: Uint8ClampedArray) => {
    let offset = 0;
    for (let y = 0; y < height; y++) {
      slope.fill(0);
      for (const w of waves) {
        const phase = depth[y] * w.ky - time * w.speed;
        const a = w.weight * Math.cos(phase),
          b = w.weight * Math.sin(phase);
        for (let x = 0; x < width; x++) slope[x] += a * w.xs[x] + b * w.xc[x];
      }
      const z = y / height;
      const strength = 0.37 + 0.44 * z;
      const lamp = 1 / (1 + y * 0.0336);
      const near = saturate(y / 17),
        far = saturate((y - 20) / 16);
      for (let x = 0; x < width; x++) {
        const u = waterX + x * 3;
        const normal = slope[x];
        const bank = saturate((u - 1430) / 36);
        const reflected = saturate(0.4 + (u - 1420) / (95 + z * 73) - normal * 0.93);
        const distance = (u - 1362 + normal * 29 * z) / (6 + z * 24);
        const warm = (lamp / (1 + distance * distance)) * saturate(0.36 + normal * 1.9);
        const v = normal * 0.89 + 0.34 - reflected * 0.53;
        const color = v > 0 ? sky : shadow;
        const opacity = (0.07 + 0.65 * Math.abs(v)) * strength;
        const mix = warm / (opacity + warm);
        pixels[offset++] = color[0] + (255 - color[0]) * mix;
        pixels[offset++] = color[1] + (198 - color[1]) * mix;
        pixels[offset++] = color[2] + (109 - color[2]) * mix;
        pixels[offset++] =
          255 * visibility[x] * (near + (far - near) * bank) * saturate(opacity + warm);
      }
    }
  };
}
