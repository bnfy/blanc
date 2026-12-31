// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/mail-bar.test.mjs
// Webmail sign-in moves into the menu on narrow phones.
import macRelease from '../../site/src/data/mail-mac-release.json' with { type: 'json' };
import iphoneBeta from '../../site/src/data/mail-iphone-beta.json' with { type: 'json' };
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';
import { createHash } from 'node:crypto';
import { readFileSync as readWord } from 'node:fs';
// The bar's lettering (the wordmark without Ping) carries its own content hash, so a changed SVG reaches every browser.
// The app icon’s Ping mark stands before it.
const WORD_VERSION = createHash('sha256').update(readWord(new URL('../../site/public/mail/wordmark/blancmail-lettering-light.svg', import.meta.url))).digest('hex').slice(0, 8);

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const isWebKit = process.env.BLANC_SITE_BROWSER === 'webkit';
const pages = ['/mail', '/mail/address', '/mail/compare', '/mail/privacy', '/mail/terms', '/mail/microsoft'];
let browser;
before(async () => { browser = await (isWebKit ? webkit : chromium).launch(); });
after(async () => { await browser?.close(); });

async function openPage(path, width = 1440, options = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  // No analytics or other remote requests leave these tests.
  await page.route('**/*', route => new URL(route.request().url()).origin === new URL(baseURL).origin ? route.continue() : route.abort());
  await page.addInitScript(() => { try { localStorage.setItem('measurement-consent-v2', 'denied'); } catch {} });
  await page.goto(`${baseURL}${path}`);
  await page.evaluate(() => document.fonts.ready);
  return { page, context };
}

const waitOpen = (page, id, open = true) =>
  page.waitForFunction(([id, open]) => document.getElementById(id).matches(':popover-open') === open, [id, open]);
const scrollDown = async page => {
  await page.mouse.move(page.viewportSize().width / 2, 450);
  for (let i = 0; i < 8; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(60); }
  await page.waitForFunction(() => scrollY > 1000);
};

test('every Mail page names the product, leads back to /mail and links to its sections', async () => {
  const { page, context } = await openPage('/mail');
  try {
    for (const path of pages) {
      await page.goto(`${baseURL}${path}`);
      const bar = await page.evaluate(() => {
        const nav = document.querySelector('.mail-bar nav');
        return {
          name: nav.getAttribute('aria-label'),
          // The wordmark's alt text is its own name, as its SVG's <title> says.
          title: nav.querySelector('.mail-bar-title .mail-bar-wordmark').alt,
          word: nav.querySelector('.mail-bar-wordmark').getAttribute('src'),
          mark: [...nav.querySelectorAll('.mail-bar-title img')].map(img => [img.className, img.getAttribute('alt')]),
          href: nav.querySelector('.mail-bar-title').getAttribute('href'),
          sections: [...nav.querySelectorAll('.mail-bar-links a')].map(a => a.getAttribute('href')),
          labels: [...nav.querySelectorAll('.mail-bar-links a')].map(a => a.textContent.trim()),
          menu: [...document.querySelectorAll('#mail-bar-menu [aria-label="Sections"] a')].map(a => a.getAttribute('href')),
          popovers: [...document.querySelectorAll('.mail-bar [popover]')].map(pop => pop.id),
        };
      });
      const sections = ['/mail#features', '/mail/address', '/mail/compare', '/mail#pricing', '/mail#support'];
      assert.deepEqual(bar, { name: 'Blancmail', title: 'Blancmail', word: `/mail/wordmark/blancmail-lettering-light.svg?v=${WORD_VERSION}`, mark: [['mail-bar-mark', ''], ['mail-bar-wordmark', 'Blancmail']], href: '/mail', sections, labels: ['The app', 'Private mail', 'Compare', 'Pricing', 'FAQ'], menu: [...sections, 'https://mail.inbox.day/'], popovers: ['mail-bar-menu'] }, path);
      if (path === '/mail/compare') {
        assert.equal(await page.locator('.mail-bar-links a[href="/mail/compare"]').getAttribute('aria-current'), 'page');
      }
    }
  } finally { await context.close(); }
});

test('Sign in, the address tour and the footer open hosted webmail', async () => {
  for (const width of [320, 375, 390, 701, 901, 1440]) {
    const { page, context } = await openPage('/mail', width);
    try {
      for (const path of pages) {
        await page.goto(baseURL + path);
        if (width <= 512) await page.locator('.mail-bar-sections').click();
        const link = page.locator('.mail-bar').getByRole('link', { name: 'Sign in', exact: true });
        await link.click({ trial: true, timeout: 3000 });
        assert.equal(await link.getAttribute('href'), 'https://mail.inbox.day/');
        const destinations = await page.locator('main, footer').getByText(/^Open webmail/).evaluateAll(
          anchors => anchors.map(anchor => anchor.href),
        );
        assert.deepEqual(destinations, Array(['/mail','/mail/address'].includes(path) ? 2 : 1).fill('https://mail.inbox.day/'));
      }
    } finally { await context.close(); }
  }
});

