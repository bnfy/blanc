import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const worker = 'https://blanc-newsletter.bnfy-441.workers.dev/subscribe';
let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function home(t, width, { motion = 'reduce', fragment = '', subscribe } = {}) {
  const page = await browser.newPage({ viewport: { width, height: 840 }, reducedMotion: motion });
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  await page.addInitScript(() => localStorage.setItem('measurement-consent-v2', 'denied'));
  await page.route('**/*', (route) => {
    const request = route.request();
    if (request.url() === worker && subscribe) {
      const headers = {
        'Access-Control-Allow-Origin': new URL(base).origin,
        'Access-Control-Allow-Methods': 'POST',
        'Access-Control-Allow-Headers': 'Content-Type',
      };
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      return route.fulfill({ status: subscribe(request.postDataJSON()), headers, json: {} });
    }
    return new URL(request.url()).origin === new URL(base).origin ? route.continue() : route.abort();
  });
  await page.goto(base + '/' + fragment);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 768, 960, 1440]) {
  test('Blanc 2 homepage, navigation and Mail artwork at ' + width, async (t) => {
    const page = await home(t, width);
    const visible = (selector) => page.locator(selector).isVisible();
    assert.ok(await visible('.bar a[href="/mail"]'));
    assert.ok(await visible('.bar a[href="#download"]'));
    assert.equal(await visible('.bar a[href="#island"]'), width > 760);
    assert.equal(await page.locator('.bar a[href="#chromium"]').count(), 0);
    assert.ok(await visible('#chromium'));
    assert.ok(await visible('#chromium-updates[open]'));
    assert.equal(await page.locator('#example .pin:visible').count(), 8);
    assert.equal(await page.locator('.legacy nav a').count(), 4);
    assert.ok(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll('.bar a:where(.button,.mail-link)')].every(
            (a) => a.getBoundingClientRect().right <= innerWidth,
          ),
      ),
    );
    await page.locator('#blanc-mail').scrollIntoViewIfNeeded();
    assert.ok(await visible('#blanc-mail a[href="/mail"]'));
    await page
      .locator('#post-name img')
      .evaluateAll((images) => Promise.all(images.map((img) => img.decode())));
    const [sun, letters] = await page
      .locator('#post-name img')
      .evaluateAll((images) => images.map((img) => img.getBoundingClientRect().toJSON()));
    assert.ok(
      sun.right <= letters.left + 1 &&
        Math.abs(sun.top + sun.bottom - (letters.top + letters.bottom)) < 2,
    );
    assert.ok(
      await page.evaluate(() => {
        const post = document.querySelector('#blanc-mail');
        return (
          getComputedStyle(post).backgroundColor ===
            getComputedStyle(document.documentElement).backgroundColor &&
          getComputedStyle(post).backgroundImage === 'none' &&
          getComputedStyle(post.querySelector('.post-inner')).getPropertyValue('--travel') === '0'
        );
      }),
    );
  });
}

test('Blancmail stamps drift with scrolling and respect motion changes', async (t) => {
  const page = await home(t, 1280, { motion: 'no-preference' });
  // Avoid fractional anchor rounding and wait for scroll-driven rendering at each position.
  await page.locator('#blanc-mail').evaluate((el) => {
    window.scrollBy({ top: el.getBoundingClientRect().top - 20, behavior: 'instant' });
  });
  const stamps = () =>
    page.locator('.post-stamp').evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().x));
  const settled = () =>
    page.waitForFunction(
      () => document.querySelector('.post-inner').style.getPropertyValue('--travel') === '0',
    );
  await settled();
  const [left, right] = await stamps();
  await page.evaluate(() => window.scrollBy({ top: 155, behavior: 'instant' }));
  await page.waitForFunction(
    () => Number(document.querySelector('.post-inner').style.getPropertyValue('--travel')) > 0.1,
  );
  const [outLeft, outRight] = await stamps();
  assert.ok(outLeft < left && outRight > right);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await settled();
  assert.deepEqual(await stamps(), [left, right]);
});

test('Inline Subscribe validates, closes with Escape, retries and confirms without navigating', async (t) => {
  const sent = [];
  const page = await home(t, 390, {
    subscribe: (body) => {
      sent.push(body);
      return sent.length === 1 ? 503 : 202;
    },
  });
  const url = page.url();
  const subscribe = page.locator('.end-subscribe');
  const email = page.locator('#newsletterEmail');
  await page.locator('#end-toggle').click();
  await subscribe.click();
  assert.ok(await page.locator('#newsletterEmail:focus').count());
  await email.press('Enter');
  assert.equal(sent.length, 0);
  await email.press('Escape');
  assert.ok(await subscribe.isVisible());
  await subscribe.click();
  await email.fill('reader@example.invalid');
  await email.press('Enter');
  await page.getByText(/try again later/).waitFor();
  await email.press('Enter');
  await page.getByText(/check your inbox.*24 hours/i).waitFor();
  assert.deepEqual(sent, Array(2).fill({ email: 'reader@example.invalid', website: '' }));
  assert.equal(await email.isVisible(), false);
  assert.equal(page.url(), url);
});

test('Newsletter links open the field and legacy links retain their target', async (t) => {
  const page = await home(t, 1280, { fragment: '#newsletter' });
  await page.locator('#newsletterEmail:focus').waitFor();
  await page.goto(base + '/?from=test#switch');
  await page.waitForURL('**/blanc-1?from=test#switch');
  await page.locator('#switch').waitFor({ state: 'attached' });
});
