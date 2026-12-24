import { Platform } from "react-native";

import { useCallback, useLayoutEffect, useSyncExternalStore } from "react";
import { palettes, type Scheme } from "./palettes";
import {
  animatedPhoto,
  readAppearance,
  forgetPhoto,
  type Appearance,
  type Layout,
} from "./appearance";
import { createScene, sceneWidth, sceneHeight, type Scene, type Brush } from "./scenes";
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
      '[role="button"]:not([aria-disabled="true"]),[role="radio"]:not([aria-disabled="true"])'
    ) ?? []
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

type Frame = Record<string, string>;
interface NodeBox {
  setAttribute(k: string, v: string): void;
  removeAttribute(k: string): void;
  querySelectorAll(q: string): ArrayLike<NodeBox>;
  parentElement: NodeBox | null;
  isConnected: boolean;
  contains(node: NodeBox): boolean;
  matches(q: string): boolean;
  closest(q: string): NodeBox | null;
  getBoundingClientRect(): { left: number; right: number; width: number };
  style: Record<string, string>;
  appendChild(node: LayerNode): void;
  animate(frames: Frame[], opts: { duration: number; fill: string }): { cancel: Action };
}
type LayerNode = NodeBox & { remove(): void };
type ImageNode = LayerNode & {
  src: string;
  alt: string;
  decode(): Promise<void>;
  naturalWidth: number;
  naturalHeight: number;
};
type Fade = { addColorStop(offset: number, color: string): void };
type CanvasNode = LayerNode & {
  width: number;
  height: number;
  getContext(kind: "2d"): {
    drawImage(i: ImageNode, x: number, y: number): void;
    drawImage(i: CanvasNode, x: number, y: number, width: number, height: number): void;
    ellipse(
      x: number,
      y: number,
      rx: number,
      ry: number,
      rotation: number,
      start: number,
      end: number
    ): void;
    moveTo(x: number, y: number): void;
    quadraticCurveTo(cx: number, cy: number, x: number, y: number): void;
    lineTo(x: number, y: number): void;
    stroke(): void;
    strokeStyle: string;
    lineWidth: number;
    createRadialGradient(x: number, y: number, r: number, x1: number, y1: number, r1: number): Fade;
    clearRect(x: number, y: number, w: number, h: number): void;
    beginPath(): void;
    arc(x: number, y: number, r: number, a: number, b: number): void;
    fill(): void;
    fillStyle: string | Fade;
    globalAlpha: number;
  } | null;
};
type Change = {
  target: NodeBox;
  type: string;
  addedNodes: ArrayLike<{ nodeType: number; namespaceURI: string }>;
  removedNodes: ArrayLike<{ nodeType: number; namespaceURI: string }>;
};
const groupKey = Symbol.for("t3code.appearance.v3");
type Group = {
  listeners: Set<Action>;
  values: Appearance;
  custom: string;
  owners: Map<object, Scheme>;
  mounted?: { scheme: Scheme; layout: Layout; stop: Action; custom: string; reduced: boolean };
  pending?: { scheme: Scheme };
  stopListening?: Action;
  broken?: string;
  reduced: boolean;
  suppressed: boolean;
  version: number;
};
type Picked = { type: string; size: number };
type StorageChange = { key: string | null };
interface Browser {
  ResizeObserver?: new (cb: Action) => { observe(node: NodeBox): void; disconnect(): void };
  navigator?: { locks?: { request(name: string, run: Action): Promise<void> } };
  addEventListener(name: "storage", fn: (e: StorageChange) => void): void;
  removeEventListener(name: "storage", fn: (e: StorageChange) => void): void;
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
      }
    ): void;
    disconnect(): void;
  };

  [groupKey]?: Group;
  document?: {
    body: NodeBox;
    hidden: boolean;
    addEventListener(event: string, run: Action): void;
    removeEventListener(event: string, run: Action): void;
    createElement(kind: "div"): LayerNode;
    createElement(kind: "canvas"): CanvasNode;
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

  Image: new () => ImageNode;
  getComputedStyle(n: NodeBox): { backgroundColor: string };
  localStorage: {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
  };
  requestAnimationFrame(cb: (time: number) => void): number;
  cancelAnimationFrame(id: number): void;
}
const photoKey = "t3code.glass.image"; // Keep user-provided pictures across the upgrade.
const layoutKey = "t3code.appearance.v2";
const imageType = /^data:image\/(?:jpeg|webp|png|apng);base64,/;