test('the bar is white, with a hairline only once the page scrolls under it', async () => {
  for (const width of [1440, 390]) {
    const { page, context } = await openPage('/mail/privacy', width);
    try {
      const look = () => page.evaluate(() => {
        const css = selector => getComputedStyle(document.querySelector(selector));
        return {
          bar: css('.mail-bar').backgroundColor,
          blur: css('.mail-bar').backdropFilter,
          logo: [...document.querySelectorAll('.mail-bar-title img')].map(image => getComputedStyle(image).filter),
          weight: css('.mail-bar-links a').fontWeight,
          edge: css('.mail-bar').boxShadow,
          signIn: css('.mail-actions .mail-sign-in').color,
          links: document.querySelector('.mail-bar-links a') && [css('.mail-bar-links a').fontSize, css('.mail-bar-links a').color],
        };
      });
      const top = await look();
      assert.equal(top.bar, 'rgb(255, 255, 255)', `${width}px: white`);
      assert.equal(top.blur, 'none', `${width}px: no glass`);
      assert.match(top.edge, /^(?:rgba\(0, 0, 0, 0\)|transparent|none)/, `${width}px: no edge at the top`);
      assert.deepEqual(top.signIn, 'rgb(35, 28, 17)', `${width}px: Sign in is ink`);
      assert.equal(top.links[0], width > 700 ? '13px' : '16px');
      assert.equal(top.weight, width > 700 ? '400' : '500');
      assert.equal(top.logo.length, 2);
      assert.equal(top.logo[0], top.logo[1]);
      assert.match(top.logo[0], /brightness\(0\) invert\(0\.13\)/);
      assert.equal(top.links[1], 'rgb(35, 28, 17)');
      await page.evaluate(() => scrollTo(0, 600));
      await page.waitForFunction(() => document.querySelector('.mail-bar').hasAttribute('data-scrolled'));
      assert.match((await look()).edge, /rgb\(213, 215, 219\)/, `${width}px: a hairline once scrolled`);
    } finally { await context.close(); }
  }
});

test('nothing on a Mail page scrolls sideways, from phones to wide screens', async () => {
  for (const width of [320, 390, 800, 1440]) {
    const { page, context } = await openPage('/mail', width);
    try {
      for (const path of pages) {
        await page.goto(`${baseURL}${path}`);
        // Measure the settled page; the next test covers the stand-in font
        // drawn before the web fonts arrive.
        await page.evaluate(() => document.fonts.ready);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        assert.ok(overflow <= 0, `${path} at ${width}px overflows by ${overflow}px`);
      }
    } finally { await context.close(); }
  }
});

test('at 320px the bar fits whichever font draws it', async () => {
  // At 320px the bar's row has no room to spare. Until the web fonts arrive it
  // draws in a stand-in, and where Arial is missing (Linux, so CI) that is a
  // wider sans: Join pushed /mail 12px past the window, which made the header
  // suite fail at random. Verdana is about as wide; CI draws DejaVu Sans.
  for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) {
    const { page, context } = await openPage('/mail', 320);
    try {
      for (const path of pages) {
        await page.goto(`${baseURL}${path}`);
        await page.evaluate(() => document.fonts.ready);
        if (font) await page.addStyleTag({ content: `.mail-bar { font-family: ${font} !important; }` });
        const bar = await page.evaluate(() => {
          const inner = document.querySelector('.mail-bar-inner');
          const end = inner.getBoundingClientRect().right - parseFloat(getComputedStyle(inner).paddingRight);
          return {
            overflow: document.documentElement.scrollWidth - innerWidth,
            signInInside: document.querySelector('.mail-actions').getBoundingClientRect().right <= end + 0.5,
          };
        });
        const state = `${path} ${font ? 'in a wide stand-in font' : 'settled'}`;
        assert.ok(bar.overflow <= 0, `${state}: overflows by ${bar.overflow}px`);
        assert.equal(bar.signInInside, true, `${state}: Sign in stays inside the bar's padding`);
      }
    } finally { await context.close(); }
  }
});

