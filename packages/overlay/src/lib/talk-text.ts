/**
 * Talk & point: the sentence keeps the elements you pointed at as [1], [2]… These helpers keep the numbers and the
 * element list in step while you edit the text.
 */

/**
 * Elements whose [n] is no longer in the text were deleted: drop them and renumber the rest, in the list and in the
 * text. `keep` lists the old (0-based) indexes still in use, in order. Numbers outside 1…count are left alone.
 */
export function syncRefs(text: string, count: number): { text: string; keep: number[] } {
  const present = new Set(
    [...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= count),
  );
  const keep = Array.from({ length: count }, (_, i) => i).filter((i) => present.has(i + 1));
  if (keep.length === count) return { text, keep };
  const renumber = new Map(keep.map((old, i) => [old + 1, i + 1]));
  const out = text.replace(/\[(\d+)\]/g, (m, d) => {
    const next = renumber.get(Number(d));
    return next ? `[${next}]` : m;
  });
  return { text: out, keep };
}

/**
 * Backspace right after a [n], or Delete right before one, removes the whole token, like deleting a chip.
 * Returns null when the key should do what it normally does.
 */
export function deleteToken(text: string, start: number, end: number, back: boolean): { text: string; caret: number } | null {
  if (start !== end) return null;
  if (back) {
    const m = text.slice(0, start).match(/\[\d+\]$/);
    if (!m) return null;
    const from = start - m[0].length;
    return { text: text.slice(0, from) + text.slice(start), caret: from };
  }
  const m = text.slice(start).match(/^\[\d+\]/);
  if (!m) return null;
  return { text: text.slice(0, start) + text.slice(start + m[0].length), caret: start };
}