const accessQuery = "(forced-colors: active), (prefers-reduced-transparency: reduce)";
const motionQuery = "(prefers-reduced-motion: reduce)";
function notify(w: Browser, g: Group) {
  g.version++;
  sync(w, g);
  for (const listener of g.listeners) listener();
}

// Read both keys as one snapshot. A second window may have committed in between events.
function restore(w: Browser, g: Group) {
  const raw = w.localStorage.getItem(photoKey);
  const custom = raw && imageType.test(raw) ? raw : "";
  const values = readAppearance(w.localStorage.getItem(layoutKey), !!custom);
  const different = custom !== g.custom;
  let changed = different;
  for (const id of ["light", "dark"] as const) {
    const a = values[id],
      b = g.values[id];
    if (
      a.wallpaper === b.wallpaper &&
      a.motion === b.motion &&
      a.borderless === b.borderless &&
      !(different && a.wallpaper === "custom")
    )
      values[id] = b;
    else changed = true;
    if (a.wallpaper !== b.wallpaper && g.pending?.scheme === id) g.pending = undefined;
  }
  if (!changed) return;
  if (different) {
    g.broken = undefined;
    g.pending = undefined;
  }
  g.custom = custom;
  g.values = values;
  notify(w, g);
}
function groupFor(w: Browser): Group {
  const existing = w[groupKey];
  if (existing) return existing;
  const g: Group = {
    listeners: new Set(),
    owners: new Map(),
    values: readAppearance(null, false),
    custom: "",
    version: 0,
    reduced: false,
    suppressed: false,
  };
  w[groupKey] = g;
  try {
    restore(w, g);
  } catch {
    /* Storage may be blocked. The default colors still work. */
  }
  return g;
}
function listen(w: Browser, g: Group) {
  if (g.stopListening) return;
  const reduce = w.matchMedia(motionQuery),
    access = w.matchMedia(accessQuery);
  const read = () => {
    try {
      restore(w, g);
    } catch {
      /* The current snapshot remains valid without storage. */
    }
  };
  const media = () => {
    if (g.reduced === reduce.matches && g.suppressed === access.matches) return;
    g.reduced = reduce.matches;
    g.suppressed = access.matches;
    notify(w, g);
  };
  const storage = (e: StorageChange) => {
    if (e.key === layoutKey || e.key === photoKey || e.key === null) read();
  };
  w.addEventListener("storage", storage);
  reduce.addEventListener("change", media);
  access.addEventListener("change", media);
  g.stopListening = () => {
    w.removeEventListener("storage", storage);
    reduce.removeEventListener("change", media);
    access.removeEventListener("change", media);
    g.stopListening = undefined;
  };
  read();
  media();
}
function release(w: Browser, g: Group) {
  sync(w, g);
  if (!g.listeners.size && !g.owners.size) {
    g.pending = undefined;
    g.stopListening?.();
  }
}

function layer(node: LayerNode) {
  node.setAttribute("aria-hidden", "true");
  Object.assign(node.style, {
    position: "absolute",
    inset: "0",
    width: "100%",
    height: "100%",
    objectFit: "cover",
    objectPosition: "right center",
    pointerEvents: "none",
    userSelect: "none",
    zIndex: "-1",
  });
}

