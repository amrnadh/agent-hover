import { describe, expect, it } from 'vitest';
import { DEFAULT_MOTION, clampMs, motionTag, offsetWords, pathFromTrail, simplify, smoothPath, timingLabel, whatLabel, type Motion } from '../lib/motion.js';
import { formatMotionRequest, motionLines, type PromptFacts } from '../lib/prompt-format.js';

const facts: PromptFacts = {
  element: { label: 'h1', tag: 'h1', isComponent: false, selector: '#hero-headline', classes: ['text-5xl'], size: { width: 600, height: 120 }, text: 'Invoicing that gets you paid on time' },
  component: { name: 'Hero', file: 'src/components/Hero.tsx', startLine: 8, endLine: 40, code: '' },
  hierarchy: ['App', 'Hero', 'h1'],
  notes: [],
  frozen: [],
  page: { path: '/', viewport: { width: 1280, height: 800 } },
  level: 'standard',
};

describe('drawn paths', () => {
  it('simplify keeps corners and drops jitter', () => {
    const line = Array.from({ length: 20 }, (_, i) => ({ x: i * 10, y: i % 2 ? 1 : 0 }));
    expect(simplify(line)).toEqual([line[0], line[19]]);
    const corner = [{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }, { x: 100, y: 100 }];
    expect(simplify(corner)).toEqual([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }]);
  });

  it('smoothPath: a line for two points, cubic curves through more, whole px', () => {
    expect(smoothPath([{ x: 0.4, y: 0 }, { x: 10.6, y: 5 }])).toBe('M0 0 L11 5');
    const d = smoothPath([{ x: 0, y: 0 }, { x: 50, y: -40 }, { x: 100, y: 0 }]);
    expect(d.startsWith('M0 0 C')).toBe(true);
    expect(d.match(/C/g)).toHaveLength(2);
    expect(d.endsWith(' 100 0')).toBe(true);
  });

  it('pathFromTrail: drawn toward the element it arrives; away from it, it travels; its place is 0 0', () => {
    const c = { x: 500, y: 300 };
    const toward = pathFromTrail([{ x: 800, y: 120 }, { x: 650, y: 150 }, { x: 560, y: 240 }, { x: 502, y: 298 }], c)!;
    expect(toward.arrive).toBe(true);
    expect(toward.d.endsWith(' 0 0')).toBe(true);
    expect(toward.other).toEqual({ x: 298, y: -178 });
    const away = pathFromTrail([{ x: 505, y: 305 }, { x: 600, y: 360 }, { x: 700, y: 330 }], c)!;
    expect(away.arrive).toBe(false);
    expect(away.d.startsWith('M0 0')).toBe(true);
    expect(away.other).toEqual({ x: 195, y: 25 });
  });

  it('pathFromTrail: Shift keeps only the ends; a tiny trail is no path', () => {
    const p = pathFromTrail([{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 100, y: 0 }], { x: 0, y: 0 }, true)!;
    expect(p.d).toBe('M0 0 L100 0');
    expect(pathFromTrail([{ x: 0, y: 0 }, { x: 5, y: 5 }], { x: 0, y: 0 })).toBeNull();
  });

  it('offsetWords', () => {
    expect(offsetWords({ x: 300, y: -175 })).toBe('300px right of and 175px above');
    expect(offsetWords({ x: -40, y: 0 })).toBe('40px left of');
    expect(offsetWords({ x: 0, y: 12 })).toBe('12px below');
  });
});

describe('labels', () => {
  it('the tag says everything the agent is told, and leaves out what does not apply', () => {
    expect(motionTag(DEFAULT_MOTION)).toBe('Rise · In view · 600 ms · Smooth');
    expect(motionTag({ ...DEFAULT_MOTION, effect: 'pop', trigger: 'load', dur: 400, ease: 'bouncy', delay: 150, repeat: 'yoyo' })).toBe('Pop · On load · 400 ms · Bouncy · 150 ms delay · back and forth');
    // On hover never repeats; with the scroll there is no duration or delay.
    expect(motionTag({ ...DEFAULT_MOTION, trigger: 'hover', repeat: 'loop' })).toBe('Rise · On hover · 600 ms · Smooth');
    expect(motionTag({ ...DEFAULT_MOTION, trigger: 'scroll', delay: 200, repeat: 'loop' })).toBe('Rise · With scroll · Smooth');
    const path: Motion = { ...DEFAULT_MOTION, path: { d: 'M0 0 L10 0', arrive: true, other: { x: 10, y: 0 } } };
    expect(motionTag(path)).toBe('Arrives along the path · In view · 600 ms · Smooth');
    expect(whatLabel(path)).toBe('Path');
    expect(timingLabel({ ...DEFAULT_MOTION, trigger: 'scroll', ease: 'gentle' })).toBe('With scroll · Gentle');
  });

  it('clampMs', () => {
    expect(clampMs(20, true)).toBe(100);
    expect(clampMs(-5, false)).toBe(0);
    expect(clampMs(9000, false)).toBe(5000);
  });
});

