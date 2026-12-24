import { expect, test } from '@playwright/test';
import { bridge, openDemo, selectHost } from './helpers/overlay';

/** Close every agent other specs left connected, so the page starts with none. */
async function noAgents(request: Parameters<typeof bridge>[0]) {
  const api = bridge(request);
  for (const { client } of (await api.get('/agent/presence')).agents) await api.remove('/agent/presence', { client });
  await api.cancelWaiting();
}

test.describe('whether your agent is listening', () => {
  test('open but not listening: the page says so, and what to type', async ({ page, request }) => {
    const api = bridge(request);
    await noAgents(request);
    await openDemo(page);
    // Claude Code opened with the plugin; nothing typed yet.
    await api.post('/agent/presence', { client: 'claude-code', plugin: true });
    await expect(page.locator('#ah-d-mark-dot')).toHaveClass(/warn/);

    await selectHost(page, '#hero-primary-cta');
    await page.locator('#ah-pill-ask').click();
    const instruction = `Match the header button ${Date.now()}`;
    await page.locator('#ah-comp-input').fill(instruction);
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(page.locator('#ah-toast')).toContainText("Waiting · Claude Code isn't listening");

    // The task's own card, and the dock, give the command.
    await page.locator('#ah-toast [data-act]').click();
    const card = page.locator('#ah-task-card');
    await expect(card).toContainText('Waiting for Claude Code');
    await expect(card.locator('.ah-type code')).toHaveText('/agent-hover:start');
    await page.keyboard.press('Escape');
    await page.locator('#ah-d-mark').click();
    const conn = page.locator('#ah-conn');
    await expect(conn).toContainText("Claude Code isn't listening");
    await expect(conn).toContainText('1 task is waiting. Type this in Claude Code and it picks it up.');
    await expect(conn.locator('.ah-type code')).toHaveText('/agent-hover:start');

    // It starts: the page says so, and the task is on its way.
    await api.listen('claude-code', { plugin: true });
    await expect(page.locator('#ah-toast')).toContainText('Claude Code is listening');
    await expect(page.locator('#ah-d-mark-dot')).toHaveClass(/ok/);
    await expect(conn).toContainText('Claude Code is listening');
    await expect(conn.locator('.ah-type')).toHaveCount(0);
    await noAgents(request);
  });

  test('closed: the task waits, and its card says how to go on', async ({ page, request }) => {
    const api = bridge(request);
    await noAgents(request);
    await openDemo(page);
    await api.listen('claude-code', { plugin: true });
    await expect(page.locator('#ah-d-mark-dot')).toHaveClass(/ok/);
    await api.remove('/agent/presence', { client: 'claude-code' });
    const { task } = await api.post('/agent/tasks', { instruction: 'Later', target: { selector: '#hero-primary-cta' }, assignee: 'claude-code' });
    await page.locator('#ah-d-tasks').click();
    await expect(page.locator(`#ah-side [data-id="${task.id}"]`)).toContainText('Waiting for Claude Code');
    await noAgents(request);
  });

  test('without the plugin the command is /agent-hover; an agent without one is asked in words', async ({ page, request }) => {
    const api = bridge(request);
    await noAgents(request);
    await openDemo(page);
    await api.post('/agent/presence', { client: 'claude-code' });
    await page.locator('#ah-d-mark').click();
    const conn = page.locator('#ah-conn');
    await expect(conn.locator('.ah-type code')).toHaveText('/agent-hover');
    await expect(conn).toContainText('Type this in Claude Code and it picks up what you send.');
    await api.remove('/agent/presence', { client: 'claude-code' });
    await api.post('/agent/presence', { client: 'claude-desktop' });
    await expect(conn.locator('.ah-type code')).toHaveText('Listen for agent-hover tasks');
    await noAgents(request);
  });
});
