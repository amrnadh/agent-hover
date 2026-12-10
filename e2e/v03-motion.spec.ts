import { test, expect, type Page } from '@playwright/test';
import { bridge, openDemo } from './helpers/overlay';

/** Tasks a test sent, removed afterwards so the next test (or browser) starts with no markers or queued tasks. */
const created: string[] = [];
test.afterEach(async ({ request }) => {
  if (created.length) await bridge(request).post('/agent/tasks/remove', { ids: created.splice(0) });
});

const center = async (page: Page, sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const animating = (page: Page, sel: string) => page.locator(sel).evaluate((el) => el.getAnimations().length);

test.describe('0.3 Motion', () => {
  test('pick an effect, when and timing, draw a path, animate a second element, undo, send exact values', async ({ page, request }) => {
    test.setTimeout(60000);
    const api = bridge(request);
    await openDemo(page);
    await api.post('/agent/presence', { client: 'claude-code' });

    // Motion in the dock: the palette says what to do.
    await page.locator('#ah-d-motion').click();
    await expect(page.locator('#ah-d-motion')).toHaveAttribute('aria-pressed', 'true');
    const pal = page.locator('#ah-d-mpal');
    await expect(pal).toContainText('Click an element to animate it');

    // Click the heading: it gets Rise straight away and plays it; the tag says what the agent will be told.
    const h1 = await center(page, '#hero-headline');
    await page.mouse.click(h1.x, h1.y);
    const tag = page.locator('.ah-mtag');
    await expect(tag).toHaveText('Rise · In view · 600 ms · Smooth');
    await expect(page.locator('.ah-msel')).toBeVisible();
    expect(await animating(page, '#hero-headline')).toBeGreaterThan(0);
    await expect(pal.locator('.placed')).toHaveText('1 animated');

    // How it moves: Pop.
    await pal.locator('[data-a="what"]').click();
    const pop = page.locator('#ah-motion-pop');
    await expect(pop).toContainText('How it moves');
    await pop.locator('.fx[data-fx="pop"]').click();
    await expect(tag).toHaveText('Pop · In view · 600 ms · Smooth');

    // When it plays: On load.
    await pal.locator('[data-a="when"]').click();
    await expect(pop).toContainText('The first time it scrolls into view');
    await pop.locator('[data-tr="load"]').click();
    await expect(pop).toBeHidden();
    await expect(tag).toHaveText('Pop · On load · 600 ms · Smooth');

    // Timing: type a duration, pick Bouncy and Back and forth.
    await pal.locator('[data-a="timing"]').click();
    const dur = pop.locator('input[data-num="dur"]');
    await dur.fill('900');
    await dur.press('Enter');
    await pop.locator('[data-ease="bouncy"]').click();
    await pop.locator('[data-rep="yoyo"]').click();
    await expect(tag).toHaveText('Pop · On load · 900 ms · Bouncy · back and forth');
    await page.keyboard.press('Escape');
    await expect(pop).toBeHidden();

    // Draw a path (D): from the upper right toward the heading, so it arrives along it.
    await page.keyboard.press('d');
    await expect(tag).toContainText('Drag away from');
    await page.mouse.move(h1.x + 360, h1.y - 120);
    await page.mouse.down();
    for (let i = 1; i <= 24; i++) {
      const t = i / 24;
      await page.mouse.move(h1.x + 360 * (1 - t), h1.y - 120 * (1 - t) - 60 * Math.sin(Math.PI * t));
    }
    await page.mouse.up();
    // A path needs time to be followed: it gets at least 1000 ms.
    await expect(tag).toHaveText('Arrives along the path · On load · 1000 ms · Bouncy · back and forth');
    await expect(page.locator('svg.ah-mpath')).toHaveCount(1);
    await expect(pal.locator('[data-a="what"]')).toContainText('Path');

    // A second element: the heading keeps a badge.
    const cta = await center(page, '#hero-primary-cta');
    await page.mouse.click(cta.x, cta.y);
    await expect(tag).toHaveText('Rise · In view · 600 ms · Smooth');
    await expect(page.locator('.ah-mbadge')).toHaveCount(1);
    await expect(pal.locator('.placed')).toHaveText('2 animated');

    // Remove it, then undo.
    await page.keyboard.press('Delete');
    await expect(page.locator('#ah-toast')).toContainText('Motion removed from');
    await expect(pal.locator('.placed')).toHaveText('1 animated');
    await page.keyboard.press('ControlOrMeta+z');
    await expect(pal.locator('.placed')).toHaveText('2 animated');

    // ⌘↵ opens the card; ⌘↵ in the note sends one task with both.
    await page.keyboard.press('ControlOrMeta+Enter');
    const card = page.locator('#ah-motion-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Animate 2 elements');
    await expect(card.locator('.ah-prows li')).toHaveCount(2);
    await card.locator('textarea').fill('Keep it subtle.');
    await card.locator('textarea').press('ControlOrMeta+Enter');
    await expect(card).toBeHidden();
    await expect(page.locator('#ah-toast')).toContainText('2 animations');
    await expect(pal.locator('.placed')).toHaveText('0 animated');

    let task: any = null;
    await expect.poll(async () => {
      task = (await api.get('/agent/tasks?limit=20')).tasks.find((t: any) => t.type === 'motion' && t.status === 'queued');
      return !!task;
    }).toBe(true);
    created.push(task.id);
    const prompt: string = task.payload.prompt;
    expect(prompt).toContain('# Animate 2 elements');
    expect(prompt).toContain('`prefers-reduced-motion: reduce`');
    expect(prompt).toContain('Keep it subtle.');
    expect(prompt).toContain('- Path: arrives along a path drawn on the page and ends at its place.');
    expect(prompt).toContain('- When: when the page loads. Plays forward and back, over and over.');
    expect(prompt).toContain('- Timing: 1000ms, overshoot `cubic-bezier(0.34, 1.56, 0.64, 1)`.');
    expect(prompt).toContain('- Effect: rise.');
    expect(prompt).toContain('#hero-headline');
    expect(task.payload.motion).toHaveLength(2);
    expect(task.payload.motion[0].path.arrive).toBe(true);
    expect(task.payload.motion[0].path.d).toMatch(/ 0 0$/);

    // Esc leaves Motion.
    await page.keyboard.press('Escape');
    await expect(page.locator('#ah-d-motion')).toHaveAttribute('aria-pressed', 'false');
    await expect(pal).toBeHidden();
  });

  test('kept through a reload until sent', async ({ page }) => {
    await openDemo(page);
    await page.locator('#ah-d-motion').click();
    const cta = await center(page, '#hero-primary-cta');
    await page.mouse.click(cta.x, cta.y);
    await expect(page.locator('.ah-mtag')).toHaveText('Rise · In view · 600 ms · Smooth');
    await page.reload();
    await page.waitForSelector('#agent-hover-root');
    const toast = page.locator('#ah-toast');
    await expect(toast).toContainText('1 animation kept from before');
    await expect(page.locator('#ah-d-motion-count')).toHaveText('1');
    await toast.getByRole('button', { name: 'Show' }).click();
    await expect(page.locator('#ah-d-motion')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.ah-mbadge')).toHaveCount(1);
  });
});
