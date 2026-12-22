import { describe, expect, it } from 'vitest';
import {
  applyPreset, bendCount, bendThrough, bendsFromTrail, clampMs, clampScale, delayOf, fitBends, isCurved, keyframes, motionPhrase, motionTag, moves, newMotion,
  motionValues, offsetWords, readMotion, routeD, routePoints, throughPoints, type Motion,
} from '../lib/motion.js';
import { formatChangesRequest, formatMotionRequest, formatPlaceRequest, motionLines, type Placement, type PromptFacts } from '../lib/prompt-format.js';

const facts: PromptFacts = {
  element: { label: 'h1', tag: 'h1', isComponent: false, selector: '#hero-headline', classes: ['text-5xl'], size: { width: 600, height: 120 }, text: 'Invoicing that gets you paid on time' },
  component: { name: 'Hero', file: 'src/components/Hero.tsx', startLine: 8, endLine: 40, code: '' },
  hierarchy: ['App', 'Hero', 'h1'],
  notes: [],
  frozen: [],
  page: { path: '/', viewport: { width: 1280, height: 800 } },
  level: 'standard',
};
const rise = newMotion('rise');
const path = (over: Partial<Motion> = {}): Motion => {
  const m = { ...newMotion(), dx: -300, dy: -100, ...over };
  return { ...m, bends: over.bends ?? fitBends(m) };
};

describe('the route', () => {
  it('longer routes get more bend points', () => {
    expect(bendCount({ dx: 0, dy: 100 })).toBe(1);
    expect(bendCount({ dx: 300, dy: 0 })).toBe(2);
    expect(bendCount({ dx: 400, dy: 300 })).toBe(3);
  });

  it('fitBends keeps the shape when the count changes, and is all 0 for a straight line', () => {
    expect(fitBends({ dx: 500, dy: 0, bends: [] })).toEqual([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 0 }]);
    // One bend 60px up in the middle → three bends: the middle one stays at 60, the others halfway to the ends.
    const three = fitBends({ dx: 500, dy: 0, bends: [{ x: 0, y: -60 }] });
    expect(three.map((b) => Math.round(b.y))).toEqual([-30, -60, -30]);
    const same = [{ x: 1, y: 2 }];
    expect(fitBends({ dx: 100, dy: 0, bends: same })).toBe(same);
  });

  it('the route passes through each bend, start first and its place last', () => {
    const m = path({ bends: [{ x: 0, y: 40 }, { x: 0, y: 0 }] });
    const P = throughPoints(m);
    expect(P[0]).toEqual({ x: -300, y: -100 });
    expect(P[P.length - 1]).toEqual({ x: 0, y: 0 });
    expect(P[1].x).toBeCloseTo(-200);
    expect(P[1].y).toBeCloseTo(-100 * (2 / 3) + 40);
    const pts = routePoints(m);
    expect(pts.some((p) => Math.abs(p.x - P[1].x) < 0.01 && Math.abs(p.y - P[1].y) < 0.01)).toBe(true);
    expect(isCurved(m)).toBe(true);
    expect(isCurved(path())).toBe(false);
  });

  it('bendThrough puts the route through the point you drag to', () => {
    const m = path();
    const b = bendThrough(m, 0, { x: -150, y: 20 });
    const moved = { ...m, bends: [b, ...m.bends.slice(1)] };
    // Bends are whole px, so it lands within a pixel.
    expect(throughPoints(moved)[1].x).toBeCloseTo(-150, 0);
    expect(Math.abs(throughPoints(moved)[1].y - 20)).toBeLessThan(1);
  });

  it('a curved drag makes a curved route; a straight one stays straight', () => {
    const end = { x: 200, y: 0 };
    const arc = Array.from({ length: 21 }, (_, i) => ({ x: i * 10, y: -Math.sin((Math.PI * i) / 20) * 50 }));
    const bends = bendsFromTrail(arc, end);
    expect(bends).toHaveLength(1);
    expect(bends[0].y).toBeLessThan(-40);
    expect(bendsFromTrail([{ x: 50, y: 2 }, { x: 100, y: -3 }, end], end)).toEqual([{ x: 0, y: 0 }]);
  });

  it('routeD: a line, or curves through the bends, from the start to 0 0', () => {
    expect(routeD(path())).toBe('M-300 -100 L0 0');
    const d = routeD(path({ bends: [{ x: 0, y: 40 }, { x: 0, y: 0 }] }));
    expect(d.startsWith('M-300 -100 C')).toBe(true);
    expect(d.match(/C/g)).toHaveLength(3);
    expect(d.endsWith(' 0 0')).toBe(true);
  });

  it('keyframes: from the start to its place, fading in by 60%, even speed along the route', () => {
    const k = keyframes(rise);
    expect(k[0]).toMatchObject({ offset: 0, opacity: 0, transform: 'translate(0.0px, 24.0px) scale(1.000)' });
    expect(k[k.length - 1]).toMatchObject({ offset: 1, opacity: 1, transform: 'translate(0.0px, 0.0px) scale(1.000)' });
    expect(k.find((f) => f.offset === 0.6)?.opacity).toBe(1);
    // A placed image at 60% fades in to 60%, not 100%.
    expect(keyframes(rise, 0.6).at(-1)?.opacity).toBe(0.6);
    // Fade off: no opacity at all. On hover there's no fade either.
    expect(keyframes({ ...rise, fade: false })[0].opacity).toBeUndefined();
    expect(keyframes({ ...rise, trigger: 'hover' })[0].opacity).toBeUndefined();
    // Scale only: grows from its start size.
    const pop = keyframes(newMotion('pop'));
    expect(pop[0].transform).toContain('scale(0.600)');
    const curved = keyframes(path({ bends: [{ x: 0, y: 80 }, { x: 0, y: 0 }] }));
    const offs = curved.map((f) => f.offset as number);
    expect(offs.every((o, i) => !i || o >= offs[i - 1])).toBe(true);
  });
});

