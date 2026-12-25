// Coordinates are relative to the point where the hind feet meet the snow.
// The paw follows a flake. The head leads it, with a slower follow-through on
// the cap and tail, so the body can stay balanced over the stationary haunches.
export function foxPose(t: number) {
  const { sin, cos, PI } = Math;
  const time = (t + 0.65) % 7.6;
  const ease = (n: number) => {
    const p = Math.max(0, Math.min(1, n));
    return p * p * (3 - 2 * p);
  };
  const interest = ease((time - 0.25) / 1.08) - ease((time - 3.6) / 1.6);
  const reach = ease((time - 0.74) / 1.26) - ease((time - 3.1) / 1.55);
  const sniff = Math.exp(-((time - 2.43) ** 2) / 0.21);
  const wave = sin((time - 2) * 6) * Math.exp(-((time - 2.3) ** 2) / 1.3);
  const breath = sin(t * 2.48) + 0.3 * sin(t * 3.6);
  const blink = Math.max(0, 1 - Math.abs(time - 2.73) * 6, 1 - Math.abs(time - 5.86) * 8);
  return {
    lean: interest * 4 + breath * 0.7,
    lift: interest * 4 + breath * 1.5,
    head: -0.06 - 0.36 * interest + 0.14 * sniff + 0.055 * sin(t * 2.45),
    paw: 0.57 - 1.38 * reach + 0.09 * sin(t * 3.12) + 0.18 * wave,
    wrist: -0.42 - 0.22 * reach - 0.22 * wave,
    eye: 1 - Math.max(blink, ease((time - 2.51) / 0.14) - ease((time - 3.1) / 0.34)),
    tail: 0.22 + 0.19 * sin(t * 2.52) + 0.12 * interest + 0.05 * cos(t * 4.45),
    tip: 0.1 + 0.29 * sin(t * 2.52 - 0.84) + 0.08 * sin(t * 4.45 - 0.8),
    ribbon: 6 * sin(t * 2.95) + 3.5 * sin(t * 4.5),
    puff: 4 * sin(t * 2.45 - 0.6) + wave * 3,
    flake: time < 2.55 ? time / 2.55 : null,
  };
}
export type FoxPaint = {
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(a: number): void;
  path(color: string, path: string): void;
  oval(color: string, x: number, y: number, rx: number, ry: number): void;
};
// Stops for the local brush. Gradients run across individual parts in their
// own joint coordinates, matching warm light from the tree to the right.
export const fur = {
  tail: [-64, -15, -51, 16, "#ffbc59", "#e86817", "#8d321d"],
  rust: [-25, -60, 14, -42, "#9c341b", "#ef771c", "#ffbc54"],
  thigh: [-26, -35, -6, 0, "#ff9a29", "#c45018", "#73281e"],
  cream: [-10, -65, 20, -36, "#ffc777", "#ffe2a4", "#fff5d6"],
  cheek: [-19, -17, 17, 7, "#ad411a", "#f07c21", "#ffbb4a"],
  muzzle: [-20, 12, 30, 0, "#f4a04f", "#ffe1a2", "#fff8de"],
  velvet: [-10, -40, 3, -14, "#ff5842", "#d52029", "#83142b"],
  wool: [-28, -22, 8, -28, "#c3a9a2", "#ffe6c5", "#fff5e1"],
  scarf: [0, -91, 4, -68, "#ff6948", "#d5202a", "#7d1222"],
  paw: [4, -5, 26, 0, "#ec751e", "#a43718", "#3d1b21"],
} as const;

