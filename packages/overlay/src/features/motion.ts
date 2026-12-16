import { anchorTo, byDock, esc } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import { buildCSSSelector } from '../lib/dom.js';
import { prettyAgentName } from '../lib/task-status.js';
import { formatMotionRequest } from '../lib/prompt-format.js';
import {
  DEFAULT_MOTION, EASES, EFFECTS, REPEATS, TRIGGERS, canRepeat, clampMs, hasDuration, motionPhrase, motionTag, pathFromTrail, smoothPath, timingLabel, whatLabel,
  type EffectKey, type Motion, type Point, type TriggerKey, type EaseKey, type RepeatKey,
} from '../lib/motion.js';
import type { OverlayApp } from '../app/context.js';

/**
 * Motion (M): click an element, pick how it moves (one of six effects, or a path drawn on the page), when it plays,
 * and its timing. It plays on the page as you change it; the agent gets the exact values. See
 * docs/design/prototype-0.3-cards.html (#motion) for the design.
 */
interface Item { id: number; node: HTMLElement; stack: any[]; idx: number; m: Motion }
interface Saved { sel: string; m: Motion }
type Pop = 'what' | 'when' | 'timing' | null;

const HISTORY = 100;
/** With the scroll, a preview plays as if you scrolled past it, over this long. */
const SCROLL_PREVIEW = 2400;

