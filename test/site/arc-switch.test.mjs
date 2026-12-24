import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function open(t, width, options = {}) {
  const page = await browser.newPage({ viewport: { width, height: 840 }, reducedMotion: 'reduce', ...options });
  t.after(() => page.close());
  page.setDefaultTimeout(5000);
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  await page.goto(baseURL + '/arc-alternative');
  await page.evaluate(() => document.fonts.ready);
  return page;
}

test('the same eight Arc pins move from one column into the Island and back', async t => {
  const page = await open(t, 1280, { reducedMotion: 'no-preference' });
  const demo = page.locator('.arc-switch');
  const layout = () => demo.evaluate(async figure => {
    await Promise.all(figure.getAnimations({ subtree: true }).map(a => a.finished));
    const rects = [...figure.querySelectorAll('.move-pins img')].map(img => img.getBoundingClientRect());
    return ['x', 'y'].map(axis => new Set(rects.map(rect => Math.round(rect[axis]))).size);
  });
  assert.equal(await demo.getAttribute('data-show'), 'arc');
  assert.equal(await demo.locator('.move-pins').evaluate(el => el.inert), true);
  assert.deepEqual(await layout(), [1, 8]);
  const pins = await demo.locator('.move-pins img').elementHandles();
  assert.equal(pins.length, 8);
  await page.waitForSelector('.arc-switch[data-show="blanc"]', { timeout: 6000 });
  assert.deepEqual(await layout(), [4, 2]);
  for (const pin of pins) assert.ok(await pin.evaluate(img => img.isConnected && img.naturalWidth > 0));
  await page.setViewportSize({ width: 390, height: 840 });
  const fits = await demo.evaluate(async figure => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const shell = figure.querySelector('.move-shell').getBoundingClientRect();
    return [...figure.querySelectorAll('.move-pins button')].every(pin => {
      const box = pin.getBoundingClientRect();
      return box.left >= shell.left && box.right <= shell.right && box.top >= shell.top && box.bottom <= shell.bottom;
    });
  });
  assert.ok(fits, 'tiles follow the Island immediately on resize');
  await demo.locator('[data-side="arc"]').click();
  assert.deepEqual(await layout(), [1, 8]);
  await demo.locator('[data-side="blanc"]').click();
  assert.deepEqual(await layout(), [4, 2]);
});

test('reduced motion opens directly on Blanc and supports keyboard selection on a phone', async t => {
  const page = await open(t, 390);
  const demo = page.locator('.arc-switch');
  assert.equal(await demo.getAttribute('data-show'), 'blanc');
  await demo.getByRole('button', { name: 'Arc sidebar' }).press('Enter');
  assert.equal(await demo.locator('.move-pins').evaluate(el => el.inert), true);
  await demo.getByRole('button', { name: 'Blanc 2' }).press('Space');
  assert.equal(await demo.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  await demo.getByRole('button', { name: 'Notion' }).press('Enter');
  assert.equal(await demo.locator('.move-pins [aria-pressed="true"]').getAttribute('data-site'), 'notion.so');
  assert.equal(await demo.locator('mark').textContent(), 'notion.so');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
});

test('without scripting the guide, two beta links and all original anchors remain available', async t => {
  const page = await open(t, 320, { javaScriptEnabled: false });
  assert.equal(await page.locator('.arc-switch figcaption').isVisible(), false);
  assert.equal(await page.locator('.move-pins[inert] img').count(), 8);
  assert.equal(await page.locator('main a[href="/download#betas"]').count(), 2);
  for (const id of ['arc-title', 'arc-move-title', 'arc-before-title', 'arc-carry-title', 'arc-close-title']) {
    assert.ok(await page.locator('#' + id).isVisible(), id);
  }
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 320);
  await page.locator('a[href="#arc-move-title"]').click();
  assert.match(page.url(), /#arc-move-title$/);
  assert.match(await page.locator('.arc-steps').innerText(), /StorableSidebar\.json/);
});
