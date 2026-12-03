import { icon } from './icon.js';

/**
 * Status shapes shared by every card and the sidebar (approved prototype: docs/design/prototype-0.3-cards.html).
 * One shape per state, so it reads without colour: a clock while waiting, a spinner while working, a check when
 * done, an alert when it stopped, the undo arrow once undone.
 */
export type GlyphKind = 'wait' | 'work' | 'ok' | 'bad' | 'undone';

export function glyph(kind: GlyphKind): string {
  if (kind === 'work') return '<span class="ah-gl work" aria-hidden="true"><span class="spin"></span></span>';
  const name = kind === 'ok' ? 'check' : kind === 'bad' ? 'alert' : kind === 'undone' ? 'undo' : 'clock';
  return `<span class="ah-gl ${kind}" aria-hidden="true">${icon(name, 12)}</span>`;
}

export function taskGlyph(t: { status: string; review?: { state?: string } | null }): GlyphKind {
  if (t.status === 'in_progress') return 'work';
  if (t.status === 'failed') return 'bad';
  if (t.status === 'done') return t.review?.state === 'undone' ? 'undone' : 'ok';
  return 'wait';
}
