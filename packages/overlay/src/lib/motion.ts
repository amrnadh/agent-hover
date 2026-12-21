/**
 * Motion: where an element starts, the route it takes to its place, when it plays and how it feels, how that reads in
 * the tag and the prompt, and the keyframes that play it. No DOM here, so it can be tested on its own.
 *
 * Every motion is the same thing: the element starts somewhere (dx dy from its place, at size s, maybe transparent)
 * and travels to its place along a route. Presets (Fade, Rise, …) are only starting points for those values.
 */

export type PresetKey = 'fade' | 'rise' | 'slide' | 'scale' | 'pop';
export type TriggerKey = 'load' | 'view' | 'hover';
export type FeelKey = 'gentle' | 'quick' | 'bouncy' | 'slow';
export type RepeatKey = 'once' | 'loop' | 'yoyo';
export type OrderKey = 'together' | 'one';

export interface Point { x: number; y: number }

export interface Motion {
  /** Where it starts, in px from where it rests (0 0 is its place). */
  dx: number;
  dy: number;
  /**
   * Bends in the route, one per stretch of its length (see bendCount). Each is an offset from its spot on the straight
   * line, so the bends follow when the start moves. All 0: a straight line.
   */
  bends: Point[];
  /** Its size at the start; 1 is its own size. */
  s: number;
  /** Starts transparent. */
  fade: boolean;
  /** The preset these values came from; null once they're changed by hand. */
  preset: PresetKey | null;
  trigger: TriggerKey;
  feel: FeelKey;
  /** ms; null is the feel's own. */
  dur: number | null;
  /** ms */
  delay: number;
  /** Only for load and in view. */
  repeat: RepeatKey;
  /** Several at once: together, or one by one (idx is its place, GAP ms apart). */
  order: OrderKey;
  idx: number;
}

/** One by one: this far apart. */
export const GAP = 90;
export const MIN_DUR = 100;
export const MAX_MS = 5000;

export const PRESETS: Record<PresetKey, { name: string; set: Partial<Motion> }> = {
  fade: { name: 'Fade', set: { dx: 0, dy: 0, s: 1, fade: true } },
  rise: { name: 'Rise', set: { dx: 0, dy: 24, s: 1, fade: true } },
  slide: { name: 'Slide', set: { dx: -48, dy: 0, s: 1, fade: true } },
  scale: { name: 'Scale', set: { dx: 0, dy: 0, s: 0.9, fade: true } },
  pop: { name: 'Pop', set: { dx: 0, dy: 0, s: 0.6, fade: true, feel: 'bouncy' } },
};

export const TRIGGERS: Record<TriggerKey, { name: string; say: string }> = {
  load: { name: 'Load', say: 'when the page loads' },
  view: { name: 'In view', say: 'the first time it scrolls into view' },
  hover: { name: 'Hover', say: 'while the pointer is over it, going back when the pointer leaves' },
};

export const FEELS: Record<FeelKey, { name: string; ms: number; css: string; word: string }> = {
  gentle: { name: 'Gentle', ms: 650, css: 'cubic-bezier(0.45, 0, 0.2, 1)', word: 'ease-in-out' },
  quick: { name: 'Quick', ms: 320, css: 'cubic-bezier(0.2, 0.8, 0.2, 1)', word: 'ease-out' },
  bouncy: { name: 'Bouncy', ms: 700, css: 'cubic-bezier(0.34, 1.56, 0.64, 1)', word: 'overshoot' },
  slow: { name: 'Slow', ms: 1100, css: 'cubic-bezier(0.4, 0, 0.2, 1)', word: 'ease-in-out' },
};

export const REPEATS: Record<RepeatKey, string> = { once: 'Once', loop: 'Loop', yoyo: 'Back and forth' };
export const ORDERS: Record<OrderKey, string> = { together: 'Together', one: 'One by one' };

