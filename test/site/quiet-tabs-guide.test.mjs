import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const path = '/features/quiet-tabs';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function open(t, width, options = {}) {
  const page = await browser.newPage({ viewport: {width, height: 870}, reducedMotion: 'reduce', ...options });
  const errors = [];
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(6500);
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  assert.equal((await page.goto(base + path)).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Quiet eligible tabs, reload one and reset the demo at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, {hasTouch: touch});
    const activate = locator => touch ? locator.tap() : locator.click();
    await activate(page.getByRole('link', {name: 'Try it', exact: true}));
    await page.waitForURL('**#quiet-behavior-title');
    const demo = page.getByRole('group', {name: 'Quiet Tabs demo'});
    const run = demo.getByRole('button', {name: 'Run /sleep', exact: true});
    const notice = demo.getByRole('status');
    const quiet = demo.locator('.qt-quiet');
    const address = demo.locator('.qt-address span');
    assert.equal(await quiet.count(), 0);
    await activate(run);
    assert.equal(await notice.textContent(), '2 tabs went quiet. Select a dimmed tab to reload it.');
    assert.deepEqual(await quiet.evaluateAll(rows => rows.map(row => row.dataset.site)), ['reddit.com', 'nytimes.com']);
    assert.deepEqual(await demo.locator('.qt-row').evaluateAll(rows => rows.map(row => getComputedStyle(row).opacity)), ['1', '0.5', '1', '0.5']);
    await activate(run);
    assert.equal(await notice.textContent(), 'No background tabs can be quieted right now.');
    const kyoto = demo.getByRole('button', {name: 'Cycling routes in Kyoto, quiet'});
    await activate(kyoto);
    assert.equal(await address.textContent(), 'reddit.com');
    assert.equal(await notice.textContent(), 'Cycling routes in Kyoto reloaded.');
    assert.equal(await quiet.count(), 1);
    await activate(run);
    assert.match(await notice.textContent(), /^1 tab went quiet/);
    assert.equal(await demo.locator('.qt-row[aria-pressed="true"]').getAttribute('data-site'), 'reddit.com');
    assert.equal(await demo.locator('[data-playing].qt-quiet').count(), 0);
    await activate(demo.getByRole('button', {name: 'Reset demo'}));
    assert.equal(await quiet.count(), 0);
    assert.equal(await address.textContent(), 'notion.so');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });

  test('Performance presets respond to pointer and keyboard at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, {hasTouch: touch});
    const panel = page.getByRole('group', {name: 'Mac performance preset preview'});
    const range = panel.getByRole('slider', {name: 'Performance preset'});
    const track = panel.locator('.qt-slider');
    const presets = ['Conserve', 'Chill', 'Comfortable', 'Cook'];
    const check = async i => {
      assert.equal(await range.inputValue(), String(i));
      assert.equal(await range.getAttribute('aria-valuetext'), presets[i]);
      assert.equal(await panel.locator('button[aria-pressed=true]').textContent(), presets[i]);
      assert.equal(await panel.locator('.qt-delay b').textContent(), ['After 30 min', 'After 30 min', 'After 1 hour', 'After 6 hours'][i]);
      const image = panel.locator('img.qt-visible');
      assert.equal(await image.getAttribute('src'), '/blanc-2/performance-' + presets[i].toLowerCase() + '.webp');
      await image.evaluate(img => img.decode());
      assert.equal(await track.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
      assert.equal(await track.evaluate(el => getComputedStyle(el.firstElementChild, '::after').transitionDuration), '0s');
    };
    await panel.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => [...document.querySelectorAll(".qt-riders img")].every(img => img.complete && img.naturalWidth));
    await check(2);
    for (const i of [3, 2, 0, 1]) {
      const button = panel.getByRole('button', {name: presets[i], exact: true});
      if (touch) await button.tap();
      else await button.click();
      await check(i);
    }
    const start = {position: {x: 22, y: 22}};
    if (touch) await range.tap(start);
    else await range.click(start);
    await check(0);
    await range.press('End');
    await check(3);
    assert.equal(await track.evaluate(el => getComputedStyle(el.firstElementChild, '::after').outlineStyle), 'solid');
    await range.press('ArrowLeft');
    await check(2);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
}

test('Guide, platform details and download remain available without JavaScript', async t => {
  const page = await open(t, 390, {javaScriptEnabled: false});
  assert.equal(await page.locator('main .qt-actions').isVisible(), false);
  assert.equal(await page.getByRole('slider').isDisabled(), true);
  await page.getByRole('link', {name: 'How it works'}).click();
  await page.waitForURL('**#quiet-safety-title');
  for (const summary of await page.locator('.guide-answers details:not(:first-child) summary').all()) {
    await summary.click();
  }
  assert.equal(await page.locator('.guide-answers details[open]').count(), 5);
  assert.match(await page.locator('.guide-answers').innerText(), /Windows and Linux use Chromium’s standard Performance settings/);
  for (const href of ['/download#betas', '/support#quiet-tabs', '/features/vertical-tabs', '/features/island']) {
    assert.ok(await page.locator('main a[href="' + href + '"]').isVisible());
  }
  assert.ok((await page.locator('meta[property="og:image"]').getAttribute('content')).endsWith('/feature-quiet-tabs.png?blanc-2'));
});
