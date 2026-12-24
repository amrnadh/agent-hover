import { LISTEN_PHRASE } from '../lib/agents.js';
import { esc } from '../lib/ui.js';

/** What to type (or say) in an agent so it starts listening, with a Copy button. */
export function listenRow(command?: string): string {
  const text = command || LISTEN_PHRASE;
  return `<div class="ah-type"><code>${esc(text)}</code><button class="ah-tbtn quiet" data-listen="${esc(text)}">Copy</button></div>`;
}

export async function copyListen(api: any, button: HTMLElement) {
  const ok = await api.copyText(button.dataset.listen);
  if (ok) button.textContent = 'Copied';
  else api.toast('Clipboard blocked by the browser');
}
