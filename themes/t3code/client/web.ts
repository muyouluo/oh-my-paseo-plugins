import { Platform } from "react-native";

import { useCallback, useState, useLayoutEffect, useSyncExternalStore } from "react";
import { palettes, type Scheme } from "./palettes";
import {
  animatedPhoto,
  animationHeader,
  maxPhotoBytes,
  photoMask,
  validPhotoSize,
  readAppearance,
  layoutFor,
  changeAppearance,
  forgetPhoto,
  type Appearance,
  type Layout,
} from "./appearance";
import { boatPose, createScene, sceneWidth, sceneHeight, type Scene, type Brush } from "./scenes";
import { drawFox, fur, type FoxPaint } from "./fox";
import { makeWater, waterWidth, waterHeight, waterX, waterY } from "./water";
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
  getAttribute(k: string): string | null;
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
  onload: Action;
  onerror: Action;
  naturalWidth: number;
  naturalHeight: number;
};
type Fade = { addColorStop(offset: number, color: string): void };
type CanvasNode = LayerNode & {
  toDataURL(type: string, quality: number): string;
  width: number;
  height: number;
  getContext(kind: "2d"): {
    createLinearGradient(x: number, y: number, x1: number, y1: number): Fade;
    save(): void;
    restore(): void;
    translate(x: number, y: number): void;
    rotate(a: number): void;
    getImageData(x: number, y: number, width: number, height: number): { data: Uint8ClampedArray };
    drawImage(
      i: ImageNode,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      x: number,
      y: number,
      w: number,
      h: number
    ): void;
    createImageData(width: number, height: number): { data: Uint8ClampedArray };
    putImageData(image: { data: Uint8ClampedArray }, x: number, y: number): void;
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
    fill(path?: unknown): void;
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
const groupKey = Symbol.for("t3code.appearance.v5");
type Group = {
  listeners: Set<Action>;
  values: Appearance;
  custom: string;
  photoKey: string;
  animated: boolean;
  owners: Map<object, Scheme>;
  mounted?: {
    scheme: Scheme;
    layout: Layout;
    stop: Action;
    updateMask: (next: Layout) => void;
    custom: string;
    reduced: boolean;
  };
  first: Scheme;
  playhead: Record<Scene, number>;
  pending?: object;
  stopListening?: Action;
  broken?: string;
  reduced: boolean;
  suppressed: boolean;
  version: number;
};
type Picked = {
  type: string;
  size: number;
  slice(start: number, end: number, type: string): Picked;
  arrayBuffer(): Promise<ArrayBuffer>;
};
type StorageChange = { key: string | null };
interface Browser {
  Path2D: new (path: string) => unknown;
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
  indexedDB: { open(name: string, version: number): OpenRequest };
  URL: { createObjectURL(blob: Picked): string; revokeObjectURL(url: string): void };
  crypto: { getRandomValues(input: Uint32Array): Uint32Array };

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
const legacyKey = "t3code.appearance.v2";
const layoutKey = "t3code.appearance.v3";
const imageType = /^data:image\/(?:jpeg|webp|png|apng);base64,/;

const photoTypes = ["image/jpeg", "image/png", "image/apng", "image/webp"];
// Keep only a short revision in settings. Store the original bytes separately
// so large photos and animations don't compete with Paseo's preferences.
type StoredPhoto = { blob: Picked; animated: boolean };
type PhotoStore = {
  get(key: string): { result?: StoredPhoto };
  put(value: StoredPhoto, key: string): void;
  delete(key: string): void;
};
type PhotoDatabase = {
  createObjectStore(name: string): void;
  close(): void;
  transaction(
    name: string,
    mode: "readonly" | "readwrite"
  ): {
    objectStore(name: string): PhotoStore;
    oncomplete: Action;
    onabort: Action;
  };
};
type OpenRequest = {
  result: PhotoDatabase;
  onupgradeneeded: Action;
  onsuccess: Action;
  onerror: Action;
  onblocked: Action;
};
const photoPrefix = "idb:";
function photoRecord(w: Browser, key: string, write?: StoredPhoto | null) {
  return new Promise<StoredPhoto | undefined>((resolve, reject) => {
    const open = w.indexedDB.open("t3code.wallpaper", 1);
    let blocked = false;
    open.onblocked = () => {
      blocked = true;
      reject(new Error("Storage unavailable"));
    };
    open.onupgradeneeded = () => open.result.createObjectStore("photos");
    open.onerror = () => reject(new Error("Cannot open wallpaper storage"));
    open.onsuccess = () => {
      const db = open.result;
      try {
        if (blocked) return;
        const tx = db.transaction("photos", write === undefined ? "readonly" : "readwrite");
        const store = tx.objectStore("photos");
        const read = write === undefined ? store.get(key) : undefined;
        if (write === null) store.delete(key);
        else if (write) store.put(write, key);
        tx.oncomplete = () => resolve(read?.result);
        tx.onabort = () => reject(new Error("Wallpaper storage failed"));
      } catch (error) {
        reject(error);
      } finally {
        db.close();
      }
    };
  });
}

function releasePhoto(w: Browser, g: Group) {
  if (g.custom.startsWith("blob:")) w.URL.revokeObjectURL(g.custom);
  g.custom = "";
  g.animated = false;
  g.photoKey = "";
  g.broken = undefined;
}

function setPhoto(w: Browser, g: Group, key: string, photo?: { url: string; animated: boolean }) {
  releasePhoto(w, g);
  g.photoKey = key;
  if (!key) return;
  if (imageType.test(key)) {
    g.custom = key;
    g.animated = animatedPhoto(key);
    return;
  }
  if (photo) {
    g.custom = photo.url;
    g.animated = photo.animated;
    return;
  }
  // A second window may replace or remove the picture while a read is pending.
  void photoRecord(w, key)
    .then((saved) => {
      if (g.photoKey !== key || g.custom) return;
      if (!saved || !photoTypes.includes(saved.blob.type) || saved.blob.size > maxPhotoBytes)
        throw new Error("Missing photo");
      setPhoto(w, g, key, { url: w.URL.createObjectURL(saved.blob), animated: saved.animated });
      notify(w, g);
    })
    .catch(() => {
      if (g.photoKey !== key || g.custom) return;
      g.broken = key;
      notify(w, g);
    });
}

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
  const custom = raw && (imageType.test(raw) || raw.startsWith(photoPrefix)) ? raw : "";
  const stored = w.localStorage.getItem(layoutKey);
  const values = readAppearance(stored ?? w.localStorage.getItem(legacyKey), !!custom, g.first);
  const different = custom !== g.photoKey;
  if (!different && JSON.stringify(values) === JSON.stringify(g.values)) return;
  if (values.wallpaper !== g.values.wallpaper) g.pending = undefined;
  if (different) {
    g.pending = undefined;
    setPhoto(w, g, custom);
  }
  g.values = values;
  notify(w, g);
}
function groupFor(w: Browser, first: Scheme): Group {
  const existing = w[groupKey];
  if (existing) return existing;
  const g: Group = {
    listeners: new Set(),
    owners: new Map(),
    playhead: { mist: 0, snow: 0 },
    first,
    values: readAppearance(null, false, first),
    custom: "",
    photoKey: "",
    animated: false,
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
  // Pin the first active legacy wallpaper once, even across full page reloads.
  try {
    if (!w.localStorage.getItem(layoutKey) && w.localStorage.getItem(legacyKey)) {
      w.localStorage.setItem(layoutKey, JSON.stringify(g.values));
    }
  } catch {
    /* A full or disabled store leaves the in-memory selection usable. */
  }
  media();
}
function release(w: Browser, g: Group) {
  sync(w, g);
  if (!g.listeners.size && !g.owners.size) {
    g.pending = undefined;
    g.stopListening?.();
    releasePhoto(w, g);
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

type Painter = NonNullable<ReturnType<CanvasNode["getContext"]>>;
function foxArtist(w: Browser, ctx: Painter, day: boolean) {
  const patterns = new Map<string, Fade>();
  for (const [name, [x1, y1, x2, y2, start, mid, end]] of Object.entries(fur)) {
    const tint = ctx.createLinearGradient(x1, y1, x2, y2);
    tint.addColorStop(0, start);
    tint.addColorStop(0.53, mid);
    tint.addColorStop(1, end);
    patterns.set(name, tint);
  }
  const brush: FoxPaint = {
    save: () => ctx.save(),
    restore: () => ctx.restore(),
    translate: (x, y) => ctx.translate(x, y),
    rotate: (a) => ctx.rotate(a),
    path(color, d) {
      ctx.fillStyle = patterns.get(color) ?? color;
      ctx.fill(new w.Path2D(d));
    },
    oval(color, x, y, rx, ry) {
      ctx.fillStyle = patterns.get(color) ?? color;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    },
  };
  return (t: number) => drawFox(brush, t, day);
}
function lakeArtist(w: Browser, ctx: Painter, day: boolean, image: ImageNode) {
  const surface = w.document!.createElement("canvas");
  surface.width = waterWidth;
  surface.height = waterHeight;
  const grid = surface.getContext("2d");
  if (!grid) return;
  grid.drawImage(
    image,
    waterX,
    waterY,
    sceneWidth - waterX,
    sceneHeight - waterY,
    0,
    0,
    waterWidth,
    waterHeight
  );
  const pixels = grid.createImageData(waterWidth, waterHeight);
  const samples = grid.getImageData(0, 0, waterWidth, waterHeight).data;
  if (!samples[3]) return;
  const water = makeWater(day, samples);
  return (t: number) => {
    const boat = boatPose(t);
    water(t, pixels.data, boat.x, boat.lamp * (day ? 0.5 : 1));
    grid.putImageData(pixels, 0, 0);
    ctx.drawImage(surface, waterX, waterY, sceneWidth - waterX, sceneHeight - waterY);
  };
}
function animateScene(
  w: Browser,
  parent: NodeBox,
  image: ImageNode,
  darkUI: boolean,
  scene: Scene,
  light: boolean,
  moving: boolean,
  playhead: Record<Scene, number>
): Action {
  const doc = w.document!,
    canvas = doc.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  layer(canvas);
  canvas.style.objectPosition = "right bottom";
  canvas.width = sceneWidth;
  canvas.height = sceneHeight;
  canvas.setAttribute(moving ? "data-t3-" + scene : "data-t3-still", "true");
  parent.appendChild(canvas);
  let foreground = scene === "snow" ? foxArtist(w, ctx, light) : undefined;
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
    skiff(x, y, roll, stroke) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(roll);
      ctx.globalAlpha = 1;
      for (const side of [-1, 1]) {
        const tip = side * (34 - 2.6 * stroke);
        const dip = -0.8 + 1.4 * stroke;
        ctx.lineWidth = 1;
        ctx.strokeStyle = light ? "#6f5340" : "#112c38";
        ctx.beginPath();
        ctx.moveTo(side * 9, -5.6);
        ctx.lineTo(tip, dip);
        ctx.stroke();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.ellipse(tip, dip, 3.1, 0.82, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = light ? "#f3f3e8" : "#92c6d4";
        ctx.globalAlpha = 0.38 + 0.22 * stroke;
        ctx.beginPath();
        ctx.ellipse(tip, 1.4 - roll * tip, 6 + stroke * 2, 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      const fill = (ink: string, path: string) => {
        ctx.fillStyle = ink;
        ctx.fill(new w.Path2D(path));
      };
      fill(light ? "#384648" : "#092432", "M-15 -9 Q0 -4 15 -9 L11 -1 Q0 1 -11 -1 Z");
      fill("#b48551", "M-12 -8 Q2 -5 14 -8 Q7 -3 -3 -5Z");
      fill(light ? "#374149" : "#091d29", "M-8 -6 Q-5 -17 -2 -12 L1 -5Z");
      fill("#e3ae67", "M-3 -12 L1 -6 -2 -7Z");
      fill("#293640", "M-7 -13 L-4 -16 -1 -13Z");
      fill("#b18355", "M5 -6 L5 -11 7 -11 7 -6Z");
      ctx.restore();
    },
    wing(x, y, width, lift, alpha, bank) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(bank);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = darkUI && !light ? "#c1d7df" : "#021928";
      ctx.beginPath();
      ctx.moveTo(-width, -lift);
      ctx.quadraticCurveTo(-width * 0.47, -lift - 1.4, 0, -0.65);
      ctx.quadraticCurveTo(width * 0.52, -lift - 1.4, width, -lift);
      ctx.quadraticCurveTo(width * 0.57, -lift + 0.74, 0, 1.9);
      ctx.quadraticCurveTo(-width * 0.51, -lift + 0.72, -width, -lift);
      ctx.fill();
      ctx.restore();
    },
  };
  const draw = createScene(scene, brush, light);
  let raf: number | undefined,
    prior = 0,
    elapsed = playhead[scene];
  const interval = scene === "mist" ? 1000 / 20 : 1000 / 30;
  function render() {
    if (!ctx || !foreground) return;
    ctx.clearRect(0, 0, sceneWidth, sceneHeight);
    ctx.globalAlpha = 1;
    foreground(elapsed);
    draw(elapsed);
  }
  const tick = (ms: number) => {
    if (doc.hidden || !canvas.isConnected) {
      raf = undefined;
      return;
    }
    raf = w.requestAnimationFrame(tick);
    if (ms - prior < interval - 0.5) return;
    elapsed += Math.min(90, ms - prior) * 0.001;
    prior = ms;
    playhead[scene] = elapsed;
    render();
  };
  function visible() {
    if (raf !== undefined) w.cancelAnimationFrame(raf);
    prior = 0;
    raf = doc.hidden ? undefined : w.requestAnimationFrame(tick);
  }
  function start() {
    render();
    if (!moving || !foreground) return;
    doc.addEventListener("visibilitychange", visible);
    visible();
  }
  if (scene === "mist") {
    // Sample the bundled WebP once. Restricted browsers can still animate
    // the birds, mist and lamp over the original painting.
    void image.decode().then(
      () => {
        if (!canvas.isConnected) return;
        try {
          foreground = lakeArtist(w, ctx, light, image);
        } catch {
          // The browser may prohibit reading pixels, even on a local canvas.
        }
        if (!foreground) {
          delete brush.skiff;
          foreground = () => {};
        }
        start();
      },
      () => canvas.remove()
    );
  } else start();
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
  animated: boolean,
  reduce: boolean,
  onError: Action,
  playhead: Record<Scene, number>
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
  const day = layout.lighting === "day";
  const local = kind === "custom",
    winter = kind === "snow";
  const tone = (a: number) => "rgba(" + (light ? "249,250,248" : "15,24,32") + "," + a + ")";
  let column: NodeBox | undefined;
  // One uninterrupted wash across sky and ground, even when the palette
  // and the scene use opposite lighting. Only the slope follows free space.
  function shadeTo(space: number) {
    if (local) {
      shade.style.backgroundColor = photoMask(layout, scheme);
      return;
    }
    const free = Math.min(1, Math.max(0, (space - 0.06) / 0.12));
    const margin = (safe: number, open: number) => safe + free * (open - safe);
    const top = "linear-gradient(to bottom," + tone(light ? 0.3 : 0.38) + ",transparent 21%)";
    if (light && !day) {
      const blue = (a: number) => "rgba(227,239,251," + a + ")";
      shade.style.backgroundImage = [
        top,
        "linear-gradient(108deg," +
          tone(0.93) +
          "," +
          blue(0.85) +
          " 48%," +
          blue(margin(0.8, 0.69)) +
          " 72%," +
          blue(margin(0.76, 0.3)) +
          " 100%)",
      ].join(",");
      return;
    }
    const center = light ? 0.36 : day ? 0.81 : winter ? 0.39 : 0.34;
    if (winter && day === light) {
      // Keep the brightest snow under long messages muted. Let the entire
      // sky open up over the remaining space instead of cutting out the tree.
      const end = Math.min(0.94, Math.max(0.71, 1 - space));
      const edge = Math.min(1, Math.max(0, (space - 0.028) / 0.11));
      const safe = light ? 0.6 : 0.76;
      const right = safe + edge * ((light ? 0.035 : 0.06) - safe);
      const stop = (pos: number, a: number) => tone(a) + " " + 100 * pos + "%";
      const wash =
        "linear-gradient(90deg," +
        [
          stop(0.33, center + (safe - center) * (1 - edge)),
          stop(end - 0.15, safe - 0.04),
          stop(end - 0.036, safe),
          stop(end, safe - 0.034 * edge),
          stop(end + (1 - end) * 0.44, safe + (right - safe) * 0.56),
          stop(end + (1 - end) * 0.84, safe + (right - safe) * 0.945),
          stop(1, right),
        ].join(",") +
        ")";
      shade.style.backgroundImage = [top, wash].join(",");
      return;
    }
    const safe = light ? 0.69 : day ? 0.83 : 0.72;
    const edge = margin(safe, day && !light ? 0.42 : 0.04);
    const mid = margin(safe, center);
    const bottom =
      "linear-gradient(to top," + tone(light ? 0.14 : winter ? 0.54 : 0.24) + ",transparent 23%)";
    shade.style.backgroundImage = [
      top,
      bottom,
      "linear-gradient(103deg," +
        tone(center) +
        "," +
        tone(center) +
        " 48%," +
        tone(mid) +
        " 72%," +
        tone(edge) +
        ")",
    ].join(",");
  }
  shadeTo(0.08);
  const resize =
    w.ResizeObserver && !local
      ? new w.ResizeObserver(() => {
          if (!column?.isConnected) return;
          const bounds = column.getBoundingClientRect(),
            viewport = root.getBoundingClientRect();
          if (bounds.width > 0 && viewport.width > 0)
            shadeTo((viewport.right - bounds.right) / viewport.width);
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

    container.style.backgroundColor = day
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
      width: winter ? "min(90%, 209vh)" : "min(106%, 194vh)",
      height: winter ? "90%" : "100%",
      maskImage: winter
        ? "linear-gradient(to right,transparent,black 22%),linear-gradient(to bottom,transparent,black 18%)"
        : "linear-gradient(to right,transparent,black 14%)",
      maskComposite: "intersect",
    });
    container.appendChild(plate);
    image.src = day ? wallpapers[winter ? "snowDay" : "mistDay"] : wallpapers[kind];
    image.style.objectPosition = "right bottom";
    if (light && !day && winter) image.style.filter = "saturate(1.2) brightness(1.14)";
    plate.appendChild(image);
    stop = animateScene(w, plate, image, !light, kind, day, moving, playhead);
    container.appendChild(shade);
  } else {
    image.src = custom;
    image.style.objectPosition = "center";
    // Decode before insertion, and freeze only formats that may contain an animation.
    void image
      .decode()
      .then(() => {
        if (!container.isConnected) return;
        if (!validPhotoSize(image.naturalWidth, image.naturalHeight)) return onError();
        if (!moving && animated) {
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
    updateMask(next: Layout) {
      if (local) shade.style.backgroundColor = photoMask(next, scheme);
    },
    protect(message: NodeBox | undefined) {
      if (!resize || column === message) return;
      resize.disconnect();
      column = message;
      if (column) {
        resize.observe(column);
        resize.observe(root);
        const scroll = column.closest("[data-testid=agent-chat-scroll]");
        if (scroll) resize.observe(scroll);
      } else shadeTo(0.08);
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
function paintTable(
  w: Browser,
  table: NodeBox,
  light: boolean,
  flat: boolean,
  hostColors: Set<string>
) {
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
  // The host can apply theme tokens after mounting the new palette. Only
  // reapply our paint to cells that the host has recolored during the switch.
  const paletteChanges = new w.MutationObserver((records) => {
    let changed = false;
    for (const { target } of Array.from(records)) {
      const paint = edits.get(target);
      if (!paint || !hostColors.has(target.style.backgroundColor)) continue;
      paint.undo();
      edits.delete(target);
      changed = true;
    }
    if (changed) refresh();
  });
  paletteChanges.observe(table, {
    subtree: true,
    attributes: true,
    childList: false,
    attributeFilter: ["style"],
  });
  return {
    refresh,
    dispose() {
      paletteChanges.disconnect();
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
  animated: boolean,
  reduced: boolean,
  onError: Action,
  playhead: Record<Scene, number>
) {
  const doc = w.document!;
  const p = palettes[scheme],
    light = scheme === "light",
    flat = layout.borderless;
  const hasImage = layout.wallpaper !== "solid";
  const shellColors = new Set([p.background, p.raised, p.sidebar, "#f2f2f2"].map(rgb));
  const tableColors = new Set([p.control, p.background, p.raised, p.surface3, p.surface4].map(rgb));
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
      backdrop = background(w, root, scheme, layout, custom, animated, reduced, onError, playhead);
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
      if (!tables.has(table)) tables.set(table, paintTable(w, table, light, flat, tableColors));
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
  return {
    updateMask(next: Layout) {
      layout = next;
      backdrop?.updateMask(next);
    },
    stop() {
      observer.disconnect();
      if (raf !== undefined) w.cancelAnimationFrame(raf);
      clear();
    },
  };
}

// A shared owner set avoids duplicate layers when the sidebar and composer are on different hosts.
function sync(w: Browser, g: Group) {
  const scheme = Array.from(g.owners.values()).at(-1);
  const layout = scheme && layoutFor(g.values, scheme);
  const photo = layout?.wallpaper === "custom" ? g.custom : "";
  const mounted = g.mounted;
  if (
    mounted &&
    mounted.scheme === scheme &&
    layout &&
    mounted.layout.wallpaper === layout.wallpaper &&
    mounted.layout.lighting === layout.lighting &&
    mounted.layout.motion === layout.motion &&
    mounted.layout.borderless === layout.borderless &&
    mounted.custom === photo &&
    mounted.reduced === g.reduced &&
    !g.suppressed &&
    (!photo || g.broken !== photo)
  ) {
    if (
      photo &&
      (layout.maskEnabled !== mounted.layout.maskEnabled ||
        layout.maskPercent !== mounted.layout.maskPercent)
    ) {
      mounted.updateMask(layout);
      mounted.layout = layout;
    }
    return;
  }
  mounted?.stop();
  g.mounted = undefined;
  if (!scheme || !layout || g.suppressed || (!layout.borderless && layout.wallpaper === "solid"))
    return;
  const broken = layout.wallpaper === "custom" && (!photo || g.broken === photo);
  if (broken && !layout.borderless) return;
  const layer = mount(
    w,
    scheme,
    broken ? { ...layout, wallpaper: "solid" } : layout,
    photo,
    g.animated,
    g.reduced,
    () => {
      if (photo && photo === g.custom && g.broken !== photo) {
        g.broken = photo;
        notify(w, g);
      }
    },
    g.playhead
  );
  g.mounted = { scheme, layout, custom: photo, reduced: g.reduced, ...layer };
}
export function useBackdrop(scheme: Scheme | undefined, compact: boolean) {
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || compact || !scheme) return;
    const w = globalThis as unknown as Browser;
    if (!w.document?.body?.animate || !w.matchMedia || !w.MutationObserver) return;
    const g = groupFor(w, scheme),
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

function useGroup(w: Browser | undefined, scheme: Scheme | undefined) {
  const g =
    w?.document && scheme && typeof w.matchMedia === "function" ? groupFor(w, scheme) : undefined;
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
    Platform.OS === "web" && scheme && !compact ? (globalThis as unknown as Browser) : undefined,
    scheme
  );
  if (!scheme || !g || g.suppressed) return false;
  const layout = layoutFor(g.values, scheme);
  return (
    layout.borderless ||
    (layout.wallpaper !== "solid" && !(layout.wallpaper === "custom" && (!g.custom || g.broken)))
  );
}
export function useWallpaperPrefs(scheme: Scheme | undefined) {
  const w = Platform.OS === "web" && scheme ? (globalThis as unknown as Browser) : undefined;
  const g = useGroup(w, scheme);
  if (!w?.document || !g || !scheme) return null;
  const doc = w.document,
    id = scheme;
  const update = (
    values: Appearance,
    photo?: { key: string; url: string; animated: boolean } | null
  ) => {
    const previous = g.photoKey;
    if (photo !== undefined) {
      if (photo) w.localStorage.setItem(photoKey, photo.key);
      else w.localStorage.removeItem(photoKey);
    }
    try {
      w.localStorage.setItem(layoutKey, JSON.stringify(values));
    } catch (e) {
      if (photo !== undefined) {
        if (previous) w.localStorage.setItem(photoKey, previous);
        else w.localStorage.removeItem(photoKey);
      }
      throw e;
    }
    if (photo !== undefined) {
      setPhoto(w, g, photo?.key ?? "", photo ?? undefined);
      if (previous.startsWith(photoPrefix)) void photoRecord(w, previous, null).catch(() => {});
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
  const kind = g.values.wallpaper;
  return {
    ...layoutFor(g.values, id),
    custom: !!g.photoKey,
    importing: !!g.pending,
    preview: kind === "custom" && !g.broken ? g.custom : "",
    broken: !!g.broken,
    reduced: g.reduced,
    suppressed: g.suppressed,
    animated: kind === "snow" || kind === "mist" || (kind === "custom" && !g.broken && g.animated),
    change: (patch: Partial<Layout>) =>
      commit(() => {
        restore(w, g);
        const next = changeAppearance(g.values, id, patch);
        if (next.wallpaper === "custom" && !g.photoKey) throw new Error("No saved image");
        if (patch.wallpaper !== undefined) g.pending = undefined;
        update(next);
      }),
    reset() {
      g.pending = undefined;
      return commit(() => {
        restore(w, g);
        update(forgetPhoto(g.values), null);
      });
    },
    choose(error: (reason: string) => void) {
      const picker = doc.createElement("input");
      picker.type = "file";
      picker.accept = photoTypes.join(",");
      picker.onchange = async () => {
        const file = picker.files?.[0];
        if (!file) return;
        g.pending = undefined;
        if (!photoTypes.includes(file.type)) return error("请选择 JPG、PNG、APNG 或 WebP 图片");
        if (file.size > maxPhotoBytes) return error("图片超过 32 MB，请选择较小的文件");
        try {
          restore(w, g);
        } catch {
          return error("无法读取本机壁纸设置");
        }
        const request = {};
        g.pending = request;
        notify(w, g);
        let message = "图片无法读取，请检查文件格式";
        let staged = "";
        let url = "";
        try {
          // Slice off the local file name. Keep the original encoded bytes, including animation.
          const blob = file.slice(0, file.size, file.type);
          url = w.URL.createObjectURL(blob);
          const test = new w.Image();
          // Check the intrinsic dimensions before requesting a full pixel buffer.
          await new Promise<void>((resolve, reject) => {
            test.onload = () => resolve();
            test.onerror = () => reject(new Error("Unreadable image"));
            test.src = url;
          });
          if (request !== g.pending) return;
          if (!validPhotoSize(test.naturalWidth, test.naturalHeight)) {
            message = "图片超过 4800 万像素，请降低分辨率";
            throw new Error("Too many pixels");
          }
          await test.decode();
          if (request !== g.pending) return;
          const webp = blob.type === "image/webp";
          let animated = false;
          if (blob.type !== "image/jpeg") {
            const header = new Uint8Array(
              await (webp ? blob.slice(0, 21, blob.type) : blob).arrayBuffer()
            );
            animated = animationHeader(webp, header.length, (offset) => header[offset]);
          }
          if (request !== g.pending) return;
          message = "无法保存图片，请检查本机存储空间和权限";
          const key = photoPrefix + w.crypto.getRandomValues(new Uint32Array(4)).join("-");
          const value = { blob, animated };
          await photoRecord(w, key, value);
          staged = key;
          await commit(() => {
            restore(w, g);
            if (request !== g.pending) return;
            // Hand off the decoded URL so the background can reuse the same image.
            update(changeAppearance(g.values, id, { wallpaper: "custom" }), { key, url, animated });
            staged = "";
            url = "";
          });
        } catch {
          if (g.pending === request) error(message);
        } finally {
          if (url) w.URL.revokeObjectURL(url);
          if (staged) void photoRecord(w, staged, null).catch(() => {});
          if (g.pending === request) {
            g.pending = undefined;
            notify(w, g);
          }
        }
      };
      picker.click();
    },
  };
}

// Cross-host layouts cannot be closed by the sidebar installation. During the
// local undo period leave the actual tabs to Paseo. Only collapse an inactive,
// unambiguous tab in the visible strip, and put it back on cleanup.
function stripTab(agentId: string) {
  if (Platform.OS !== "web" || !/^[a-z0-9_-]+$/i.test(agentId)) return;
  const doc = (globalThis as unknown as Browser).document;
  const tabs = doc?.body.querySelectorAll(
    `[data-testid="workspace-tabs-scroll"] [data-testid="workspace-tab-agent_${agentId}"]`
  );
  if (tabs?.length === 1 && tabs[0].getBoundingClientRect().width) return tabs[0];
}

export function neighborTab(id: string, idle: readonly string[]) {
  const current = stripTab(id);
  if (!current?.matches('[aria-selected="true"]')) return;
  const strip = current.closest('[data-testid="workspace-tabs-scroll"]');
  const buttons = Array.from(
    strip?.querySelectorAll('[data-testid^="workspace-tab-agent_"]') ?? []
  );
  const index = buttons.indexOf(current);
  if (index < 0) return;
  const choices = new Set(idle);
  for (let n = 1; n < buttons.length; n++) {
    for (const button of [buttons[index + n], buttons[index - n]]) {
      const key = button?.getAttribute("data-testid")?.slice("workspace-tab-agent_".length);
      if (
        key &&
        choices.has(key) &&
        button.getBoundingClientRect().width &&
        button.matches('[aria-selected="false"]')
      )
        return key;
    }
  }
}

export function collapsePendingTab(id: string) {
  const button = stripTab(id);
  if (!button?.matches('[aria-selected="false"]')) return;
  const item = button.closest('[data-testid="workspace-tabs-scroll"] > div > div');
  if (!item || item.querySelectorAll('[data-testid^="workspace-tab-"]').length !== 1) return;
  const display = item.style.display;
  item.style.display = "none";
  return () => {
    if (item.style.display === "none") item.style.display = display;
  };
}

// A small still preview also respects reduced motion for animated files.
export function usePhotoSample(source: string) {
  const [sample, setSample] = useState<{ source: string; url: string }>();
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || !source) return;
    const w = globalThis as unknown as Browser;
    const image = new w.Image();
    let active = true;
    image.src = source;
    void image
      .decode()
      .then(() => {
        if (!active) return;
        const canvas = w.document!.createElement("canvas");
        const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(
          image,
          0,
          0,
          image.naturalWidth,
          image.naturalHeight,
          0,
          0,
          canvas.width,
          canvas.height
        );
        setSample({ source, url: canvas.toDataURL("image/webp", 0.88) });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [source]);
  return sample?.source === source ? sample.url : null;
}

export function maskKeys(value: number, set: (next: number) => void) {
  if (Platform.OS !== "web") return {};
  return {
    tabIndex: 0 as const,
    onKeyDown(e: KeyEvent) {
      const direction = ["ArrowUp", "ArrowRight"].includes(e.key)
        ? 1
        : ["ArrowDown", "ArrowLeft"].includes(e.key)
        ? -1
        : 0;
      if (!direction && e.key !== "Home" && e.key !== "End") return;
      e.preventDefault();
      e.stopPropagation();
      set(
        e.key === "Home" ? 0 : e.key === "End" ? 100 : Math.max(0, Math.min(100, value + direction))
      );
    },
  };
}

// Update only the existing tint during a drag. Persist once on release.
export function useMaskPreview(source: string, percent: number | null) {
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || percent === null || !source) return;
    const w = globalThis as unknown as Browser;
    const current = w[groupKey]?.mounted;
    if (!current || current.custom !== source) return;
    current.updateMask({ ...current.layout, maskEnabled: percent > 0, maskPercent: percent });
    return () => current.updateMask(current.layout);
  }, [source, percent]);
}
