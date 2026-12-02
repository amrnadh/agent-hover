import { esc } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import type { OverlayApp } from '../app/context.js';

export interface ToastOptions {
  /** Label for an optional action button, e.g. "View". */
  action?: string;
  onAction?: () => void;
  ms?: number;
}

/** Single-line toast above the dock, with an optional action button. */
export function setupToast(app: OverlayApp) {
  const { shadow, api } = app;
  Object.assign(api, { toast });

  const el = shadow.getElementById('ah-toast') as HTMLElement;
  let timer: ReturnType<typeof setTimeout> | null = null;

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
    // Sit above the dock wherever it is.
    const dock = shadow.getElementById('ah-dock');
    const d = dock && !dock.hidden ? dock.getBoundingClientRect() : null;
    const above = d && d.top > window.innerHeight / 2 && !dock!.classList.contains('vertical');
    // The Talk & point card also sits above the dock: go above it.
    const talk = shadow.getElementById('ah-talk');
    const t = talk && !talk.hidden ? talk.getBoundingClientRect() : null;
    const floor = t && t.top > window.innerHeight / 2 ? t.top : above ? d!.top : null;
    el.style.bottom = floor != null ? `${Math.round(window.innerHeight - floor + 10)}px` : '';
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { el.hidden = true; }, opts.ms ?? (hasAction ? 5000 : 3000));
  }
}
