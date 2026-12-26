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
  assert.equal((await page.goto(base + '/features/profiles')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Profiles changes the account, inbox and Favorites at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, {hasTouch: touch});
    const demo = page.locator('.profile-demo');
    const panel = demo.locator('.sample-window:visible');
    const activate = name => {
      const input = demo.getByRole('radio', {name});
      return touch ? input.tap() : input.click();
    };
    assert.equal(await page.locator('.dl-brand').getAttribute('href'), '/');
    assert.equal(await page.locator('.portrait').count(), 2);
    await page.locator('.portrait img').first().evaluate(img => img.decode());
    assert.ok(await demo.getByRole('radio', {name: 'Personal'}).isChecked());
    assert.equal(await panel.locator('.sample-account span').last().innerText(), 'kai@example.com');
    const height = await demo.evaluate(el => el.offsetHeight);
    for (const [profile, account, subject, favorite] of [
      ['Studio', 'kai@studio.example', 'New cover art', 'Notion'],
      ['Personal', 'kai@example.com', 'Your festival tickets', 'YouTube'],
    ]) {
      await activate(profile);
      assert.equal(await panel.count(), 1);
      assert.equal(await panel.locator('.sample-address').innerText(), 'mail.example.com');
      assert.equal(await panel.locator('.sample-account span').last().innerText(), account);
      assert.equal(await panel.locator('li').first().innerText(), subject);
      assert.equal(await panel.locator('li').count(), 3);
      assert.equal(await panel.locator('.sample-favorites img').first().getAttribute('alt'), favorite);
      await panel.locator('img').evaluateAll(images => Promise.all(images.map(img => img.decode())));
      assert.equal(await panel.locator('.sample-inbox').evaluate(el => getComputedStyle(el).animationName), 'none');
      assert.equal(await demo.evaluate(el => el.offsetHeight), height);
      assert.ok(await demo.locator('label').evaluateAll(items => items.every(el => el.offsetHeight >= 44)));
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    }
  });
}

test('Profiles works without JavaScript and keeps keyboard focus on the selected window', async t => {
  const page = await open(t, 390, {javaScriptEnabled: false});
  await page.locator('.profile-demo input:checked').press('ArrowRight');
  assert.ok(await page.locator('#preview-Studio').isVisible());
  const focus = page.locator('.profile-demo label:focus-within');
  assert.equal(await focus.evaluate(el => getComputedStyle(el).outlineStyle), 'solid');
  await page.getByText('Which profile can I sync?').click();
  assert.ok(await page.getByText(/regular window of your default profile/).isVisible());
  assert.equal(await page.locator('.profile-setup li').count(), 3);
  await page.locator('a[href="/features/spaces"]').click();
  await page.waitForURL(base + '/features/spaces');
});

test('Profiles keeps old anchors, the download CTA and the new social card', async t => {
  const page = await open(t, 1280, {reducedMotion: 'no-preference'});
  for (const id of ['title', 'section-0', 'section-1', 'note-title', 'close-title']) {
    assert.equal(await page.locator('#profiles-' + id).count(), 1);
  }
  const card = await page.locator('meta[property="og:image"]').getAttribute('content');
  assert.equal(new URL(card).pathname, '/feature-profiles.png');
  assert.equal(await page.locator('.guide-end .guide-button').getAttribute('href'), '/download#betas');
  await page.getByRole('radio', {name: 'Studio'}).click();
  assert.equal(await page.locator('#preview-Studio .sample-inbox').evaluate(el => getComputedStyle(el).animationName), 'profile-swap');
  const support = page.locator('a[href="/support#profiles"]');
  await support.scrollIntoViewIfNeeded();
  await support.click();
  await page.waitForURL(url => url.pathname === '/support' && url.hash === '#profiles');
  await page.locator('#profiles[open]').waitFor();
  assert.ok(await page.locator('#support-product-desktop').isChecked());
  await page.locator('#profiles a[href="/features/profiles"]').click();
  await page.waitForURL(base + '/features/profiles');
});
