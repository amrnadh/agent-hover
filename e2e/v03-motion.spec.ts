import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { bridge, openDemo } from './helpers/overlay';

/** Tasks a test sent, removed afterwards so the next test (or browser) starts with no markers or queued tasks. */
const created: string[] = [];
test.afterEach(async ({ request }) => {
  if (created.length) await bridge(request).post('/agent/tasks/remove', { ids: created.splice(0) });
});

const center = async (page: Page, sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/**
 * The center of an element once it stops moving. Choosing something can scroll the page (smoothly) so the panel on
 * the dock doesn't cover it; where that happens depends on fonts and the OS (it did on Windows in CI). Animate redraws
 * its marks while the page scrolls, so a mark can be replaced as it's measured (no box): that counts as still moving.
 */
async function settled(page: Page, sel: string) {
  let last = '', same = 0;
  for (let i = 0; i < 80; i++) {
    const b = await page.locator(sel).first().boundingBox();
    const now = b ? `${Math.round(b.x)},${Math.round(b.y)}` : '';
    same = b && now === last ? same + 1 : 0;
    if (b && same >= 3) return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    last = now;
    await page.waitForTimeout(50);
  }
  throw new Error(`${sel} never stopped moving`);
}
const animating = (page: Page, sel: string) => page.locator(sel).evaluate((el) => el.getAnimations().length);
/** A drag with the mouse, in steps, optionally bowing sideways so it makes a curve. */
async function dragBy(page: Page, from: { x: number; y: number }, dx: number, dy: number, bow = 0) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 16; i++) {
    const t = i / 16;
    await page.mouse.move(from.x + dx * t + bow * Math.sin(Math.PI * t), from.y + dy * t);
  }
  await page.mouse.up();
}

/** Drop a sample file at a point, the way a file dragged from Finder arrives. */
async function dropFile(page: Page, at: { x: number; y: number }, file: string, mime: string) {
  const b64 = fs.readFileSync(path.join(path.resolve('demo/samples'), file)).toString('base64');
  await page.evaluate(({ b64, name, mime, x, y }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, { type: mime }));
    const target = document.elementFromPoint(x, y) || document.body;
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: x, clientY: y }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: x, clientY: y }));
  }, { b64, name: file, mime, x: at.x, y: at.y });
}

