import { esc, timeAgo } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import type { OverlayApp } from '../app/context.js';

interface Size { w: number; h: number }
interface Shots {
  before?: string; after?: string; beforeSize?: Size; afterSize?: Size;
  /** Names for the two images: Before/After, or Mock/Built for Place. */
  labels?: [string, string];
  /** 'parent': the "after" image is of the element's parent (an asset placed next to the element). */
  scope?: 'self' | 'parent';
  /** Set by the sender (Place's mock): the "before" image is not taken again. */
  fixed?: boolean;
}
interface FileChange { path: string; display: string; status: 'modified' | 'added' | 'deleted'; additions?: number; deletions?: number; reported: boolean }
interface Changes { available: boolean; reason?: string; files: FileChange[]; undoneAt?: string }

const SETTLE_MS = 1500;
/** Width available for the comparison inside the card (440px card minus padding). */
const COMPARE_WIDTH = 406; // the task card is 440px wide while comparing, 16px padding each side
const STORE_KEY = 'agent-hover-shots:';

/**
 * Verify (P3-01): a "before" image of the element when a task is sent, an "after" image once the agent is done
 * and HMR has settled, a before/after compare slider, and Undo of the files the agent changed (git checkpoint
 * taken by the bridge at claim time).
 */
export function setupVerify(app: OverlayApp) {
  const { BRIDGE, fetch, api } = app;
  Object.assign(api, {
    setTaskShot, captureBefore, precaptureBefore, renderTaskVerifyActions, renderCompareAction, renderUndoAction, renderTaskVerifyPanel, onTaskCardAction,
    isTaskPanelOpen: (id: string, kind: 'compare' | 'undo') => isPanel(id, kind),
  });

  const shots = new Map<string, Shots>();
  const changes = new Map<string, Changes>();
  let panel: { id: string; kind: 'compare' | 'undo' } | null = null;
  let busy = false;
  const isPanel = (id: string, kind: 'compare' | 'undo') => !!panel && panel.id === id && panel.kind === kind;

  // ---------- images ----------
  function load(id: string): Shots {
    if (!shots.has(id)) {
      try { shots.set(id, JSON.parse(sessionStorage.getItem(STORE_KEY + id) || '{}')); } catch { shots.set(id, {}); }
    }
    return shots.get(id)!;
  }

  function save(id: string, s: Shots) {
    shots.set(id, s);
    try { sessionStorage.setItem(STORE_KEY + id, JSON.stringify(s)); } catch { /* too large for session storage: memory only */ }
  }

  function inViewport(el: Element) {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
  }

  async function capture(id: string, el: Element | null | undefined, which: 'before' | 'after', allowScroll: boolean) {
    if (!el || !el.isConnected || (!allowScroll && !inViewport(el))) return false;
    try {
      const r = el.getBoundingClientRect();
      const url = await api.captureElement(el);
      if (!url) return false;
      save(id, { ...load(id), [which]: url, [which + 'Size']: { w: Math.round(r.width), h: Math.round(r.height) } });
      return true;
    } catch {
      return false;
    }
  }

  // The "before" image starts when the composer opens (Ask), so it shows the element before the request and a
  // fast agent can't change the page while it is still being captured.
  type Early = { at: number; shot: Promise<{ url: string; size: { w: number; h: number } } | null> };
  const early = new WeakMap<Element, Early>();
  const EARLY_MAX_AGE_MS = 10 * 60 * 1000;

  function precaptureBefore(el: Element | null | undefined) {
    if (!el || !el.isConnected || !inViewport(el)) return;
    const r = el.getBoundingClientRect();
    const size = { w: Math.round(r.width), h: Math.round(r.height) };
    const shot = Promise.resolve(api.captureElement(el))
      .then((url: string | null) => (url ? { url, size } : null))
      .catch(() => null);
    early.set(el, { at: Date.now(), shot });
  }

  /** The sender supplies the "before" image itself (Place: the mock on the page), with its own labels. */
  function setTaskShot(taskId: string, shot: { before: string; beforeSize?: Size; labels?: [string, string]; scope?: 'self' | 'parent' }) {
    save(taskId, { ...load(taskId), ...shot, fixed: true });
  }

  /** The element the images are of: the task's element, or its parent for an asset placed next to it. */
  function shotElement(t: any): Element | null {
    const el = api.elementForTask(t);
    return load(t.id).scope === 'parent' ? el?.parentElement || el : el;
  }

  /** Called when a task is sent from the page: use the image taken when the composer opened, or take one now. */
  async function captureBefore(taskId: string, el: Element | null | undefined) {
    if (load(taskId).fixed) return;
    const pre = el ? early.get(el) : undefined;
    if (el && pre && Date.now() - pre.at < EARLY_MAX_AGE_MS) {
      early.delete(el);
      const shot = await pre.shot;
      if (shot) {
        save(taskId, { ...load(taskId), before: shot.url, beforeSize: shot.size });
        api.renderTaskCard?.();
        api.renderSidebar?.('tasks');
        return;
      }
    }
    capture(taskId, el, 'before', false);
  }

  // After the agent finishes, wait for HMR to settle, then capture the same element again.
  api.onTaskFinished = (task: any) => {
    if (task.status !== 'done') return;
    changes.delete(task.id);
    setTimeout(() => {
      if (!load(task.id).before) return;
      capture(task.id, shotElement(task), 'after', false).then((ok) => { if (ok && panel?.id === task.id) api.renderTaskCard?.(); });
    }, SETTLE_MS);
  };

  async function loadChanges(id: string): Promise<Changes> {
    try {
      const res = await fetch(BRIDGE + `/api/agent/tasks/${encodeURIComponent(id)}/changes`);
      const data = await res.json();
      changes.set(id, data);
      return data;
    } catch {
      return { available: false, reason: 'Dev server unreachable.', files: [] };
    }
  }

  // ---------- task card / Tasks tab ----------
  function renderTaskVerifyActions(t: any): string {
    return renderCompareAction(t) + renderUndoAction(t);
  }

  /** Compare, when there is a before image. `cls` sets the button style; the card shows the icon alone. */
  function renderCompareAction(t: any, cls = 'outline', iconOnly = false): string {
    if (t.status !== 'done' && t.status !== 'failed') return '';
    if (!load(t.id).before) return '';
    return iconOnly
      ? `<button class="ah-tbtn ${cls} icon" data-act="compare" aria-pressed="${isPanel(t.id, 'compare')}" title="Compare before and after" aria-label="Compare">${icon('compare', 15)}</button>`
      : `<button class="ah-tbtn ${cls}" data-act="compare" aria-pressed="${isPanel(t.id, 'compare')}">${icon('compare', 14)}Compare</button>`;
  }

  /** Undo, while the checkpoint can still restore the files. Not offered when the agent changed nothing. */
  function renderUndoAction(t: any, cls = 'outline'): string {
    if (t.status !== 'done' && t.status !== 'failed') return '';
    if (!(t.result?.filesChanged?.length > 0)) return '';
    const ch = changes.get(t.id);
    return t.checkpointId && !ch?.undoneAt && t.review?.state !== 'undone' ? `<button class="ah-tbtn ${cls}" data-act="undo" aria-pressed="${isPanel(t.id, 'undo')}">${icon('undo', 14)}Undo</button>` : '';
  }

  function renderTaskVerifyPanel(t: any): string {
    if (!panel || panel.id !== t.id) {
      const done = changes.get(t.id)?.undoneAt || (t.review?.state === 'undone' ? t.review.at : undefined);
      return done ? `<div class="ah-summary">Undone ${esc(timeAgo(done))}. The files are back to how they were before the agent started.</div>` : '';
    }
    if (panel.kind === 'compare') {
      const s = load(t.id);
      const [l0, l1] = s.labels || ['Before', 'After'];
      if (!s.after) {
        return `<div class="ah-compare-empty">No “after” image yet.<button class="ah-tbtn outline" data-act="capture-after">Capture now</button></div>`;
      }
      // Both images at one scale, top-left aligned, so unchanged parts line up and size changes show.
      const b = s.beforeSize;
      const a = s.afterSize;
      let box = '';
      let bw = '';
      let aw = '';
      if (b && a && b.w && a.w) {
        const k = Math.min(2, COMPARE_WIDTH / Math.max(b.w, a.w));
        box = `;width:${Math.round(Math.max(b.w, a.w) * k)}px;height:${Math.round(Math.max(b.h, a.h) * k)}px`;
        bw = ` style="width:${Math.round(b.w * k)}px"`;
        aw = ` style="width:${Math.round(a.w * k)}px"`;
      }
      return `<div class="ah-compare${box ? ' sized' : ''}" style="--pos:50%${box}">
          <img src="${s.before}" alt="${esc(l0)}"${bw}>
          <div class="after"><img src="${s.after}" alt="${esc(l1)}"${aw}></div>
          <span class="knob" aria-hidden="true">${icon('compare', 14)}</span>
          <span class="tag before">${esc(l0)}</span><span class="tag after">${esc(l1)}</span>
          <input type="range" min="0" max="100" value="50" aria-label="Compare ${esc(l0.toLowerCase())} and ${esc(l1.toLowerCase())}" data-compare-range>
        </div>`;
    }
    // Undo asks inside the card, in place of the buttons: each file and what happens to it.
    const ch = changes.get(t.id);
    const cancel = '<div class="ah-actions"><span class="grow"></span><button class="ah-tbtn" data-act="undo-cancel">Cancel</button></div>';
    if (!ch) return `<div class="ah-confirm ah-undo"><p>Checking which files changed…</p>${cancel}</div>`;
    if (!ch.available) return `<div class="ah-confirm ah-undo"><p>${esc(ch.reason || 'Undo is not available for this task.')}</p>${cancel}</div>`;
    if (!ch.files.length) return `<div class="ah-confirm ah-undo"><p>No files have changed since the agent started.</p>${cancel}</div>`;
    const rows = ch.files.map((f) => {
      const counts = f.additions !== undefined ? `<span class="n">+${f.additions} −${f.deletions}</span>` : '';
      const label = f.status === 'added' ? 'removed' : f.status === 'deleted' ? 'restored' : 'put back';
      return `<li>${icon('file', 13)}<span class="p">${esc(f.display)}</span>${counts}<em>${label}</em>${f.reported ? '' : '<span class="ah-warn-text w">Not listed by the agent: you may have edited it</span>'}</li>`;
    }).join('');
    const n = ch.files.length;
    return `<div class="ah-confirm ah-undo">
        <b>Undo puts ${n === 1 ? 'this file' : 'these files'} back the way ${n === 1 ? 'it was' : 'they were'}</b>
        <ul>${rows}</ul>
        <div class="ah-actions"><span class="grow"></span><button class="ah-tbtn" data-act="undo-cancel">Cancel</button><button class="ah-tbtn danger-fill" data-act="undo-confirm" ${busy ? 'disabled' : ''}>${icon('undo', 14)}Undo ${n} file${n === 1 ? '' : 's'}</button></div>
      </div>`;
  }

  async function onTaskCardAction(act: string | undefined, t: any) {
    if (!t || !act) return;
    if (act === 'compare' || act === 'undo') {
      if (!api.isTaskCardOpen?.(t.id)) api.openTaskCard(t.id);
      panel = isPanel(t.id, act) ? null : { id: t.id, kind: act };
      api.renderTaskCard?.();
      if (panel?.kind === 'undo') {
        await loadChanges(t.id);
        api.renderTaskCard?.();
      }
      return;
    }
    if (act === 'capture-after') {
      const el = shotElement(t);
      if (!el) { api.toast('That element is not on this page any more'); return; }
      await capture(t.id, el, 'after', true);
      api.renderTaskCard?.();
      return;
    }
    if (act === 'undo-cancel') { panel = null; api.renderTaskCard?.(); return; }
    if (act === 'undo-confirm') {
      const ch = changes.get(t.id);
      if (!ch?.files.length || busy) return;
      busy = true;
      api.renderTaskCard?.();
      try {
        const res = await fetch(BRIDGE + `/api/agent/tasks/${encodeURIComponent(t.id)}/undo`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: ch.files.map((f) => f.path) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Undo failed');
        const n = data.restored.length + data.removed.length;
        changes.set(t.id, { ...ch, files: [], undoneAt: new Date().toISOString() });
        panel = null;
        api.toast(data.errors.length ? `Undid ${n} file${n === 1 ? '' : 's'}; ${data.errors.length} could not be restored` : `Undid ${n} file${n === 1 ? '' : 's'}`);
      } catch (err: any) {
        api.toast(err.message || 'Undo failed');
      } finally {
        busy = false;
        api.renderTaskCard?.();
        api.renderSidebar?.('tasks');
      }
    }
  }

  // Comparison images load after the card is placed: re-place it so it stays on screen.
  app.shadow.addEventListener('load', (e) => {
    if ((e.target as Element).closest?.('.ah-compare')) api.requestLayout();
  }, true);

  // Compare slider (delegated; the card re-renders often).
  app.shadow.addEventListener('input', (e) => {
    const range = e.target as HTMLInputElement;
    if (!range.matches?.('[data-compare-range]')) return;
    (range.closest('.ah-compare') as HTMLElement)?.style.setProperty('--pos', range.value + '%');
  });

}
