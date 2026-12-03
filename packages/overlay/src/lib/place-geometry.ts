/** Page geometry for Place, kept free of the DOM so it can be tested on its own. */

export interface Box { left: number; top: number; right: number; bottom: number }
export interface Gap {
  side: 'left' | 'right' | 'top' | 'bottom';
  /** The gap, px. */
  d: number;
  /** The line to draw across it. */
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export const boxOf = (r: { left: number; top: number; right: number; bottom: number }): Box => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });

/**
 * The gap from `R` to the nearest thing on each side, like a design tool: a neighbour beside it (overlapping it on
 * the other axis), or the inner edge of something it sits inside (a card, a section). Gaps under 1px are left out.
 */
export function gapsAround(R: Box, rects: Box[]): Gap[] {
  const same = (r: Box) => Math.abs(r.left - R.left) < 0.5 && Math.abs(r.top - R.top) < 0.5 && Math.abs(r.right - R.right) < 0.5 && Math.abs(r.bottom - R.bottom) < 0.5;
  const contains = (r: Box) => r.left <= R.left && r.right >= R.right && r.top <= R.top && r.bottom >= R.bottom;
  const overlapY = (r: Box) => Math.min(r.bottom, R.bottom) - Math.max(r.top, R.top) > 0;
  const overlapX = (r: Box) => Math.min(r.right, R.right) - Math.max(r.left, R.left) > 0;
  const midY = (r: Box) => (Math.max(r.top, R.top) + Math.min(r.bottom, R.bottom)) / 2;
  const midX = (r: Box) => (Math.max(r.left, R.left) + Math.min(r.right, R.right)) / 2;
  const cy = (R.top + R.bottom) / 2, cx = (R.left + R.right) / 2;
  const best: Partial<Record<Gap['side'], Gap>> = {};
  const offer = (g: Gap) => { if (g.d >= 1 && (!best[g.side] || g.d < best[g.side]!.d)) best[g.side] = g; };
  for (const r of rects) {
    if (same(r)) continue;
    if (contains(r)) {
      offer({ side: 'left', d: R.left - r.left, x1: r.left, y1: cy, x2: R.left, y2: cy });
      offer({ side: 'right', d: r.right - R.right, x1: R.right, y1: cy, x2: r.right, y2: cy });
      offer({ side: 'top', d: R.top - r.top, x1: cx, y1: r.top, x2: cx, y2: R.top });
      offer({ side: 'bottom', d: r.bottom - R.bottom, x1: cx, y1: R.bottom, x2: cx, y2: r.bottom });
      continue;
    }
    if (r.right <= R.left && overlapY(r)) offer({ side: 'left', d: R.left - r.right, x1: r.right, y1: midY(r), x2: R.left, y2: midY(r) });
    if (r.left >= R.right && overlapY(r)) offer({ side: 'right', d: r.left - R.right, x1: R.right, y1: midY(r), x2: r.left, y2: midY(r) });
    if (r.bottom <= R.top && overlapX(r)) offer({ side: 'top', d: R.top - r.bottom, x1: midX(r), y1: r.bottom, x2: midX(r), y2: R.top });
    if (r.top >= R.bottom && overlapX(r)) offer({ side: 'bottom', d: r.top - R.bottom, x1: midX(r), y1: R.bottom, x2: midX(r), y2: r.top });
  }
  return (['left', 'right', 'top', 'bottom'] as const).map((s) => best[s]).filter((g): g is Gap => !!g);
}

/** Whether a container lays its children out in a row (flex row, or side by side), else a column. */
export function isRow(display: string, direction: string, kids: Box[]): boolean {
  if (display.includes('flex')) return !direction.startsWith('column');
  if (kids.length >= 2) {
    const [a, b] = kids;
    return Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0 && b.left >= a.right - 1;
  }
  return false;
}

/** Where a new child goes among `kids` for a pointer at (x, y): the index it would take. Rows may wrap. */
export function insertIndex(kids: Box[], x: number, y: number, row: boolean): number {
  for (let i = 0; i < kids.length; i++) {
    const k = kids[i];
    if (row) {
      if (y < k.top) return i;
      if (y <= k.bottom && x < (k.left + k.right) / 2) return i;
    } else if (y < (k.top + k.bottom) / 2) return i;
  }
  return kids.length;
}

/** The thin line that shows where it would go: across the column, or down the row, in the gap at `idx`. */
export function insertBar(parent: Box, kids: Box[], idx: number, row: boolean): Box & { dir: 'h' | 'v' } {
  const a = kids[idx - 1], b = kids[idx];
  if (row) {
    const sameLine = a && b && b.top < a.bottom;
    const x = sameLine ? (a.right + b.left) / 2 : b ? b.left - 3 : a ? a.right + 3 : parent.left + 3;
    const ref = b || a;
    return { dir: 'v', left: x - 1.5, right: x + 1.5, top: ref ? ref.top : parent.top, bottom: ref ? ref.bottom : parent.bottom };
  }
  const y = a && b ? (a.bottom + b.top) / 2 : a ? a.bottom + 4 : b ? b.top - 4 : parent.top + 4;
  return { dir: 'h', left: parent.left, right: parent.right, top: y - 1.5, bottom: y + 1.5 };
}