describe('words', () => {
  it('the tag says everything the agent is told, and leaves out what does not apply', () => {
    expect(motionTag(rise)).toBe('Rise · In view · Gentle');
    expect(motionTag({ ...rise, trigger: 'load', feel: 'bouncy', dur: 400, delay: 150, repeat: 'yoyo' })).toBe('Rise · Load · Bouncy · 400 ms · +150 ms · back and forth');
    // Hover never repeats.
    expect(motionTag({ ...rise, trigger: 'hover', repeat: 'loop' })).toBe('Rise · Hover · Gentle');
    expect(motionTag(path())).toBe('Path · In view · Gentle');
    expect(motionTag(path({ bends: [{ x: 0, y: 30 }, { x: 0, y: 0 }] }))).toBe('Curved path · In view · Gentle');
    // One by one: its place in the order adds to its delay.
    expect(motionTag({ ...rise, order: 'one', idx: 2 })).toBe('Rise · In view · Gentle · +180 ms');
    expect(delayOf({ ...rise, order: 'one', idx: 2, delay: 100 })).toBe(280);
  });

  it('presets are only starting points', () => {
    const m = applyPreset({ ...newMotion(), trigger: 'load', dx: 90, bends: [{ x: 3, y: 4 }] }, 'slide');
    expect(m).toMatchObject({ dx: -48, dy: 0, s: 1, preset: 'slide', trigger: 'load', bends: [] });
    expect(applyPreset(newMotion(), 'pop').feel).toBe('bouncy');
    expect(moves(newMotion('fade'))).toBe(false);
  });

  it('phrases', () => {
    expect(motionPhrase(rise)).toBe('Rises in when it scrolls into view');
    expect(motionPhrase({ ...path(), trigger: 'load' })).toBe('Comes in along a line when the page opens');
    expect(motionPhrase({ ...path(), trigger: 'hover' })).toBe('Moves on hover');
  });

  it('clamps and offsets', () => {
    expect(clampMs(20, true)).toBe(100);
    expect(clampMs(-5, false)).toBe(0);
    expect(clampMs(9000, false)).toBe(5000);
    expect(clampScale(0.1)).toBe(0.3);
    expect(clampScale(1.234)).toBe(1.23);
    expect(offsetWords({ x: 300, y: -175 })).toBe('300px right of and 175px above');
    expect(offsetWords({ x: -40, y: 0 })).toBe('40px left of');
  });

  it('readMotion takes saved values and drops old or broken ones', () => {
    expect(readMotion({ effect: 'rise', path: null, trigger: 'view' })).toBeNull();
    expect(readMotion(null)).toBeNull();
    const back = readMotion(JSON.parse(JSON.stringify({ ...rise, trigger: 'scroll', feel: 'odd', dur: 20 })))!;
    expect(back).toMatchObject({ dy: 24, preset: 'rise', trigger: 'view', feel: 'gentle', dur: 100 });
  });
});