describe('formatMotionRequest', () => {
  it('one element: what to do, exact values, reduced motion, then the element', () => {
    const p = formatMotionRequest([{ facts, motion: DEFAULT_MOTION }], 'Keep it subtle.');
    expect(p.startsWith('# Animate <h1> “Invoicing that gets you paid on time” in <Hero />')).toBe(true);
    expect(p).toContain('`prefers-reduced-motion: reduce`');
    expect(p).toContain('Keep it subtle.');
    expect(p).toContain('- Effect: rise. Fades in while moving up into place: opacity from 0 to 1, and from 24px below its place (translateY(24px)) to its place.');
    expect(p).toContain('- When: the first time it scrolls into view. Plays once.');
    expect(p).toContain('- Timing: 600ms, ease-out `cubic-bezier(0.16, 1, 0.3, 1)`.');
    expect(p).toContain('- Add the motion only.');
    expect(p.indexOf('## What to do')).toBeLessThan(p.indexOf('## The motion'));
  });

  it('a drawn path: the path in px from its place, where the other end is, and how to build it', () => {
    const lines = motionLines({ ...DEFAULT_MOTION, trigger: 'load', dur: 1200, ease: 'gentle', path: { d: 'M300 -175 C200 -200 50 -100 0 0', arrive: true, other: { x: 300, y: -175 } } }).join('\n');
    expect(lines).toContain('- Path: arrives along a path drawn on the page and ends at its place. Move the element by these offsets (a translate, in px; at 0 0 it is exactly where it is now): `M300 -175 C200 -200 50 -100 0 0`');
    expect(lines).toContain('It starts 300px right of and 175px above where it rests.');
    expect(lines).toContain('`offset-path`');
    expect(lines).not.toContain('- Effect:');
    expect(lines).toContain('- Timing: 1200ms, ease-in-out `cubic-bezier(0.65, 0, 0.35, 1)`.');
    const away = motionLines({ ...DEFAULT_MOTION, path: { d: 'M0 0 L120 40', arrive: false, other: { x: 120, y: 40 } } }).join('\n');
    expect(away).toContain('travels along a path drawn on the page, starting from its place');
    expect(away).toContain('It ends 120px right of and 40px below where it rests.');
  });

  it('when, repeat and timing follow the trigger', () => {
    const loop = motionLines({ ...DEFAULT_MOTION, trigger: 'load', repeat: 'yoyo', delay: 200 }).join('\n');
    expect(loop).toContain('- When: when the page loads. Plays forward and back, over and over.');
    expect(loop).toContain(', after a 200ms delay.');
    const hover = motionLines({ ...DEFAULT_MOTION, trigger: 'hover', repeat: 'loop' }).join('\n');
    expect(hover).toContain('- When: while the pointer is over it, reversing when the pointer leaves.');
    expect(hover).not.toContain('Loops');
    const scroll = motionLines({ ...DEFAULT_MOTION, trigger: 'scroll', ease: 'linear', delay: 300 }).join('\n');
    expect(scroll).toContain('- Timing: no duration (the scroll drives it); easing across the scroll: linear.');
    expect(scroll).not.toContain('delay');
  });

  it('several elements get numbered sections', () => {
    const p = formatMotionRequest([{ facts, motion: DEFAULT_MOTION }, { facts: { ...facts, element: { ...facts.element, label: 'span.avatar' } }, motion: { ...DEFAULT_MOTION, effect: 'fade' } }]);
    expect(p.startsWith('# Animate 2 elements')).toBe(true);
    expect(p).toContain('## 1. h1');
    expect(p).toContain('## 2. span.avatar');
    expect(p).toContain('- Effect: fade. Fades in: opacity from 0 to 1.');
  });
});
