import { byDock, esc } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import { buildCSSSelector } from '../lib/dom.js';
import { prettyAgentName } from '../lib/task-status.js';
import { formatMotionRequest } from '../lib/prompt-format.js';
import {
  FEELS, ORDERS, PRESETS, REPEATS, TRIGGERS, applyPreset, bendThrough, bendsFromTrail, canFade, canRepeat, clampMs, clampScale, cloneMotion, delayOf,
  durationOf, fitBends, keyframes, motionPhrase, motionTag, moves, newMotion, readMotion, routeD, routePoints, throughPoints,
  type Motion, type Point, type PresetKey, type RepeatKey,
} from '../lib/motion.js';
import type { OverlayApp } from '../app/context.js';

/**
 * Motion (M): click what should move (⇧ for more), then drag it to where it starts. The line from there to its place
 * is the route: drag its points to bend it, the corner of the dashed start to size it. Presets, when it plays and how
 * it feels sit in the panel on the dock; Play plays everything as the page would; Send gives the agent exact values.
 * See docs/design/motion-place-simple.html for the design.
 */
interface Item { id: number; node: HTMLElement; stack: any[]; idx: number; m: Motion | null }
interface Saved { sel: string; m: Motion }
type Drag = { kind: 'grab' | 'ghost' | 'bend' | 'scale'; id: number; bi: number; x0: number; y0: number; on: boolean; trail: Point[]; m0: Map<number, Motion | null>; shift: boolean; cursor: string };

const HISTORY = 100;
const CUED = 'agent-hover-motion-cued';

