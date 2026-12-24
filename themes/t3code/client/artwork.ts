import type { Mark } from "../shared/projectIcons";
import type { ProjectSymbol } from "./symbols";

// The silhouettes use a 24-unit grid. Each has its own material colors, or
// takes one of the user's five tints without changing the stored symbol ID.
type Paint = "base" | "shadow" | "light" | "accent" | "white" | "ink";
type Palette = Record<Paint, string>;
function palette(base: string, shadow: string, light: string, accent: string): Palette {
  return { base, shadow, light, accent, white: "#ffffff", ink: "#202443" };
}
const colors = {
  ocean: palette("#468aff", "#3154ce", "#97daff", "#4ee1ce"),
  iris: palette("#9170f6", "#6545ca", "#d1bcff", "#ff9dba"),
  mint: palette("#24bc91", "#078268", "#85f0cd", "#d1ed70"),
  lagoon: palette("#19b5d5", "#0b759f", "#8ae9f6", "#5477eb"),
  peach: palette("#ff8258", "#d9483e", "#ffcb9d", "#ffda58"),
  rose: palette("#f35885", "#bf306a", "#ffc1d4", "#ffc45c"),
  coral: palette("#ff6864", "#c93945", "#ffb8b0", "#ff9183"),
  gold: palette("#ffb634", "#dc7417", "#ffe399", "#ff8057"),
  slate: palette("#818fae", "#48567c", "#cbd7ed", "#56dcbd"),
};
type Hue = keyof typeof colors;
const tints: Record<Mark["color"], Hue> = {
  accent: "ocean",
  statusSuccess: "mint",
  statusWarning: "gold",
  statusDanger: "coral",
  foreground: "slate",
};

function path(d: string, fill: Paint = "base") {
  return `<path d="${d}" fill="@${fill}"/>`;
}
function line(d: string, stroke: Paint = "white", width = 2) {
  return `<path d="${d}" fill="none" stroke="@${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
function dot(cx: number, cy: number, r: number, fill: Paint = "base") {
  return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="@${fill}"/>`;
}
function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  rx: number,
  fill: Paint = "base",
) {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${rx}" fill="@${fill}"/>`;
}
function draw(hue: Hue, ...layers: string[]) {
  return { hue, layers: layers.join("") };
}

const page = path("M4 5Q4 2 7 2H14L20 8V19Q20 22 17 22H7Q4 22 4 19Z");
const fold = path("M14 2V6Q14 8 16 8H20Z", "light");
const nib = path("M3 21L5 12L14 3Q16 1 18 3L21 6Q23 8 21 10L12 19Z");
const head = rect(3, 6, 18, 15, 5);
const face = rect(5, 9, 14, 9, 4, "ink");
const eyes = dot(9, 13.5, 1.5, "light") + dot(15, 13.5, 1.5, "light");