export function newMotion(preset: PresetKey | null = null): Motion {
  const m: Motion = { dx: 0, dy: 0, bends: [], s: 1, fade: true, preset: null, trigger: 'view', feel: 'gentle', dur: null, delay: 0, repeat: 'once', order: 'together', idx: 0 };
  return preset ? applyPreset(m, preset) : m;
}
export function applyPreset(m: Motion, k: PresetKey): Motion {
  return { ...m, ...PRESETS[k].set, bends: [], preset: k };
}
export const cloneMotion = (m: Motion): Motion => ({ ...m, bends: m.bends.map((b) => ({ ...b })) });

/** Repeat means something only for motion that plays by itself. */
export const canRepeat = (m: Pick<Motion, 'trigger'>) => m.trigger !== 'hover';
/** On hover it goes out and back, so it doesn't fade. */
export const canFade = (m: Pick<Motion, 'trigger'>) => m.trigger !== 'hover';
export const durationOf = (m: Motion) => m.dur ?? FEELS[m.feel].ms;
/** When it starts: its own delay, plus its place in the order. */
export const delayOf = (m: Motion) => m.delay + (m.order === 'one' ? m.idx * GAP : 0);
/** Keeps a value in range: duration 100–5000 ms, delay 0–5000 ms. */
export const clampMs = (v: number, isDur: boolean) => Math.max(isDur ? MIN_DUR : 0, Math.min(MAX_MS, Math.round(v)));
export const clampScale = (s: number) => Math.round(Math.min(1.5, Math.max(0.3, s)) * 100) / 100;

// ---------- the route ----------

/** It moves (not only fades or grows in place). */
export const moves = (m: Pick<Motion, 'dx' | 'dy'>) => Math.hypot(m.dx, m.dy) > 4;
/** Longer routes get more bend points: up to 240px one, up to 440px two, then three. */
export function bendCount(m: Pick<Motion, 'dx' | 'dy'>): number {
  const L = Math.hypot(m.dx, m.dy);
  return L < 240 ? 1 : L < 440 ? 2 : 3;
}
/** Where bend i of n sits along the straight line: 0 is the start, 1 its place. */
export const bendT = (n: number, i: number) => (i + 1) / (n + 1);
export const isCurved = (m: Pick<Motion, 'bends'>) => m.bends.some((b) => Math.abs(b.x) >= 1 || Math.abs(b.y) >= 1);

/** The bends for the count the route's length needs now, keeping its shape. */
export function fitBends(m: Pick<Motion, 'dx' | 'dy' | 'bends'>): Point[] {
  const n = bendCount(m), old = m.bends;
  if (old.length === n) return old;
  const keys = [{ t: 0, x: 0, y: 0 }, ...old.map((b, i) => ({ t: bendT(old.length, i), ...b })), { t: 1, x: 0, y: 0 }];
  const at = (t: number): Point => {
    for (let k = 1; k < keys.length; k++) {
      if (t > keys[k].t) continue;
      const a = keys[k - 1], b = keys[k], f = (t - a.t) / (b.t - a.t || 1);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
    }
    return { x: 0, y: 0 };
  };
  return Array.from({ length: n }, (_, i) => at(bendT(n, i)));
}

/** The points the route passes through, start first, its place (0 0) last. */
export function throughPoints(m: Pick<Motion, 'dx' | 'dy' | 'bends'>): Point[] {
  const n = m.bends.length;
  return [
    { x: m.dx, y: m.dy },
    ...m.bends.map((b, i) => { const t = bendT(n, i); return { x: m.dx * (1 - t) + b.x, y: m.dy * (1 - t) + b.y }; }),
    { x: 0, y: 0 },
  ];
}

/** The bend's offset that puts the route through `p` (px from its place). */
export function bendThrough(m: Pick<Motion, 'dx' | 'dy' | 'bends'>, i: number, p: Point): Point {
  const t = bendT(m.bends.length, i);
  return { x: Math.round(p.x - m.dx * (1 - t)), y: Math.round(p.y - m.dy * (1 - t)) };
}

