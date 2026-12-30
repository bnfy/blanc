// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/mail-microsoft.test.mjs
//
// /mail/microsoft explains Blancmail to a Microsoft 365 administrator, sends them to
// Microsoft to approve it, and is where Microsoft returns them.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const tenant = '00000000-1111-2222-3333-444444444444';
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function visit(query, check, width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const elsewhere = [];
  try {
    const page = await context.newPage();
    await page.route('**/*', (route) => {
      if (new URL(route.request().url()).origin === new URL(baseURL).origin) return route.continue();
      elsewhere.push(route.request().url());
      return route.abort();
    });
    await page.goto(`${baseURL}/mail/microsoft${query}`);
    await check(page);
    assert.deepEqual(elsewhere, [], 'nothing is loaded from anywhere else');
  } finally { await context.close(); }
}

const seen = async (page) => ({
  heading: await page.locator('h1').innerText(),
  states: await page.locator('[data-approval]:visible').evaluateAll((all) => all.map((el) => el.dataset.approval)),
  about: await page.locator('#approving').innerText(),
  search: new URL(page.url()).search,
});

test('it asks for approval of exactly the mail permissions, on Microsoft’s site', async () => {
  await visit('', async (page) => {
    assert.deepEqual(await seen(page), { heading: 'Approve Blancmail.', states: ['ask'], about: 'What you’re approving', search: '' });
    const link = new URL(await page.getByRole('link', { name: 'Approve with Microsoft' }).getAttribute('href'));
    assert.equal(link.origin + link.pathname, 'https://login.microsoftonline.com/organizations/v2.0/adminconsent');
    assert.deepEqual(Object.fromEntries(link.searchParams), {
      client_id: '3a2c905d-c433-4f11-b188-e9e4528d4e76',
      scope: ['Mail.ReadWrite', 'Mail.Send', 'User.Read'].map((name) => `https://graph.microsoft.com/${name}`).join(' '),
      redirect_uri: 'https://blanc.day/mail/microsoft',
    });
  });
});

test('after approval it says so, and drops the organization’s ID from the address', async () => {
  await visit(`?admin_consent=True&tenant=${tenant}&scope=x`, async (page) => {
    const approved = { heading: 'Approved.', states: ['approved'], about: 'What you approved', search: '?admin_consent=True' };
    assert.deepEqual(await seen(page), approved);
    await page.reload();
    assert.deepEqual(await seen(page), approved, 'and after a reload');
  });
});

// Microsoft sends admin_consent=True with an error too.
test('an error is never shown as an approval', async () => {
  await visit(`?admin_consent=True&error=access_denied&error_description=${tenant}`, async (page) => {
    const failed = { heading: 'Not approved yet.', states: ['failed'], about: 'What you’re approving', search: '?error=access_denied' };
    assert.deepEqual(await seen(page), failed);
    const tryAgain = page.getByRole('link', { name: 'Try Again' });
    assert.match(await tryAgain.getAttribute('href'), /^https:\/\/login\.microsoftonline\.com\/organizations\/v2\.0\/adminconsent\?/);
  });
  await visit('?admin_consent=False', async (page) => assert.deepEqual((await seen(page)).states, ['ask']));
});

test('it fits a phone', async () => {
  await visit('', async (page) => {
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.ok((await page.getByRole('link', { name: 'Approve with Microsoft' }).boundingBox()).height >= 44);
  }, 390);
});

test('its address, which Microsoft adds the organization’s ID to, reaches nobody else', () => {
  const rules = readFileSync(new URL('../../site/public/_headers', import.meta.url), 'utf8').split('\n\n').find((block) => /^\/mail\/microsoft$/m.test(block));
  assert.match(rules, /Referrer-Policy: no-referrer/);
  assert.match(rules, /script-src 'self' 'unsafe-inline';/);
  assert.match(rules, /connect-src 'self';/);
});