function animateScene(w: Browser, parent: NodeBox, scene: Scene, light: boolean): Action {
  const doc = w.document!,
    canvas = doc.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  layer(canvas);
  canvas.style.objectPosition = "right bottom";
  canvas.width = sceneWidth;
  canvas.height = sceneHeight;
  canvas.setAttribute("data-t3-" + scene, "true");
  parent.appendChild(canvas);
  // Cache each soft edge once rather than rebuilding gradients every frame.
  const sprites = new Map<string, CanvasNode>();
  const colors = {
    mist: "211,235,246",
    ice: "255,255,255",
    gold: "255,210,103",
    peach: "255,127,52",
  };
  const brush: Brush = {
    glow(x, y, rx, ry, alpha, color) {
      if (alpha < 0.005) return;
      let stamp = sprites.get(color);
      if (!stamp) {
        stamp = doc.createElement("canvas");
        stamp.width = stamp.height = 96;
        const c = stamp.getContext("2d");
        if (!c) return;
        const gradient = c.createRadialGradient(48, 48, 0, 48, 48, 48);
        const rgba = (a: number) => "rgba(" + colors[color] + "," + a + ")";
        gradient.addColorStop(0, rgba(1));
        gradient.addColorStop(0.3, rgba(0.63));
        gradient.addColorStop(0.68, rgba(0.12));
        gradient.addColorStop(1, rgba(0));
        c.fillStyle = gradient;
        c.beginPath();
        c.arc(48, 48, 48, 0, 2 * Math.PI);
        c.fill();
        sprites.set(color, stamp);
      }
      ctx.globalAlpha = alpha;
      ctx.drawImage(stamp, x - rx, y - ry, rx * 2, ry * 2);
    },
    oval(x, y, rx, ry, alpha, color) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    },
    arc(x, y, r, start, end, alpha, color) {
      ctx.globalAlpha = alpha;
      ctx.lineWidth = 0.82;
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.127, 0, start, end);
      ctx.stroke();
    },
    wing(x, y, width, lift, alpha) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = "#102e40";
      ctx.beginPath();
      ctx.moveTo(x - width, y - lift);
      ctx.quadraticCurveTo(x - width * 0.47, y - lift - 1, x, y - 0.8);
      ctx.quadraticCurveTo(x + width * 0.53, y - lift - 1, x + width, y - lift);
      ctx.quadraticCurveTo(x + width * 0.51, y - lift + 0.4, x, y + 1.65);
      ctx.quadraticCurveTo(x - width * 0.5, y - lift + 0.3, x - width, y - lift);
      ctx.fill();
    },
  };
  const draw = createScene(scene, brush, light);
  let raf: number | undefined,
    prior = 0,
    elapsed = 0;
  const interval = scene === "mist" ? 1000 / 20 : 1000 / 30;
  const tick = (ms: number) => {
    if (doc.hidden || !canvas.isConnected) {
      raf = undefined;
      return;
    }
    raf = w.requestAnimationFrame(tick);
    if (ms - prior < interval - 0.5) return;
    elapsed += Math.min(90, ms - prior) * 0.001;
    prior = ms;
    ctx.clearRect(0, 0, sceneWidth, sceneHeight);
    draw(elapsed);
  };
  function visible() {
    if (raf !== undefined) w.cancelAnimationFrame(raf);
    prior = 0;
    raf = doc.hidden ? undefined : w.requestAnimationFrame(tick);
  }
  doc.addEventListener("visibilitychange", visible);
  visible();
  return () => {
    doc.removeEventListener("visibilitychange", visible);
    if (raf !== undefined) w.cancelAnimationFrame(raf);
    canvas.remove();
  };
}
function background(
  w: Browser,
  root: NodeBox,
  scheme: Scheme,
  layout: Layout,
  custom: string,
  reduce: boolean,
  onError: Action
) {
  const { wallpaper: kind } = layout;
  if (kind === "solid") return;
  const doc = w.document!,
    light = scheme === "light",
    moving = layout.motion && !reduce;
  const container = doc.createElement("div"),
    image = doc.createElement("img"),
    shade = doc.createElement("div");
  layer(container);
  layer(image);
  layer(shade);
  container.setAttribute("data-t3-wallpaper", kind);
  container.style.overflow = "hidden";
  const local = kind === "custom",
    winter = kind === "snow";
  const tone = (a: number) => "rgba(" + (light ? "249,250,248" : "15,24,32") + "," + a + ")";
  const base = local ? (light ? 0.9 : 0.86) : winter ? (light ? 0.55 : 0.29) : light ? 0.52 : 0.39;
  const edge = local ? (light ? 0.8 : 0.78) : 0.035;
  // Protect the text all the way to the last column, including on smaller laptops.
  const read = local ? base : light ? 0.66 : winter ? 0.712 : 0.49;
  let column: NodeBox | undefined;
  function shadeTo(end = "50% + 564px") {
    shade.style.backgroundImage = [
      "linear-gradient(to bottom," + tone(light ? 0.42 : 0.5) + ",transparent 15%)",
      "linear-gradient(to top," + tone(light ? 0.22 : 0.36) + ",transparent 10%)",
      "linear-gradient(to right," +
        tone(base) +
        " 40%," +
        tone(read) +
        " min(69%,max(48%,100% - 42vh))," +
        tone(read) +
        " max(69%,min(100%," +
        end +
        "))," +
        tone(edge) +
        " max(89%," +
        end +
        " + 74px))",
    ].join(",");
  }
  shadeTo();
  const resize =
    w.ResizeObserver && !local
      ? new w.ResizeObserver(() => {
          if (!column?.isConnected) return;
          const bounds = column.getBoundingClientRect();
          const right = bounds.right - root.getBoundingClientRect().left;
          if (bounds.width > 0) shadeTo(Math.round(right + 4) + "px");
        })
      : undefined;
  image.alt = "";
  image.setAttribute("draggable", "false");
  root.appendChild(container);
  let stop: Action | undefined;
  if (!local) {
    // The artwork and motion share one crop, including on ultrawide displays.
    const plate = doc.createElement("div");
    layer(plate);

    container.style.backgroundColor = light
      ? winter
        ? "#dbeafa"
        : "#cedde2"
      : winter
      ? "#04243e"
      : "#1b4154";
    Object.assign(plate.style, {
      left: "auto",
      top: "auto",
      right: winter ? "max(-3.6%, -8vh)" : "max(-6%, -13vh)",
      width: winter ? "min(90%, 209vh)" : "min(106%, 234vh)",
      height: winter ? "90%" : "100%",
      maskImage: winter
        ? "linear-gradient(to right,transparent,black 22%),linear-gradient(to bottom,transparent,black 18%)"
        : "linear-gradient(to right,transparent,black 14%)",
      maskComposite: "intersect",
    });
    container.appendChild(plate);
    image.src = light ? wallpapers[winter ? "snowDay" : "mistDay"] : wallpapers[kind];
    image.style.objectPosition = "right bottom";
    plate.appendChild(image);
    if (moving) stop = animateScene(w, plate, kind, light);
    container.appendChild(shade);
  } else {
    image.src = custom;
    image.style.objectPosition = "center";
    // Decode before insertion, and freeze only formats that may contain an animation.
    void image
      .decode()
      .then(() => {
        if (!container.isConnected) return;
        if (image.naturalWidth * image.naturalHeight > 16000000) return onError();
        if (!moving && animatedPhoto(custom)) {
          const still = doc.createElement("canvas");
          layer(still);
          still.style.objectPosition = "center";
          still.width = image.naturalWidth;
          still.height = image.naturalHeight;
          const ctx = still.getContext("2d");
          if (!ctx) return onError();
          ctx.drawImage(image, 0, 0);
          container.appendChild(still);
        } else container.appendChild(image);
        container.appendChild(shade);
      })
      .catch(() => {
        if (container.isConnected) onError();
      });
  }
  return {
    container,
    protect(message: NodeBox | undefined) {
      if (!resize || column === message) return;
      resize.disconnect();
      column = message;
      if (column) {
        resize.observe(column);
        resize.observe(root);
        const scroll = column.closest("[data-testid=agent-chat-scroll]");
        if (scroll) resize.observe(scroll);
      } else shadeTo();
    },
    dispose() {
      resize?.disconnect();
      stop?.();
      container.remove();
    },
  };
}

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