/** A smooth curve through the route's points (Catmull-Rom), sampled `per` times a stretch. */
export function routePoints(m: Pick<Motion, 'dx' | 'dy' | 'bends'>, per = 14): Point[] {
  const P = isCurved(m) ? throughPoints(m) : [{ x: m.dx, y: m.dy }, { x: 0, y: 0 }];
  if (P.length === 2) return P;
  const out: Point[] = [];
  for (let k = 0; k < P.length - 1; k++) {
    const p0 = P[k - 1] || P[k], p1 = P[k], p2 = P[k + 1], p3 = P[k + 2] || P[k + 1];
    for (let j = 0; j < per; j++) {
      const t = j / per, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  out.push(P[P.length - 1]);
  return out;
}

/**
 * A drag that set the start (`trail` in px from its place, ending at the start): each bend takes the trail's sideways
 * offset at its spot, so a curved drag makes a curved route. Wobbles under 10px stay straight.
 */
export function bendsFromTrail(trail: Point[], end: Point): Point[] {
  const L2 = end.x * end.x + end.y * end.y || 1, n = bendCount({ dx: end.x, dy: end.y });
  return Array.from({ length: n }, (_, i) => {
    const want = 1 - bendT(n, i);
    let pick: Point | null = null, gap = Infinity;
    for (const p of trail) {
      const f = (p.x * end.x + p.y * end.y) / L2, g = Math.abs(f - want);
      if (g < gap) { gap = g; pick = { x: p.x - end.x * f, y: p.y - end.y * f }; }
    }
    return pick && Math.hypot(pick.x, pick.y) > 10 ? { x: Math.round(pick.x), y: Math.round(pick.y) } : { x: 0, y: 0 };
  });
}

const r = (n: number) => Math.round(n);

/** The route as an SVG path from the start to its place (0 0), whole px. A line, or cubic curves through the bends. */
export function routeD(m: Pick<Motion, 'dx' | 'dy' | 'bends'>): string {
  const P = isCurved(m) ? throughPoints(m) : [{ x: m.dx, y: m.dy }, { x: 0, y: 0 }];
  let d = `M${r(P[0].x)} ${r(P[0].y)}`;
  if (P.length === 2) return `${d} L0 0`;
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[i - 1] || P[i], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2] || p2;
    d += ` C${r(p1.x + (p2.x - p0.x) / 6)} ${r(p1.y + (p2.y - p0.y) / 6)} ${r(p2.x - (p3.x - p1.x) / 6)} ${r(p2.y - (p3.y - p1.y) / 6)} ${r(p2.x)} ${r(p2.y)}`;
  }
  return d;
}

/** Fading in reaches full opacity this far through. */
export const FADE_UNTIL = 0.6;

/**
 * The keyframes, start to its place. Offsets follow distance along the route so the speed stays even across bends.
 * `opacity` is what the element has at rest (a placed image at 60%, say).
 */
export function keyframes(m: Motion, opacity = 1): Keyframe[] {
  let pts = routePoints(m, 8);
  // A straight route: a point where the fade is done, so it ends there and not at the very end.
  if (pts.length === 2) pts = [pts[0], { x: pts[0].x * (1 - FADE_UNTIL), y: pts[0].y * (1 - FADE_UNTIL) }, pts[1]];
  const len = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  const total = len[len.length - 1];
  const fade = m.fade && canFade(m);
  const offsets = total ? len.map((l) => l / total) : [0, FADE_UNTIL, 1];
  return pts.map((p, i) => {
    const u = offsets[i];
    const f: Keyframe = { offset: u, transform: `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) scale(${(m.s + (1 - m.s) * u).toFixed(3)})` };
    if (fade) f.opacity = +(opacity * Math.min(1, u / FADE_UNTIL)).toFixed(3);
    return f;
  });
}

// ---------- words ----------

