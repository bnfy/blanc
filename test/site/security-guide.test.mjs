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
  assert.equal((await page.goto(base + '/features/security')).status(), 200);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

for (const width of [320, 390, 820, 1440]) {
  test('Security shows one connection state at a time at ' + width, async t => {
    const touch = width < 800;
    const page = await open(t, width, { hasTouch: touch, javaScriptEnabled: width !== 320 });
    const exampleRequests = [];
    page.on('request', request => {
      if (new URL(request.url()).hostname === 'shop.example') exampleRequests.push(request.url());
    });
    assert.equal(await page.locator('.dl-brand').getAttribute('href'), '/');
    const actions = page.locator('.guide-actions');
    assert.ok(await actions.evaluate(el => el.offsetHeight <= el.firstElementChild.offsetHeight + 1));
    await page.locator('.security-art img').evaluate(img => img.decode());
    await page.locator('a[href="#try-security"]').click();
    const options = page.getByRole('radiogroup', { name: 'Example connection' });
    const status = page.locator('.connection-status');
    const height = await status.evaluate(el => el.offsetHeight);
    assert.ok(await options.getByRole('radio', { name: 'HTTPS', exact: true }).isChecked());
    for (const [label, url, title, copy] of [
      ['HTTP', 'http://shop.example', 'Connection is not secure', 'read or changed in transit'],
      ['Warning', 'https://shop.example', 'Certificate problem', 'expired or not valid yet'],
      ['HTTPS', 'https://shop.example', 'Connection is secure', 'lookalike site'],
    ]) {
      const choice = options.getByRole('radio', { name: label, exact: true });
      assert.ok(await choice.evaluate(el => el.offsetHeight >= 44));
      if (touch) await choice.tap();
      else await choice.click();
      assert.ok(await choice.isChecked());
      const example = status.locator('.connection-example:visible');
      assert.equal(await example.count(), 1);
      assert.equal(await example.locator('.connection-url').innerText(), url);
      assert.equal(await example.locator('strong').innerText(), title);
      assert.ok((await example.innerText()).includes(copy));
      assert.equal(await status.evaluate(el => el.offsetHeight), height);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    }
    assert.deepEqual(exampleRequests, []);
    assert.equal(await page.locator('.security-address').evaluate(el => getComputedStyle(el).animationName), 'none');
    assert.equal(page.url(), base + '/features/security#try-security');
  });
}

test('Security keeps focus visible through keyboard changes and explains permissions', async t => {
  const page = await open(t, 1216, { reducedMotion: 'no-preference' });
  const options = page.getByRole('radiogroup', { name: 'Example connection' });
  await options.getByRole('radio', { name: 'HTTPS', exact: true }).press('ArrowRight');
  assert.ok(await options.getByRole('radio', { name: 'HTTP', exact: true }).isChecked());
  await page.keyboard.press('ArrowRight');
  const warning = options.getByRole('radio', { name: 'Warning' });
  assert.ok(await warning.isChecked());
  assert.deepEqual(await warning.evaluate(el => [
    document.activeElement === el, getComputedStyle(el.closest('label')).outlineStyle,
  ]), [true, 'solid']);
  assert.equal(await page.locator('.security-address').evaluate(el => getComputedStyle(el).animationName), 'address-lift');
  for (const [id, text] of [
    ['security-login-title', 'Chrome Web Store'],
    ['security-recovery-title', 'Stop allowing'],
    ['security-network-title', 'Blanc Blocker'],
  ]) {
    await page.locator('#' + id).press('Enter');
    assert.ok(await page.getByText(text, { exact: false }).first().isVisible());
  }
});

test('Security keeps inbound links, visible audit status, private reporting and social metadata', async t => {
  const page = await open(t, 390, { javaScriptEnabled: false });
  for (const name of ['security', 'security-runs', 'security-leaves', 'security-network', 'security-login',
    'security-calls', 'security-recovery', 'security-baseline', 'security-verify', 'release-verification',
    'security-audit', 'security-note', 'security-close']) {
    assert.equal(await page.locator('#' + name + '-title').count(), 1, name);
  }
  assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'), 'https://blanc.day/features/security');
  assert.equal(new URL(await page.locator('meta[property="og:image"]').getAttribute('content')).pathname, '/feature-security.png');
  await page.locator('a[href="#security-verify-title"]').click();
  assert.equal(page.url(), base + '/features/security#security-verify-title');
  const checks = page.locator('.security-checks');
  assert.ok(await checks.getByText(/independent external security audit/).isVisible());
  for (const href of ['/trust#release-verification-title', '/trust#security-audit-title',
    'mailto:support@blanc.day?subject=Security', 'https://github.com/bnfy/blanc/security/policy']) {
    assert.ok(await checks.locator('a[href="' + href + '"]').isVisible(), href);
  }
  const end = page.locator('.guide-end a[data-feature="security"]');
  assert.equal(await end.count(), 2);
  assert.equal(await page.locator('.guide-end [data-cta-position="feature-close"]').getAttribute('href'), '/download#betas');
  assert.equal(await page.locator('.guide-end [data-cta-position="truth-note"]').getAttribute('href'), '/privacy');
});