test('the five links fit in a narrow desktop pane and move to the menu below 900px', async () => {
  for (const font of [null, 'Verdana, "DejaVu Sans", sans-serif']) {
    for (const width of [1920, 1440, 1025, 1024, 951, 900, 899, 701, 600, 390, 320]) {
      const { page, context } = await openPage('/mail', width);
      try {
        if (font) await page.addStyleTag({ content: `.mail-bar { font-family: ${font} !important; }` });
        const bar = await page.evaluate(() => {
          const inner = document.querySelector('.mail-bar-inner');
          const end = inner.getBoundingClientRect().right - parseFloat(getComputedStyle(inner).paddingRight);
          const links = document.querySelector('.mail-bar-links');
          const rect = links.getBoundingClientRect();
          const actions = document.querySelector('.mail-actions').getBoundingClientRect();
          return {
            inline: getComputedStyle(links).display !== 'none',
            menu: getComputedStyle(document.querySelector('.mail-bar-sections')).display !== 'none',
            leadingGap: rect.left - document.querySelector('.mail-bar-title').getBoundingClientRect().right,
            trailingGap: actions.left - rect.right,
            centerOffset: (rect.left + rect.right - document.documentElement.clientWidth) / 2,
            signInInside: actions.right <= end + 0.5,
            height: document.querySelector('.mail-bar').offsetHeight,
          };
        });
        const state = `${width}px${font ? ' in a wide stand-in font' : ''}`;
        assert.equal(bar.inline, width >= 900, `${state}: links in the bar`);
        assert.equal(bar.menu, width < 900, `${state}: the ≡ menu`);
        if (bar.inline) {
          assert.ok(Math.min(bar.leadingGap, bar.trailingGap) >= 15, `${state}: space on both sides of the links`);
          if (width >= 1440) assert.ok(Math.abs(bar.centerOffset) <= 1, `${state}: navigation centered on the page`);
        }
        assert.ok(bar.signInInside, `${state}: Sign in stays inside the bar`);
        assert.equal(bar.height, Math.round(Math.min(80, Math.max(68, width * .06))), `${state}: the bar keeps one row`);
      } finally { await context.close(); }
    }
  }
});

test('desktop navigation uses colour on hover and keeps a visible focus ring', async () => {
  const { page, context } = await openPage('/mail', 951);
  try {
    for (const path of ['/mail','/mail/address']) {
      await page.goto(baseURL + path);
      for (const selector of ['.mail-bar-links a','.mail-sign-in']) {
        const link = page.locator(selector).first();
        const normal = await link.evaluate(el => getComputedStyle(el).color);
        await link.hover();
        const hover = await link.evaluate(el => getComputedStyle(el).textDecorationLine);
        assert.equal(hover, 'none');
        assert.notEqual(await link.evaluate(el => getComputedStyle(el).color), normal);
      }
      await page.keyboard.press('Tab');
      await page.locator('.mail-bar-links a').first().focus();
      assert.equal(await page.locator('.mail-bar-links a:focus-visible').count(), 1);
      assert.ok(await page.locator('.mail-bar-links a:focus-visible').evaluate(el => parseFloat(getComputedStyle(el).outlineWidth) > 0));
    }
  } finally { await context.close(); }
});

test('the ≡ menu lists the links, and choosing one closes it and lands the heading under the bars', async () => {
  const { page, context } = await openPage('/mail', 390);
  try {
    await page.locator('.mail-bar-sections').click();
    await waitOpen(page, 'mail-bar-menu');
    // Focus moves in the popover's toggle event, a task after it opens.
    await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'The app');
    assert.equal(await page.locator('.mail-bar-sections').getAttribute('aria-label'), 'Sections');
    await page.locator('#mail-bar-menu a[href="/mail#pricing"]').click();
    await waitOpen(page, 'mail-bar-menu', false);
    await page.waitForFunction(() => {
      const gap = document.getElementById('pricing').getBoundingClientRect().top - document.querySelector('.mail-bar').getBoundingClientRect().bottom;
      return gap >= 0 && gap <= 60;
    });
  } finally { await context.close(); }
});

test('the link for the section in view is marked as the current location', async () => {
  const { page, context } = await openPage('/mail');
  try {
    const current = () => page.evaluate(() => [...document.querySelectorAll('.mail-bar-links a[aria-current="location"]')].map(a => a.getAttribute('href')));
    assert.deepEqual(await current(), [], 'none at the top of the page');
    for (const id of ['features', 'pricing', 'support']) {
      await page.evaluate(id => document.getElementById(id).scrollIntoView(), id);
      await page.waitForFunction(id => document.querySelector(`.mail-bar-links a[href="/mail#${id}"]`).getAttribute('aria-current') === 'location', id);
      assert.deepEqual(await current(), [`/mail#${id}`], id);
    }
    await page.evaluate(() => document.getElementById('download').scrollIntoView());
    await page.waitForFunction(() => !document.querySelector('.mail-bar-links a[aria-current]'));
  } finally { await context.close(); }
});

