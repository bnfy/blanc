import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function open(t, width, options = {}) {
  const page = await browser.newPage({ viewport: { width, height: 860 }, reducedMotion: 'reduce', ...options });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(6500);
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  assert.equal((await page.goto(base + '/features/sync')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Sync previews local copies and leaves remote tabs in place at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, {hasTouch: touch});
    const activate = item => touch ? item.tap() : item.click();
    const demo = page.locator('.sync-demo');
    const output = demo.locator('output span');
    const onLaptop = demo.locator('details').first();
    assert.equal(await page.locator('.dl-brand').getAttribute('href'), '/');
    assert.equal(await page.locator('.dl-header a[href="/features"]').count(), 1);
    await page.locator('.sync-art img').evaluate(img => img.decode());
    await activate(page.locator('a[href="#try-sync"]'));
    assert.equal(await output.innerText(), 'New tab');
    const height = await demo.evaluate(el => el.offsetHeight);
    const first = onLaptop.locator('button').first();
    await activate(first);
    assert.equal(await output.innerText(), 'Lisbon weekend');
    assert.equal(await onLaptop.locator('button:visible').count(), 3);
    assert.equal(await first.innerText(), 'Lisbon weekend');
    await activate(demo.locator('summary').last());
    assert.equal(await output.innerText(), 'Lisbon weekend');
    assert.equal(await demo.locator('details[open]').count(), 1);
    const rows = demo.locator('button:visible');
    assert.equal(await rows.count(), 3);
    assert.ok(await rows.evaluateAll(items => items.every(el => el.offsetHeight >= 44)));
    await activate(rows.first());
    assert.equal(await output.innerText(), 'Blanc on GitHub');
    assert.equal(await output.locator('img').getAttribute('src'), '/favicons/github.com.ico');
    assert.equal(await output.evaluate(el => getComputedStyle(el).animationName), 'none');
    await demo.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(await demo.evaluate(el => el.offsetHeight), height, 'opening a tab keeps the example in place');
    assert.equal(await page.context().pages().length, 1);
    assert.equal(page.url(), base + '/features/sync#try-sync');
  });
}

test('Sync retains device lists, setup and limitations without scripts', async t => {
  const page = await open(t, 390, {javaScriptEnabled: false});
  await page.locator('.sync-demo summary').last().press('Enter');
  assert.ok(await page.getByText('CSS animation').isVisible());
  assert.ok(await page.locator('.sync-demo output').isHidden());
  assert.equal(await page.locator('.sync-setup li').count(), 4);
  assert.ok(await page.getByText(/iPhone or iPad pairing/).isVisible());
  await page.getByText('Can I send just one page?').click();
  assert.ok(await page.getByText('/send Laptop').isVisible());
  await page.getByText('Can I save a recovery code?').click();
  assert.ok(await page.getByText(/can’t export a recovery code/).isVisible());
  await page.getByText('How is sharing a Space different?').click();
  await page.locator('a[href="/features/spaces"]').click();
  await page.waitForURL(base + '/features/spaces');
});

test('Sync keeps anchors, keyboard access, canonical URL, social image and guide links', async t => {
  const page = await open(t, 1280, {reducedMotion: 'no-preference'});
  for (const id of ['title', 'what-title', 'behavior-title', 'note-title', 'close-title']) {
    assert.equal(await page.locator('#sync-' + id).count(), 1);
  }
  const card = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(new URL(card).pathname, '/feature-sync.png');
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day/features/sync');
  assert.equal(await page.locator('.guide-end [data-feature="sync"]').getAttribute('href'), '/download#betas');
  const tab = page.locator('.sync-drawer button').nth(1);
  await tab.press('Enter');
  assert.equal(await tab.evaluate(el => document.activeElement === el && getComputedStyle(el).outlineStyle), 'solid');
  const local = page.locator('output.sync-local span');
  assert.equal(await local.innerText(), 'Tram routes');
  assert.equal(await local.evaluate(el => getComputedStyle(el).animationName), 'sync-arrive');
  await page.locator('a[href="/support#sync"]').click();
  await page.locator('#sync a[href="/features/sync"]').click();
  await page.waitForURL(base + '/features/sync');
});
