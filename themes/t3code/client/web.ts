import { Platform } from "react-native";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { profile } from "./glass";
import { wallpapers } from "./wallpapers";

// Only for inputs whose enclosing field already draws the focus ring.
export const fieldOutline = Platform.OS === "web" ? { outlineWidth: 0 } : undefined;

// The sidebar SDK has no tooltip primitive. On web give the browser a title
// only on the plugin's own element. Accessibility labels remain cross-platform.
export function hint(label: string) {
  if (Platform.OS !== "web") return undefined;
  return (element: unknown) => {
    const node = element as { setAttribute?: (key: string, value: string) => void } | null;
    node?.setAttribute?.("title", label);
  };
}

// The host checks :popover-open in its window capture listener, before
// element key handlers. On older engines use the SDK's own dialog instead.
export function showMenuLayer(element: unknown) {
  const layer = element as {
    popover: string;
    showPopover?: () => void;
    matches(selector: string): boolean;
  };
  if (typeof layer.showPopover !== "function") return false;
  try {
    if (!layer.matches(":popover-open")) {
      layer.popover = "manual";
      layer.showPopover();
    }
    return layer.matches(":popover-open");
  } catch {
    return false;
  }
}

type Choice = { focus(): void };
type KeyEvent = {
  key: string;
  target?: { tagName?: string };
  currentTarget?: { querySelectorAll?: (selector: string) => ArrayLike<Choice> };
  preventDefault(): void;
  stopPropagation(): void;
};

// Only inspect controls inside the plugin's own open menu. Leave editing
// shortcuts, Tab and Escape to the platform.
export function navigateMenu(e: KeyEvent, container: unknown) {
  if (Platform.OS !== "web") return;
  if (e.target?.tagName === "INPUT" || e.target?.tagName === "TEXTAREA") return;
  if (!["ArrowUp", "ArrowDown", "Home", "End"].includes(e.key)) return;
  e.preventDefault();
  e.stopPropagation();
  const root = container as KeyEvent["currentTarget"] | null;
  const buttons = Array.from(
    root?.querySelectorAll?.(
      '[role="button"]:not([aria-disabled="true"]),[role="radio"]:not([aria-disabled="true"])',
    ) ?? [],
  );
  if (!buttons.length) return;
  const i = buttons.findIndex((button) => Object.is(button, e.target));
  const n = buttons.length;
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
      ? n - 1
      : e.key === "ArrowDown"
      ? (i + 1) % n
      : i <= 0
      ? n - 1
      : i - 1;
  buttons[next].focus();
}

export const menuKeys =
  Platform.OS === "web" ? { onKeyDown: (e: KeyEvent) => navigateMenu(e, e.currentTarget) } : {};

