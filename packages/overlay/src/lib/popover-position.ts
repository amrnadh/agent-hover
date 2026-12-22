export interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface Viewport {
  width: number;
  height: number;
  /** Space taken on the right by a docked sidebar; the popover stays left of it. */
  rightInset?: number;
  /** Space taken at the bottom (e.g. the dock); the popover stays above it. */
  bottomInset?: number;
}

export type Placement = 'bottom' | 'top' | 'right' | 'left' | 'fallback';

export interface PopoverPosition {
  top: number;
  left: number;
  placement: Placement;
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

/**
 * Place a popover next to a target without covering it (UX principle 1, spec P2-07).
 * Tries bottom → top → right → left; each side must fit entirely inside the viewport (minus `margin`).
 * When no side fits (the target fills the screen), it docks to the viewport's bottom edge.
 */
export function calculatePopoverPosition(
  target: Rect,
  size: { width: number; height: number },
  viewport: Viewport,
  margin = 12,
  gap = 8,
  /** The side it is on now: kept while it still fits, so a card that grows (a confirmation opening) doesn't jump. */
  keep?: Placement,
): PopoverPosition {
  const right = viewport.width - (viewport.rightInset ?? 0) - margin;
  const bottom = viewport.height - (viewport.bottomInset ?? 0) - margin;
  const minLeft = margin;
  const minTop = margin;
  const alignedLeft = clamp(target.left, minLeft, right - size.width);
  const alignedTop = clamp(target.top, minTop, bottom - size.height);

  const below = target.top + target.height + gap;
  const above = target.top - gap - size.height;
  const toRight = target.left + target.width + gap;
  const toLeft = target.left - gap - size.width;
  const sides: Array<[Placement, boolean, PopoverPosition]> = [
    ['bottom', below + size.height <= bottom, { top: below, left: alignedLeft, placement: 'bottom' }],
    ['top', above >= minTop, { top: above, left: alignedLeft, placement: 'top' }],
    ['right', toRight + size.width <= right, { top: alignedTop, left: toRight, placement: 'right' }],
    ['left', toLeft >= minLeft, { top: alignedTop, left: toLeft, placement: 'left' }],
  ];
  const kept = keep && sides.find(([side, fits]) => side === keep && fits);
  if (kept) return kept[2];
  // Below, grown past the bottom: stay below, pushed up as far as it must be, rather than jump to the other side.
  if (keep === 'bottom' && below < bottom) return { top: Math.max(minTop, bottom - size.height), left: alignedLeft, placement: 'bottom' };
  for (const [, fits, pos] of sides) if (fits) return pos;

  return { top: bottom - size.height, left: alignedLeft, placement: 'fallback' };
}
