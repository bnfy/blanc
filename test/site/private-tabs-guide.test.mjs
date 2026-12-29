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
  assert.equal((await page.goto(base + '/features/private-tabs')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Private tabs share a sample account and leave the regular tab alone at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, { hasTouch: touch, javaScriptEnabled: width !== 320 });
    assert.equal(await page.locator('.dl-brand').getAttribute('href'), '/');
    await page.locator('.private-art img').evaluate(img => img.decode());
    await page.locator('a[href="#try-private"]').click();
    const demo = page.locator('.private-demo');
    const use = item => touch ? item.tap() : item.click();
    const select = name => use(demo.getByRole('radio', { name }));
    const status = demo.getByRole('status');
    const account = demo.getByRole('checkbox');
    const height = await demo.evaluate(el => el.offsetHeight);
    assert.ok(await demo.getByRole('radio', { name: 'Private 1' }).isChecked());
    assert.equal(await status.innerText(), 'Signed out');
    assert.ok(await account.evaluate(el => el.offsetHeight >= 44));
    await use(demo.getByRole('checkbox', { name: 'Sign in as Jules' }));
    await select('Private 2');
    assert.match(await status.innerText(), /Signed in as Jules$/);
    assert.equal(await demo.evaluate(el => el.offsetHeight), height);
    await select('Regular');
    assert.match(await status.innerText(), /Signed in as Mina$/);
    assert.equal(await account.count(), 0);
    assert.equal(await demo.evaluate(el => el.offsetHeight), height);
    await select('Private 2');
    assert.ok(await account.isChecked());
    await use(demo.getByRole('checkbox', { name: 'Sign out' }));
    await select('Private 1');
    assert.equal(await status.innerText(), 'Signed out');
    assert.equal(await page.locator('.private-pill').evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(page.url(), base + '/features/private-tabs#try-private');
  });
}

test('Private Tabs supports keyboard switching, focus and sign-out', async t => {
  const page = await open(t, 1216, { reducedMotion: 'no-preference' });
  const demo = page.locator('.private-demo');
  const account = demo.getByRole('checkbox');
  await demo.getByRole('radio', { name: 'Private 1' }).press('ArrowRight');
  assert.ok(await demo.getByRole('radio', { name: 'Private 2' }).isChecked());
  const focusStyle = item => item.evaluate(el => [
    document.activeElement === el, getComputedStyle(el.closest('label')).outlineStyle,
  ]);
  assert.deepEqual(await focusStyle(demo.getByRole('radio', { name: 'Private 2' })), [true, 'solid']);
  await account.press('Space');
  assert.ok(await account.isChecked());
  assert.deepEqual(await focusStyle(account), [true, 'solid']);
  await account.press('Space');
  assert.equal(await demo.getByRole('status').innerText(), 'Signed out');
  assert.equal(await page.locator('.private-pill').evaluate(el => getComputedStyle(el).animationName), 'private-float');
});

test('Private Tabs preserves anchors, desktop instructions, privacy limits and sharing', async t => {
  const page = await open(t, 390, { javaScriptEnabled: false });
  for (const id of ['private-title', 'private-behavior-title', 'private-use-title', 'private-note-title', 'private-close-title']) {
    assert.equal(await page.locator('#' + id).count(), 1);
  }
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day/features/private-tabs');
  const card = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(new URL(card).pathname, '/feature-private-tabs.png');
  await page.locator('a[href="#private-use-title"]').click();
  assert.equal(page.url(), base + '/features/private-tabs#private-use-title');
  for (const text of ['/private', '⌘ Shift N', 'Ctrl Shift N', 'Quit Blanc']) {
    assert.ok(await page.getByText(text, { exact: true }).isVisible());
  }
  await page.locator('#private-note-title').click();
  assert.ok(await page.getByText('Files you download stay on your device', { exact: false }).isVisible());
  assert.ok(await page.locator('main a[href="/privacy#what-stays-on-your-device"]').isVisible());
  assert.equal(await page.locator('.guide-end a[data-feature="private-tabs"]').getAttribute('href'), '/download#betas');
});
