import { test, expect, type Page } from '@playwright/test';
import path from 'path';
import { bridge, clickHost, openDemo, restPointer, selectHost, shotsDir, startInspect } from './helpers/overlay';

/**
 * A stand-in for the browser's speech recognition that the test drives: `__say(text, final)` delivers what was
 * "heard" so far, revising the current result like real interim results do; `__fail(error)` fails like a blocked mic.
 */
async function scriptedSpeech(page: Page) {
  await page.addInitScript(() => {
    let current: any = null;
    const results: any[] = [];
    class FakeRecognition {
      lang = ''; continuous = false; interimResults = false;
      onresult: any = null; onend: any = null; onerror: any = null;
      start() { current = this; results.length = 0; }
      stop() { setTimeout(() => this.onend?.(), 10); current = null; }
    }
    (window as any).__say = (text: string, isFinal: boolean) => {
      const last = results[results.length - 1];
      const r = Object.assign([{ transcript: text }], { isFinal });
      if (last && !last.isFinal) results[results.length - 1] = r;
      else results.push(r);
      current?.onresult?.({ results: [...results] });
    };
    (window as any).__fail = (error: string) => {
      const c = current;
      current = null;
      c?.onerror?.({ error });
      c?.onend?.();
    };
    (window as any).SpeechRecognition = FakeRecognition;
    (window as any).webkitSpeechRecognition = FakeRecognition;
  });
}

const say = (page: Page, text: string, final = false) => page.evaluate(([t, f]) => (window as any).__say(t, f), [text, final] as const);

/** Agreed once already: where the audio goes. */
const consented = (page: Page) => page.evaluate(() => localStorage.setItem('agent_hover_voice_ok', 'yes'));

async function findTask(api: ReturnType<typeof bridge>, match: (t: any) => boolean) {
  let task: any = null;
  await expect.poll(async () => {
    task = (await api.get('/agent/tasks?limit=20')).tasks.find(match);
    return !!task;
  }).toBe(true);
  created.push(task.id);
  return task;
}

/** Tasks a test sent, removed afterwards so the next test (or browser) starts with no markers or queued tasks. */
const created: string[] = [];
test.afterEach(async ({ request }) => {
  if (created.length) await bridge(request).post('/agent/tasks/remove', { ids: created.splice(0) });
});

const card = (page: Page) => page.locator('#ah-talk');
const phase = (page: Page) => card(page).getAttribute('data-phase');