// Only fixed strings and numbers from this catalog enter the SVG document.
const drawings: Record<ProjectSymbol, ReturnType<typeof draw>> = {
  Folder: draw(
    "gold",
    path("M1 7Q1 4 4 4H9L12 7H20Q23 7 23 10V17Q23 20 20 20H4Q1 20 1 17Z", "shadow"),
    rect(3, 8, 18, 7, 1.5, "light"),
    path("M1 10H23V17Q23 21 19 21H5Q1 21 1 17Z"),
  ),
  CodeXml: draw(
    "lagoon",
    line("M7 6L2 12L7 18M17 6L22 12L17 18", "base", 3.3),
    line("M14 3L10 21", "accent", 2.8),
  ),
  Blocks: draw(
    "ocean",
    rect(2, 3, 9, 9, 2.5, "light"),
    rect(2, 13, 9, 9, 2.5),
    rect(12, 13, 9, 9, 2.5, "shadow"),
    path(
      "M13 5L16 2Q17.5 .5 19 2L22 5Q23.5 6.5 22 8L19 11Q17.5 12.5 16 11L13 8Q11.5 6.5 13 5",
      "accent",
    ),
  ),
  Globe: draw(
    "ocean",
    dot(12, 12, 10.5),
    path(
      "M2 9Q3 3 10 2L13 5L9 8L8 12L4 11ZM21 7Q24 15 17 20L14 15L15 11L19 10ZM5 15L10 14L13 18L10 22Q7 22 5 15",
      "accent",
    ),
  ),
  Terminal: draw(
    "slate",
    rect(1, 3, 22, 18, 4, "shadow"),
    rect(1, 3, 22, 6, 3),
    rect(1, 6, 22, 3, 0),
    dot(4.5, 6, 1, "white"),
    dot(8, 6, 1, "light"),
    line("M6 12L9 15L6 18"),
    line("M12 18H17", "accent"),
  ),
  Rocket: draw(
    "peach",
    path("M4 14L1 11L6 7L13 8L17 18L13 23L10 20Z", "shadow"),
    path("M5 14Q10 2 22 2Q22 14 10 19Z"),
    path("M14 4Q18 2 22 2Q22 6 20 10Z", "light"),
    dot(14, 10, 2.5, "white"),
    path("M5 16Q2 17 1 23Q7 22 8 19Z", "accent"),
  ),
  BookOpen: draw(
    "iris",
    path("M1 5Q6 3 12 6Q18 3 23 5V21Q17 19 12 22Q7 19 1 21Z", "shadow"),
    path("M3 3Q8 2 12 5V19Q8 16 3 17Z", "light"),
    path("M21 3Q16 2 12 5V19Q16 16 21 17Z"),
    path("M16 4L19 3V11L17.5 10L16 12Z", "accent"),
  ),
  Database: draw(
    "lagoon",
    rect(3, 4, 18, 18, 5, "shadow"),
    rect(3, 4, 18, 13, 4),
    line("M4 11Q12 15 20 11", "light", 1.6),
    path("M3 6C3 .4 21 .4 21 6S3 11.6 3 6", "light"),
  ),
  Leaf: draw(
    "mint",
    path("M5 19C-3 5 12 4 21 2C23 15 18 24 5 19"),
    path("M5 19L21 2C17 11 13 18 5 19", "accent"),
    line("M3 22L15 10", "shadow", 2.4),
  ),
  Heart: draw(
    "rose",
    path("M12 22C9 19 1 14 1 8Q1 2 7 2Q10 2 12 5Q14 2 17 2Q23 2 23 8C23 14 15 19 12 22"),
    path("M12 22Q23 13 23 8Q21 14 8 19Z", "shadow"),
    line("M5 9Q5 6 8 6", "light", 2.6),
  ),
  Star: draw(
    "gold",
    path(
      "M11 2Q12 0 13 2L16 8L22 9Q24 9 22 11L18 15L19 21Q19 23 17 22L12 19L7 22Q5 23 5 21L6 15L2 11Q0 9 2 9L8 8Z",
    ),
    path("M12 3L12 13L3 10L9 9Z", "light"),
    path("M12 13L18 15L19 22L12 19Z", "shadow"),
  ),
  Lightbulb: draw(
    "gold",
    path("M8 17C8 14 4 13 4 9A8 8 0 1 1 20 9C20 13 16 14 16 17Z"),
    line("M9 9L12 12L15 9M12 12V17", "light"),
    rect(8, 18, 8, 4, 2, "shadow"),
  ),
  Zap: draw(
    "gold",
    path("M13 1H20L14 10H22L8 23L10 14H2Z"),
    path("M2 14L13 1H17L11 11Z", "light"),
    path("M8 23L12 14L22 10Z", "shadow"),
  ),
  Flame: draw(
    "peach",
    path("M9 1Q16 4 16 10L20 6Q27 20 13 23C2 23 0 15 5 9L7 12Q11 8 9 1"),
    path("M12 11Q5 20 12 23Q20 21 12 11", "accent"),
  ),
  Box: draw(
    "iris",
    path("M2 6L12 1L22 6V18L12 23L2 18Z"),
    path("M2 6L12 1L22 6L12 11Z", "light"),
    path("M22 6L12 11V23L22 18Z", "shadow"),
    path("M6 4L9 2.5L19 7.5V13L16 14V9Z", "accent"),
  ),
  House: draw(
    "peach",
    rect(4, 9, 16, 13, 2.5),
    path("M1 10L10 2Q12 0 14 2L23 10L21 13L12 6L3 13Z", "shadow"),
    path("M5 11L12 5L19 11Z"),
    path("M9 22V16A3 3 0 0 1 15 16V22Z", "light"),
  ),
  Briefcase: draw(
    "ocean",
    line("M8 8V4Q8 3 10 3H14Q16 3 16 4V8", "shadow", 2.6),
    rect(1, 6, 22, 15, 3, "shadow"),
    path("M1 10V9Q1 6 4 6H20Q23 6 23 9V10Q12 17 1 10"),
    rect(10, 11, 4, 5, 1.5, "light"),
  ),
  Layers: draw(
    "iris",
    path("M1 17L12 12L23 17L12 23Z", "shadow"),
    path("M1 12L12 7L23 12L12 18Z"),
    path("M1 7L12 1L23 7L12 13Z", "light"),
  ),
  Bot: draw(
    "iris",
    line("M12 7V3M2 12V15M22 12V15", "shadow", 3),
    dot(12, 3, 2, "accent"),
    head,
    face,
    eyes,
  ),
  Brain: draw(
    "rose",
    path(
      "M11 4C9 0 3 2 4 7Q0 9 3 14Q0 19 6 20Q10 24 11 20ZM13 4C15 0 21 2 20 7Q24 9 21 14Q24 19 18 20Q14 24 13 20Z",
    ),
    line("M4 7Q8 7 8 10M16 14Q16 17 20 17M7 17L10 14M15 9L19 7", "light"),
  ),
  Cpu: draw(
    "lagoon",
    line("M2 8H22M2 12H22M2 16H22M8 2V22M12 2V22M16 2V22", "shadow", 2.4),
    rect(4, 4, 16, 16, 3),
    rect(7, 7, 10, 10, 2, "light"),
    rect(9, 9, 6, 6, 1, "shadow"),
  ),
  Server: draw(
    "slate",
    rect(2, 2, 20, 9, 3),
    rect(2, 13, 20, 9, 3, "shadow"),
    dot(6.5, 6.5, 1.6, "accent"),
    dot(6.5, 17.5, 1.6, "accent"),
    line("M13 6.5H18M13 17.5H18", "light"),
  ),
  Cloud: draw(
    "ocean",
    path("M6 20C-1 20 0 10 5 10C5 1 18 1 19 10C25 10 25 20 18 20Z"),
    path("M6 20C-1 20 0 10 6 10C12 10 10 17 16 20Z", "light"),
  ),
  Network: draw(
    "iris",
    line("M5 18V12H19V18M12 5V12", "shadow", 2.5),
    rect(8, 1, 8, 8, 2),
    rect(1, 15, 8, 7, 2, "accent"),
    rect(15, 15, 8, 7, 2, "light"),
  ),
  HardDrive: draw(
    "slate",
    path("M1 14L5 4H19L23 14V18H1Z"),
    rect(1, 12, 22, 9, 3, "shadow"),
    dot(6, 16.5, 1.8, "accent"),
    line("M12 16.5H19", "light"),
  ),
  Monitor: draw(
    "ocean",
    path("M9 16H15L16 20H19V22H5V20H8Z", "shadow"),
    rect(1, 3, 22, 15, 3),
    path("M4 6H19L4 15Z", "light"),
  ),
  Smartphone: draw(
    "rose",
    rect(5, 1, 14, 22, 3, "shadow"),
    rect(7, 3, 10, 17, 2),
    rect(10, 3, 4, 2, 1, "shadow"),
    line("M11 20H13", "white", 1.5),
  ),
  Laptop: draw(
    "iris",
    rect(3, 4, 18, 15, 2.5, "shadow"),
    rect(5, 6, 14, 10, 1, "light"),
    path("M1 17H23Q23 21 19 21H5Q1 21 1 17"),
  ),
  Webhook: draw(
    "mint",
    line("M7 17L12 7M12 7L17 17M7 17H17", "shadow", 3),
    dot(12, 6, 5),
    dot(6, 17, 5, "accent"),
    dot(18, 17, 5),
    dot(12, 6, 2, "white"),
    dot(18, 17, 2, "white"),
    dot(6, 17, 2, "shadow"),
  ),
  GitBranch: draw(
    "peach",
    line("M6 5V18M6 18C6 10 18 16 18 6", "base", 3),
    dot(6, 5, 4, "shadow"),
    dot(6, 19, 4),
    dot(18, 6, 4, "accent"),
  ),
  GitPullRequest: draw(
    "iris",
    line("M5 5V19M19 18V9Q19 6 16 6H13", "base", 3),
    path("M9 6L15 1V11Z", "shadow"),
    dot(5, 5, 3.5),
    dot(5, 19, 3.5, "shadow"),
    dot(19, 19, 3.5, "accent"),
  ),
  Bug: draw(
    "rose",
    line("M3 7L21 19M2 13H22M3 19L21 7M9 2L12 6L15 2", "shadow", 2.5),
    dot(12, 8, 6, "shadow"),
    rect(5, 8, 14, 14, 7),
    line("M12 10V21", "light"),
    dot(8.5, 14, 1.4, "shadow"),
    dot(15.5, 14, 1.4, "shadow"),
  ),
  Braces: draw(
    "gold",
    line("M9 3Q6 3 6 6V9Q6 12 3 12Q6 12 6 15V18Q6 21 9 21", "base", 3),
    line("M15 3Q18 3 18 6V9Q18 12 21 12Q18 12 18 15V18Q18 21 15 21", "shadow", 3),
  ),
  FileCode: draw("ocean", page, fold, line("M10 11L7 14L10 17M14 11L17 14L14 17")),
  ShieldCheck: draw(
    "mint",
    path("M12 1Q16 4 22 5Q22 19 12 23Q2 19 2 5Q8 4 12 1"),
    path("M12 1V23Q22 19 22 5Q16 4 12 1", "shadow"),
    line("M7 12L11 16L17 9", "white", 2.6),
  ),
  Container: draw(
    "lagoon",
    rect(2, 5, 20, 14, 2),
    path("M2 5L6 2H22V19L18 22H2Z", "shadow"),
    rect(1, 5, 18, 17, 2),
    line("M6 9V18M10 9V18M14 9V18", "light"),
  ),
  Wrench: draw(
    "slate",
    path("M22 6Q24 15 15 15L8 22Q1 25 2 17L10 10Q9 1 18 2L14 6L18 10Z"),
    dot(6, 19, 1.6, "white"),
    path("M18 10L22 6Q24 15 15 15Z", "shadow"),
  ),
  Settings: draw(
    "iris",
    path(
      "M10 1H14L15 4L18 5L21 5L23 9L20 12L23 15L21 19L17 19L15 20L14 23H10L9 20L7 19H3L1 15L4 12L1 9L3 5H6L9 4Z",
    ),
    dot(12, 12, 6, "shadow"),
    dot(12, 12, 3.5, "light"),
  ),
  Hammer: draw(
    "gold",
    line("M4 20L16 8", "shadow", 5),
    path("M4 5Q11 -1 18 6L23 11L17 17L11 11L12 9Q10 6 4 5"),
    line("M17 15L21 11", "light", 2.5),
  ),
  Puzzle: draw(
    "mint",
    path(
      "M2 9Q2 6 5 6H8C5 0 17 0 14 6H19V11C25 8 25 20 19 17V22H14C16 16 6 16 8 22H2V17C8 19 8 9 2 11Z",
    ),
    path("M19 6V11C25 8 25 20 19 17V22H14Q16 17 11 17Z", "shadow"),
  ),
  Workflow: draw(
    "ocean",
    line("M6 6H15Q19 6 19 10V18M6 6V18", "shadow", 2.6),
    rect(1, 1, 10, 10, 3),
    rect(2, 14, 8, 8, 4, "accent"),
    rect(14, 14, 9, 9, 3),
  ),
  FlaskConical: draw(
    "lagoon",
    path("M8 3H16V10L22 19Q23 22 20 22H4Q1 22 2 19L8 10Z", "light"),
    path("M6 13Q9 11 12 13T18 13L22 19Q23 22 20 22H4Q1 22 2 19Z"),
    rect(6, 1, 12, 3, 1.5, "shadow"),
    dot(9, 17, 1.5, "white"),
    dot(14, 19, 1, "light"),
  ),
  Microscope: draw(
    "iris",
    line("M11 5A7 7 0 1 1 6 17M4 21H20", "shadow", 3),
    path("M10 1L16 4L10 15L4 12Z"),
    line("M6 14H3", "accent", 2.6),
    dot(14, 8, 2, "light"),
  ),
  Search: draw(
    "ocean",
    line("M15 15L21 21", "shadow", 4),
    dot(10, 10, 9),
    dot(10, 10, 6, "light"),
    line("M7 10Q7 7 10 7"),
  ),
  KeyRound: draw(
    "gold",
    path("M2 22V16L10 8L16 14L14 17H11V20H8V22Z", "shadow"),
    dot(15.5, 8.5, 7.5),
    dot(17, 7, 2.6, "light"),
  ),
  Lock: draw(
    "peach",
    line("M6 12V8A6 6 0 0 1 18 8V12", "shadow", 3),
    rect(3, 9, 18, 13, 3),
    dot(12, 14, 2, "white"),
    line("M12 14V18"),
  ),
  Wifi: draw(
    "mint",
    line("M2 8Q12 -1 22 8", "shadow", 3.5),
    line("M6 13Q12 7 18 13", "base", 3.5),
    dot(12, 18.5, 3),
  ),
  Cable: draw(
    "lagoon",
    line("M6 6V16A6 6 0 0 0 18 16V8", "shadow", 3),
    rect(2, 4, 8, 8, 2),
    rect(14, 4, 8, 8, 2),
    rect(4, 1, 4, 4, 1, "light"),
    rect(16, 1, 4, 4, 1, "light"),
  ),
  ScanLine: draw(
    "rose",
    line("M3 8V4H8M16 4H21V8M3 16V20H8M16 20H21V16", "base", 2.8),
    line("M2 12H22", "accent", 3),
  ),
  Compass: draw(
    "ocean",
    dot(12, 12, 11),
    dot(12, 12, 8, "shadow"),
    path("M18 6L14 14L6 18L10 10Z", "white"),
    path("M18 6L14 14L10 10Z", "accent"),
  ),
  Calculator: draw(
    "slate",
    rect(3, 1, 18, 22, 3, "shadow"),
    rect(6, 4, 12, 5, 1, "light"),
    line("M7 13H8M12 13H13M7 18H8M12 18H13", "white", 2.5),
    rect(16, 12, 2.5, 7, 1, "accent"),
  ),
  Languages: draw(
    "iris",
    rect(1, 2, 15, 15, 4),
    line("M4 7H13M8 5V7M11 7Q10 11 5 14M6 9L11 13", "white", 1.6),
    rect(10, 9, 13, 13, 3, "shadow"),
    line("M13 19L16.5 12L20 19M14 17H19", "white", 1.7),
  ),
  Gauge: draw(
    "mint",
    path("M2 19A11 11 0 1 1 22 19Z"),
    path("M6 19A7.5 7.5 0 1 1 18 19Z", "shadow"),
    line("M12 15L17 8", "accent", 2.5),
    dot(12, 15, 2.5, "white"),
  ),
  Timer: draw(
    "peach",
    rect(8, 1, 8, 3, 1, "shadow"),
    line("M18 8L21 5M12 3V6", "shadow", 3),
    dot(12, 13.5, 9.5),
    path("M12 7A6.5 6.5 0 0 1 18.5 13.5H12Z", "light"),
    line("M12 13.5L8 10"),
  ),
  Palette: draw(
    "iris",
    path("M12 1C24 1 26 16 18 15Q12 14 14 19C16 26 1 23 1 12Q1 1 12 1"),
    dot(6, 12, 2, "light"),
    dot(10, 6, 2, "accent"),
    dot(17, 8, 2, "white"),
    dot(8, 18, 1.5, "shadow"),
  ),
  PenTool: draw(
    "ocean",
    path("M1 23L5 5L15 3L21 9L19 19Z"),
    path("M1 23L12 12L19 19Z", "shadow"),
    line("M3 21L10 14"),
    dot(10, 14, 2.5, "light"),
    path("M12 4L16 0L24 8L20 12Z", "accent"),
  ),
  Pencil: draw(
    "gold",
    nib,
    path("M14 3Q16 1 18 3L21 6Q23 8 21 10L18 13L11 6Z", "accent"),
    path("M3 21L5 12L12 19Z", "light"),
    path("M3 21L4 16L8 20Z", "shadow"),
    line("M9 13L13 9", "light"),
  ),
  NotebookPen: draw(
    "mint",
    rect(3, 2, 18, 20, 3),
    path("M6 2H9V22H6Z", "shadow"),
    line("M2 7H6M2 12H6M2 17H6", "light", 2.4),
    path("M13 2H17V12L15 10L13 12Z", "accent"),
  ),
  Feather: draw(
    "iris",
    path("M4 19Q2 6 15 2Q19 1 23 2Q22 9 18 13L13 14L16 16Q11 20 4 19"),
    path("M4 19Q2 6 15 2L22 2Z", "light"),
    line("M2 22L15 9", "shadow", 2.4),
  ),
  Image: draw(
    "lagoon",
    rect(1, 3, 22, 18, 3, "light"),
    dot(7, 8.5, 2.8, "white"),
    path("M1 17L7 12L17 21H5Q1 21 1 17"),
    path("M6 21L17 9L23 16V18Q23 21 20 21Z", "shadow"),
  ),
  Camera: draw(
    "slate",
    path("M8 3H16L18 6H20Q23 6 23 9V18Q23 21 20 21H4Q1 21 1 18V9Q1 6 4 6H6Z"),
    dot(12, 13, 6, "shadow"),
    dot(12, 13, 3.5, "accent"),
    dot(11, 12, 1.4, "white"),
    dot(19.5, 9, 1.2, "light"),
  ),
  Video: draw(
    "rose",
    rect(1, 4, 15, 16, 4),
    path("M17 9L23 5V19L17 15Z", "shadow"),
    dot(5.5, 8.5, 1.5, "light"),
  ),
  Clapperboard: draw(
    "slate",
    rect(2, 7, 20, 15, 3, "shadow"),
    path("M1 5L21 1L22 6L2 10Z"),
    line("M6 5L9 8M13 4L16 7", "white", 2.6),
    path("M10 11L17 15L10 19Z", "accent"),
  ),
  Music: draw(
    "rose",
    path("M7 5L21 1V17H18V7L10 9V19H7Z"),
    path("M7 5L21 1V5L7 9Z", "light"),
    dot(6, 18, 4, "shadow"),
    dot(17, 16, 4),
  ),
  Headphones: draw(
    "iris",
    line("M3 15V12A9 9 0 0 1 21 12V15", "shadow", 3),
    rect(1, 11, 8, 11, 3),
    rect(15, 11, 8, 11, 3),
    line("M6 14V19M18 14V19", "light"),
  ),
  Mic: draw(
    "peach",
    line("M4 10A8 8 0 0 0 20 10M12 18V22M8 22H16", "shadow", 2.3),
    rect(7, 1, 10, 14, 5),
    line("M8 6H11M8 10H11", "light", 1.7),
  ),
  AudioLines: draw(
    "lagoon",
    line("M2 10V14M22 10V14M12 6V18", "shadow", 3),
    line("M7 3V21M17 4V20", "base", 3),
  ),
  Gamepad2: draw(
    "iris",
    path("M1 15Q2 3 8 5Q12 6 16 5Q22 3 23 15C25 23 18 21 15 17H9C6 21 -1 23 1 15"),
    line("M5 11H10M7.5 8.5V13.5"),
    dot(15, 12, 1.6, "accent"),
    dot(18.5, 9, 1.6, "light"),
  ),
  Dices: draw(
    "peach",
    rect(8, 1, 15, 15, 4, "shadow"),
    dot(18.5, 5, 1.6, "white"),
    rect(1, 7, 16, 16, 4),
    dot(5, 11, 1.6, "white"),
    dot(9, 15, 1.6, "white"),
    dot(13, 19, 1.6, "white"),
  ),
  Brush: draw(
    "rose",
    path("M2 22Q4 20 4 17Q4 12 10 13Q15 19 9 21Z", "accent"),
    path("M7 13L17 2C21 -1 25 3 22 7L12 18Z"),
    path("M7 13L10 10L15 15L12 18Z", "shadow"),
  ),
  Sparkles: draw(
    "iris",
    path("M10 2Q11 11 20 13Q11 14 10 23Q8 14 0 13Q8 11 10 2"),
    path("M19 0Q19 4 24 5Q19 6 19 10Q18 6 14 5Q18 4 19 0", "accent"),
    dot(19.5, 19, 2.3, "light"),
  ),
  Shapes: draw(
    "mint",
    path("M12 1L19 11H5Z", "accent"),
    dot(6, 17.5, 5),
    rect(13, 13, 10, 9, 2, "shadow"),
  ),
  FileText: draw("ocean", page, fold, line("M8 11H16M8 15H14", "white", 1.8)),
  Files: draw(
    "iris",
    rect(2, 6, 15, 17, 3, "shadow"),
    rect(7, 1, 15, 18, 3),
    line("M11 7H18M11 11H16", "light"),
  ),
  ClipboardList: draw(
    "gold",
    rect(4, 4, 16, 19, 3),
    rect(7, 1, 10, 6, 2, "shadow"),
    line("M8 11H16M8 15H16M8 19H12", "white", 1.8),
  ),
  ListChecks: draw(
    "mint",
    line("M2 6L5 9L10 3M2 16L5 19L10 13", "base", 3),
    line("M14 7H22M14 17H22", "shadow", 3),
  ),
  Calendar: draw(
    "rose",
    rect(2, 4, 20, 18, 3, "light"),
    path("M2 10V7Q2 4 5 4H19Q22 4 22 7V10Z"),
    line("M7 2V6M17 2V6", "shadow", 2.5),
    path("M9 13H16L12 20H9L12 15H9Z", "shadow"),
  ),
  Clock: draw(
    "ocean",
    dot(12, 12, 10.5),
    path("M12 1.5A10.5 10.5 0 0 1 22.5 12H12Z", "light"),
    line("M12 6V12L16 15", "white", 2.5),
  ),
  ChartColumn: draw(
    "lagoon",
    rect(2, 12, 5, 10, 1.5, "light"),
    rect(9, 6, 5, 16, 1.5),
    rect(16, 2, 5, 20, 1.5, "shadow"),
  ),
  ChartPie: draw(
    "iris",
    path("M10 2A10 10 0 1 0 22 14H10Z"),
    path("M12 1A11 11 0 0 1 23 12H12Z", "accent"),
    path("M10 14L4 20Q8 24 16 21Z", "shadow"),
  ),
  TrendingUp: draw(
    "mint",
    line("M2 18L9 11L13 15L21 6", "base", 3.3),
    path("M13 4H23V14Z", "shadow"),
  ),
  Presentation: draw(
    "peach",
    line("M6 22L12 15L18 22", "shadow", 2.7),
    rect(2, 3, 20, 15, 2),
    rect(1, 2, 22, 3, 1.5, "shadow"),
    line("M6 13L10 9L13 12L18 8"),
  ),
  Users: draw(
    "lagoon",
    dot(17, 7, 4, "shadow"),
    path("M10 20Q10 12 17 12Q24 12 24 20Z", "shadow"),
    dot(9, 6.5, 5, "light"),
    path("M0 21Q0 12 9 12Q18 12 18 21Z"),
  ),
  MessageCircle: draw(
    "mint",
    path("M2 22L3 16C-2 9 4 2 12 2C26 2 27 20 12 20Q10 20 8 19Z"),
    dot(7.5, 11, 1.5, "white"),
    dot(12, 11, 1.5, "white"),
    dot(16.5, 11, 1.5, "white"),
  ),
  Mail: draw(
    "ocean",
    rect(1, 4, 22, 16, 3),
    path("M2 19L12 11L22 19Q21 20 20 20H4Q2 20 2 19", "shadow"),
    path("M1 6Q2 4 4 4H20Q22 4 23 6L12 14Z", "light"),
  ),
  Send: draw(
    "lagoon",
    path("M1 10L23 1L17 23L10 15L5 13Z"),
    path("M1 10L23 1L10 15Z", "light"),
    path("M10 15L10 21L14 18Z", "shadow"),
  ),
  Bookmark: draw(
    "rose",
    path("M5 5Q5 2 8 2H16Q19 2 19 5V23L12 18L5 23Z"),
    path("M12 2H16Q19 2 19 5V23L12 18Z", "shadow"),
    line("M9 7H15", "light"),
  ),
  GraduationCap: draw(
    "iris",
    path("M5 10V18Q12 24 19 18V10Z", "shadow"),
    path("M0 8L12 2L24 8L12 14Z"),
    line("M12 8L21 12V18", "accent"),
  ),
  Wallet: draw(
    "gold",
    path("M2 8Q2 6 5 5L18 1V14H2Z", "shadow"),
    rect(2, 7, 20, 15, 3),
    rect(13, 11, 10, 7, 2, "shadow"),
    dot(17, 14.5, 1.5, "light"),
  ),
  ShoppingCart: draw(
    "peach",
    path("M4 6H23L20 16H7Z"),
    line("M2 3H5L8 16H19", "shadow", 2.5),
    dot(9, 20, 2.2, "shadow"),
    dot(18, 20, 2.2, "shadow"),
    line("M11 10H18", "light"),
  ),
  Sun: draw(
    "gold",
    line("M12 2V4M12 20V22M2 12H4M20 12H22M5 5L6 6M18 18L19 19M5 19L6 18M18 6L19 5", "shadow", 2.4),
    dot(12, 12, 6),
  ),
  Moon: draw(
    "iris",
    path("M11 1A11 11 0 1 0 23 15A10 10 0 0 1 11 1"),
    path("M17 2Q17 6 22 7Q17 7 17 12Q16 7 12 7Q16 6 17 2", "accent"),
  ),
  Rainbow: draw(
    "rose",
    line("M2 17A10 10 0 0 1 22 17", "base", 3.5),
    line("M5 17A7 7 0 0 1 19 17", "accent", 3),
    line("M8 17A4 4 0 1 1 16 17", "shadow", 3),
  ),
  Mountain: draw(
    "ocean",
    dot(17, 6, 4, "accent"),
    path("M0 21L10 3L21 21Z"),
    path("M10 3L5 12L10 10L15 12Z", "light"),
    path("M10 21L17 11L24 21Z", "shadow"),
  ),
  Trees: draw(
    "mint",
    path("M15 1L22 11H19L24 19H6L11 11H8Z", "shadow"),
    rect(13, 17, 4, 6, 1, "shadow"),
    rect(6, 16, 4, 7, 1, "shadow"),
    path("M8 3L15 13H12L17 20H0L5 13H2Z"),
  ),
  Flower2: draw(
    "rose",
    path("M12 7C12 -2 23 2 18 9C27 9 23 20 16 16C20 24 8 26 9 17C2 23 -3 12 6 11C-2 6 9 -1 12 7"),
    dot(12, 12, 4, "accent"),
  ),
  Waves: draw(
    "lagoon",
    line("M2 7Q5 4 9 7T16 7T22 7", "light", 3),
    line("M2 13Q5 10 9 13T16 13T22 13", "base", 3),
    line("M2 19Q5 16 9 19T16 19T22 19", "shadow", 3),
  ),
  Cat: draw(
    "gold",
    path("M2 3L9 7H15L22 3V15C22 24 2 24 2 15Z"),
    dot(7.5, 13, 1.5, "ink"),
    dot(16.5, 13, 1.5, "ink"),
    path("M10 16H14L12 19Z", "shadow"),
  ),
  Dog: draw(
    "peach",
    rect(4, 4, 16, 18, 7),
    path("M9 4Q2 2 1 11Q1 17 6 14ZM15 4Q22 2 23 11Q23 17 18 14Z", "shadow"),
    dot(9, 12, 1.4, "ink"),
    dot(15, 12, 1.4, "ink"),
    dot(12, 17.5, 3.6, "light"),
    dot(12, 16, 1.8, "ink"),
  ),
  Bird: draw(
    "lagoon",
    path("M0 21Q8 15 11 7C14 -1 24 3 21 12Q19 22 0 21"),
    path("M13 14Q3 18 1 6Z", "shadow"),
    path("M19 8L24 10L20 12Z", "light"),
    dot(16, 7, 1.4, "ink"),
  ),
  Fish: draw(
    "ocean",
    path("M2 12Q9 2 18 10L23 6V18L18 14Q9 22 2 12"),
    path("M9 7L16 3V9ZM9 17L16 21V15Z", "accent"),
    dot(8, 11, 1.5, "white"),
  ),
  Rabbit: draw(
    "rose",
    path("M8 12C-2 -3 11 -3 12 11C13 -3 26 -3 16 12Z"),
    rect(4, 9, 16, 14, 7, "light"),
    dot(9, 15, 1.4, "ink"),
    dot(15, 15, 1.4, "ink"),
    dot(12, 18, 1.5, "shadow"),
  ),
  Coffee: draw(
    "gold",
    line("M16 10H19A3.5 3.5 0 0 1 19 17H16", "shadow", 2.6),
    path("M2 8H18V15C18 25 2 25 2 15Z"),
    line("M6 5L7 2M12 5L13 2", "shadow", 2.4),
    line("M5 12V15", "light"),
  ),
  Pizza: draw(
    "peach",
    path("M2 22L8 3Q19 5 21 16Z", "accent"),
    line("M8 3Q19 5 21 16", "shadow", 4),
    dot(10, 10, 2.3),
    dot(14, 15, 2.4),
    dot(7, 16, 1.5),
  ),
  Plane: draw(
    "ocean",
    path("M1 15L10 9L11 4Q12 -1 14 4L15 9L23 15V18L14 15V19L17 22H7L10 19V15L1 18Z"),
    path("M12 9L23 15V18L12 14Z", "light"),
  ),
  Car: draw(
    "rose",
    rect(3, 15, 4, 7, 1.5, "shadow"),
    rect(17, 15, 4, 7, 1.5, "shadow"),
    path("M1 18V12L6 4H18L23 12V18Z"),
    path("M5 11L8 6H16L19 11Z", "light"),
    line("M5 15H7M17 15H19"),
  ),
  Bike: draw(
    "mint",
    dot(5.5, 16, 5, "shadow"),
    dot(18.5, 16, 5, "shadow"),
    line("M5 16L10 8H16L11 16H5M11 16L8 6M6 6H10M19 16L15 4H19", "base", 2.2),
  ),
  Trophy: draw(
    "gold",
    line("M8 5H2Q2 13 9 13M16 5H22Q22 13 15 13M12 13V21M7 21H17", "shadow", 2.6),
    path("M5 2H19Q19 16 12 16Q5 16 5 2"),
    path("M7 4H11V13Q8 12 7 4", "light"),
  ),
};

