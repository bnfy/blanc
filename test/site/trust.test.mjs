import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
  const response = await page.goto(baseURL + '/trust');
  assert.equal(response.status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

test('the privacy guide retains incoming links and the compact Blanc 2 navigation', async t => {
  const page = await open(t, 1440);
  assert.deepEqual((await page.locator('.dl-header nav a').allTextContents()).map(s => s.trim()), ['Features', 'Blancmail', 'Support']);
  assert.equal(await page.locator('.horizon-fallback').isVisible(), true);
  assert.equal(await page.locator('.horizon-canvas').count(), 0);
  assert.equal(await page.locator('#measurement[open]').count(), 1);
  assert.equal(await page.locator('#security-audit-title').isVisible(), true);
  for (const id of ['engine', 'security', 'ad-blocking', 'private-tabs', 'blocking-memory-title']) {
    assert.equal(await page.locator('#' + id).count(), 1, id);
  }
  for (const id of ['controls', 'connections', 'release-verification-title', 'security-audit-title']) {
    const selector = '.trust-nav a[href="#' + id + '"]';
    await page.locator(selector).click();
    await page.locator(selector + '[aria-current="location"]').waitFor();
    assert.equal(new URL(page.url()).hash, '#' + id);
    const title = await page.locator('#' + id + ' h2').boundingBox();
    const nav = await page.locator('.trust-nav').boundingBox();
    assert.ok(title.y >= nav.y + nav.height && title.y < 840, id);
  }
  const links = await page.locator('main a[href^="/"]').evaluateAll(anchors => anchors.map(a => a.getAttribute('href')));
  for (const href of new Set(links)) {
    const url = new URL(href, baseURL);
    const res = await page.request.get(url.href);
    assert.equal(res.status(), 200, href);
    if (url.hash) assert.ok((await res.text()).includes('id="' + url.hash.slice(1) + '"'), href);
  }
});

test('links from the search index open the right privacy answer', async t => {
  const page = await open(t, 390);
  const index = await (await page.request.get(baseURL + '/search-index.json')).json();
  const answers = index.filter(entry => entry.url.startsWith('/trust#'));
  assert.ok(answers.some(entry => entry.url === '/trust#diagnostics'));
  for (const { url } of answers) {
    await page.goto(baseURL + url);
    await page.locator(url.slice('/trust'.length) + '[open] > p').first().waitFor();
  }
});

test('the suggestion example distinguishes typing from submitting without contacting a provider', async t => {
  for (const [width, javaScriptEnabled] of [[390, true], [320, false]]) {
    const page = await open(t, width, { javaScriptEnabled });
    const sent = [];
    page.on('request', request => {
      if (['xhr', 'fetch', 'document'].includes(request.resourceType()) || /bike/i.test(request.url())) sent.push(request.url());
    });
    for (const mode of ['off', 'private', 'on']) {
      await page.locator('label[for=example-' + mode + ']').click();
      assert.ok(await page.locator('#example-' + mode).isChecked());
      assert.deepEqual(await page.locator('.trust-search dd:visible').allTextContents(), [
        mode === 'on' ? '“bike” may be sent' : 'No suggestion request', '“bike routes” is sent',
      ]);
    }
    await page.locator('#example-on').focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await page.locator('#example-off').isChecked());
    assert.deepEqual(sent, []);
  }
});

test('each published download has its own release link, filename and checksum, including without scripts', async t => {
  const page = await open(t, 320, { javaScriptEnabled: false });
  const rows = page.locator('.trust-files details');
  assert.equal(await rows.count(), 3);
  for (const [i, suffix] of ['', '-windows', '-linux'].entries()) {
    const release = JSON.parse(readFileSync(new URL('../../site/src/data/blanc-beta' + suffix + '.json', import.meta.url)));
    const files = release.packages || [release.dmg || release.setup];
    const row = rows.nth(i);
    await row.locator('summary').click();
    assert.ok((await row.locator('summary').textContent()).includes('Build ' + release.build));
    assert.equal(await row.locator('a').getAttribute('href'), release.releaseUrl);
    assert.deepEqual(await row.locator('dt').allTextContents(), files.map(f => f.name));
    assert.deepEqual(await row.locator('dd code:visible').allTextContents(), files.map(f => f.sha256));
  }
  assert.equal(await rows.locator('code').count(), 6);
  for (const width of [320, 390, 768, 820, 1440]) {
    await page.setViewportSize({ width, height: 840 });
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll(
      '.trust-nav, .trust-search, .trust-files dd, .trust-files dt, .trust-intro h1, .trust-search label'
    )].filter(el => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > innerWidth)
      .map(el => el.outerHTML.slice(0, 70))), [], width + 'px');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
});
