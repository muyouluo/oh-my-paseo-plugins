export type Frame = { index: number; length: number; offset: number };
type Rows = { scope: string; keys: readonly string[]; layout: readonly Frame[] };
type Anchor = { top: number; near: { key: string; index: number; distance: number }[] };

// A row can disappear together with its project or workspace heading. Keep
// nearby rows at their own screen coordinates, preferring the next survivor.
function capture({ keys, layout }: Rows, top: number): Anchor | undefined {
  if (top <= 0 || !keys.length) return;
  let lo = 0;
  let hi = layout.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (layout[mid].offset + layout[mid].length <= top) lo = mid + 1;
    else hi = mid;
  }
  const near: Anchor["near"] = [];
  function add(index: number) {
    if (layout[index]) near.push({ key: keys[index], index, distance: top - layout[index].offset });
  }
  add(lo);
  for (let n = 1; n <= 6; n++) {
    add(lo + n);
    add(lo - n);
  }
  return { top, near };
}

function resolve(anchor: Anchor | undefined, { keys, layout }: Rows) {
  if (!anchor || !keys.length) return 0;
  for (const row of anchor.near) {
    const i = keys[row.index] === row.key ? row.index : keys.indexOf(row.key);
    if (i < 0) continue;
    const frame = layout[i];
    // Keep the leading row visible if a font/layout change made it shorter.
    const dy = row === anchor.near[0] ? Math.min(row.distance, frame.length - 1) : row.distance;
    return frame.offset + dy;
  }
  return anchor.top;
}

// One ledger per mounted sidebar. Save only scopes scrolled past the top so
// typing intermediate queries does not evict the original, unfiltered view.
export function createListPositions(limit = 32) {
  let previous: Rows | undefined;
  let top = 0;
  let foldedHeader: string | undefined;
  const saved = new Map<string, Anchor>();
  return {
    keepHeader(key: string) {
      foldedHeader = key;
    },
    scrolled(y: number) {
      top = Math.max(0, y);
    },
    update(rows: Rows, viewport: number, paddingBottom: number, interacting: boolean) {
      const old = previous;
      const header = foldedHeader;
      foldedHeader = undefined;
      previous = rows;
      if (!old) return;
      const switching = old.scope !== rows.scope;
      if (!switching && interacting) return;
      let anchor = capture(old, top);
      if (switching) {
        saved.delete(old.scope);
        if (anchor) saved.set(old.scope, anchor);
        anchor = saved.get(rows.scope);
        saved.delete(rows.scope);
        if (saved.size > limit) saved.delete(saved.keys().next().value!);
      }
      const end = rows.layout.at(-1);
      const max = end ? Math.max(0, end.offset + end.length + paddingBottom - viewport) : 0;
      // A sticky header can be far above all surviving anchors when its
      // children disappear. Don't jump into the middle of the next host.
      const index = header && !switching ? rows.keys.indexOf(header) : -1;
      const ceiling = index >= 0 ? Math.min(max, rows.layout[index].offset) : max;
      const next = Math.min(ceiling, Math.max(0, resolve(anchor, rows)));
      if (Math.abs(next - top) < 0.5) return;
      top = next;
      return next;
    },
  };
}
