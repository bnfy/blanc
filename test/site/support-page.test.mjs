// BLANC_SITE_URL=http://127.0.0.1:4324 node --test test/site/support-page.test.mjs
// The Support page's product tabs (redesign of November 23, 2026): radios
// switch panels in CSS, answers.js follows deep links into the right tab,
// searches every tab and honors ?product=.
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { chromium, webkit } from 'playwright';
const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });
async function open(path, { width = 1440, javaScriptEnabled = true, userAgent } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, reducedMotion: 'reduce', javaScriptEnabled, userAgent });
  const page = await context.newPage();
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  if (javaScriptEnabled) await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  await page.goto(baseURL + path);
  return { page, context };
}
const shown = page => page.evaluate(() => [...document.querySelectorAll('.support-panel')]
  .filter(panel => getComputedStyle(panel).display !== 'none').map(panel => panel.dataset.panel));

test('the Blanc 2 tab shows first and each tab switches its panel, without scripting too', async () => {
  for (const javaScriptEnabled of [true, false]) {
    const { page, context } = await open('/support', { javaScriptEnabled });
    try {
      assert.deepEqual(await shown(page), ['beta'], `scripting ${javaScriptEnabled}`);
      for (const product of ['iphone', 'beta', 'mail', 'desktop']) {
        await page.locator(`label[data-product="${product}"]`).click();
        assert.deepEqual(await shown(page), [product], `${product}, scripting ${javaScriptEnabled}`);
      }
    } finally { await context.close(); }
  }
});

test('deep links open the right tab and answer', async () => {
  for (const [path, id, product] of [
    ['/support#beta-player', 'beta-player', 'beta'],
    ['/support#beta-import', 'beta-import', 'beta'],
    ['/support#android-get', 'android-get', 'iphone'],
    ['/support#extensions', 'extensions', 'desktop'],
    ['/support#updates', 'updates', 'desktop'],
    ['/support#glance', 'glance', 'desktop'],
    ['/support#iphone-pair', 'iphone-pair', 'iphone'],
    ['/support?product=mail#beta-updates', 'beta-updates', 'beta'],
    ['/faq#bookmark-import', 'bookmark-import', 'desktop'],
  ]) {
    const { page, context } = await open(path);
    try {
      await page.waitForFunction(target => document.getElementById(target)?.open, id);
      assert.deepEqual(await shown(page), [product], path);
    } finally { await context.close(); }
  }
});

