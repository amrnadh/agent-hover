import { esc, placeBox, readPref } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import { prettyAgentName } from '../lib/task-status.js';
import { formatTalkRequest } from '../lib/prompt-format.js';
import { deleteToken, syncRefs } from '../lib/talk-text.js';
import type { OverlayApp } from '../app/context.js';

interface TalkItem { stack: any[]; index: number; name: string; file?: string }

/**
 * The card's states:
 * - consent: the first time only, before it listens, says where the audio goes;
 * - listen: hearing you; clicks add elements as [1], [2]…;
 * - review: the same card as an editable box, like Ask (also the whole card when the browser can't do speech);
 * - blocked: the microphone is blocked, with how to fix it.
 */
type Phase = 'consent' | 'listen' | 'review' | 'blocked';

/** A held key stops when it comes up; a quick tap keeps listening until the next tap or Esc. */
const HOLD_MS = 350;
const CONSENT_KEY = 'agent_hover_voice_ok';

/**
 * Talk & point (0.3): hold Space while Inspect is on, talk, and click what you mean while you say it. One card above
 * the dock goes from listening to an editable box when you let go; a label at the pointer says what a click will do.
 * Each click puts [n] into the sentence where you were, with a numbered badge on the element; Send makes one task.
 *
 * It uses the same mic and engine as Ask (features/voice.ts): click the mic in Ask and clicks on the page add
 * elements there too (the selection is [1]). Without speech recognition (Firefox) Space opens the card for typing,
 * and clicks add the numbers where the cursor is.
 *
 * Space never fights anything else: it types wherever you're typing, it's the page's own outside Inspect, and while
 * pointing it never presses a focused button or scrolls.
 */
