import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { allEntries } from '../../site/src/lib/changelog-entries.mjs';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser.close());

async function openRoadmap(t, options = {}) {
  const page = await browser.newPage({ reducedMotion: 'reduce', ...options });
  t.after(() => page.close());
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort());
  assert.equal((await page.goto(base + '/roadmap')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

test('old Teams links reach Support and the pilot stays out of search and the sitemap', async t => {
  const page = await openRoadmap(t);
  assert.equal(await page.locator('#blanc-for-teams, a[href="/teams"]').count(), 0);
  assert.ok(await page.getByRole('link', { name: 'Request a feature', exact: true }).isVisible());
  for (const path of ['/teams', '/teams/']) {
    await page.goto(base + path);
    await page.waitForURL(base + '/support#contact');
    assert.ok(await page.locator('#contact').isVisible());
  }
  const results = await (await page.request.get(base + '/search-index.json')).json();
  const sitemap = await (await page.request.get(base + '/sitemap.xml')).text();
  const locations = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
  for (const urls of [results.map(doc => doc.url), locations]) {
    const paths = urls.map(url => new URL(url, base).pathname);
    assert.ok(paths.includes('/roadmap'));
    assert.ok(!paths.includes('/teams') && !paths.includes('/teams/'));
  }
});

test('Roadmap links to the latest notes for each desktop beta and both stable channels', async t => {
  const page = await openRoadmap(t);
  const entries = allEntries();
  const links = page.locator('#releases li a');
  const channels = ['mac', 'windows', 'linux', 'desktop', 'ios'];
  assert.equal(await links.count(), channels.length);
  for (const [i, key] of channels.entries()) {
    const release = entries.find(r => r.platform === key || r.product === key);
    const link = links.nth(i);
    assert.ok((await link.innerText()).includes(release.version));
    assert.equal(await link.locator('time').getAttribute('datetime'), release.machineDate);
    assert.equal(await link.getAttribute('href'), '/changelog#' + release.anchor);
    await link.click();
    const article = page.locator('#' + release.anchor);
    await article.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await article.getAttribute('data-product'), release.product);
    await page.goBack();
  }
});

test('Roadmap links to the matching help topics and beta installer section', async t => {
  const page = await openRoadmap(t);
  for (const link of await page.locator('main a[href*="#"]').all()) {
    const href = await link.getAttribute('href');
    if (href.startsWith('/changelog#')) continue;
    await link.click();
    const url = new URL(href, base + '/roadmap');
    await page.waitForURL(url.href, { timeout: 5000 });
    await page.locator(url.hash).waitFor({ state: 'visible', timeout: 5000 });
    await page.goBack();
  }
});

test('Roadmap preserves status, layout and Home logo sizing without scripting or motion', async t => {
  const page = await openRoadmap(t, { javaScriptEnabled: false });
  assert.equal(await page.locator('#now #chrome-web-store').count(), 1);
  assert.equal(await page.locator('#now #sync').count(), 1);
  assert.equal(await page.locator('#next #sync-recovery, #next #browser-import').count(), 2);
  assert.equal(await page.locator('#later header p').innerText(), 'Ideas from the community');
  assert.equal(await page.locator('.roadmap-art').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  assert.ok(await page.locator('.roadmap-art img').evaluate(img => img.naturalWidth > 0));
  const sizes = new Map();
  for (const width of [320, 390, 740, 741, 800, 801, 1051, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + 'px');
    sizes.set(width, await page.locator('.dl-brand img').evaluate(img => [img.offsetWidth, img.offsetHeight]));
  }
  await page.goto(base + '/');
  for (const [width, expected] of sizes) {
    await page.setViewportSize({ width, height: 900 });
    assert.deepEqual(await page.locator('.bar .word img').evaluate(img => [img.offsetWidth, img.offsetHeight]), expected, width + 'px');
  }
});
