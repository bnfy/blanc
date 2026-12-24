import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const url = base + '/features/mouse-gestures';
const gestures = [
  ['Left', 'Back', -78, 0],
  ['Right', 'Forward', 78, 0],
  ['Up', 'New tab', 0, -78],
  ['Down', 'Close tab', 0, 78],
];
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function open(t, width, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  const errors = [];
  t.after(async () => {
    await context.close();
    assert.deepEqual(errors, []);
  });
  await context.route('**/*', route => new URL(route.request().url()).origin === new URL(base).origin ? route.continue() : route.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  page.on('pageerror', err => errors.push(err.message));
  assert.equal((await page.goto(url)).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Mouse gestures guide fits and previews all four movements at ' + width, async t => {
    const page = await open(t, width);
    await page.getByRole('link', { name: 'Try a gesture' }).click();
    assert.equal(page.url(), url + '#gesture-start-title');
    const demo = page.locator('.stroke-demo');
    for (const [direction, action] of gestures) {
      const button = demo.getByRole('button', { name: direction + ' — ' + action });
      await button.click();
      assert.equal(await button.getAttribute('aria-pressed'), 'true');
      assert.equal(await demo.locator('[aria-pressed=true]').count(), 1);
      assert.equal(await demo.locator('output').innerText(), direction + ' · ' + action);
      const [start, end, label] = await Promise.all(['circle', '.stroke-pointer path', 'output'].map(selector => demo.locator(selector).boundingBox()));
      const dx = end.x - start.x, dy = end.y - start.y;
      assert.ok({ Left: dx < -50, Right: dx > 50, Up: dy < -45, Down: dy > 45 }[direction], direction);
      assert.ok(end.y + end.height < label.y, direction);
    }
    assert.equal(await demo.evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    for (const summary of (await page.locator('.guide-answers summary').all()).slice(1)) await summary.click();
    assert.equal(await page.locator('.guide-answers details[open]').count(), 4);
    const overflow = await page.evaluate(() => [...document.querySelectorAll(
      'html, h1, h2, .guide-actions, .guide-split, .stroke-choices, .stroke-choices button, .guide-answers, .guide-end'
    )].filter(el => el.scrollWidth > el.clientWidth + 1).map(el => el.className || el.tagName));
    assert.deepEqual(overflow, []);
  });
}

test('Practice tracks real drags, waits for release and ignores short and unassigned strokes', async t => {
  const page = await open(t, 1280);
  const pad = page.locator('.stroke-pad');
  await pad.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const box = await pad.boundingBox();
  const output = pad.locator('output');
  async function drag(steps, expected) {
    let x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (const [dx, dy] of steps) {
      x += dx;
      y += dy;
      await page.mouse.move(x, y, { steps: 3 });
    }
    assert.equal(await output.textContent(), '');
    assert.ok(await pad.locator('polyline').evaluate(el => el.points.length >= 2));
    await page.mouse.up();
    assert.equal(await output.textContent(), expected);
    assert.equal(page.url(), url);
    assert.equal(page.context().pages().length, 1);
  }
  for (const [direction, action, dx, dy] of gestures) await drag([[dx, dy]], direction + ' · ' + action);
  await drag([[10, 0]], 'Drag a little farther');
  await drag([[0, 72], [72, 0]], 'No default action · Try one direction');
  await drag([[72, 0], [0, 72], [-72, 0], [0, -72]], 'Use up to three directions');
  await drag([[72, 0]], 'Right · Forward');
});

test('The pad takes arrow keys only while focused and leaves modified shortcuts alone', async t => {
  const page = await open(t, 390);
  const pad = page.locator('.stroke-pad');
  await pad.focus();
  for (const [direction, action] of gestures) {
    await page.keyboard.press('Arrow' + direction);
    assert.equal(await pad.locator('output').innerText(), direction + ' · ' + action);
  }
  await page.keyboard.press('Shift+ArrowUp');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await pad.locator('output').innerText(), 'Down · Close tab');
});

test('The cursor ends on the current stroke even when previews change quickly', async t => {
  const page = await open(t, 1100, { reducedMotion: 'no-preference' });
  const pad = page.locator('.stroke-pad');
  await page.locator('[data-stroke="R"]').click();
  await page.locator('[data-stroke="U"]').click();
  await pad.evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(animation => animation.finished)));
  assert.equal(await pad.locator('output').innerText(), 'Up · New tab');
  const pointer = await pad.locator('.stroke-pointer').boundingBox();
  const origin = await pad.locator('circle').boundingBox();
  assert.ok(pointer.y + pointer.height < origin.y);
});

test('The setup, default mappings and action reference work without scripting', async t => {
  const page = await open(t, 375, { javaScriptEnabled: false });
  assert.ok(await page.locator('#practice-hint').isHidden());
  assert.equal(await page.locator('[data-stroke]:disabled').count(), 4);
  await page.locator('.guide-actions a[href="#gesture-custom-title"]').click();
  const steps = page.locator('.guide-steps');
  assert.match(await steps.innerText(), /Settings → Appearance/);
  assert.doesNotMatch(await steps.textContent(), /Settings → General/);
  await steps.getByText('Add a gesture', { exact: true }).click();
  assert.match(await steps.innerText(), /Edit gestures/);
  await steps.getByText('Choose from nine actions').click();
  assert.equal(await steps.getByRole('link', { name: 'the Island' }).getAttribute('href'), '/features/island');
  assert.equal(await page.locator('.guide-end .guide-button').getAttribute('href'), '/download#betas');
});

test('The Blanc 1 guide and the Blanc 2 guide link back to each other', async t => {
  const page = await open(t, 1024);
  await page.locator('.guide-end a[href="/support#mouse-gestures"]').click();
  const legacy = page.locator('details#mouse-gestures[open]');
  await legacy.waitFor({ state: 'visible' });
  assert.match(await legacy.innerText(), /Settings → General/);
  await legacy.getByRole('link', { name: /mouse gestures in Blanc 2/i }).click();
  await page.locator('.mouse-guide').waitFor({ state: 'visible' });
  assert.equal(page.url(), url);
});