// All browser APIs stay here. Unsupported clients retain the registered palette.
type Action = () => void;
interface NodeBox {
  setAttribute(k: string, v: string): void;
  removeAttribute(k: string): void;
  matches(q: string): boolean;
  addEventListener(name: string, cb: (e: Pointer) => void): void;
  removeEventListener(name: string, cb: (e: Pointer) => void): void;
  querySelectorAll(q: string): ArrayLike<NodeBox>;
  parentElement: NodeBox | null;
  clientWidth: number;
  clientHeight: number;
  isConnected: boolean;
  getBoundingClientRect(): { x: number; y: number; width: number; height: number };
  animate(frames: Frame[], opts: { duration: number; fill: string }): Effect;
  appendChild(node: LayerNode): void;
}
type LayerNode = NodeBox & {
  style: Record<string, string>;
  remove(): void;
};
type ImageNode = LayerNode & {
  src: string;
  alt: string;
  decode(): Promise<void>;
};
type Mode = keyof typeof wallpapers | "custom" | "stone";
interface Layer {
  refresh: Action;
  dispose: Action;
}
interface Group {
  listeners: Set<Action>;
  mode: Mode;
  serial: number;
  light: boolean;
  count: number;
  active?: Layer;
  custom: string;
}
const groupKey = Symbol.for("t3code.glass.v1");
type Picked = { type: string; size: number };
interface Browser {
  matchMedia(q: string): {
    matches: boolean;
    addEventListener(event: string, run: Action): void;
    removeEventListener(event: string, run: Action): void;
  };
  MutationObserver: new (callback: (changes: ArrayLike<Change>) => void) => {
    observe(
      root: NodeBox,
      opts: {
        attributes: boolean;
        childList: boolean;
        attributeFilter: string[];
        subtree: boolean;
      },
    ): void;
    disconnect(): void;
  };
  ResizeObserver?: new (run: Action) => { observe(n: NodeBox): void; disconnect(): void };
  CSS?: { supports(name: string, value: string): boolean };
  [groupKey]?: Group;
  document?: {
    body: NodeBox;
    createElementNS(ns: string, tag: string): LayerNode;
    createElement(kind: "canvas"): {
      width: number;
      height: number;
      toDataURL(): string;
      getContext(
        t: string,
      ): {
        drawImage(i: ImageNode, x: number, y: number, w: number, h: number): void;
        getImageData(x: number, y: number, w: number, h: number): Pixels;
        createImageData(w: number, h: number): Pixels;
        putImageData(image: Pixels, x: number, y: number): void;
      } | null;
    };
    createElement(kind: "img"): ImageNode;
    createElement(kind: "input"): {
      type: string;
      accept: string;
      files?: ArrayLike<Picked>;
      onchange?: Action;
      click: Action;
    };
    querySelector(selector: string): NodeBox | null;
  };
  FileReader: new () => {
    result?: unknown;
    onload: Action;
    onerror: Action;
    readAsDataURL(file: Picked): void;
  };
  Image: new () => {
    src: string;
    decode(): Promise<void>;
    naturalWidth: number;
    naturalHeight: number;
  };
  getComputedStyle(n: NodeBox): { backgroundColor: string };
  localStorage: {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
  };
  requestAnimationFrame(cb: (time: number) => void): number;
  cancelAnimationFrame(id: number): void;
  addEventListener(name: string, cb: Action): void;
  removeEventListener(name: string, cb: Action): void;
}
type Pixels = { data: Uint8ClampedArray };
type Change = {
  type: string;
  addedNodes: ArrayLike<{ nodeType: number; namespaceURI: string }>;
  removedNodes: ArrayLike<{ nodeType: number; namespaceURI: string }>;
};
const lightKey = "t3code.glass.motion",
  photoKey = "t3code.glass.image",
  modeKey = "t3code.glass.background";
