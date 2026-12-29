import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import { DL_TARGETS } from '../../cloudflare/ping-worker/src/dl.js';
import { SITE_ORIGIN } from '../../site/src/lib/site-origin.mjs';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await chromium.launch(); });
after(async () => { await browser?.close(); });

async function open(t, { width = 1280, userAgent = 'Macintosh', javaScriptEnabled = true } = {}) {
  const page = await browser.newPage({
    userAgent, javaScriptEnabled, reducedMotion: 'reduce', viewport: { width, height: 844 },
  });
  t.after(() => page.close());
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(base).origin) return route.continue();
    if (url.hostname === 'api.github.com') {
      return route.fulfill({ json: { assets: [{ name: 'Blanc-arm64.dmg' }, { name: 'Blanc.dmg' }] } });
    }
    return route.abort();
  });
  await page.goto(base + '/download');
  return page;
}

test('all installer links redirect on the local preview without fetching a binary or forwarding query data', async t => {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)) return t.skip('Local preview only');
  const page = await open(t);
  const paths = await page.locator('main a[data-download-link]').evaluateAll(links => links.map(link => link.getAttribute('href')));
  assert.deepEqual(paths.sort(), [...DL_TARGETS].map(target => '/dl/' + target).sort());
  for (const path of paths) {
    const response = await fetch(base + path + '?local=test', { redirect: 'manual' });
    assert.equal(response.status, 302, path);
    assert.equal(response.headers.get('location'), SITE_ORIGIN + path);
  }
  assert.equal((await fetch(base + '/dl/unknown', { redirect: 'manual' })).status, 404);
});

test('each desktop link leads to its beta, with a small matching legacy choice', async t => {
  const page = await open(t, { width: 390, userAgent: 'iPhone' });
  assert.ok(await page.locator('#iphone a').isVisible());
  assert.ok(await page.locator('#legacy').isHidden());
  for (const [hash, target, old] of [
    ['beta-windows', 'beta-win', 'win'], ['beta-linux', 'beta-linux-x64-deb', 'linux'], ['beta', 'beta', 'mac-arm64'],
  ]) {
    await page.goto(base + '/download#' + hash);
    const button = page.locator('a[href="/dl/' + target + '"]');
    await button.waitFor({ state: 'visible' });
    assert.equal(await page.locator('main a[data-download-link]:visible').first().getAttribute('href'), '/dl/' + target);
    assert.equal(await page.locator('#legacy').evaluate(el => el.open), false);
    assert.equal(await page.locator('.dl-win-note').isVisible(), target === 'beta-win');
    assert.ok(await button.evaluate(el => el.getBoundingClientRect().bottom < innerHeight));
    await page.locator('#legacy > summary').click();
    assert.ok(await page.locator('a[href="/dl/' + old + '"]').isVisible());
    assert.ok(await page.locator('.dl-facts p').isHidden());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  assert.ok(await page.locator('#dl-mac-x64').isVisible());
  await page.locator('label[for="dl-homebrew"]').click();
  assert.ok(await page.locator('.dl-brew code').isVisible());
  await page.locator('label[for="dl-os-android"]').click();
  assert.ok(await page.locator('#android a').isVisible());
  assert.ok(await page.locator('.dl-betas').isHidden());
  assert.ok(await page.locator('#legacy').isHidden());
});

test('the platform, package architecture and legacy switches work without scripts', async t => {
  const page = await open(t, { javaScriptEnabled: false, width: 320 });
  assert.ok(await page.locator('#beta a[data-download-link]').isVisible());
  await page.locator('label[for="dl-os-linux"]').click();
  await page.locator('label[for="dl-beta-linux-arm64"]').click();
  const packages = page.locator('.dl-linux-packages a:visible');
  assert.deepEqual(await packages.evaluateAll(links => links.map(link => link.getAttribute('href'))),
    ['/dl/beta-linux-arm64-deb', '/dl/beta-linux-arm64-rpm']);
  await page.locator('#legacy > summary').click();
  assert.ok(await page.locator('#dl-legacy-linux').isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
});

test('both retired Android beta links select Android even on a Mac', async t => {
  const page = await open(t);
  for (const path of ['/android-beta', '/android-beta/']) {
    await page.goto(base + path, { waitUntil: 'commit' });
    await page.waitForURL(base + '/download#android');
    const link = page.getByRole('link', { name: 'Get it on Google Play' });
    await link.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await link.getAttribute('href'), 'https://play.google.com/store/apps/details?id=me.bnfy.blanc');
    assert.equal(await page.locator('#dl-os-android').isChecked(), true);
  }
});
