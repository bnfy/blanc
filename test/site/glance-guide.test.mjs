import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const guide = '/features/glance';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function open(t, width, options = {}) {
  const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  const errors = [];
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  page.setDefaultTimeout(8000);
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', r => new URL(r.request().url()).origin === new URL(base).origin ? r.continue() : r.abort());
  assert.equal((await page.goto(base + guide)).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Glance demo can float a third tab, return to the split and reset at ' + width, async t => {
    const page = await open(t, width);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day' + guide);
    assert.equal(await page.locator('.dl-brand img').getAttribute('src'), '/blanc-2/Blanc-2.svg');
    assert.equal(await page.locator('.glance-art').evaluate(el => el.getAnimations({subtree:true}).length), 0);
    await page.getByRole('link', { name: 'Try Glance' }).click();
    assert.equal(page.url(), base + guide + '#glance-section-0');
    const demo = page.locator('.glance-demo');
    const button = name => demo.getByRole('button', { name });
    const visible = selector => demo.locator(selector).isVisible();
    await button('Next poster').click();
    await page.waitForFunction(() => document.querySelector('.park-poster img[alt^="Skateboarder"]').naturalWidth > 0);
    assert.ok(await visible('img[alt^="Skateboarder"]'));
    await button('Keep as split').click();
    const poster = await demo.locator('.park-poster').boundingBox();
    const list = await demo.locator('.park-list:visible').boundingBox();
    assert.ok(poster.x + poster.width <= list.x);
    await button('Float a third tab').click();
    assert.ok(await visible('.park-hours') && await visible('.split-pane .park-list'));
    assert.ok(await button('Keep as split').isHidden());
    await page.keyboard.press('Escape');
    assert.ok(await visible('.park-poster') && await visible('.park-list:not(.park-hours)'));
    await button('Float a third tab').click();
    await button('Open as tab').click();
    assert.ok(await visible('.park-hours') && !await visible('.park-poster') && !await visible('.split-pane'));
    await button('Reset demo').click();
    await button('Open as tab').click();
    assert.ok(!await visible('.park-poster') && await visible('.park-list:not(.park-hours)'));
    await button('Reset demo').click();
    await button('Close Glance').click();
    assert.ok(await visible('.park-poster') && !await visible('.sample-card'));
    await button('Reset demo').click();
    await page.waitForFunction(() => document.querySelector('.park-poster img[alt^="BMX"]').naturalWidth > 0);
    assert.ok(await visible('img[alt^="BMX"]'));
    for (const summary of (await page.locator('.guide-answers summary').all()).slice(1)) await summary.click();
    assert.equal(await page.locator('.guide-answers details[open]').count(), 4);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    assert.equal(await page.locator('[data-feature="glance"][data-cta-position="feature-close"]').getAttribute('href'), '/download#betas');
  });
}

test('moving, resizing and resetting work with a pointer and keyboard and stay in the demo', async t => {
  const page = await open(t, 1440);
  const card = page.locator('.sample-card');
  const handle = card.locator('[data-move]');
  await card.evaluate(el => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const initial = await card.boundingBox();
  const drag = async (target, dx, dy) => {
    const b = await target.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
  };
  await drag(handle, -115, 20);
  assert.ok(Math.abs((await card.boundingBox()).x - initial.x + 115) < 2);
  await drag(card.locator('.sample-resize'), 55, 24);
  assert.ok((await card.boundingBox()).width > initial.width + 50);
  await handle.dblclick();
  assert.deepEqual(await card.boundingBox(), initial);
  await handle.press('Shift+ArrowLeft');
  assert.ok(Math.abs((await card.boundingBox()).x - initial.x + 64) < 2);
  await handle.press('Alt+ArrowRight');
  assert.ok(Math.abs((await card.boundingBox()).width - initial.width - 16) < 2);
  await page.setViewportSize({width: 320, height: 800});
  await page.waitForFunction(() => {
    const el = document.querySelector('.sample-card');
    return el.offsetLeft + el.offsetWidth <= el.parentElement.clientWidth;
  });
  await handle.press('Enter');
  assert.equal(await card.getAttribute('style'), null);
});

test('the guide and its help links are usable without scripting', async t => {
  const page = await open(t, 390, { javaScriptEnabled: false });
  assert.equal(await page.locator('.sample-card:visible').count(), 1);
  assert.equal(await page.locator('.glance-demo button:visible:enabled').count(), 0);
  await page.locator('#glance-note-title').click();
  assert.match(await page.locator('.guide-answers').innerText(), /Both tabs stay open/);
  assert.equal(await page.locator('.guide-end p a').getAttribute('href'), '/support#glance');
});

test('browser links share the new default image while Glance and Blancmail keep their own artwork', async t => {
  const page = await open(t, 1024);
  const cards = {};
  for (const route of [guide, '/', '/media', '/features', '/mail']) {
    if (route !== guide) await page.goto(base + route);
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    const alt = await page.locator('meta[property="og:image:alt"]').getAttribute('content');
    assert.equal(await page.locator('meta[name="twitter:image"]').getAttribute('content'), image);
    assert.ok(alt.length > 15);
    cards[route] = new URL(image).pathname;
    if (route === '/mail') continue;
    assert.equal(await page.locator('meta[name="twitter:image:alt"]').getAttribute('content'), alt);
    assert.equal(await page.locator('meta[property="og:image:width"]').getAttribute('content'), '1200');
    assert.equal(await page.locator('meta[property="og:image:height"]').getAttribute('content'), '630');
  }
  assert.equal(cards[guide], '/feature-glance.png');
  assert.equal(cards['/'], '/og-image.png');
  assert.equal(cards['/media'], cards['/']);
  assert.equal(cards['/features'], cards['/']);
  assert.notEqual(cards['/mail'], cards['/']);
});

test('the retired 1Password guide opens Blanc 1 support and leaves search and the sitemap', async t => {
  const page = await open(t, 390);
  await page.goto(base + '/features/1password');
  await page.locator('details[id="1password"][open]').waitFor({ state: 'visible' });
  assert.equal(page.url(), base + '/support?product=desktop#1password');
  assert.equal(await page.locator('a[href="/features/1password"]').count(), 0);
  const results = await (await page.request.get(base + '/search-index.json')).json();
  assert.ok(results.some(doc => doc.url === '/support#1password'));
  assert.ok(results.some(doc => doc.url === guide));
  assert.ok(!results.some(doc => doc.url.startsWith('/features/1password')));
  const sitemap = await (await page.request.get(base + '/sitemap.xml')).text();
  assert.doesNotMatch(sitemap, /\/features\/1password/);
  assert.ok(sitemap.includes(guide));
});