function groupFor(w: Browser): Group {
  if (!w[groupKey]) {
    let custom = "",
      mode: Mode = "dusk",
      light = true;
    try {
      const saved = w.localStorage.getItem(photoKey);
      if (saved && /^data:image\/(?:jpeg|webp|png);base64,/.test(saved)) custom = saved;
      const m = w.localStorage.getItem(modeKey);
      if (
        m === "dusk" ||
        m === "aqua" ||
        m === "snow" ||
        m === "stone" ||
        (m === "custom" && custom)
      )
        mode = m;
      light = w.localStorage.getItem(lightKey) !== "off";
    } catch {
      /* Read-only profiles can use the built-in wallpaper. */
    }
    w[groupKey] = { mode, light, custom, count: 0, listeners: new Set(), serial: 0 };
  }
  return w[groupKey];
}
type Frame = Record<string, string>;
type Effect = { cancel: Action; effect?: { setKeyframes(frames: Frame[]): void } };
type Pointer = { clientX: number; clientY: number; pointerType: string };
type Material = { key: string; stop: Action };
const still = { duration: 1, fill: "both" };
function shine(w: Browser, node: NodeBox, base: Frame, fx: Effect, large: boolean) {
  let x = 0.28,
    y = 0.22,
    tx = x,
    ty = y,
    inside = false,
    active = node.matches(":focus-within"),
    level = 0;
  let burst = 0,
    raf = 0,
    last = 0;
  const motion = w.matchMedia("(prefers-reduced-motion: reduce)");
  function move(event: Pointer) {
    if (motion.matches) return;
    const box = node.getBoundingClientRect();
    tx = Math.max(0.015, Math.min(0.985, (event.clientX - box.x) / Math.max(1, box.width)));
    ty = Math.max(0, Math.min(1, (event.clientY - box.y) / Math.max(1, box.height)));
    if (!inside) {
      x = tx;
      y = ty;
    }
    inside = event.pointerType !== "touch";
    start();
  }
  function leave() {
    inside = false;
    start();
  }
  function focus() {
    active = true;
    tx = inside ? tx : 0.38;
    burst = Math.max(0.54, burst);
    start();
  }
  function blur() {
    active = false;
    start();
  }
  function press(e: Pointer) {
    move(e);
    burst = 1;
    start();
  }
  function start() {
    if (!raf) raf = w.requestAnimationFrame(tick);
  }
  function tick(now: number) {
    raf = 0;
    const dt = Math.min(55, Math.max(8, now - last));
    last = now;
    const ease = 1 - Math.exp(-dt / 56);
    x += (tx - x) * ease;
    y += (ty - y) * ease;
    const target = motion.matches ? 0 : inside ? 1 : active ? 0.36 : 0;
    level += (target - level) * (1 - Math.exp(-dt / (level > target ? 76 : 137)));
    burst = motion.matches ? 0 : burst * Math.exp(-dt / 150);
    const power = level + 0.54 * burst;
    if (power < 0.006 && target === 0) {
      fx.effect?.setKeyframes([base, base]);
      return;
    }
    const x1 = (x * 100).toFixed(2) + "% ",
      x2 = (98 - x * 96).toFixed(2) + "% ";
    const spread = (large ? 113 : 40) * (1 + burst * 0.56);
    const glow = (at: string, radius: string, alpha: number) =>
      "radial-gradient(ellipse " +
      radius +
      " at " +
      at +
      ",rgba(203,244,255," +
      Math.min(1, alpha * power).toFixed(3) +
      "),transparent)";
    const lit = {
      ...base,
      backgroundImage: [
        glow(x1 + "0%", spread + "px 2.3px", 0.59 - 0.41 * y),
        glow(x1 + "100%", spread + "px 2.1px", 0.13 + 0.43 * y),
        glow(x2 + "100%", spread * 0.75 + "px 2px", 0.11 * (1 - y)),
        glow(
          x1 + (y * 100).toFixed(1) + "%",
          spread * 1.22 + "px " + (large ? 94 : 32) + "px",
          0.094 + 0.055 * burst,
        ),
        base.backgroundImage,
      ].join(","),
    };
    fx.effect?.setKeyframes([lit, lit]);
    if (Math.abs(tx - x) + Math.abs(ty - y) + Math.abs(level - target) + burst > 0.003) start();
  }
  const events: [string, (e: Pointer) => void][] = [
    ["pointerenter", move],
    ["pointermove", move],
    ["pointerdown", press],
    ["pointerleave", leave],
    ["pointercancel", leave],
    ["focusin", focus],
    ["focusout", blur],
  ];
  for (const [type, run] of events) node.addEventListener(type, run);
  motion.addEventListener("change", start);
  if (active) start();
  return () => {
    motion.removeEventListener("change", start);
    if (raf) w.cancelAnimationFrame(raf);
    for (const [type, run] of events) node.removeEventListener(type, run);
  };
}

type Maps = { bend: string; mist: string; edge: string };
type Doc = NonNullable<Browser["document"]>;
const svgNS = "http://www.w3.org/2000/svg";

