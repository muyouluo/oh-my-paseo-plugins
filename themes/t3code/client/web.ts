import { Platform } from "react-native";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { palettes, type Scheme } from "./palettes";
import { readAppearance, forgetPhoto, type Appearance, type Layout } from "./appearance";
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
  appendChild(node: LayerNode): void;
  animate(frames: Frame[], opts: { duration: number; fill: string }): { cancel: Action };
}
type LayerNode = NodeBox & { style: Record<string, string>; remove(): void };
type ImageNode = LayerNode & {
  src: string;
  alt: string;
  decode(): Promise<void>;
  naturalWidth: number;
  naturalHeight: number;
};
type CanvasNode = LayerNode & {
  width: number;
  height: number;
  getContext(kind: "2d"): {
    drawImage(i: ImageNode, x: number, y: number): void;
    clearRect(x: number, y: number, w: number, h: number): void;
    beginPath(): void;
    arc(x: number, y: number, r: number, a: number, b: number): void;
    fill(): void;
    fillStyle: string;
    globalAlpha: number;
  } | null;
};
type Change = {
  type: string;
  addedNodes: ArrayLike<{ nodeType: number; namespaceURI: string }>;
  removedNodes: ArrayLike<{ nodeType: number; namespaceURI: string }>;
};
const groupKey = Symbol.for("t3code.appearance.v2");
type Group = {
  listeners: Set<Action>;
  values: Appearance;
  custom: string;
  owners: Map<object, Scheme>;
  mounted?: { scheme: Scheme; layout: Layout; stop: Action };
  pending: number;
};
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
const imageType = /^data:image\/(?:jpeg|webp|png);base64,/;
function groupFor(w: Browser): Group {
  const existing = w[groupKey];
  if (existing) return existing;
  let custom = "",
    prefs = null;
  try {
    const saved = w.localStorage.getItem(photoKey);
    if (saved && imageType.test(saved)) custom = saved;
    prefs = w.localStorage.getItem(layoutKey);
  } catch {
    /* Private profiles can still display the default palette. */
  }
  return (w[groupKey] = {
    listeners: new Set(),
    owners: new Map(),
    values: readAppearance(prefs, !!custom),
    custom,
    pending: 0,
  });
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

// The same scene as the animated wallpaper, rendered only while visible.
// Keep the canvas in illustration coordinates so the bulbs stay on the tree at any scale.
function snowfall(w: Browser, root: NodeBox, light: boolean): Action {
  const doc = w.document!;
  const canvas = doc.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => {};
  layer(canvas);
  canvas.width = 1672;
  canvas.height = 941;
  canvas.setAttribute("data-t3-snow", "true");
  root.appendChild(canvas);
  const lamps = [
    [1602, 423],
    [1619, 436],
    [1667, 439],
    [1664, 489],
    [1638, 508],
    [1617, 522],
    [1596, 532],
    [1571, 542],
    [1552, 555],
    [1567, 565],
    [1590, 577],
    [1617, 590],
    [1647, 595],
    [1669, 598],
    [1519, 665],
    [1548, 676],
    [1570, 693],
    [1596, 707],
    [1621, 720],
    [1658, 739],
    [1502, 726],
    [1515, 770],
  ];
  const flakes = Array.from({ length: 212 }, (_, i) => {
    const depth = Math.random() ** 2;
    return {
      x: i % 5 ? Math.random() * 1752 - 40 : 1370 + Math.random() * 335,
      y: Math.random() * 960,
      speed: 31 + depth * 115,
      size: 0.65 + depth * 1.8,
      alpha: (0.31 + 0.54 * depth) * (light ? 0.65 : 1),
    };
  });
  let raf: number | undefined,
    prior = 0;
  const dot = (x: number, y: number, r: number, opacity: number) => {
    ctx.globalAlpha = opacity;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const tick = (ms: number) => {
    raf = w.requestAnimationFrame(tick);
    if (ms - prior < 40) return;
    const dt = Math.min(80, ms - prior) / 1000;
    prior = ms;
    const t = ms / 1000;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = light ? "#7193aa" : "#e7f6ff";
    for (const f of flakes) {
      f.y = (f.y + f.speed * dt) % 960;
      const x = f.x + 12 * Math.sin(t * 1.3 + f.x + f.y * 0.009) - 0.04 * f.y;
      dot(x, f.y - 10, f.size, f.alpha * (x > 1340 ? 1 : 0.62));
    }
    ctx.fillStyle = "#ffed9b";
    lamps.forEach(([x, y], i) => {
      const a = (0.5 + 0.5 * Math.cos(2.1 * t - i * 0.78)) ** 4;
      dot(x, y, 10, a * 0.18);
      dot(x, y, 5, a * 0.58);
    });
    const a = (0.5 + 0.5 * Math.sin(t * 2.1)) ** 3;
    for (let r = 4; r <= 44; r += 4) dot(1622, 363, r, 0.08 * a);
  };
  function visibility() {
    if (raf !== undefined) w.cancelAnimationFrame(raf);
    raf = doc.hidden ? undefined : w.requestAnimationFrame(tick);
  }
  doc.addEventListener("visibilitychange", visibility);
  visibility();
  return () => {
    doc.removeEventListener("visibilitychange", visibility);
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
  reduce: boolean
): Action {
  const { wallpaper: kind } = layout;
  if (kind === "solid") return () => {};
  const doc = w.document!;
  const light = scheme === "light",
    moving = layout.motion && !reduce;
  const container = doc.createElement("div"),
    image = doc.createElement("img"),
    shade = doc.createElement("div");
  layer(container);
  layer(image);
  layer(shade);
  container.setAttribute("data-t3-wallpaper", kind);
  container.style.overflow = "hidden";
  const customImage = kind === "custom";
  const tint = light ? "249,250,248" : "15,24,32";
  // Keep the writing area quiet. A local picture may have bright detail anywhere.
  const base = light ? 0.9 : customImage ? 0.85 : kind === "snow" ? 0.29 : 0.4;
  const edge = customImage ? (light ? 0.79 : 0.75) : light ? 0.26 : 0.05;
  const tone = (opacity: number) => "rgba(" + tint + "," + opacity + ")";
  // Keep title controls and narrow reading columns above the most detailed edge.
  shade.style.backgroundImage = [
    "linear-gradient(to bottom," + tone(light ? 0.78 : 0.5) + ",transparent 16%)",
    "linear-gradient(to top," + tone(light ? 0.33 : 0.45) + ",transparent 12%)",
    "linear-gradient(to right," +
      tone(base) +
      " max(70%, min(86%, 50% + 400px))," +
      tone(edge) +
      " 96%)",
  ].join(",");
  image.alt = "";
  image.setAttribute("draggable", "false");
  image.src = customImage ? custom : wallpapers[kind];
  if (customImage) image.style.objectPosition = "center";
  if (kind === "mist") {
    image.style.width = "105%";
    image.style.objectPosition = "center";
  }
  root.appendChild(container);
  if (customImage && !moving) {
    void image
      .decode()
      .then(() => {
        if (!container.isConnected) return;
        const still = doc.createElement("canvas");
        layer(still);
        still.style.objectPosition = "center";
        still.width = image.naturalWidth;
        still.height = image.naturalHeight;
        const ctx = still.getContext("2d");
        if (!ctx) return;
        ctx.drawImage(image, 0, 0);
        container.appendChild(still);
        container.appendChild(shade);
      })
      .catch(() => {});
  } else container.appendChild(image);
  container.appendChild(shade);
  const stop = kind === "snow" && moving ? snowfall(w, container, light) : undefined;
  return () => {
    stop?.();
    container.remove();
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

// Style only the shell that encloses known plugin/workspace surfaces. Popovers,
// editors, permission prompts, focus rings and the terminal keep opaque host colors.
function mount(w: Browser, scheme: Scheme, layout: Layout, custom: string): Action {
  const doc = w.document!;
  const p = palettes[scheme],
    light = scheme === "light",
    flat = layout.borderless;
  const hasImage = layout.wallpaper !== "solid";
  const access = w.matchMedia("(forced-colors: active), (prefers-reduced-transparency: reduce)");
  const reduced = w.matchMedia("(prefers-reduced-motion: reduce)");
  const shellColors = new Set([p.background, p.raised, p.sidebar, "#f2f2f2"].map(rgb));
  const current = new Map<NodeBox, { key: string; cancel: Action }>();
  let shell: NodeBox | null = null,
    stopImage: Action | undefined,
    raf: number | undefined;
  function clear() {
    for (const v of current.values()) v.cancel();
    current.clear();
    stopImage?.();
    stopImage = undefined;
    shell?.removeAttribute("data-t3-layout");
    shell = null;
  }
  const draw = () => {
    raf = undefined;
    const root = doc.querySelector("[data-testid=wide-shell]");
    if (root !== shell || access.matches) clear();
    if (!root || access.matches) return;
    if (!shell) {
      shell = root;
      root.setAttribute("data-t3-layout", flat ? "borderless" : "classic");
      stopImage = background(w, root, scheme, layout, custom, reduced.matches);
    }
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
    cover("[data-testid=plugin-sidebar-view] div:has(> [data-testid=t3-host])", clearFill);
    cover("[data-testid=t3-host]", {
      ...(flat ? noBorder : {}),
      backgroundColor: light ? "rgba(25,77,69,.045)" : "rgba(217,235,248,.05)",
    });
    cover("[data-testid=plugin-sidebar-view] [role=tablist]", {
      backgroundColor: light ? "rgba(30,55,52,.065)" : "rgba(1,13,22,.16)",
    });
    cover(
      "[data-testid^=workspace-tab-agent_][aria-selected=true],[data-testid=plugin-sidebar-view] [aria-current=page]>:first-child",
      { ...noBorder, backgroundColor: marker, borderRadius: "9px" }
    );
    cover("[data-testid^=t3-tab-][aria-selected=true]", {
      backgroundColor: light ? "rgba(255,255,255,.85)" : marker,
    });
    cover(
      "[data-testid^=workspace-tab-agent_] + :has(> [data-testid^=workspace-agent-close-]) > :first-child:not(button)",
      { opacity: "0" }
    );
    cover(
      "[data-testid^=workspace-tab-agent_]:has(+ * > [data-testid^=workspace-agent-close-]) > :first-child",
      {
        maskImage:
          "linear-gradient(to right,black calc(100% - 23px),transparent calc(100% - 10px))",
      }
    );
    cover("[data-testid=message-input-root] > :first-child > :first-child > :first-child", {
      backgroundColor: hasImage ? tint : light ? p.control : p.raised,
      ...(flat ? noBorder : {}),
      borderRadius: "18px",
    });
    cover("[data-testid=message-input-root] [style*='opacity: 0.5']", { opacity: ".93" });
    cover("[data-testid=user-message] > :first-child > :first-child", {
      backgroundColor: light ? "rgba(34,83,69,.09)" : "rgba(208,228,244,.10)",
      borderRadius: "16px 6px 16px 16px",
    });
    cover("[data-testid=assistant-message] table", {
      ...(flat ? noBorder : {}),
      backgroundColor: light ? "rgba(247,251,249,.44)" : "rgba(6,15,22,.19)",
    });
    cover("[data-testid=assistant-message] table :is(th,td,tr)", {
      ...(flat ? noBorder : {}),
      ...clearFill,
    });
    cover("[data-testid=assistant-message] table :is(th,tr:nth-child(even))", {
      backgroundColor: light ? "rgba(34,70,56,.055)" : "rgba(219,233,245,.06)",
    });
    cover(
      "[data-testid=plugin-chat-footer-items] [style*='background-color: " + rgb(p.raised) + "']",
      { backgroundColor: light ? "rgba(255,255,255,.37)" : "rgba(9,18,25,.25)" }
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
    if (
      Array.from(changes).some(
        (c) =>
          c.type === "attributes" ||
          [...Array.from(c.addedNodes), ...Array.from(c.removedNodes)].some(
            (n) => n.nodeType === 1 && n.namespaceURI !== "http://www.w3.org/2000/svg"
          )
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
  function motionChanged() {
    clear();
    refresh();
  }
  access.addEventListener("change", refresh);
  reduced.addEventListener("change", motionChanged);
  draw();
  return () => {
    observer.disconnect();
    if (raf !== undefined) w.cancelAnimationFrame(raf);
    access.removeEventListener("change", refresh);
    reduced.removeEventListener("change", motionChanged);
    clear();
  };
}

// Multiple connected hosts may mount the same plugin. Use one layer per window.
function sync(w: Browser, g: Group) {
  const scheme = Array.from(g.owners.values()).at(-1);
  const layout = scheme && g.values[scheme];
  if (g.mounted?.scheme === scheme && g.mounted?.layout === layout) return;
  g.mounted?.stop();
  g.mounted = undefined;
  if (!scheme || !layout || (!layout.borderless && layout.wallpaper === "solid")) return;
  g.mounted = { scheme, layout, stop: mount(w, scheme, layout, g.custom) };
}

export function useBackdrop(scheme: Scheme | undefined, compact: boolean) {
  useLayoutEffect(() => {
    if (Platform.OS !== "web" || compact || !scheme) return;
    const w = globalThis as unknown as Browser;
    if (!w.document?.body?.animate || !w.matchMedia || !w.MutationObserver) return;
    const g = groupFor(w),
      owner = {};
    g.owners.set(owner, scheme);
    sync(w, g);
    return () => {
      g.owners.delete(owner);
      sync(w, g);
    };
  }, [scheme, compact]);
}

export function useWallpaperPrefs(scheme: Scheme | undefined) {
  const w = Platform.OS === "web" ? (globalThis as unknown as Browser) : undefined;
  const g = w ? groupFor(w) : undefined;
  const snapshot = () => g?.values;
  useSyncExternalStore(
    (notify) => {
      g?.listeners.add(notify);
      return () => {
        g?.listeners.delete(notify);
      };
    },
    snapshot,
    snapshot
  );
  if (!w?.document || !g || !scheme) return null;
  const doc = w.document;
  const id = scheme;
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
    if (photo !== undefined) g.custom = photo;
    g.values = values;
    sync(w, g);
    for (const l of g.listeners) l();
  };
  const change = (patch: Partial<Layout>, photo?: string) => {
    const next = { ...g.values[id], ...patch };
    if (next.wallpaper === "custom" && !photo && !g.custom) throw new Error("No saved image");
    g.pending++;
    update({ ...g.values, [id]: next }, photo);
  };
  return {
    ...g.values[id],
    custom: !!g.custom,
    change: (patch: Partial<Layout>) => change(patch),
    reset() {
      g.pending++;
      update(forgetPhoto(g.values), "");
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
        const request = ++g.pending;
        const failed = () => {
          if (request === g.pending) error();
        };
        const reader = new w.FileReader();
        reader.onerror = failed;
        reader.onload = () => {
          const url = reader.result;
          if (typeof url !== "string" || !imageType.test(url)) return failed();
          const test = new w.Image();
          test.src = url;
          void test
            .decode()
            .then(() => {
              if (request !== g.pending) return;
              if (test.naturalWidth * test.naturalHeight > 16000000) return failed();
              try {
                change({ wallpaper: "custom" }, url);
              } catch {
                error();
              }
            })
            .catch(failed);
        };
        reader.readAsDataURL(file);
      };
      picker.click();
    },
  };
}
