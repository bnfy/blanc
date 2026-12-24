// These public pages must stay readable without JS, including app deep links.
import assert from 'node:assert/strict';
import { before, after, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
// macOS WebKit uses Option-Tab to include links in keyboard navigation.
const linkTab = process.env.BLANC_SITE_BROWSER === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab';
const documents = [
  ['/privacy', 'Privacy Policy', '/terms', 'blanc-for-android'],
  ['/terms', 'Terms of Service', '/privacy', 'patron'],
];
let browser;
before(async () => {
  browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch();
});
after(() => browser?.close());

async function reader(t, options = {}) {
  const page = await browser.newPage({ reducedMotion: 'reduce', ...options });
  page.setDefaultTimeout(5000);
  const unexpected = [];
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === new URL(base).origin && url.pathname !== '/measurement-region') return route.continue();
    unexpected.push(url.href);
    return route.abort();
  });
  page.on('pageerror', err => unexpected.push(err.message));
  t.after(async () => {
    await page.close();
    assert.deepEqual(unexpected, [], 'no third-party requests, measurement lookup or script exceptions');
  });
  await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'granted'));
  return page;
}

for (const [path, title, other, id] of documents) {
  test(path + ' has working, unmeasured navigation at phone and desktop widths', async t => {
    const page = await reader(t);
    await page.goto(base + path);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day' + path);
    assert.equal(await page.getByRole('heading', { name: title, exact: true, level: 1 }).count(), 1);
    assert.equal(await page.locator('#consent, [data-consent-open], [data-newsletter-prompt]').count(), 0);
    assert.equal(await page.locator('.dl-brand img').getAttribute('src'), '/blanc-2/Blanc-2.svg');
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('main a[href^="#"]')]
      .map(a => a.hash).filter(hash => document.querySelectorAll(hash).length !== 1)), []);
    const nav = page.getByRole('navigation', { name: 'On this page' });
    const menu = nav.getByRole('button');
    for (const width of [320, 390, 768, 820, 1440]) {
      await page.setViewportSize({ width, height: 740 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path + ' ' + width);
      if (width <= 800) {
        await menu.focus();
        await page.keyboard.press('Enter');
        await nav.locator('a').first().waitFor({ state: 'visible' });
        await page.keyboard.press(linkTab);
        assert.ok(await nav.locator('a').first().evaluate(el => el === document.activeElement));
        await page.keyboard.press('Escape');
        assert.equal(await menu.getAttribute('aria-expanded'), 'false');
        assert.ok(await menu.evaluate(el => el === document.activeElement));
        await menu.click();
      } else {
        await nav.locator('button').waitFor({ state: 'hidden' });
      }
      await nav.locator('a[href="#' + id + '"]').click();
      await page.waitForFunction(id => {
        const y = document.getElementById(id).getBoundingClientRect().top;
        return location.hash === '#' + id && y >= 54 && y < 180 &&
          document.querySelector('.legal-index [aria-current="location"]')?.hash === location.hash;
      }, id);
      if (width <= 800) assert.equal(await menu.getAttribute('aria-expanded'), 'false');
      await page.locator('.legal-top').click();
      await page.waitForFunction(() => scrollY < 150);
    }
    await page.locator('.legal-meta a').click();
    await page.waitForURL(base + other);
  });

  test(path + ' exposes the full document without scripting and in print', async t => {
    const page = await reader(t, { javaScriptEnabled: false, viewport: { width: 375, height: 740 } });
    await page.goto(base + path + '#' + id);
    assert.equal(await page.locator('h1').count(), 1);
    assert.ok(await page.locator('.legal-index a').first().isVisible());
    assert.ok(await page.locator('#' + id).isVisible());
    assert.ok(await page.locator('#contact').isVisible());
    await page.emulateMedia({ media: 'print' });
    assert.ok(await page.locator('.legal-index').isHidden());
    assert.ok(await page.locator('#site-footer').isHidden());
    assert.ok(await page.locator('#contact').isVisible());
  });
}

test('privacy links already in apps, forms and help articles still work', async t => {
  const page = await reader(t);
  await page.goto(base + '/privacy');
  for (const anchor of ['what-stays-on-your-device', 'usage-measurement', 'shared-spaces',
    'browsing-the-web-with-blanc', 'blanc-for-iphone', 'blanc-for-android', 'website-measurement',
    'support-chat', 'mail-waitlist', 'mail-reservations', 'android-beta', 'mail-beta-survey', 'mail-survey']) {
    assert.ok(await page.locator('#' + anchor).isVisible(), anchor);
  }
});