/** “Rise”, “Path”, “Fade”: what it does, in a word. */
export function whatWord(m: Motion): string {
  if (m.preset) return PRESETS[m.preset].name;
  if (moves(m)) return isCurved(m) ? 'Curved path' : 'Path';
  if (m.s !== 1) return m.s < 1 ? 'Grow' : 'Shrink';
  return 'Fade';
}

/** The tag under the element and the rows in the send list: everything the agent will be told, in one line. */
export function motionTag(m: Motion): string {
  const parts = [whatWord(m), TRIGGERS[m.trigger].name, FEELS[m.feel].name];
  if (m.dur !== null) parts.push(`${m.dur} ms`);
  const d = delayOf(m);
  if (d) parts.push(`+${d} ms`);
  if (canRepeat(m) && m.repeat !== 'once') parts.push(REPEATS[m.repeat].toLowerCase());
  return parts.join(' · ');
}

/** A short sentence for task lists: “Rises in when it scrolls into view”. */
export function motionPhrase(m: Motion): string {
  const what = m.preset ? PHRASES[m.preset] : moves(m) ? (isCurved(m) ? 'Comes in along a curve' : 'Comes in along a line') : 'Fades in';
  const when = { load: 'when the page opens', view: 'when it scrolls into view', hover: 'on hover' }[m.trigger];
  return m.trigger === 'hover' ? `${moves(m) ? 'Moves' : 'Changes size'} on hover` : `${what} ${when}`;
}
const PHRASES: Record<PresetKey, string> = { fade: 'Fades in', rise: 'Rises in', slide: 'Slides in', scale: 'Scales up', pop: 'Pops in' };

/** “300px right of and 175px above”, for the prompt. */
export function offsetWords(p: Point): string {
  const parts: string[] = [];
  if (p.x) parts.push(`${Math.abs(p.x)}px ${p.x < 0 ? 'left' : 'right'} of`);
  if (p.y) parts.push(`${Math.abs(p.y)}px ${p.y < 0 ? 'above' : 'below'}`);
  return parts.length ? parts.join(' and ') : 'at';
}

/** A saved motion from an older version, or junk: null. */
export function readMotion(v: any): Motion | null {
  if (!v || typeof v !== 'object' || typeof v.dx !== 'number' || typeof v.dy !== 'number' || !Array.isArray(v.bends)) return null;
  const base = newMotion();
  const pick = <K extends string>(x: unknown, keys: Record<K, unknown>, d: K): K => (typeof x === 'string' && x in keys ? (x as K) : d);
  return {
    ...base,
    dx: v.dx, dy: v.dy,
    bends: v.bends.filter((b: any) => b && typeof b.x === 'number' && typeof b.y === 'number').map((b: any) => ({ x: b.x, y: b.y })),
    s: typeof v.s === 'number' ? clampScale(v.s) : 1,
    fade: v.fade !== false,
    preset: v.preset && v.preset in PRESETS ? v.preset : null,
    trigger: pick(v.trigger, TRIGGERS, 'view'),
    feel: pick(v.feel, FEELS, 'gentle'),
    dur: typeof v.dur === 'number' ? clampMs(v.dur, true) : null,
    delay: typeof v.delay === 'number' ? clampMs(v.delay, false) : 0,
    repeat: pick(v.repeat, REPEATS, 'once'),
    order: pick(v.order, ORDERS, 'together'),
    idx: typeof v.idx === 'number' ? v.idx : 0,
  };
}

/** The exact values the task carries (the prompt says the same in words). */
export function motionValues(m: Motion) {
  return {
    dx: m.dx, dy: m.dy, bends: m.bends.map((b) => ({ ...b })), path: moves(m) ? routeD(m) : null, s: m.s, fade: m.fade && canFade(m),
    preset: m.preset, trigger: m.trigger, feel: m.feel, dur: durationOf(m), ease: FEELS[m.feel].css, delay: delayOf(m), repeat: canRepeat(m) ? m.repeat : ('once' as RepeatKey), order: m.order,
  };
}
