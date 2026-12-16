import { anchorTo, byDock, esc } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import { buildCSSSelector } from '../lib/dom.js';
import { prettyAgentName } from '../lib/task-status.js';
import { formatPlaceRequest, type Placement } from '../lib/prompt-format.js';
import { boxOf, gapsAround, insertBar, insertIndex, isRow } from '../lib/place-geometry.js';
import { loadPlaced, savePlaced, type StoredItem } from '../lib/place-store.js';
import type { OverlayApp } from '../app/context.js';

/** What Place takes: checked again by the bridge from the file's own bytes. */
export const PLACE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'video/mp4', 'video/webm'];
const MAX_BYTES = 50 * 1024 * 1024;
const MAX_VERSIONS = 4;
const SNAP = 5;
const HISTORY = 100;
/** Text-level elements: a placed image is described against the block they sit in. */
const TEXT = new Set(['H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'P', 'SPAN', 'B', 'I', 'EM', 'STRONG', 'A', 'TD', 'TH', 'TR', 'TBODY', 'THEAD', 'LI', 'LABEL', 'SMALL', 'BUTTON', 'IMG', 'SVG', 'PATH', 'svg', 'path']);
/** Elements an image is never put inside when it goes into the layout (it goes beside them). */
const NOT_A_CONTAINER = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'PRE', 'CODE', 'BUTTON', 'A', 'LABEL', 'INPUT', 'SELECT', 'TEXTAREA', 'IMG', 'VIDEO', 'CANVAS', 'IFRAME', 'svg']);
const ALIGN_LABEL: Record<string, string> = { tl: 'top left', tc: 'top center', tr: 'top right', ml: 'middle left', mc: 'center', mr: 'middle right', bl: 'bottom left', bc: 'bottom center', br: 'bottom right' };

/** Whether a dropped or pasted file is one Place can use. */
export function isPlaceable(file: { type: string; size: number }): boolean {
  return PLACE_TYPES.includes(file.type) && file.size > 0 && file.size <= MAX_BYTES;
}

interface Asset { file: File; url: string; mime: string; name: string; natural?: { width: number; height: number } }
/** In the page's layout: the container it goes in, the child it goes before (null: at the end). */
interface At { parent: Element; before: Element | null; row: boolean }
interface Item {
  id: number;
  /** Ours, in the overlay: the image itself while it floats, a hit box over the page's copy while it is in the layout. */
  el: HTMLElement;
  versions: Asset[];
  active: number;
  /** Floating: the page element it sits on, and its top-left offset from that element's top-left (px). */
  anchor: Element | null;
  /** How to find the anchor again after a reload or hot update. */
  anchorSel: string;
  dx: number;
  dy: number;
  /** Its last document position (px): used without an anchor, or when the anchor is gone. */
  px: number;
  py: number;
  w: number;
  rot: number;
  align: string | null;
  alt: string;
  note: string;
  z: number;
  /** Floating: behind the text of what it sits on (its anchor) and above that element's background. */
  behind: boolean;
  /** 0 to 1. */
  op: number;
  mode: 'free' | 'layout';
  at: At | null;
  atSel: { parent: string; before: string | null } | null;
  /** In the layout: the image in the page, so the page makes room for it. */
  node: HTMLElement | null;
  /** Behind the text: the image in the page, inside its anchor at z-index -1 (our `el` stays as the hit box). */
  under: HTMLElement | null;
  /** Where you dropped it (document px), until its real size is known and it can be centered there. */
  drop?: { x: number; y: number };
}
type Snap = Array<Omit<Item, 'el' | 'node' | 'under' | 'drop'>>;
interface Ins { at: At; bar: { left: number; top: number; right: number; bottom: number; dir: 'h' | 'v' }; label: string }

/**
 * Place (0.3), like a design tool: images and video go anywhere on the page. Drag them, snap to the edges and centers
 * of what's around with the gaps shown, resize, rotate, align, add versions, remove. They float in Agent Hover's own
 * layer, or, with ⌘ held while dragging, go into the page's layout (the page makes room). ⌘Z / ⇧⌘Z undo and redo,
 * ⌘D duplicates, right-click for the rest. They survive a reload until sent or cleared. Send opens a card listing
 * each one and where it goes; it stages each file in .agent-hover/place/ and tells the agent where each one sits.
 */