function rgb(hex: string) {
  return (
    "rgb(" +
    hex
      .slice(1)
      .match(/../g)!
      .map((p) => parseInt(p, 16))
      .join(", ") +
    ")"
  );
}

// A long response may have thousands of cells. Paint once per table and avoid
// holding an animation on every cell. Keep any later host edits on teardown.
function paintTable(table: NodeBox, light: boolean, flat: boolean) {
  const stripe = light ? "rgba(34,70,56,.055)" : "rgba(219,233,245,.06)";
  const edits = new Map<NodeBox, { color: string; undo: Action }>();
  const refresh = () => {
    // Streaming Markdown often appends just one row. Leave unchanged cells alone.
    for (const [node, previous] of edits) {
      if (!table.contains(node)) {
        previous.undo();
        edits.delete(node);
      }
    }
    for (const node of [table, ...Array.from(table.querySelectorAll("th,td,tr"))]) {
      const color =
        node === table
          ? light
            ? "rgba(247,251,249,.44)"
            : "rgba(6,15,22,.19)"
          : node.matches("th,tr:nth-child(even)")
          ? stripe
          : "transparent";
      const previous = edits.get(node);
      if (previous?.color === color) continue;
      previous?.undo();
      const changes: { property: string; before: string; after: string }[] = [];
      const apply = (property: string, value: string) => {
        const before = node.style[property];
        if (before === value) return;
        node.style[property] = value;
        changes.push({ property, before, after: node.style[property] });
      };
      apply("backgroundColor", color);
      if (flat)
        for (const side of ["Top", "Left", "Right", "Bottom"]) {
          const property = "border" + side + "Color";
          if (node.style[property]) apply(property, "transparent");
        }
      edits.set(node, {
        color,
        undo() {
          for (const { property, before, after } of changes)
            if (node.style[property] === after) node.style[property] = before;
        },
      });
    }
  };
  refresh();
  return {
    refresh,
    dispose() {
      for (const edit of edits.values()) edit.undo();
      edits.clear();
    },
  };
}