test.describe('0.3 Talk & point', () => {
  test('in Inspect, hold Space, talk, click two elements: one card above the dock listens, then becomes the box; Send', async ({ page, request }) => {
    await scriptedSpeech(page);
    await openDemo(page);
    await consented(page);
    const api = bridge(request);
    await api.post('/agent/presence', { client: 'claude-code' });
    await startInspect(page);
    await restPointer(page);

    await page.keyboard.down(' ');
    const live = page.locator('#ah-talk-live');
    // Listening: the card sits above the dock, the pointer button glows, and the pointer says what a click does.
    await expect(card(page)).toBeVisible();
    await expect.poll(() => phase(page)).toBe('listen');
    await expect(page.locator('#ah-d-inspect')).toHaveClass(/talking/);
    const [c, d] = [(await card(page).boundingBox())!, (await page.locator('#ah-dock').boundingBox())!];
    expect(c.y + c.height).toBeLessThanOrEqual(d.y);
    await say(page, 'make');
    const second = (await page.locator('#hero-secondary-cta').boundingBox())!;
    await page.mouse.move(second.x + second.width / 2, second.y + second.height / 2);
    await expect(page.locator('#ah-talk-buddy')).toHaveText('Click to add 1');
    await expect(page.locator('#ah-talk-ghost')).toHaveText('1');
    await clickHost(page, '#hero-secondary-cta');
    await expect(page.locator('#ah-talk-buddy')).toHaveText('Click to remove 1');
    await say(page, 'make this look like');
    await clickHost(page, '#hero-primary-cta');
    await say(page, 'make this look like that one', true);
    await expect(live.locator('.ah-chip')).toHaveCount(2);
    await expect(page.locator('#ah-talk-refs li')).toHaveCount(2);
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '02-talk-listening.png') });
    await page.waitForTimeout(400);
    await page.keyboard.up(' ');

    // Let go: the same card, now an editable box with the numbers as chips.
    await expect.poll(() => phase(page)).toBe('review');
    await expect(page.locator('#ah-talk-buddy')).toBeHidden();
    await expect(page.locator('#ah-d-inspect')).not.toHaveClass(/talking/);
    const input = page.locator('#ah-talk-input');
    await expect(input).toHaveValue('make [1] this look like [2] that one');
    await expect(input).toBeFocused();
    await expect(card(page).locator('.tk-hl mark')).toHaveCount(2);
    await expect(page.locator('#ah-talk-kind')).toHaveText('Talk & point · 2 elements');
    await expect(page.locator('#ah-layer-talk .ah-batch-num')).toHaveCount(2);
    // A click while talking adds; it never selects.
    await expect(page.locator('#ah-pill')).toBeHidden();
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '02-talk-and-point.png') });

    await card(page).locator('[data-act=send]').click();
    await expect(card(page)).toBeHidden();
    await expect(page.locator('#ah-layer-talk .ah-batch-num')).toHaveCount(0);
    await expect(page.locator('#ah-toast')).toContainText('Sent to Claude Code · 2 elements');
    const task = await findTask(api, (t) => t.payload?.display === 'Talk & point · 2 elements' && t.instruction === 'make [1] this look like [2] that one');
    expect(task.type).toBe('pinned-stack');
    expect(task.payload.prompt).toContain('[1] is element 1');
    // Element 1 is the first one clicked, element 2 the second.
    const p: string = task.payload.prompt;
    const [one, two] = [p.indexOf('## [1] '), p.indexOf('## [2] ')];
    expect(one).toBeGreaterThan(0);
    expect(p.slice(one, two)).toContain('hero-secondary-cta');
    expect(p.slice(two)).toContain('hero-primary-cta');
  });

  test('a tap keeps it listening; clicking an element again takes it out; deleting a chip drops it; Esc closes with Undo', async ({ page }) => {
    await scriptedSpeech(page);
    await openDemo(page);
    await consented(page);
    await startInspect(page);
    await restPointer(page);

    await page.keyboard.press(' ');
    await expect.poll(() => phase(page)).toBe('listen');
    await expect(page.locator('#ah-talk-howstop')).toContainText('tap to stop');
    await say(page, 'swap');
    await clickHost(page, '#hero-primary-cta');
    await clickHost(page, '#hero-secondary-cta');
    await clickHost(page, '#hero-primary-cta'); // again: out, and the other one becomes 1
    await expect(page.locator('#ah-talk-refs li')).toHaveCount(1);
    await say(page, 'swap these', true);
    await page.keyboard.press(' '); // tap again: stop
    await expect.poll(() => phase(page)).toBe('review');
    const input = page.locator('#ah-talk-input');
    await expect(input).toHaveValue('swap [1] these');
    await clickHost(page, '#hero-primary-cta');
    await expect(input).toHaveValue('swap [1] these [2] ');

    // Backspace right after [2] removes the whole chip and its element.
    await input.focus();
    await page.keyboard.press('End');
    await page.keyboard.press('Backspace'); // the trailing space
    await page.keyboard.press('Backspace'); // [2]
    await expect(input).toHaveValue('swap [1] these ');
    await expect(page.locator('#ah-talk-refs li')).toHaveCount(1);

    // Esc closes; the toast brings the draft back.
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
    await expect(page.locator('#ah-toast')).toContainText('Draft closed');
    await page.locator('#ah-toast [data-act]').click();
    await expect.poll(() => phase(page)).toBe('review');
    await expect(input).toHaveValue('swap [1] these ');
    await expect(page.locator('#ah-talk-refs li')).toHaveCount(1);
  });

  test('first use asks before it listens; Space never presses a focused button', async ({ page }) => {
    await scriptedSpeech(page);
    await openDemo(page);
    await startInspect(page);
    await restPointer(page);
    // A dock button has the keyboard focus: Space must not press it.
    await page.locator('#ah-d-comment').focus();
    await page.keyboard.down(' ');
    await expect.poll(() => phase(page)).toBe('consent');
    await expect(card(page)).toContainText('Agent Hover never receives or stores audio');
    await page.keyboard.up(' ');
    await expect(page.locator('#ah-d-comment')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#ah-d-inspect')).toHaveAttribute('aria-pressed', 'true');
    await card(page).locator('[data-act=consent]').click();
    await expect(card(page)).toBeHidden();
    await expect(page.locator('#ah-toast')).toContainText('Voice is on');
    expect(await page.evaluate(() => localStorage.getItem('agent_hover_voice_ok'))).toBe('yes');
    // Now it listens straight away.
    await page.keyboard.down(' ');
    await expect.poll(() => phase(page)).toBe('listen');
    await page.keyboard.up(' ');
  });

  test('a blocked microphone says how to fix it, and offers typing', async ({ page }) => {
    await scriptedSpeech(page);
    await openDemo(page);
    await consented(page);
    await startInspect(page);
    await restPointer(page);
    await page.keyboard.press(' ');
    await expect.poll(() => phase(page)).toBe('listen');
    await page.evaluate(() => (window as any).__fail('not-allowed'));
    await expect.poll(() => phase(page)).toBe('blocked');
    await expect(card(page)).toContainText('The microphone is blocked');
    await expect(page.locator('#ah-toast')).toBeHidden();
    await card(page).locator('[data-act=type]').click();
    await expect.poll(() => phase(page)).toBe('review');
    await expect(page.locator('#ah-talk-input')).toBeFocused();
  });

  test('the mic in Ask: the selection is [1], clicks while it listens add [2]; the 0.2.1 mic is otherwise unchanged', async ({ page, request }) => {
    await scriptedSpeech(page);
    await openDemo(page);
    await consented(page);
    const api = bridge(request);
    await api.post('/agent/presence', { client: 'claude-code' });
    await selectHost(page, '#hero-primary-cta');
    await page.locator('#ah-pill-ask').click();
    await page.locator('#ah-comp-mic').click();
    await say(page, 'make this match');
    await clickHost(page, '#hero-secondary-cta');
    await say(page, 'make this match that', true);

    const input = page.locator('#ah-comp-input');
    await expect(input).toHaveValue('make this match [2] that');
    await expect(page.locator('#ah-composer')).toBeVisible();
    await expect(page.locator('#ah-comp-refs li')).toHaveCount(2);
    await expect(page.locator('#ah-pill-name')).toContainText('Book a demo');

    // Removing [2] takes it out of the sentence too.
    await page.locator('#ah-comp-refs [data-remove="1"]').click();
    await expect(input).toHaveValue('make this match that');
    await expect(page.locator('#ah-comp-refs')).toBeHidden();

    await clickHost(page, '#hero-secondary-cta');
    await expect(input).toHaveValue('make this match that [2]');
    await page.locator('#ah-comp-mic').click(); // stop
    await page.locator('#ah-comp-send').click();
    const task = await findTask(api, (t) => t.payload?.display === 'Talk & point · 2 elements' && /^make this match .*\[2\]/.test(t.instruction || ''));
    const p: string = task.payload.prompt;
    expect(p.slice(p.indexOf('## [1] '), p.indexOf('## [2] '))).toContain('hero-primary-cta');
  });

  test('long element names shorten in their chips: the text, close and send all stay inside the card', async ({ page }) => {
    await scriptedSpeech(page);
    await openDemo(page);
    await consented(page);
    await page.locator('#product-preview').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await startInspect(page);
    await restPointer(page);
    await page.keyboard.press(' ');
    await expect.poll(() => phase(page)).toBe('listen');
    await say(page, 'this and there you are a frame needs an upgrade it should be half of what it is now, not fully, so it should fade away like this one does', true);
    await clickHost(page, '#product-preview header', { fx: 0.3 });
    await clickHost(page, '#product-preview aside', { fy: 0.3 });
    await expect(page.locator('#ah-talk-refs li')).toHaveCount(2);
    await page.keyboard.press(' ');
    await expect.poll(() => phase(page)).toBe('review');
    const box = (await card(page).boundingBox())!;
    const inside = async (sel: string) => {
      for (const b of await card(page).locator(sel).all()) {
        if (!(await b.isVisible())) continue;
        const r = (await b.boundingBox())!;
        expect(r.x, sel).toBeGreaterThanOrEqual(box.x);
        expect(r.x + r.width, sel).toBeLessThanOrEqual(box.x + box.width + 0.5);
      }
    };
    await inside('[data-act=close]');
    await inside('[data-act=send]');
    await inside('#ah-talk-input');
    await inside('#ah-talk-refs li');
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '02-talk-long.png') });
  });

  test('without speech recognition, Space opens the box for typing and clicks add the numbers', async ({ page, request }) => {
    await page.addInitScript(() => {
      delete (window as any).SpeechRecognition;
      delete (window as any).webkitSpeechRecognition;
    });
    await openDemo(page);
    const api = bridge(request);
    await api.post('/agent/presence', { client: 'claude-code' });
    await startInspect(page);
    await restPointer(page);
    await page.keyboard.press(' ');
    await expect.poll(() => phase(page)).toBe('review');
    await expect(page.locator('#ah-talk-kind')).toHaveText('Type & point');
    await expect(card(page).locator('[data-act=mic]')).toBeHidden();
    const input = page.locator('#ah-talk-input');
    await input.blur();
    await clickHost(page, '#hero-primary-cta');
    await clickHost(page, '#hero-secondary-cta');
    await expect(input).toHaveValue('[1] [2] ');
    await input.fill('swap [1] and [2]');
    await card(page).locator('[data-act=send]').click();
    await findTask(api, (t) => t.instruction === 'swap [1] and [2]');
    await page.keyboard.press(' ');
    await expect(card(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(card(page)).toBeHidden();
  });
});
