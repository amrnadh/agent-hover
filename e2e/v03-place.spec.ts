import { test, expect, type Page } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { bridge, openDemo, restPointer, shotsDir } from './helpers/overlay';
import { demoDir } from './helpers/bridge';

const samples = path.resolve('demo/samples');

/** Tasks a test sent, removed afterwards so the next test (or browser) starts with no markers or queued tasks. */
const created: string[] = [];
test.afterEach(async ({ request }) => {
  if (created.length) await bridge(request).post('/agent/tasks/remove', { ids: created.splice(0) });
});

/** Drop a sample file at a point, the way a file dragged from Finder arrives. */
async function dropFile(page: Page, at: { x: number; y: number }, file: string, mime: string) {
  const b64 = fs.readFileSync(path.join(samples, file)).toString('base64');
  await page.evaluate(({ b64, name, mime, x, y }) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer();
    dt.items.add(new File([bytes], name, { type: mime }));
    const target = document.elementFromPoint(x, y) || document.body;
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: x, clientY: y }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: x, clientY: y }));
  }, { b64, name: file, mime, x: at.x, y: at.y });
}
const center = async (page: Page, sel: string) => { const b = (await page.locator(sel).first().boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

test.describe('0.3 Place', () => {
  let testimonial = '';
  let placed = '';
  let original = '';
  test.beforeAll(() => {
    testimonial = path.join(demoDir(), 'src/components/Testimonial.tsx');
    placed = path.join(demoDir(), 'public/priya-nair.png');
    original = fs.readFileSync(testimonial, 'utf8');
  });
  test.afterAll(() => { fs.writeFileSync(testimonial, original); fs.rmSync(placed, { force: true }); });

  test('drop images anywhere, move with guides, align, rotate, remove one, send; the agent builds it; Mock and Built; Undo', async ({ page, request }) => {
    test.setTimeout(90000);
    const api = bridge(request);
    await openDemo(page);
    await api.post('/agent/presence', { client: 'claude-code' });
    // High in the view, so the image lands clear of the panel on the dock (it would scroll the page up).
    await page.locator('#testimonial-avatar').evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 200));
    await page.waitForTimeout(300);

    await page.locator('#ah-d-place').click();
    const pal = page.locator('#ah-place-sheet');
    const send = page.locator('#ah-d-changes [data-a=send]');
    await expect(pal).toBeVisible();
    await expect(pal).toContainText('Add an image');

    // Drop the photo right on the avatar: it lands there, selected, with its frame and a tag saying where it sits.
    const avatar = await center(page, '#testimonial-avatar');
    await dropFile(page, avatar, 'priya-nair.png', 'image/png');
    const item = page.locator('.ah-ph');
    await expect(item).toHaveCount(1);
    await expect(page.locator('#ah-place-frame')).toBeVisible();
    await expect(page.locator('#ah-place-tag')).toContainText('On ');
    const ib = (await item.boundingBox())!;
    expect(Math.abs(ib.x + ib.width / 2 - avatar.x)).toBeLessThan(3);

    // Drag it: smart guides show while it snaps to what's around it.
    await page.mouse.move(ib.x + ib.width / 2, ib.y + ib.height / 2);
    await page.mouse.down();
    await page.mouse.move(ib.x + ib.width / 2 + 40, ib.y + ib.height / 2 + 2, { steps: 6 });
    await expect(page.locator('#ah-guide-v, #ah-guide-h').first()).toBeAttached();
    await page.mouse.up();

    // Resize from a corner.
    const se = (await page.locator('#ah-place-frame i[data-c=se]').boundingBox())!;
    await page.mouse.move(se.x + 4, se.y + 4);
    await page.mouse.down();
    await page.mouse.move(se.x - 180, se.y + 4, { steps: 6 });
    await page.mouse.up();
    const small = (await item.boundingBox())!;
    expect(small.width).toBeLessThan(ib.width);

    // Align it on the element under it, then rotate: both in ⋯.
    await pal.locator('[data-a=menu]').click();
    await page.locator('#ah-place-menu [data-pm=align]').click();
    await page.locator('#ah-pal-pop [data-al=mc]').click();
    await expect(page.locator('#ah-place-tag')).toContainText('center');
    await pal.locator('[data-a=menu]').click();
    await page.locator('#ah-place-menu [data-pm=rot]').click();
    await expect(page.locator('#ah-place-tag')).toContainText('rotated 90°');
    await pal.locator('[data-a=more]').click();
    await page.locator('#ah-place-alt').fill('Priya Nair');
    await page.keyboard.press('Enter');
    await restPointer(page);
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '01-place.png') });

    // A second image elsewhere; then Delete removes the selected one.
    // Dropped on the selected image it would be another version of it; anywhere else it's a new one.
    await dropFile(page, { x: 90, y: 120 }, 'copperleaf.svg', 'image/svg+xml');
    await expect(item).toHaveCount(2);
    await expect(send.locator('.c')).toHaveText('2');
    await page.keyboard.press('Delete');
    await expect(item).toHaveCount(1);
    await expect(send.locator('.c')).toHaveText('1');

    // Send (in the dock) opens a card listing each image and where it goes; its own Send sends.
    await send.click();
    const sendCard = page.locator('#ah-send-card');
    await expect(sendCard.locator('.ah-prows li')).toHaveCount(1);
    await expect(sendCard.locator('.ah-prows li')).toContainText('priya-nair.png');
    await sendCard.locator('[data-a=send]').click();
    await expect(item).toHaveCount(0);
    await expect(sendCard).toBeHidden();
    let task: any = null;
    await expect.poll(async () => {
      task = (await api.get('/agent/tasks?limit=20')).tasks.find((t: any) => t.type === 'place' && t.status === 'queued');
      return !!task;
    }).toBe(true);
    created.push(task.id);
    expect(task.payload.place).toHaveLength(1);
    const asset = task.payload.place[0].assetPath as string;
    expect(asset).toMatch(/^\.agent-hover\/place\/.+\.png$/);
    expect(fs.existsSync(path.join(demoDir(), asset))).toBe(true);
    expect(task.payload.prompt).toContain(asset);
    expect(task.payload.prompt).toContain('It was aligned center');
    expect(task.payload.prompt).toContain('Rotated 90° clockwise');
    expect(task.payload.prompt).toContain('Alt text: “Priya Nair”');
    expect(task.payload.prompt).toContain('`public/priya-nair.png`');

    // The "agent": claim (checkpoint), copy the file in, add the image, complete.
    expect(await api.takeTask(task.id)).toBeTruthy();
    await api.post(`/agent/tasks/${task.id}/claim`, { client: 'claude-code' });
    fs.copyFileSync(path.join(demoDir(), asset), placed);
    fs.writeFileSync(testimonial, original
      .replace('>PN</span>', '>PN<img src="/priya-nair.png" alt="Priya Nair" className="absolute inset-0 size-full rounded-full object-cover rotate-90" /></span>')
      .replace('id="testimonial-avatar" className="', 'id="testimonial-avatar" className="relative overflow-hidden '));
    await expect(page.locator('#testimonial-avatar img[alt="Priya Nair"]')).toBeVisible({ timeout: 15000 });
    const done = await api.post(`/agent/tasks/${task.id}/complete`, { summary: 'Added the photo.' });
    expect(done.task.result.filesChanged.sort()).toEqual(['public/priya-nair.png', 'src/components/Testimonial.tsx']);

    await page.locator('.ah-marker.done').first().click();
    const card = page.locator('#ah-task-card');
    await card.locator('[data-act=compare]').click();
    const captureNow = card.locator('[data-act=capture-after]');
    if (await captureNow.isVisible().catch(() => false)) await captureNow.click({ timeout: 5000 }).catch(() => {});
    await expect(card.locator('.ah-compare img')).toHaveCount(2, { timeout: 10000 });
    await expect(card.locator('.ah-compare .tag.before')).toHaveText('Mock');
    await expect(card.locator('.ah-compare .tag.after')).toHaveText('Built');
    // The card: status shape, the change waiting for you as the last step, the agent's note, choices on the right.
    await expect(card.locator('.ah-track-l b')).toHaveText('Your review');
    await expect(card.locator('.ah-said p')).toHaveText('Added the photo.');
    // Measured in one go: the card can redraw between separate reads (it did in WebKit on CI).
    const outside = await card.evaluate((c) => {
      const right = c.getBoundingClientRect().right;
      return Array.from(c.querySelectorAll('button'))
        .filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > right + 0.5; })
        .map((b) => b.outerHTML.slice(0, 80));
    });
    expect(outside).toEqual([]);
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '03-task-compare.png') });

    await card.locator('[data-act=undo]').click();
    await expect(card.locator('.ah-undo li')).toHaveCount(2);
    // Undo asks inside the card, in place of Keep / Undo / Follow up.
    await expect(card.locator('[data-act=keep]')).toBeHidden();
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '03-undo-confirm.png') });
    await card.locator('[data-act=undo-confirm]').click();
    await expect(page.locator('#ah-toast')).toContainText('Undid 2 files');
    expect(fs.existsSync(placed)).toBe(false);
    expect(fs.readFileSync(testimonial, 'utf8')).toBe(original);
    // Let the hot update land here, not in the next test's page.
    await expect(page.locator('#testimonial-avatar img')).toHaveCount(0, { timeout: 15000 });
  });

  test('gaps with Alt; ⌘-drag into the layout; undo, redo, duplicate, the menu; it survives a reload; the send card', async ({ page, request }) => {
    test.setTimeout(90000);
    const api = bridge(request);
    await openDemo(page);
    await api.post('/agent/presence', { client: 'claude-code' });
    await page.locator('#customers blockquote').evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - 140));
    await page.waitForTimeout(300);
    await page.locator('#ah-d-place').click();
    const send = page.locator('#ah-d-changes [data-a=send]');
    const item = page.locator('.ah-ph');
    const inPage = page.locator('img[data-ah-place]');
    const tag = page.locator('#ah-place-tag');

    const quote = (await page.locator('#customers blockquote').boundingBox())!;
    await dropFile(page, { x: quote.x + quote.width + 140, y: quote.y + 20 }, 'copperleaf.svg', 'image/svg+xml');
    await expect(item).toHaveCount(1);
    await expect(page.locator('#ah-place-frame')).toBeVisible();
    // Its real size arrives once the file loads, and it re-centres on the drop point: wait for that.
    await expect.poll(() => item.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await page.waitForTimeout(150);

    // Hold Alt: the gaps to what's around it, without moving it. Alt doesn't switch Inspect while it does this.
    const inspect = await page.locator('#ah-d-inspect').getAttribute('aria-pressed');
    await page.keyboard.down('Alt');
    await expect(page.locator('#ah-place-dist .ah-measure-pill').first()).toBeVisible();
    await page.keyboard.up('Alt');
    await expect(page.locator('#ah-place-dist .ah-measure-pill')).toHaveCount(0);
    await expect(page.locator('#ah-d-inspect')).toHaveAttribute('aria-pressed', inspect || 'false');

    // ⌘-drag between the quote and the name: a line shows the spot, and on release the page makes room.
    const cap0 = (await page.locator('#customers figcaption').boundingBox())!;
    const b = (await page.locator('#ah-place-frame').boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.keyboard.down('ControlOrMeta');
    await page.mouse.move(quote.x + quote.width / 2, (quote.y + quote.height + cap0.y) / 2, { steps: 8 });
    await expect(page.locator('#ah-place-ins')).toBeVisible();
    await expect(tag).toContainText('Insert after');
    await page.mouse.up();
    await page.keyboard.up('ControlOrMeta');
    await expect(inPage).toHaveCount(1);
    await expect(page.locator('#ah-place-ins')).toBeHidden();
    await expect(tag).toContainText('In the layout, after');
    await expect.poll(async () => (await page.locator('#customers figcaption').boundingBox())!.y).toBeGreaterThan(cap0.y + 20);
    // The quote is centred, so the image is too, as built code would be.
    const im = (await inPage.boundingBox())!;
    expect(Math.abs(im.x + im.width / 2 - (quote.x + quote.width / 2))).toBeLessThan(4);
    await restPointer(page);
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '02-place-layout.png') });

    // Undo puts it back where it floated; redo puts it in the layout again.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(inPage).toHaveCount(0);
    await expect(page.locator('#ah-toast')).toContainText('Undid move into the layout');
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect(inPage).toHaveCount(1);

    // ⌘D duplicates it (floating, a little down and right); right-click for the rest.
    await page.keyboard.press('ControlOrMeta+d');
    await expect(item).toHaveCount(2);
    // The frame moves onto the copy on the next frame.
    const orig = (await inPage.boundingBox())!;
    await expect.poll(async () => (await page.locator('#ah-place-frame').boundingBox())!.x - orig.x).toBeGreaterThan(10);
    const copy = (await page.locator('#ah-place-frame').boundingBox())!;
    await page.mouse.click(copy.x + copy.width / 2, copy.y + copy.height / 2, { button: 'right' });
    const menu = page.locator('#ah-place-menu');
    await expect(menu).toBeVisible();
    await expect(menu).toContainText('Put it in the layout');
    await menu.locator('[data-pm=rm]').click();
    await expect(item).toHaveCount(1);
    await expect(page.locator('#ah-toast')).toContainText('Removed');

    // A reload keeps it, in the layout, until it's sent or cleared.
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('#agent-hover-root');
    await expect(page.locator('#ah-toast')).toContainText('1 placed image restored', { timeout: 10000 });
    await expect(inPage).toHaveCount(1);
    await expect(send.locator('.c')).toHaveText('1');

    // The send card: each image with where it goes, a note, ⌘↵ sends.
    await send.click();
    const card = page.locator('#ah-send-card');
    await expect(card.locator('.ah-prows li')).toHaveCount(1);
    await expect(card.locator('.ah-prows li')).toContainText('In the layout, after');
    // The toast from the reload moves above the card instead of covering it.
    const [toastBox, cardBox] = [(await page.locator('#ah-toast').boundingBox())!, (await card.boundingBox())!];
    expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(cardBox.y + 1);
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '04-place-send.png') });
    await card.locator('#ah-send-input').fill('Keep it small');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(card).toBeHidden();
    await expect(inPage).toHaveCount(0);
    let task: any = null;
    await expect.poll(async () => {
      task = (await api.get('/agent/tasks?limit=20')).tasks.find((t: any) => t.type === 'place' && t.status === 'queued');
      return !!task;
    }).toBe(true);
    created.push(task.id);
    expect(task.payload.prompt).toContain("in the page's layout, right after the element");
    expect(task.payload.prompt).toContain('Keep it small');
    // Sent: nothing comes back on the next reload.
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('#agent-hover-root');
    await page.waitForTimeout(800);
    await expect(item).toHaveCount(0);
  });

  test('behind the text and opacity: the panel, [ and ], number keys, typing and dragging the number, a reload, the prompt', async ({ page, request }) => {
    test.setTimeout(60000);
    const api = bridge(request);
    await openDemo(page);
    await api.post('/agent/presence', { client: 'claude-code' });
    await page.locator('#hero-headline').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(300);
    await page.locator('#ah-d-place').click();
    const pal = page.locator('#ah-place-sheet');
    const item = page.locator('.ah-ph');
    const copy = page.locator('img[data-ah-place]');
    const tag = page.locator('#ah-place-tag');
    const behind = pal.locator('[data-a=behind]');
    const field = pal.locator('#ah-place-op');

    await dropFile(page, await center(page, '#hero-headline'), 'copperleaf.svg', 'image/svg+xml');
    await expect(item).toHaveCount(1);
    await expect.poll(() => item.locator('img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await expect(behind).toHaveAttribute('aria-checked', 'false');
    await expect(field).toHaveValue('100');

    // Behind the text: a copy goes into the element it sits on, under its content (z-index -1 in its own stack);
    // ours stays as the hit box, hidden. The tag says so.
    await behind.click();
    await expect(behind).toHaveAttribute('aria-checked', 'true');
    await expect(copy).toHaveCount(1);
    const host = await copy.evaluate((im) => {
      const p = im.parentElement!;
      return { z: getComputedStyle(im).zIndex, pos: getComputedStyle(im).position, iso: getComputedStyle(p).isolation, events: getComputedStyle(im).pointerEvents, hasHeadline: !!p.querySelector('#hero-headline') || p.id === 'hero-headline' };
    });
    expect(host).toEqual({ z: '-1', pos: 'absolute', iso: 'isolate', events: 'none', hasHeadline: true });
    await expect(item).toHaveClass(/behind/);
    await expect(tag).toContainText('behind its text');
    await expect(page.locator('#ah-toast')).toContainText('Behind the text of');
    // The copy sits exactly where the image was placed.
    const [a, b] = [(await item.boundingBox())!, (await copy.boundingBox())!];
    expect(Math.abs(a.x - b.x)).toBeLessThan(2);
    expect(Math.abs(a.y - b.y)).toBeLessThan(2);

    // Number keys: 4 is 40%, on the copy in the page.
    await page.keyboard.press('4');
    await expect(field).toHaveValue('40');
    await expect.poll(() => copy.evaluate((im) => getComputedStyle(im).opacity)).toBe('0.4');
    await expect(tag).toContainText('40% opacity');
    // Type a number: Enter sets it, Esc puts it back.
    await field.click();
    await page.keyboard.type('75');
    await page.keyboard.press('Enter');
    await expect(field).toHaveValue('75');
    await field.click();
    await page.keyboard.type('10');
    await page.keyboard.press('Escape');
    await expect(field).toHaveValue('75');
    await expect.poll(() => copy.evaluate((im) => getComputedStyle(im).opacity)).toBe('0.75');
    // Drag the icon: right is more, left is less.
    await expect(pal.locator('.ah-opf .knob')).toBeVisible();
    const grip = (await pal.locator('.ah-opf .knob').boundingBox())!;
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 - 30, grip.y + grip.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(field).toHaveValue('60');
    // One undo takes back the whole drag.
    await page.keyboard.press('ControlOrMeta+z');
    await expect(field).toHaveValue('75');

    // ] brings it back in front: the copy leaves and the element gets its own isolation back. [ sends it behind again.
    const anchorId = await copy.evaluate((im) => { const p = im.parentElement!; p.setAttribute('data-test-anchor', ''); return p.tagName; });
    expect(anchorId).toBeTruthy();
    await page.keyboard.press(']');
    await expect(copy).toHaveCount(0);
    await expect(behind).toHaveAttribute('aria-checked', 'false');
    expect(await page.locator('[data-test-anchor]').evaluate((p) => (p as HTMLElement).style.isolation)).toBe('');
    await page.keyboard.press('[');
    await expect(copy).toHaveCount(1);
    await restPointer(page);
    await page.screenshot({ path: path.join(shotsDir('v0.3'), '05-place-behind.png') });

    // A reload keeps both.
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('#agent-hover-root');
    await expect(page.locator('#ah-toast')).toContainText('1 placed image restored', { timeout: 10000 });
    await expect(copy).toHaveCount(1);
    await expect.poll(() => copy.evaluate((im) => getComputedStyle(im).opacity)).toBe('0.75');

    // The send card and the prompt say both.
    await page.locator('#ah-d-changes [data-a=send]').click();
    const card = page.locator('#ah-send-card');
    await expect(card.locator('.ah-prows li')).toContainText('behind its text, 75% opacity');
    await page.keyboard.press('ControlOrMeta+Enter');
    await expect(card).toBeHidden();
    await expect(copy).toHaveCount(0);
    let task: any = null;
    await expect.poll(async () => {
      task = (await api.get('/agent/tasks?limit=20')).tasks.find((t: any) => t.type === 'place' && t.status === 'queued');
      return !!task;
    }).toBe(true);
    created.push(task.id);
    expect(task.payload.prompt).toContain("- Layer: behind the element's own content");
    expect(task.payload.prompt).toContain('- Opacity: 75%.');
  });

  test('a file that is not an image or video is refused; Esc leaves the image, then closes the panel', async ({ page }) => {
    await openDemo(page);
    await page.locator('#ah-d-place').click();
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['<html></html>'], 'page.html', { type: 'text/html' }));
      document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: 300, clientY: 300 }));
    });
    await expect(page.locator('#ah-toast')).toContainText('Place takes PNG, JPG, WebP, GIF, SVG, MP4 and WebM');
    await dropFile(page, { x: 400, y: 300 }, 'priya-nair.png', 'image/png');
    await expect(page.locator('#ah-place-frame')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#ah-place-frame')).toBeHidden();
    await expect(page.locator('.ah-ph')).toHaveCount(1);
    // The × on the frame removes it too.
    const b = (await page.locator('.ah-ph').boundingBox())!;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await page.locator('#ah-place-frame .del').click();
    await expect(page.locator('.ah-ph')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('#ah-place-sheet')).toBeHidden();
  });
});