export function setupPlace(app: OverlayApp) {
  const { BRIDGE, fetch, shadow, state, api } = app;
  Object.assign(api, { openPlace, closePlace: placeEscape, placeEscape, placeKey, isPlaceOpen, togglePlace, placeFiles, placeYield, placeLeaveForComment, placedCount: () => items.length });

  const $ = (id: string) => shadow.getElementById(id) as HTMLElement;
  const layer = $('ah-layer-place');
  const pal = $('ah-d-pal');
  const placeBtn = $('ah-d-place');
  const pop = $('ah-pal-pop');
  const frame = $('ah-place-frame');
  const tag = $('ah-place-tag');
  const sizeTip = $('ah-place-size');
  const guideV = $('ah-guide-v');
  const guideH = $('ah-guide-h');
  const dropTip = $('ah-place-drop');
  const dist = $('ah-place-dist');
  const insBar = $('ah-place-ins');
  const menu = $('ah-place-menu');
  const card = $('ah-place-card');
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = PLACE_TYPES.join(',');
  fileInput.multiple = true;

  let items: Item[] = [];
  let activeId: number | null = null;
  let hoverId: number | null = null;
  let seq = 1;
  let open = false;
  let popKind: string | null = null;
  let cardOpen = false;
  let altDown = false;
  /** Files added this session, offered again in the palette. */
  const recent: Asset[] = [];
  /** Where the next file from the picker goes: on the selection, a new version, replacing the shown one, or the middle of the view. */
  let pickFor: 'center' | 'selection' | 'version' | 'replace' = 'center';
  let gesture: null | {
    kind: 'move' | 'resize' | 'rotate'; it: Item; x: number; y: number; left: number; top: number; w: number; corner?: string; cx: number; cy: number;
    targets: DOMRect[]; before: Snap; moved: boolean; ins: Ins | null;
  } = null;
  let sending = false;
  let hist: Array<{ s: Snap; label: string }> = [];
  let fut: Array<{ s: Snap; label: string }> = [];

  const act = () => items.find((i) => i.id === activeId) || null;
  const maxZ = () => Math.max(0, ...items.map((i) => i.z));
  const name = (el: Element) => api.nameFor({ isDomElement: true, element: el });
  const selOf = (el: Element) => (el === document.body ? 'body' : buildCSSSelector(el));
  const find = (sel: string | null | undefined): Element | null => {
    if (!sel) return null;
    try { const el = document.querySelector(sel); return el && !el.closest('#agent-hover-root') ? el : null; } catch { return null; }
  };

  // ---------- assets ----------
  function assetOf(file: File): Asset {
    const known = recent.find((r) => r.file === file);
    if (known) return known;
    const a: Asset = { file, url: URL.createObjectURL(file), mime: file.type, name: file.name || (file.type.startsWith('video/') ? 'clip.mp4' : 'pasted.png') };
    if (a.mime.startsWith('video/')) {
      const v = document.createElement('video');
      v.preload = 'metadata';
      v.onloadedmetadata = () => { a.natural = { width: v.videoWidth, height: v.videoHeight }; refit(a); };
      v.src = a.url;
    } else {
      const im = new Image();
      im.onload = () => { a.natural = { width: im.naturalWidth, height: im.naturalHeight }; refit(a); };
      im.src = a.url;
    }
    recent.unshift(a);
    if (recent.length > 6) recent.length = 6;
    return a;
  }
  /** First size: its own width, at most 240px; set again once the file's size is known. */
  function refit(a: Asset) {
    for (const it of items) {
      if (it.versions[it.active] !== a || it.el.dataset.sized) continue;
      it.el.dataset.sized = '1';
      it.w = Math.round(Math.min(a.natural?.width || 200, 240));
      if (it.drop && a.natural) {
        const h = (it.w * a.natural.height) / a.natural.width;
        setRect(it, it.drop.x - window.scrollX - it.w / 2, it.drop.y - window.scrollY - h / 2);
        reanchor(it);
      }
      delete it.drop;
      paint(it);
    }
    renderPal();
    api.requestLayout();
  }
  function media(a: Asset): HTMLImageElement | HTMLVideoElement {
    const m = document.createElement(a.mime.startsWith('video/') ? 'video' : 'img') as HTMLImageElement | HTMLVideoElement;
    m.src = a.url;
    m.draggable = false;
    if (m instanceof HTMLVideoElement) { m.muted = true; m.loop = true; m.autoplay = true; m.playsInline = true; }
    else m.alt = '';
    return m;
  }

  // ---------- items ----------
  function makeItem(id: number, versions: Asset[]): Item {
    const el = document.createElement('div');
    el.className = 'ah-ph';
    layer.appendChild(el);
    const it: Item = { id, el, versions, active: 0, anchor: null, anchorSel: '', dx: 0, dy: 0, px: 0, py: 0, w: 200, rot: 0, align: null, alt: '', note: '', z: 1, behind: false, op: 1, mode: 'free', at: null, atSel: null, node: null, under: null };
    el.addEventListener('pointerdown', (e) => { if (e.button === 0) startGesture(e, it, 'move'); });
    el.addEventListener('contextmenu', (e) => openMenu(e, it));
    el.addEventListener('pointerenter', () => { hoverId = it.id; if (altDown) drawAltGaps(); });
    el.addEventListener('pointerleave', () => { if (hoverId === it.id) hoverId = null; });
    return it;
  }
  /**
   * Shows an item as it is now: floating in our layer, behind the text of what it sits on (a copy in the page, our
   * image hidden but kept as the hit box), or in the page's layout with a hit box over it.
   */
  function paint(it: Item) {
    const a = it.versions[it.active];
    // Behind the text goes under every image in front, so its hit box does too.
    it.el.style.zIndex = String(it.behind && it.mode === 'free' ? it.z - 100000 : it.z + 100000);
    if (it.mode === 'free') {
      if (it.node) { it.node.remove(); it.node = null; }
      it.el.classList.remove('hit');
      if (it.el.dataset.src !== a.url) { it.el.replaceChildren(media(a)); it.el.dataset.src = a.url; }
      (it.el.firstElementChild as HTMLElement | null)?.style.setProperty('opacity', String(it.op));
      paintUnder(it);
      return;
    }
    // In the layout there is no text to go behind; floated out again, it starts in front.
    it.behind = false;
    paintUnder(it);
    it.el.classList.add('hit');
    if (it.el.dataset.src) { it.el.replaceChildren(); it.el.dataset.src = ''; }
    if (!it.node || it.node.dataset.src !== a.url) {
      it.node?.remove();
      it.node = media(a);
      it.node.setAttribute('data-ah-place', String(it.id));
      it.node.dataset.src = a.url;
    }
    Object.assign(it.node.style, { display: 'block', flex: 'none', width: it.w + 'px', maxWidth: '100%', height: 'auto', margin: '0', transform: it.rot ? `rotate(${it.rot}deg)` : '', opacity: it.op < 1 ? String(it.op) : '' });
    insertNode(it);
    // In a column, follow the column's own alignment (a centred quote gets a centred image), as built code would.
    const parent = it.node.parentElement;
    if (parent && !it.at?.row) {
      const align = getComputedStyle(parent).textAlign;
      it.node.style.marginLeft = align === 'center' || align === 'right' || align === 'end' ? 'auto' : '0';
      it.node.style.marginRight = align === 'center' ? 'auto' : '0';
    }
  }
  /** Puts the page copy where it belongs; finds the container again if the page re-rendered it. */
  function insertNode(it: Item) {
    if (!it.node || !it.at) return;
    if (!it.at.parent.isConnected && it.atSel) {
      const parent = find(it.atSel.parent);
      if (parent) it.at = { parent, before: find(it.atSel.before), row: it.at.row };
    }
    const { parent } = it.at;
    if (!parent.isConnected) return;
    const before = it.at.before && it.at.before.parentElement === parent ? it.at.before : null;
    // Already there (other placed images beside it don't count).
    if (it.node.parentElement === parent && sibling(it.node, 'next') === before) return;
    parent.insertBefore(it.node, before);
  }
  /** Elements an image sits behind, with their own inline `isolation` from before, to put back once none does. */
  const isolated = new Map<HTMLElement, string>();
  /**
   * Behind the text: a copy of the image goes inside the element it sits on, absolutely positioned at z-index -1,
   * and the element becomes its own stacking context (isolation: isolate). The copy then paints over the element's
   * background and under its content, which is what the agent is asked to build. Anything else: no copy.
   */
  function paintUnder(it: Item) {
    const a = it.versions[it.active];
    const host = it.mode === 'free' && it.behind && it.anchor?.isConnected && it.anchor instanceof HTMLElement ? it.anchor : null;
    it.el.classList.toggle('behind', !!host);
    if (!host) {
      if (it.under) { it.under.remove(); it.under = null; unisolate(); }
      return;
    }
    if (!it.under || it.under.dataset.src !== a.url) {
      it.under?.remove();
      it.under = media(a);
      it.under.setAttribute('data-ah-place', String(it.id));
      it.under.setAttribute('aria-hidden', 'true');
      it.under.dataset.src = a.url;
    }
    if (!isolated.has(host)) { isolated.set(host, host.style.isolation); host.style.isolation = 'isolate'; }
    if (it.under.parentElement !== host) { host.appendChild(it.under); unisolate(); }
    Object.assign(it.under.style, { position: 'absolute', zIndex: '-1', pointerEvents: 'none', display: 'block', margin: '0', maxWidth: 'none', height: 'auto', width: it.w + 'px', opacity: it.op < 1 ? String(it.op) : '' });
    placeUnder(it);
  }
  /** Puts the page copy exactly where the image is, wherever its containing block turns out to be. */
  function placeUnder(it: Item) {
    const u = it.under;
    if (!u) return;
    const r = rectOf(it);
    Object.assign(u.style, { left: '0px', top: '0px', transform: '' });
    const b = u.getBoundingClientRect();
    Object.assign(u.style, { left: Math.round(r.left - b.left) + 'px', top: Math.round(r.top - b.top) + 'px', transform: it.rot ? `rotate(${it.rot}deg)` : '' });
  }
  /** Gives each element back its own isolation once no image sits behind its text. */
  function unisolate() {
    for (const [host, before] of isolated) {
      if (items.some((i) => i.under?.parentElement === host)) continue;
      host.style.isolation = before;
      isolated.delete(host);
    }
  }
  /** Takes an item off the page entirely: our image, and any copy in the page. */
  function detach(it: Item) {
    it.el.remove();
    it.node?.remove();
    it.under?.remove();
    it.under = null;
  }
  function setAt(it: Item, at: At) {
    it.at = at;
    it.atSel = { parent: selOf(at.parent), before: at.before ? selOf(at.before) : null };
  }

  // ---------- page geometry ----------
  /** The page element at a point (never Agent Hover's own UI), raised from text to the block it sits in. */
  function pageElementAt(x: number, y: number): Element | null {
    let el = document.elementsFromPoint(x, y).find((e) => !e.closest('#agent-hover-root') && !e.closest('[data-ah-place]')) || null;
    while (el && el !== document.body && TEXT.has(el.tagName)) el = el.parentElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    return el;
  }
  function rectOf(it: Item): { left: number; top: number; width: number; height: number } {
    if (it.mode === 'layout' && it.node?.isConnected) {
      const b = it.node.getBoundingClientRect();
      const w = it.node.offsetWidth, h = it.node.offsetHeight;
      return { left: b.left + b.width / 2 - w / 2, top: b.top + b.height / 2 - h / 2, width: w, height: h };
    }
    const n = it.versions[it.active].natural;
    const h = n ? (it.w * n.height) / n.width : it.w;
    if (it.anchor && it.anchor.isConnected) {
      const r = it.anchor.getBoundingClientRect();
      return { left: r.left + it.dx, top: r.top + it.dy, width: it.w, height: h };
    }
    return { left: it.px - window.scrollX, top: it.py - window.scrollY, width: it.w, height: h };
  }
  /** Ties it to the element under its center (so it scrolls and moves with it). */
  function reanchor(it: Item) {
    if (it.mode !== 'free') return;
    const r = rectOf(it);
    const el = pageElementAt(r.left + r.width / 2, r.top + r.height / 2);
    it.anchor = el;
    it.anchorSel = el ? selOf(el) : '';
    it.px = r.left + window.scrollX;
    it.py = r.top + window.scrollY;
    if (el) { const a = el.getBoundingClientRect(); it.dx = r.left - a.left; it.dy = r.top - a.top; }
  }
  function setRect(it: Item, left: number, top: number) {
    if (it.anchor && it.anchor.isConnected) { const a = it.anchor.getBoundingClientRect(); it.dx = left - a.left; it.dy = top - a.top; }
    it.px = left + window.scrollX;
    it.py = top + window.scrollY;
  }
  /** A floating copy of an item at a viewport rect, out of the layout. */
  function float(it: Item, r: { left: number; top: number }) {
    it.mode = 'free';
    it.at = null;
    it.atSel = null;
    it.anchor = null;
    it.px = r.left + window.scrollX;
    it.py = r.top + window.scrollY;
    reanchor(it);
    paint(it);
  }

  /** Where an image would go in the page's layout for a pointer at (x, y): the container, the spot, and a line to show it. */
  function insertionAt(x: number, y: number): Ins | null {
    let el = document.elementsFromPoint(x, y).find((e) => !e.closest('#agent-hover-root') && !e.closest('[data-ah-place]')) || null;
    // Raise from inline content (text, icons) to the box it sits in.
    while (el && el !== document.body && (el instanceof SVGElement || ['inline', 'contents'].includes(getComputedStyle(el).display))) el = el.parentElement;
    if (!el || el === document.documentElement) el = document.body;
    const inFlow = (k: Element) => {
      if (k.hasAttribute('data-ah-place') || k.id === 'agent-hover-root') return false;
      const cs = getComputedStyle(k);
      return cs.display !== 'none' && cs.position !== 'absolute' && cs.position !== 'fixed';
    };
    const inside = (k: Element) => { const r = k.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; };
    const own = Array.from(el.children).filter(inFlow);
    let parent: Element;
    if (el === document.body || (own.length && !own.some(inside) && !NOT_A_CONTAINER.has(el.tagName))) parent = el;
    else parent = el.parentElement || document.body;
    const kids = Array.from(parent.children).filter(inFlow);
    const boxes = kids.map((k) => boxOf(k.getBoundingClientRect()));
    const cs = getComputedStyle(parent);
    const row = isRow(cs.display, cs.flexDirection, boxes);
    const idx = insertIndex(boxes, x, y, row);
    const before = kids[idx] || null;
    const prev = kids[idx - 1];
    const label = prev ? `after ${name(prev)}` : before ? `before ${name(before)}` : `in ${name(parent)}`;
    return { at: { parent, before, row }, bar: insertBar(boxOf(parent.getBoundingClientRect()), boxes, idx, row), label };
  }

  // ---------- history ----------
  function snap(): Snap {
    return items.map(({ el: _e, node: _n, under: _u, drop: _d, ...rest }) => ({ ...rest, versions: rest.versions.slice(), at: rest.at ? { ...rest.at } : null, atSel: rest.atSel ? { ...rest.atSel } : null }));
  }
  function remember(s: Snap, label: string) {
    hist.push({ s, label });
    if (hist.length > HISTORY) hist.shift();
    fut = [];
  }
  /** Call before a change: Undo goes back to how it was. */
  function commit(label: string) { remember(snap(), label); }
  function restore(s: Snap) {
    const before = items;
    const keep = new Set(s.map((x) => x.id));
    for (const it of before) if (!keep.has(it.id)) detach(it);
    items = s.map((x) => {
      const it = before.find((i) => i.id === x.id) || makeItem(x.id, x.versions);
      Object.assign(it, { ...x, versions: x.versions.slice(), at: x.at ? { ...x.at } : null, atSel: x.atSel ? { ...x.atSel } : null });
      it.el.dataset.sized = '1';
      return it;
    });
    items.forEach(paint);
    if (activeId !== null && !keep.has(activeId)) activeId = null;
    items.forEach((i) => i.el.classList.toggle('on', i.id === activeId));
    closeMenu();
    closePop();
    changed();
  }
  function undo(): boolean {
    const h = hist.pop();
    if (!h) return false;
    fut.push({ s: snap(), label: h.label });
    restore(h.s);
    api.toast(`Undid ${h.label}`, { action: 'Redo', onAction: redo });
    return true;
  }
  function redo(): boolean {
    const f = fut.pop();
    if (!f) return false;
    hist.push({ s: snap(), label: f.label });
    restore(f.s);
    api.toast(`Redid ${f.label}`);
    return true;
  }
  /** After any change: the dock, the send card, the frame, and what's kept for a reload. */
  function changed() {
    unisolate();
    renderPal();
    renderCard();
    api.requestLayout();
    persist();
  }

  // ---------- adding ----------
  function addAt(asset: Asset, x: number, y: number): Item {
    commit('add');
    const it = makeItem(seq++, [asset]);
    const n = asset.natural;
    const w = Math.round(Math.min(n?.width || 200, 240));
    const h = n ? (w * n.height) / n.width : w;
    it.w = w;
    it.z = maxZ() + 1;
    if (n) it.el.dataset.sized = '1';
    else it.drop = { x: x + window.scrollX, y: y + window.scrollY };
    it.px = x - w / 2 + window.scrollX;
    it.py = y - h / 2 + window.scrollY;
    items.push(it);
    paint(it);
    reanchor(it);
    open = true;
    if (state.selectedTarget) api.deselect?.();
    select(it.id);
    persist();
    return it;
  }
  function addFiles(files: File[], at?: { x: number; y: number }) {
    const ok = files.filter(isPlaceable);
    if (!ok.length) {
      api.toast(files.some((f) => f.size > MAX_BYTES) ? 'That file is over 50 MB' : 'Place takes PNG, JPG, WebP, GIF, SVG, MP4 and WebM');
      return;
    }
    if (ok.length < files.length) api.toast('Some files were skipped: Place takes PNG, JPG, WebP, GIF, SVG, MP4 and WebM up to 50 MB');
    ok.forEach((f, i) => {
      const p = at || centerPoint();
      addAt(assetOf(f), p.x + i * 24, p.y + i * 24);
    });
  }
  /** On the selection when there is one, else the middle of the view. */
  function centerPoint() {
    const sel = state.selectedElement as Element | null;
    if (sel) { const r = sel.getBoundingClientRect(); if (r.width && r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    const ins = api.insets();
    return { x: (window.innerWidth - ins.right) / 2, y: window.innerHeight / 2 - 40 };
  }
  /** Files dropped or pasted: they land where you dropped them (or in view). */
  function placeFiles(files: File[], at?: { x: number; y: number }) { addFiles(files, at); }
  fileInput.onchange = () => {
    const files = Array.from(fileInput.files || []);
    fileInput.value = '';
    if (!files.length) return;
    const it = act();
    if (pickFor === 'version' && it) { addVersion(it, assetOf(files[0])); return; }
    if (pickFor === 'replace' && it && isPlaceable(files[0])) {
      commit('replace');
      it.versions[it.active] = assetOf(files[0]);
      paint(it);
      changed();
      return;
    }
    addFiles(files);
  };
  function pick(kind: typeof pickFor) { pickFor = kind; fileInput.click(); }

  function removeItem(it: Item | null, opts: { undoable?: boolean } = {}) {
    if (!it) return;
    if (opts.undoable !== false) commit('remove');
    detach(it);
    items = items.filter((i) => i !== it);
    if (activeId === it.id) activeId = null;
    closePop();
    closeMenu();
    changed();
    if (opts.undoable !== false) api.toast('Removed', { action: 'Undo', onAction: undo });
  }
  function clearAll(label = 'clear') {
    if (!items.length) return;
    commit(label);
    items.forEach(detach);
    items = [];
    activeId = null;
    closePop();
    closeMenu();
    changed();
  }
  function duplicate(it: Item | null) {
    if (!it) return;
    commit('duplicate');
    const r = rectOf(it);
    const c = makeItem(seq++, it.versions.slice());
    Object.assign(c, { active: it.active, w: it.w, rot: it.rot, alt: it.alt, z: maxZ() + 1, behind: it.behind, op: it.op });
    c.el.dataset.sized = '1';
    items.push(c);
    float(c, { left: r.left + 16, top: r.top + 16 });
    select(c.id);
    changed();
  }
  function addVersion(it: Item, a: Asset) {
    if (it.versions.length >= MAX_VERSIONS) { api.toast(`Up to ${MAX_VERSIONS} versions`); return; }
    commit('new version');
    it.versions.push(a);
    it.active = it.versions.length - 1;
    paint(it);
    changed();
    api.toast(`Version ${it.versions.length} · switch between them in the dock`);
  }
  function setVersion(it: Item, i: number) {
    if (i === it.active) return;
    commit('version switch');
    it.active = i;
    paint(it);
    changed();
  }
  function select(id: number | null) {
    activeId = id;
    items.forEach((i) => i.el.classList.toggle('on', i.id === id));
    closePop();
    renderPal();
    api.requestLayout();
  }
  function order(it: Item, front: boolean) {
    commit('order');
    it.z = front ? maxZ() + 1 : Math.min(...items.map((i) => i.z)) - 1;
    paint(it);
    changed();
  }
  /** [ and ]: one step through the other images; past the backmost, [ goes behind the text, and ] comes back in front. */
  function step(it: Item, back: boolean) {
    if (it.mode !== 'free') return;
    const peers = items.filter((i) => i !== it && i.mode === 'free' && i.behind === it.behind);
    if (back ? peers.some((i) => i.z < it.z) : peers.some((i) => i.z > it.z)) { order(it, !back); return; }
    if (back !== it.behind) setBehind(it, back);
  }
  /** Behind the text of what it sits on (above that element's background), or back in front of the page. */
  function setBehind(it: Item, on: boolean) {
    if (it.mode !== 'free' || it.behind === on) return;
    if (on && !it.anchor?.isConnected) { api.toast('Move it onto an element first: there is no text here to go behind'); return; }
    commit(on ? 'behind the text' : 'in front');
    it.behind = on;
    // Behind: nearest the text of the images behind it. In front: just above the page, under the other images.
    it.z = on ? maxZ() + 1 : Math.min(...items.map((i) => i.z)) - 1;
    paint(it);
    changed();
    api.toast(on ? `Behind the text of ${name(it.anchor!)}` : 'In front of the page', { ms: 1800 });
  }
  /** Opacity in percent, 0 to 100. Callers commit first, and call changed() once they're done (not on every step of a drag). */
  function setOpacity(it: Item, pct: number) {
    it.op = Math.max(0, Math.min(100, Math.round(pct))) / 100;
    paint(it);
    const f = pal.querySelector('#ah-place-op') as HTMLInputElement | null;
    if (f && shadow.activeElement !== f) { f.value = String(Math.round(it.op * 100)); f.style.width = f.value.length + 'ch'; }
    api.requestLayout();
  }
  /** In the layout ↔ floating over the page, from the menu. */
  function switchMode(it: Item) {
    const r = rectOf(it);
    if (it.mode === 'layout') { commit('float'); float(it, r); changed(); return; }
    const ins = insertionAt(r.left + r.width / 2, r.top + r.height / 2);
    if (!ins) return;
    commit('move into the layout');
    it.mode = 'layout';
    it.anchor = null;
    setAt(it, ins.at);
    paint(it);
    changed();
  }

  // ---------- open / close ----------
  function isPlaceOpen() { return open || items.length > 0; }
  /** P or the dock button: open the palette, or back from one image's tools to the palette. */
  function togglePlace() {
    // Motion and Place share the dock: P while Motion is on switches to Place.
    if (api.isMotionOpen?.()) { api.setMode('motion'); open = true; renderPal(); return; }
    if (activeId !== null) { select(null); return; }
    if (open && !items.length) { open = false; renderPal(); return; }
    open = true;
    api.stopVoice?.();
    // Place and Comment both want the next click on the page: opening Place turns Comment off.
    if (state.mode === 'comment') api.setMode('comment');
    renderPal();
  }
  /** The pill's Place: choose a file and put it on the selected element. */
  function openPlace() { open = true; renderPal(); pick('selection'); }
  /** Esc, innermost first. True when it did something. */
  /** Motion took the dock: let go of the chosen image and close what's open; placed images stay. */
  function placeYield() {
    if (gesture) cancelGesture();
    closeMenu();
    closePop();
    if (cardOpen) closeCard();
    if (activeId !== null) select(null);
    renderPal();
  }
  /** Comment took the page clicks: let go of the chosen image, and close Place when nothing is placed yet. */
  function placeLeaveForComment() {
    if (!isPlaceOpen()) return;
    if (!items.length) open = false;
    placeYield();
  }
  function placeEscape(): boolean {
    if (api.isMotionOpen?.()) return false;
    if (gesture) { cancelGesture(); return true; }
    if (!menu.hidden) { closeMenu(); return true; }
    if (popKind) { closePop(); renderPal(); return true; }
    if (cardOpen) { closeCard(); return true; }
    if (activeId !== null) { select(null); return true; }
    if (open && !items.length) { open = false; renderPal(); return true; }
    return false;
  }
  /**
   * Place's keys while it's open: Alt shows the gaps around an image, ⌘Z / ⇧⌘Z undo and redo, ⌘D duplicates,
   * ⌘↵ opens the send card (sends from it), Delete removes, arrows nudge (Shift: 10px), [ and ] change the order
   * (past the backmost image, behind the text), 1–9 set the opacity to 10–90% and 0 to 100%.
   */
  function placeKey(e: KeyboardEvent): boolean {
    if (!isPlaceOpen() || api.isMotionOpen?.()) return false;
    const it = act();
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (e.key === 'Alt') {
      if (!it && hoverId === null) return false;
      e.preventDefault();
      if (!altDown) { altDown = true; drawAltGaps(); }
      return true;
    }
    if (mod && k === 'z') {
      const did = e.shiftKey ? redo() : undo();
      if (did) e.preventDefault();
      return did;
    }
    if (mod && k === 'y' && !e.metaKey) { const did = redo(); if (did) e.preventDefault(); return did; }
    if (mod && k === 'd' && it) { e.preventDefault(); duplicate(it); return true; }
    if (mod && e.key === 'Enter' && items.length) { e.preventDefault(); if (cardOpen) void send(); else openCard(); return true; }
    if (mod || e.altKey || !it) return false;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeItem(it); return true; }
    if (e.key === ']' || e.key === '[') { step(it, e.key === '['); return true; }
    if (/^[0-9]$/.test(e.key) && !e.shiftKey) {
      const pct = e.key === '0' ? 100 : +e.key * 10;
      if (Math.round(it.op * 100) !== pct) { commit('opacity'); setOpacity(it, pct); changed(); }
      api.toast(`Opacity ${pct}%`, { ms: 1200 });
      return true;
    }
    if (e.key.startsWith('Arrow') && it.mode === 'free') {
      e.preventDefault();
      if (!e.repeat) commit('nudge');
      const d = e.shiftKey ? 10 : 1;
      const r = rectOf(it);
      setRect(it, r.left + (e.key === 'ArrowLeft' ? -d : e.key === 'ArrowRight' ? d : 0), r.top + (e.key === 'ArrowUp' ? -d : e.key === 'ArrowDown' ? d : 0));
      it.align = null;
      changed();
      return true;
    }
    return false;
  }
  window.addEventListener('keyup', (e) => { if (e.key === 'Alt' && altDown) { altDown = false; if (!gesture) dist.replaceChildren(); } });
  window.addEventListener('blur', () => { if (altDown) { altDown = false; if (!gesture) dist.replaceChildren(); } });

  // ---------- the palette in the dock ----------
  placeBtn.onclick = togglePlace;
  function renderPal() {
    const shown = isPlaceOpen() && !api.isMotionOpen?.();
    placeBtn.setAttribute('aria-pressed', String(shown));
    pal.hidden = !shown;
    if (!shown) { api.renderDock?.(); return; }
    // Typing an opacity: rebuilding would take the field away mid-number.
    if (opField() && shadow.activeElement === opField()) return;
    const it = act();
    const send = items.length
      ? `<span class="placed">${items.length} placed</span><button class="ah-tbtn primary send" data-a="send" data-tip="${esc(sendTip())}" data-key="⌘↵" ${sending ? 'disabled' : ''}>${icon('send', 14)}<span class="lbl">${api.destination().kind === 'agent' ? 'Send' : 'Copy'}</span></button>`
      : '';
    const undoBtn = hist.length ? `<button class="ah-ibtn" data-a="undo" data-tip="Undo ${esc(hist[hist.length - 1].label)}" data-key="⌘Z" aria-label="Undo">${icon('undo', 15)}</button>` : '';
    if (!it) {
      const thumbs = recent.map((a, i) => `<button class="pt" data-r="${i}" data-tip="Drag onto the page, or click to add" aria-label="Add ${esc(a.name)} again" style="background-image:url('${a.url}')"></button>`).join('');
      pal.innerHTML = `${thumbs}<button class="ah-tbtn add" data-a="pick" data-tip="Add an image or video from your computer">${icon('plus', 14)}${recent.length ? '' : '<span class="lbl">Add image</span>'}</button>`
        + (items.length ? `<span class="ah-sep"></span>${undoBtn}${send}` : `${undoBtn || '<span class="palhint">or drop / paste it on the page</span>'}`)
        + `<button class="ah-ibtn" data-a="close" data-tip="${items.length ? 'Remove all' : 'Close'}" aria-label="${items.length ? 'Remove all placed images' : 'Close'}">${icon(items.length ? 'trash' : 'back', 14)}</button>`;
    } else {
      const vers = it.versions.map((v, i) => `<button class="pt sm" data-v="${i}" aria-pressed="${i === it.active}" data-tip="Version ${i + 1} · ${esc(v.name)}" aria-label="Version ${i + 1}" style="background-image:url('${v.url}')"></button>`).join('')
        + (it.versions.length < MAX_VERSIONS ? `<button class="ah-ibtn sm" data-a="version" data-tip="Try another version here" aria-label="Add a version">${icon('plus', 14)}</button>` : '');
      const free = it.mode === 'free';
      const pct = Math.round(it.op * 100);
      pal.innerHTML = `<button class="ah-ibtn" data-a="back" data-tip="Add another image" aria-label="Add another image">${icon('back', 14)}</button><span class="vers">${vers}</span><span class="ah-sep"></span>
        ${free ? `<button class="ah-ibtn" data-a="align" data-tip="${it.align ? 'Aligned ' + esc(ALIGN_LABEL[it.align]) : 'Align on what it sits on'}" aria-label="Align" aria-pressed="${popKind === 'align'}">${icon('align')}</button>` : ''}
        <button class="ah-ibtn" data-a="rotate" data-tip="Rotate 90°" aria-label="Rotate">${icon('rotate')}${it.rot ? `<span class="deg">${it.rot}°</span>` : ''}</button>
        ${free ? `<button class="ah-ibtn" data-a="behind" aria-label="Behind the text" aria-pressed="${it.behind}" data-tip="${it.behind ? 'Bring it in front of the text' : `Put it behind the text${it.anchor?.isConnected ? ' of ' + esc(name(it.anchor)) : ''}`}" data-key="${it.behind ? ']' : '['}">${icon('behind')}</button>` : ''}
        <label class="ah-opf" data-tip="Opacity · drag the icon, or click and type" data-key="1–9, 0"><span class="knob">${icon('opacity', 15)}</span><input id="ah-place-op" value="${pct}" inputmode="numeric" maxlength="3" autocomplete="off" aria-label="Opacity, percent" style="width:${String(pct).length}ch"><span class="pct">%</span></label><span class="ah-sep"></span>
        <button class="ah-tbtn" data-a="alt" aria-pressed="${popKind === 'alt'}" data-tip="Alt text">${it.alt ? 'Alt ✓' : 'Alt'}</button>
        <button class="ah-tbtn" data-a="note" aria-pressed="${popKind === 'note'}" data-tip="A note for the agent">${it.note ? 'Note ✓' : 'Note'}</button>
        <button class="ah-ibtn" data-a="dup" data-tip="Duplicate" data-key="⌘D" aria-label="Duplicate">${icon('dup', 15)}</button>
        <button class="ah-ibtn" data-a="del" data-tip="Remove" data-key="Delete" aria-label="Remove">${icon('trash')}</button><span class="ah-sep"></span>${undoBtn}${send}`;
    }
    api.renderDock?.();
  }
  function sendTip() { const d = api.destination(); return d.kind === 'agent' ? `Send to ${prettyAgentName(d.client)}` : 'Copy the prompt'; }
  const opField = () => pal.querySelector('#ah-place-op') as HTMLInputElement | null;

  // Opacity, as in design tools: drag the icon left or right (1% per 2px, Shift: steps of 10), or click the number
  // and type (Enter or leaving the field sets it, Esc puts it back, ↑ ↓ step by 1, Shift by 10).
  let scrub: { it: Item; x: number; from: number; moved: boolean; cursor: string } | null = null;
  pal.addEventListener('pointerdown', (e) => {
    const g = (e.target as Element).closest('.ah-opf .knob');
    const it = act();
    if (!g || !it || e.button !== 0) return;
    e.preventDefault();
    scrub = { it, x: e.clientX, from: Math.round(it.op * 100), moved: false, cursor: document.documentElement.style.cursor };
    (g as HTMLElement).setPointerCapture?.(e.pointerId);
    document.documentElement.style.cursor = 'ew-resize';
  });
  pal.addEventListener('pointermove', (e) => {
    if (!scrub) return;
    const d = (e.clientX - scrub.x) / 2;
    if (!scrub.moved && Math.abs(d) < 1) return;
    if (!scrub.moved) { commit('opacity'); scrub.moved = true; }
    let v = scrub.from + d;
    if (e.shiftKey) v = Math.round(v / 10) * 10;
    setOpacity(scrub.it, v);
  });
  const endScrub = () => {
    if (!scrub) return;
    const { moved, cursor } = scrub;
    scrub = null;
    document.documentElement.style.cursor = cursor;
    if (moved) changed();
  };
  pal.addEventListener('pointerup', endScrub);
  pal.addEventListener('pointercancel', endScrub);
  // Clicking in selects the whole number, so typing replaces it. Safari drops that selection on the click's
  // mouseup, so the first mouseup after focusing is ignored.
  let justFocused = false;
  pal.addEventListener('focusin', (e) => { if ((e.target as Element).id === 'ah-place-op') { (e.target as HTMLInputElement).select(); justFocused = true; } });
  pal.addEventListener('mouseup', (e) => { if (justFocused && (e.target as Element).id === 'ah-place-op') e.preventDefault(); justFocused = false; });
  pal.addEventListener('input', (e) => { const f = e.target as HTMLInputElement; if (f.id === 'ah-place-op') f.style.width = Math.max(1, f.value.length) + 'ch'; });
  /** Sets what was typed (a number from 0 to 100); anything else puts the field back. */
  function applyTyped(f: HTMLInputElement) {
    const it = act();
    if (!it) return;
    const v = parseInt(f.value, 10);
    if (!Number.isNaN(v) && Math.max(0, Math.min(100, v)) !== Math.round(it.op * 100)) { commit('opacity'); setOpacity(it, v); persist(); renderCard(); }
    f.value = String(Math.round(it.op * 100));
    f.style.width = f.value.length + 'ch';
  }
  pal.addEventListener('keydown', (e) => {
    const f = e.target as HTMLInputElement;
    if (f.id !== 'ah-place-op') return;
    const it = act();
    if (e.key === 'Enter') { e.preventDefault(); applyTyped(f); f.blur(); renderPal(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (it) f.value = String(Math.round(it.op * 100)); f.blur(); renderPal(); }
    else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && it) {
      e.preventDefault();
      commit('opacity');
      setOpacity(it, Math.round(it.op * 100) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1));
      f.value = String(Math.round(it.op * 100));
      f.style.width = f.value.length + 'ch';
      f.select();
      persist();
    }
  });
  pal.addEventListener('focusout', (e) => { const f = e.target as HTMLInputElement; if (f.id === 'ah-place-op') { applyTyped(f); setTimeout(renderPal); } });

  let palDrag: { a: Asset; x: number; y: number; moved: boolean } | null = null;
  pal.addEventListener('pointerdown', (e) => {
    const t = (e.target as Element).closest('.pt[data-r]') as HTMLElement | null;
    if (!t) return;
    e.preventDefault();
    palDrag = { a: recent[+t.dataset.r!], x: e.clientX, y: e.clientY, moved: false };
  });
  pal.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const it = act();
    const a = b.dataset.a;
    if (b.dataset.v && it) { setVersion(it, +b.dataset.v); return; }
    if (a === 'pick') pick('center');
    if (a === 'back') select(null);
    if (a === 'close') { if (items.length) { clearAll('remove all'); api.toast('Removed all', { action: 'Undo', onAction: undo }); } open = false; renderPal(); }
    if (a === 'version' || a === 'align' || a === 'alt' || a === 'note') { togglePop(a, b); return; }
    if (a === 'rotate' && it) { commit('rotate'); it.rot = (it.rot + 90) % 360; paint(it); changed(); }
    if (a === 'behind' && it) setBehind(it, !it.behind);
    if (a === 'dup') duplicate(it);
    if (a === 'del') removeItem(it);
    if (a === 'undo') undo();
    if (a === 'send') openCard();
  });

  function closePop() { popKind = null; pop.hidden = true; }
  function togglePop(kind: string, btn: HTMLElement) {
    const it = act();
    if (!it) return;
    if (popKind === kind) { closePop(); renderPal(); return; }
    popKind = kind;
    if (kind === 'version') {
      pop.innerHTML = `<div class="ph-h">Try another version in the same spot</div>${recent.length ? `<div class="tiles">${recent.map((a, i) => `<button class="pt" data-add="${i}" aria-label="${esc(a.name)}" style="background-image:url('${a.url}')"></button>`).join('')}</div>` : ''}<button class="ah-tbtn outline" data-a="pick">${icon('file', 14)}Choose a file…</button>`;
    }
    if (kind === 'align') {
      const on = it.anchor ? name(it.anchor) : 'the page';
      pop.innerHTML = `<div class="ph-h">Align on ${esc(on)}</div><div class="agrid">${Object.keys(ALIGN_LABEL).map((c) => `<button data-al="${c}" aria-pressed="${it.align === c}" aria-label="${ALIGN_LABEL[c]}" title="${ALIGN_LABEL[c]}"><i class="al-${c}"></i></button>`).join('')}</div><div class="ph-hint">Or drag it: it snaps to the edges and centers of what's around it.</div>`;
    }
    if (kind === 'alt') pop.innerHTML = `<div class="ph-h">Alt text</div><input id="ah-place-alt" placeholder="What it shows (empty if decorative)" value="${esc(it.alt)}">`;
    if (kind === 'note') pop.innerHTML = `<div class="ph-h">Note for the agent</div><textarea id="ah-place-note" rows="3" placeholder="e.g. round the corners like the avatar">${esc(it.note)}</textarea>`;
    renderPal();
    pop.hidden = false;
    anchorTo(pop, btn.getBoundingClientRect(), api.insets(), 8);
    const f = pop.querySelector('input, textarea') as HTMLInputElement | null;
    if (f) { f.focus(); f.selectionStart = f.value.length; }
  }
  pop.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLElement | null;
    const it = act();
    if (!b || !it) return;
    if (b.dataset.add) { addVersion(it, recent[+b.dataset.add]); closePop(); renderPal(); return; }
    if (b.dataset.a === 'pick') { closePop(); pick('version'); return; }
    if (b.dataset.al) { commit('align'); alignTo(it, b.dataset.al); closePop(); changed(); }
  });
  pop.addEventListener('input', (e) => {
    const it = act();
    const t = e.target as HTMLInputElement;
    if (!it) return;
    if (t.id === 'ah-place-alt') it.alt = t.value;
    if (t.id === 'ah-place-note') it.note = t.value;
    persist();
  });
  pop.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); closePop(); openCard(); }
    else if (e.key === 'Enter' && (e.target as HTMLElement).id === 'ah-place-alt') { e.preventDefault(); closePop(); renderPal(); }
  });

  function alignTo(it: Item, a: string) {
    const r = rectOf(it);
    const box = it.anchor?.getBoundingClientRect() || new DOMRect(0, 0, window.innerWidth - api.insets().right, window.innerHeight);
    const x = a[1] === 'l' ? box.left : a[1] === 'c' ? box.left + (box.width - r.width) / 2 : box.right - r.width;
    const y = a[0] === 't' ? box.top : a[0] === 'm' ? box.top + (box.height - r.height) / 2 : box.bottom - r.height;
    setRect(it, x, y);
    it.align = a;
    api.requestLayout();
  }

  // ---------- the right-click menu ----------
  function openMenu(e: MouseEvent, it: Item | null) {
    if (!it) return;
    e.preventDefault();
    e.stopPropagation();
    if (activeId !== it.id) select(it.id);
    const inLayout = it.mode === 'layout';
    menu.innerHTML = `<button data-pm="replace" role="menuitem">${icon('swap', 15)}Replace image…</button>`
      + `<button data-pm="dup" role="menuitem">${icon('dup', 15)}Duplicate<kbd>⌘D</kbd></button><hr>`
      + (inLayout ? '' : `<button data-pm="front" role="menuitem">${icon('front', 15)}Bring forward<kbd>]</kbd></button><button data-pm="back" role="menuitem">${icon('to-back', 15)}Send backward<kbd>[</kbd></button>`
        + `<button data-pm="behind" role="menuitem">${icon('behind', 15)}${it.behind ? 'Bring in front of the text' : 'Put behind the text'}</button>`)
      + `<button data-pm="mode" role="menuitem">${icon(inLayout ? 'over-page' : 'in-layout', 15)}${inLayout ? 'Float it over the page' : 'Put it in the layout'}<kbd>⌘ drag</kbd></button><hr>`
      + `<button data-pm="rm" role="menuitem" class="danger">${icon('trash', 15)}Remove<kbd>⌫</kbd></button>`;
    menu.hidden = false;
    const ins = api.insets();
    menu.style.left = Math.round(Math.min(e.clientX, window.innerWidth - ins.right - menu.offsetWidth - 8)) + 'px';
    menu.style.top = Math.round(Math.min(e.clientY, window.innerHeight - menu.offsetHeight - 8)) + 'px';
  }
  function closeMenu() { menu.hidden = true; }
  frame.addEventListener('contextmenu', (e) => openMenu(e, act()));
  menu.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLElement | null;
    const it = act();
    if (!b) return;
    closeMenu();
    if (!it) return;
    const a = b.dataset.pm;
    if (a === 'replace') pick('replace');
    if (a === 'dup') duplicate(it);
    if (a === 'front' || a === 'back') step(it, a === 'back');
    if (a === 'behind') setBehind(it, !it.behind);
    if (a === 'mode') switchMode(it);
    if (a === 'rm') removeItem(it);
  });

  // ---------- gestures: move (with snapping, or into the layout with ⌘), resize, rotate ----------
  /** What an image snaps to: the page's boxes, never its own copy in the page (in the layout, or behind the text). */
  function snapTargets(it?: Item): DOMRect[] {
    const own = new Set([it?.node, it?.under].filter(Boolean));
    const out: DOMRect[] = [];
    const vh = window.innerHeight;
    for (const el of Array.from(document.body.querySelectorAll('*'))) {
      if (out.length > 600) break;
      if (own.has(el as HTMLElement) || (el as HTMLElement).closest?.('#agent-hover-root')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 12 || r.height < 12 || r.bottom < -200 || r.top > vh + 200) continue;
      out.push(r);
    }
    return out;
  }
  function startGesture(e: PointerEvent, it: Item, kind: 'move' | 'resize' | 'rotate', corner?: string) {
    e.preventDefault();
    e.stopPropagation();
    if (activeId !== it.id) select(it.id);
    closePop();
    closeMenu();
    const r = rectOf(it);
    gesture = { kind, it, x: e.clientX, y: e.clientY, left: r.left, top: r.top, w: it.w, corner, cx: r.left + r.width / 2, cy: r.top + r.height / 2, targets: [], before: snap(), moved: false, ins: null };
  }
  function cancelGesture() {
    const g = gesture;
    gesture = null;
    endGestureUi(g?.it);
    if (g?.moved) restore(g.before);
  }
  function endGestureUi(it?: Item) {
    sizeTip.hidden = true;
    insBar.hidden = true;
    hideGuides();
    dist.replaceChildren();
    if (it) it.el.style.opacity = '';
  }
  frame.addEventListener('pointerdown', (e) => {
    const it = act();
    if (!it || e.button !== 0) return;
    const t = e.target as HTMLElement;
    if (t.closest('.del')) { e.preventDefault(); removeItem(it); return; }
    if (t.dataset.c) { startGesture(e, it, 'resize', t.dataset.c); return; }
    if (t.classList.contains('rot')) { startGesture(e, it, 'rotate'); return; }
    startGesture(e, it, 'move');
  });
  window.addEventListener('pointermove', (e) => {
    if (palDrag) {
      if (!palDrag.moved && Math.hypot(e.clientX - palDrag.x, e.clientY - palDrag.y) < 4) return;
      palDrag.moved = true;
      showDropTip(e.clientX, e.clientY);
      return;
    }
    if (!gesture) return;
    const g = gesture, it = g.it;
    if (!g.moved) {
      if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 3) return;
      g.moved = true;
      // Dragged out of the layout: it floats again, and the page closes the gap.
      if (g.kind === 'move' && it.mode === 'layout') { const r = rectOf(it); float(it, r); g.left = r.left; g.top = r.top; }
      if (g.kind === 'move') g.targets = snapTargets(it);
    }
    delete it.drop;
    if (g.kind === 'move') {
      const left = g.left + e.clientX - g.x, top = g.top + e.clientY - g.y;
      if (e.metaKey || e.ctrlKey) {
        // Into the layout: a line shows where it would go.
        setRect(it, left, top);
        it.align = null;
        g.ins = insertionAt(e.clientX, e.clientY);
        hideGuides();
        dist.replaceChildren();
        it.el.style.opacity = '0.55';
        showIns(g.ins);
      } else {
        g.ins = null;
        insBar.hidden = true;
        it.el.style.opacity = '';
        moveTo(it, left, top, e.altKey, g.targets);
        drawGaps(it, g.targets);
      }
    }
    if (g.kind === 'resize') {
      const west = g.corner!.includes('w');
      it.w = Math.max(16, Math.round(g.w + (west ? -1 : 1) * (e.clientX - g.x)));
      if (it.mode === 'layout') paint(it);
      else {
        setRect(it, west ? g.left + (g.w - it.w) : g.left, g.top);
        if (it.align) alignTo(it, it.align);
      }
      const r = rectOf(it);
      tip(`${Math.round(r.width)} × ${Math.round(it.mode === 'layout' ? r.height : it.el.offsetHeight || r.height)}`);
    }
    if (g.kind === 'rotate') {
      let deg = (Math.atan2(e.clientY - g.cy, e.clientX - g.cx) * 180) / Math.PI + 90;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      for (const s of [0, 90, 180, 270, 360]) if (Math.abs(deg - s) < 4) deg = s;
      it.rot = ((Math.round(deg) % 360) + 360) % 360;
      if (it.mode === 'layout') paint(it);
      tip(`${it.rot}°`);
      renderPal();
    }
    api.requestLayout();
  });
  window.addEventListener('pointerup', (e) => {
    if (palDrag) {
      const d = palDrag;
      palDrag = null;
      dropTip.hidden = true;
      if (!d.moved) { const p = centerPoint(); addAt(d.a, p.x, p.y); return; }
      if (!overDock(e.clientX, e.clientY)) addAt(d.a, e.clientX, e.clientY);
      return;
    }
    if (!gesture) return;
    const g = gesture;
    const it = g.it;
    gesture = null;
    endGestureUi(it);
    if (!g.moved) { api.requestLayout(); return; }
    if (g.kind === 'move' && g.ins) {
      it.mode = 'layout';
      it.anchor = null;
      setAt(it, g.ins.at);
      paint(it);
    } else {
      reanchor(it);
      // Behind the text follows what it now sits on; over empty space there is no text to go behind.
      if (it.behind && !it.anchor) { it.behind = false; api.toast('In front again: there is no text here to go behind'); }
      if (it.behind || it.under) paint(it);
    }
    remember(g.before, g.kind === 'resize' ? 'resize' : g.kind === 'rotate' ? 'rotate' : g.ins ? 'move into the layout' : 'move');
    changed();
  });
  function overDock(x: number, y: number) {
    const d = $('ah-dock').getBoundingClientRect();
    return x >= d.left && x <= d.right && y >= d.top && y <= d.bottom;
  }

  /** Move with smart guides: its edges and center snap to the edges and centers of nearby elements. Alt: no snapping. */
  function moveTo(it: Item, left: number, top: number, free: boolean, targets: DOMRect[]) {
    const r = rectOf(it), w = r.width, h = it.el.offsetHeight || r.height;
    let bx: { d: number; v: number; line: number; t: DOMRect } | null = null;
    let by: { d: number; v: number; line: number; t: DOMRect } | null = null;
    if (!free) {
      for (const t of targets) {
        for (const o of [0, w / 2, w]) for (const v of [t.left, t.left + t.width / 2, t.right]) { const d = Math.abs(left + o - v); if (d < SNAP && (!bx || d < bx.d)) bx = { d, v: v - o, line: v, t }; }
        for (const o of [0, h / 2, h]) for (const v of [t.top, t.top + t.height / 2, t.bottom]) { const d = Math.abs(top + o - v); if (d < SNAP && (!by || d < by.d)) by = { d, v: v - o, line: v, t }; }
      }
    }
    if (bx) left = bx.v;
    if (by) top = by.v;
    setRect(it, left, top);
    it.align = null;
    if (bx) { const t0 = Math.min(top, bx.t.top), t1 = Math.max(top + h, bx.t.bottom); place(guideV, bx.line, t0, 0, t1 - t0); } else guideV.hidden = true;
    if (by) { const l0 = Math.min(left, by.t.left), l1 = Math.max(left + w, by.t.right); place(guideH, l0, by.line, l1 - l0, 0); } else guideH.hidden = true;
  }
  function place(el: HTMLElement, left: number, top: number, width: number, height: number) {
    el.hidden = false;
    Object.assign(el.style, { left: left + 'px', top: top + 'px', width: Math.max(1, width) + 'px', height: Math.max(1, height) + 'px' });
  }
  function hideGuides() { guideV.hidden = true; guideH.hidden = true; }

  /** The gaps around an image: pink lines to the nearest thing on each side, with the distance. */
  function drawGaps(it: Item, targets: DOMRect[]) {
    const r = rectOf(it);
    const h = it.mode === 'free' ? it.el.offsetHeight || r.height : r.height;
    const gaps = gapsAround({ left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + h }, targets.map(boxOf));
    dist.innerHTML = gaps.map((g) => {
      const horiz = g.y1 === g.y2;
      const line = `left:${Math.min(g.x1, g.x2)}px;top:${Math.min(g.y1, g.y2)}px;width:${horiz ? Math.abs(g.x2 - g.x1) : 1}px;height:${horiz ? 1 : Math.abs(g.y2 - g.y1)}px`;
      return `<div class="ah-measure-line" style="${line}"></div><div class="ah-measure-pill" style="left:${(g.x1 + g.x2) / 2}px;top:${(g.y1 + g.y2) / 2}px">${Math.round(g.d)}</div>`;
    }).join('');
  }
  /** Alt held: the gaps around the hovered image, else the selected one. */
  function drawAltGaps() {
    const it = items.find((i) => i.id === hoverId) || act();
    if (!it || gesture) return;
    drawGaps(it, snapTargets(it));
  }
  function showIns(ins: Ins | null) {
    if (!ins) { insBar.hidden = true; return; }
    const b = ins.bar;
    insBar.className = b.dir;
    place(insBar, b.left, b.top, b.right - b.left, b.bottom - b.top);
    tag.textContent = `Insert ${ins.label}`;
    tag.hidden = false;
    tag.style.left = Math.max(8, Math.min(b.left + (b.dir === 'v' ? 10 : 0), window.innerWidth - api.insets().right - tag.offsetWidth - 12)) + 'px';
    tag.style.top = b.top + (b.dir === 'h' ? 10 : 4) + 'px';
  }
  function tip(text: string) {
    const it = act();
    if (!it) return;
    const r = rectOf(it);
    sizeTip.textContent = text;
    sizeTip.hidden = false;
    sizeTip.style.left = r.left + r.width + 8 + 'px';
    sizeTip.style.top = r.top + (it.el.offsetHeight || r.height) + 8 + 'px';
  }
  function showDropTip(x: number, y: number) {
    dropTip.hidden = overDock(x, y);
    dropTip.style.left = x + 16 + 'px';
    dropTip.style.top = y + 14 + 'px';
  }

  // ---------- layout: every frame the page moves ----------
  api.onLayout(() => {
    for (const it of items) {
      // The page re-rendered (hot update): find what it sat on again, and put a layout image back.
      if (it.mode === 'free' && it.anchor && !it.anchor.isConnected) { const a = find(it.anchorSel); if (a) it.anchor = a; }
      if (it.mode === 'layout' && it.node && !it.node.isConnected) insertNode(it);
      if (it.behind && it.mode === 'free' && (!it.under?.isConnected || it.under.parentElement !== it.anchor)) paintUnder(it);
      const r = rectOf(it);
      Object.assign(it.el.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: it.mode === 'layout' ? r.height + 'px' : '', transform: it.rot ? `rotate(${it.rot}deg)` : '' });
      if (it.under) placeUnder(it);
    }
    if (cardOpen) byDock(card, $('ah-dock'), api.insets());
    const it = act();
    if (!it) { frame.hidden = true; if (!gesture?.ins) tag.hidden = true; return; }
    const r = rectOf(it);
    const h = it.mode === 'layout' ? r.height : it.el.offsetHeight || r.height;
    Object.assign(frame.style, { left: r.left - 1 + 'px', top: r.top - 1 + 'px', width: r.width + 2 + 'px', height: h + 2 + 'px', transform: it.rot ? `rotate(${it.rot}deg)` : '' });
    frame.hidden = !!gesture?.ins;
    if (gesture?.ins) return;
    tag.textContent = where(it);
    tag.hidden = !!gesture;
    tag.style.top = r.top + h + 12 + 'px';
    tag.style.left = Math.max(8, Math.min(r.left, window.innerWidth - api.insets().right - tag.offsetWidth - 12)) + 'px';
    if (!pop.hidden) { const b = pal.querySelector(`[data-a="${popKind}"]`) as HTMLElement | null; if (b) anchorTo(pop, b.getBoundingClientRect(), api.insets(), 8); }
  });

  /** The nearest sibling of a layout image that is the page's own (not another placed image). */
  function sibling(node: Element, dir: 'prev' | 'next'): Element | null {
    let s = dir === 'prev' ? node.previousElementSibling : node.nextElementSibling;
    while (s && s.hasAttribute('data-ah-place')) s = dir === 'prev' ? s.previousElementSibling : s.nextElementSibling;
    return s;
  }
  /** Where it sits relative to the element under it (or next to it in the layout), as placed. */
  function placementOf(it: Item): Omit<Placement, 'assetPath' | 'mime' | 'publicDir'> & { anchor: Element | null } {
    const r = rectOf(it);
    const a = it.versions[it.active];
    const h = it.mode === 'layout' ? r.height : it.el.offsetHeight || r.height;
    const base = { fileName: a.name, width: Math.round(r.width), height: Math.round(h), natural: a.natural, rotation: it.rot || undefined, align: it.align ? ALIGN_LABEL[it.align] : undefined, alt: a.mime.startsWith('video/') ? undefined : it.alt, video: a.mime.startsWith('video/') ? { loop: true, muted: true, autoplay: true } : undefined, opacity: it.op < 1 ? it.op : undefined };
    if (it.mode === 'layout' && it.node?.parentElement) {
      const parent = it.node.parentElement;
      const prev = sibling(it.node, 'prev'), next = sibling(it.node, 'next');
      const pb = parent.getBoundingClientRect();
      return {
        ...base, align: undefined, relation: prev ? 'after' : next ? 'before' : 'inside', offset: { x: 0, y: 0 },
        box: { width: Math.round(pb.width), height: Math.round(pb.height) }, flow: it.at?.row ? 'row' : 'column',
        container: parent === document.body ? 'the page' : name(parent), anchor: prev || next || parent,
      };
    }
    if (it.anchor && it.anchor.isConnected) {
      const b = it.anchor.getBoundingClientRect();
      return { ...base, relation: 'on', offset: { x: Math.round(r.left - b.left), y: Math.round(r.top - b.top) }, box: { width: Math.round(b.width), height: Math.round(b.height) }, behind: it.behind && !!it.under ? true : undefined, anchor: it.anchor };
    }
    // In empty space: describe it against the nearest element above it.
    const above = Array.from(document.body.querySelectorAll('*')).filter((el) => !(el as HTMLElement).closest?.('#agent-hover-root')).map((el) => ({ el, b: el.getBoundingClientRect() }))
      .filter(({ b }) => b.width > 12 && b.height > 12 && b.bottom <= r.top && b.left < r.left + r.width && b.right > r.left)
      .sort((x, y) => y.b.bottom - x.b.bottom)[0];
    if (above) return { ...base, relation: 'below', offset: { x: Math.round(r.left - above.b.left), y: Math.round(r.top - above.b.bottom) }, box: { width: Math.round(above.b.width), height: Math.round(above.b.height) }, anchor: above.el };
    return { ...base, relation: 'on', offset: { x: Math.round(r.left + window.scrollX), y: Math.round(r.top + window.scrollY) }, box: { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }, anchor: document.body };
  }
  function where(it: Item): string {
    const p = placementOf(it);
    const n = p.anchor && p.anchor !== document.body ? name(p.anchor) : 'the page';
    let s: string;
    if (p.relation === 'after' || p.relation === 'before') s = `In the layout, ${p.relation} ${n}`;
    else if (p.relation === 'inside') s = `In the layout, inside ${n}`;
    else if (p.relation === 'below') s = `Below ${n}, ${p.offset.y}px under it`;
    else s = `On ${n}, ${p.offset.x < 0 ? `${-p.offset.x}px past its left edge` : `${p.offset.x}px from its left`}, ${p.offset.y < 0 ? `${-p.offset.y}px past its top edge` : `${p.offset.y}px from its top`}`;
    if (it.align && it.mode === 'free') s += `, ${ALIGN_LABEL[it.align]}`;
    if (it.rot) s += `, rotated ${it.rot}°`;
    if (it.under) s += ', behind its text';
    if (it.op < 1) s += `, ${Math.round(it.op * 100)}% opacity`;
    return s;
  }

  // ---------- the send card ----------
  card.innerHTML = `<div class="ctx"><span class="kind" id="ah-place-kind"></span><span class="grow"></span><button class="ah-ibtn close" data-a="close" title="Close (Esc)" aria-label="Close">${icon('x', 14)}</button></div>
    <textarea id="ah-place-input" rows="1" aria-label="A note for the agent" placeholder="Anything the agent should know? (optional)"></textarea>
    <ol class="ah-prows" id="ah-place-rows"></ol>
    <div class="bar"><span class="ah-dest-tag" id="ah-place-dest"></span><span class="grow"></span><button class="ah-ibtn mic" id="ah-place-mic" title="Speak instead of typing" aria-label="Speak instead of typing" aria-pressed="false" hidden>${icon('mic')}</button><button class="send" data-a="send" title="Send (⌘↵)" aria-label="Send">${icon('arrow-up', 16)}</button></div>
    <div class="hint"><span><kbd>⌘↵</kbd> sends</span></div>`;
  const cardInput = card.querySelector('#ah-place-input') as HTMLTextAreaElement;
  const cardRows = card.querySelector('#ah-place-rows') as HTMLElement;
  let voiceOn = false;
  function openCard() {
    if (!items.length) return;
    closePop();
    closeMenu();
    if (!voiceOn && api.attachVoice) { api.attachVoice(cardInput, card.querySelector('#ah-place-mic') as HTMLElement); voiceOn = true; }
    cardOpen = true;
    renderCard();
    cardInput.focus();
  }
  function closeCard() {
    cardOpen = false;
    card.hidden = true;
    api.stopVoice?.();
    api.placeToast?.();
  }
  function renderCard() {
    if (!cardOpen) return;
    if (!items.length) { closeCard(); return; }
    const videos = items.every((i) => i.versions[i.active].mime.startsWith('video/'));
    (card.querySelector('#ah-place-kind') as HTMLElement).textContent = `Place ${items.length} ${videos ? 'video' : 'image'}${items.length === 1 ? '' : 's'}`;
    const d = api.destination();
    (card.querySelector('#ah-place-dest') as HTMLElement).innerHTML = `<span class="ah-dot${d.kind === 'agent' ? ' ok' : ''}"></span>${esc(d.kind === 'agent' ? prettyAgentName(d.client) : 'Copy prompt')}`;
    cardRows.innerHTML = items.map((it) => {
      const a = it.versions[it.active];
      const r = rectOf(it);
      const h = it.mode === 'layout' ? r.height : it.el.offsetHeight || r.height;
      const thumb = a.mime.startsWith('video/') ? `<span class="thumb">${icon('image', 16)}</span>` : `<span class="thumb" style="background-image:url('${a.url}')"></span>`;
      return `<li data-id="${it.id}">${thumb}<span class="where"><b>${esc(a.name)} · ${Math.round(r.width)} × ${Math.round(h)}</b><span>${esc(where(it))}</span></span><button class="ah-ibtn" data-rm="${it.id}" aria-label="Remove ${esc(a.name)}" title="Remove">${icon('x', 12)}</button></li>`;
    }).join('');
    (card.querySelector('.send') as HTMLButtonElement).disabled = sending;
    card.hidden = false;
    byDock(card, $('ah-dock'), api.insets());
    api.placeToast?.();
  }
  card.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    if (b.dataset.rm) { removeItem(items.find((i) => i.id === +b.dataset.rm!) || null); return; }
    if (b.dataset.a === 'close') closeCard();
    if (b.dataset.a === 'send') void send();
  });
  cardInput.addEventListener('input', () => { cardInput.style.height = 'auto'; cardInput.style.height = Math.min(cardInput.scrollHeight, 200) + 'px'; });
  cardInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } });

  // ---------- send ----------
  /** The mock as it looked: the element under it (with any layout images in it), with the floating ones drawn on top (for Compare). */
  async function mockShot(target: Element, list: Item[]): Promise<{ url: string; w: number; h: number } | null> {
    try {
      const shot: string | null = await api.captureElement(target);
      if (!shot) return null;
      const base = await loadImage(shot);
      const b = target.getBoundingClientRect();
      const k = base.width / (b.width || 1);
      const c = document.createElement('canvas');
      c.width = base.width; c.height = base.height;
      const g = c.getContext('2d')!;
      g.drawImage(base, 0, 0);
      for (const it of list) {
        // In the layout or behind the text, the image is in the page, so it is in the capture already.
        if (it.mode !== 'free' || it.under) continue;
        const m = it.el.firstElementChild as CanvasImageSource | null;
        if (!m) continue;
        const r = rectOf(it), h = it.el.offsetHeight || r.height;
        if (r.left > b.right || r.left + r.width < b.left || r.top > b.bottom || r.top + h < b.top) continue;
        g.save();
        g.globalAlpha = it.op;
        g.translate((r.left - b.left + r.width / 2) * k, (r.top - b.top + h / 2) * k);
        g.rotate((it.rot * Math.PI) / 180);
        g.drawImage(m, (-r.width / 2) * k, (-h / 2) * k, r.width * k, h * k);
        g.restore();
      }
      return { url: c.toDataURL('image/png'), w: Math.round(b.width), h: Math.round(b.height) };
    } catch {
      return null;
    }
  }
  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = src; });
  }

  async function send() {
    if (!items.length || sending) return;
    sending = true;
    renderPal();
    renderCard();
    const dest = api.destination();
    const list = items.slice();
    try {
      const prepared: Array<{ it: Item; p: ReturnType<typeof placementOf>; facts: any }> = [];
      for (const it of list) {
        const p = placementOf(it);
        const anchor = p.anchor && p.anchor !== document.body ? p.anchor : document.body;
        const built = await api.buildFacts(api.stackFor(anchor), 0).catch(() => null);
        if (!built) { api.toast('Could not read the element under an image'); return; }
        prepared.push({ it, p, facts: built.facts });
      }
      const first = prepared[0];
      // In the layout, the container is captured, so the built image is in frame.
      const target = first.it.mode === 'layout' ? first.it.node?.parentElement || null : first.p.anchor;
      const shot = target ? await mockShot(target, list) : null;

      const placements: Array<{ facts: any; placement: Placement }> = [];
      const payload: Array<{ assetPath: string; mime: string; width: number; height: number; rotation?: number; on?: string }> = [];
      for (const { it, p, facts } of prepared) {
        const a = it.versions[it.active];
        const res = await fetch(BRIDGE + '/api/place/assets', { method: 'POST', headers: { 'Content-Type': a.mime || 'application/octet-stream' }, body: a.file });
        const asset = await res.json().catch(() => ({}));
        if (!res.ok || !asset.path) {
          api.toast(res.status === 404 ? 'Restart your dev server to use Place' : asset.error || 'Could not stage the file');
          return;
        }
        const { anchor: _a, ...rest } = p;
        placements.push({ facts, placement: { ...rest, assetPath: asset.path, mime: asset.mime || a.mime, publicDir: asset.publicDir ?? null } });
        payload.push({ assetPath: asset.path, mime: asset.mime || a.mime, width: p.width, height: p.height, rotation: p.rotation, on: facts.element.selector });
      }
      const note = [cardInput.value.trim(), ...list.map((i) => i.note.trim())].filter(Boolean).join('\n');
      const prompt = formatPlaceRequest(placements, note);
      const f0 = first.facts;
      const anchorEl = first.p.anchor && first.p.anchor !== document.body ? first.p.anchor : null;
      const kind = list.every((i) => i.versions[i.active].mime.startsWith('video/')) ? 'video' : 'image';
      const display = list.length === 1 ? `Place ${kind} · ${anchorEl ? name(anchorEl) : 'page'}` : `Place ${list.length} ${kind}s`;
      // The mocks leave once sent, so the built images never show twice; there's nothing left to undo.
      list.forEach(detach);
      items = items.filter((i) => !list.includes(i));
      activeId = null;
      open = false;
      hist = [];
      fut = [];
      cardInput.value = '';
      cardInput.style.height = '';
      closeCard();
      closePop();
      changed();
      const result = await api.dispatchToAgent(
        prompt,
        {
          type: 'place',
          instruction: note || (list.length === 1 ? `Place ${list[0].versions[list[0].active].name}` : `Place ${list.length} ${kind}s`),
          component: f0.component?.name || '',
          file: f0.element.source?.file || f0.component?.file || '',
          line: f0.element.source?.line ?? f0.component?.startLine,
          selector: f0.element.selector,
          hierarchy: f0.hierarchy,
          label: f0.element.label,
          display,
          place: payload,
          ...(dest.client ? { assignee: dest.client } : {}),
        },
        { quiet: true, destination: dest.kind },
      );
      if (result.task) {
        if (shot) api.setTaskShot?.(result.task.id, { before: shot.url, beforeSize: { w: shot.w, h: shot.h }, labels: ['Mock', 'Built'], scope: 'self' });
        api.trackTask(result.task, anchorEl);
        const who = dest.client ? prettyAgentName(dest.client) : null;
        const n = list.length;
        api.toast(who ? `Sent to ${who} · ${n} ${kind}${n === 1 ? '' : 's'}` : `Queued · no agent connected${result.copied ? ' · also copied' : ''}`, { action: 'View', onAction: () => api.openTaskCard(result.task.id) });
      } else {
        api.toast(result.copied ? 'Prompt copied · paste it into any AI tool' : 'Clipboard blocked by the browser');
      }
    } finally {
      sending = false;
      renderPal();
      renderCard();
    }
  }

  // ---------- kept across a reload ----------
  const pageKey = () => location.pathname;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Only the latest save is written, even if an earlier one finishes reading its files later. */
  let saveGen = 0;
  let restoring = true;
  function persist() {
    if (restoring) return;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const gen = ++saveGen;
      const list = items.slice();
      void Promise.all(list.map(async (it): Promise<StoredItem> => ({
        id: it.id, versions: await Promise.all(it.versions.map(async (a) => ({ bytes: await bytesOf(a.file), mime: a.mime, name: a.name }))), active: it.active,
        anchorSel: it.anchor?.isConnected ? it.anchorSel : '', dx: it.dx, dy: it.dy, px: it.px, py: it.py, w: it.w, rot: it.rot,
        align: it.align, alt: it.alt, note: it.note, z: it.z, behind: it.behind, op: it.op, mode: it.mode, atSel: it.mode === 'layout' && it.atSel ? { ...it.atSel, row: !!it.at?.row } : null,
      }))).then((out) => { if (gen === saveGen) return savePlaced(pageKey(), out); }).catch(() => {});
    }, 250);
  }
  /** Read once per file, then reused for every later save. */
  const bytesCache = new WeakMap<File, Promise<ArrayBuffer>>();
  function bytesOf(f: File): Promise<ArrayBuffer> {
    let p = bytesCache.get(f);
    if (!p) { p = f.arrayBuffer(); bytesCache.set(f, p); }
    return p;
  }
  async function restoreSaved() {
    const saved = (await loadPlaced(pageKey()))?.filter((s) => s.versions?.length && s.versions.every((v) => v.bytes instanceof ArrayBuffer));
    if (!saved?.length) return;
    // The app renders after this script runs: wait (briefly) for what the images sat on.
    const ready = () => saved.every((s) => (!s.anchorSel || find(s.anchorSel)) && (!s.atSel || find(s.atSel.parent)));
    for (let t = 0; t < 30 && !ready(); t++) await new Promise((r) => setTimeout(r, 150));
    for (const s of saved) {
      const versions = s.versions.map((v) => assetOf(new File([v.bytes], v.name, { type: v.mime })));
      const it = makeItem(s.id, versions);
      Object.assign(it, { active: Math.min(s.active, versions.length - 1), dx: s.dx, dy: s.dy, px: s.px, py: s.py, w: s.w, rot: s.rot, align: s.align, alt: s.alt, note: s.note, z: s.z, behind: !!s.behind, op: s.op ?? 1, anchorSel: s.anchorSel });
      it.el.dataset.sized = '1';
      it.anchor = find(s.anchorSel);
      const parent = s.mode === 'layout' && s.atSel ? find(s.atSel.parent) : null;
      if (parent) {
        it.mode = 'layout';
        it.at = { parent, before: find(s.atSel!.before), row: s.atSel!.row };
        it.atSel = { parent: s.atSel!.parent, before: s.atSel!.before };
      }
      items.push(it);
      paint(it);
      seq = Math.max(seq, s.id + 1);
    }
    open = true;
    changed();
    const n = saved.length;
    api.toast(`${n} placed image${n === 1 ? '' : 's'} restored`, { action: 'Clear', ms: 6000, onAction: () => { clearAll(); api.toast('Cleared', { action: 'Undo', onAction: undo }); } });
  }
  void restoreSaved().catch(() => {}).finally(() => { restoring = false; persist(); });

  // ---------- drop and paste on the page ----------
  /** Only while Agent Hover is in use, so dropping a file on your app works as usual otherwise. */
  const inUse = () => !!(state.mode || state.selectedTarget || state.side?.open || isPlaceOpen());
  const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types || []).includes('Files');
  window.addEventListener('dragover', (e) => {
    if (!inUse() || !hasFiles(e)) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    showDropTip(e.clientX, e.clientY);
  }, true);
  window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) dropTip.hidden = true; }, true);
  window.addEventListener('drop', (e) => {
    if (!inUse() || !hasFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    dropTip.hidden = true;
    const files = Array.from(e.dataTransfer?.files || []);
    const it = act();
    // Onto the selected image: another version of it. Anywhere else: a new one, right there.
    if (it) { const r = rectOf(it); if (e.clientX >= r.left && e.clientX <= r.left + r.width && e.clientY >= r.top && e.clientY <= r.top + r.height) { const f = files.find(isPlaceable); if (f) { addVersion(it, assetOf(f)); return; } } }
    addFiles(files, { x: e.clientX, y: e.clientY });
  }, true);
  window.addEventListener('paste', (e) => {
    if (!inUse()) return;
    let focused = document.activeElement as HTMLElement | null;
    while (focused?.shadowRoot?.activeElement) focused = focused.shadowRoot.activeElement as HTMLElement;
    if (focused && (focused.matches('input, textarea, select') || focused.isContentEditable)) return;
    const files = Array.from(e.clipboardData?.files || []).filter(isPlaceable);
    if (!files.length) return;
    e.preventDefault();
    addFiles(files);
  });
  // Clicking the page (not an image, the dock or the card) closes the menu and leaves the selected image.
  window.addEventListener('pointerdown', (e) => {
    const path = e.composedPath();
    if (!menu.hidden && !path.includes(menu)) closeMenu();
    if (activeId === null) return;
    if (path.includes(frame) || path.includes(pal) || path.includes(pop) || path.includes(card) || path.includes(menu) || items.some((i) => path.includes(i.el))) return;
    select(null);
  }, true);
}
