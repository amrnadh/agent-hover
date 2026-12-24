import { listenCommand, type ConnectedAgent } from '../lib/agents.js';
import { prettyAgentName } from '../lib/task-status.js';
import { readPref } from '../lib/ui.js';
import type { OverlayApp } from '../app/context.js';

export interface DispatchExtra {
  type?: string;
  instruction?: string;
  goal?: string;
  component?: string;
  file?: string;
  line?: number;
  selector?: string;
  hierarchy?: string[];
  label?: string;
  /** Send to this agent only (its MCP client name). Defaults to the current destination. */
  assignee?: string;
  [key: string]: unknown;
}

export interface DispatchOptions {
  /** Skip the toast; the caller shows its own feedback. */
  quiet?: boolean;
  /** 'copy' only copies the prompt (chat tools). Default 'agent': queue for the agent, D-06 clipboard rule. */
  destination?: 'agent' | 'copy';
}

export interface DispatchResult {
  task: any | null;
  copied: boolean;
}

/** Send a prompt to the agent queue (or the clipboard). Shared by the composer, comments and batch. */
export function setupAgentDispatch(app: OverlayApp) {
  const { BRIDGE, fetch, state, api } = app;
  Object.assign(api, { dispatchToAgent, copyText, destination, chooseDestination, agentFor, announceTask });

  /** 'agent:<client>' or 'copy', picked in the composer. Null means: the first connected agent, else copy. */
  let chosen: string | null = null;

  function agents(): string[] {
    return (state.connectedAgents || []).map((a: any) => a.client).filter(Boolean);
  }

  /** Where tasks go: the agent you picked if it's still connected, else the first connected agent, else the clipboard. */
  function destination(): { kind: 'agent' | 'copy'; client?: string } {
    const list = agents();
    if (state.delivery === 'copy' || chosen === 'copy') return { kind: 'copy' };
    if (chosen?.startsWith('agent:') && list.includes(chosen.slice(6))) return { kind: 'agent', client: chosen.slice(6) };
    return list.length ? { kind: 'agent', client: list[0] } : { kind: 'copy' };
  }

  /**
   * The agent a task is (or would be) for, and whether it's there to take it. Without a task: where you send now.
   * `idle` is an agent that is open but not listening, or the one a task was sent to and that has since closed.
   */
  function agentFor(task?: { status?: string; assignee?: string } | null): { client: string; agent?: ConnectedAgent; idle: boolean; command?: string } | null {
    const list: ConnectedAgent[] = state.connectedAgents || [];
    const client = task ? task.assignee || list[0]?.client : destination().client || list[0]?.client;
    if (!client) return null;
    const agent = list.find((a) => a.client === client);
    // Closed: remember whether it was the plugin, so the page still names the right command.
    const plugin = agent ? agent.plugin : client === 'claude-code' && readPref('agent-hover-claude-plugin', '') === '1';
    return { client, agent, idle: agent ? agent.listening === false : true, command: listenCommand({ client, plugin }) };
  }

  /** The toast after sending: who has it, or that it waits. `what` counts what you sent ("2 elements"). */
  function announceTask(result: DispatchResult, client?: string, what = '') {
    const who = client ? prettyAgentName(client) : null;
    const more = what ? ` · ${what}` : '';
    const text = !who ? `Queued · no agent connected${result.copied ? ' · also copied' : ''}`
      : agentFor({ assignee: client })?.idle ? `Waiting · ${who} isn't listening`
      : `Sent to ${who}${more}`;
    api.toast(text, { action: 'View', onAction: () => api.openTaskCard(result.task.id) });
  }

  function chooseDestination(value: string | null) {
    chosen = value;
  }

  async function copyText(text: string): Promise<boolean> {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  async function dispatchToAgent(promptText: string, extra: DispatchExtra = {}, options: DispatchOptions = {}): Promise<DispatchResult> {
    const notify = (text: string) => { if (!options.quiet) api.toast(text); };
    if (!promptText) return { task: null, copied: false };

    if (options.destination === 'copy' || state.delivery === 'copy') {
      const copied = await copyText(promptText);
      notify(copied ? 'Prompt copied · paste it into any AI tool' : 'Clipboard blocked by the browser');
      return { task: null, copied };
    }

    const hasAgent = Array.isArray(state.connectedAgents) && state.connectedAgents.length > 0;
    // The task goes to the chosen agent by name, so another listening agent doesn't take it.
    const assignee = extra.assignee || (hasAgent ? destination().client : undefined);
    const agentName = hasAgent ? prettyAgentName(assignee || state.connectedAgents[0].client) : null;
    // D-06: copy as well when no agent would pick the task up.
    const copied = !hasAgent ? await copyText(promptText) : false;

    try {
      const res = await fetch(BRIDGE + '/api/agent/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: extra.type || 'component-context',
          ...(extra.scope ? { scope: extra.scope } : {}),
          instruction: extra.instruction || extra.goal || promptText.split('\n')[0],
          target: {
            component: extra.component,
            file: extra.file,
            lineStart: extra.line,
            selector: extra.selector,
            hierarchy: extra.hierarchy,
            ...(extra.instanceCount ? { instanceCount: extra.instanceCount } : {}),
          },
          payload: { prompt: promptText, ...extra },
          ...(assignee ? { assignee } : {}),
        }),
      });
      const data = await res.json();
      if (data?.task) {
        notify(hasAgent ? (agentFor({ assignee })?.idle ? `Waiting · ${agentName} isn't listening` : `Sent to ${agentName}`) : 'Queued · no agent connected · also copied');
        return { task: data.task, copied };
      }
    } catch {}
    const fallback = copied || (await copyText(promptText));
    notify(fallback ? 'Dev server unreachable · prompt copied instead' : 'Dev server unreachable');
    return { task: null, copied: fallback };
  }
}
