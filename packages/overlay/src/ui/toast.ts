import { esc } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import type { OverlayApp } from '../app/context.js';

export interface ToastOptions {
  /** Label for an optional action button, e.g. "View". */
  action?: string;
  onAction?: () => void;
  ms?: number;
  /** A how-to hint: it goes as soon as you click or press a key (you've started doing it). */
  hint?: boolean;
}

/** Single-line toast above the dock, with an optional action button. */
export function setupToast(app: OverlayApp) {
  const { shadow, api } = app;
  Object.assign(api, { toast, placeToast });

  const el = shadow.getElementById('ah-toast') as HTMLElement;
  let timer: ReturnType<typeof setTimeout> | null = null;

  /** Above the dock wherever it is; above a card or panel that sits on the dock (Talk & point, Send, Place, Animate). Called again when one opens or closes. */
  function placeToast() {
    if (el.hidden) return;
    const dock = shadow.getElementById('ah-dock');
    const d = dock && !dock.hidden ? dock.getBoundingClientRect() : null;
    const above = d && d.top > window.innerHeight / 2 && !dock!.classList.contains('vertical');
    const cards = ['ah-talk', 'ah-send-card', 'ah-place-sheet', 'ah-motion-sheet'].map((id) => shadow.getElementById(id)).filter((c) => c && !c.hidden).map((c) => c!.getBoundingClientRect()).filter((r) => r.top > window.innerHeight / 2);
    const floor = cards.length ? Math.min(...cards.map((r) => r.top)) : above ? d!.top : null;
    el.style.bottom = floor != null ? `${Math.round(window.innerHeight - floor + 10)}px` : '';
  }

  function toast(message: string, opts: ToastOptions = {}) {
    const hasAction = !!(opts.action && opts.onAction);
    el.innerHTML = `<span>${esc(message)}</span>` + (hasAction ? `<button class="ah-tbtn quiet" data-act>${opts.action === 'Undo' ? icon('undo', 14) : ''}${esc(opts.action)}</button>` : '');
    el.classList.toggle('has-action', hasAction);
    if (hasAction) {
      (el.querySelector('[data-act]') as HTMLElement).onclick = () => {
        el.hidden = true;
        opts.onAction!();
      };
    }
    el.hidden = false;
    placeToast();
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { el.hidden = true; }, opts.ms ?? (hasAction ? 5000 : 3000));
    stopHint?.();
    if (opts.hint) {
      const shown = el.innerHTML;
      // Next tick, so the click or key that showed the hint doesn't take it away.
      const go = () => { if (el.innerHTML === shown) el.hidden = true; stopHint?.(); };
      const t = setTimeout(() => { window.addEventListener('pointerdown', go, true); window.addEventListener('keydown', go, true); }, 0);
      stopHint = () => { clearTimeout(t); window.removeEventListener('pointerdown', go, true); window.removeEventListener('keydown', go, true); stopHint = null; };
    }
  }
  let stopHint: (() => void) | null = null;
}
