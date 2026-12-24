import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const path = '/features/reopen-closed-tabs';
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
  test('Recently closed brings back a group, a single tab and the sample list at ' + width, async t => {
    const page = await open(t, width);
    const sample = page.locator('.undo-demo');
    const button = name => sample.getByRole('button', {name, exact: true});
    const count = () => sample.locator('.undo-entry:visible').count();
    const checkPoster = async name => {
      const poster = sample.locator('.undo-poster:visible');
      assert.equal(await poster.innerText(), name + '.');
      await poster.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => document.querySelector('.undo-result:not([hidden]) .undo-poster:not([hidden]) img')?.naturalWidth > 0);
      assert.ok(await poster.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight));
    };
    assert.equal(await page.locator('.reopen-art').evaluate(el => el.getAnimations({subtree:true}).length), 0);
    await page.getByRole('link', {name: 'Try it', exact: true}).click();
    assert.equal(page.url(), base + path + '#reopen-closed-tabs-section-0');
    assert.equal(await count(), 3);
    await button('Recently closed 3').click();
    assert.equal(await count(), 0);
    assert.ok(await button('Clear all').isHidden());
    await button('Recently closed 3').click();
    await button('Weekend plans · 3 tabs').click();
    assert.equal(await sample.locator('[aria-pressed]:visible').count(), 3);
    for (const title of ['Skate jam', 'Dance battle', 'Roller disco']) {
      await button(title).click();
      assert.equal(await button(title).getAttribute('aria-pressed'), 'true');
      await checkPoster(title);
    }
    await button('← Back to list').click();
    assert.equal(await count(), 2);
    assert.ok(await button('Recently closed 2').isVisible());
    await button('Night skate').click();
    await checkPoster('Night skate');
    await button('← Back to list').click();
    assert.equal(await count(), 1);
    assert.equal(await sample.getByRole('status').textContent(), '1 recently closed item.');
    await button('BMX finals').click();
    await checkPoster('BMX finals');
    await button('← Back to list').click();
    assert.ok(await sample.locator('.undo-island').getByText('No recently closed tabs').isVisible());
    assert.equal(await sample.getByRole('status').textContent(), 'No recently closed tabs');
    await button('Reset demo').click();
    assert.equal(await count(), 3);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  });
}

test('forget and clear never reopen an item and keep keyboard focus in the demo', async t => {
  const page = await open(t, 390);
  const sample = page.locator('.undo-demo');
  await sample.getByRole('button', {name:'Forget Weekend plans'}).press('Enter');
  assert.equal(await sample.locator('.undo-entry:visible').count(), 2);
  assert.equal(await sample.locator('.undo-result:visible').count(), 0);
  assert.equal((await page.locator(':focus').innerText()).trim(), 'Night skate');
  await sample.getByRole('button', {name:'Clear all'}).press('Space');
  assert.ok(await sample.locator('[data-reset]').evaluate(el => el === document.activeElement));
  assert.ok(await sample.locator('.undo-band').isHidden());
  await page.keyboard.press('Enter');
  assert.equal(await sample.locator('.undo-entry:visible').count(), 3);
  assert.ok(await sample.locator('[aria-expanded]').evaluate(el => el === document.activeElement));
});

test('recovery limits, links and the sharing card are available without JavaScript', async t => {
  const page = await open(t, 390, {javaScriptEnabled:false});
  assert.equal(await page.locator('.undo-demo button:enabled:visible').count(), 0);
  for (const detail of (await page.locator('.guide-answers summary').all()).slice(1)) await detail.click();
  const help = await page.locator('.guide-answers').innerText();
  for (const text of ['30 seconds', '25 local entries', 'can survive a restart', 'Private tabs never appear']) assert.ok(help.includes(text), text);
  for (const link of ['/features/island', '/download#betas', '/support#reopen-closed-tabs']) {
    assert.ok(await page.locator('main a[href="' + link + '"]').isVisible());
  }
  const image = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(image, 'https://blanc.day/feature-reopen-closed-tabs.png?blanc-2');
  assert.equal(await page.locator('meta[name="twitter:image"]').getAttribute('content'), image);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day' + path);
});
