import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function openGuide(t, width, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  t.after(() => context.close());
  await context.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  await page.goto(base + '/features/island');
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('The Island opens from the top and switches all eight pins locally at ' + width, async t => {
    const page = await openGuide(t, width);
    const pins = page.locator('.ig-pins button');
    assert.equal(await pins.count(), 8);
    assert.equal(await pins.evaluateAll(nodes => new Set(nodes.map(el => el.offsetTop)).size), 1);
    // The orange orbit bleeds off the edge of the guide. The viewport and
    // functional controls, including the shortcut table, must still fit.
    const overflow = await page.evaluate(() => [...document.querySelectorAll(
      'html, .guide-intro > div, .ig-pins, .ig-tools, .ig-address, .ig-groups, .guide-keys, .guide-answers'
    )].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName));
    assert.deepEqual(overflow, []);
    const panel = page.locator('.ig-window');
    const bar = page.locator('.ig-bar');
    const top = await panel.evaluate(el => el.offsetTop);
    for (const pin of await pins.all()) {
      await pin.click();
      assert.equal(await panel.isVisible(), false);
      assert.equal(await bar.evaluate(el => el.offsetTop), top);
      assert.equal(await page.locator('.ig-selected strong').innerText(), await pin.getAttribute('aria-label'));
      await bar.click();
      assert.equal(await pin.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.locator('.ig-pins [aria-pressed="true"]').count(), 1);
    }
    assert.equal(page.url(), base + '/features/island');
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('island-guide-demo img')].every(img => img.naturalWidth > 0)));
  });
}

test('Search, Escape, group disclosure and restoring a tab work with the keyboard', async t => {
  const page = await openGuide(t, 1280);
  const search = page.getByRole('searchbox', { name: 'Search sample tabs' });
  await search.fill('missing page');
  assert.match(await page.locator('.ig-results').innerText(), /No matching/);
  await search.press('Escape');
  assert.equal(await search.inputValue(), '');
  await search.fill('roadMAP');
  await search.press('Enter');
  assert.ok(await page.locator('.ig-bar').isVisible());
  assert.equal(await page.locator('.ig-selected strong').innerText(), 'Blanc 2 — Roadmap');
  await page.getByText('Reopen Island').click();
  assert.equal(await search.evaluate(el => document.activeElement === el), true);
  await search.press('Escape');
  await page.locator('.ig-bar').press('Enter');
  await page.locator('.ig-groups summary').first().press('Enter');
  const restored = page.locator('[data-site="blanc.day/media"]');
  await restored.press('Enter');
  await page.locator('.ig-bar').click();
  assert.equal(await page.locator('.ig-groups details:first-child button').count(), 1);
  await search.fill('media');
  assert.equal(await page.locator('.ig-results button').count(), 1);
  await page.locator('.ig-results button').click();
  assert.equal(await page.locator('.ig-selected strong').innerText(), 'Blanc 2 — Media kit');
});

test('Guide and shortcut table are readable without scripts, with working beta and legacy destinations', async t => {
  const page = await openGuide(t, 375, { javaScriptEnabled: false });
  assert.equal(await page.locator('.guide-keys tbody tr').count(), 4);
  await page.getByText('Pin a tab', { exact: true }).click();
  assert.match(await page.locator('.guide-answers').innerText(), /four in the vertical sidebar/);
  assert.equal(await page.locator('.guide-end .guide-button').getAttribute('href'), '/download#betas');
  assert.equal(await page.locator('.guide-end p a').getAttribute('href'), '/support#island');
  await page.goto(base + '/download#betas');
  assert.ok(await page.locator('#betas').isVisible());
  await page.goto(base + '/support#island');
  assert.equal(await page.locator('details#island').count(), 1);
});

test('Collapse and reopen keep the panel anchored and the legacy guide opens in Support', async t => {
  const page = await openGuide(t, 1440, { reducedMotion: 'no-preference' });
  await page.locator('.ig-close').click();
  await page.locator('.ig-window').waitFor({ state: 'hidden' });
  await page.locator('.ig-bar').click();
  await page.locator('.ig-window').waitFor({ state: 'visible' });
  assert.ok(await page.locator('.ig-bar').isHidden());
  await page.locator('.guide-end p a').click();
  await page.locator('details#island[open]').waitFor({ state: 'visible' });
});
