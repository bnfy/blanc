import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function open(t, width, options = {}) {
  const page = await browser.newPage({ viewport: { width, height: 860 }, reducedMotion: 'reduce', ...options });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  t.after(async () => { await page.close(); assert.deepEqual(errors, []); });
  page.setDefaultTimeout(6500);
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  assert.equal((await page.goto(base + '/features/ad-blocking')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('The site exception preview changes only the sample at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, {hasTouch: touch, javaScriptEnabled: width !== 320});
    assert.equal(await page.locator('.dl-brand').getAttribute('href'), '/');
    await page.locator('.blocker-art img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
    await page.locator('a[href="#try-blocking"]').click();
    const demo = page.locator('.protection-demo');
    const change = demo.getByRole('switch', {name: 'Ad & tracker protection for this site'});
    const status = demo.getByRole('status');
    const height = await demo.evaluate(el => el.offsetHeight);
    assert.ok(await change.isChecked());
    assert.ok(await change.evaluate(el => el.offsetHeight >= 44));
    assert.equal(await status.innerText(), '12 ads & trackers blocked on this page');
    if (touch) await change.tap();
    else await change.click();
    assert.ok(!(await change.isChecked()));
    assert.equal(await status.innerText(), 'Ads allowed on this site');
    assert.equal(await demo.evaluate(el => el.offsetHeight), height);
    assert.ok(await demo.getByText('Uses HTTPS').isVisible());
    assert.equal(await demo.locator('.protection-heading svg:visible').count(), 1);
    await change.press('Space');
    assert.ok(await change.isChecked());
    assert.equal(await status.innerText(), '12 ads & trackers blocked on this page');
    assert.equal(await demo.locator('.protection-lever').evaluate(el => getComputedStyle(el).transitionDuration), '0s');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.equal(page.url(), base + '/features/ad-blocking#try-blocking');
  });
}

test('Ad blocking keeps keyboard focus and separates site, profile and legacy controls', async t => {
  const page = await open(t, 1216, {reducedMotion: 'no-preference'});
  await page.getByRole('switch').press('Space');
  const lever = page.locator('.protection-lever');
  assert.equal(await lever.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
  assert.ok(await lever.evaluate(el => parseFloat(getComputedStyle(el).transitionDuration) > 0));
  for (const [question, text] of [
    ['Do exceptions apply to private tabs?', /share site exceptions/],
    ['Can I use a command instead?', /for the whole profile/],
    ['Can I switch to uBlock Origin?', /belongs to Blanc 1/],
  ]) {
    await page.getByText(question, {exact:true}).click();
    assert.ok(await page.getByText(text).isVisible());
  }
  assert.equal(await page.locator('#blocking-memory-title').getAttribute('href'), '/features#memory');
  assert.equal(await page.locator('main a[href="/ublock-origin-after-chrome"]').count(), 1);
});

test('Ad blocking preserves inbound anchors, social card, reporting and download links', async t => {
  const page = await open(t, 390);
  for (const id of ['blocking-title', 'built-in-title', 'ublock-title', 'truth-note-title', 'missed-ad-title', 'blocking-memory-title', 'blocking-close-title']) {
    assert.equal(await page.locator('#' + id).count(), 1);
  }
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day/features/ad-blocking');
  const card = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(new URL(card).pathname, '/feature-ad-blocking.png');
  await page.locator('a[href="#missed-ad-title"]').click();
  assert.equal(page.url(), base + '/features/ad-blocking#missed-ad-title');
  const end = page.locator('.guide-end');
  assert.equal(await end.locator('.guide-button').getAttribute('href'), 'https://github.com/bnfy/blanc/issues/new?template=ad_blocking.yml');
  assert.equal(await end.locator('a[href^="mailto:"]').getAttribute('href'), 'mailto:support@blanc.day');
  assert.equal(await end.locator('a[data-feature="ad-blocking"]').getAttribute('href'), '/download#betas');
  await page.locator('.guide-back').click();
  await page.locator('#guides a[href="/features/ad-blocking"]').click();
  await page.waitForURL(base + '/features/ad-blocking');
});

for (const width of [320, 820, 1440]) {
  test('uBlock Origin explains both versions and points to the correct downloads at ' + width, async t => {
    const page = await open(t, width, { javaScriptEnabled: width !== 320 });
    await page.locator('#ublock-title').click();
    await page.locator('main a[href="/ublock-origin-after-chrome"]').click();
    await page.waitForURL(base + '/ublock-origin-after-chrome');
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('.dl-brand').getAttribute('href'), '/');
    assert.equal(await page.locator('h1').textContent(), 'uBlock Origin.');
    await page.locator('.ubo-art img').evaluate(img => img.decode());
    assert.equal(await page.locator('.ubo-art').evaluate(el => el.getAnimations({subtree:true}).length), 0);
    assert.match(await page.locator('.guide-intro p').innerText(), /Blanc 2 desktop beta uses Blanc Blocker/);
    assert.equal(await page.locator('.guide-intro .guide-button').getAttribute('href'), '/features/ad-blocking#try-blocking');
    await page.locator('a[href="#blanc-1"]').click();
    assert.equal(new URL(page.url()).hash, '#blanc-1');
    assert.ok(await page.getByText('Restart Blanc', {exact:true}).isVisible());
    const support = page.getByText('Which computers support it?');
    await support.press('Enter');
    assert.ok(await page.getByText(/Rosetta/).isVisible());
    assert.equal(await page.locator('.guide-end .guide-button').getAttribute('href'), '/download#betas');
    assert.equal(await page.locator('.ubo-legacy').getAttribute('href'), '/download#legacy');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    if (width === 1440) {
      await page.locator('.ubo-legacy').click();
      await page.waitForURL(base + '/download#legacy');
      await page.locator('details#legacy[open]').waitFor();
    }
  });
}
