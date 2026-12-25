// The former /android-beta page was the last route with the timed signup card.
// Cover the inline alternative and make sure old prompt state stays inert.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const endpoint = 'https://blanc-newsletter.bnfy-441.workers.dev/subscribe';
const key = 'blanc-newsletter-prompt-v1';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function open(t, width) {
  const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: 'reduce' });
  t.after(() => page.close());
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin
    ? route.continue() : route.abort());
  await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  return page;
}

test('no indexed page contains a timed signup or a hidden second form', async () => {
  const sitemap = await (await fetch(base + '/sitemap.xml')).text();
  const urls = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), match => new URL(match[1]).pathname);
  assert.ok(urls.includes('/download'));
  for (const path of [...urls, '/404', '/player', '/pair', '/import-tabs']) {
    const html = await (await fetch(base + path)).text();
    assert.doesNotMatch(html, /id="newsletter-prompt"|data-newsletter-prompt/, path);
    assert.ok((html.match(/id="newsletter"/g) ?? []).length <= 1, path);
  }
});

for (const [width, path] of [[320, '/download#android'], [390, '/features'], [1440, '/support']]) {
  test('signup stays inline on ' + path + ' at ' + width + 'px and never writes prompt memory', async t => {
    const page = await open(t, width);
    const requests = [];
    await page.route(endpoint, route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204 });
      requests.push(route.request().postDataJSON());
      return route.fulfill({ status: requests.length === 1 ? 503 : 202, json: {} });
    });
    await page.goto(base + path);
    await page.locator('#end-toggle').click();
    const button = page.locator('.end-subscribe');
    const input = page.locator('#newsletterEmail');
    await button.click();
    assert.ok(await input.evaluate(el => document.activeElement === el));
    const box = await page.locator('.foot-news-controls').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width);
    await input.press('Escape');
    assert.ok(await button.evaluate(el => document.activeElement === el));
    await button.click();
    await input.fill('reader@example.invalid');
    await input.press('Enter');
    await page.locator('#newsletter [role=status]').filter({hasText: 'try again later'}).waitFor();
    await input.press('Enter');
    await page.locator('#newsletter [role=status]').filter({hasText: /check your inbox.*24 hours/i}).waitFor();
    assert.deepEqual(requests, Array(2).fill({ email: 'reader@example.invalid', website: '' }));
    assert.equal(await input.isVisible(), false);
    assert.equal(page.url(), base + path);
    assert.equal(await page.evaluate(k => localStorage.getItem(k), key), null);
  });
}

test('the old newsletter preview and dismissal record no longer trigger a card or steal focus', async t => {
  const page = await open(t, 390);
  const state = JSON.stringify({ dismissedAt: Date.now() - 61 * 86400000 });
  await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, state]);
  await page.clock.install();
  await page.goto(base + '/about?newsletter-card');
  await page.locator('[data-site-search]').focus();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight / 2));
  await page.clock.fastForward(16000);
  assert.equal(await page.locator('#newsletter-prompt').count(), 0);
  assert.equal(await page.locator('[data-site-search]:focus').count(), 1);
  assert.equal(await page.evaluate(k => localStorage.getItem(k), key), state);
});
