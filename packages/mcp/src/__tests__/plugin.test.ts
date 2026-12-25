import { spawn, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'fs';
import { createServer } from 'http';
import { tmpdir } from 'os';
import path from 'path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
import { BridgeServer } from '../../../bridge/src/bridge-server.js';

/** The Claude Code plugin as it is installed: the committed bundle, started the way its manifest says. */
const plugin = path.resolve(__dirname, '../../../../claude-plugin');
const manifest = JSON.parse(readFileSync(path.join(plugin, '.claude-plugin/plugin.json'), 'utf8'));
const cleanup: Array<() => unknown> = [];
afterEach(async () => { for (const f of cleanup.splice(0).reverse()) await f(); });

const folder = () => {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'ah-plugin-')));
  cleanup.push(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }));
  return dir;
};
const env = Object.fromEntries(Object.entries({ ...process.env, NODE_ENV: '' }).filter(([k]) => !/_(PORT|TOKEN|SESSION)$/.test(k))) as Record<string, string>;

async function app(dir: string) {
  const bridge = new BridgeServer(dir, 43000 + Math.floor(Math.random() * 4000));
  const port = await bridge.start();
  cleanup.push(() => bridge.stop());
  return async (method: string, url: string, body?: unknown) =>
    (await fetch(`http://127.0.0.1:${port}/api${url}`, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${bridge.getToken()}` }, body: body && JSON.stringify(body) })).json();
}

async function claude(cwd: string) {
  const { command, args, env: own } = manifest.mcpServers['agent-hover'];
  const client = new Client({ name: 'claude-code', version: '1.0.0' });
  await client.connect(new StdioClientTransport({ command, args: args.map((a: string) => a.replace('${CLAUDE_PLUGIN_ROOT}', plugin)), cwd, env: { ...env, ...own }, stderr: 'ignore' }));
  cleanup.push(() => client.close());
  return {
    instructions: client.getInstructions(),
    version: client.getServerVersion()?.version,
    tools: async () => (await client.listTools()).tools,
    call: async (name: string, args: Record<string, unknown>) => ((await client.callTool({ name, arguments: args })) as any).content[0].text as string,
  };
}

function listen(project: string) {
  const child = spawn(process.execPath, [path.join(plugin, 'server/listen.mjs'), '--project', project], { cwd: tmpdir(), env });
  cleanup.push(() => child.kill());
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  return new Promise<string>((resolve) => child.on('exit', () => resolve(out)));
}

describe('Claude Code plugin', () => {
  it("has the project's license", () => {
    const root = path.resolve(plugin, '..');
    expect(manifest.license).toBe(JSON.parse(readFileSync(path.join(root, 'packages/cli/package.json'), 'utf8')).license);
    for (const f of ['LICENSE', 'NOTICE']) expect(readFileSync(path.join(plugin, f), 'utf8')).toBe(readFileSync(path.join(root, f), 'utf8'));
  });

  it("has what Claude's plugin directory asks for: listing links, an icon, and what each tool can do", async () => {
    expect(readFileSync(path.join(plugin, manifest.icon)).length).toBeGreaterThan(0);
    for (const url of ['documentationUrl', 'supportUrl', 'privacyPolicyUrl']) expect(manifest[url]).toMatch(/^https:\/\//);
    const tools = await (await claude(folder())).tools();
    expect(tools.length).toBeGreaterThan(0);
    for (const tool of tools) {
      expect(tool, tool.name).toMatchObject({ title: expect.any(String), annotations: { title: expect.any(String), readOnlyHint: expect.any(Boolean), destructiveHint: false } });
    }
  });

  it('its doctor knows it is the plugin, however it was installed', () => {
    const dir = folder();
    writeFileSync(path.join(dir, 'package.json'), '{}');
    const { stdout } = spawnSync(process.execPath, [path.join(plugin, 'server/cli.mjs'), 'doctor'], { cwd: dir, env: { ...env, HOME: dir, USERPROFILE: dir, CLAUDE_CONFIG_DIR: dir }, encoding: 'utf8' });
    expect(stdout).toContain('Claude Code plugin installed');
    expect(stdout).not.toContain('MCP server not registered');
  });

  it('waits in the background, hands the task to Claude, and says how to go on', async () => {
    const dir = folder();
    // Listening before the dev server is up is fine: it waits for it.
    const heard = listen(dir);
    const agent = await claude(dir);
    expect(agent.version).toBe(manifest.version);
    expect(agent.instructions).toContain('agent-hover:start');
    expect(await agent.call('wait_for_agent_task', { timeoutSeconds: 1 })).toContain('no dev server with Agent Hover is running in this project');

    const api = await app(dir);
    const presence = async () => (await api('GET', '/agent/presence')).agents;
    await expect.poll(presence, { timeout: 8000 }).toMatchObject([{ client: 'claude-code', plugin: true, listening: true }]);

    const { task } = await api('POST', '/agent/tasks', { instruction: 'Match the button\nin the header', assignee: 'claude-code' });
    const said = await heard;
    expect(said).toContain('From the page: Match the button in the header');
    expect(said).toContain(`project: ${JSON.stringify(dir)}`);

    expect(await agent.call('wait_for_agent_task', { timeoutSeconds: 1, project: dir })).toContain(`Claimed task ${task.id}`);
    expect(await agent.call('complete_agent_task', { id: task.id, summary: 'Same button now.', filesChanged: [] })).toContain('background listener');
    expect(await agent.call('wait_for_agent_task', { timeoutSeconds: 1 })).toContain('Nothing is waiting');
  });

  it('works with a dev server from before 0.3, without taking the task out of the list', async () => {
    const dir = folder();
    const asked: string[] = [];
    const old = createServer((req, res) => {
      asked.push(req.url!);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(req.url === '/api/health' ? { ok: true, api: 2 } : { tasks: [{ id: 'new', instruction: 'Second' }, { id: 'old', instruction: 'First' }] }));
    });
    await new Promise<void>((r) => old.listen(0, '127.0.0.1', r));
    cleanup.push(() => old.close());
    mkdirSync(path.join(dir, '.agent-hover'));
    writeFileSync(path.join(dir, '.agent-hover/session.json'), JSON.stringify({ port: (old.address() as any).port, token: 't', pid: process.pid, projectRoot: dir }));
    expect(await listen(dir)).toContain('From the page: First');
    expect(asked.some((u) => u.includes('/next'))).toBe(false);
  });

  it("stays out of other projects' pages", async () => {
    const api = await app(folder());
    const agent = await claude(folder());
    expect(await agent.call('list_agent_tasks', {})).toContain('no dev server with Agent Hover is running in this project');
    await new Promise((r) => setTimeout(r, 2500));
    expect((await api('GET', '/agent/presence')).agents).toEqual([]);
  });
});
