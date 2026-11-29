import { describe, it, expect } from 'vitest';
import { syncRefs, deleteToken } from '../lib/talk-text';

describe('syncRefs', () => {
  it('leaves the text alone while every element is still there', () => {
    expect(syncRefs('make [1] look like [2]', 2)).toEqual({ text: 'make [1] look like [2]', keep: [0, 1] });
  });

  it('drops a deleted element and renumbers the ones after it', () => {
    expect(syncRefs('swap [1] and [3]', 3)).toEqual({ text: 'swap [1] and [2]', keep: [0, 2] });
    expect(syncRefs('only [2] now', 2)).toEqual({ text: 'only [1] now', keep: [1] });
  });

  it('ignores numbers that are not elements', () => {
    expect(syncRefs('make [1] look like [7]', 1)).toEqual({ text: 'make [1] look like [7]', keep: [0] });
    expect(syncRefs('nothing left', 2)).toEqual({ text: 'nothing left', keep: [] });
  });
});

describe('deleteToken', () => {
  it('Backspace right after a token removes all of it', () => {
    const t = 'make [12] red';
    expect(deleteToken(t, 9, 9, true)).toEqual({ text: 'make  red', caret: 5 });
  });

  it('Delete right before a token removes all of it', () => {
    expect(deleteToken('make [1] red', 5, 5, false)).toEqual({ text: 'make  red', caret: 5 });
  });

  it('acts normally elsewhere or with a selection', () => {
    expect(deleteToken('make [1] red', 3, 3, true)).toBeNull();
    expect(deleteToken('make [1] red', 9, 9, true)).toBeNull(); // after the space
    expect(deleteToken('make [1] red', 5, 8, true)).toBeNull();
  });
});