// Style only the shell that encloses known plugin/workspace surfaces. Popovers,
// editors, permission prompts, focus rings and the terminal keep opaque host colors.
function mount(
  w: Browser,
  scheme: Scheme,
  layout: Layout,
  custom: string,
  reduced: boolean,
  onError: Action
): Action {
  const doc = w.document!;
  const p = palettes[scheme],
    light = scheme === "light",
    flat = layout.borderless;
  const hasImage = layout.wallpaper !== "solid";
  const shellColors = new Set([p.background, p.raised, p.sidebar, "#f2f2f2"].map(rgb));
  const current = new Map<NodeBox, { key: string; cancel: Action }>();
  const tables = new Map<NodeBox, ReturnType<typeof paintTable>>();
  const dirty = new Set<NodeBox>();
  let shell: NodeBox | null = null,
    backdrop: ReturnType<typeof background>,
    raf: number | undefined;
  function clear() {
    for (const v of current.values()) v.cancel();
    current.clear();
    backdrop?.dispose();
    backdrop = undefined;
    for (const table of tables.values()) table.dispose();
    tables.clear();
    dirty.clear();
    shell?.removeAttribute("data-t3-layout");
    shell = null;
  }
  const draw = () => {
    raf = undefined;
    const root = doc.querySelector("[data-testid=wide-shell]");
    if (root !== shell || (backdrop && !backdrop.container.isConnected)) clear();
    if (!root) return;
    if (!shell) {
      shell = root;
      root.setAttribute("data-t3-layout", flat ? "borderless" : "classic");
      backdrop = background(w, root, scheme, layout, custom, reduced, onError);
    }
    backdrop?.protect(root.querySelectorAll("[data-testid=assistant-message]")[0]);
    const next = new Map<NodeBox, Frame>();
    const cover = (selector: string, frame: Frame) => {
      for (const n of Array.from(root.querySelectorAll(selector))) {
        next.set(n, { ...next.get(n), ...frame });
      }
    };
    const clearFill = { backgroundColor: "transparent" };
    const noBorder = { borderColor: "transparent" };
    const tint = light ? "rgba(251,252,251,.90)" : "rgba(22,40,53,.92)";
    const marker = light ? "rgba(25,77,69,.13)" : "rgba(214,237,243,.15)";
    const seen = new Set<NodeBox>();
    for (const anchor of Array.from(root.querySelectorAll(paths))) {
      for (let n: NodeBox | null = anchor; n && n !== root && !seen.has(n); n = n.parentElement) {
        seen.add(n);
        if (current.has(n) || shellColors.has(w.getComputedStyle(n).backgroundColor))
          next.set(n, clearFill);
      }
    }
    if (flat) {
      cover(
        "[data-testid=agent-list-panel] > div > div > div:has([data-testid=plugin-sidebar-view]),[data-testid=workspace-tabs-row],[data-testid=composer-dock-header] > div > div > div:has([data-testid=workspace-header-title])",
        { ...clearFill, ...noBorder }
      );
      cover(
        "[data-testid=composer-dock-header] [role=toolbar] > div > [role=button], [data-testid=composer-dock-header] div:has(> [data-testid=workspace-open-in-editor-primary])",
        noBorder
      );
    } else {
      cover(
        "[data-testid=agent-list-panel] > div > div > div:has([data-testid=plugin-sidebar-view])",
        { backgroundColor: light ? "rgba(216,229,226,.38)" : "rgba(23,28,33,.30)" }
      );
    }
    cover("[data-testid=plugin-sidebar-view] [role=tablist]", {
      backgroundColor: light ? "rgba(30,55,52,.065)" : "rgba(1,13,22,.16)",
    });
    cover("[data-testid^=workspace-tab-agent_][aria-selected=true]", {
      ...noBorder,
      backgroundColor: marker,
      borderRadius: "9px",
    });
    cover("[data-testid^=t3-tab-][aria-selected=true]", {
      backgroundColor: light ? "rgba(255,255,255,.85)" : marker,
    });
    // Some desktop touch devices keep close buttons visible. Reserve their
    // actual hit area without masking letters on tabs that have no close button.
    cover(
      "[data-testid^=workspace-tab-agent_] + :has(> [data-testid^=workspace-agent-close-]) > :first-child:has(svg):not(button)",
      { opacity: "0" }
    );
    cover(
      "[data-testid^=workspace-tab-agent_]:has(+ * > [data-testid^=workspace-agent-close-]) > :first-child",
      { paddingRight: "18px" }
    );
    cover("[data-testid=message-input-root] > :first-child > :first-child > :first-child", {
      backgroundColor: hasImage ? tint : light ? p.control : p.raised,
      ...(flat ? noBorder : {}),
      borderRadius: "18px",
    });
    cover("[data-testid=user-message] > :first-child > :first-child", {
      backgroundColor: light ? "rgba(34,83,69,.09)" : "rgba(208,228,244,.10)",
      borderRadius: "16px 6px 16px 16px",
    });
    for (const [table, view] of tables) {
      if (!root.contains(table)) {
        view.dispose();
        tables.delete(table);
      } else if (dirty.has(table)) view.refresh();
    }
    dirty.clear();
    for (const table of Array.from(
      root.querySelectorAll("[data-testid=assistant-message] table")
    )) {
      if (!tables.has(table)) tables.set(table, paintTable(table, light, flat));
    }
    cover(
      "[data-testid=plugin-chat-footer-items] [style*='background-color: " + rgb(p.raised) + "']",
      { backgroundColor: light ? "rgba(255,255,255,.6)" : "rgba(9,18,25,.48)" }
    );
    for (const [n, m] of current)
      if (!next.has(n)) {
        m.cancel();
        current.delete(n);
      }
    for (const [n, frame] of next) {
      const k = JSON.stringify(frame),
        prev = current.get(n);
      if (prev?.key === k) continue;
      prev?.cancel();
      const fx = n.animate([frame, frame], { duration: 1, fill: "both" });
      current.set(n, { key: k, cancel: () => fx.cancel() });
    }
  };
  const refresh = () => {
    if (raf === undefined) raf = w.requestAnimationFrame(draw);
  };
  const observer = new w.MutationObserver((changes) => {
    if (!shell?.isConnected) {
      refresh();
      return;
    }
    for (const c of Array.from(changes)) {
      if (!shell.contains(c.target)) continue;
      if (
        c.type === "attributes" ||
        [...Array.from(c.addedNodes), ...Array.from(c.removedNodes)].some(
          (n) => n.nodeType === 1 && n.namespaceURI !== "http://www.w3.org/2000/svg"
        )
      ) {
        const table = c.target.closest("table");
        if (table) dirty.add(table);
        refresh();
      }
    }
  });
  observer.observe(doc.body, {
    childList: true,
    attributes: true,
    attributeFilter: ["aria-selected"],
    subtree: true,
  });
  draw();
  return () => {
    observer.disconnect();
    if (raf !== undefined) w.cancelAnimationFrame(raf);
    clear();
  };
}

