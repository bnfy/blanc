// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/site-type.test.mjs
//
// Blanc 2.0's website type (December 2026): every heading is Allo Display,
// Black (its one weight) at 0 tracking, and text is Allo Text, both committed
// and built by site/scripts/build-site-fonts.py. Blancmail uses the same display cut
// with its own fallback stack. Product replicas keep the released app's faces. This replaced
// the Blubird checks of October 15, 2026.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
let browser;
before(async () => {
  browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch();
});
after(async () => { await browser?.close(); });

async function openPage(path = '/blanc-1/tour', width = 1440) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  // No analytics or other remote requests leave these tests.
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin
    ? route.continue() : route.abort());
  await page.addInitScript(() => { try { localStorage.setItem('measurement-consent-v2', 'denied'); } catch {} });
  if (path) {
    await page.goto(`${baseURL}${path}`);
    await page.evaluate(() => document.fonts.ready);
  }
  return { page, context };
}

const display = /^"?Allo Display"?, "?Allo Display Fallback/;
const allo = /^"?Allo"?,/;
const text = /^"?Allo Text"?, "?Allo Fallback/;

test('the homepage names both apps and uses the site’s Allo Display and Text stacks', async () => {
  const { page, context } = await openPage('/blanc-1/tour');
  try {
    const type = await page.evaluate(() => {
      const font = selector => getComputedStyle(document.querySelector(selector));
      const h1 = document.querySelector('main h1');
      return {
        h1Text: h1.textContent.trim(),
        h2s: [...document.querySelectorAll('main h2')].map(h2 => [getComputedStyle(h2).fontFamily, getComputedStyle(h2).fontWeight, h2.textContent.trim()]),
        lead: font('main .lead').fontFamily,
        nav: font('.revamp-nav-link').fontFamily,
        tagline: document.querySelectorAll('#site-footer .website-footer-identity p').length,
      };
    });
    assert.equal(type.h1Text, 'Blanc Browser and Blancmail');
    for (const [family, weight, title] of type.h2s) {
      if (title === 'Private email that keeps work and personal apart.') { assert.match(family, allo, title); continue; }
      assert.match(family, display, title);
      assert.equal(weight, '900', title);
    }
    assert.match(type.lead, text, 'homepage copy');
    assert.match(type.nav, text, 'header links');
    assert.equal(type.tagline, 0, 'the footer has no tagline');
    await page.goto(`${baseURL}/features`);
    const other = await page.evaluate(() => ({
      token: getComputedStyle(document.documentElement).getPropertyValue('--site-font-display').trim(),
      body: getComputedStyle(document.body).fontFamily,
    }));
    assert.match(other.token, /Allo Display/);
    assert.match(other.body, text);
  } finally { await context.close(); }
});

// Legal pages set their headline in Allo Display; their section headings
// read as part of the legal text, in Allo Text.
const legalRoutes = ['/privacy', '/terms'];
// /mail is set in Allo, the Blancmail apps' typeface (owner, December 4,
// 2026); its own test is test/site/mail-overview.test.mjs.
const routes = ['/blanc-1', '/features', '/features/island', '/features/command-palette', '/features/mouse-gestures', '/features/glance', '/features/reopen-closed-tabs', '/features/tab-groups', '/features/vertical-tabs', '/features/quiet-tabs', '/features/start-page', '/features/spaces', '/features/profiles', '/features/sync', '/features/security', '/bangs', '/ublock-origin-after-chrome', '/features/ad-blocking', '/features/private-tabs', '/download', '/changelog', '/about', '/faq', '/media', '/ambassadors', '/roadmap', '/compare', '/support', '/patron', '/privacy', '/terms'];

test('every page headline and section heading is Allo Display at 0 tracking, text is Allo Text, and nothing overflows', { timeout: 180000 }, async () => {
  const { page, context } = await openPage(null);
  try {
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of routes) {
        const response = await page.goto(`${baseURL}${route}`);
        assert.equal(response.status(), 200, route);
        await page.evaluate(() => document.fonts.ready);
        const type = await page.evaluate(() => {
          const h1 = document.querySelector('main h1, .hero h1, h1');
          const s = getComputedStyle(h1);
          const h2 = document.querySelector('main h2');
          const h2Style = h2 ? getComputedStyle(h2) : null;
          return {
            font: s.fontFamily, weight: s.fontWeight, tracking: parseFloat(s.letterSpacing) || 0,
            h2Font: h2Style ? h2Style.fontFamily : null, h2Weight: h2Style ? h2Style.fontWeight : null,
            body: getComputedStyle(document.body).fontFamily,
            overflow: document.documentElement.scrollWidth > innerWidth,
          };
        });
        assert.equal(type.overflow, false, `${width}px ${route} overflows`);
        assert.match(type.font, display, `${width}px ${route} h1 is Allo Display`);
        assert.equal(type.weight, '900', `${route} h1 weight`);
        assert.equal(type.tracking, 0, `${route} h1 tracking`);
        assert.match(type.body, text, `${route} text is Allo Text`);
        if (type.h2Font && legalRoutes.includes(route)) {
          assert.match(type.h2Font, text, `${route} legal section headings are Allo Text`);
        } else if (type.h2Font) {
          assert.match(type.h2Font, display, `${route} section headings are Allo Display`);
          assert.equal(type.h2Weight, '900', `${route} section heading weight`);
        }
      }
    }
  } finally { await context.close(); }
});