export function setupMotion(app: OverlayApp) {
  const { shadow, state, api } = app;
  Object.assign(api, { toggleMotion, isMotionOpen, motionKey, motionEscape, motionPick, motionHover, isMotionChosen, motionModeChanged, motionCount: () => items.length });

  const $ = (id: string) => shadow.getElementById(id) as HTMLElement;
  const layer = $('ah-layer-motion');
  const pal = $('ah-d-mpal');
  const btn = $('ah-d-motion');
  const countEl = $('ah-d-motion-count');
  const pop = $('ah-motion-pop');
  const card = $('ah-motion-card');
  const drawSurface = $('ah-motion-draw');
  // Paths are measured with an SVG path in the overlay (a detached one can't be measured everywhere).
  const probe = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  probe.setAttribute('style', 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none');
  probe.setAttribute('aria-hidden', 'true');
  const measurer = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  probe.appendChild(measurer);
  shadow.appendChild(probe);

  let items: Item[] = [];
  let chosenId: number | null = null;
  let seq = 1;
  let popKind: Pop = null;
  let drawMode = false;
  let drawing: { pts: Point[]; straight: boolean } | null = null;
  let cardOpen = false;
  let sending = false;
  let hinted = false;
  let hoverItem: Item | null = null;
  let hist: Array<{ s: Snap; label: string }> = [];
  let fut: Array<{ s: Snap; label: string }> = [];
  type Snap = { items: Array<Omit<Item, 'm'> & { m: Motion }>; chosen: number | null };

  function isMotionOpen() { return state.mode === 'motion'; }

  const chosen = () => items.find((i) => i.id === chosenId) || null;
  const nameOf = (it: Item) => api.nameFor(it.stack[it.idx]) || api.nameFor({ isDomElement: true, element: it.node });
  const clone = (m: Motion): Motion => ({ ...m, path: m.path ? { ...m.path, other: { ...m.path.other } } : null });

  // ---------- undo ----------
  const snap = (): Snap => ({ items: items.map((i) => ({ ...i, m: clone(i.m) })), chosen: chosenId });
  function commit(label: string) {
    hist.push({ s: snap(), label });
    if (hist.length > HISTORY) hist.shift();
    fut = [];
  }
  function restore(s: Snap) {
    stopAll();
    items = s.items.filter((i) => i.node.isConnected).map((i) => ({ ...i, m: clone(i.m) }));
    chosenId = s.chosen !== null && items.some((i) => i.id === s.chosen) ? s.chosen : null;
    drawMode = false;
    closePop();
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
  /** Where an element rests, measured before it started moving, so the frame and path don't follow the animation. */
  const restAt = new Map<HTMLElement, { r: DOMRect; sx: number; sy: number }>();
  function samples(d: string, n = 48): Point[] {
    measurer.setAttribute('d', d);
    const L = measurer.getTotalLength();
    return Array.from({ length: n + 1 }, (_, i) => { const p = measurer.getPointAtLength((L * i) / n); return { x: p.x, y: p.y }; });
  }
  function stop(node: HTMLElement) {
    running.get(node)?.forEach((a) => a.cancel());
    running.delete(node);
    restAt.delete(node);
  }
  function stopAll() { for (const n of [...running.keys()]) stop(n); }
  /**
   * Plays it with WAAPI. Movement is added to the element's own transform (a centring translate stays); opacity and
   * blur replace what it has for the length of the animation.
   */
  function play(it: Item, m: Motion = it.m, opts: { reverse?: boolean; once?: boolean; quiet?: boolean } = {}) {
    const node = it.node;
    if (!node.isConnected) return;
    stop(node);
    restAt.set(node, { r: node.getBoundingClientRect(), sx: window.scrollX, sy: window.scrollY });
    const scroll = !hasDuration(m);
    const repeat: RepeatKey = canRepeat(m) && !opts.once ? m.repeat : 'once';
    const timing: KeyframeAnimationOptions = {
      duration: scroll ? SCROLL_PREVIEW : m.dur,
      delay: scroll ? 0 : m.delay,
      easing: EASES[m.ease].css,
      iterations: repeat === 'once' ? 1 : Infinity,
      direction: opts.reverse ? 'reverse' : repeat === 'yoyo' ? 'alternate' : 'normal',
      fill: 'backwards',
    };
    const frames = m.path ? samples(m.path.d).map((p) => ({ transform: `translate(${p.x}px, ${p.y}px)` })) : EFFECTS[m.effect].frames;
    const moves = frames.map((f) => ('transform' in f ? { transform: f.transform, ...('offset' in f ? { offset: f.offset } : {}) } : null));
    const looks = frames.map((f) => { const { transform: _t, ...rest } = f as Record<string, string | number>; return rest; });
    const anims: Animation[] = [];
    try {
      if (moves.every(Boolean)) anims.push(node.animate(moves as Keyframe[], { ...timing, composite: 'add' }));
      if (looks.some((f) => Object.keys(f).some((k) => k !== 'offset'))) anims.push(node.animate(looks as Keyframe[], timing));
    } catch { return; }
    running.set(node, anims);
    anims[0]?.finished.then(() => { if (running.get(node) === anims) { running.delete(node); restAt.delete(node); api.requestLayout(); } }).catch(() => {});
    if (scroll && !opts.quiet) api.toast('With scroll it follows the scroll; here it plays as if you scrolled past', { ms: 2600 });
  }
  function rectOf(node: HTMLElement): DOMRect {
    const at = restAt.get(node);
    if (!at) return node.getBoundingClientRect();
    return new DOMRect(at.r.left - (window.scrollX - at.sx), at.r.top - (window.scrollY - at.sy), at.r.width, at.r.height);
  }

  // ---------- open, close, choose ----------
  function toggleMotion() {
    api.setMode('motion');
  }
  /** Called by the selector whenever the mode changes; acts only when Motion turns on or off. */
  let wasOpen = false;
  function motionModeChanged() {
    if (isMotionOpen() === wasOpen) return;
    wasOpen = isMotionOpen();
    api.placeYield?.();
    hoverItem = null;
    if (wasOpen) {
      // Something already selected: animate it straight away.
      const sel = state.selectedTarget;
      if (sel && state.currentStack?.length) {
        const stack = state.currentStack, idx = state.currentStackIndex;
        api.deselect();
        motionPick(stack, idx);
      }
    } else {
      stopAll();
      drawMode = false;
      drawing = null;
      closePop();
      if (cardOpen) closeCard();
    }
    changed(false);
  }
  /** A click on the page while Motion is on (from the selector). */
  function motionPick(stack: any[], idx: number) {
    if (popKind || drawMode) { drawMode = false; closePop(); changed(false); return; }
    const item = stack[idx];
    const node = (item?.isDomElement ? item.element : stack.find((s) => s.isDomElement)?.element) as HTMLElement | undefined;
    if (!node || node === document.body || node === document.documentElement) return;
    let it = items.find((i) => i.node === node);
    if (!it) {
      commit('add motion');
      it = { id: seq++, node, stack, idx, m: clone(DEFAULT_MOTION) };
      items.push(it);
      if (!hinted) { hinted = true; api.toast('Rise added · pick another effect, or draw a path (D)', { ms: 3200 }); }
    }
    chosenId = it.id;
    changed();
    play(it);
  }
  function deselectMotion() {
    chosenId = null;
    drawMode = false;
    closePop();
    changed(false);
  }
  function isMotionChosen(item: any): boolean {
    const it = chosen();
    return !!it && !!item && (item.element === it.node || item === it.stack[it.idx]);
  }
  /** “On hover”: plays forward when the pointer comes onto the element and back when it leaves, as it would be built. */
  function motionHover(el: Element | null) {
    const it = el ? items.find((i) => i.node === el || i.node.contains(el)) || null : null;
    const now = it && it.m.trigger === 'hover' && !drawMode ? it : null;
    if (now === hoverItem) return;
    if (hoverItem) play(hoverItem, hoverItem.m, { reverse: true, quiet: true });
    hoverItem = now;
    if (now) play(now, now.m, { quiet: true });
  }

  function set(it: Item, patch: Partial<Motion>, label: string) {
    commit(label);
    Object.assign(it.m, patch);
    changed();
    play(it);
  }
  function removeItem(it: Item | null) {
    if (!it) return;
    commit('remove motion');
    stop(it.node);
    items = items.filter((i) => i !== it);
    if (chosenId === it.id) { chosenId = null; drawMode = false; closePop(); }
    changed();
    api.toast(`Motion removed from ${nameOf(it)}`, { action: 'Undo', onAction: undo });
  }

  // ---------- drawing a path ----------
  function setDrawMode(on: boolean) {
    drawMode = on && !!chosen();
    drawing = null;
    closePop();
    changed(false);
  }
  function finishPath(trail: Point[], straight: boolean) {
    const it = chosen();
    if (!it) return;
    stop(it.node);
    const r = rectOf(it.node);
    const path = pathFromTrail(trail, { x: r.left + r.width / 2, y: r.top + r.height / 2 }, straight);
    if (!path) { api.toast('Drag a little further to draw a path', { ms: 1600 }); return; }
    commit('path');
    // A path needs time to be followed; Gentle reads better along a curve than a fast start.
    Object.assign(it.m, { path, dur: Math.max(it.m.dur, 1000), ease: it.m.ease === 'smooth' ? 'gentle' : it.m.ease });
    drawMode = false;
    changed();
    play(it);
    api.toast(`${nameOf(it)} ${path.arrive ? 'arrives along the path' : 'travels along the path from its place'}`, { ms: 2600 });
  }
  drawSurface.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !drawMode) return;
    e.preventDefault();
    drawSurface.setPointerCapture?.(e.pointerId);
    drawing = { pts: [{ x: e.clientX, y: e.clientY }], straight: e.shiftKey };
    renderLayer();
  });
  drawSurface.addEventListener('pointermove', (e) => {
    if (!drawing) return;
    const last = drawing.pts[drawing.pts.length - 1];
    drawing.straight = e.shiftKey;
    if (Math.hypot(e.clientX - last.x, e.clientY - last.y) > 2) drawing.pts.push({ x: e.clientX, y: e.clientY });
    renderLayer();
  });
  const endDraw = () => {
    if (!drawing) return;
    const d = drawing;
    drawing = null;
    finishPath(d.pts, d.straight);
    renderLayer();
  };
  drawSurface.addEventListener('pointerup', endDraw);
  drawSurface.addEventListener('pointercancel', () => { drawing = null; renderLayer(); });
  // Scrolling while drawing mode is on still scrolls the page.
  drawSurface.addEventListener('wheel', (e) => { window.scrollBy(e.deltaX, e.deltaY); }, { passive: true });

  // ---------- render ----------
  function changed(save = true) {
    renderPal();
    renderLayer();
    if (popKind) renderPop();
    renderCard();
    if (save) persist();
  }
  api.onLayout(() => { if (isMotionOpen()) renderLayer(); if (popKind) positionPop(); });

  function renderLayer() {
    const open = isMotionOpen();
    drawSurface.hidden = !(open && drawMode);
    if (!open) { layer.innerHTML = ''; return; }
    const it = chosen();
    let h = '';
    for (const i of items) {
      if (i === it || !i.node.isConnected) continue;
      const r = rectOf(i.node);
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      h += `<button class="ah-mbadge" data-id="${i.id}" style="left:${Math.round(r.right - 11)}px;top:${Math.round(Math.max(2, r.top - 11))}px" title="${esc(nameOf(i))} · ${esc(motionTag(i.m))}" aria-label="Motion on ${esc(nameOf(i))}">${icon('motion', 13)}</button>`;
    }
    if (it && it.node.isConnected) {
      const r = rectOf(it.node);
      h += `<div class="ah-msel" style="left:${Math.round(r.left - 1)}px;top:${Math.round(r.top - 1)}px;width:${Math.round(r.width + 2)}px;height:${Math.round(r.height + 2)}px"></div>`;
      h += `<div class="ah-mlabel" style="left:${Math.round(Math.max(4, r.left))}px;top:${Math.round(r.top > 26 ? r.top - 22 : r.bottom + 4)}px">${esc(nameOf(it))}</div>`;
      const below = Math.round(Math.min(r.bottom + 8, window.innerHeight - 34));
      if (drawMode && !drawing) h += `<div class="ah-mtag hint" style="left:${Math.round(Math.max(4, r.left))}px;top:${below}px">${icon('draw', 13)}Drag away from ${esc(nameOf(it))} to send it off, or toward it to bring it in</div>`;
      else if (!drawMode) h += `<div class="ah-mtag" style="left:${Math.round(Math.max(4, r.left))}px;top:${below}px">${esc(motionTag(it.m))}</div>`;
      if (it.m.path && !drawing) h += pathSvg(it.m.path.d, it.m.path.arrive, r.left + r.width / 2, r.top + r.height / 2);
    }
    if (drawing) {
      const pts = drawing.straight ? [drawing.pts[0], drawing.pts[drawing.pts.length - 1]] : drawing.pts;
      const d = smoothPath(pts.length > 1 ? pts : [pts[0], pts[0]]);
      h += `<svg class="ah-mpath" aria-hidden="true"><path class="halo" d="${d}"/><path class="ln" d="${d}"/></svg>`;
    }
    layer.innerHTML = h;
  }
  /** The drawn path, with its direction (chevrons), a hollow dot at the far end and a filled one where it rests. */
  function pathSvg(d: string, arrive: boolean, cx: number, cy: number): string {
    const pts = samples(d, 64);
    const at = (t: number) => pts[Math.round(t * 64)];
    const chev = (t: number) => {
      const a = at(t), b = at(Math.min(1, t + 0.02));
      const ang = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
      return `<path class="chev" d="M-4 -4 L1 0 L-4 4" transform="translate(${a.x.toFixed(1)} ${a.y.toFixed(1)}) rotate(${ang.toFixed(1)})"/>`;
    };
    const s = pts[0], e = pts[64];
    return `<svg class="ah-mpath" aria-hidden="true"><g transform="translate(${cx.toFixed(1)} ${cy.toFixed(1)})"><path class="halo" d="${d}"/><path class="ln" d="${d}"/>${chev(0.3)}${chev(0.6)}${chev(0.88)}`
      + `<circle class="${arrive ? 'pt' : 'rest'}" cx="${s.x.toFixed(1)}" cy="${s.y.toFixed(1)}" r="4"/><circle class="${arrive ? 'rest' : 'pt'}" cx="${e.x.toFixed(1)}" cy="${e.y.toFixed(1)}" r="4"/></g></svg>`;
  }
  layer.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('.ah-mbadge') as HTMLElement | null;
    const it = b && items.find((i) => i.id === +b.dataset.id!);
    if (!it) return;
    e.stopPropagation();
    closePop();
    chosenId = it.id;
    changed(false);
    play(it);
  });

  function renderPal() {
    const open = isMotionOpen();
    btn.setAttribute('aria-pressed', String(open));
    countEl.hidden = open || !items.length;
    countEl.textContent = String(items.length);
    pal.hidden = !open;
    if (!open) { api.renderDock?.(); return; }
    const it = chosen();
    const label = api.destination().kind === 'agent' ? 'Send' : 'Copy';
    const tail = `<span class="ah-sep"></span><button class="ah-ibtn" data-a="undo" data-tip="${hist.length ? 'Undo ' + esc(hist[hist.length - 1].label) : 'Undo'}" data-key="⌘Z" aria-label="Undo" ${hist.length ? '' : 'disabled'}>${icon('undo', 15)}</button>`
      + `<span class="placed">${items.length} animated</span>`
      + `<button class="ah-tbtn primary send" data-a="send" data-tip="${label} the motion to your agent" data-key="⌘↵" ${items.length && !sending ? '' : 'disabled'}>${icon('send', 14)}<span class="lbl">${label}</span></button>`;
    if (!it) {
      pal.innerHTML = `<span class="palhint">Click an element to animate it</span>${tail}`;
    } else {
      const m = it.m;
      const dd = (k: Exclude<Pop, null>, ic: string, text: string, tip: string) =>
        `<button class="ah-tbtn dd" data-a="${k}" aria-expanded="${popKind === k || (k === 'what' && drawMode)}" aria-haspopup="dialog" data-tip="${tip}">${icon(ic, 15)}<span class="lbl">${esc(text)}</span>${icon('chev-down', 12)}</button>`;
      pal.innerHTML = `<button class="ah-ibtn" data-a="back" data-tip="Choose another element" data-key="Esc" aria-label="Choose another element">${icon('back', 14)}</button><span class="ah-sep"></span>`
        + dd('what', m.path ? 'draw' : 'motion', whatLabel(m), 'How it moves')
        + dd('when', 'bolt', TRIGGERS[m.trigger].name, 'When it plays')
        + dd('timing', 'timer', timingLabel(m), 'Timing')
        + `<button class="ah-ibtn" data-a="play" data-tip="${m.trigger === 'hover' ? 'Play it (or hover the element)' : 'Play it again'}" data-key="R" aria-label="Play">${icon('play', 14)}</button>`
        + `<button class="ah-ibtn" data-a="rm" data-tip="Remove the motion" data-key="Delete" aria-label="Remove the motion">${icon('trash', 15)}</button>`
        + tail;
    }
    api.renderDock?.();
  }
  pal.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const a = b.dataset.a, it = chosen();
    if (a === 'back') deselectMotion();
    else if (a === 'what' || a === 'when' || a === 'timing') {
      drawMode = false;
      if (popKind === a) closePop(); else openPop(a);
      changed(false);
    } else if (a === 'play' && it) play(it);
    else if (a === 'rm') removeItem(it);
    else if (a === 'undo') undo();
    else if (a === 'send') openCard();
  });

  // ---------- popovers ----------
  function closePop() { popKind = null; pop.hidden = true; pop.innerHTML = ''; }
  function openPop(kind: Exclude<Pop, null>) {
    popKind = kind;
    renderPop(true);
  }
  function positionPop() {
    const b = pal.querySelector(`[data-a="${popKind}"]`) as HTMLElement | null;
    if (!b || pop.hidden) return;
    anchorTo(pop, b.getBoundingClientRect(), api.insets(), 8);
  }
  function renderPop(force = false) {
    const it = chosen();
    if (!popKind || !it) { closePop(); return; }
    // Typing a number: rebuilding would take the field away mid-number.
    const active = shadow.activeElement as HTMLElement | null;
    if (!force && active?.tagName === 'INPUT' && pop.contains(active)) return;
    const m = it.m;
    let html = '';
    if (popKind === 'what') {
      html = `<div class="mh"><span>How it moves</span><span>Hover to preview</span></div><div class="fxgrid">`
        + (Object.keys(EFFECTS) as EffectKey[]).map((k) => `<button class="fx" data-fx="${k}" aria-pressed="${!m.path && m.effect === k}"><span class="demo" data-fx="${k}"><i></i></span>${esc(EFFECTS[k].name)}</button>`).join('')
        + `<button class="fx" data-fx="path" aria-pressed="${!!m.path}" title="Draw a path (D)"><span class="demo">${icon('draw', 18)}</span>${m.path ? 'Redraw path' : 'Draw a path'}</button></div>`;
    } else if (popKind === 'when') {
      html = (Object.keys(TRIGGERS) as TriggerKey[]).map((k) => `<button class="tr" data-tr="${k}" role="menuitemradio" aria-checked="${m.trigger === k}"><span class="ck">${m.trigger === k ? icon('check', 14) : ''}</span><span class="tx">${esc(TRIGGERS[k].name)}<span class="sub">${esc(TRIGGERS[k].sub)}</span></span></button>`).join('');
    } else {
      const field = (key: 'dur' | 'delay', ic: string, lab: string) =>
        `<div class="r"><span class="lab">${lab}</span><label class="ah-opf" data-tip="Drag the icon, or click and type"><span class="knob" data-num="${key}">${icon(ic, 15)}</span><input data-num="${key}" value="${m[key]}" style="width:${String(m[key]).length}ch" inputmode="numeric" maxlength="4" autocomplete="off" aria-label="${lab}, ms"><span class="u">ms</span></label></div>`;
      html = (hasDuration(m)
        ? field('dur', 'timer', 'Duration') + field('delay', 'clock', 'Delay')
        : `<div class="why">It follows the scroll, so it has no duration of its own. Easing shapes how it moves across the scroll.</div>`)
        + `<div class="r top"><span class="lab">Easing</span><div class="eases">${(Object.keys(EASES) as EaseKey[]).map((k) => `<button class="ease" data-ease="${k}" aria-pressed="${m.ease === k}" title="${esc(EASES[k].sub)}"><svg viewBox="0 0 26 20" aria-hidden="true"><path class="ax" d="M2 18H24"/><path d="${EASES[k].d}"/></svg>${esc(EASES[k].name)}</button>`).join('')}</div></div>`
        + (canRepeat(m)
          ? `<div class="r"><span class="lab">Repeat</span><div class="ah-seg" role="group" aria-label="Repeat">${(Object.keys(REPEATS) as RepeatKey[]).map((k) => `<button data-rep="${k}" aria-pressed="${m.repeat === k}">${esc(REPEATS[k])}</button>`).join('')}</div></div>`
          : hasDuration(m) ? `<div class="why">On hover it plays forward on enter and back on leave, so it doesn't repeat.</div>` : '');
    }
    pop.className = `ah-surface k-${popKind}`;
    pop.setAttribute('aria-label', popKind === 'what' ? 'How it moves' : popKind === 'when' ? 'When it plays' : 'Timing');
    pop.setAttribute('role', popKind === 'when' ? 'menu' : 'dialog');
    pop.innerHTML = html;
    pop.hidden = false;
    positionPop();
  }
  pop.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    const it = chosen();
    if (!b || !it) return;
    if (b.dataset.fx === 'path') { setDrawMode(true); return; }
    if (b.dataset.fx) { if (it.m.path || it.m.effect !== b.dataset.fx) set(it, { effect: b.dataset.fx as EffectKey, path: null }, 'effect'); else play(it); return; }
    if (b.dataset.tr) { closePop(); if (it.m.trigger !== b.dataset.tr) set(it, { trigger: b.dataset.tr as TriggerKey }, 'trigger'); else changed(false); return; }
    if (b.dataset.ease) { set(it, { ease: b.dataset.ease as EaseKey }, 'easing'); return; }
    if (b.dataset.rep) { set(it, { repeat: b.dataset.rep as RepeatKey }, 'repeat'); return; }
  });
  // Hovering an effect plays it on the page and in its tile, without choosing it.
  pop.addEventListener('pointerover', (e) => {
    const b = (e.target as Element).closest('.fx[data-fx]') as HTMLElement | null;
    const it = chosen();
    if (!b || !it || b.dataset.fx === 'path' || b.contains(e.relatedTarget as Node)) return;
    const fx = EFFECTS[b.dataset.fx as EffectKey];
    try { b.querySelector('.demo i')?.animate(fx.frames as Keyframe[], { duration: 700, easing: EASES.smooth.css }); } catch {}
    play(it, { ...it.m, effect: b.dataset.fx as EffectKey, path: null, repeat: 'once' }, { quiet: true, once: true });
  });

  // Duration and delay, like opacity in Place: drag the icon (10 ms per px, Shift: steps of 100), or click the
  // number and type (Enter or leaving the field sets it, Esc puts it back, ↑ ↓ step by 10, Shift by 100).
  let scrub: { it: Item; key: 'dur' | 'delay'; x: number; from: number; moved: boolean; cursor: string } | null = null;
  pop.addEventListener('pointerdown', (e) => {
    const g = (e.target as Element).closest('.knob[data-num]') as HTMLElement | null;
    const it = chosen();
    if (!g || !it || e.button !== 0) return;
    e.preventDefault();
    const key = g.dataset.num as 'dur' | 'delay';
    scrub = { it, key, x: e.clientX, from: it.m[key], moved: false, cursor: document.documentElement.style.cursor };
    g.setPointerCapture?.(e.pointerId);
    document.documentElement.style.cursor = 'ew-resize';
  });
  pop.addEventListener('pointermove', (e) => {
    if (!scrub) return;
    const d = (e.clientX - scrub.x) * 10;
    if (!scrub.moved && Math.abs(d) < 10) return;
    if (!scrub.moved) { commit(scrub.key === 'dur' ? 'duration' : 'delay'); scrub.moved = true; }
    let v = clampMs(scrub.from + d, scrub.key === 'dur');
    if (e.shiftKey) v = clampMs(Math.round(v / 100) * 100, scrub.key === 'dur');
    scrub.it.m[scrub.key] = v;
    const f = pop.querySelector(`input[data-num="${scrub.key}"]`) as HTMLInputElement | null;
    if (f) { f.value = String(v); f.style.width = f.value.length + 'ch'; }
    renderPal();
    renderLayer();
  });
  const endScrub = () => {
    if (!scrub) return;
    const { it, moved, cursor } = scrub;
    scrub = null;
    document.documentElement.style.cursor = cursor;
    if (moved) { changed(); play(it); }
  };
  pop.addEventListener('pointerup', endScrub);
  pop.addEventListener('pointercancel', endScrub);
  let justFocused = false;
  pop.addEventListener('focusin', (e) => { const f = e.target as HTMLInputElement; if (f.dataset?.num) { f.select(); justFocused = true; } });
  pop.addEventListener('mouseup', (e) => { if (justFocused && (e.target as HTMLElement).dataset?.num) e.preventDefault(); justFocused = false; });
  pop.addEventListener('input', (e) => { const f = e.target as HTMLInputElement; if (f.dataset?.num) f.style.width = Math.max(1, f.value.length) + 'ch'; });
  function applyTyped(f: HTMLInputElement) {
    const it = chosen();
    const key = f.dataset.num as 'dur' | 'delay';
    if (!it || !key) return;
    const v = parseInt(f.value, 10);
    if (!Number.isNaN(v) && clampMs(v, key === 'dur') !== it.m[key]) {
      commit(key === 'dur' ? 'duration' : 'delay');
      it.m[key] = clampMs(v, key === 'dur');
      persist();
      play(it);
    }
    f.value = String(it.m[key]);
    f.style.width = f.value.length + 'ch';
    renderPal();
    renderLayer();
  }
  pop.addEventListener('keydown', (e) => {
    const f = e.target as HTMLInputElement;
    const key = f.dataset?.num as 'dur' | 'delay' | undefined;
    const it = chosen();
    if (!key || !it) return;
    if (e.key === 'Enter') { e.preventDefault(); applyTyped(f); f.blur(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); f.value = String(it.m[key]); f.blur(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const base = parseInt(f.value, 10);
      f.value = String(clampMs((Number.isNaN(base) ? it.m[key] : base) + (e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 100 : 10), key === 'dur'));
      f.style.width = f.value.length + 'ch';
      f.select();
    }
  });
  pop.addEventListener('focusout', (e) => { const f = e.target as HTMLInputElement; if (f.dataset?.num) applyTyped(f); });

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
    if (!items.length) return;
    closePop();
    drawMode = false;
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
  }
  function renderCard() {
    if (!cardOpen) return;
    if (!items.length) { closeCard(); return; }
    (card.querySelector('#ah-motion-kind') as HTMLElement).textContent = `Animate ${items.length} element${items.length === 1 ? '' : 's'}`;
    const d = api.destination();
    (card.querySelector('#ah-motion-dest') as HTMLElement).innerHTML = `<span class="ah-dot${d.kind === 'agent' ? ' ok' : ''}"></span>${esc(d.kind === 'agent' ? prettyAgentName(d.client) : 'Copy prompt')}`;
    cardRows.innerHTML = items.map((it) => `<li data-id="${it.id}"><span class="thumb">${icon(it.m.path ? 'draw' : 'motion', 16)}</span><span class="where"><b>${esc(nameOf(it))}</b><span>${esc(motionTag(it.m))}</span></span><button class="ah-ibtn" data-rm="${it.id}" aria-label="Remove the motion from ${esc(nameOf(it))}" title="Remove">${icon('x', 12)}</button></li>`).join('');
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

  async function send() {
    if (!items.length || sending) return;
    sending = true;
    renderPal();
    renderCard();
    const dest = api.destination();
    const list = items.filter((i) => i.node.isConnected);
    try {
      const built: Array<{ facts: any; motion: Motion; it: Item }> = [];
      for (const it of list) {
        const stack = it.stack.length && it.stack[0]?.element?.isConnected !== false ? it.stack : api.stackFor(it.node);
        const b = await api.buildFacts(stack, it.idx).catch(() => null);
        if (!b) { api.toast('Could not read an animated element'); return; }
        built.push({ facts: b.facts, motion: clone(it.m), it });
      }
      if (!built.length) { api.toast('The animated elements are no longer on the page'); return; }
      const note = cardInput.value.trim();
      const prompt = formatMotionRequest(built.map(({ facts, motion }) => ({ facts, motion })), note);
      const f0 = built[0].facts;
      const first = built[0].it;
      const display = built.length === 1 ? `Animate ${nameOf(first)}` : `Animate ${built.length} elements`;
      stopAll();
      items = [];
      chosenId = null;
      drawMode = false;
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
          type: 'motion',
          instruction: note || (built.length === 1 ? `Animate ${nameOf(first)}: ${motionPhrase(built[0].motion).toLowerCase()}` : display),
          component: f0.component?.name || '',
          file: f0.element.source?.file || f0.component?.file || '',
          line: f0.element.source?.line ?? f0.component?.startLine,
          selector: f0.element.selector,
          hierarchy: f0.hierarchy,
          label: f0.element.label,
          display,
          motion: built.map(({ facts, motion }) => ({ on: facts.element.selector, ...motion })),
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
  /** Motion's keys while it's on: D draw, R play, Delete, ⌘Z / ⇧⌘Z, ⌘↵. True when it used the key. */
  function motionKey(e: KeyboardEvent): boolean {
    if (!isMotionOpen()) return false;
    const mod = e.metaKey || e.ctrlKey;
    const k = e.key.toLowerCase();
    const it = chosen();
    if (mod && k === 'z') { const did = e.shiftKey ? redo() : undo(); if (did) e.preventDefault(); return did; }
    if (mod && k === 'y' && !e.metaKey) { const did = redo(); if (did) e.preventDefault(); return did; }
    if (mod && e.key === 'Enter' && items.length) { e.preventDefault(); if (cardOpen) void send(); else openCard(); return true; }
    if (mod || e.altKey || !it) return false;
    if (k === 'd' && !e.shiftKey) { e.preventDefault(); setDrawMode(!drawMode); return true; }
    if (k === 'r' && !e.shiftKey) { e.preventDefault(); play(it); return true; }
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeItem(it); return true; }
    return false;
  }
  /** Esc, innermost first: drawing, the popover, the card, then the chosen element. */
  function motionEscape(): boolean {
    if (!isMotionOpen() && !cardOpen) return false;
    if (drawing) { drawing = null; renderLayer(); return true; }
    if (drawMode) { setDrawMode(false); return true; }
    if (popKind) { closePop(); changed(false); return true; }
    if (cardOpen) { closeCard(); return true; }
    if (chosenId !== null) { deselectMotion(); return true; }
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
      const out: Saved[] = items.filter((i) => i.node.isConnected).map((i) => ({ sel: buildCSSSelector(i.node), m: clone(i.m) }));
      if (out.length) sessionStorage.setItem(key(), JSON.stringify(out)); else sessionStorage.removeItem(key());
    } catch {}
  }
  async function restoreSaved() {
    let saved: Saved[] = [];
    try { saved = JSON.parse(sessionStorage.getItem(key()) || '[]'); } catch {}
    saved = Array.isArray(saved) ? saved.filter((s) => s && typeof s.sel === 'string' && s.m && EFFECTS[s.m.effect]) : [];
    if (!saved.length) return;
    const find = (sel: string): HTMLElement | null => { try { const el = document.querySelector(sel); return el instanceof HTMLElement && !el.closest('#agent-hover-root') ? el : null; } catch { return null; } };
    // The app renders after this script runs: wait (briefly) for the elements.
    for (let t = 0; t < 30 && !saved.every((s) => find(s.sel)); t++) await new Promise((r) => setTimeout(r, 150));
    for (const s of saved) {
      const node = find(s.sel);
      if (!node || items.some((i) => i.node === node)) continue;
      items.push({ id: seq++, node, stack: api.stackFor(node), idx: 0, m: { ...clone(DEFAULT_MOTION), ...s.m } });
    }
    if (!items.length) return;
    hinted = true;
    changed(false);
    const n = items.length;
    api.toast(`${n} animation${n === 1 ? '' : 's'} kept from before`, { action: 'Show', ms: 6000, onAction: () => { if (!isMotionOpen()) api.setMode('motion'); } });
  }
  void restoreSaved().catch(() => {}).finally(() => { restoring = false; persist(); });

  renderPal();
}
