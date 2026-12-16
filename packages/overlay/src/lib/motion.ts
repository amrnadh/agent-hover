/**
 * Motion: the effects, triggers, easings and repeats you can pick, how they read in the tag and the prompt,
 * and turning a drawn trail into a smooth SVG path. No DOM here, so it can be tested on its own.
 */

export type EffectKey = 'fade' | 'rise' | 'slide' | 'scale' | 'pop' | 'blur';
export type TriggerKey = 'load' | 'view' | 'hover' | 'scroll';
export type EaseKey = 'smooth' | 'gentle' | 'bouncy' | 'linear';
export type RepeatKey = 'once' | 'loop' | 'yoyo';

export interface Point { x: number; y: number }

/**
 * A drawn path, in px from where the element rests (its center is 0 0). `arrive`: it comes in along the path and
 * ends at its place; otherwise it leaves its place along the path. `other` is the end that isn't its place.
 */
export interface MotionPath { d: string; arrive: boolean; other: Point }

export interface Motion {
  effect: EffectKey;
  /** Set: the element follows this path instead of the effect. */
  path: MotionPath | null;
  trigger: TriggerKey;
  /** ms; not used with the scroll. */
  dur: number;
  ease: EaseKey;
  /** ms */
  delay: number;
  /** Only for load and in view. */
  repeat: RepeatKey;
}

/** What an element gets when you click it: something visible to change from. */
export const DEFAULT_MOTION: Motion = { effect: 'rise', path: null, trigger: 'view', dur: 600, ease: 'smooth', delay: 0, repeat: 'once' };

/** Each effect's keyframes, start to end. `say` is for the prompt: what happens, with exact values. */
export const EFFECTS: Record<EffectKey, { name: string; say: string; frames: Array<Record<string, string | number>> }> = {
  fade: { name: 'Fade', say: 'Fades in: opacity from 0 to 1.', frames: [{ opacity: 0 }, { opacity: 1 }] },
  rise: { name: 'Rise', say: 'Fades in while moving up into place: opacity from 0 to 1, and from 24px below its place (translateY(24px)) to its place.', frames: [{ opacity: 0, transform: 'translateY(24px)' }, { opacity: 1, transform: 'translateY(0px)' }] },
  slide: { name: 'Slide in', say: 'Fades in while sliding in from the left: opacity from 0 to 1, and from 40px left of its place (translateX(-40px)) to its place.', frames: [{ opacity: 0, transform: 'translateX(-40px)' }, { opacity: 1, transform: 'translateX(0px)' }] },
  scale: { name: 'Scale up', say: 'Fades in while growing: opacity from 0 to 1, and scale from 0.9 to 1.', frames: [{ opacity: 0, transform: 'scale(0.9)' }, { opacity: 1, transform: 'scale(1)' }] },
  pop: { name: 'Pop', say: 'Pops in: opacity from 0 to 1 and scale from 0.6 to 1.06 by 70% of the way, then settles at scale 1.', frames: [{ opacity: 0, transform: 'scale(0.6)' }, { opacity: 1, transform: 'scale(1.06)', offset: 0.7 }, { opacity: 1, transform: 'scale(1)' }] },
  blur: { name: 'Blur in', say: 'Fades in from a blur: opacity from 0 to 1, and blur(8px) to no blur.', frames: [{ opacity: 0, filter: 'blur(8px)' }, { opacity: 1, filter: 'blur(0px)' }] },
};

export const TRIGGERS: Record<TriggerKey, { name: string; sub: string; say: string }> = {
  load: { name: 'On load', sub: 'When the page opens', say: 'when the page loads' },
  view: { name: 'In view', sub: 'The first time it scrolls into view', say: 'the first time it scrolls into view' },
  hover: { name: 'On hover', sub: 'While the pointer is over it; reverses when it leaves', say: 'while the pointer is over it, reversing when the pointer leaves' },
  scroll: { name: 'With scroll', sub: 'Follows the scroll while it passes through the screen', say: 'linked to scrolling: its progress follows the scroll position while it passes through the viewport (start when it enters at the bottom, finish when it leaves at the top)' },
};

/** `d` draws the curve in a 26 × 20 box for the Timing popover. */
export const EASES: Record<EaseKey, { name: string; sub: string; css: string; word: string; d: string }> = {
  smooth: { name: 'Smooth', sub: 'Fast, then settles', css: 'cubic-bezier(0.16, 1, 0.3, 1)', word: 'ease-out', d: 'M2 18C5 5 10 2 24 2' },
  gentle: { name: 'Gentle', sub: 'Slow, fast, slow', css: 'cubic-bezier(0.65, 0, 0.35, 1)', word: 'ease-in-out', d: 'M2 18C11 18 15 2 24 2' },
  bouncy: { name: 'Bouncy', sub: 'Overshoots, then settles', css: 'cubic-bezier(0.34, 1.56, 0.64, 1)', word: 'overshoot', d: 'M2 18C6 -6 13 -3 24 2' },
  linear: { name: 'Linear', sub: 'One speed', css: 'linear', word: 'linear', d: 'M2 18L24 2' },
};

export const REPEATS: Record<RepeatKey, string> = { once: 'Once', loop: 'Loop', yoyo: 'Back and forth' };

/** Repeat means something only for motion that plays by itself. */
export const canRepeat = (m: Pick<Motion, 'trigger'>) => m.trigger === 'load' || m.trigger === 'view';
/** Duration and delay mean nothing when the scroll drives it. */
export const hasDuration = (m: Pick<Motion, 'trigger'>) => m.trigger !== 'scroll';