export function setupMotion(app: OverlayApp) {
  const { shadow, state, api } = app;
  Object.assign(api, {
    toggleMotion, isMotionOpen, motionKey, motionEscape, motionPick, motionHover, isMotionChosen, motionModeChanged,
    motionCount: () => animated().length,
  });

  const $ = (id: string) => shadow.getElementById(id) as HTMLElement;
  const layer = $('ah-layer-motion');
  const pal = $('ah-d-mpal');
  const btn = $('ah-d-motion');
  const countEl = $('ah-d-motion-count');
  const sheet = $('ah-motion-sheet');
  const card = $('ah-motion-card');

  let items: Item[] = [];
  let sel: number[] = [];
  let seq = 1;
  let cardOpen = false;
  let sending = false;
  let timingOpen = false;
  let playing = false;
  let drag: Drag | null = null;
  let cued = (() => { try { return !!localStorage.getItem(CUED); } catch { return false; } })();
  let hist: Array<{ s: Snap; label: string }> = [];
  let fut: Array<{ s: Snap; label: string }> = [];
  type Snap = { items: Item[]; sel: number[] };

  function isMotionOpen() { return state.mode === 'motion'; }
  const byId = (id: number) => items.find((i) => i.id === id) || null;
  const chosen = () => sel.map(byId).filter((i): i is Item => !!i && i.node.isConnected);
  const animated = () => items.filter((i): i is Item & { m: Motion } => !!i.m && i.node.isConnected);
  const nameOf = (it: Item) => api.nameFor(it.stack[it.idx]) || api.nameFor({ isDomElement: true, element: it.node });
  /** Items nothing is set on go once they're no longer chosen. */
  const tidy = () => { items = items.filter((i) => i.m || sel.includes(i.id)); };

  // ---------- undo ----------
  const snap = (): Snap => ({ items: items.map((i) => ({ ...i, m: i.m && cloneMotion(i.m) })), sel: sel.slice() });
  function commit(label: string) {
    hist.push({ s: snap(), label });
    if (hist.length > HISTORY) hist.shift();
    fut = [];
  }
  function restore(s: Snap) {
    stopAll();
    items = s.items.filter((i) => i.node.isConnected).map((i) => ({ ...i, m: i.m && cloneMotion(i.m) }));
    sel = s.sel.filter((id) => items.some((i) => i.id === id));
  }
  function undo(): boolean {
    const h = hist.pop();
    if (!h) return false;
    fut.push({ s: snap(), label: h.label });
    restore(h.s);
    changed();
    api.toast(`Undid ${h.label}`, { action: 'Redo', onAction: redo, ms: 2400 });
    return true;
  }
  function redo(): boolean {
    const f = fut.pop();
    if (!f) return false;
    hist.push({ s: snap(), label: f.label });
    restore(f.s);
    changed();
    api.toast(`Redid ${f.label}`, { ms: 1500 });
    return true;
  }

  // ---------- playing it on the page ----------
  const running = new Map<HTMLElement, Animation[]>();
  /** Where an element rests, measured before it started moving, so its marks don't follow the animation. */
  const restAt = new Map<HTMLElement, { r: DOMRect; sx: number; sy: number }>();
  function stop(node: HTMLElement) {
    running.get(node)?.forEach((a) => a.cancel());
    running.delete(node);
    restAt.delete(node);
  }
  function stopAll() { for (const n of [...running.keys()]) stop(n); }
  /**
   * Plays it with WAAPI. Movement is added to the element's own transform (a centring translate stays); opacity
   * replaces what it has for the length of the animation. `out`: on hover, from its place to the start and staying
   * there; `back`: from the start to its place again. `full`: with its delay and repeat, as the page would play it.
   */
  function play(it: Item, opts: { full?: boolean; out?: boolean; back?: boolean } = {}) {
    const node = it.node, m = it.m;
    if (!m || !node.isConnected) return;
    const hover = m.trigger === 'hover';
    const wasAt = restAt.get(node);
    stop(node);
    restAt.set(node, wasAt || { r: node.getBoundingClientRect(), sx: window.scrollX, sy: window.scrollY });
    const rest = parseFloat(getComputedStyle(node).opacity) || 1;
    let kf = keyframes(m, rest);
    // On hover it goes from its place out to the start: the same frames, backwards.
    if (hover && !opts.back) kf = kf.slice().reverse().map((k) => ({ ...k, offset: 1 - (k.offset as number) }));
    const repeat: RepeatKey = canRepeat(m) && opts.full ? m.repeat : 'once';
    const timing: KeyframeAnimationOptions = {
      duration: durationOf(m),
      // As the page plays it: its delay and place in the order. A preview: only the order. Hover: right away.
      delay: hover ? 0 : opts.full ? delayOf(m) : delayOf(m) - m.delay,
      easing: FEELS[m.feel].css,
      iterations: hover && !opts.out && !opts.back ? 2 : repeat === 'once' ? 1 : Infinity,
      direction: hover && !opts.out && !opts.back ? 'alternate' : repeat === 'yoyo' ? 'alternate' : 'normal',
      fill: opts.out ? 'forwards' : 'backwards',
    };
    const moveFrames = kf.map((k) => ({ offset: k.offset, transform: k.transform }));
    const lookFrames = kf.map((k) => ({ offset: k.offset, opacity: k.opacity }));
    const anims: Animation[] = [];
    try {
      anims.push(node.animate(moveFrames, { ...timing, composite: 'add' }));
      if (kf[0].opacity !== undefined) anims.push(node.animate(lookFrames, timing));
    } catch { return; }
    running.set(node, anims);
    anims[0].finished.then(() => {
      if (running.get(node) !== anims || opts.out) return;
      running.delete(node);
      restAt.delete(node);
      renderLayer();
    }).catch(() => {});
  }
  /** After a change: the chosen ones play once, one by one if that's their order. */
  function preview(list = chosen()) { for (const it of list) if (it.m) play(it); }
  function rectOf(node: HTMLElement): DOMRect {
    const at = restAt.get(node);
    if (!at) return node.getBoundingClientRect();
    return new DOMRect(at.r.left - (window.scrollX - at.sx), at.r.top - (window.scrollY - at.sy), at.r.width, at.r.height);
  }

  // Play: everything as the page would play it. Load plays now, In view when it comes into view, Hover on hover.
  let io: IntersectionObserver | null = null;
  function startPlay() {
    const list = animated();
    if (!list.length) return;
    stopAll();
    playing = true;
    sel = [];
    tidy();
    const views = list.filter((i) => i.m.trigger === 'view');
    for (const it of list) if (it.m.trigger === 'load') play(it, { full: true });
    if (views.length && 'IntersectionObserver' in window) {
      io = new IntersectionObserver((es) => {
        for (const e of es) {
          if (!e.isIntersecting) continue;
          io?.unobserve(e.target);
          const it = views.find((i) => i.node === e.target);
          if (it) play(it, { full: true });
        }
      }, { threshold: 0.15 });
      views.forEach((i) => io!.observe(i.node));
    } else views.forEach((i) => play(i, { full: true }));
    changed(false);
  }
  function stopPlay() {
    if (!playing) return;
    playing = false;
    io?.disconnect();
    io = null;
    hoverItem = null;
    stopAll();
    changed(false);
  }

  // ---------- open, close, choose ----------
  function toggleMotion() { api.setMode('motion'); }
  /** Called by the selector whenever the mode changes; acts only when Motion turns on or off. */
  let wasOpen = false;
  function motionModeChanged() {
    if (isMotionOpen() === wasOpen) return;
    wasOpen = isMotionOpen();
    api.placeYield?.();
    hoverItem = null;
    if (wasOpen) {
      // Something already selected: choose it straight away.
      if (state.selectedTarget && state.currentStack?.length) {
        const stack = state.currentStack, idx = state.currentStackIndex;
        api.deselect();
        motionPick(stack, idx);
      }
    } else {
      stopPlay();
      stopAll();
      sel = [];
      timingOpen = false;
      tidy();
      if (cardOpen) closeCard();
    }
    changed(false);
  }
  /** A click on the page while Motion is on (from the selector). ⇧ adds it to (or takes it out of) the chosen ones. */
  function motionPick(stack: any[], idx: number, add = false) {
    if (playing) stopPlay();
    const item = stack[idx];
    const node = (item?.isDomElement ? item.element : stack.find((s) => s.isDomElement)?.element) as HTMLElement | undefined;
    if (!node || node === document.body || node === document.documentElement) return;
    let it = items.find((i) => i.node === node);
    if (!it) { it = { id: seq++, node, stack, idx, m: null }; items.push(it); }
    if (add && sel.includes(it.id)) sel = sel.filter((id) => id !== it!.id);
    else if (add) {
      // Added to others: it takes on what they have, so they move as a group.
      const peer = chosen().find((c) => c.m);
      if (peer?.m && !it.m) it.m = cloneMotion(peer.m);
      sel = [...sel, it.id];
      if (peer?.m?.order === 'one') renumber();
    } else sel = [it.id];
    tidy();
    changed(false);
    keepClear(node);
  }
  function deselectMotion() {
    sel = [];
    timingOpen = false;
    tidy();
    changed(false);
  }
  function isMotionChosen(item: any): boolean {
    return !!item && chosen().some((it) => item.element === it.node || item === it.stack[it.idx]);
  }
  /** Hover motion plays when the pointer comes onto the element and goes back when it leaves, as it would be built. */
  let hoverItem: Item | null = null;
  function motionHover(el: Element | null, e?: MouseEvent) {
    if (drag) return;
    // Moved out on hover, it's no longer under the pointer: where it rests still counts as over it.
    if (hoverItem && e) {
      const r = rectOf(hoverItem.node);
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) return;
    }
    const it = el ? animated().find((i) => i.node === el || i.node.contains(el)) || null : null;
    const now = it && it.m.trigger === 'hover' && (playing || !sel.includes(it.id)) ? it : null;
    if (now === hoverItem) return;
    if (hoverItem) play(hoverItem, { back: true });
    hoverItem = now;
    if (now) play(now, { out: true });
  }
  /** The panel sits on the dock: scroll the chosen element up if the panel would cover it, with room for its route. */
  function keepClear(node: HTMLElement) {
    requestAnimationFrame(() => {
      if (sheet.hidden) return;
      const r = node.getBoundingClientRect(), s = sheet.getBoundingClientRect();
      const over = r.bottom + 60 - s.top;
      if (over > 0 && r.top - over > 12 && s.top > window.innerHeight / 2) window.scrollBy({ top: over, behavior: 'smooth' });
    });
  }

  // ---------- changing it ----------
  function renumber() { chosen().forEach((c, i) => { if (c.m) c.m.idx = c.m.order === 'one' ? i : 0; }); }
  /** Sets values on every chosen element (giving it a motion if it has none). */
  function setAll(patch: Partial<Motion> | ((m: Motion) => Motion), label: string, show = true) {
    commit(label);
    for (const c of chosen()) {
      const m = c.m || newMotion();
      c.m = typeof patch === 'function' ? patch(m) : { ...m, ...patch };
      c.m.bends = fitBends(c.m);
    }
    if ('order' in patch) renumber();
    changed();
    if (show) preview();
  }
  function removeChosen() {
    const list = chosen().filter((c) => c.m);
    if (!list.length) return;
    commit('remove motion');
    for (const c of list) { stop(c.node); c.m = null; }
    changed();
    api.toast(list.length === 1 ? `Motion removed from ${nameOf(list[0])}` : `Motion removed from ${list.length} elements`, { action: 'Undo', onAction: undo });
  }

  // ---------- drawing on the page ----------
  // Drag the chosen element to where it starts (a curved drag makes a curved route), the dashed start to move it,
  // a point on the line to bend it, or the start's corner to size it.
  // Over the chosen element or its marks, the page's hover outline would be for whatever is underneath.
  layer.addEventListener('pointerover', (e) => { if ((e.target as Element).closest('[data-h]')) api.hideHover?.(); });
  layer.addEventListener('pointerdown', (e) => {
    const h = (e.target as Element).closest('[data-h]') as HTMLElement | null;
    if (!h || e.button !== 0 || playing) return;
    e.preventDefault();
    e.stopPropagation();
    const id = +h.dataset.id!;
    drag = { kind: h.dataset.h as Drag['kind'], id, bi: +(h.dataset.i || 0), x0: e.clientX, y0: e.clientY, on: false, trail: [], m0: new Map(), shift: e.shiftKey, cursor: '' };
    window.addEventListener('pointermove', onDrag);
    window.addEventListener('pointerup', endDrag, { once: true });
    window.addEventListener('pointercancel', endDrag, { once: true });
  });
  function onDrag(e: PointerEvent) {
    if (!drag) return;
    const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (!drag.on) {
      if (Math.hypot(dx, dy) < 4) return;
      drag.on = true;
      if (!sel.includes(drag.id)) sel = [drag.id];
      commit(drag.kind === 'grab' || drag.kind === 'ghost' ? 'start' : drag.kind === 'bend' ? 'bend' : 'start size');
      for (const c of chosen()) { stop(c.node); drag.m0.set(c.id, c.m && cloneMotion(c.m)); }
      drag.cursor = document.documentElement.style.cursor;
      document.documentElement.style.cursor = drag.kind === 'grab' ? 'grabbing' : drag.kind === 'scale' ? 'nwse-resize' : 'move';
      layer.classList.add('dragging');
    }
    const it = byId(drag.id);
    if (!it) return;
    if (drag.kind === 'grab') {
      drag.trail.push({ x: dx, y: dy });
      const bends = bendsFromTrail(drag.trail, { x: dx, y: dy });
      for (const c of chosen()) c.m = { ...(drag.m0.get(c.id) || newMotion()), dx: Math.round(dx), dy: Math.round(dy), bends, preset: null };
    } else if (drag.kind === 'ghost') {
      for (const c of chosen()) {
        const m0 = drag.m0.get(c.id) || newMotion();
        c.m = { ...m0, dx: Math.round(m0.dx + dx), dy: Math.round(m0.dy + dy), preset: null };
        c.m.bends = fitBends(c.m);
      }
    } else {
      const r = rectOf(it.node), m0 = drag.m0.get(it.id);
      if (!m0) return;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (drag.kind === 'bend') {
        const bends = m0.bends.slice();
        bends[drag.bi] = bendThrough(m0, drag.bi, { x: e.clientX - cx, y: e.clientY - cy });
        for (const c of chosen()) { const b0 = drag.m0.get(c.id); if (b0 && b0.bends.length === bends.length) c.m = { ...b0, bends, preset: null }; }
      } else {
        const gx = cx + m0.dx, gy = cy + m0.dy;
        const s = clampScale(Math.max((e.clientX - gx) / (r.width / 2), (e.clientY - gy) / (r.height / 2)));
        for (const c of chosen()) { const b0 = drag.m0.get(c.id); if (b0) c.m = { ...b0, s, preset: null }; }
      }
    }
    for (const c of chosen()) if (c.m) c.m.bends = fitBends(c.m);
    renderLayer();
  }
  function endDrag() {
    window.removeEventListener('pointermove', onDrag);
    window.removeEventListener('pointercancel', endDrag);
    window.removeEventListener('pointerup', endDrag);
    const d = drag;
    drag = null;
    layer.classList.remove('dragging');
    if (!d) return;
    if (d.on) document.documentElement.style.cursor = d.cursor;
    if (!d.on) {
      // A click on a chosen element: ⇧ takes it out of the chosen ones; otherwise it plays what it has.
      const it = byId(d.id);
      if (d.kind === 'grab' && d.shift) { sel = sel.filter((id) => id !== d.id); tidy(); changed(false); }
      else if (it?.m) play(it);
      return;
    }
    if (d.kind === 'grab' && !cued) { cued = true; try { localStorage.setItem(CUED, '1'); } catch {} }
    changed();
    preview();
  }

  // ---------- render ----------
  function changed(save = true) {
    renderPal();
    renderLayer();
    renderSheet();
    renderCard();
    if (save) persist();
  }
  api.onLayout(() => { if (isMotionOpen()) { renderLayer(); placeSheet(); } });

  const inBox = (p: Point, cx: number, cy: number, w: number, h: number) => Math.abs(p.x - cx) <= w / 2 + 4 && Math.abs(p.y - cy) <= h / 2 + 4;
  function renderLayer() {
    if (!isMotionOpen() || playing) { layer.innerHTML = ''; return; }
    const on = chosen();
    let h = '', svg = '';
    for (const it of animated()) {
      if (on.includes(it)) continue;
      const r = rectOf(it.node);
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      const num = it.m.order === 'one' ? `<b>${it.m.idx + 1}</b>` : icon('motion', 12);
      h += `<button class="ah-mbadge" data-id="${it.id}" style="left:${Math.round(r.right - 11)}px;top:${Math.round(Math.max(2, r.top - 11))}px" title="${esc(nameOf(it))} · ${esc(motionTag(it.m))}" aria-label="Motion on ${esc(nameOf(it))}">${num}</button>`;
    }
    for (const it of on) {
      const r = rectOf(it.node), m = it.m;
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      h += `<div class="ah-msel" style="left:${Math.round(r.left - 1)}px;top:${Math.round(r.top - 1)}px;width:${Math.round(r.width + 2)}px;height:${Math.round(r.height + 2)}px"></div>`;
      h += `<div class="ah-mgrab" data-h="grab" data-id="${it.id}" title="Drag to where it starts" style="left:${Math.round(r.left)}px;top:${Math.round(r.top)}px;width:${Math.round(r.width)}px;height:${Math.round(r.height)}px"></div>`;
      const cueing = !cued && !m && on.find((c) => !c.m) === it;
      if (!cueing && (on.length === 1 || on[0] === it)) h += `<div class="ah-mlabel" style="left:${Math.round(Math.max(4, r.left))}px;top:${Math.round(r.top > 26 ? r.top - 22 : r.bottom + 4)}px">${esc(on.length === 1 ? nameOf(it) : `${on.length} elements`)}</div>`;
      if (m && m.order === 'one' && on.length > 1) h += `<span class="ah-mbadge on" style="left:${Math.round(r.right - 11)}px;top:${Math.round(Math.max(2, r.top - 11))}px"><b>${m.idx + 1}</b></span>`;
      if (!m) continue;
      const gw = r.width * m.s, gh = r.height * m.s, gx = cx + m.dx, gy = cy + m.dy;
      const ghost = moves(m) || m.s !== 1;
      if (ghost) h += `<div class="ah-mghost" data-h="ghost" data-id="${it.id}" title="Where it starts" style="left:${Math.round(gx - gw / 2)}px;top:${Math.round(gy - gh / 2)}px;width:${Math.round(gw)}px;height:${Math.round(gh)}px"></div>`;
      if (moves(m)) {
        // The line runs between the two boxes' edges, so it never covers the element's own content.
        // Fine steps even for a straight line, so it can be trimmed at the boxes' edges.
        let line = routePoints(m);
        if (line.length === 2) line = Array.from({ length: 41 }, (_, i) => ({ x: m.dx * (1 - i / 40), y: m.dy * (1 - i / 40) }));
        const all = line.map((p) => ({ x: cx + p.x, y: cy + p.y }));
        let i0 = 0, i1 = all.length - 1;
        while (i0 < i1 && inBox(all[i0], gx, gy, gw, gh)) i0++;
        // …and stops short of the name tag above it.
        const tagUp = r.top > 26 ? 24 : 0;
        while (i1 > i0 && inBox(all[i1], cx, cy - tagUp / 2, r.width, r.height + tagUp)) i1--;
        if (i1 > i0) {
          const pts = all.slice(i0, i1 + 1);
          if (m.trigger === 'hover') pts.reverse();
          svg += `<path class="route" d="M${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' L')}" marker-end="url(#ah-marrow)"/>`;
          throughPoints(m).slice(1, -1).forEach((q, i) => {
            const p = { x: cx + q.x, y: cy + q.y };
            if (inBox(p, gx, gy, gw, gh) || inBox(p, cx, cy, r.width, r.height)) return;
            h += `<span class="ah-mhd" data-h="bend" data-id="${it.id}" data-i="${i}" title="Drag to bend the line" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px"></span>`;
          });
        }
      }
      if (ghost) h += `<span class="ah-mhd scale" data-h="scale" data-id="${it.id}" title="Drag to size the start" style="left:${(gx + gw / 2).toFixed(1)}px;top:${(gy + gh / 2).toFixed(1)}px"></span>`;
    }
    const first = on.find((c) => !c.m);
    if (first && !cued && !drag) {
      const r = rectOf(first.node);
      h += `<span class="ah-mcue" style="left:${Math.round(r.left + r.width / 2)}px;top:${Math.round(r.top)}px">Drag it to where it starts</span>`;
    }
    if (svg) h += `<svg class="ah-mpath" aria-hidden="true"><defs><marker id="ah-marrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z"/></marker></defs>${svg}</svg>`;
    layer.innerHTML = h;
  }
  layer.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button.ah-mbadge') as HTMLElement | null;
    const it = b && byId(+b.dataset.id!);
    if (!it) return;
    e.stopPropagation();
    if (playing) stopPlay();
    sel = (e as MouseEvent).shiftKey ? [...sel, it.id] : [it.id];
    tidy();
    changed(false);
    play(it);
  });

  // The dock row: Play and Send once something moves; Stop while it plays.
  function renderPal() {
    const open = isMotionOpen();
    const n = animated().length;
    btn.setAttribute('aria-pressed', String(open));
    countEl.hidden = open || !n;
    countEl.textContent = String(n);
    pal.hidden = !open || (!n && !playing);
    if (pal.hidden) { pal.innerHTML = ''; api.renderDock?.(); return; }
    const label = api.destination().kind === 'agent' ? 'Send' : 'Copy';
    pal.innerHTML = playing
      ? `<span class="ah-mplaying"><i></i>Playing</span><button class="ah-tbtn" data-a="stop" data-tip="Stop" data-key="R">${icon('stop', 12)}<span class="lbl">Stop</span></button>`
      : `<button class="ah-tbtn" data-a="play" data-tip="Play it as the page would" data-key="R">${icon('play', 12)}<span class="lbl">Play</span></button>`
        + `<button class="ah-tbtn primary send" data-a="send" data-tip="${label} the motion to your agent" data-key="⌘↵" ${sending ? 'disabled' : ''}><span class="lbl">${label}</span><span class="c">${n}</span></button>`;
    api.renderDock?.();
  }
  pal.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'play') startPlay();
    else if (a === 'stop') stopPlay();
    else if (a === 'send') openCard();
  });

  // ---------- the panel on the dock ----------
  /** One value across the chosen ones, or 'mixed'. Ones with nothing set count as a new motion. */
  function val<K extends keyof Motion>(k: K): Motion[K] | 'mixed' {
    const vs = chosen().map((c) => (c.m || newMotion())[k]);
    return vs.every((v) => v === vs[0]) ? vs[0] : 'mixed';
  }
  const seg = (key: string, opts: Record<string, string>, v: unknown) =>
    `<div class="ah-seg" role="group">${Object.entries(opts).map(([k, n]) => `<button data-set="${key}" data-v="${k}" aria-pressed="${v === k}">${esc(n)}</button>`).join('')}</div>${v === 'mixed' ? '<span class="mixed">Mixed</span>' : ''}`;
  const row = (lab: string, body: string) => `<div class="r"><span class="lab">${lab}</span><div class="v">${body}</div></div>`;
  function renderSheet() {
    if (!isMotionOpen() || cardOpen || playing) { sheet.hidden = true; sheet.innerHTML = ''; return; }
    const on = chosen();
    const active = shadow.activeElement as HTMLElement | null;
    // Typing a number: rebuilding would take the field away mid-number.
    if (active?.tagName === 'INPUT' && sheet.contains(active)) return;
    if (!on.length) {
      sheet.className = 'ah-surface empty';
      sheet.innerHTML = `<div class="sh"><span class="t">Click what should move</span><span class="grow"></span><span class="k"><kbd>⇧</kbd> more</span></div>`;
    } else {
      const any = on.some((c) => c.m);
      const preset = val('preset'), trig = val('trigger');
      const title = on.length === 1 ? nameOf(on[0]) : `${on.length} elements`;
      let body = row('Presets', `<div class="chips">${(Object.keys(PRESETS) as PresetKey[]).map((k) => `<button data-preset="${k}" aria-pressed="${preset === k}">${PRESETS[k].name}</button>`).join('')}</div>`);
      body += row('When', seg('trigger', Object.fromEntries(Object.entries(TRIGGERS).map(([k, t]) => [k, t.name])), trig));
      body += row('Feel', seg('feel', Object.fromEntries(Object.entries(FEELS).map(([k, f]) => [k, f.name])), val('feel')));
      if (trig !== 'hover') { const f = val('fade'); body += row('Fade', `<button class="ah-msw" role="switch" data-a="fade" aria-checked="${f === true}" aria-label="Fade in"></button>${f === 'mixed' ? '<span class="mixed">Mixed</span>' : ''}`); }
      if (on.length > 1) body += row('Order', seg('order', ORDERS, val('order')));
      body += `<button class="more" data-a="more" aria-expanded="${timingOpen}">Timing, repeat${icon('chev-down', 12)}</button>`;
      if (timingOpen) {
        const dur = val('dur'), delay = val('delay'), feel = val('feel');
        const ph = feel === 'mixed' ? '' : String(FEELS[feel].ms);
        const num = (key: 'dur' | 'delay', v: number | null | 'mixed', lab: string) =>
          `<label class="ms"><input data-num="${key}" value="${v === 'mixed' || v === null ? '' : v}" placeholder="${key === 'dur' ? ph : v === 'mixed' ? 'Mixed' : '0'}" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="${lab}, ms"><span>ms</span></label>`;
        body += row('Duration', num('dur', dur, 'Duration') + `<span class="lab2">after</span>` + num('delay', delay, 'Delay'));
        if (trig !== 'hover') body += row('Repeat', seg('repeat', REPEATS, val('repeat')));
      }
      sheet.className = 'ah-surface';
      sheet.innerHTML = `<div class="sh"><span class="t">${esc(title)}</span><span class="grow"></span>`
        + (any ? `<button class="ah-ibtn sm" data-a="rm" data-tip="Remove the motion" data-key="Delete" aria-label="Remove the motion">${icon('trash', 14)}</button>` : '')
        + `<button class="ah-ibtn sm" data-a="close" data-tip="Done" data-key="Esc" aria-label="Done">${icon('x', 14)}</button></div><div class="sb">${body}</div>`;
    }
    sheet.hidden = false;
    placeSheet();
  }
  function placeSheet() { if (!sheet.hidden) byDock(sheet, $('ah-dock'), api.insets()); }
  sheet.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b) return;
    const a = b.dataset.a;
    if (b.dataset.preset) { const k = b.dataset.preset as PresetKey; setAll((m) => applyPreset(m, k), 'preset'); return; }
    if (b.dataset.set) {
      const key = b.dataset.set as 'trigger' | 'feel' | 'order' | 'repeat', v = b.dataset.v!;
      // Hover goes out and back, so it doesn't fade.
      setAll({ [key]: v } as Partial<Motion>, key === 'trigger' ? 'when' : key);
      return;
    }
    if (a === 'fade') { const f = val('fade'); setAll({ fade: f !== true }, 'fade'); }
    else if (a === 'more') { timingOpen = !timingOpen; renderSheet(); }
    else if (a === 'rm') removeChosen();
    else if (a === 'close') deselectMotion();
  });
  function applyTyped(f: HTMLInputElement) {
    const key = f.dataset.num as 'dur' | 'delay';
    const raw = f.value.trim(), v = parseInt(raw, 10);
    const next = key === 'dur' ? (raw === '' ? null : Number.isNaN(v) ? undefined : clampMs(v, true)) : Number.isNaN(v) ? (raw === '' ? 0 : undefined) : clampMs(v, false);
    f.blur();
    if (next === undefined || chosen().every((c) => (c.m || newMotion())[key] === next)) { renderSheet(); return; }
    setAll({ [key]: next } as Partial<Motion>, key === 'dur' ? 'duration' : 'delay');
  }
  sheet.addEventListener('keydown', (e) => {
    const f = e.target as HTMLInputElement;
    if (!f.dataset?.num) return;
    if (e.key === 'Enter') { e.preventDefault(); applyTyped(f); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); f.blur(); renderSheet(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const key = f.dataset.num as 'dur' | 'delay';
      const base = parseInt(f.value || f.placeholder, 10);
      f.value = String(clampMs((Number.isNaN(base) ? 0 : base) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 100 : 10), key === 'dur'));
      f.select();
    }
  });
  sheet.addEventListener('focusout', (e) => { const f = e.target as HTMLInputElement; if (f.dataset?.num && f.isConnected) applyTyped(f); });

  // ---------- send card ----------
  card.innerHTML = `<div class="ctx"><span class="kind" id="ah-motion-kind"></span><span class="grow"></span><button class="ah-ibtn close" data-a="close" title="Close (Esc)" aria-label="Close">${icon('x', 14)}</button></div>
    <textarea id="ah-motion-input" rows="1" aria-label="A note for the agent" placeholder="Anything the agent should know? (optional)"></textarea>
    <ol class="ah-prows" id="ah-motion-rows"></ol>
    <div class="bar"><span class="ah-dest-tag" id="ah-motion-dest"></span><span class="grow"></span><button class="ah-ibtn mic" id="ah-motion-mic" title="Speak instead of typing" aria-label="Speak instead of typing" aria-pressed="false" hidden>${icon('mic')}</button><button class="send" data-a="send" title="Send (⌘↵)" aria-label="Send">${icon('arrow-up', 16)}</button></div>
    <div class="hint"><span><kbd>⌘↵</kbd> sends</span></div>`;
  const cardInput = card.querySelector('#ah-motion-input') as HTMLTextAreaElement;
  const cardRows = card.querySelector('#ah-motion-rows') as HTMLElement;
  let voiceOn = false;
  function openCard() {
    if (!animated().length) return;
    stopPlay();
    if (!voiceOn && api.attachVoice) { api.attachVoice(cardInput, card.querySelector('#ah-motion-mic') as HTMLElement); voiceOn = true; }
    cardOpen = true;
    changed(false);
    cardInput.focus();
  }
  function closeCard() {
    cardOpen = false;
    card.hidden = true;
    api.stopVoice?.();
    api.placeToast?.();
    renderSheet();
  }
  function renderCard() {
    if (!cardOpen) return;
    const list = animated();
    if (!list.length) { closeCard(); return; }
    (card.querySelector('#ah-motion-kind') as HTMLElement).textContent = `Animate ${list.length} element${list.length === 1 ? '' : 's'}`;
    const d = api.destination();
    (card.querySelector('#ah-motion-dest') as HTMLElement).innerHTML = `<span class="ah-dot${d.kind === 'agent' ? ' ok' : ''}"></span>${esc(d.kind === 'agent' ? prettyAgentName(d.client) : 'Copy prompt')}`;
    cardRows.innerHTML = list.map((it) => `<li data-id="${it.id}"><span class="thumb">${it.m.order === 'one' ? `<b>${it.m.idx + 1}</b>` : icon('motion', 16)}</span><span class="where"><b>${esc(nameOf(it))}</b><span>${esc(motionTag(it.m))}</span></span><button class="ah-ibtn" data-rm="${it.id}" aria-label="Remove the motion from ${esc(nameOf(it))}" title="Remove">${icon('x', 12)}</button></li>`).join('');
    (card.querySelector('.send') as HTMLButtonElement).disabled = sending;
    card.hidden = false;
    byDock(card, $('ah-dock'), api.insets());
    api.placeToast?.();
  }
  card.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    if (b.dataset.rm) {
      const it = byId(+b.dataset.rm);
      if (it?.m) { commit('remove motion'); stop(it.node); it.m = null; tidy(); changed(); api.toast(`Motion removed from ${nameOf(it)}`, { action: 'Undo', onAction: undo }); }
      return;
    }
    if (b.dataset.a === 'close') closeCard();
    if (b.dataset.a === 'send') void send();
  });
  cardInput.addEventListener('input', () => { cardInput.style.height = 'auto'; cardInput.style.height = Math.min(cardInput.scrollHeight, 200) + 'px'; });
  cardInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } });

  async function send() {
    const list = animated();
    if (!list.length || sending) return;
    sending = true;
    renderPal();
    renderCard();
    const dest = api.destination();
    try {
      const built: Array<{ facts: any; motion: Motion; it: Item }> = [];
      for (const it of list) {
        const stack = it.stack.length && it.stack[0]?.element?.isConnected !== false ? it.stack : api.stackFor(it.node);
        const b = await api.buildFacts(stack, it.idx).catch(() => null);
        if (!b) { api.toast('Could not read an animated element'); return; }
        built.push({ facts: b.facts, motion: cloneMotion(it.m), it });
      }
      const note = cardInput.value.trim();
      const prompt = formatMotionRequest(built.map(({ facts, motion }) => ({ facts, motion })), note);
      const f0 = built[0].facts;
      const first = built[0].it;
      const display = built.length === 1 ? `Animate ${nameOf(first)}` : `Animate ${built.length} elements`;
      stopAll();
      items = [];
      sel = [];
      hist = [];
      fut = [];
      cardInput.value = '';
      cardInput.style.height = '';
      cardOpen = false;
      card.hidden = true;
      api.stopVoice?.();
      changed();
      const result = await api.dispatchToAgent(
        prompt,
        {
          type: 'motion',
          instruction: note || (built.length === 1 ? `Animate ${nameOf(first)}: ${motionPhrase(built[0].motion).toLowerCase()}` : display),
          component: f0.component?.name || '',
          file: f0.element.source?.file || f0.component?.file || '',
          line: f0.element.source?.line ?? f0.component?.startLine,
          selector: f0.element.selector,
          hierarchy: f0.hierarchy,
          label: f0.element.label,
          display,
          motion: built.map(({ facts, motion: m }) => ({
            on: facts.element.selector, dx: m.dx, dy: m.dy, bends: m.bends, path: moves(m) ? routeD(m) : null, s: m.s, fade: m.fade && canFade(m),
            preset: m.preset, trigger: m.trigger, feel: m.feel, dur: durationOf(m), ease: FEELS[m.feel].css, delay: delayOf(m), repeat: canRepeat(m) ? m.repeat : 'once', order: m.order,
          })),
          ...(dest.client ? { assignee: dest.client } : {}),
        },
        { quiet: true, destination: dest.kind },
      );
      if (result.task) {
        api.trackTask(result.task, first.node);
        const who = dest.client ? prettyAgentName(dest.client) : null;
        const n = built.length;
        api.toast(who ? `Sent to ${who} · ${n} animation${n === 1 ? '' : 's'}` : `Queued · no agent connected${result.copied ? ' · also copied' : ''}`, { action: 'View', onAction: () => api.openTaskCard(result.task.id) });
      } else {
        api.toast(result.copied ? 'Prompt copied · paste it into any AI tool' : 'Clipboard blocked by the browser');
      }
    } finally {
      sending = false;
      renderPal();
      renderCard();
    }
  }

  // ---------- keys ----------
  /** Motion's keys while it's on: R play/stop, arrows nudge the start, Delete, ⌘Z / ⇧⌘Z, ⌘↵. True when it used the key. */
  function motionKey(e: KeyboardEvent): boolean {
    if (!isMotionOpen()) return false;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    if (mod && k === 'z') { const did = e.shiftKey ? redo() : undo(); if (did) e.preventDefault(); return did; }
    if (mod && k === 'y' && !e.metaKey) { const did = redo(); if (did) e.preventDefault(); return did; }
    if (mod && e.key === 'Enter' && animated().length) { e.preventDefault(); if (cardOpen) void send(); else openCard(); return true; }
    if (mod || e.altKey) return false;
    if (k === 'r' && !e.shiftKey && (playing || animated().length)) { e.preventDefault(); if (playing) stopPlay(); else startPlay(); return true; }
    const on = chosen().filter((c) => c.m);
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key] && on.length) {
      e.preventDefault();
      const step = e.shiftKey ? 16 : 4, [ax, ay] = arrows[e.key];
      if (!e.repeat) commit('start');
      for (const c of on) { c.m = { ...c.m!, dx: c.m!.dx + ax * step, dy: c.m!.dy + ay * step, preset: null }; c.m.bends = fitBends(c.m); }
      changed();
      return true;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && on.length) { e.preventDefault(); removeChosen(); return true; }
    return false;
  }
  /** Esc, innermost first: playing, the card, the chosen elements. */
  function motionEscape(): boolean {
    if (!isMotionOpen() && !cardOpen) return false;
    if (playing) { stopPlay(); return true; }
    if (cardOpen) { closeCard(); return true; }
    if (sel.length) { deselectMotion(); return true; }
    return false;
  }

  btn.addEventListener('click', () => toggleMotion());

  // ---------- kept through a reload ----------
  // Until you send them, animations are kept for this page in this tab, so a hot update or reload doesn't lose them.
  const key = () => 'agent-hover-motion:' + location.pathname;
  let restoring = true;
  function persist() {
    if (restoring) return;
    try {
      const out: Saved[] = animated().map((i) => ({ sel: buildCSSSelector(i.node), m: cloneMotion(i.m) }));
      if (out.length) sessionStorage.setItem(key(), JSON.stringify(out)); else sessionStorage.removeItem(key());
    } catch {}
  }
  async function restoreSaved() {
    let raw: any[] = [];
    try { raw = JSON.parse(sessionStorage.getItem(key()) || '[]'); } catch {}
    const saved = (Array.isArray(raw) ? raw : []).map((s) => (s && typeof s.sel === 'string' ? { sel: s.sel, m: readMotion(s.m) } : null)).filter((s): s is Saved => !!s?.m);
    if (!saved.length) return;
    const find = (q: string): HTMLElement | null => { try { const el = document.querySelector(q); return el instanceof HTMLElement && !el.closest('#agent-hover-root') ? el : null; } catch { return null; } };
    // The app renders after this script runs: wait (briefly) for the elements.
    for (let t = 0; t < 30 && !saved.every((s) => find(s.sel)); t++) await new Promise((r) => setTimeout(r, 150));
    for (const s of saved) {
      const node = find(s.sel);
      if (!node || items.some((i) => i.node === node)) continue;
      items.push({ id: seq++, node, stack: api.stackFor(node), idx: 0, m: s.m });
    }
    if (!items.length) return;
    changed(false);
    const n = items.length;
    api.toast(`${n} animation${n === 1 ? '' : 's'} kept from before`, { action: 'Show', ms: 6000, onAction: () => { if (!isMotionOpen()) api.setMode('motion'); } });
  }
  void restoreSaved().catch(() => {}).finally(() => { restoring = false; persist(); });

  renderPal();
}

