import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const path = '/features/vertical-tabs';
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
  test('Switch tabs and resize the scaled sidebar at ' + width, async t => {
    const page = await open(t, width, {hasTouch: width < 800});
    const choose = item => width < 800 ? item.tap() : item.click();
    const sample = page.getByRole('group', {name: 'Try vertical tabs'});
    const button = name => sample.getByRole('button', {name, exact: true});
    const divider = sample.getByRole('separator', {name: 'Sidebar width'});
    const checkWidth = async value => {
      assert.equal(await divider.getAttribute('aria-valuenow'), String(value));
      assert.equal(await button('Reset sidebar width').textContent(), value + ' px');
      const sidebar = await sample.locator('.vt-list').boundingBox();
      const frame = await sample.locator('.vt-window').boundingBox();
      assert.ok(Math.abs(sidebar.width - frame.width * value / 720) < 1);
    };
    const pins = page.locator('.vt-pins img');
    assert.equal(await pins.count(), 4);
    assert.equal(await pins.last().getAttribute('src'), '/blanc-2/sunrise-2.svg');
    assert.ok(await pins.evaluateAll(images => images.every(img => img.naturalWidth > 0 && !img.src.endsWith('blanc.day.png'))));
    assert.equal(await page.locator('.vt-card').evaluate(el => getComputedStyle(el).animationName), 'none');
    await choose(page.getByRole('link', {name: 'Try it', exact: true}));
    await page.waitForURL(base + path + '#vtabs-behavior-title');
    await checkWidth(248);
    for (const title of ['Night skate', 'Dance battle', 'BMX finals']) {
      await choose(button(title));
      assert.equal(await sample.locator('.vt-row[aria-pressed=true]').count(), 1);
      assert.equal(await button(title).getAttribute('aria-pressed'), 'true');
      assert.equal(await sample.locator('.vt-poster:visible span').innerText(), title);
      assert.equal(await sample.locator('.vt-peek:visible').count(), 0);
    }
    await choose(button('Widen sidebar'));
    await checkWidth(256);
    await choose(button('Reset sidebar width'));
    await checkWidth(248);
    for (const [key, value] of [['ArrowLeft',240], ['Shift+ArrowRight',264], ['End',360], ['ArrowRight',360],
      ['Enter',248], ['Home',200], ['ArrowLeft',200], ['Space',248]]) {
      await divider.press(key);
      await checkWidth(value);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
  });
}

test('Hover previews are dismissible and dragging clamps and resets the width', async t => {
  const page = await open(t, 1280);
  const sample = page.locator('.vt-window');
  await sample.scrollIntoViewIfNeeded();
  const row = sample.getByRole('button', {name: 'Night skate'});
  await row.hover();
  await row.locator('.vt-peek').waitFor({state: 'visible'});
  assert.equal(await sample.locator('.vt-poster:visible span').innerText(), 'BMX finals');
  await page.keyboard.press('Escape');
  assert.equal(await sample.locator('.vt-peek:visible').count(), 0);
  const divider = sample.getByRole('separator');
  const box = await divider.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 160, y, {steps: 6});
  assert.equal(await divider.getAttribute('aria-valuenow'), '360');
  await page.mouse.move(x - 100, y, {steps: 6});
  await page.mouse.up();
  assert.equal(await divider.getAttribute('aria-valuenow'), '200');
  await divider.dblclick();
  assert.equal(await divider.getAttribute('aria-valuenow'), '248');
});

test('Guide links, keyboard help, and the social card survive without scripts', async t => {
  const page = await open(t, 390, {javaScriptEnabled: false});
  assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'), /\/feature-vertical-tabs\.png\?blanc-2$/);
  assert.equal(await page.locator('.dl-brand img').getAttribute('src'), '/blanc-2/Blanc-2.svg');
  assert.equal(await page.locator('main [data-cta-position="feature-close"]').getAttribute('href'), '/download#betas');
  assert.equal(await page.locator('.guide-end p a').getAttribute('href'), '/support#vertical-tabs');
  await page.getByText('How it works', {exact:true}).click();
  await page.waitForURL(base + path + '#vtabs-note-title');
  for (const summary of await page.locator('main details:not(:first-child) summary').all()) {
    await summary.click();
    assert.equal(await summary.evaluate(el => el.parentElement.open), true);
    await summary.click();
  }
  const guide = await page.locator('.guide-steps').textContent();
  for (const text of ['⌥ ⌘ V', 'Ctrl Alt V', 'Turn vertical tabs on', 'Turn vertical tabs off', 'Private tabs']) {
    assert.ok(guide.includes(text), text);
  }
});
