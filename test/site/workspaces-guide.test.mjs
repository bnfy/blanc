import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const path = '/features/spaces';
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
  test('Spaces switcher and editor work independently at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, {hasTouch: touch});
    const activate = item => touch ? item.tap() : item.click();
    const demo = page.locator('.space-demo');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    const active = demo.locator('.space-panel:visible');
    assert.equal(await active.locator('strong').innerText(), 'On repeat');
    assert.equal(await active.evaluate(panel => getComputedStyle(panel).animationName), 'none');
    for (const [name, count, first] of [['Studio', 4, 'Shoot schedule'], ['Weekend', 2, 'Brunch spots'], ['On repeat', 3, 'Live sessions']]) {
      const option = demo.getByRole('radio', { name: new RegExp(name) });
      await activate(option);
      assert.ok(await option.isChecked());
      assert.equal(await active.locator('strong').innerText(), name);
      assert.equal(await active.locator('li').count(), count);
      assert.equal(await active.locator('li').first().innerText(), first);
      // The icons are lazy, so a newly shown panel's start loading only now, and
      // Chromium can reject a decode() made before that. Wait for each load first.
      await active.locator('img').evaluateAll(images => Promise.all(images.map(async img => {
        if (!img.complete) await new Promise((resolve, reject) => {
          img.addEventListener('load', resolve, { once: true });
          img.addEventListener('error', () => reject(new Error(`${img.src} failed to load`)), { once: true });
        });
        await img.decode();
      })));
    }
    const editor = page.locator('.space-editor');
    assert.equal(await editor.getByRole('radio').count(), 24);
    const name = editor.getByRole('textbox', {name: 'Space name'});
    await name.fill('Concerts');
    const tile = editor.locator('.space-tile');
    const original = await tile.evaluate(el => [el.innerHTML, getComputedStyle(el).backgroundColor]);
    await activate(editor.getByRole('radio', {name: 'sage'}));
    await activate(editor.getByRole('radio', {name: 'music'}));
    const result = await tile.evaluate(el => [el.innerHTML, getComputedStyle(el).backgroundColor]);
    assert.notEqual(result[0], original[0]);
    assert.equal(result[1], 'rgb(66, 108, 76)');
    assert.equal(await name.inputValue(), 'Concerts');
    assert.equal(await active.locator('strong').innerText(), 'On repeat');
    for (const component of [demo, editor]) {
      assert.ok(await component.locator('label').evaluateAll(labels => labels.every(el => {
        const box = el.getBoundingClientRect();
        return box.left >= 0 && box.right <= innerWidth && box.height >= 44 && el.scrollWidth <= el.clientWidth;
      })));
    }
  });
}

test('Space choices use the keyboard and preserve the beta CTA and legacy links', async t => {
  const page = await open(t, 1280);
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day' + path);
  assert.match(await page.locator('meta[property="og:image"]').getAttribute('content'), /feature-workspaces\.png/);
  await page.locator('.spaces-art img').evaluate(img => img.decode());
  await page.locator('.space-demo input:checked').press('ArrowDown');
  assert.equal(await page.locator('.space-panel:visible strong').innerText(), 'Studio');
  const focusOutline = selector => page.locator(selector + ' label:has(:checked):focus-within')
    .evaluate(el => getComputedStyle(el).outlineStyle);
  assert.equal(await focusOutline('.space-demo'), 'solid');
  await page.locator('.space-editor [name=space-symbol]:checked').press('ArrowRight');
  assert.equal(await page.locator('[name=space-symbol]:checked').inputValue(), 'heart');
  assert.equal(await focusOutline('.space-editor'), 'solid');
  const cta = page.locator('.guide-end [data-track="feature_cta_click"]');
  assert.equal(await cta.getAttribute('data-feature'), 'named-workspaces');
  assert.equal(await cta.getAttribute('href'), '/download#betas');
  assert.equal(await page.locator('.dl-brand').getAttribute('href'), '/');
  await page.locator('a[href="/support#workspaces"]').click();
  const link = page.locator('#workspaces a[href="/features/spaces"]');
  await link.waitFor();
  await link.click();
  await page.waitForURL(base + path);
});

test('Spaces guide still switches sample tabs and expands help without scripts', async t => {
  const page = await open(t, 390, {javaScriptEnabled: false});
  await page.getByRole('radio', {name: /Weekend/}).click();
  assert.equal(await page.locator('#tabs-coffee:visible li').count(), 2);
  await page.locator('summary').filter({hasText: 'Can I move just one tab?'}).click();
  assert.ok(await page.getByText(/right-click a regular web tab/).isVisible());
});

test('old Spaces links go to the canonical guide and only the new URL is indexed', async t => {
  const page = await open(t, 390);
  const previous = '/features/workspaces';
  for (const suffix of ['', '/']) {
    const target = base + path + '#workspaces-section-1';
    await page.goto(base + previous + suffix + '#workspaces-section-1');
    await page.waitForURL(target);
    assert.ok(await page.locator('#workspaces-section-1').isVisible());
  }
  const results = await (await page.request.get(base + '/search-index.json')).json();
  assert.ok(results.some(doc => doc.url === path));
  assert.ok(!results.some(doc => doc.url.startsWith(previous)));
  const sitemap = await (await page.request.get(base + '/sitemap.xml')).text();
  assert.ok(sitemap.includes('https://blanc.day' + path + '</loc>'));
  assert.ok(!sitemap.includes(previous));
});