// A shared owner set avoids duplicate layers when the sidebar and composer are on different hosts.
function sync(w: Browser, g: Group) {
  const scheme = Array.from(g.owners.values()).at(-1);
  const layout = scheme && g.values[scheme];
  const photo = layout?.wallpaper === "custom" ? g.custom : "";
  const mounted = g.mounted;
  if (
    mounted &&
    mounted.scheme === scheme &&
    mounted.layout === layout &&
    mounted.custom === photo &&
    mounted.reduced === g.reduced &&
    !g.suppressed &&
    (!photo || g.broken !== photo)
  )
    return;
  mounted?.stop();
  g.mounted = undefined;
  if (!scheme || !layout || g.suppressed || (!layout.borderless && layout.wallpaper === "solid"))
    return;
  const broken = !!photo && g.broken === photo;
  if (broken && !layout.borderless) return;
  const stop = mount(
    w,
    scheme,
    broken ? { ...layout, wallpaper: "solid" } : layout,
    photo,
    g.reduced,
    () => {
      if (photo && photo === g.custom && g.broken !== photo) {
        g.broken = photo;
        notify(w, g);
      }
    }
  );
  g.mounted = { scheme, layout, custom: photo, reduced: g.reduced, stop };
}
export function useBackdrop(scheme: Scheme | undefined, compact: boolean) {
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || compact || !scheme) return;
    const w = globalThis as unknown as Browser;
    if (!w.document?.body?.animate || !w.matchMedia || !w.MutationObserver) return;
    const g = groupFor(w),
      owner = {};
    listen(w, g);
    g.owners.set(owner, scheme);
    sync(w, g);
    return () => {
      g.owners.delete(owner);
      release(w, g);
    };
  }, [scheme, compact]);
}