export function drawFox(b: FoxPaint, t: number, day: boolean) {
  const p = foxPose(t),
    { path, oval } = b;
  const ink = "#361b21",
    snow = "#fff2d7";
  b.save();
  b.translate(1382, 798);
  oval(day ? "#623f4e27" : "#64312644", -12, 1, 48, 5.3);
  oval("#50221355", -6, 0.8, 30, 3.2);
  // Bushy tail, two pivots with the tip lagging the base.
  b.save();
  b.translate(-12, -10);
  b.rotate(p.tail);
  path("tail", "M3 -2 Q-24 -32 -48 -15 Q-61 2 -49 15 Q-24 17 3 5Z");
  b.translate(-35, -2);
  b.rotate(p.tip);
  path("tail", "M16 -9 Q-13 -33 -39 0 Q-30 31 6 12 Q14 9 16 -9");
  path(
    "cream",
    "M-5 -16 Q-28 -18 -40 0 L-37 -1 L-41 3 L-35 1 Q-34 14 -22 18 L-24 15 Q-15 22 -4 16 L-9 10 L-3 11 L-9 4 L0 4 L-8 -4 L-1 -4 L-10 -10 L-4 -10 L-11 -14Z"
  );
  path("#fff3d199", "M-32 -3 Q-24 -14 -10 -13 Q-28 -21 -38 0 L-26 -7Z");
  b.restore();
  // Back foot, reaching foreleg and shoulder.
  oval(ink, 20, -4, 9, 3.6);
  path("thigh", "M6 -42 Q32 -37 21 -8 L25 -5 L6 -6Z");
  b.save();
  b.translate(12 + p.lean, -60 - p.lift);
  b.rotate(p.paw);
  path("rust", "M-8 -8 Q12 -11 23 -4 L23 6 Q11 12 -7 10Z");
  b.translate(19, 1);
  b.rotate(p.wrist);
  path("paw", "M-4 -5 Q9 -9 21 -4 Q30 2 17 4 L1 7 Q-6 5 -4 -5");
  oval("#391a1c", 19, -1, 6, 4.2);
  oval("#ffcd90", 21, -4, 2, 0.9);
  b.restore();
  // The belly expands toward the chest. Keep both feet planted.
  const x = p.lean,
    y = -80 - p.lift;
  path(
    "rust",
    `M-21 -5 C-39 -23 -22 -45 ${x - 14} ${y} L${x + 16} ${y - 1} Q41 -32 10 -6 Q-2 0 -21 -5`
  );
  path(
    "cream",
    `M${x + 4} ${y} Q${x + 26} ${
      y - 4
    } 31 -49 L28 -52 L28 -41 L25 -45 Q25 -19 6 -12 Q12 -21 3 -33 L7 -31 Q0 -44 4 -50 L0 -48 Q6 -59 ${
      x + 4
    } ${y}`
  );
  path("thigh", "M-23 -3 Q-37 -23 -19 -32 Q4 -43 8 -21 Q7 -13 1 -8 L15 -5 L11 -2Z");
  path("#ffb35599", "M-26 -23 Q-21 -36 -5 -31 Q-18 -30 -22 -22 L-20 -28Z");
  oval(ink, 10, -3, 10, 3.5);
  oval("#a75836", 14, -4, 3, 0.85);
  // A knitted scarf streaming to leeward.
  b.save();
  b.translate(x - 9, y + 4);
  const f = p.ribbon;
  path("#95172a", `M0 -3 Q-9 15 -41 ${33 + f} L-47 ${24 + f} Q-24 13 -12 -4Z`);
  path(
    "velvet",
    `M0 -3 C-18 17 -38 ${-1 + f} -60 ${16 + f} L-55 ${28 + f} C-36 ${13 + f} -12 34 5 6Z`
  );
  for (let j = 0; j < 5; j++) {
    const a = 16 + j * 2.4 + f;
    path("#ef4236", `M${-59 + j} ${a} q-6 5 -13 ${3 + j} l2 2 q6 -1 12 ${-3 - j}Z`);
  }
  for (let j = 0; j < 6; j++)
    oval(snow, -52 + j * 5, 17 + f * (1 - j * 0.14) + 2 * Math.cos(j * 1.2), 1, 1);
  b.restore();
  // Polar cap, cheek ruff, eyelid and nose.
  b.save();
  b.translate(x, y - 2);
  b.rotate(p.head);
  b.translate(0, -20);
  path(
    "cheek",
    "M-24 4 Q-19 -24 5 -21 Q18 -19 19 -8 Q23 -3 35 -6 Q33 8 17 17 Q-3 28 -19 10 L-31 8Z"
  );
  path("muzzle", "M-27 8 Q-7 12 5 3 Q12 -3 22 0 L35 -6 Q35 10 13 18 L16 16 Q0 24 -16 15 L-11 15Z");
  path("#ad5128", "M-19 -15 Q-31 -24 -32 -27 Q-35 -6 -24 3 L-14 1Z");
  path("#ffb054", "M-29 -22 L-21 -13 L-25 -2 Q-32 -13 -29 -22");
  path(
    "velvet",
    `M16 -17 Q-6 -51 -47 ${-21 + p.puff} L-51 ${-12 + p.puff} Q-35 -25 -30 -10 L-23 -1Z`
  );
  path("#ff946a99", `M-44 ${-22 + p.puff} Q-20 -46 1 -30 Q-19 -35 -44 ${-22 + p.puff}`);
  oval("wool", -49, -15 + p.puff, 8.5, 9);
  for (let i = 0; i < 10; i++)
    oval(
      i < 5 ? "#dfbfaa" : snow,
      -49 + Math.cos(i * 0.628) * 7,
      -15 + p.puff + Math.sin(i * 0.628) * 7,
      2.2,
      2.2
    );
  path("wool", "M-24 4 Q-34 -3 -15 -20 Q2 -34 15 -24 Q21 -18 16 -14 Q-1 -21 -20 4Z");
  for (let j = 0; j < 10; j++) {
    const k = j / 9;
    oval(j % 2 ? "#f5dfc7" : snow, -23 + 37 * k, 1 - 22 * k - 6 * Math.sin(k * 3.14), 3.1, 3.8);
  }
  oval(ink, 34, -5, 3, 2.65);
  oval("#fff0c1", 34, -6, 1, 0.63);
  if (p.eye > 0.14) {
    oval(ink, 10, -4, 3.15, 4.5 * p.eye);
    oval("#fffefa", 11, -4 - p.eye * 2, 1.05, 1.05 * p.eye);
  } else path(ink, "M5 -3 Q9 -10 15 -5 Q10 -7 5 -1Z");
  path("#72302a", "M16 5 Q22 9 30 3 Q23 12 16 5Z");
  oval("#ea674688", 1, 3, 4.5, 2);
  b.restore();
  // Collar with small woven snowflakes.
  b.save();
  b.translate(x, -p.lift);
  path(
    "scarf",
    "M-20 -86 Q-17 -89 -10 -87 Q5 -84 18 -91 Q26 -94 27 -77 Q14 -68 -15 -69 Q-24 -71 -20 -86"
  );
  for (let i = -1; i < 2; i++) {
    b.save();
    b.translate(3 + i * 15, -79 - 2 * i);
    for (let j = 0; j < 3; j++) {
      b.rotate(Math.PI / 3);
      oval(snow, 0, 0, 0.72, i ? 3.2 : 5);
    }
    b.restore();
  }
  b.restore();
  if (p.flake !== null) {
    const u = p.flake;
    const x = 50 + Math.sin(3 * Math.PI * u) * 9,
      y = -224 + 126 * u;
    oval("#a2d3fe55", x, y, 6, 6);
    oval("#ffffff", x, y, 2.6, 2.6);
  }
  b.restore();
}
