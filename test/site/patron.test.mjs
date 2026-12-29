import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const checkout = 'https://buy.polar.sh/polar_cl_auwRq39Q2hIVLJwANEqFWgWuZ8DGjdJmEI4mE0JaNDf';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function openPatron(t, options = {}) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  t.after(() => context.close());
  // Intercept at the context level so the initial popup request never leaves the test.
  await context.route('**/*', route => {
    const url = route.request().url();
    if (url === checkout) return route.fulfill({ contentType: 'text/html', body: '<title>Checkout stub</title>' });
    return new URL(url).origin === new URL(base).origin ? route.continue() : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  assert.equal((await page.goto(base + '/patron')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const javaScriptEnabled of [true, false]) {
  test('Patron offers both plans through one checkout with scripting ' + (javaScriptEnabled ? 'on' : 'off'), async t => {
    const page = await openPatron(t, { javaScriptEnabled });
    assert.deepEqual(await page.locator('.patron-prices strong').allTextContents(), ['US$30', 'US$4']);
    assert.match(await page.locator('.patron-note').textContent(), /Tax may apply.*Renews automatically. Cancel anytime/);
    const button = page.getByRole('link', { name: 'Become a Patron' });
    assert.equal(await button.getAttribute('href'), checkout);
    assert.equal(await button.getAttribute('data-track'), 'supporter_click');
    assert.equal(await button.getAttribute('rel'), 'noopener');
    const [popup] = await Promise.all([page.waitForEvent('popup'), button.click()]);
    await popup.waitForLoadState();
    assert.equal(await popup.title(), 'Checkout stub');
    assert.equal(new URL(page.url()).pathname, '/patron');
  });
}

test('Patron explains key entry by version, links to the support topic and keeps priority email intact', async t => {
  const page = await openPatron(t);
  const request = page.locator('.patron-priority a');
  assert.equal(await request.getAttribute('href'), 'mailto:support@blanc.day?subject=Patron%20feature%20request');
  const key = page.locator('details').filter({ hasText: 'Where do I enter' });
  await key.locator('summary').press('Enter');
  assert.match(await key.innerText(), /Blanc 2 desktop beta doesn’t have a place to enter it/);
  assert.match(await key.innerText(), /Blanc 1 on desktop.*Settings → Blanc Patron/);
  await page.getByRole('link', { name: 'Patron support' }).click();
  await page.locator('details#patron[open]').waitFor({ state: 'visible' });
});

test('Patron fits narrow phones through wide screens and respects reduced motion', async t => {
  const page = await openPatron(t);
  const art = page.locator('.patron-art');
  assert.equal(await art.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  assert.ok(await art.locator('img').evaluate(img => img.naturalWidth > 0));
  assert.equal(await page.locator('.dl-brand img').getAttribute('src'), '/blanc-2/Blanc-2.svg');
  for (const width of [320, 360, 390, 740, 741, 900, 901, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + 'px');
    for (const price of await page.locator('.patron-prices p').all()) {
      assert.ok(await price.evaluate(el => el.offsetHeight < 3 * parseFloat(getComputedStyle(el).lineHeight)), width + 'px price wraps');
    }
  }
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  assert.ok(await art.evaluate(el => el.getAnimations({ subtree: true }).length > 0));
});