function mapsFor(doc: Doc, w: number, h: number, r: number) {
  const tile = doc.createElement("canvas");
  tile.width = w;
  tile.height = h;
  const ctx = tile.getContext("2d");
  if (!ctx) return;
  const bend = ctx.createImageData(w, h),
    edge = ctx.createImageData(w, h),
    mist = ctx.createImageData(w, h);
  profile(w, h, r, bend.data, edge.data, mist.data);
  const png = (p: Pixels) => {
    ctx.putImageData(p, 0, 0);
    return tile.toDataURL();
  };
  return { bend: png(bend), edge: png(edge), mist: png(mist) };
}
function filterLayer(doc: Doc, id: string, w: number, h: number, maps: Maps) {
  const create = (tag: string, attrs: Record<string, string | number>) => {
    const n = doc.createElementNS(svgNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  const root = create("svg", { width: 0, height: 0, "aria-hidden": "true", focusable: "false" });
  Object.assign(root.style, { position: "absolute", top: "0", left: "0", pointerEvents: "none" });
  const f = create("filter", {
    id,
    x: 0,
    y: 0,
    width: "100%",
    height: "100%",
    "color-interpolation-filters": "sRGB",
  });
  root.appendChild(f);
  const add = (tag: string, a: Record<string, string | number>) => f.appendChild(create(tag, a));
  const layer = (href: string, result: string) =>
    add("feImage", { x: 0, y: 0, width: w, height: h, preserveAspectRatio: "none", href, result });
  const blur = (result: string, stdDeviation: number) =>
    add("feGaussianBlur", { in: "SourceGraphic", stdDeviation, edgeMode: "duplicate", result });
  const refract = (input: string, result: string) =>
    add("feDisplacementMap", {
      in: input,
      in2: "map",
      scale: 66,
      xChannelSelector: "R",
      yChannelSelector: "G",
      result,
    });
  blur("fine", 1.15);
  blur("diffuse", 6.25);
  layer(maps.bend, "map");
  refract("fine", "rim");
  refract("diffuse", "core");
  layer(maps.mist, "coverage");
  add("feComposite", { in: "core", in2: "coverage", operator: "in", result: "soft" });
  add("feComposite", { in: "soft", in2: "rim", operator: "over", result: "refracted" });
  add("feColorMatrix", { in: "refracted", type: "saturate", values: 1.14 });
  doc.body.appendChild(root);
  return root;
}

// Menus overlay readable text, so they get an additional backing below the same rim.
function surface(
  w: Browser,
  doc: Doc,
  g: Group,
  node: NodeBox,
  radius: number,
  overlay: boolean,
  cache: Map<string, Maps>,
) {
  let key = "",
    timer: ReturnType<typeof setTimeout> | undefined,
    cleanup: Action | undefined;
  function size() {
    const width = node.clientWidth,
      height = node.clientHeight;
    const r = Math.min(radius, width / 2, height / 2);
    const k = width + "-" + height + "-" + r;
    if (k === key || r < 2) return;
    key = k;
    const id = "t3-glass-" + ++g.serial;
    let filter: LayerNode | undefined,
      edge = "";
    if (width * height <= 390000 && w.CSS?.supports("backdrop-filter", "url(#" + id + ")")) {
      try {
        let maps = cache.get(k);
        if (!maps) {
          maps = mapsFor(doc, width, height, r);
          if (maps) {
            if (cache.size >= 14) cache.delete(cache.keys().next().value!);
            cache.set(k, maps);
          }
        }
        if (maps) {
          filter = filterLayer(doc, id, width, height, maps);
          edge = "url(" + maps.edge + "),";
        }
      } catch {
        /* A browser without canvas filtering gets a standard frosted surface. */
      }
    }
    const lift = Math.min(11, height * 0.084);
    const frame = {
      borderColor: "transparent",
      borderRadius: r + "px",
      backgroundOrigin: "border-box",
      backgroundSize: "100% 100%",
      backgroundRepeat: "no-repeat",
      backgroundImage:
        edge +
        "linear-gradient(137deg,rgba(255,255,255,.037),transparent 34%,rgba(255,255,255,.01) 67%,rgba(255,255,255,.019))",
      backgroundColor: overlay ? "rgba(29,39,55,.71)" : "rgba(245,249,255,.064)",
      backdropFilter: filter ? "url(#" + id + ")" : "blur(12px) saturate(114%)",
      boxShadow:
        "0 " +
        lift +
        "px " +
        lift * 2.7 +
        "px rgba(10,19,35," +
        (overlay ? ".24" : ".117") +
        "),0 1px 3px rgba(4,14,33,.075),inset 0 0 11px rgba(240,250,255,.025)",
    };
    cleanup?.();
    const effect = node.animate([frame, frame], still);
    const stop = g.light ? shine(w, node, frame, effect, width > 380) : undefined;
    cleanup = () => {
      stop?.();
      effect.cancel();
      filter?.remove();
    };
  }
  size();
  const observer =
    w.ResizeObserver &&
    new w.ResizeObserver(() => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(size, 95);
    });
  observer?.observe(node);
  node.setAttribute("data-t3-glass", overlay ? "menu" : "surface");
  return () => {
    observer?.disconnect();
    if (timer) clearTimeout(timer);
    cleanup?.();
    node.removeAttribute("data-t3-glass");
  };
}

// Only decorate known UI surfaces. Never inspect message contents or intercept input.
// All host effects are cancellable and leave React's own styles intact.
const portals = [
  "[data-testid=t3-context-menu]",
  "[data-testid=t3-display-menu]",
  "[data-testid=workspace-header-menu]",
  "[data-testid=workspace-split-pane-menu-content]",
  '[data-testid$="-backdrop"] + div > [data-testid^="workspace-tab-context-"]',
  "[data-testid=combobox-desktop-container]",
  "[data-testid=command-center-panel]",
  "[role=dialog]:has([data-testid=t3-icon-search])",
  "[role=dialog]:has([data-testid=t3-switch-search])",
  "[role=button] + div > div[id]:has([role=menuitem])",
].join(",");
const paths = [
  "plugin-sidebar-view",
  "agent-list-panel",
  "workspace-pane-main",
  "workspace-tabs-row",
  "message-input-root",
  "agent-chat-scroll",
  "settings-detail-scroll-body",
  "settings-sidebar",
  "composer-dock-header",
  "workspace-header-title",
]
  .map((k) => "[data-testid=" + k + "]")
  .join(",");
const controls: [string, number][] = [
  ["[data-testid=message-input-root] > :first-child > :first-child > :first-child", 34],
  ["[data-testid^=workspace-tab-agent_][aria-selected=true]", 16],
  ["[data-testid^=t3-tab-][aria-selected=true]", 14],
  ["[data-testid=plugin-sidebar-view] [aria-current=page] > :first-child", 12],
  ["[data-testid=user-message] > :first-child > :first-child", 21],
];
function mount(w: Browser, g: Group): Layer | undefined {
  const doc = w.document;
  if (!doc?.body || !w.matchMedia || !w.MutationObserver || !doc.body.animate) return;
  const access = w.matchMedia("(forced-colors: active), (prefers-reduced-transparency: reduce)");
  const cache = new Map<string, Maps>();
  const current = new Map<NodeBox, Material>();
  let shell: NodeBox | null = null,
    wall: ImageNode | undefined;
  let raf: number | undefined;
  function clear() {
    for (const m of current.values()) m.stop();
    current.clear();
    wall?.remove();
    wall = undefined;
    cache.clear();
  }
  const draw = () => {
    raf = undefined;
    const root = doc.querySelector("[data-testid=wide-shell]");
    if (root !== shell || access.matches) {
      clear();
      shell = root;
    }
    if (!root || access.matches) return;
    if (!wall && g.mode !== "stone") {
      wall = doc.createElement("img");
      wall.setAttribute("aria-hidden", "true");
      wall.setAttribute("draggable", "false");
      wall.setAttribute("data-t3-wallpaper", g.mode);
      wall.alt = "";
      Object.assign(wall.style, {
        position: "absolute",
        inset: "0",
        width: "100%",
        height: "100%",
        objectFit: "cover",
        pointerEvents: "none",
        userSelect: "none",
        zIndex: "-1",
        opacity: "0.40",
      });
      wall.src = g.mode === "custom" ? g.custom : wallpapers[g.mode];
      root.appendChild(wall);
      // Limit peaks on the wallpaper layer only, keeping light type legible.
      const img = wall;
      void img
        .decode()
        .then(() => {
          if (!img.isConnected) return;
          const tile = doc.createElement("canvas");
          tile.width = 48;
          tile.height = 32;
          const ctx = tile.getContext("2d");
          if (!ctx) return;
          ctx.drawImage(img, 0, 0, 48, 32);
          const data = ctx.getImageData(0, 0, 48, 32).data,
            values: number[] = [];
          for (let i = 0; i < data.length; i += 4)
            values.push(
              ((0.213 * data[i] + 0.715 * data[i + 1] + 0.072 * data[i + 2]) * data[i + 3]) / 255,
            );
          values.sort((a, b) => a - b);
          img.style.opacity = String(
            Math.min(0.97, 60 / Math.max(1, values[Math.floor(values.length * 0.62)] - 50)),
          );
        })
        .catch(() => {
          img.style.opacity = "0.25";
        });
    }
    const next = new Map<NodeBox, { key: string; start: () => Action }>();
    const coat = (n: NodeBox, frame: Frame) => {
      next.set(n, {
        key: JSON.stringify(frame),
        start: () => {
          const fx = n.animate([frame, frame], still);
          return () => fx.cancel();
        },
      });
    };
    const cover = (selector: string, frame: Frame) => {
      for (const n of Array.from(root.querySelectorAll(selector))) coat(n, frame);
    };
    const seen = new Set<NodeBox>();
    for (const anchor of Array.from(root.querySelectorAll(paths))) {
      for (let n: NodeBox | null = anchor; n && n !== root && !seen.has(n); n = n.parentElement) {
        seen.add(n);
        if (
          current.get(n)?.key === "transparent-shell" ||
          ["rgb(48, 51, 58)", "rgb(242, 242, 242)", "rgb(53, 59, 70)"].includes(
            w.getComputedStyle(n).backgroundColor,
          )
        ) {
          coat(n, { backgroundColor: "transparent" });
          next.get(n)!.key = "transparent-shell";
        }
      }
    }
    const plain = { borderColor: "transparent" };
    cover("[data-testid^=workspace-tab-agent_]", { borderRadius: "12px" });
    cover(
      "[data-testid^=workspace-tab-agent_]:has(+ * > [data-testid^=workspace-agent-close-]) > :first-child",
      {
        maskImage:
          "linear-gradient(to right,black calc(100% - 27px),transparent calc(100% - 12px))",
      },
    );
    cover(
      "[data-testid^=workspace-tab-agent_] + :has(> [data-testid^=workspace-agent-close-]) > :first-child:not(button)",
      { opacity: "0" },
    );

    cover(
      "[data-testid=composer-dock-header] [role=toolbar] > div > [role=button], [data-testid=composer-dock-header] div:has(> [data-testid=workspace-open-in-editor-primary])",
      plain,
    );
    cover("[data-testid=plugin-sidebar-view] div:has(> [data-testid=t3-host])", {
      backgroundColor: "transparent",
    });
    cover(
      "[data-testid=plugin-sidebar-view] div:has([data-testid=t3-host]):not(:has(> [data-testid=t3-host])),[data-testid=plugin-sidebar-view]",
      { scrollbarColor: "rgba(215,230,247,.22) transparent" },
    );
    cover("[data-testid=plugin-chat-footer-items] [style*='background-color: rgb(53, 59, 70)']", {
      backgroundColor: "rgba(27,39,56,.32)",
    });
    cover("[data-testid=message-input-root] [style*='opacity: 0.5']", { opacity: ".9" });
    cover(
      "[data-testid=agent-list-panel] > div > div > div:has([data-testid=plugin-sidebar-view])",
      { borderRightColor: "transparent", backgroundColor: "transparent" },
    );
    cover(
      "[data-testid=composer-dock-header] > div > div > div:has([data-testid=workspace-header-title])",
      { borderBottomColor: "transparent", backgroundColor: "transparent" },
    );
    cover("[data-testid=workspace-tabs-row]", { ...plain, backgroundColor: "transparent" });
    cover("[data-testid=t3-host]", {
      ...plain,
      backgroundColor: "rgba(22,36,55,.33)",
      backdropFilter: "blur(14px)",
    });
    cover("[data-testid=plugin-sidebar-view] [role=tablist]", {
      backgroundColor: "rgba(12,20,36,.16)",
      borderRadius: "15px",
    });
    cover("[data-testid=assistant-message] table", {
      ...plain,
      backgroundColor: "rgba(17,27,46,.16)",
      borderRadius: "12px",
    });
    cover("[data-testid=assistant-message] table :is(th,td,tr)", {
      ...plain,
      backgroundColor: "transparent",
    });
    cover("[data-testid=assistant-message] table :is(th,tr:nth-child(even))", {
      ...plain,
      backgroundColor: "rgba(222,237,255,.068)",
    });
    const lensKey = (radius: number, overlay: boolean) => (overlay ? "menu-" : "surface-") + radius;
    const lens = (n: NodeBox, r: number, overlay = false) => {
      next.set(n, {
        key: lensKey(r, overlay),
        start: () => surface(w, doc, g, n, r, overlay, cache),
      });
    };
    for (const [selector, r] of controls) {
      const candidates = Array.from(root.querySelectorAll(selector));
      for (const n of candidates.slice(-5)) lens(n, r);
    }
    for (const n of Array.from(doc.body.querySelectorAll(portals))) lens(n, 17, true);
    const groups = new Set<NodeBox>();
    for (const row of Array.from(
      root.querySelectorAll(
        "[data-testid=settings-detail-scroll-body] :is([data-testid^=glass-],[data-testid^=t3-setting-],[data-testid=t3-clear-read])",
      ),
    )) {
      const card = row.parentElement?.parentElement;
      if (
        card &&
        (current.get(card)?.key === lensKey(17, false) ||
          w.getComputedStyle(card).backgroundColor === "rgb(53, 59, 70)")
      )
        groups.add(card);
    }
    for (const card of groups) lens(card, 17);
    for (const [n, m] of current) {
      if (next.get(n)?.key !== m.key) {
        m.stop();
        current.delete(n);
      }
    }
    for (const [n, m] of next) if (!current.has(n)) current.set(n, { key: m.key, stop: m.start() });
  };
  const refresh = () => {
    if (raf === undefined) raf = w.requestAnimationFrame(draw);
  };
  // Ignore text streaming, icon repaints, and our own SVG filter definitions.
  const observer = new w.MutationObserver((changes) => {
    if (
      Array.from(changes).some(
        (change) =>
          change.type === "attributes" ||
          [...Array.from(change.addedNodes), ...Array.from(change.removedNodes)].some(
            (n) => n.nodeType === 1 && n.namespaceURI !== svgNS,
          ),
      )
    )
      refresh();
  });
  observer.observe(doc.body, {
    childList: true,
    attributes: true,
    attributeFilter: ["aria-current", "aria-selected"],
    subtree: true,
  });
  w.addEventListener("resize", refresh);
  access.addEventListener("change", refresh);
  refresh();
  return {
    refresh,
    dispose() {
      observer.disconnect();
      access.removeEventListener("change", refresh);
      w.removeEventListener("resize", refresh);
      if (raf !== undefined) w.cancelAnimationFrame(raf);
      clear();
    },
  };
}

function reload(w: Browser, g: Group) {
  g.active?.dispose();
  g.active = g.count ? mount(w, g) : undefined;
  for (const listener of g.listeners) listener();
}
export function useGlass(enabled: boolean, compact: boolean) {
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !enabled || compact) return;
    const w = globalThis as unknown as Browser;
    if (!w.document?.body) return;
    const g = groupFor(w);
    g.count++;
    if (!g.active) g.active = mount(w, g);
    g.active?.refresh();
    return () => {
      if (--g.count === 0) {
        g.active?.dispose();
        g.active = undefined;
      } else g.active?.refresh();
    };
  }, [enabled, compact]);
}
export function useWallpaperPrefs() {
  const w = Platform.OS === "web" ? (globalThis as unknown as Browser) : undefined;
  const g = w ? groupFor(w) : undefined;
  const snap = () => (g ? g.mode + g.light + Boolean(g.custom) : "");
  useSyncExternalStore(
    (notify) => {
      g?.listeners.add(notify);
      return () => {
        g?.listeners.delete(notify);
      };
    },
    snap,
    snap,
  );
  if (!w || !g || !w.document) return null;
  const doc = w.document;
  return {
    custom: Boolean(g.custom),
    mode: g.mode,
    light: g.light,
    motion(on: boolean) {
      w.localStorage.setItem(lightKey, on ? "on" : "off");
      g.light = on;
      reload(w, g);
    },
    change(mode: Mode) {
      w.localStorage.setItem(modeKey, mode);
      g.mode = mode;
      reload(w, g);
    },
    reset() {
      w.localStorage.removeItem(photoKey);
      g.custom = "";
      if (g.mode === "custom") {
        g.mode = "stone";
        w.localStorage.setItem(modeKey, "stone");
      }
      reload(w, g);
    },
    choose(error: Action) {
      const picker = doc.createElement("input");
      picker.type = "file";
      picker.accept = "image/jpeg,image/webp,image/png";
      picker.onchange = () => {
        const file = picker.files?.[0];
        if (!file) return;
        if (
          !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
          file.size > 2 * 1024 * 1024
        )
          return error();
        const reader = new w.FileReader();
        reader.onerror = error;
        reader.onload = () => {
          const url = reader.result;
          if (typeof url !== "string" || !/^data:image\/(?:jpeg|webp|png);base64,/.test(url))
            return error();
          const test = new w.Image();
          test.src = url;
          void test
            .decode()
            .then(() => {
              if (test.naturalWidth * test.naturalHeight > 16000000) return error();
              w.localStorage.setItem(photoKey, url);
              g.custom = url;
              w.localStorage.setItem(modeKey, "custom");
              g.mode = "custom";
              reload(w, g);
            })
            .catch(error);
        };
        reader.readAsDataURL(file);
      };
      picker.click();
    },
  };
}