export function setupTalk(app: OverlayApp) {
  const { shadow, state, api } = app;
  Object.assign(api, {
    isTalking, talkAdd, talkHover, openTalk, closeTalk, isTalkOpen: () => source === 'card', talkItemsFor, clearTalk, sendTalk, onInspectStart,
  });

  const card = shadow.getElementById('ah-talk') as HTMLElement;
  const layer = shadow.getElementById('ah-layer-talk') as HTMLElement;
  const compInput = shadow.getElementById('ah-comp-input') as HTMLTextAreaElement;
  const compRefs = shadow.getElementById('ah-comp-refs') as HTMLElement | null;
  const buddy = shadow.getElementById('ah-talk-buddy') as HTMLElement;
  const ghost = shadow.getElementById('ah-talk-ghost') as HTMLElement;
  const inspectBtn = shadow.getElementById('ah-d-inspect') as HTMLElement | null;

  /** Elements in the current talk: in the card, or in Ask while its mic listens. */
  let source: 'card' | 'composer' | null = null;
  let items: TalkItem[] = [];
  let phase: Phase | null = null;
  let holding = false;
  let downAt = 0;
  /** Listening hands-free (a tap, or the mic button): Space taps again to stop. */
  let latched = false;
  let sending = false;
  let startedAt = 0;
  let hovered: any = null;
  let hoverRect: { left: number; top: number; width: number; height: number } | null = null;
  const pointer = { x: window.innerWidth / 2, y: window.innerHeight / 2 };

  const input = () => card.querySelector('#ah-talk-input') as HTMLTextAreaElement | null;
  const q = <T extends HTMLElement>(sel: string) => card.querySelector(sel) as T | null;
  const field = (): HTMLTextAreaElement | null => (source === 'card' ? input() : source === 'composer' ? compInput : null);
  const voiceOn = () => !!api.voiceEnabled?.();

  // ---------- who gets clicks ----------

  /** Whether a click on the page adds an element to the talk instead of selecting it. */
  function isTalking(): boolean {
    if (source === 'card') return phase === 'listen' || phase === 'review';
    // Ask: only while its mic listens, or once elements were added that way.
    return !!api.isComposerOpen?.() && (api.voiceField?.() === compInput || (source === 'composer' && items.length > 0));
  }

  function sameItem(a: any, b: any): boolean {
    if (a === b) return true;
    if (!a || !b || a.isDomElement !== b.isDomElement) return false;
    if (a.isDomElement) return a.element === b.element;
    return a.name === b.name && !!a.fiber && (a.fiber === b.fiber || a.fiber === b.fiber?.alternate);
  }
  const indexOf = (item: any) => items.findIndex((t) => sameItem(t.stack[t.index], item));

  function newItem(stack: any[], index: number): TalkItem {
    const t: TalkItem = { stack, index, name: api.nameFor(stack[index]) };
    // Where it lives, for the chip (filled in when the source map answers).
    Promise.resolve(api.sourceFor?.(stack, index)).then((src: any) => {
      if (!src?.file) return;
      t.file = src.file.split('/').pop() + ':' + src.line;
      render();
    }).catch(() => {});
    return t;
  }

  function talkAdd(stack: any[], index: number) {
    const item = stack[index];
    if (!item) return;
    if (source !== 'card') {
      // In Ask: the selected element is [1].
      if (source !== 'composer') { source = 'composer'; items = []; }
      if (!items.length && state.selectedTarget) items.push(newItem(state.currentStack, state.currentStackIndex));
    }
    const at = indexOf(item);
    // In the card, clicking an element you already pointed at takes it out again.
    if (at >= 0 && source === 'card') { removeItem(at); return; }
    let n = at + 1;
    if (!n) {
      items.push(newItem(stack, index));
      n = items.length;
    }
    const f = field();
    if (f && !api.markVoice?.(n)) insertToken(f, `[${n}]`);
    render();
    drawHover();
  }

  /** Typing (no dictation): [n] goes where the cursor is, or at the end. */
  function insertToken(f: HTMLTextAreaElement, token: string) {
    const v = f.value;
    const focused = shadow.activeElement === f;
    const pos = focused ? f.selectionStart ?? v.length : v.length;
    const before = v.slice(0, pos).replace(/\s+$/, '');
    const after = v.slice(pos).replace(/^\s+/, '');
    f.value = [before, token, after].filter(Boolean).join(' ') + (after ? '' : ' ');
    const caret = (before ? before.length + 1 : 0) + token.length + 1;
    f.setSelectionRange?.(caret, caret);
    f.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function talkItemsFor(which: 'card' | 'composer'): TalkItem[] {
    return source === which ? items : [];
  }

  function clearTalk(which?: 'card' | 'composer') {
    if (which && source !== which) return;
    source = null;
    items = [];
    if (compRefs) { compRefs.hidden = true; compRefs.innerHTML = ''; }
    layer.innerHTML = '';
    ghost.hidden = true;
  }

  // ---------- the card ----------

  const closeBtn = `<button class="ah-ibtn close" data-act="close" aria-label="Close" title="Close (Esc)">${icon('x', 14)}</button>`;
  function renderCard() {
    card.innerHTML = `
      <div class="tk-top" data-ph="listen"><span class="ah-gl rec" aria-hidden="true"></span><b>Listening</b><span class="ah-meter" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="t" id="ah-talk-time">0:00</span><span class="grow"></span>${closeBtn}</div>
      <div class="tk-top" data-ph="review"><span class="kind" id="ah-talk-kind"></span><span class="grow"></span>${closeBtn}</div>
      <div class="tk-top" data-ph="consent">${icon('mic', 15)}<b>Talk while you point</b><span class="grow"></span>${closeBtn}</div>
      <div class="tk-top" data-ph="blocked"><span class="ah-gl bad" aria-hidden="true">${icon('alert', 12)}</span><b>The microphone is blocked</b><span class="grow"></span>${closeBtn}</div>
      <p class="tk-msg" data-ph="consent">Your browser turns speech into text. Chrome and Edge send the audio to Google or Microsoft for this, Safari to Apple. Agent Hover never receives or stores audio.</p>
      <p class="tk-msg" data-ph="blocked">Allow it from the icon at the left of the address bar, then hold Space again. You can also type and click instead.</p>
      <div class="tk-live" id="ah-talk-live" data-ph="listen" aria-live="polite"></div>
      <div class="tk-field" data-ph="review"><div class="tk-hl" aria-hidden="true"></div><textarea id="ah-talk-input" rows="1" spellcheck="false" aria-label="What should change"></textarea></div>
      <ol class="ah-refs" id="ah-talk-refs" data-ph="listen review" aria-label="Elements you pointed at"></ol>
      <div class="tk-foot" data-ph="listen"><span id="ah-talk-howstop"></span><span>Click to point</span><span class="grow"></span><span><kbd>Esc</kbd> stop</span></div>
      <div class="tk-acts" data-ph="consent"><span class="grow"></span><button class="ah-tbtn" data-act="close">Not now</button><button class="ah-tbtn primary" data-act="consent">Use voice</button></div>
      <div class="tk-acts" data-ph="blocked"><span class="grow"></span><button class="ah-tbtn outline" data-act="type">Type instead</button></div>
      <div class="tk-bar" data-ph="review"><span class="tk-dest" id="ah-talk-dest"></span><span class="grow"></span><button class="ah-ibtn mic" data-act="mic" title="Keep talking (hold Space)" aria-label="Keep talking">${icon('mic')}</button><button class="send" data-act="send">${icon('arrow-up', 16)}</button></div>
      <div class="tk-hint" id="ah-talk-hint" data-ph="review"></div>`;
    const ta = input()!;
    ta.oninput = onInput;
    ta.onkeydown = onFieldKey;
    ta.onscroll = () => { const hl = q('.tk-hl'); if (hl) hl.scrollTop = ta.scrollTop; };
  }

  function setPhase(p: Phase) {
    phase = p;
    card.dataset.phase = p;
    card.querySelectorAll<HTMLElement>('[data-ph]').forEach((el) => { el.hidden = !el.dataset.ph!.split(' ').includes(p); });
    if (card.hidden) {
      // A toast from before (the Space hint) would sit on the card: it has done its job.
      const t = shadow.getElementById('ah-toast');
      if (t) t.hidden = true;
    }
    card.hidden = false;
    inspectBtn?.classList.toggle('talking', p === 'listen');
    if (p === 'listen') startedAt = Date.now();
    render();
    drawHover();
  }

  /** Opens the card (Space, or Undo after closing). The selected element, if any, becomes [1]. */
  function openTalk() {
    if (source === 'card') return;
    const sel = state.selectedTarget ? newItem(state.currentStack, state.currentStackIndex) : null;
    api.closeComposer?.();
    api.placeEscape?.();
    api.closeCommentCard?.();
    api.closeTaskCard?.();
    api.deselect?.();
    clearTalk();
    source = 'card';
    items = sel ? [sel] : [];
    latched = false;
    renderCard();
    input()!.value = sel ? '[1] ' : '';
    if (state.mode !== 'inspect') api.setMode('inspect');
  }

  /** Close the card. A draft closed by Esc or × comes back with Undo in the toast. */
  function closeTalk(opts: { undo?: boolean } = {}) {
    if (source !== 'card') return;
    const ta = input();
    const text = ta?.value || '';
    const saved = opts.undo !== false && (phase === 'listen' || phase === 'review') && (text.trim() || items.length) ? { text, items: items.slice() } : null;
    const wasVoice = !!ta && api.voiceField?.() === ta;
    phase = null;
    if (wasVoice) api.stopVoice?.();
    card.hidden = true;
    delete card.dataset.phase;
    buddy.hidden = true;
    inspectBtn?.classList.remove('talking');
    clearTalk('card');
    api.requestLayout();
    if (saved) {
      api.toast('Draft closed', {
        action: 'Undo',
        onAction: () => {
          openTalk();
          items = saved.items;
          input()!.value = saved.text;
          setPhase('review');
          focusField();
        },
      });
    }
  }

  /** Start listening into the card. `fromKey`: Space is held; otherwise (the mic button) it's hands-free. */
  function listen(fromKey: boolean) {
    const ta = input();
    if (!ta) return;
    latched = !fromKey;
    setPhase('listen');
    renderLive();
    api.startVoice?.(ta, q('[data-act=mic]'), { focus: false }).then((ok: boolean) => {
      if (!ok && phase === 'listen' && source === 'card') toReview();
    });
  }

  function toReview() {
    if (source !== 'card') return;
    holding = false;
    setPhase('review');
    syncTokens();
    render();
    focusField();
  }

  function focusField() {
    const ta = input();
    if (!ta) return;
    fit();
    ta.focus();
    const end = ta.value.length;
    ta.setSelectionRange(end, end);
  }

  // Dictation ended (let go, a tap, Esc, or the browser stopped): the card becomes the editable box, right there.
  shadow.addEventListener('ah-voice-ended', () => {
    if (source === 'card' && phase === 'listen') toReview();
  });
  // The card shows microphone problems itself.
  shadow.addEventListener('ah-voice-error', (e) => {
    const { error, field: f } = (e as CustomEvent).detail || {};
    if (source !== 'card' || f !== input()) return;
    if (error === 'not-allowed' || error === 'service-not-allowed') { e.preventDefault(); holding = false; setPhase('blocked'); }
    else if (error === 'no-speech') { e.preventDefault(); api.toast('Didn’t catch that. Hold Space and speak again', { ms: 2600 }); }
  });

  // ---------- what the card shows ----------

  const chips = (t: string) => esc(t).replace(/\[(\d+)\]/g, '<span class="ah-chip">$1</span>');

  /** The sentence while listening, with the numbers as chips. */
  function renderLive() {
    const live = q('#ah-talk-live');
    const ta = input();
    if (!live || !ta) return;
    const text = ta.value.trim();
    live.innerHTML = (text ? chips(text) : '<span class="ph">Say what should change, and click what you mean</span>') + '<span class="caret"></span>';
    const how = q('#ah-talk-howstop');
    if (how) how.innerHTML = latched ? '<kbd>Space</kbd> tap to stop' : 'Let go of <kbd>Space</kbd> to review';
  }

  /** The editable box: the numbers drawn as chips behind the text (the brackets stay, so the caret lines up). */
  function renderField() {
    const ta = input();
    const hl = q('.tk-hl');
    if (!ta || !hl) return;
    hl.innerHTML = esc(ta.value).replace(/\[(\d+)\]/g, '<mark><i>[</i>$1<i>]</i></mark>') + '​';
    hl.scrollTop = ta.scrollTop;
    fit();
  }
  function fit() {
    const ta = input();
    if (!ta || phase !== 'review') return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 200) + 'px';
  }

  /** The element list (card or Ask), the card's labels, the badges on the page. */
  function render() {
    const rows = items.map((t, i) => `<li class="ah-ref"><span class="ah-chip">${i + 1}</span><b>${esc(t.name)}</b>${t.file ? `<span class="f">${esc(t.file)}</span>` : ''}<button class="ah-ibtn" data-remove="${i}" aria-label="Remove ${esc(t.name)}" title="Remove">${icon('x', 12)}</button></li>`).join('');
    if (source === 'card') {
      const list = q('#ah-talk-refs');
      if (list) { list.innerHTML = rows; if (phase === 'listen' || phase === 'review') list.hidden = !items.length; }
      const n = items.length;
      const kind = q('#ah-talk-kind');
      if (kind) kind.textContent = `${voiceOn() ? 'Talk' : 'Type'} & point${n ? ` · ${n} element${n === 1 ? '' : 's'}` : ''}`;
      const d = api.destination();
      const dest = q('#ah-talk-dest');
      if (dest) dest.innerHTML = `<span class="ah-dot${d.kind === 'agent' ? ' ok' : ''}"></span>${esc(d.kind === 'agent' ? prettyAgentName(d.client) : 'Copy prompt')}`;
      const send = q<HTMLButtonElement>('[data-act=send]');
      if (send) {
        const label = d.kind === 'agent' ? `Send to ${prettyAgentName(d.client)}` : 'Copy prompt';
        send.title = `${label} (⌘↵)`;
        send.setAttribute('aria-label', label);
        send.disabled = sending || !n || !(input()?.value.trim());
      }
      const mic = q('[data-act=mic]');
      if (mic) mic.hidden = !voiceOn();
      const hint = q('#ah-talk-hint');
      if (hint) hint.innerHTML = voiceOn()
        ? '<span>Hold <kbd>Space</kbd> to add more</span><span>Click to point</span><span><kbd>⌘↵</kbd> sends</span>'
        : '<span>Click things to add them</span><span><kbd>⌘↵</kbd> sends</span>';
      const ta = input();
      if (ta) ta.placeholder = voiceOn() ? 'Say or type what should change' : 'Type, and click what you mean';
      if (phase === 'listen') renderLive();
      if (phase === 'review') renderField();
    }
    if (compRefs) {
      const show = source === 'composer' && items.length > 1;
      compRefs.hidden = !show;
      compRefs.innerHTML = show ? `<ol class="ah-refs">${rows}</ol>` : '';
    }
    api.requestLayout();
  }

  function renderMarks() {
    layer.innerHTML = '';
    if (!source || !items.length || (source === 'composer' && items.length < 2)) return;
    items.forEach((t, i) => {
      const r = api.rectOf(t.stack[t.index]);
      if (!r || (r.width === 0 && r.height === 0)) return;
      const o = document.createElement('div');
      o.className = 'ah-batch-outline';
      placeBox(o, r, 1);
      layer.appendChild(o);
      const n = document.createElement('div');
      n.className = 'ah-batch-num';
      n.textContent = String(i + 1);
      n.style.left = r.left - 9 + 'px';
      n.style.top = r.top - 9 + 'px';
      layer.appendChild(n);
    });
  }

  /**
   * Above the dock, centred on it, and it stays there for the whole talk (it grows upwards). Below a dock at the top;
   * beside a vertical one.
   */
  function position() {
    if (card.hidden) return;
    const dock = shadow.getElementById('ah-dock');
    const d = dock && !dock.hidden ? dock.getBoundingClientRect() : null;
    const ins = api.insets();
    const W = window.innerWidth, H = window.innerHeight;
    const w = card.offsetWidth, h = card.offsetHeight;
    let left: number;
    let top: number | null = null;
    let bottom: number | null = null;
    if (!d) { left = (W - ins.right - w) / 2; bottom = 24; }
    else if (dock!.classList.contains('vertical')) {
      left = d.left > W / 2 ? d.left - w - 12 : d.right + 12;
      top = Math.max(12, Math.min(d.bottom - h, H - ins.bottom - h - 12));
    } else {
      left = d.left + d.width / 2 - w / 2;
      if (d.top > H / 2) bottom = H - d.top + 12;
      else top = d.bottom + 12;
    }
    left = Math.max(12, Math.min(left, W - ins.right - w - 12));
    card.style.left = Math.round(left) + 'px';
    card.style.top = top == null ? 'auto' : Math.round(top) + 'px';
    card.style.bottom = bottom == null ? 'auto' : Math.round(bottom) + 'px';
  }

  // ---------- at the pointer: what a click will do ----------

  /** The selector reports what's under the pointer while you talk. */
  function talkHover(item: any | null, r?: { left: number; top: number; width: number; height: number } | null) {
    hovered = item;
    hoverRect = item && r ? r : null;
    drawHover();
  }
  function drawHover() {
    const pointing = source === 'card' && (phase === 'listen' || phase === 'review');
    const at = hovered ? indexOf(hovered) : -1;
    // The number it would get, on the element itself.
    if (pointing && hoverRect && at < 0) {
      ghost.textContent = String(items.length + 1);
      ghost.style.left = hoverRect.left - 9 + 'px';
      ghost.style.top = hoverRect.top - 9 + 'px';
      ghost.hidden = false;
    } else ghost.hidden = true;
    if (source === 'card' && phase === 'listen') {
      buddy.innerHTML = `<span class="ah-rec"></span>${hovered ? (at >= 0 ? `Click to remove ${at + 1}` : `Click to add ${items.length + 1}`) : 'Listening'}`;
      buddy.hidden = false;
      moveBuddy();
    } else buddy.hidden = true;
  }
  function moveBuddy() {
    if (buddy.hidden) return;
    const w = buddy.offsetWidth, h = buddy.offsetHeight;
    let left = pointer.x + 16, top = pointer.y + 20;
    if (left + w > window.innerWidth - 8) left = pointer.x - w - 12;
    if (top + h > window.innerHeight - 8) top = pointer.y - h - 12;
    buddy.style.left = Math.max(8, left) + 'px';
    buddy.style.top = Math.max(8, top) + 'px';
  }
  window.addEventListener('pointermove', (e) => { pointer.x = e.clientX; pointer.y = e.clientY; moveBuddy(); }, true);

  setInterval(() => {
    if (phase !== 'listen' || source !== 'card') return;
    const s = Math.floor((Date.now() - startedAt) / 1000);
    const t = q('#ah-talk-time');
    if (t) t.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  }, 500);

  /** The first time Inspect comes on in a session, say how to talk while pointing. */
  function onInspectStart() {
    try { if (sessionStorage.getItem('agent-hover-space-hint')) return; sessionStorage.setItem('agent-hover-space-hint', '1'); } catch { /* storage blocked: say it anyway */ }
    api.toast(voiceOn() ? 'Click to select · hold Space to talk while you point' : 'Click to select · hold Space to point at several things and type', { ms: 3200 });
  }
  api.onLayout(() => { renderMarks(); position(); });

  // ---------- editing ----------

  let hearTimer: ReturnType<typeof setTimeout> | null = null;
  function onInput() {
    const ta = input()!;
    ta.classList.remove('invalid');
    if (phase === 'listen') {
      // The level bars move while words arrive.
      card.classList.add('hearing');
      if (hearTimer) clearTimeout(hearTimer);
      hearTimer = setTimeout(() => card.classList.remove('hearing'), 900);
      renderLive();
      api.requestLayout();
      return;
    }
    syncTokens();
    render();
  }

  /** A deleted [n] takes its element with it; the rest renumber. */
  function syncTokens() {
    const ta = input();
    if (!ta || api.voiceField?.() === ta) return;
    const { text, keep } = syncRefs(ta.value, items.length);
    if (keep.length === items.length) return;
    const caret = ta.selectionStart;
    items = keep.map((i) => items[i]);
    ta.value = text;
    ta.setSelectionRange(Math.min(caret, text.length), Math.min(caret, text.length));
  }

  /** In the box: ⌘↵ sends, Backspace/Delete take a whole [n], and holding Space keeps talking (a tap types a space). */
  let spaceAt: { value: string; start: number; end: number; at: number } | null = null;
  function onFieldKey(e: KeyboardEvent) {
    const ta = e.target as HTMLTextAreaElement;
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); return; }
    if ((e.key === 'Backspace' || e.key === 'Delete') && !e.metaKey && !e.altKey) {
      const r = deleteToken(ta.value, ta.selectionStart, ta.selectionEnd, e.key === 'Backspace');
      if (r) {
        e.preventDefault();
        ta.value = r.text;
        ta.setSelectionRange(r.caret, r.caret);
        onInput();
      }
      return;
    }
    if (e.key === ' ' && phase === 'review' && voiceOn() && !e.metaKey && !e.ctrlKey && !e.altKey) {
      if (!e.repeat) { spaceAt = { value: ta.value, start: ta.selectionStart, end: ta.selectionEnd, at: Date.now() }; return; }
      // Key repeat: it's a hold. Take back the spaces it typed and listen; what you say goes at the end.
      e.preventDefault();
      e.stopPropagation();
      if (holding || !spaceAt) return;
      ta.value = spaceAt.value;
      holding = true;
      downAt = spaceAt.at;
      spaceAt = null;
      listen(true);
    }
  }

  /** Removing [2] renumbers the rest, in the list and in the sentence. */
  function removeItem(i: number) {
    items.splice(i, 1);
    const f = field();
    // While dictating, the sentence is rebuilt from what was heard: take the marker out there.
    if (f && !(api.voiceField?.() === f && api.unmarkVoice?.(i + 1))) {
      f.value = f.value
        .replace(/\[(\d+)\]/g, (m, d) => { const n = Number(d); return n === i + 1 ? '' : n > i + 1 ? `[${n - 1}]` : m; })
        .replace(/\s{2,}/g, ' ')
        .trim();
      f.dispatchEvent(new Event('input', { bubbles: true }));
    }
    render();
    drawHover();
  }

  const onListClick = (e: Event) => {
    const rm = (e.target as Element).closest('[data-remove]') as HTMLElement | null;
    if (rm) { e.stopPropagation(); removeItem(Number(rm.dataset.remove)); return true; }
    return false;
  };
  compRefs?.addEventListener('click', onListClick);
  card.addEventListener('click', (e) => {
    if (onListClick(e)) return;
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const act = b.dataset.act;
    if (act === 'close') closeTalk();
    if (act === 'send') send();
    if (act === 'mic') listen(false);
    if (act === 'type') { setPhase('review'); focusField(); }
    if (act === 'consent') {
      api.giveVoiceConsent?.();
      closeTalk({ undo: false });
      api.toast('Voice is on. Hold Space to talk while you point', { ms: 3000 });
    }
  });

  // ---------- send ----------

  async function sendTalk(text: string, dest: { kind: 'agent' | 'copy'; client?: string }, list: TalkItem[]) {
    const entries: Array<{ facts: any }> = [];
    for (const t of list) {
      const built = await api.buildFacts(t.stack, t.index);
      if (built) entries.push({ facts: built.facts });
    }
    if (!entries.length) { api.toast('Those elements are no longer on the page'); return null; }
    const prompt = formatTalkRequest(text, entries);
    const first = entries[0].facts;
    const count = `${entries.length} element${entries.length === 1 ? '' : 's'}`;
    const result = await api.dispatchToAgent(
      prompt,
      {
        type: 'pinned-stack',
        instruction: text,
        goal: text,
        component: first.component?.name,
        file: first.element.source?.file || first.component?.file,
        line: first.element.source?.line ?? first.component?.startLine,
        selector: first.element.selector,
        label: `${entries.length} elements`,
        display: `Talk & point · ${entries.length} elements`,
        pins: entries.map((e) => ({ component: e.facts.component?.name || e.facts.element.label, file: e.facts.component?.file || '', role: 'TARGET' })),
        ...(dest.client ? { assignee: dest.client } : {}),
      },
      { quiet: true, destination: dest.kind },
    );
    if (result.task) {
      api.trackTask(result.task, list[0].stack[list[0].index]?.element);
      const who = dest.client ? prettyAgentName(dest.client) : null;
      api.toast(who ? `Sent to ${who} · ${count}` : `Queued · no agent connected${result.copied ? ' · also copied' : ''}`, { action: 'View', onAction: () => api.openTaskCard(result.task.id) });
    } else {
      api.toast(result.copied ? `Copied ${count} as one prompt` : 'Clipboard blocked by the browser');
    }
    return result;
  }

  async function send() {
    const f = field();
    if (!f || sending || source !== 'card') return;
    if (api.voiceField?.() === f) api.stopVoice?.();
    syncTokens();
    const text = f.value.trim();
    if (!text) { f.classList.add('invalid'); f.focus(); return; }
    if (!items.length) { api.toast('Click the elements you mean first: they become [1], [2]…'); return; }
    sending = true;
    render();
    try {
      const result = await sendTalk(text, api.destination(), items);
      if (result) closeTalk({ undo: false });
    } finally {
      sending = false;
      render();
    }
  }

  // ---------- Space (and V): hold to talk, tap to keep listening ----------

  function typingIn(): boolean {
    let el = document.activeElement as HTMLElement | null;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement as HTMLElement;
    return !!el && (el.matches('input, textarea, select') || el.isContentEditable);
  }
  const inUse = () => state.mode === 'inspect' || source === 'card';
  const isTalkKey = (e: KeyboardEvent) => e.key === ' ' || e.key === 'v' || e.key === 'V';
  /** The key went down as a talk key, so its keyup is ours too (a focused button would act on it). */
  let ownKey = false;

  window.addEventListener('keydown', (e) => {
    if (!isTalkKey(e)) return;
    if (holding) { e.preventDefault(); e.stopPropagation(); return; } // key repeat while held
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || typingIn() || !inUse()) return;
    // Pointing: Space never presses a focused button and never scrolls the page (buttons act on keyup: see below).
    e.preventDefault();
    e.stopPropagation();
    ownKey = true;
    if (source === 'card' && phase === 'listen') { api.stopVoice?.(); return; } // a tap while listening stops
    if (source === 'card' && (phase === 'consent' || phase === 'blocked')) return;
    holding = true;
    downAt = Date.now();
    const resume = source === 'card' && phase === 'review';
    if (!resume) openTalk();
    if (!voiceOn()) { holding = false; setPhase('review'); focusField(); return; }
    let agreed = false;
    try { agreed = readPref(CONSENT_KEY, '') === 'yes'; } catch { /* storage blocked */ }
    if (agreed) { listen(true); return; }
    // The first time: ask before listening, so the question never lands mid-sentence.
    Promise.resolve(api.voiceNeedsConsent?.()).then((need: boolean) => {
      if (source !== 'card') return;
      if (need) { holding = false; setPhase('consent'); }
      else if (holding) listen(true);
      else listen(false);
    });
  }, true);

  function release() {
    if (!holding) return;
    holding = false;
    if (source !== 'card' || phase !== 'listen') return;
    // Held: stop when the key comes up. Tapped: keep listening until the next tap or Esc.
    if (Date.now() - downAt >= HOLD_MS) api.stopVoice?.();
    else { latched = true; renderLive(); }
  }
  window.addEventListener('keyup', (e) => {
    if (!isTalkKey(e) || !(holding || ownKey)) return;
    e.preventDefault();
    e.stopPropagation();
    ownKey = false;
    release();
  }, true);
  // Switching window or tab mid-hold counts as letting go.
  window.addEventListener('blur', () => { if (holding) { downAt = 0; release(); } });

  // Ask's elements go once Ask closes.
  api.onSelectionChange?.((changed: boolean) => { if (changed && source === 'composer') clearTalk('composer'); });
}
