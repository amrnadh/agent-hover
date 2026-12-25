import { esc, writePref } from '../../lib/ui.js';
import { icon } from '../../lib/icon.js';
import { prettyAgentName } from '../../lib/task-status.js';
import { AGENT_SETUPS, EDITORS, listenCommand } from '../../lib/agents.js';
import type { OverlayApp } from '../../app/context.js';

declare const __AH_VERSION__: string;

/** The plugin pulls in core and the overlay; the MCP server runs through npx and stays current on its own. The
 * bridge sends the command for this project's package manager; this is for older bridges. */
const UPDATE_CMD = 'npm i -D @agent-hover/vite@latest';

/** Settings view (gear): agents, what Send does, appearance, editor, keyboard, about. */
export function setupSettingsPanel(app: OverlayApp) {
  const { port, state, api } = app;
  let agentTab = 'claude';
  /** Whether the setup steps are unfolded: open while no agent is connected, or after you open them. */
  let setupOpen: boolean | null = null;
  const version = typeof __AH_VERSION__ !== 'undefined' ? __AH_VERSION__ : '';
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const mod = isMac ? '⌘' : 'Ctrl';
  try { state.delivery = localStorage.getItem('agent-hover-delivery') || 'auto'; } catch { state.delivery = 'auto'; }

  const seg = (name: string, options: Array<[string, string]>, current: string) =>
    `<div class="ah-seg" role="radiogroup" data-seg="${name}">${options.map(([v, l]) => `<button data-v="${v}" aria-pressed="${v === current}">${esc(l)}</button>`).join('')}</div>`;

  api.registerPanel('settings', {
    render(body: HTMLElement) {
      const agents = state.connectedAgents || [];
      const setup = AGENT_SETUPS.find((a) => a.id === agentTab) || AGENT_SETUPS[0];
      // Open while nothing is connected, or when you came to connect another ('connect').
      const showSetup = setupOpen ?? (!agents.length || state.side.settingsFocus === 'connect');
      const init = `npx agent-hover init --agent ${setup.id}`;
      const listenLine = setup.listen
        ? `Run <span class="ah-code">${esc(setup.listen)}</span> in ${esc(setup.title)}. <span class="ah-code">${esc(setup.listen)}-status</span> shows what is waiting.`
        : `Tell ${esc(setup.title)} <b>“Listen for agent-hover tasks”</b>.`;
      body.innerHTML = `
        <div class="ah-ident" style="grid-auto-flow:column;justify-content:start;align-items:center;gap:8px">
          <button class="ah-ibtn" data-act="back" aria-label="Back">${icon('back')}</button><div class="name" style="font-family:var(--ui-font)">Settings</div>
        </div>
        <section class="ah-set" id="ah-set-agents"><h4>Agents</h4>
          ${agents.length
            ? agents.map((a: any) => {
                const command = listenCommand(a);
                const how = a.listening ? 'listening' : command ? `<span class="ah-code">${esc(command)}</span> to listen` : 'connected';
                return `<div class="ah-agent"><span class="ah-dot ${a.listening === false ? 'warn' : 'ok'}"></span>${esc(prettyAgentName(a.client))}${a.sessions > 1 ? `<span class="ah-muted">· ${a.sessions} sessions</span>` : ''}<span class="ah-muted end">${how}</span></div>`;
              }).join('')
            : `<p>${state.isBridgeConnected ? 'No agent connected yet.' : 'The dev server is offline.'} Ask and Comment still work: prompts go to your clipboard.</p>`}
          <details class="ah-sec ah-setup" ${showSetup ? 'open' : ''}><summary>${icon('chev-right', 12)}<span class="chev-label">${agents.length ? 'Connect another agent' : 'Connect an agent'}</span></summary>
          <div class="ah-chips" data-agents>${AGENT_SETUPS.map((a) => `<button data-agent="${a.id}" aria-pressed="${a.id === setup.id}">${esc(a.title)}</button>`).join('')}</div>
          <ol class="ah-steps">
            <li><b>Set it up</b> in your project folder:<pre class="ah-snippet" tabindex="0">${esc(init)}</pre><div class="ah-actions"><button class="ah-tbtn outline" data-act="copy-init">${icon('copy', 14)}Copy</button></div></li>
            <li><b>${esc(setup.restart[0])}</b> ${esc(setup.restart[1])}</li>
            <li><b>Start listening.</b> ${listenLine}</li>
          </ol>
          <details class="ah-sec ah-byhand"><summary>${icon('chev-right', 12)}<span>Set it up by hand</span></summary>
            ${setup.command ? `<pre class="ah-snippet" tabindex="0">${esc(setup.command)}</pre><p>Or add to ${esc(setup.configPath)}:</p>` : `<p>Add to ${esc(setup.configPath)}:</p>`}
            <pre class="ah-snippet" tabindex="0">${esc(setup.snippet)}</pre>
            <div class="ah-actions"><button class="ah-tbtn outline" data-act="copy-setup">${icon('copy', 14)}Copy</button></div>
            ${/Windows/.test(navigator.userAgent) ? '<p>On Windows, agents start the server through cmd: <span class="ah-mono">"command": "cmd", "args": ["/c", "npx", "-y", "@agent-hover/mcp"]</span>. <span class="ah-mono">npx agent-hover init</span> writes it that way for you.</p>' : ''}
          </details>
          </details>
          <p>Using ChatGPT, Claude.ai, v0, Lovable or Bolt? Pick Copy in Ask: every prompt is self-contained.</p>
        </section>
        <section class="ah-set"><h4>When you press Send</h4>
          ${seg('delivery', [['auto', 'Send if an agent is connected, else copy'], ['copy', 'Always copy']], state.delivery)}
          <p>Context detail</p>
          ${seg('level', [['minimal', 'Compact'], ['standard', 'Standard'], ['full', 'Deep']], state.level)}
          <p>Page errors (console errors and failed requests since the page loaded)</p>
          ${seg('page-errors', [['on', 'Add to prompts'], ['off', 'Off']], api.pageErrorsEnabled?.() === false ? 'off' : 'on')}
        </section>
        <section class="ah-set" id="ah-set-voice"><h4>Voice</h4>
          ${api.voiceSupported()
            ? `${seg('voice', [['on', 'Mic in Ask, comments, Place and Batch'], ['off', 'Off']], api.voiceEnabled() ? 'on' : 'off')}
               <p><b>Talk &amp; point:</b> while the mic listens in Ask, click other elements as you talk and they go in as [2], [3]. Or, with Inspect on, hold <kbd>Space</kbd> (or <kbd>V</kbd>) to talk and click.</p>
               <p>Your browser turns speech into text: on the device when it can, otherwise Chrome and Edge send the audio to Google or Microsoft, Safari to Apple. Agent Hover never receives or stores audio.</p>`
            : '<p>This browser has no speech recognition.</p>'}
          <p>Your system's dictation works in any text box too: press Fn twice on macOS, or Windows + H.</p>
        </section>
        <section class="ah-set"><h4>Appearance</h4>
          <p>Theme</p>${seg('theme', [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']], state.theme)}
          <p>Dock</p>${seg('dock', [['horizontal', 'Horizontal'], ['vertical', 'Vertical']], state.dockVertical ? 'vertical' : 'horizontal')}
          <div class="ah-actions"><button class="ah-tbtn outline" data-act="reset-dock">Reset dock position</button><button class="ah-tbtn outline" data-act="minimize">Minimize dock</button></div>
        </section>
        <section class="ah-set"><h4>Open files in</h4>
          <div class="ah-chips" data-editors>${EDITORS.map(([id, l]) => `<button data-editor="${id}" aria-pressed="${state.editorPref === id}">${esc(l)}</button>`).join('')}</div>
        </section>
        <section class="ah-set" id="ah-set-keys"><h4>Keyboard</h4><div class="ah-shortcuts">
          <span>Inspect on / off</span><kbd>Alt</kbd>
          <span>Comment mode</span><kbd>C</kbd>
          <span>Ask about the selection</span><kbd>Enter</kbd>
          <span>Add selection to batch</span><kbd>B</kbd>
          <span>Place an image or video at the selection</span><kbd>P</kbd>
          <span>Place: put it in the page's layout</span><kbd>Hold ${mod} while dragging</kbd>
          <span>Place: gaps around an image</span><kbd>Hold Alt</kbd>
          <span>Place: undo · redo · duplicate</span><kbd>${mod} Z · ${mod} ⇧ Z · ${mod} D</kbd>
          <span>Place: order · nudge</span><kbd>[ ] · ← → ↑ ↓</kbd>
          <span>Animate</span><kbd>M</kbd>
          <span>Animate: more elements · play</span><kbd>⇧ click · R</kbd>
          <span>Talk &amp; point: hold to talk, tap to keep listening</span><kbd>Space or V</kbd>
          <span>Copy context</span><kbd>${mod} C</kbd>
          <span>Open in editor</span><kbd>O</kbd>
          <span>Select parent / child</span><kbd>↑ ↓</kbd>
          <span>Show distances</span><kbd>Hold ${mod}</kbd>
          <span>Click through to the page (not in Animate)</span><kbd>Hold Shift</kbd>
          <span>Send</span><kbd>${mod} Enter</kbd>
          <span>Tasks</span><kbd>T</kbd>
          <span>Task card: Keep · Undo · Follow up · Try again</span><kbd>K U F R</kbd>
          <span>Lists: move · open · remove</span><kbd>↑ ↓ Enter Del</kbd>
          <span>Hide / show dock</span><kbd>${mod} ⇧ X</kbd>
          <span>Close / deselect</span><kbd>Esc</kbd></div></section>
        <section class="ah-set" id="ah-set-about" style="border:0"><h4>About</h4>
          <p>Agent Hover${version ? ' ' + esc(version) : ''} · bridge on port ${port} · Apache-2.0</p>
          ${state.updateAvailable ? `<p><b>${esc(state.updateAvailable.latest)}</b> is available (you have ${esc(state.updateAvailable.current)}). Run this in your project, then restart the dev server and your agent:</p>
            <pre class="ah-snippet" tabindex="0">${esc(state.updateAvailable.command || UPDATE_CMD)}</pre>
            <div class="ah-actions"><button class="ah-tbtn outline" data-act="copy-update">${icon('copy', 14)}Copy</button>${state.updateAvailable.releaseUrl ? `<a class="ah-tbtn quiet" href="${esc(state.updateAvailable.releaseUrl)}" target="_blank" rel="noopener">What's new</a>` : ''}</div>` : ''}
        </section>`;

      if (state.side.settingsFocus) {
        const target = body.querySelector(`#ah-set-${state.side.settingsFocus}`) || body.querySelector('#ah-set-agents');
        target?.scrollIntoView({ block: 'start' });
        state.side.settingsFocus = '';
      }

      const setupEl = body.querySelector('.ah-setup') as HTMLDetailsElement | null;
      if (setupEl) setupEl.ontoggle = () => { setupOpen = setupEl.open; };


      body.onclick = async (e) => {
        const b = (e.target as Element).closest('button') as HTMLElement | null;
        if (!b) return;
        const segEl = b.closest('[data-seg]') as HTMLElement | null;
        if (segEl) {
          const v = b.dataset.v!;
          const name = segEl.dataset.seg;
          if (name === 'delivery') { state.delivery = v; writePref('agent-hover-delivery', v); }
          if (name === 'level') api.setContextLevel(v);
          if (name === 'theme') api.setTheme(v);
          if (name === 'dock') api.setDockVertical(v === 'vertical');
          if (name === 'voice') api.setVoiceEnabled(v === 'on');
          if (name === 'page-errors') api.setPageErrorsEnabled(v === 'on');
          api.renderSidebar();
          return;
        }
        if (b.dataset.agent) { agentTab = b.dataset.agent; api.renderSidebar(); return; }
        if (b.dataset.editor) { api.setEditorPref(b.dataset.editor); api.renderSidebar(); return; }
        const act = b.dataset.act;
        if (act === 'back') api.openSidebar();
        if (act === 'reset-dock') api.resetDockPosition();
        if (act === 'minimize') api.setDockMinimized(true);
        if (act === 'copy-init') {
          const ok = await api.copyText(init);
          api.toast(ok ? 'Copied · run it in your project folder' : 'Clipboard blocked by the browser');
        }
        if (act === 'copy-setup') {
          const ok = await api.copyText(setup.command || setup.snippet);
          api.toast(ok ? `Copied ${setup.title} setup` : 'Clipboard blocked by the browser');
        }
        if (act === 'copy-update') {
          const ok = await api.copyText(state.updateAvailable?.command || UPDATE_CMD);
          api.toast(ok ? 'Copied the update command' : 'Clipboard blocked by the browser');
        }
      };
    },
  });
}
