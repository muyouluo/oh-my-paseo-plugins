// Artwork coordinates. Both light and dark paintings share the same landmarks.
export const sceneWidth = 1672,
  sceneHeight = 941;
export type Scene = "mist" | "snow";
export interface Brush {
  glow(
    x: number,
    y: number,
    rx: number,
    ry: number,
    alpha: number,
    color: "mist" | "ice" | "gold" | "peach"
  ): void;
  oval(x: number, y: number, rx: number, ry: number, alpha: number, color: string): void;
  arc(
    x: number,
    y: number,
    r: number,
    start: number,
    end: number,
    alpha: number,
    color: string
  ): void;
  wing(x: number, y: number, width: number, lift: number, alpha: number): void;
}
const { PI, cos, sin, min, max } = Math;
const cycle = PI * 2;
function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}
function lake(brush: Brush, light: boolean) {
  const next = randomStream(9281);
  const mist = Array.from({ length: 17 }, (_, i) => ({
    x: 980 + next() * 395,
    y: 415 + next() * 200,
    radius: 92 + next() * 124,
    phase: i * 1.73,
  }));
  const ripples = Array.from({ length: 165 }, () => {
    const z = next();
    return {
      z,
      x: 1020 + next() * 652,
      y: 665 + z * z * 267,
      length: 1 + next() * (5 + 13 * z),
      phase: next() * cycle,
    };
  });
  return (t: number) => {
    // Distant cloud banks travel more slowly than wisps near the water.
    for (const m of mist) {
      const a = m.phase + t * (m.y > 530 ? 0.23 : 0.14);
      brush.glow(
        m.x + 72 * sin(a),
        m.y + 10 * cos(a * 0.83),
        m.radius,
        20 + 14 * (0.5 + 0.5 * cos(a)),
        (0.073 + 0.045 * sin(a * 1.7)) * (light ? 1.65 : 1),
        "mist"
      );
    }
    for (let i = 0; i < 7; i++) {
      const x = 1060 + i * 47 + 55 * sin(t * 0.32 + i * 1.56);
      brush.glow(x, 636 + 8 * sin(t * 0.41 + i), 165, 12, 0.055 + 0.034 * cos(t * 0.6 + i), "mist");
    }
    // Two wave trains at different angles give short, broken glints instead of a scrolling texture.
    for (const r of ripples) {
      const v = t * (1.28 + r.z * 0.48) + r.phase;
      const slope = 0.53 * sin(r.x * 0.042 + r.y * 0.077 + v) + 0.47 * cos(r.y * 0.17 - v * 1.34);
      const alpha = (0.09 + 0.42 * Math.pow(Math.abs(slope), 3)) * (r.x < 1250 ? 0.37 : 0.78);
      const x = r.x + (2 + r.z * 6) * cos(v);
      const y = r.y + (0.85 + r.z * 2.4) * sin(v * 0.9);
      brush.oval(
        x,
        y,
        r.length * (1 + 0.36 * sin(v * 1.23)),
        0.29 + 0.47 * r.z,
        alpha,
        slope > 0 ? (light ? "#fffef0" : "#9cd8e7") : light ? "#507a89" : "#062b39"
      );
    }
    // Elliptical wave fronts expand from the oars, then fade back into the lake.
    for (let i = 0; i < 6; i++) {
      const stage = (t / 5.6 + i / 6) % 1,
        r = 3 + stage * 47;
      const x = i % 2 ? 1324 : 1390;
      brush.arc(x, 661, r, 0.11, 3.07, 0.6 * sin(PI * stage) ** 2, light ? "#628797" : "#c5ecf3");
    }
    const warmth = 0.68 + 0.18 * sin(2 * t) + 0.1 * cos(t * 3.7);
    brush.glow(1363, 651, 20, 16, 0.62 * warmth, "gold");
    brush.oval(1363, 651, 1.9, 1.6, warmth, "#fff6c5");
    for (let i = 0; i < 18; i++) {
      const a = i * 1.47 + 2.2 * t,
        k = i / 18;
      brush.oval(
        1362 + sin(a * 0.66) * (1 + 5 * k),
        665 + 4 * i + 1.2 * sin(a),
        1.6 + 5 * k + cos(a),
        0.58 + 0.32 * sin(a),
        (0.24 + 0.45 * (0.5 + 0.5 * sin(a))) * (1 - k) * warmth,
        light ? "#fff6cd" : "#ffce80"
      );
    }
    // Three birds glide through the gap in the ridge. Each alternates gliding and flapping.
    const f = (t + 3) % 26;
    if (f < 15) {
      for (let i = 0; i < 3; i++) {
        const p = (f - i * 0.57) / 13;
        if (p <= 0 || p >= 1) continue;
        const alpha = min(1, p * 6, (1 - p) * 5) * 0.78;
        const phase = t * 2.1 + i * 1.8;
        const stroke = sin(t * 10.7 + i) * (0.48 + 0.44 * cos(phase));
        brush.wing(
          1100 + p * 414,
          324 - 88 * sin(PI * p) - i * 14 + 6 * sin(p * 9 + i) + stroke * 1.3,
          7.1 - i * 1.1,
          1.2 + stroke * 5.5,
          alpha
        );
      }
    }
  };
}
const bulbs = [
  [1532, 448],
  [1537, 458],
  [1554, 464],
  [1574, 451],
  [1574, 501],
  [1552, 516],
  [1537, 527],
  [1521, 535],
  [1503, 541],
  [1490, 548],
  [1500, 560],
  [1516, 571],
  [1536, 580],
  [1558, 585],
  [1583, 581],
  [1607, 567],
  [1592, 638],
  [1552, 633],
  [1535, 646],
  [1524, 649],
  [1490, 655],
  [1472, 670],
  [1526, 690],
  [1562, 702],
  [1587, 700],
  [1605, 663],
];
function christmas(brush: Brush, light: boolean) {
  const next = randomStream(241223);
  const flakes = Array.from({ length: 248 }, (_, i) => {
    const depth = next() ** 2,
      near = i < 16;
    return {
      x: i % 4 ? next() * 1780 - 42 : 1310 + next() * 400,
      y: next() * 990,
      depth,
      near,
      phase: next() * cycle,
      speed: near ? 112 + next() * 38 : 22 + depth * 75,
      size: near ? 3 + next() * 3 : 0.72 + depth * 1.74,
    };
  });
  return (t: number) => {
    // Candlelight and the little lamps brighten in sequence along the branches.
    const flicker = 0.76 + 0.095 * sin(4.1 * t) + 0.064 * sin(9.7 * t) + 0.04 * cos(7.8 * t);
    brush.glow(1266, 797, 40, 51, (light ? 0.38 : 0.65) * flicker, "peach");
    brush.glow(1266, 798, 13, 19, flicker, "gold");
    brush.glow(1317, 824, 137, 25, (light ? 0.24 : 0.39) * flicker, "gold");
    for (let i = 0; i < bulbs.length; i++) {
      const [x, y] = bulbs[i],
        k = (0.5 + 0.5 * cos(t * 2.12 - i * 0.82)) ** 3;
      brush.glow(x, y, 13 + 5 * k, 13 + 5 * k, 0.14 + 0.7 * k, i % 3 ? "gold" : "peach");
      brush.oval(x, y, 1.3 + 1.2 * k, 1.6 + 1.2 * k, 0.5 + 0.5 * k, "#fff9d5");
    }
    const star = 0.5 + 0.5 * cos(t * 1.57);
    brush.glow(1542, 369, 76, 76, 0.15 + star * 0.32, "gold");
    brush.glow(1542, 369, 2 + star, 35 + star * 38, 0.75 * star ** 3, "ice");
    brush.glow(1542, 369, 24 + star * 32, 2 + star, 0.8 * star ** 3, "ice");
    for (let i = 0; i < 5; i++) {
      const a = ((t + i * 1.6) % 8) / 8;
      brush.glow(
        1383 + 18 * a + sin(t * 0.85 + a * 5) * 6,
        582 - 55 * a,
        5 + a * 12,
        10 + a * 14,
        0.18 * sin(a * PI),
        "mist"
      );
    }
    const breeze = sin(t * 0.88) * 9 + sin(t * 0.46) * 11;
    for (const f of flakes) {
      const y = ((f.y + f.speed * t) % 990) - 22;
      // Flutter and horizontal drag grow with proximity to the camera.
      const x =
        f.x +
        (6 + f.depth * 12) * sin(t * 1.13 + f.phase + y * 0.006) +
        breeze * (0.2 + f.depth) -
        y * 0.044;
      if (x < -8 || x > 1680 || y < -9 || y > 950) continue;
      const shimmer = 0.85 + 0.15 * cos(t * 2.45 + f.phase);
      const edge = min(1, max(0, (x - 1180) / 220));
      const a = shimmer * (0.5 + 0.5 * edge);
      if (f.near) {
        brush.glow(x, y, f.size * 1.42, f.size * 1.55, a * 0.68, "ice");
      } else {
        const r = f.size;
        if (light) brush.oval(x + 0.4, y + 0.65, r + 0.25, r + 0.26, 0.29 * a, "#71a1bc");
        brush.oval(
          x,
          y,
          r * 0.94,
          r * 1.08,
          a * (0.45 + 0.47 * f.depth),
          light ? "#ffffff" : "#e4f5ff"
        );
      }
    }
  };
}
export function createScene(kind: Scene, brush: Brush, light: boolean) {
  return kind === "snow" ? christmas(brush, light) : lake(brush, light);
}