test.describe('0.3 Motion', () => {
  test('drag to where it starts, bend the route, presets, several one by one, play, send exact values', async ({ page, request }) => {
    test.setTimeout(60000);
    const api = bridge(request);
    await openDemo(page);
    await api.post('/agent/presence', { client: 'claude-code' });

    // Animate in the dock: the panel says what to do; nothing to play or send yet.
    await page.locator('#ah-d-motion').click();
    await expect(page.locator('#ah-d-motion')).toHaveAttribute('aria-pressed', 'true');
    const sheet = page.locator('#ah-motion-sheet');
    const pal = page.locator('#ah-d-changes');
    await expect(sheet).toHaveText(/Click what should move/);
    await expect(pal).toBeHidden();

    // Click the button: chosen, nothing moves yet, a hint says what to do.
    const cta = await center(page, '#hero-primary-cta');
    await page.mouse.click(cta.x, cta.y);
    await expect(sheet.locator('.sh .t')).toContainText('Book a demo');
    await expect(page.locator('.ah-mcue')).toHaveText('Drag it to where it starts');
    expect(await animating(page, '#hero-primary-cta')).toBe(0);

    // Drag it up and left, bowing: a dashed start, a curved route with bend points, and it plays.
    await dragBy(page, await settled(page, '#ah-layer-motion .ah-mgrab'), -280, -200, 60);
    await expect(page.locator('.ah-mcue')).toHaveCount(0);
    await expect(page.locator('.ah-mghost')).toBeVisible();
    await expect(page.locator('svg.ah-mpath path.route')).toHaveCount(1);
    await expect(page.locator('.ah-mhd[data-h="bend"]')).toHaveCount(2);
    expect(await animating(page, '#hero-primary-cta')).toBeGreaterThan(0);
    await expect(pal.locator('[data-a="send"] .c')).toHaveText('1');

    // Drag a bend point: the route goes through it.
    const bend = await settled(page, '.ah-mhd[data-h="bend"]');
    await dragBy(page, bend, 90, 0);
    await expect(page.locator('.ah-mhd[data-h="bend"]').first()).toBeVisible();

    // A preset replaces the drawn route; Undo brings it back.
    await sheet.locator('[data-preset="rise"]').click();
    await expect(sheet.locator('[data-preset="rise"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('svg.ah-mpath')).toHaveCount(0);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('svg.ah-mpath path.route')).toHaveCount(1);
    await expect(sheet.locator('[data-preset="rise"]')).toHaveAttribute('aria-pressed', 'false');

    // When, Feel, and an exact duration.
    await sheet.locator('[data-set="trigger"][data-v="load"]').click();
    await sheet.locator('[data-set="feel"][data-v="bouncy"]').click();
    await sheet.locator('[data-a="more"]').click();
    const dur = sheet.locator('input[data-num="dur"]');
    await expect(dur).toHaveAttribute('placeholder', '700');
    await dur.fill('900');
    await dur.press('Enter');
    await expect(sheet.locator('input[data-num="dur"]')).toHaveValue('900');

    // Three more at once: click one, ⇧-click two; they move as a group, one by one.
    const h1 = await settled(page, '#hero-headline');
    await page.mouse.click(h1.x, h1.y);
    await page.keyboard.down('Shift');
    for (const sel of ['#hero-subheadline', '#hero-badge']) { const c = await settled(page, sel); await page.mouse.click(c.x, c.y); }
    await page.keyboard.up('Shift');
    await expect(sheet.locator('.sh .t')).toHaveText('3 elements');
    await sheet.locator('[data-preset="rise"]').click();
    await sheet.locator('[data-set="order"][data-v="one"]').click();
    await expect(page.locator('.ah-mbadge.on')).toHaveText(['1', '2', '3']);

    // Done: four animated, each with a badge on the page.
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveText(/Click what should move/);
    await expect(page.locator('button.ah-mbadge')).toHaveCount(4);
    await expect(pal.locator('[data-a="send"] .c')).toHaveText('4');

    // Play: as the page would play it; Esc stops.
    await page.keyboard.press('r');
    await expect(pal).toContainText('Playing');
    await expect(sheet).toBeHidden();
    expect(await animating(page, '#hero-primary-cta')).toBeGreaterThan(0);
    await page.keyboard.press('Escape');
    await expect(pal).not.toContainText('Playing');
    expect(await animating(page, '#hero-primary-cta')).toBe(0);

    // ⌘↵ opens the card; ⌘↵ in the note sends one task with all four.
    await page.keyboard.press('ControlOrMeta+Enter');
    const card = page.locator('#ah-send-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Animate 4 elements');
    await expect(card.locator('.ah-prows li')).toHaveCount(4);
    await expect(card.locator('.ah-prows li').first()).toContainText('Curved path · Load · Bouncy · 900 ms');
    await card.locator('textarea').fill('Keep it subtle.');
    await card.locator('textarea').press('ControlOrMeta+Enter');
    await expect(card).toBeHidden();
    await expect(page.locator('#ah-toast')).toContainText('4 animations');
    await expect(pal).toBeHidden();

    let task: any = null;
    await expect.poll(async () => {
      task = (await api.get('/agent/tasks?limit=20')).tasks.find((t: any) => t.type === 'motion' && t.status === 'queued');
      return !!task;
    }).toBe(true);
    created.push(task.id);
    const prompt: string = task.payload.prompt;
    expect(prompt).toContain('# Animate 4 elements');
    expect(prompt).toContain('`prefers-reduced-motion: reduce`');
    expect(prompt).toContain('Keep it subtle.');
    expect(prompt).toMatch(/- Starts: \d+px left of and \d+px above its place/);
    expect(prompt).toContain('- Route: a curve drawn on the page.');
    expect(prompt).toContain('- When: when the page loads. Plays once.');
    expect(prompt).toContain('- Timing: 900ms, overshoot `cubic-bezier(0.34, 1.56, 0.64, 1)`.');
    expect(prompt).toContain('this one is number 2');
    expect(prompt).toContain('#hero-headline');
    expect(task.payload.motion).toHaveLength(4);
    expect(task.payload.motion[0].path).toMatch(/^M-?\d+ -?\d+ C.* 0 0$/);
    expect(task.payload.motion[0]).toMatchObject({ trigger: 'load', feel: 'bouncy', dur: 900 });
    expect(task.payload.motion[2]).toMatchObject({ preset: 'rise', order: 'one', delay: 90 });

    // Esc leaves Animate.
    await page.keyboard.press('Escape');
    await expect(page.locator('#ah-d-motion')).toHaveAttribute('aria-pressed', 'false');
    await expect(sheet).toBeHidden();
  });

  test('arrows nudge the start; Delete removes; kept through a reload until sent', async ({ page }) => {
    await openDemo(page);
    await page.locator('#ah-d-motion').click();
    const cta = await center(page, '#hero-primary-cta');
    await page.mouse.click(cta.x, cta.y);
    const sheet = page.locator('#ah-motion-sheet');
    await sheet.locator('[data-preset="slide"]').click();
    await page.keyboard.press('Shift+ArrowUp');
    await expect(sheet.locator('[data-preset="slide"]')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Delete');
    await expect(page.locator('#ah-toast')).toContainText('Motion removed from');
    await expect(page.locator('#ah-d-changes')).toBeHidden();
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.locator('#ah-d-changes [data-a="send"] .c')).toHaveText('1');

    await page.reload();
    await page.waitForSelector('#agent-hover-root');
    const toast = page.locator('#ah-toast');
    await expect(toast).toContainText('1 animation kept from before');
    await expect(page.locator('#ah-d-changes [data-a="send"] .c')).toHaveText('1');
    await toast.getByRole('button', { name: 'Show' }).click();
    await expect(page.locator('#ah-d-motion')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('button.ah-mbadge')).toHaveCount(1);
  });

  test('a placed image animates from its panel; Place and Animate send together as one task', async ({ page, request }) => {
    test.setTimeout(60000);
    const api = bridge(request);
    await openDemo(page);
    await api.post('/agent/presence', { client: 'claude-code' });
    const changes = page.locator('#ah-d-changes');

    // Place: the panel on the dock, then an image dropped on the page.
    await page.locator('#ah-d-place').click();
    const placeSheet = page.locator('#ah-place-sheet');
    await expect(placeSheet).toContainText('Add an image');
    await dropFile(page, { x: 1000, y: 260 }, 'copperleaf.svg', 'image/svg+xml');
    await expect(page.locator('.ah-ph')).toHaveCount(1);
    await expect(placeSheet).toContainText('copperleaf.svg');
    await expect(changes.locator('[data-a="send"] .c')).toHaveText('1');
    await expect(changes.locator('[data-a="play"]')).toHaveCount(0);

    // Its Animate switches to Animate with the image chosen, rising in.
    await placeSheet.getByRole('button', { name: 'Animate' }).click();
    await expect(page.locator('#ah-d-motion')).toHaveAttribute('aria-pressed', 'true');
    await expect(placeSheet).toBeHidden();
    const sheet = page.locator('#ah-motion-sheet');
    await expect(sheet.locator('.sh .t')).toHaveText('copperleaf.svg');
    await expect(sheet.locator('[data-preset="rise"]')).toHaveAttribute('aria-pressed', 'true');
    // Drag it to where it starts.
    await dragBy(page, await settled(page, '#ah-layer-motion .ah-mgrab'), -160, 60);
    await expect(page.locator('#ah-layer-motion .ah-mghost')).toHaveCount(1);
    // The image counts once in Send, with its motion; Play is there now.
    await expect(changes.locator('[data-a="send"] .c')).toHaveText('1');
    await expect(changes.locator('[data-a="play"]')).toBeVisible();

    // An element of the page too.
    const cta = await settled(page, '#hero-primary-cta');
    await page.mouse.click(cta.x, cta.y);
    await sheet.locator('[data-preset="pop"]').click();
    await expect(changes.locator('[data-a="send"] .c')).toHaveText('2');

    // Back in Place, the image's panel says how it moves.
    // (Choosing the button may have scrolled the page to keep it clear of the panel: measure again.)
    await page.locator('#ah-d-place').click();
    const ib = await settled(page, '.ah-ph');
    await page.mouse.click(ib.x, ib.y);
    await expect(placeSheet).toContainText('Path · In view · Gentle');

    // One card lists both; one task carries both.
    await changes.locator('[data-a="send"]').click();
    const card = page.locator('#ah-send-card');
    await expect(card).toContainText('Place 1 image, animate 1 element');
    await expect(card.locator('.ah-prows li')).toHaveCount(2);
    await expect(card.locator('.ah-prows li').first()).toContainText('Path · In view · Gentle');
    await expect(placeSheet).toBeHidden();
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(card).toBeHidden();
    await expect(page.locator('.ah-ph')).toHaveCount(0);
    await expect(changes).toBeHidden();
    await expect(page.locator('#ah-toast')).toContainText('1 image, 1 animation');

    let task: any = null;
    await expect.poll(async () => {
      task = (await api.get('/agent/tasks?limit=20')).tasks.find((t: any) => t.type === 'place' && t.status === 'queued');
      return !!task;
    }).toBe(true);
    created.push(task.id);
    const prompt: string = task.payload.prompt;
    expect(prompt).toContain('# Place 1 image and animate 1 element');
    expect(prompt).toContain('## Place an SVG');
    expect(prompt).toMatch(/- Motion: animate the image with these exact values/);
    expect(prompt).toMatch(/ {2}- Starts: \d+px left of and \d+px below its place/);
    expect(prompt).toContain('## Animate');
    expect(task.payload.place).toHaveLength(1);
    expect(task.payload.place[0].motion).toMatchObject({ trigger: 'view', feel: 'gentle', fade: true });
    expect(task.payload.motion).toHaveLength(1);
    expect(task.payload.motion[0]).toMatchObject({ preset: 'pop', on: expect.stringContaining('hero-primary-cta') });
  });
});
