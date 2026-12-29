import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import player from '../../site/src/data/blanc-player.json' with { type: 'json' };

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const release = player.release ?? (process.env.BLANC_SITE_PLAYER_PREVIEW === '1' && player.preview);
let browser;
before(async () => {
  if (release) browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch();
});
after(async () => browser?.close());

async function openPlayer(t, options = {}) {
  const page = await browser.newPage({ reducedMotion: 'reduce', ...options });
  t.after(() => page.close());
  await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  // Exercise real clicks without contacting GitHub or transferring installers.
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(base).origin) return route.continue();
    if (url.origin === 'https://github.com') return route.fulfill({ status: 204 });
    return route.abort();
  });
  const response = await page.goto(base + '/player');
  assert.equal(response.status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const javaScriptEnabled of [true, false]) {
  test(`Player installer destinations with JavaScript ${javaScriptEnabled ? 'on' : 'off'}`, { skip: !release }, async t => {
    const page = await openPlayer(t, { javaScriptEnabled });
    assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex,follow');
    assert.equal(await page.locator('#player-download').innerText(), 'Download Blanc Player ' + release.version);
    assert.equal(await page.locator('#player-handoff').count(), player.handoff ? 1 : 0);
    for (const { platform, url } of release.downloads) {
      const label = platform === 'mac' ? /Mac, Apple Silicon/ : /Windows, x64/;
      const link = page.getByRole('link', { name: label });
      assert.equal(await link.getAttribute('href'), url);
      await Promise.all([page.waitForRequest(url, { timeout: 5000 }), link.click()]);
    }
    assert.equal(await page.getByRole('link', { name: 'its release page' }).getAttribute('href'), release.releaseUrl);
  });
}

test('Player logo matches Home and both installers stay accessible across breakpoints', { skip: !release }, async t => {
  const page = await openPlayer(t);
  const sizes = new Map();
  for (const width of [320, 390, 760, 761, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const header = page.locator('.dl-brand img');
    sizes.set(width, await header.evaluate(img => [img.offsetWidth, img.offsetHeight]));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, width + 'px');
    const links = page.locator('.player-downloads a');
    assert.equal(await links.count(), 2);
    assert.ok(await links.evaluateAll(els => els.every(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.height >= 44 &&
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    })), width + 'px download targets');
  }
  assert.equal(await page.locator('.player-art').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  await page.goto(base + '/');
  for (const [width, expected] of sizes) {
    await page.setViewportSize({ width, height: 900 });
    assert.deepEqual(await page.locator('.bar .word img').evaluate(img => [img.offsetWidth, img.offsetHeight]), expected, width + 'px');
  }
});