test('?product= and an iPhone choose the opening tab, and choosing a tab updates the address', async () => {
  let { page, context } = await open('/support?product=beta');
  try {
    assert.deepEqual(await shown(page), ['beta']);
    await page.locator('label[data-product="mail"]').click();
    assert.equal(new URL(page.url()).searchParams.get('product'), 'mail');
    await page.locator('label[data-product="desktop"]').click();
    assert.equal(new URL(page.url()).searchParams.get('product'), 'desktop');
    await page.locator('label[data-product="beta"]').click();
    assert.equal(new URL(page.url()).searchParams.has('product'), false);
  } finally { await context.close(); }
  ({ page, context } = await open('/support', { width: 390, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.4 Mobile/15E148 Safari/604.1' }));
  try {
    assert.deepEqual(await shown(page), ['iphone']);
  } finally { await context.close(); }
});

test('search finds answers in every tab and clearing it restores the chosen tab', async () => {
  const { page, context } = await open('/support');
  try {
    await page.locator('#answer-search').fill('pair');
    await page.waitForFunction(() => !document.getElementById('iphone-pair').hidden);
    assert.ok((await shown(page)).includes('iphone'));
    assert.equal(await page.locator('#iphone-pair').isVisible(), true);
    assert.equal(await page.locator('.support-tabs').isVisible(), false);
    await page.locator('#clear-search').click();
    assert.deepEqual(await shown(page), ['beta']);
    assert.equal(await page.locator('.support-tabs').isVisible(), true);
  } finally { await context.close(); }
});

test('the tabs fit a phone without scrolling sideways', async () => {
  const { page, context } = await open('/support', { width: 390 });
  try {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    for (const product of ['desktop', 'iphone', 'beta', 'mail']) {
      assert.equal(await page.locator(`label[data-product="${product}"]`).isVisible(), true, product);
    }
  } finally { await context.close(); }
});

test('while searching, no hidden tab can take keyboard focus', async () => {
  const { page, context } = await open('/support');
  try {
    await page.locator('#answer-search').fill('sync');
    await page.waitForFunction(() => document.querySelector('[data-support-products]').hasAttribute('data-searching'));
    const focusable = await page.evaluate(() => [...document.querySelectorAll('input[name="support-product"]')]
      .some(radio => radio.checkVisibility()));
    assert.equal(focusable, false);
  } finally { await context.close(); }
});

test('a crafted ?product= value leaves deep links working', async () => {
  const { page, context } = await open('/support?product=%22#updates');
  try {
    await page.waitForFunction(() => document.getElementById('updates')?.open);
    assert.deepEqual(await shown(page), ['desktop']);
  } finally { await context.close(); }
});

test('choosing a tab after a deep link makes the address reopen that tab', async () => {
  const { page, context } = await open('/support#iphone-pair');
  try {
    await page.waitForFunction(() => document.getElementById('iphone-pair')?.open);
    assert.equal(new URL(page.url()).searchParams.get('product'), 'iphone');
    await page.locator('label[data-product="mail"]').click();
    const url = new URL(page.url());
    assert.equal(url.hash, '');
    assert.equal(url.searchParams.get('product'), 'mail');
  } finally { await context.close(); }
});

test('without scripting, a deep link into another tab shows that tab', async () => {
  const { page, context } = await open('/support#iphone-pair', { javaScriptEnabled: false });
  try {
    assert.deepEqual(await shown(page), ['iphone']);
  } finally { await context.close(); }
});

test('Support search ranks questions first, labels products, handles zero hits and restores each group', async () => {
  const { page, context } = await open('/support?product=desktop');
  try {
    const search = page.getByRole('searchbox', { name: 'Search Support' });
    const original = await page.locator('[data-search-topic]').evaluateAll(rows => rows.map(row => row.id));
    await search.fill('extensions');
    const matches = page.locator('[data-search-topic]:visible');
    assert.equal(await matches.first().getAttribute('id'), 'beta-extensions');
    assert.equal(await page.locator('#search-count').innerText(), (await matches.count()) + ' matching topics');
    assert.deepEqual(await page.locator('.support-panel-label:visible').allInnerTexts(), ['Blanc 2 beta', 'Blanc 1']);
    await search.press('Enter');
    assert.ok(await page.locator('#beta-extensions > summary:focus').count());
    await page.keyboard.press('Enter');
    assert.ok(await page.locator('#beta-extensions[open]').count());
    await search.fill('Spotify');
    assert.ok(await page.locator('#beta-player').isVisible());
    assert.equal(await page.locator('#beta-player a').getAttribute('href'), '/player');
    await search.fill('xyz-no-such-answer');
    assert.equal(await page.locator('#search-count').innerText(), '0 matching topics');
    assert.ok(await page.locator('#search-empty').isVisible());
    await page.locator('#clear-search').click();
    assert.deepEqual(await shown(page), ['desktop']);
    assert.deepEqual(await page.locator('[data-search-topic]').evaluateAll(rows => rows.map(row => row.id)), original);
    await page.locator('#extensions summary').click();
    await page.locator('#extensions a[href="#beta-extensions"]').click();
    await page.locator('#beta-extensions[open]').waitFor({ state: 'visible', timeout: 4000 });
    assert.deepEqual(await shown(page), ['beta']);
  } finally { await context.close(); }
});

test('Android opens mobile help and the shared Support navigation stays usable', async () => {
  const { page, context } = await open('/support', { width: 320, userAgent: 'Mozilla/5.0 (Linux; Android 15)' });
  try {
    assert.deepEqual(await shown(page), ['iphone']);
    assert.equal(await page.locator('#android-get a').getAttribute('href'), '/download#android');
    assert.equal(await page.locator('.dl-header a[href="/mail"]').innerText(), 'Blancmail');
    assert.ok(await page.locator('[data-site-search]').isVisible());
    assert.ok(await page.locator('#end-toggle').isVisible());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  } finally { await context.close(); }
});

test('the nested command directory keeps its own disclosure and fits a phone', async () => {
  const { page, context } = await open('/support#command-palette', { width: 320 });
  try {
    const commands = page.locator('#command-palette .feature-command-directory summary');
    await commands.waitFor({ state: 'visible' });
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    assert.ok(await fits());
    await commands.click();
    assert.ok(await page.locator('#command-palette dl').isVisible());
    assert.ok(await fits());
  } finally { await context.close(); }
});
