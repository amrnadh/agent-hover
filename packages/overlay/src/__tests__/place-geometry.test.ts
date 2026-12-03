import { describe, expect, it } from 'vitest';
import { gapsAround, insertBar, insertIndex, isRow, type Box } from '../lib/place-geometry.js';

const box = (left: number, top: number, w: number, h: number): Box => ({ left, top, right: left + w, bottom: top + h });

describe('gapsAround', () => {
  it('measures to the nearest neighbour on each side', () => {
    const R = box(100, 100, 50, 50);
    const gaps = gapsAround(R, [box(20, 110, 40, 20), box(70, 120, 10, 10), box(200, 90, 30, 80), box(110, 20, 20, 30), box(100, 260, 50, 10)]);
    const by = Object.fromEntries(gaps.map((g) => [g.side, g]));
    expect(by.left.d).toBe(20); // the nearer of the two on the left
    expect(by.right.d).toBe(50);
    expect(by.top.d).toBe(50);
    expect(by.bottom.d).toBe(110);
    expect(by.left).toMatchObject({ x1: 80, x2: 100, y1: 125, y2: 125 });
  });

  it('inside a card, its inner edges count; things that overlap it or are itself do not', () => {
    const R = box(110, 120, 40, 40);
    const gaps = gapsAround(R, [box(100, 100, 200, 100), box(110, 120, 40, 40), box(130, 130, 100, 10)]);
    const by = Object.fromEntries(gaps.map((g) => [g.side, g.d]));
    expect(by).toEqual({ left: 10, right: 150, top: 20, bottom: 40 });
  });

  it('leaves out gaps under a pixel, and things not beside it', () => {
    expect(gapsAround(box(0, 0, 10, 10), [box(10, 0, 10, 10), box(40, 40, 10, 10)])).toEqual([]);
  });
});

describe('insertion', () => {
  const col = [box(0, 0, 300, 40), box(0, 60, 300, 40), box(0, 120, 300, 40)];
  const row = [box(0, 0, 50, 30), box(60, 0, 50, 30), box(120, 0, 50, 30), box(0, 40, 50, 30)];

  it('finds row or column', () => {
    expect(isRow('flex', 'row', col)).toBe(true);
    expect(isRow('flex', 'column', row)).toBe(false);
    expect(isRow('block', '', col)).toBe(false);
    expect(isRow('grid', '', row)).toBe(true);
  });

  it('picks the gap nearest the pointer, in a column and in a wrapping row', () => {
    expect(insertIndex(col, 10, 10, false)).toBe(0);
    expect(insertIndex(col, 10, 55, false)).toBe(1);
    expect(insertIndex(col, 10, 500, false)).toBe(3);
    expect(insertIndex(row, 70, 10, true)).toBe(1);
    expect(insertIndex(row, 100, 10, true)).toBe(2);
    expect(insertIndex(row, 180, 10, true)).toBe(3); // end of the first line
    expect(insertIndex(row, 60, 50, true)).toBe(4);
  });

  it('draws the line in the gap', () => {
    const parent = box(0, 0, 300, 160);
    expect(insertBar(parent, col, 1, false)).toMatchObject({ dir: 'h', left: 0, right: 300, top: 48.5, bottom: 51.5 });
    expect(insertBar(parent, row, 1, true)).toMatchObject({ dir: 'v', left: 53.5, right: 56.5, top: 0, bottom: 30 });
    expect(insertBar(parent, [], 0, false).top).toBe(2.5);
  });
});
