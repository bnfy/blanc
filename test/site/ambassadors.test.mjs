import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const base = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const endpoint = 'https://blanc-newsletter.bnfy-441.workers.dev/ambassador-apply';
const fields = {
  name: 'Example Creator',
  email: 'test@example.com',
  profileUrl: 'https://example.com/my-work',
  introduction: 'I write about design and want to try the Island.',
};
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => browser?.close());

async function openPilot(t, options = {}) {
  const page = await browser.newPage({ reducedMotion: 'reduce', ...options });
  t.after(() => page.close());
  page.setDefaultTimeout(6000);
  const submissions = [];
  const responses = [];
  // Never send an application, even when testing the native form fallback.
  await page.route('**/*', route => {
    const request = route.request();
    if (request.url() === endpoint && request.method() === 'POST') {
      submissions.push(request);
      return route.fulfill({
        status: responses.shift() ?? 202,
        headers: { 'Access-Control-Allow-Origin': new URL(base).origin },
        contentType: 'text/html', body: 'Application stub',
      });
    }
    return request.method() === 'GET' && new URL(request.url()).origin === new URL(base).origin
      ? route.continue() : route.abort();
  });
  assert.equal((await page.goto(base + '/ambassadors')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return { page, submissions, responses };
}

async function fillForm(page) {
  await page.getByRole('link', { name: 'Introduce yourself' }).click();
  assert.equal(new URL(page.url()).hash, '#apply');
  for (const [name, value] of Object.entries(fields)) await page.locator('#apply [name="' + name + '"]').fill(value);
  return page.getByRole('button', { name: 'Send application' });
}

test('Ambassadors validates HTTPS links, preserves retries and confirms only successful delivery', async t => {
  const { page, submissions, responses } = await openPilot(t);
  const submit = await fillForm(page);
  const profile = page.locator('[name="profileUrl"]');
  await profile.fill('http://example.com');
  await submit.click();
  assert.equal(await profile.evaluate(input => input.validity.patternMismatch), true);
  assert.equal(submissions.length, 0);
  await profile.fill(fields.profileUrl);
  const status = page.locator('#apply [role="status"]');
  for (const [code, message] of [[400, 'Check your email'], [429, 'Too many attempts'], [503, 'We couldn’t send']]) {
    responses.push(code);
    await submit.click();
    await status.filter({ hasText: message }).waitFor();
    assert.equal(await page.locator('[name="introduction"]').inputValue(), fields.introduction);
    assert.ok(await submit.isEnabled());
  }
  await submit.click();
  await status.filter({ hasText: 'Thank you' }).waitFor();
  assert.equal(await page.locator('#apply fieldset').isVisible(), false);
  assert.equal(submissions.length, 4);
  for (const request of submissions) assert.deepEqual(request.postDataJSON(), { ...fields, blancCheck: '' });
});

test('Ambassadors sends an equivalent native POST without JavaScript', async t => {
  const { page, submissions } = await openPilot(t, { javaScriptEnabled: false });
  const submit = await fillForm(page);
  await submit.click();
  await page.waitForURL(endpoint);
  assert.equal(submissions.length, 1);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(submissions[0].postData())), { ...fields, blancCheck: '' });
});

test('Ambassadors keeps the portrait aligned and the application accessible on phone and desktop', async t => {
  const { page } = await openPilot(t);
  assert.equal(await page.getByRole('link', { name: 'Explore features' }).getAttribute('href'), '/features');
  assert.equal(await page.locator('.ambassador-art img').evaluateAll(images => images.every(i => i.naturalWidth > 0)), true);
  assert.equal(await page.locator('.ambassador-hero').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
  await page.locator('#apply summary').press('Enter');
  assert.ok(await page.locator('#apply details p').isVisible());
  for (const width of [320, 390, 768, 800, 801, 1000, 1001, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + 'px overflow');
    // Measure in one frame while WebKit adjusts the scroll offset after resizing.
    const gap = await page.evaluate(() =>
      document.querySelector('.ambassador-pilot').getBoundingClientRect().top -
      document.querySelector('.ambassador-art img').getBoundingClientRect().bottom);
    assert.ok(Math.abs(gap) < 1, width + 'px portrait edge');
  }
});