export const MIN_DUR = 100;
export const MAX_MS = 5000;

/** The dock's How it moves button. */
export const whatLabel = (m: Motion) => (m.path ? 'Path' : EFFECTS[m.effect].name);
/** The dock's Timing button. */
export const timingLabel = (m: Motion) => (hasDuration(m) ? `${m.dur} ms · ${EASES[m.ease].name}` : `With scroll · ${EASES[m.ease].name}`);

/** The tag under the element: everything the agent will be told, in one line. */
export function motionTag(m: Motion): string {
  const parts = [m.path ? (m.path.arrive ? 'Arrives along the path' : 'Travels along the path') : EFFECTS[m.effect].name, TRIGGERS[m.trigger].name];
  if (hasDuration(m)) parts.push(`${m.dur} ms`);
  parts.push(EASES[m.ease].name);
  if (m.delay && hasDuration(m)) parts.push(`${m.delay} ms delay`);
  if (canRepeat(m) && m.repeat !== 'once') parts.push(REPEATS[m.repeat].toLowerCase());
  return parts.join(' · ');
}

/** A short sentence for task lists: “Fade up when it scrolls into view”, “Follows a drawn path on hover”. */
export function motionPhrase(m: Pick<Motion, 'effect' | 'path' | 'trigger'>): string {
  const what = m.path ? (m.path.arrive ? 'Arrives along a drawn path' : 'Moves along a drawn path') : PHRASES[m.effect];
  const when = { load: 'when the page opens', view: 'when it scrolls into view', hover: 'on hover', scroll: 'with the scroll' }[m.trigger];
  return `${what} ${when}`;
}
const PHRASES: Record<EffectKey, string> = { fade: 'Fades in', rise: 'Rises in', slide: 'Slides in', scale: 'Scales up', pop: 'Pops in', blur: 'Unblurs in' };

/** Keeps a value in range: duration 100–5000 ms, delay 0–5000 ms. */
export const clampMs = (v: number, isDur: boolean) => Math.max(isDur ? MIN_DUR : 0, Math.min(MAX_MS, Math.round(v)));

// ---------- drawn paths ----------

/** Fewer points along the same shape (Ramer–Douglas–Peucker): hand jitter goes, corners stay. */
export function simplify(pts: Point[], eps = 2.5): Point[] {
  if (pts.length < 3) return pts.slice();
  const a = pts[0], b = pts[pts.length - 1];
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  let max = 0, at = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = len
      ? Math.abs((b.y - a.y) * pts[i].x - (b.x - a.x) * pts[i].y + b.x * a.y - b.y * a.x) / len
      : Math.hypot(pts[i].x - a.x, pts[i].y - a.y);
    if (d > max) { max = d; at = i; }
  }
  if (max <= eps) return [a, b];
  return [...simplify(pts.slice(0, at + 1), eps).slice(0, -1), ...simplify(pts.slice(at), eps)];
}

const r = (n: number) => Math.round(n);

/** A smooth curve through the points (Catmull-Rom as cubic Béziers), rounded to whole px. Two points: a line. */
export function smoothPath(pts: Point[]): string {
  if (pts.length < 2) return pts.length ? `M${r(pts[0].x)} ${r(pts[0].y)}` : '';
  if (pts.length === 2) return `M${r(pts[0].x)} ${r(pts[0].y)} L${r(pts[1].x)} ${r(pts[1].y)}`;
  let d = `M${r(pts[0].x)} ${r(pts[0].y)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    d += ` C${r(p1.x + (p2.x - p0.x) / 6)} ${r(p1.y + (p2.y - p0.y) / 6)} ${r(p2.x - (p3.x - p1.x) / 6)} ${r(p2.y - (p3.y - p1.y) / 6)} ${r(p2.x)} ${r(p2.y)}`;
  }
  return d;
}

/** Total length of a polyline. */
export const polyLength = (pts: Point[]) => pts.reduce((s, q, i) => (i ? s + Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y) : 0), 0);

/**
 * A drawn trail (viewport px) around an element whose center is `c` → a path from where it rests. The end nearer the
 * element is its place: drawn toward it, it arrives; drawn away from it, it leaves. Only shape and direction are kept.
 * Null when the trail is too short to mean anything.
 */
export function pathFromTrail(trail: Point[], c: Point, straight = false): MotionPath | null {
  if (trail.length < 2) return null;
  let pts = straight ? [trail[0], trail[trail.length - 1]] : simplify(trail, 2.5);
  if (polyLength(pts) < 16) return null;
  const dist = (q: Point) => Math.hypot(q.x - c.x, q.y - c.y);
  const arrive = dist(pts[pts.length - 1]) < dist(pts[0]);
  const rest = arrive ? pts[pts.length - 1] : pts[0];
  pts = pts.map((q) => ({ x: q.x - rest.x, y: q.y - rest.y }));
  const o = arrive ? pts[0] : pts[pts.length - 1];
  return { d: smoothPath(pts), arrive, other: { x: r(o.x), y: r(o.y) } };
}

/** “300px right of and 175px above”, for the prompt. */
export function offsetWords(p: Point): string {
  const parts: string[] = [];
  if (p.x) parts.push(`${Math.abs(p.x)}px ${p.x < 0 ? 'left' : 'right'} of`);
  if (p.y) parts.push(`${Math.abs(p.y)}px ${p.y < 0 ? 'above' : 'below'}`);
  return parts.length ? parts.join(' and ') : 'at';
}
