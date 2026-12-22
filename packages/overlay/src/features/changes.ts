import { byDock, esc } from '../lib/ui.js';
import { icon } from '../lib/icon.js';
import { prettyAgentName } from '../lib/task-status.js';
import { formatChangesRequest } from '../lib/prompt-format.js';
import type { OverlayApp } from '../app/context.js';

/**
 * What Place and Animate made, sent together: the dock row (Play, Send with a count, Playing and Stop) and one send
 * card listing every placed image and every animated element. One task carries both.
 * See docs/design/motion-place-simple.html.
 */
export interface ChangeRow { key: string; thumb: string; title: string; sub: string }

export function setupChanges(app: OverlayApp) {
  const { shadow, api } = app;
  Object.assign(api, { renderChanges, openSend, closeSend, isSendOpen: () => open, sendEscape, sendChanges: () => void send() });

  const $ = (id: string) => shadow.getElementById(id) as HTMLElement;
  const row = $('ah-d-changes');
  const card = $('ah-send-card');
  let open = false;
  let sending = false;

  const placed = (): number => api.placeCount?.() || 0;
  const moving = (): number => api.motionSendCount?.() || 0;
  const count = () => placed() + moving();
  const refreshSheets = () => { api.placeRender?.(); api.motionRender?.(); };

  // ---------- the dock row ----------
  function renderChanges() {
    const playing = !!api.motionPlaying?.();
    const n = count();
    row.hidden = !n && !playing;
    if (row.hidden) { row.innerHTML = ''; api.renderDock?.(); renderCard(); return; }
    const label = api.destination().kind === 'agent' ? 'Send' : 'Copy';
    row.innerHTML = playing
      ? `<span class="ah-mplaying"><i></i>Playing</span><button class="ah-tbtn" data-a="stop" data-tip="Stop" data-key="R">${icon('stop', 12)}<span class="lbl">Stop</span></button>`
      : (api.motionAny?.() ? `<button class="ah-tbtn" data-a="play" data-tip="Play it as the page would" data-key="R">${icon('play', 12)}<span class="lbl">Play</span></button>` : '')
        + `<button class="ah-tbtn primary send" data-a="send" data-tip="${label} to your agent" data-key="⌘↵" ${sending ? 'disabled' : ''}><span class="lbl">${label}</span><span class="c">${n}</span></button>`;
    api.renderDock?.();
    renderCard();
  }
  row.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    const a = b.dataset.a;
    if (a === 'play') api.motionPlay?.();
    else if (a === 'stop') api.motionStop?.();
    else if (a === 'send') { if (open) void send(); else openSend(); }
  });

  // ---------- the send card ----------
  card.innerHTML = `<div class="ctx"><span class="kind" id="ah-send-kind"></span><span class="grow"></span><button class="ah-ibtn close" data-a="close" title="Close (Esc)" aria-label="Close">${icon('x', 14)}</button></div>
    <textarea id="ah-send-input" rows="1" aria-label="A note for the agent" placeholder="Anything the agent should know? (optional)"></textarea>
    <ol class="ah-prows" id="ah-send-rows"></ol>
    <div class="bar"><span class="ah-dest-tag" id="ah-send-dest"></span><span class="grow"></span><button class="ah-ibtn mic" id="ah-send-mic" title="Speak instead of typing" aria-label="Speak instead of typing" aria-pressed="false" hidden>${icon('mic')}</button><button class="send" data-a="send" title="Send (⌘↵)" aria-label="Send">${icon('arrow-up', 16)}</button></div>
    <div class="hint"><span><kbd>⌘↵</kbd> sends</span></div>`;
  const input = card.querySelector('#ah-send-input') as HTMLTextAreaElement;
  const rows = card.querySelector('#ah-send-rows') as HTMLElement;
  let voiceOn = false;

  function openSend() {
    if (!count()) return;
    api.motionStop?.();
    api.placeLetGo?.();
    if (!voiceOn && api.attachVoice) { api.attachVoice(input, card.querySelector('#ah-send-mic') as HTMLElement); voiceOn = true; }
    open = true;
    refreshSheets();
    renderCard();
    input.focus();
  }
  function closeSend() {
    if (!open) return;
    open = false;
    card.hidden = true;
    api.stopVoice?.();
    api.placeToast?.();
    refreshSheets();
  }
  function sendEscape(): boolean {
    if (!open) return false;
    closeSend();
    return true;
  }
  function kindLine(p: number, m: number) {
    return [p && `Place ${p} ${p === 1 ? 'image' : 'images'}`, m && `${p ? 'animate' : 'Animate'} ${m} ${m === 1 ? 'element' : 'elements'}`].filter(Boolean).join(', ');
  }
  function renderCard() {
    if (!open) return;
    const list: ChangeRow[] = [...(api.placeRows?.() || []), ...(api.motionRows?.() || [])];
    if (!list.length) { closeSend(); return; }
    (card.querySelector('#ah-send-kind') as HTMLElement).textContent = kindLine(placed(), moving());
    const d = api.destination();
    (card.querySelector('#ah-send-dest') as HTMLElement).innerHTML = `<span class="ah-dot${d.kind === 'agent' ? ' ok' : ''}"></span>${esc(d.kind === 'agent' ? prettyAgentName(d.client) : 'Copy prompt')}`;
    rows.innerHTML = list.map((r) => `<li data-key="${esc(r.key)}">${r.thumb}<span class="where"><b>${esc(r.title)}</b><span>${esc(r.sub)}</span></span><button class="ah-ibtn" data-rm="${esc(r.key)}" aria-label="Take out ${esc(r.title)}" title="Take out">${icon('x', 12)}</button></li>`).join('');
    (card.querySelector('.send') as HTMLButtonElement).disabled = sending;
    card.hidden = false;
    byDock(card, $('ah-dock'), api.insets());
    api.placeToast?.();
  }
  card.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('button') as HTMLButtonElement | null;
    if (!b || b.disabled) return;
    if (b.dataset.rm) {
      const [kind, id] = b.dataset.rm.split(':');
      if (kind === 'place') api.placeRemove?.(+id);
      else api.motionRemove?.(+id);
      return;
    }
    if (b.dataset.a === 'close') closeSend();
    if (b.dataset.a === 'send') void send();
  });
  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(input.scrollHeight, 200) + 'px'; });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void send(); } });

  // ---------- send ----------
  async function send() {
    if (!count() || sending) return;
    sending = true;
    renderChanges();
    const dest = api.destination();
    try {
      // Each part reads the page as it is now; false: it couldn't (it said why).
      const place = placed() ? await api.placeBuild() : null;
      if (place === false) return;
      const motion = moving() ? await api.motionBuild() : null;
      if (motion === false) return;
      if (!place && !motion) return;
      const note = [input.value.trim(), ...(place?.notes || [])].filter(Boolean).join('\n');
      const prompt = formatChangesRequest(place?.placements || [], motion?.built || [], note);
      const f0 = (place?.placements[0] || motion!.built[0]).facts;
      const display = place && motion ? `${place.display} · ${motion.display.replace(/^Animate/, 'animate')}` : (place || motion)!.display;
      const anchor: Element | null = place ? place.anchor : motion!.first;
      const p = place?.count || 0, m = motion?.built.length || 0;
      // What was sent leaves the page, so it never shows twice; there's nothing left to undo.
      if (place) api.placeSent(place);
      api.motionSent?.(!!motion);
      input.value = '';
      input.style.height = '';
      closeSend();
      renderChanges();
      const result = await api.dispatchToAgent(
        prompt,
        {
          type: place ? 'place' : 'motion',
          instruction: note || (place && !motion ? place.instruction : motion && !place ? motion.instruction : display),
          component: f0.component?.name || '',
          file: f0.element.source?.file || f0.component?.file || '',
          line: f0.element.source?.line ?? f0.component?.startLine,
          selector: f0.element.selector,
          hierarchy: f0.hierarchy,
          label: f0.element.label,
          display,
          ...(place ? { place: place.payload } : {}),
          ...(motion ? { motion: motion.payload } : {}),
          ...(dest.client ? { assignee: dest.client } : {}),
        },
        { quiet: true, destination: dest.kind },
      );
      if (result.task) {
        if (place?.shot) api.setTaskShot?.(result.task.id, { before: place.shot.url, beforeSize: { w: place.shot.w, h: place.shot.h }, labels: ['Mock', 'Built'], scope: 'self' });
        api.trackTask(result.task, anchor);
        const who = dest.client ? prettyAgentName(dest.client) : null;
        const what = [p && `${p} ${place!.kind}${p === 1 ? '' : 's'}`, m && `${m} animation${m === 1 ? '' : 's'}`].filter(Boolean).join(', ');
        api.toast(who ? `Sent to ${who} · ${what}` : `Queued · no agent connected${result.copied ? ' · also copied' : ''}`, { action: 'View', onAction: () => api.openTaskCard(result.task.id) });
      } else {
        api.toast(result.copied ? 'Prompt copied · paste it into any AI tool' : 'Clipboard blocked by the browser');
      }
    } finally {
      sending = false;
      renderChanges();
    }
  }

  api.onLayout(() => { if (open) byDock(card, $('ah-dock'), api.insets()); });
  renderChanges();
}
