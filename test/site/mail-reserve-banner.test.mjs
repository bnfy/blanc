// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/mail-reserve-banner.test.mjs
//
// The Blancmail reservation banner (components/MailReserveBanner.astro): a
// slim dark strip above the site header while site/src/data/mail-reservations.json
// says reservations are open. It is one link to /mail#download, where the
// iPhone beta's TestFlight link is (owner, December 7, 2026), scrolls away
// while the header stays put, and is left off the Mail, legal and What's New
// pages. These checks assume reservations are open.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const reservations = JSON.parse(readFileSync(new URL('../../site/src/data/mail-reservations.json', import.meta.url), 'utf8'));
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function openPage(path = '/blanc-1', width = 1440, height = 900) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  // No analytics or other remote requests leave these tests.
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  await page.addInitScript(() => { try { localStorage.setItem('measurement-consent-v2', 'denied'); } catch {} });
  if (path) {
    await page.goto(`${baseURL}${path}`);
    await page.evaluate(() => document.fonts.ready);
  }
  return { page, context };
}

// Once reservations close the banner is gone, and these checks skip rather than fail.
const skip = reservations.open ? false : 'reservations are closed (mail-reservations.json), so there is no banner';

test('the banner leads the site pages, and stays off the Mail, legal and What\'s New pages', { skip }, async () => {
  const { page, context } = await openPage(null);
  try {
    for (const path of ['/blanc-1', '/android-beta']) {
      await page.goto(`${baseURL}${path}`);
      const banner = page.locator('.mail-reserve-banner');
      assert.equal(await banner.count(), 1, `${path}: one banner`);
      assert.equal(await banner.getAttribute('href'), '/mail#download', `${path}: links to the iPhone beta`);
      assert.ok((await banner.innerText()).includes(`@${reservations.endings[0]}`), `${path}: names the default ending`);
      // It sits above the header, right after the skip link.
      assert.equal(await page.evaluate(() => document.querySelector('.skip-link').nextElementSibling?.classList.contains('mail-reserve-banner')), true, path);
    }
    for (const path of ['/download', '/features/island', '/features/command-palette', '/features/mouse-gestures', '/features/glance', '/features/reopen-closed-tabs', '/features/tab-groups', '/features/vertical-tabs', '/features/quiet-tabs', '/features/start-page', '/features/spaces', '/features/profiles', '/features/sync', '/features/ad-blocking', '/features/private-tabs', '/features/security', '/bangs', '/ublock-origin-after-chrome', '/404', '/patron', '/mail', '/mail/reserve', '/mail/privacy', '/privacy', '/terms', '/whats-new/1.38']) {
      await page.goto(`${baseURL}${path}`);
      assert.equal(await page.locator('.mail-reserve-banner').count(), 0, `${path}: no banner`);
    }
  } finally { await context.close(); }
});

test('the banner scrolls away while the header stays at the top', { skip }, async () => {
  for (const path of ['/blanc-1', '/android-beta']) {
    const { page, context } = await openPage(path);
    try {
      await page.evaluate(() => scrollTo(0, 600));
      await page.waitForFunction(() => scrollY >= Math.min(600, document.documentElement.scrollHeight - innerHeight));
      const box = await page.evaluate(() => ({
        bannerBottom: document.querySelector('.mail-reserve-banner').getBoundingClientRect().bottom,
        headerTop: document.querySelector('.site-header').getBoundingClientRect().top,
      }));
      assert.ok(box.bannerBottom <= 0, `${path}: banner off screen (${box.bannerBottom})`);
      assert.equal(box.headerTop, 0, `${path}: header pinned at the top`);
    } finally { await context.close(); }
  }
});

test('phones show only the short ask and the Join button, on one 40px line, with nothing overflowing', { skip }, async () => {
  for (const width of [320, 375, 640, 641, 1440]) {
    const { page, context } = await openPage('/blanc-1', width);
    try {
      const state = await page.evaluate(() => {
        const banner = document.querySelector('.mail-reserve-banner');
        const shown = selector => banner.querySelector(selector).getClientRects().length > 0;
        return {
          height: banner.getBoundingClientRect().height,
          lead: shown('.mail-reserve-banner-lead'),
          ask: shown('.mail-reserve-banner-ask'),
          short: shown('.mail-reserve-banner-short'),
          action: shown('.mail-reserve-banner-action'),
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      // One line is 40px; allow for subpixel rounding, not a second line.
      assert.ok(Math.abs(state.height - 40) < 1, `${width}px: one 40px line (${state.height})`);
      assert.equal(state.lead, width > 640, `${width}px: lead text`);
      assert.equal(state.ask, width > 640, `${width}px: the full ask`);
      assert.equal(state.short, width <= 640, `${width}px: the short ask`);
      assert.equal(state.action, true, `${width}px: Join stays`);
      assert.equal(state.overflow, false, `${width}px: no horizontal overflow`);
    } finally { await context.close(); }
  }
});

test('clicking the banner opens the iPhone beta on /mail', { skip }, async () => {
  const { page, context } = await openPage('/android-beta', 390);
  try {
    await page.locator('.mail-reserve-banner').click();
    await page.waitForURL(url => new URL(url).pathname === '/mail' && new URL(url).hash === '#download');
  } finally { await context.close(); }
});

test('the open phone menu fits under the banner before the page scrolls', { skip }, async () => {
  // A phone on its side: short enough that the menu, with Browser open, scrolls.
  const { page, context } = await openPage('/android-beta', 844, 390);
  try {
    await page.locator('.site-menu-toggle').click();
    await page.locator('[data-browser-trigger]').click();
    const bottom = await page.evaluate(() => document.querySelector('.site-nav-links').getBoundingClientRect().bottom);
    assert.ok(bottom <= 390 + 0.5, `menu ends inside the window (${bottom})`);
  } finally { await context.close(); }
});
