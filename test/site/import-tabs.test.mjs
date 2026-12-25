import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function open(t, options = {}) {
  const page = await browser.newPage({ baseURL, reducedMotion: 'reduce', ...options });
  t.after(() => page.close());
  const external = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(baseURL).origin) return route.continue();
    external.push(url.origin);
    return route.abort();
  });
  t.after(() => assert.deepEqual(external, [], 'no third-party requests'));
  return page;
}

for (const width of [320, 1280]) {
  test('Pair and Import Tabs work without scripts at ' + width + 'px', async t => {
    const page = await open(t, { viewport: { width, height: 800 }, javaScriptEnabled: false });
    for (const path of ['/pair#DEMO-CODE', '/import-tabs']) {
      const isPair = path.startsWith('/pair');
      const response = await page.goto(path);
      assert.equal(response.status(), 200);
      assert.equal(await page.locator('header').count(), 1);
      assert.equal(await page.locator('footer').count(), 1);
      assert.equal(await page.locator('meta[name="robots"]').getAttribute('content'), 'noindex,nofollow');
      assert.equal(await page.locator('header a:last-child').getAttribute('href'), isPair ? '/features/sync' : '/support');
      assert.doesNotMatch(await page.locator('body').innerText(), /DEMO-CODE/);
      if (!isPair) {
        assert.equal(await page.locator('[data-open-blanc]').isVisible(), false);
        assert.match(await page.locator('main').innerText(), /enable JavaScript/);
        assert.ok(await page.locator('a[href="/download#betas"]').isVisible());
      }
      await page.locator('summary').last().press('Enter');
      assert.ok(await page.locator('a[href="/download#legacy"]').isVisible());
      const help = page.locator('details').last();
      assert.ok(await help.locator('p').first().isVisible());
      assert.match(await help.innerText(), isPair ? /Other ways to join/ : /ten minutes/);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  });
}

test('a direct visit explains saved sessions and does not claim the beta handles links', async t => {
  const page = await open(t);
  await page.goto('/import-tabs');
  assert.match(await page.locator('main').innerText(), /\/bring-tabs/);
  const guide = await page.locator('[data-import-guide]').innerText();
  assert.match(guide, /saved sessions from Chrome, Edge, Brave, Chromium and Vivaldi/);
  assert.doesNotMatch(guide, /Opera/, 'Opera import is in development');
  assert.match(await page.locator('main').innerText(), /doesn’t open one-time links/);
  assert.match(await page.locator('main').innerText(), /quit that browser/);
  assert.equal(await page.locator('meta[name="referrer"]').getAttribute('content'), 'no-referrer');
  assert.doesNotMatch(await page.locator('[data-import-status]').innerText(), /invalid/);
  assert.equal(await page.locator('[data-open-blanc]').isVisible(), false);
  assert.equal(await page.locator('script').count(), 1);
  assert.equal(await page.locator('script[src]').count(), 0);
});

test('only a complete one-time link launches, after clearing the fragment, with a manual retry', async t => {
  const page = await open(t, { viewport: { width: 360, height: 740 } });
  const html = await (await fetch(baseURL + '/import-tabs')).text();
  // Exercise the built page, replacing just the OS handoff so a test never opens a real app.
  const launch = 'location.href = launchUrl;';
  assert.equal(html.split(launch).length, 2);
  const stub = html.replace(launch, '(window.launches ??= []).push([launchUrl, location.hash]);');
  await page.route(url => url.pathname === '/import-tabs', route => route.fulfill({ contentType: 'text/html', body: stub }));
  const id = 'a'.repeat(22);
  const key = 'b'.repeat(43);
  const link = 'v=1&id=' + id + '&key=' + key;
  const attempts = () => page.evaluate(() => window.launches || []);
  const retry = page.locator('[data-open-blanc]');
  const invalid = ['v=1&id=' + id, link + '&id=' + id, link + '&extra=1', link.slice(0, -1), link.replace('v=1', 'v=2')];
  for (const [index, fragment] of invalid.entries()) {
    const url = '/import-tabs?case=' + index;
    await page.goto(url + '#' + fragment);
    assert.equal(page.url(), baseURL + url);
    assert.deepEqual(await attempts(), []);
    assert.equal(await retry.isVisible(), false);
    assert.match(await page.locator('[data-import-status]').innerText(), /incomplete or invalid/);
  }
  await page.goto('/import-tabs#' + link);
  assert.equal(page.url(), baseURL + '/import-tabs');
  const expected = ['blanc-import://tabs?' + link, ''];
  assert.deepEqual(await attempts(), [expected]);
  assert.ok(await page.locator('[data-import-fallback][open] a').isVisible());
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.ok(!(await page.content()).includes(key));
  await retry.click();
  assert.deepEqual(await attempts(), [expected, expected]);
  await page.reload();
  assert.deepEqual(await attempts(), [], 'refresh must not replay the link');
});
