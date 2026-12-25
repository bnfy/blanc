import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const path = '/features/start-page';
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
  test('Kickturn switches change the preview independently at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, {hasTouch: touch});
    const activate = name => {
      const control = page.getByRole('switch', {name, exact: true});
      return touch ? control.tap() : control.click();
    };
    const demo = page.locator('.kick-preview');
    await demo.scrollIntoViewIfNeeded();
    assert.equal(await demo.getByRole('switch').count(), 4);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.ok(await demo.locator('label').evaluateAll(labels => labels.every(label => {
      const box = label.getBoundingClientRect();
      return box.height >= 44 && box.left >= 0 && box.right <= innerWidth && label.scrollWidth <= label.clientWidth;
    })));
    await demo.locator('img').evaluateAll(imgs => Promise.all(imgs.map(img => img.decode())));
    const day = demo.locator('.kick-day');
    const hours = demo.locator('.kick-clock span:visible');
    const sites = demo.locator('.kick-sites');
    const marks = demo.locator('.kick-screen svg');
    const clockMarks = () => demo.locator('.kick-clock').evaluate(el => getComputedStyle(el, '::after').display);
    assert.equal(await hours.innerText(), '7');
    assert.equal(await day.evaluate(el => getComputedStyle(el).opacity), '1');
    assert.equal(await sites.locator('img:visible').count(), 6);
    assert.ok(await marks.isVisible());
    assert.notEqual(await clockMarks(), 'none');
    await activate('Dark');
    assert.equal(await day.evaluate(el => getComputedStyle(el).opacity), '0');
    await activate('24-hour clock');
    assert.equal(await hours.innerText(), '19');
    await activate('Shortcuts');
    assert.ok(await sites.isHidden());
    await activate('Brush strokes');
    assert.equal(await clockMarks(), 'none');
    assert.ok(await marks.isHidden());
    assert.equal(await hours.innerText(), '19');
    await activate('Shortcuts');
    assert.ok(await sites.isVisible());
    assert.equal(await day.evaluate(el => getComputedStyle(el).opacity), '0');
    await activate('Dark');
    assert.equal(await day.evaluate(el => getComputedStyle(el).opacity), '1');
    assert.equal(await day.evaluate(el => getComputedStyle(el).transitionDuration), '0s');
  });
}

test('Start Page guide works without scripting and links to the beta and original guide', async t => {
  const page = await open(t, 1100, {javaScriptEnabled: false});
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day' + path);
  assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'), /feature-start-page\.png/);
  const cta = page.locator('.guide-end [data-track="feature_cta_click"]');
  assert.equal(await cta.getAttribute('data-feature'), 'start-page');
  assert.equal(await cta.getAttribute('href'), '/download#betas');
  for (const image of await page.locator('.start-art img, .start-frame img').all()) {
    await image.scrollIntoViewIfNeeded();
    await image.evaluate(img => img.decode());
  }
  const night = page.getByRole('switch', {name: 'Dark'});
  await night.focus();
  await page.keyboard.press('Space');
  assert.ok(await night.isChecked());
  assert.notEqual(await night.evaluate(el => getComputedStyle(el).outlineStyle), 'none');
  await page.locator('#start-page-section-1').click();
  assert.ok(await page.locator('#start-page-section-1 + p').isVisible());
  assert.equal(await page.locator('.guide-end a[href="/support#start-page"]').count(), 1);
  await page.goto(base + '/support');
  assert.equal(await page.locator('#start-page a[href="/features/start-page"]').count(), 1);
});