// Blancmail uses Blanc 2's display cut. The earlier tour retains its own Allo face.
test('Blancmail headings use Allo Display, the original tour uses Allo and neither uses Blubird', { timeout: 120000 }, async () => {
  const { page, context } = await openPage(null);
  try {
    for (const route of ['/blanc-1/tour', '/mail', '/mail/address', '/mail/compare', '/mail/reserve', '/mail/reserve/release', '/mail/keep', '/mail/keep/done', '/mail/microsoft', '/mail/privacy', '/mail/terms', '/mail/survey']) {
      const response = await page.goto(`${baseURL}${route}`);
      assert.equal(response.status(), 200, route);
      const scope = route === '/blanc-1/tour' ? '#blanc-mail' : 'main';
      const type = await page.evaluate((scope) => {
        const root = document.querySelector(scope);
        if (!root) return null;
        return {
          headings: [...root.querySelectorAll('h1, h2, h3')].map(el => [el.textContent.trim().slice(0, 40), getComputedStyle(el).fontFamily]),
          blubird: [...root.querySelectorAll('*'), ...document.querySelectorAll('.mail-bar *')]
            .filter(el => /Blubird/.test(getComputedStyle(el).fontFamily)).map(el => el.textContent.trim().slice(0, 40)),
        };
      }, scope);
      assert.ok(type, `${route} has a ${scope}`);
      assert.ok(type.headings.length > 0, route);
      const headingFont = route === '/blanc-1/tour' ? allo : /^"?Allo Display"?, "?Allo"?,/;
      for (const [title, family] of type.headings) assert.match(family, headingFont, `${route}: ${title}`);
      assert.deepEqual(type.blubird, [], `${route} uses no Blubird`);
    }
  } finally { await context.close(); }
});

test('no page declares Newsreader or Blubird any more', async () => {
  for (const route of ['/', '/blanc-1/tour', '/features', '/media', '/mail']) {
    const { page, context } = await openPage(route);
    try {
      const declared = await page.evaluate(() => [...document.fonts].filter(f => /Newsreader|Blubird/.test(f.family)).map(f => f.family));
      assert.deepEqual(declared, [], `${route} declares no Newsreader or Blubird face`);
    } finally { await context.close(); }
  }
});

test('the Patron page and the inline newsletter form set every heading in Allo Display and their copy in Allo Text', async () => {
  const { page, context } = await openPage('/patron');
  try {
    const patron = await page.evaluate(() => ({
      headings: [...document.querySelectorAll('main :is(h1, h2:not(.sr-only), h3), main summary')].map(el => [el.textContent.trim(), getComputedStyle(el).fontFamily, getComputedStyle(el).fontWeight]),
      copy: [...document.querySelectorAll('main p, main .patron-button')].map(el => [el.textContent.trim().slice(0, 30), getComputedStyle(el).fontFamily]),
    }));
    for (const [title, family, weight] of patron.headings) {
      assert.match(family, display, title);
      assert.equal(weight, '900', title);
    }
    for (const [snippet, family] of patron.copy) {
      if (!/^US\$\d/.test(snippet)) assert.match(family, text, snippet);
    }
    await page.goto(`${baseURL}/download`);
    const card = await page.evaluate(() => {
      const el = document.querySelector('.end-news');
      return {
        title: getComputedStyle(el.querySelector('h2')).fontFamily,
        weight: getComputedStyle(el.querySelector('h2')).fontWeight,
        copy: [...el.querySelectorAll('p, input[type="email"], button')].map(node => getComputedStyle(node).fontFamily),
      };
    });
    assert.match(card.title, display, 'card title');
    assert.equal(card.weight, '900', 'card title weight');
    for (const family of card.copy) assert.match(family, text, 'card copy');
  } finally { await context.close(); }
});