test('the bar is the one bar: no site header, and it stays at the top while the page scrolls', async () => {
  const { page, context } = await openPage('/mail/privacy', 1440, { reducedMotion: 'no-preference' });
  try {
    assert.equal(await page.locator('.site-header').count(), 0, 'no site header above it');
    assert.equal(await page.locator('.skip-link').getAttribute('href'), '#main-content', 'the skip link stays');
    const top = () => page.evaluate(() => Math.round(document.querySelector('.mail-bar').getBoundingClientRect().top));
    assert.equal(await top(), 0, 'at the top at first');
    await scrollDown(page);
    assert.equal(await top(), 0, 'still at the top after scrolling down');
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(60); }
    assert.equal(await top(), 0, 'and after scrolling back up');
  } finally { await context.close(); }
});

test('the masthead has one visible action for the screen size', async () => {
  for (const width of [1440, 701, 700, 390, 320]) {
    const { page, context } = await openPage('/mail', width);
    try {
      const action = page.locator('.mail-actions a:not(.mail-sign-in):visible');
      assert.equal(await action.count(), 1);
      assert.equal(await action.getAttribute('href'), width > 700 ? macRelease.downloadUrl : iphoneBeta.joinUrl);
    } finally { await context.close(); }
  }
});

test('no Blanc Browser menu in the bar; the Blancmail footer leads back to Blanc Browser', async () => {
  const { page, context } = await openPage('/mail', 1440);
  try {
    assert.equal(await page.locator('.mail-bar-browser, #mail-bar-browser-menu').count(), 0);
    const back = await page.locator('footer nav[aria-label="From Blanc"] a').evaluateAll(all => all.map(a => [a.textContent.trim(), a.getAttribute('href')]));
    assert.deepEqual(back, [['Blanc Browser', '/'], ['About Blanc', '/about']]);
  } finally { await context.close(); }
});

// The Mail pages' own footer (owner, December 9, 2026): Blancmail first, a
// small "From Blanc" column, and Blancmail's own Privacy Policy and Terms.
test('every Mail page ends on the Blancmail footer; the rest of the site keeps Blanc\'s', async () => {
  for (const path of [...pages, '/mail/reserve']) {
    const { page, context } = await openPage(path, 1440);
    try {
      const foot = await page.evaluate(() => {
        const footer = document.getElementById('site-footer');
        return {
          label: footer.getAttribute('aria-label'),
          home: footer.querySelector('.mail-footer-brand')?.getAttribute('href'),
          columns: [...footer.querySelectorAll('.website-footer-grid nav h2')].map(h => h.textContent.trim()),
          legal: [...footer.querySelectorAll('nav[aria-label="Legal"] a')].map(a => a.getAttribute('href')),
          join: footer.querySelector('nav[aria-label="Explore Blancmail"] a[target="_blank"]')?.getAttribute('href'),
          newsletter: footer.querySelectorAll('form').length,
        };
      });
      assert.deepEqual(foot, { label: 'Blancmail website footer', home: '/mail', columns: ['Blancmail', 'Help', 'From Blanc'], legal: ['/mail/privacy', '/mail/terms'], join: iphoneBeta.joinUrl, newsletter: 0 }, path);
    } finally { await context.close(); }
  }
  const { page, context } = await openPage('/', 1440);
  try {
    assert.equal(await page.locator('#site-footer').getAttribute('aria-label'), 'Blanc website footer');
    assert.equal(await page.locator('#site-footer .mail-footer-brand').count(), 0);
  } finally { await context.close(); }
});

test('focusing a bar control from the keyboard leaves the page where it is', async () => {
  for (const [width, control] of [[1440, '.mail-actions a:not(.mail-sign-in):visible'], [1440, '.mail-bar-links a >> nth=0'], [390, '.mail-actions a:not(.mail-sign-in):visible'], [390, '.mail-bar-sections']]) {
    const { page, context } = await openPage('/mail/privacy', width, { reducedMotion: 'no-preference' });
    try {
      await scrollDown(page);
      const before = await page.evaluate(() => scrollY);
      await page.locator(control).focus();
      await page.waitForTimeout(400);
      const moved = await page.evaluate(start => scrollY - start, before);
      assert.ok(Math.abs(moved) <= 1, `${width}px ${control}: the page moved ${moved}px`);
    } finally { await context.close(); }
  }
});

test('reduced transparency makes the bar solid',
  { skip: isWebKit && 'needs Chromium media-feature emulation' }, async () => {
    const { page, context } = await openPage('/mail', 1440);
    try {
      const cdp = await context.newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }, { name: 'prefers-contrast', value: 'more' }],
      });
      const style = await page.evaluate(() => {
        const bar = getComputedStyle(document.querySelector('.mail-bar'));
        return { background: bar.backgroundColor, blur: bar.backdropFilter };
      });
      assert.equal(style.background, 'rgb(255, 255, 255)');
      assert.equal(style.blur, 'none');
    } finally { await context.close(); }
  });
