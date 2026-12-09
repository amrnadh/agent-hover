import { describe, expect, it } from 'vitest';
import { formatPlaceRequest, placeBaseName, type PromptFacts, type Placement } from '../lib/prompt-format.js';

const facts: PromptFacts = {
  element: { label: 'div.card', tag: 'div', isComponent: false, selector: 'section > div.card', classes: ['card', 'p-4'], size: { width: 400, height: 200 } },
  component: { name: 'StatCard', file: 'src/components/StatCard.tsx', startLine: 6, endLine: 20, code: '' },
  hierarchy: ['App', 'StatCard', 'div.card'],
  notes: [],
  frozen: [],
  page: { path: '/', viewport: { width: 1280, height: 800 } },
  level: 'standard',
};

const png: Placement = {
  assetPath: '.agent-hover/place/1a2b3c4d.png',
  mime: 'image/png',
  fileName: 'Acme Logo (final).PNG',
  publicDir: 'public',
  width: 120,
  height: 40,
  natural: { width: 480, height: 160 },
  relation: 'on',
  offset: { x: 264, y: 16 },
  box: { width: 400, height: 200 },
  alt: 'Acme',
};

describe('formatPlaceRequest', () => {
  it('one image: the spot on the element, its size, and where to copy the file', () => {
    const p = formatPlaceRequest([{ facts, placement: { ...png, align: 'top right', rotation: 15 } }], 'Match the other logos.');
    expect(p.startsWith('# Place an image:')).toBe(true);
    expect(p).toContain('`.agent-hover/place/1a2b3c4d.png`');
    expect(p).toContain('`public/acme-logo-final.png`');
    expect(p).toContain("264px from the element's left and 16px from its top (66% across, 8% down)");
    expect(p).toContain('aligned top right on the element');
    expect(p).toContain('120×40px (30% of the element\'s width)');
    expect(p).toContain('The file itself is 480×160px');
    expect(p).toContain('Rotated 15° clockwise');
    expect(p).toContain('Alt text: “Acme”');
    expect(p).toContain('Match the other logos.');
    expect(p).toContain("Don't reference `.agent-hover/`");
    expect(p.indexOf('## What to do')).toBeLessThan(p.indexOf('## Where it goes'));
  });

  it('behind the text and opacity: said only when set, and behind only on an element', () => {
    const plain = formatPlaceRequest([{ facts, placement: png }]);
    expect(plain).not.toContain('- Layer:');
    expect(plain).not.toContain('- Opacity:');
    const set = formatPlaceRequest([{ facts, placement: { ...png, behind: true, opacity: 0.6 } }]);
    expect(set).toContain("- Layer: behind the element's own content (its text, buttons and images) and above its background.");
    expect(set).toContain('`isolation: isolate` on the element, and the image absolutely positioned with `z-index: -1` and `pointer-events: none`');
    expect(set).toContain('- Opacity: 60%.');
    // Layer and opacity come after where it goes and before its size, so they read as part of the spot.
    expect(set.indexOf('- Spot:')).toBeLessThan(set.indexOf('- Layer:'));
    expect(set.indexOf('- Opacity:')).toBeLessThan(set.indexOf('- Size on the page:'));
    // Full opacity says nothing; in the layout or below an element, there's no text to be behind.
    expect(formatPlaceRequest([{ facts, placement: { ...png, opacity: 1 } }])).not.toContain('- Opacity:');
    expect(formatPlaceRequest([{ facts, placement: { ...png, relation: 'after', behind: true, flow: 'row' } }])).not.toContain('- Layer:');
    expect(formatPlaceRequest([{ facts, placement: { ...png, relation: 'below', behind: true } }])).not.toContain('- Layer:');
    const video = formatPlaceRequest([{ facts, placement: { ...png, mime: 'video/mp4', fileName: 'loop.mp4', behind: true } }]);
    expect(video).toContain('the video absolutely positioned');
  });

  it('says when it sticks out of the element, and describes a spot below it', () => {
    const out = formatPlaceRequest([{ facts, placement: { ...png, offset: { x: -10, y: 180 } } }]);
    expect(out).toContain('10px past its left edge');
    expect(out).toContain('20px past its bottom edge');
    const below = formatPlaceRequest([{ facts, placement: { ...png, relation: 'below', offset: { x: 0, y: 24 } } }]);
    expect(below).toContain('in the space below the element, 24px under it');
  });

  it('in the layout: before or after an element, in its row or column, sized against the container', () => {
    const after = formatPlaceRequest([{ facts, placement: { ...png, relation: 'after', offset: { x: 0, y: 0 }, box: { width: 600, height: 300 }, flow: 'column', container: 'Testimonial', align: 'center' } }]);
    expect(after).toContain('## Where it goes\nAfter <div> in <StatCard />');
    expect(after).toContain("in the page's layout, right after the element, as the next item in the same column (inside Testimonial)");
    expect(after).toContain('20% of the container\'s width');
    expect(after).not.toContain('aligned center');
    const before = formatPlaceRequest([{ facts, placement: { ...png, relation: 'before', flow: 'row' } }]);
    expect(before).toContain('right before the element, as the previous item in the same row');
    const inside = formatPlaceRequest([{ facts, placement: { ...png, relation: 'inside' } }]);
    expect(inside).toContain('inside the element, as its content');
  });

  it('several assets become one task, each with its own spot', () => {
    const p = formatPlaceRequest([
      { facts, placement: png },
      { facts, placement: { ...png, assetPath: '.agent-hover/place/9f.webm', mime: 'video/webm', fileName: 'loop.webm', video: { loop: true, muted: true, autoplay: true }, alt: '' } },
    ]);
    expect(p.startsWith('# Place 2 assets')).toBe(true);
    expect(p).toContain('## 1. Acme Logo (final).PNG');
    expect(p).toContain('## 2. loop.webm');
    expect(p).toContain('autoplay, loop, muted, playsInline');
  });

  it('SVGs get a safety note; no alt text means decorative', () => {
    const p = formatPlaceRequest([{ facts, placement: { ...png, mime: 'image/svg+xml', assetPath: '.agent-hover/place/ab.svg', publicDir: null, alt: undefined } }]);
    expect(p).toContain('check it before inlining');
    expect(p).toContain('decorative (alt="")');
    expect(p).toContain('where this project keeps its images');
  });
});

describe('placeBaseName', () => {
  it('makes a safe file name, falling back when there is none', () => {
    expect(placeBaseName('Hero Shot 2x.webp', 'x')).toBe('hero-shot-2x');
    expect(placeBaseName('...', 'fallback')).toBe('fallback');
    expect(placeBaseName(undefined, 'fallback')).toBe('fallback');
  });
});