function useGroup(w: Browser | undefined) {
  const g = w ? groupFor(w) : undefined;
  const snapshot = () => g?.version;
  const subscribe = useCallback(
    (listener: Action) => {
      if (!g || !w) return () => {};
      g.listeners.add(listener);
      listen(w, g);
      return () => {
        g.listeners.delete(listener);
        release(w, g);
      };
    },
    [w, g]
  );
  useSyncExternalStore(subscribe, snapshot, snapshot);
  return g;
}
export function useBackdropActive(scheme: Scheme | undefined, compact: boolean) {
  const g = useGroup(
    Platform.OS === "web" && scheme && !compact ? (globalThis as unknown as Browser) : undefined
  );
  if (!scheme || !g || g.suppressed) return false;
  const layout = g.values[scheme];
  return (
    layout.borderless ||
    (layout.wallpaper !== "solid" && !(layout.wallpaper === "custom" && g.broken))
  );
}
export function useWallpaperPrefs(scheme: Scheme | undefined) {
  const w = Platform.OS === "web" && scheme ? (globalThis as unknown as Browser) : undefined;
  const g = useGroup(w);
  if (!w?.document || !g || !scheme) return null;
  const doc = w.document,
    id = scheme;
  const update = (values: Appearance, photo?: string) => {
    const config = JSON.stringify(values);
    if (photo !== undefined) {
      if (photo) w.localStorage.setItem(photoKey, photo);
      else w.localStorage.removeItem(photoKey);
    }
    try {
      w.localStorage.setItem(layoutKey, config);
    } catch (e) {
      if (photo !== undefined) {
        if (g.custom) w.localStorage.setItem(photoKey, g.custom);
        else w.localStorage.removeItem(photoKey);
      }
      throw e;
    }
    if (photo !== undefined) {
      g.custom = photo;
      g.broken = undefined;
    }
    g.values = values;
    notify(w, g);
  };
  // Serialize read/modify/write across same-origin windows when Web Locks is available.
  const commit = async (run: Action) => {
    const locks = w.navigator?.locks;
    if (locks) await locks.request(layoutKey, run);
    else run();
  };
  const change = (patch: Partial<Layout>, photo?: string) => {
    if (photo === undefined) restore(w, g);
    const next = { ...g.values[id], ...patch };
    if (next.wallpaper === "custom" && !photo && !g.custom) throw new Error("No saved image");
    if (patch.wallpaper !== undefined && g.pending?.scheme === id) g.pending = undefined;
    update({ ...g.values, [id]: next }, photo);
  };
  const kind = g.values[id].wallpaper;
  return {
    ...g.values[id],
    custom: !!g.custom,
    broken: !!g.broken,
    reduced: g.reduced,
    suppressed: g.suppressed,
    animated:
      kind === "snow" ||
      kind === "mist" ||
      (kind === "custom" && !g.broken && animatedPhoto(g.custom)),
    change: (patch: Partial<Layout>) => commit(() => change(patch)),
    reset() {
      g.pending = undefined;
      return commit(() => {
        restore(w, g);
        update(forgetPhoto(g.values), "");
      });
    },
    choose(error: Action) {
      const picker = doc.createElement("input");
      picker.type = "file";
      picker.accept = "image/jpeg,image/webp,image/png,image/apng";
      picker.onchange = () => {
        const file = picker.files?.[0];
        if (!file) return;
        g.pending = undefined;
        if (
          !["image/jpeg", "image/png", "image/apng", "image/webp"].includes(file.type) ||
          file.size > 2 * 1024 * 1024
        )
          return error();
        try {
          restore(w, g);
        } catch {
          return error();
        }
        const request = { scheme: id };
        g.pending = request;
        const failed = () => {
          if (request === g.pending) {
            g.pending = undefined;
            error();
          }
        };
        const reader = new w.FileReader();
        reader.onerror = failed;
        reader.onload = () => {
          if (request !== g.pending) return;
          const url = reader.result;
          if (typeof url !== "string" || !imageType.test(url)) return failed();
          const test = new w.Image();
          test.src = url;
          void test
            .decode()
            .then(() => {
              if (request !== g.pending) return;
              if (test.naturalWidth * test.naturalHeight > 16000000) return failed();
              return commit(() => {
                restore(w, g);
                if (request !== g.pending) return;
                change({ wallpaper: "custom" }, url);
              }).catch(() => {
                g.pending = undefined;
                error();
              });
            })
            .catch(failed);
        };
        reader.readAsDataURL(file);
      };
      picker.click();
    },
  };
}