describe('formatMotionRequest', () => {
  it('one element: what to do, where it starts and ends, when and timing, then the element', () => {
    const p = formatMotionRequest([{ facts, motion: rise }], 'Keep it subtle.');
    expect(p.startsWith('# Animate <h1> “Invoicing that gets you paid on time” in <Hero />')).toBe(true);
    expect(p).toContain('`prefers-reduced-motion: reduce`');
    expect(p).toContain('Keep it subtle.');
    expect(p).toContain('- Starts: 24px below its place (translate(0px, 24px)), transparent (opacity 0).');
    expect(p).toContain('- Ends: at its place, its own size, fully visible. Opacity reaches 1 60% of the way through.');
    expect(p).toContain('- Route: a straight line.');
    expect(p).toContain('- When: the first time it scrolls into view. Plays once.');
    expect(p).toContain('- Timing: 650ms, ease-in-out `cubic-bezier(0.45, 0, 0.2, 1)`.');
    expect(p).toContain('- Add the motion only.');
    expect(p.indexOf('## What to do')).toBeLessThan(p.indexOf('## The motion'));
  });

  it('a curved route: the path in px from its place, and how to build it', () => {
    const lines = motionLines({ ...path({ bends: [{ x: 0, y: 40 }, { x: 0, y: 0 }] }), trigger: 'load', s: 0.8 }).join('\n');
    expect(lines).toContain('- Starts: 300px left of and 100px above its place (translate(-300px, -100px)), at 80% of its size (scale(0.8)), transparent (opacity 0).');
    expect(lines).toMatch(/- Route: a curve drawn on the page\. Move the element by these offsets .*`M-300 -100 C.* 0 0`/);
    expect(lines).toContain('`offset-path`');
  });

  it('hover goes out and back; no fade, no repeat', () => {
    const hover = motionLines({ ...path(), trigger: 'hover', repeat: 'loop' }).join('\n');
    expect(hover).toContain('- Moves: on hover it goes from its place to 300px left of and 100px above its place (translate(-300px, -100px)), and back when the pointer leaves.');
    expect(hover).toContain('- When: while the pointer is over it, going back when the pointer leaves.');
    expect(hover).not.toContain('Loops');
    expect(hover).not.toContain('opacity');
  });

  it('repeat, delay and the order', () => {
    const loop = motionLines({ ...rise, trigger: 'load', repeat: 'yoyo', delay: 200, dur: 900 }).join('\n');
    expect(loop).toContain('- When: when the page loads. Plays forward and back, over and over.');
    expect(loop).toContain('- Timing: 900ms, ease-in-out `cubic-bezier(0.45, 0, 0.2, 1)`, after 200ms.');
    const second = motionLines({ ...rise, order: 'one', idx: 1 }).join('\n');
    expect(second).toContain('after 90ms (one after another with the others, 90ms apart: this one is number 2).');
  });

  it('several elements get numbered sections', () => {
    const p = formatMotionRequest([{ facts, motion: rise }, { facts: { ...facts, element: { ...facts.element, label: 'span.avatar' } }, motion: newMotion('fade') }]);
    expect(p.startsWith('# Animate 2 elements')).toBe(true);
    expect(p).toContain('## 1. h1');
    expect(p).toContain('## 2. span.avatar');
    expect(p).toContain('- Starts: at its place, transparent (opacity 0).');
  });
});

describe('Place and Animate together', () => {
  const placement: Placement = {
    assetPath: '.agent-hover/place/a1.png', mime: 'image/png', fileName: 'sticker.png', publicDir: 'public', width: 240, height: 150,
    relation: 'on', offset: { x: 20, y: 10 }, box: { width: 600, height: 120 },
  };

  it('a placed image with a motion says how it moves, under its spot', () => {
    const p = formatPlaceRequest([{ facts, placement: { ...placement, motion: path() } }]);
    expect(p).toContain('- Motion: animate the image with these exact values (from its spot above):');
    expect(p).toContain('  - Starts: 300px left of and 100px above its place');
    expect(p).toContain('`prefers-reduced-motion: reduce`');
    expect(formatPlaceRequest([{ facts, placement }])).not.toContain('Motion');
  });

  it('both parts in one request: one title, the note once, each part a level down', () => {
    const p = formatChangesRequest([{ facts, placement }], [{ facts, motion: rise }], 'Keep it calm.');
    expect(p.startsWith('# Place 1 image and animate 1 element\n')).toBe(true);
    expect(p.match(/Keep it calm\./g)).toHaveLength(1);
    expect(p).toContain('\n## Place an image: ');
    expect(p).toContain('\n### What to do');
    expect(p).toContain('\n## Animate ');
    expect(p).not.toMatch(/^# Animate/m);
  });

  it('either part alone is its own request, as before', () => {
    expect(formatChangesRequest([{ facts, placement }], [], 'n')).toBe(formatPlaceRequest([{ facts, placement }], 'n'));
    expect(formatChangesRequest([], [{ facts, motion: rise }], 'n')).toBe(formatMotionRequest([{ facts, motion: rise }], 'n'));
  });

  it('the exact values a task carries', () => {
    const v = motionValues(path({ trigger: 'hover', repeat: 'loop' }));
    expect(v).toMatchObject({ dx: -300, dy: -100, fade: false, repeat: 'once', dur: 650 });
    expect(v.path).toMatch(/^M-300 -100 /);
    expect(motionValues(newMotion('fade')).path).toBeNull();
  });
});
