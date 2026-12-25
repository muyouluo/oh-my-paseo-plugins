// Sample the painted sky and forest in the lake as a field of reflected light.
// Keep the vertical resolution of the fine ripples, with one sample per 2 px across.
export const waterWidth = 372,
  waterHeight = 301,
  waterX = 928,
  waterY = 640;
const saturate = (n: number) => Math.min(1, Math.max(0, n));
const count = waterWidth * waterHeight;

// Components in the same band travel at the same speed. Cache their quadratures
// so only ten trig calls are needed per frame. Shorter waves have faster beats.
function spectrum() {
  const bands = [0.48, 0.91, 1.52, 2.25, 3.5].map((k, i) => ({
    k,
    speed: Math.sqrt(6.3 * k),
    weight: [0.21, 0.35, 0.49, 0.54, 0.49][i],
    x: new Float32Array(count),
    y: new Float32Array(count),
  }));
  for (let j = 0; j < bands.length; j++) {
    const band = bands[j],
      k = band.k;
    for (let i = 0; i < 5; i++) {
      const angle = 2.4 * i + 1.1 * j;
      const kx = (0.022 + 0.031 * k) * Math.cos(angle);
      const ky = k * (1 - 0.28 * Math.sin(angle) ** 2) * (i === 3 ? -1 : 1);
      const sin = Float32Array.from({ length: waterWidth }, (_, x) => Math.sin(2 * x * kx + angle));
      const cos = Float32Array.from({ length: waterWidth }, (_, x) => Math.cos(2 * x * kx + angle));
      for (let y = 21; y < waterHeight; y++) {
        // Project equal intervals on the lake plane into progressively finer lines at the bank.
        const phase = ((430 * (y - 21)) / (y + 245)) * ky;
        const a = Math.cos(phase) * 0.62,
          b = Math.sin(phase) * 0.62;
        for (let x = 0, p = y * waterWidth; x < waterWidth; x++, p++) {
          band.x[p] += a * sin[x] + b * cos[x];
          band.y[p] += a * cos[x] - b * sin[x];
        }
      }
    }
  }
  const slope = new Float32Array(count);
  return (time: number) => {
    slope.fill(0);
    for (const band of bands) {
      const a = band.weight * Math.cos(band.speed * time),
        b = band.weight * Math.sin(band.speed * time);
      for (let p = 0; p < count; p++) slope[p] += band.x[p] * a - band.y[p] * b;
    }
    return slope;
  };
}

export function makeWater(day: boolean, light: Uint8ClampedArray) {
  const waves = spectrum();
  const mean = new Uint8ClampedArray(count * 4),
    contrast = new Float32Array(count);
  for (let y = 0; y < waterHeight; y++) {
    const depth = y - 21;
    for (let x = 0; x < waterWidth; x++) {
      const u = waterX + 2 * x + 1,
        p = y * waterWidth + x;
      const bank = saturate((u - 1427) / 28);
      const fade = saturate(x / 100) * saturate((depth - 27 * bank) / 18);
      // The moving skiff occupies the small opening between two banks of mist.
      // Extend that same waterline beneath it, including when paused.
      const boat =
        saturate((53 - Math.abs(u - 1357)) / 14) * saturate((y - 1) / 4) * saturate((52 - y) / 10);
      mean[4 * p + 3] = 255 * Math.max(boat, fade);
      if (!fade && !boat) continue;
      const radius = Math.round((1 + Math.max(0, depth) / 104) * fade);
      let r = 0,
        g = 0,
        b = 0,
        low = 255,
        high = 0;
      for (let i = -3; i <= 3; i++) {
        const row = Math.min(waterHeight - 1, Math.max(0, y + i * radius)) * waterWidth;
        const sample = 4 * (row + x);
        r += light[sample];
        const mid = light[sample + 1];
        g += mid;
        b += light[sample + 2];
        low = Math.min(low, mid);
        high = Math.max(high, mid);
      }
      const j = p * 4;
      mean[j] = r / 7;
      mean[j + 1] = g / 7;
      mean[j + 2] = b / 7;
      if (boat > 0) {
        // Skip the silhouette when estimating the light between the oar tips.
        const start = 4 * (waterWidth * y + 187),
          end = start + 55 * 4;
        const along = saturate((u - 1303) / 110);
        for (let c = 0; c < 3; c++) {
          const sky = light[start + c] + (light[end + c] - light[start + c]) * along;
          mean[j + c] += boat * (sky - mean[j + c]);
        }
      }
      contrast[p] =
        fade *
        ((day ? 4.6 : 3.7) + Math.min(25, 0.27 * (high - low) * (1 - boat))) *
        (0.64 + (0.42 * depth) / 280);
    }
  }
  return (time: number, pixels: Uint8ClampedArray, boatX: number, glow: number) => {
    const slope = waves(time);
    pixels.set(mean);
    for (let y = 21; y < waterHeight; y++) {
      const depth = y - 21;
      const footprint = 1 / (3 + depth * 0.16);
      const lightFalloff = (glow * 240) / (1 + depth * 0.105);
      for (let x = 0, p = y * waterWidth; x < waterWidth; x++, p++) {
        const i = 4 * p;
        if (!pixels[i + 3]) continue;
        const n = slope[p];
        // A narrow bright facet reflects sky. Its neighbouring trough sees pines.
        let shear = 0;
        if (x > 229 && x < waterWidth - 3) {
          // A crosswind breaks up the vertical reflections of the trunks.
          const tilt = slope[p + 2] - slope[p - 2];
          const gradient = mean[i + 9] - mean[i - 7];
          shear = tilt * gradient * depth * 0.0019;
        }
        const delta = shear + contrast[p] * (n * 0.81 + 0.22 * (n * n - 0.89));
        const dx = waterX + 2 * x + 1 - boatX;
        let shadow = 1,
          warm = 0;
        if (Math.abs(dx) < 58) {
          shadow -=
            0.55 *
            saturate((13 - depth * 0.22 - Math.abs(dx + n * (1 + depth * 0.12))) / 5) *
            saturate(1 - depth / 25);
          const d = (dx - 6 + n * depth * 0.075) * footprint;
          warm = (lightFalloff * saturate(0.32 + 0.78 * n)) / (1 + d * d);
        }
        pixels[i] = mean[i] * shadow + delta * 0.91 + warm;
        pixels[i + 1] = mean[i + 1] * shadow + delta + warm * 0.65;
        pixels[i + 2] = mean[i + 2] * shadow + delta * (day ? 0.93 : 1.13) + warm * 0.19;
      }
    }
  };
}