export type Tint = Mark["color"] | "original";

const lightBase: Record<Hue, string> = {
  ocean: "#3573e8",
  iris: "#8060e6",
  mint: "#0ba47c",
  lagoon: "#1195ba",
  peach: "#f26d44",
  rose: "#e74577",
  coral: "#e54c49",
  gold: "#f79c18",
  slate: "#7281a1",
};

export function darkSurface(surface: string) {
  const match = /^#([\da-f]{6})/i.exec(surface);
  if (!match) return false;
  const rgb = Number.parseInt(match[1], 16);
  return (rgb >> 16) * 299 + ((rgb >> 8) & 255) * 587 + (rgb & 255) * 114 < 128000;
}

// The sidebar rerenders during streaming. Only build the bounded set of
// catalog + tint + appearance combinations on first use.
const artwork = new Map<string, { svg: string }>();
export function projectArtwork(symbol: ProjectSymbol, tint: Tint, dark: boolean) {
  const key = symbol + "/" + tint + "/" + dark;
  const existing = artwork.get(key);
  if (existing) return existing;
  const { hue, layers } = drawings[symbol];
  const name = tint === "original" ? hue : tints[tint];
  const tones = colors[name];
  const swatch: Palette =
    tint === "foreground"
      ? dark
        ? { ...palette("#dee0e6", "#959baa", "#ffffff", "#aeb4bf"), white: "#424656" }
        : palette("#43454e", "#1a1c25", "#a7adba", "#747986")
      : {
          ...tones,
          base: dark ? tones.base : lightBase[name],
          accent: tint === "original" || tint === "statusDanger" ? tones.accent : tones.light,
        };
  const body = layers.replace(/@(\w+)/g, (_, role: Paint) => swatch[role]);
  const icon = { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">${body}</svg>` };
  artwork.set(key, icon);
  return icon;
}

export function colorSample(tint: Tint, dark: boolean) {
  if (tint === "original")
    return {
      svg: '<svg viewBox="0 0 24 24"><path d="M12 12V0A12 12 0 0 1 24 12Z" fill="#ffbb44"/><path d="M12 12H24A12 12 0 0 1 12 24Z" fill="#24bc91"/><path d="M12 12V24A12 12 0 0 1 0 12Z" fill="#468aff"/><path d="M12 12H0A12 12 0 0 1 12 0Z" fill="#f35885"/></svg>',
    };
  const name = tints[tint];
  const fill =
    tint === "foreground"
      ? dark
        ? "#efeff2"
        : "#32333a"
      : dark
        ? colors[name].base
        : lightBase[name];
  return { svg: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="${fill}"/></svg>` };
}
