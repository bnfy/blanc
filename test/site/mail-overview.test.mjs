// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/mail-overview.test.mjs
//
// /mail in the Blancmail brand (owner, December 4, 2026): an Apple-style
// product page on warm paper that leads with the Blanc address. iPhone comes
// first, as a TestFlight beta, so the page shows what the iPhone app does,
// with no Mac visuals for now, and lists what the Mac app adds after it
// (docs/website-mail-redesign-2026-12-04.md).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, webkit } from 'playwright';

const baseURL = process.env.BLANC_SITE_URL || 'http://127.0.0.1:4322';
const WAITLIST = readFileSync(new URL('../../site/src/components/MailWaitlistForm.astro', import.meta.url), 'utf8')
  .match(/WAITLIST_ENDPOINT = '([^']+)'/)[1];
let browser;
before(async () => { browser = await (process.env.BLANC_SITE_BROWSER === 'webkit' ? webkit : chromium).launch(); });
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

// Stands in for the waitlist Worker. Registered after openPage's catch-all,
// so it runs first (Playwright runs routes in reverse order of registration).
async function answerWaitlist(page, status) {
  await page.route(WAITLIST, route => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    return route.fulfill({ status, headers: { ...cors, 'content-type': 'application/json' }, body: '{}' });
  });
}

// Opens the bar's waitlist and waits for its email field to take focus,
// which happens in the popover's toggle event, a task after it opens.
async function openBarWaitlist(page) {
  await page.locator('.mail-bar-join').click();
  await page.waitForFunction(() => document.getElementById('mail-bar-waitlist').matches(':popover-open'));
  await page.waitForFunction(() => document.activeElement?.id === 'bar-waitlistEmail');
}

const reservations = JSON.parse(readFileSync(new URL('../../site/src/data/mail-reservations.json', import.meta.url)));
const iphoneBeta = JSON.parse(readFileSync(new URL('../../site/src/data/mail-iphone-beta.json', import.meta.url)));

test('the hero shows the wordmark, the tagline, the address first and one action before the app', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail', width, { viewport: { width, height: 844 } });
    try {
      const hero = page.locator('.mail-hero');
      assert.equal(await hero.locator('.mail-hero-wordmark').getAttribute('alt'), 'Blancmail');
      assert.equal(await page.locator('h1').innerText(), 'A better place for your mail.');
      assert.match(await hero.locator('.mail-eyebrow').innerText(), /Now in beta on iPhone/i);
      const lead = await hero.locator('.mail-hero-lead').innerText();
      assert.match(lead, new RegExp(`Get a name like mira@${reservations.endings[0].replace('.', '\\.')} free in the iPhone beta`));
      assert.match(lead, /bring Gmail and Proton Mail beside it when the Mac app arrives/);
      const { open } = reservations;
      // The one primary action is the public TestFlight beta (owner, December 7, 2026).
      const primary = hero.locator('.mail-button');
      assert.equal(await primary.count(), 1);
      assert.equal((await primary.innerText()).replace(/\s+/g, ' '), 'Join the beta on TestFlight ↗');
      assert.equal(await primary.getAttribute('href'), iphoneBeta.joinUrl);
      assert.match(iphoneBeta.joinUrl, /^https:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+$/);
      assert.equal(await primary.getAttribute('target'), '_blank');
      assert.equal(await primary.getAttribute('rel'), 'noopener');
      assert.deepEqual(await hero.locator('.mail-link').allInnerTexts(),
        [...(open ? ['Not ready yet? Reserve your address'] : []), 'Waiting for the Mac? Join the waitlist']);
      if (open) assert.equal(await hero.locator('a.mail-link').getAttribute('href'), '/mail/reserve');
      const action = await primary.boundingBox();
      assert.ok(action.y + action.height <= 844, 'the primary action is on the first screen');
      const shot = hero.locator('.mail-shot');
      assert.deepEqual(await shot.locator('figcaption').allTextContents(), ['Preview builds']);
      // iPhone first, with no Mac visuals for now: the hero is the iPhone alone.
      assert.equal(await shot.locator('.mail-device-mac').count(), 0);
      // mira@inbox.day's sample Inbox, light with the Ink tab bar.
      // It crossfades to the dark welcome screen and back, looping.
      const [inbox, welcome] = await shot.locator('img').all();
      assert.equal(await shot.locator('img').count(), 2);
      assert.match(await inbox.getAttribute('src'), /\/mail\/screens\/iphone-inbox-light\.webp$/);
      assert.match(await inbox.getAttribute('alt'), /mira@inbox\.day/);
      assert.match(await welcome.getAttribute('src'), /\/mail\/screens\/iphone-welcome-dark\.webp$/);
      // With reduced motion only the Inbox shows; otherwise the two loop.
      assert.equal(await welcome.isVisible(), false);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      assert.equal(await welcome.evaluate(el => getComputedStyle(el).animationIterationCount), 'infinite');
      const [a, b] = await Promise.all([inbox.boundingBox(), welcome.boundingBox()]);
      assert.deepEqual([a.x, a.y, a.width, a.height].map(Math.round), [b.x, b.y, b.width, b.height].map(Math.round), 'the welcome screen lies exactly over the Inbox');
      assert.equal(await page.locator('.mail-capture-pending').count(), 0, 'no capture is pending');
      // The unified interactive iPhone Showcase comes straight after the hero.
      assert.equal(await page.locator('.mail-hero + section').getAttribute('id'), 'features');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await context.close(); }
  }
});

test('the page is soft and light: warm paper, ink actions, Allo, no envelope and no dark stage', async () => {
  const { page, context } = await openPage('/mail');
  try {
    const look = await page.evaluate(() => {
      const css = selector => getComputedStyle(document.querySelector(selector));
      return {
        page: css('.mail-overview').backgroundColor,
        band: css('#features').backgroundColor,
        button: [css('.mail-hero .mail-button').backgroundColor, css('.mail-hero .mail-button').color],
        heading: [css('h1').fontFamily.split(',')[0], css('h1').fontWeight],
        text: css('.mail-hero-lead').fontFamily.split(',')[0],
        allo: document.fonts.check('900 48px Allo'),
        envelope: document.querySelectorAll('.mail-envelope, .envelope-stage, .mail-gold-text, .mail-shimmer').length,
        dark: [...document.querySelectorAll('main section')].filter(el => {
          const [r, g, b] = getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number);
          return r + g + b < 300 && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
        }).map(el => el.id),
      };
    });
    assert.equal(look.page, 'rgb(251, 248, 242)');
    assert.equal(look.band, 'rgb(255, 255, 255)');
    assert.deepEqual(look.button, ['rgb(36, 33, 31)', 'rgb(251, 248, 242)']);
    assert.deepEqual(look.heading, ['Allo', '900']);
    assert.equal(look.text, 'Allo');
    assert.equal(look.allo, true, 'Allo loaded');
    assert.equal(look.envelope, 0);
    assert.deepEqual(look.dark, []);
  } finally { await context.close(); }
});

test('the iPhones stay compact: centred under the words on narrow screens, beside them on wide ones', async () => {
  // Owner, December 4, 2026: the screenshots took up too much height.
  for (const width of [390, 701, 1440]) {
    const { page, context } = await openPage('/mail', width);
    try {
      const iphone = await page.locator('.mail-shot-hero .mail-device-iphone').boundingBox();
      const heading = await page.locator('#mail-hero-title').boundingBox();
      assert.ok(iphone.width >= 230 && iphone.width <= 262, `${width}px: the iPhone is compact (${iphone.width}px)`);
      if (width >= 1000) {
        assert.ok(iphone.x > heading.x + heading.width, `${width}px: the iPhone stands beside the words`);
        const showcase = await page.locator('#features').boundingBox();
        assert.ok(showcase.height < 1100, `${width}px: unified #features showcase is ${showcase.height}px tall`);
      } else {
        assert.ok(Math.abs(iphone.x + iphone.width / 2 - width / 2) <= 2, `${width}px: the iPhone is centred`);
        assert.ok(iphone.y > heading.y + heading.height, `${width}px: the iPhone follows the words`);
      }
    } finally { await context.close(); }
  }
});

test('Collections and Spaces cross-dissolve in place with a gliding hairline switch and no Mac visuals', async () => {
  const { page, context } = await openPage('/mail');
  try {
    // No Mac visuals anywhere on the page for now.
    assert.equal(await page.locator('main .mail-device-mac, main img[src*="/mail/screens/hero-"], main img[src*="/mail/teasers/"]').count(), 0);
    // Ask Blanc is shelved (owner, December 4, 2026): the page never names it.
    assert.doesNotMatch(await page.locator('main').innerText(), /Ask Blanc|Apple Intelligence/);

    const organize = page.locator('#organize');
    assert.equal(await organize.locator('[data-organize-text="collections"]').isVisible(), true);
    assert.equal(await organize.locator('[data-organize-shot="collections"]').isVisible(), true);
    await organize.locator('.hairline-tab', { hasText: 'Spaces' }).click();
    assert.equal(await organize.locator('[data-organize-text="spaces"]').isVisible(), true);
    assert.equal(await organize.locator('[data-organize-shot="spaces"]').isVisible(), true);
    assert.equal(await organize.locator('[data-organize-text="collections"]').isVisible(), false);
  } finally { await context.close(); }

  // Pure CSS :has() mode switching works without JavaScript.
  const noJs = await openPage('/mail#organize', 390, { javaScriptEnabled: false });
  try {
    await noJs.page.locator('.hairline-tab', { hasText: 'Spaces' }).click();
    assert.equal(await noJs.page.locator('[data-organize-text="spaces"]').isVisible(), true);
    assert.ok(await noJs.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally { await noJs.context.close(); }
});

test('the editorial address, craft and Mac bands support domain morph, tap-to-copy, candid privacy and platform matrix', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail#address', width);
    try {
      const address = page.locator('#address');
      await address.locator('[data-morph-ending="blnc.day"]').click();
      assert.equal(await address.locator('[data-morph-domain]').innerText(), 'blnc.day');
      await address.locator('[data-copy-code]').click();
      assert.equal(await address.locator('[data-copy-label]').innerText(), 'Copied ✓');

      // Expand remote-images disclosure and verify candid wording.
      await address.locator('.quiet-disclosure summary').click();
      const addressText = await address.innerText();
      assert.match(addressText, /Blanc’s server can read mail when it receives or sends it/);
      assert.match(addressText, /Remote images can reveal your IP address/);
      assert.doesNotMatch(addressText, /can[’']t read your mail|Apple Mail|end-to-end/i);

      // Expand on-demand iPhone / Web / Mac capability drawer in #mac.
      const mac = page.locator('#mac');
      await mac.locator('.matrix-drawer summary').click();
      assert.equal(await mac.locator('.matrix-table tbody tr').count(), 9);
      assert.equal(await mac.locator('.mail-shot, .mail-device-mac').count(), 0, 'the Mac section has no app screenshots');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await context.close(); }
  }
});

test('the hero waitlist opens by keyboard and reuses the email confirmation flow', async () => {
  const { page, context } = await openPage('/mail');
  try {
    await answerWaitlist(page, 200);
    await page.locator('.mail-signup summary').focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'waitlistEmail');
    await page.keyboard.type('reader@example.com');
    await page.keyboard.press('Enter');
    await page.locator('#waitlist .mail-waitlist-status', { hasText: 'Check your inbox to confirm your place.' }).waitFor();
  } finally { await context.close(); }
});

test('visitors see one plan with the mailbox included, without opening checkout', async () => {
  const { page, context } = await openPage('/mail');
  try {
    assert.match(await page.locator('#pricing .mail-lead').innerText(), /^The iPhone beta is free\. You’ll have at least 30 days’ notice .*purchases are not open yet\.$/);
    assert.equal(await page.locator('#plans-title').innerText(), 'One plan, with your address included.');
    const plan = page.locator('.mail-plan');
    assert.equal(await plan.count(), 1);
    assert.equal(await plan.locator('h3').innerText(), 'Blancmail');
    assert.equal(await plan.locator('.plan-description').innerText(), 'Your Blanc address and mailbox, in Blancmail on iPhone and on the web.');
    const prices = plan.locator('.mail-prices');
    assert.deepEqual(await prices.locator('dt').allTextContents(), ['Annual', 'Monthly']);
    assert.deepEqual(await prices.locator('dd p').allTextContents(), ['$49.99 / year', '$5.99 / month']);
    assert.deepEqual(await plan.getByRole('list', { name: 'Every plan includes' }).locator('li').allTextContents(), [
      'One Blanc address with 15 GB for mail and attachments',
      'One custom domain with up to 10 addresses on it',
      '10 hide-my-email aliases',
      'Blancmail on iPhone and on the web, and on the Mac when it arrives, with your Gmail and Proton Mail accounts there',
    ]);
    assert.equal(await plan.locator('.plan-reserver').innerText(), 'Reserved a name? Your first year is $34.99, then $49.99/year.');
    const pricing = await page.locator('#pricing').innerText();
    // No app-only plan, address add-on or Bundle for new customers (owner, December 7, 2026).
    assert.doesNotMatch(pricing, /Bundle|add-on|Add a Blanc address|\+ Address|Nodding Off|trial on your Mac/);
    assert.equal(await page.locator('main a[href*="polar.sh"]').count(), 0);
    assert.doesNotMatch(pricing, /recommended|most popular/i);
  } finally { await context.close(); }
});

test('the plan card fits and its billing choices group at wider widths', async () => {
  const { page, context } = await openPage('/mail#pricing');
  try {
    for (const width of [320, 390, 519, 520, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      const card = await page.locator('.mail-plan').evaluate(el => {
        const { left, right } = el.getBoundingClientRect();
        return { left, right, fits: el.scrollWidth <= el.clientWidth };
      });
      assert.ok(card.fits && card.left >= 0 && card.right <= width, `content fits at ${width}px`);
      const [annual, monthly] = await Promise.all((await page.locator('.mail-prices > div').all()).map(option => option.boundingBox()));
      if (width < 520) {
        assert.equal(annual.x, monthly.x);
        assert.ok(annual.y < monthly.y);
      } else {
        assert.equal(annual.y, monthly.y);
        assert.ok(annual.x < monthly.x);
        assert.ok(Math.abs(annual.width - monthly.width) < 1);
      }
    }
  } finally { await context.close(); }
});

test('FAQ shows the top 5 questions up front, reveals the rest on demand, and is keyboard operable', async () => {
  const { page, context } = await openPage('/mail');
  try {
    assert.equal(await page.locator('.mail-questions > details:not(.mail-faq-more)').count(), 5);
    const questions = page.locator('#support details');
    for (const [title, answer] of [
      ['What is encrypted in a Blanc mailbox?', /subjects and dates remain visible/],
      ['Can I try Blancmail first?', /30 days’ notice/],
    ]) {
      const question = questions.filter({ has: page.locator('> summary', { hasText: title }) });
      await question.locator('> summary').focus();
      await page.keyboard.press('Enter');
      assert.ok(await question.locator('> p').isVisible());
      assert.match(await question.locator('> p').innerText(), answer);
    }
    // Expand the remaining questions and check them too.
    await page.locator('.mail-faq-more-toggle').click();
    for (const [title, answer] of [
      ['What does reserving a name get me?', /30 days after addresses open/],
      ['What if I forget my mailbox password?', /cannot open mail you received before recovery/],
      ['What happens if my subscription ends?', /read, search and export/],
      ['I’m a Browser Patron. Is Blancmail included?', /Blancmail is its own subscription.*Blanc Bundle, it keeps renewing/],
    ]) {
      const question = page.locator('.mail-faq-more-list details').filter({ has: page.locator('summary', { hasText: title }) });
      await question.locator('summary').focus();
      await page.keyboard.press('Enter');
      assert.ok(await question.locator('p').isVisible());
      assert.match(await question.locator('p').innerText(), answer);
    }
    assert.equal(await page.locator('#support a[href^="mailto:"]').first().getAttribute('href'), 'mailto:support@blanc.day');
    assert.match(await page.locator('#download').innerText(), /Free for iPhone with iOS 26 or later\. The Mac app follows for macOS 15 or later on Apple Silicon or Intel Macs\./);
    assert.equal(await page.locator('#download .mail-button').getAttribute('href'), iphoneBeta.joinUrl);
    assert.equal(await page.locator('#download form').getAttribute('id'), 'closing-waitlist');
  } finally { await context.close(); }
});

test('a link to a section lands with its heading below the bars', async () => {
  for (const id of ['pricing', 'address', 'features', 'support', 'download']) {
    // Load the page first, then follow the link within it. Loading /mail#id
    // directly jumps while images and fonts above the section are still
    // settling, and on a slow runner that jump stayed about 43px too far
    // (November 17, 2026, on #pricing and #download): the runner's timing,
    // not the offset this test checks.
    const { page, context } = await openPage('/mail');
    try {
      await page.waitForLoadState('load');
      await page.evaluate(() => document.fonts.ready);
      await page.goto(`${baseURL}/mail#${id}`);
      const measure = id => document.getElementById(id).getBoundingClientRect().top - document.querySelector('.mail-bar').getBoundingClientRect().bottom;
      await page.waitForFunction(id => {
        const gap = document.getElementById(id).getBoundingClientRect().top - document.querySelector('.mail-bar').getBoundingClientRect().bottom;
        return gap >= 0 && gap <= 60;
      }, id, { timeout: 5000 }).catch(() => {});
      const gap = await page.evaluate(measure, id);
      assert.ok(gap >= 0 && gap <= 60, `#${id} starts ${gap}px below the bar`);
    } finally { await context.close(); }
  }
});

test('on a phone the waitlist stacks with a full-height field', async () => {
  const { page, context } = await openPage('/mail', 390, { viewport: { width: 390, height: 844 } });
  try {
    await page.locator('.mail-signup summary').click();
    const m = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      return { field: box('#waitlistEmail').height, button: box('#waitlist button[type=submit]').toJSON(), fieldBottom: box('#waitlistEmail').bottom };
    });
    assert.ok(m.field >= 40, `the field is ${m.field}px tall`);
    assert.ok(m.button.top >= m.fieldBottom, 'the button sits below the field');
  } finally { await context.close(); }
});

test('the bar, hero and closing waitlists are separate, and the bar keeps its answer in view', async () => {
  const { page, context } = await openPage('/mail');
  try {
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('form[data-mail-waitlist]')].map(f => f.id)), ['bar-waitlist', 'waitlist', 'closing-waitlist']);
    await answerWaitlist(page, 200);
    await openBarWaitlist(page);
    await page.keyboard.type('reader@example.com');
    await page.keyboard.press('Enter');
    await page.locator('#bar-waitlist .mail-waitlist-status', { hasText: 'Check your inbox to confirm your place.' }).waitFor();
    assert.equal(await page.evaluate(() => document.getElementById('mail-bar-waitlist').matches(':popover-open')), true, 'the answer stays in view');
    assert.equal(await page.locator('#waitlist .mail-waitlist-status').textContent(), '', 'the hero form is untouched');
  } finally { await context.close(); }
});

test('a waitlist error shows inside the open bar popover', async () => {
  for (const [status, message] of [
    [400, 'That address didn’t look right. Please check it and try again.'],
    [503, 'We couldn’t add you just now. Please try again later.'],
  ]) {
    const { page, context } = await openPage('/mail');
    try {
      await answerWaitlist(page, status);
      await openBarWaitlist(page);
      await page.keyboard.type('reader@example.com');
      await page.keyboard.press('Enter');
      await page.locator('#bar-waitlist .mail-waitlist-status', { hasText: message }).waitFor();
      assert.equal(await page.evaluate(() => document.getElementById('mail-bar-waitlist').matches(':popover-open')), true, `${status}: still open`);
      assert.equal(await page.locator('#bar-waitlist button[type=submit]').isEnabled(), true, `${status}: can try again`);
    } finally { await context.close(); }
  }
  // No answer at all (the catch-all aborts the request).
  const { page, context } = await openPage('/mail');
  try {
    await openBarWaitlist(page);
    await page.keyboard.type('reader@example.com');
    await page.keyboard.press('Enter');
    await page.locator('#bar-waitlist .mail-waitlist-status', { hasText: 'We couldn’t add you just now. Please try again later.' }).waitFor();
    assert.equal(await page.evaluate(() => document.getElementById('mail-bar-waitlist').matches(':popover-open')), true);
  } finally { await context.close(); }
});

test('Stories opens each publication, keeps the issue under its sheet, and supports keyboard navigation', async () => {
  const { page, context } = await openPage('/mail#stories');
  try {
    const chapter = page.locator('#stories');
    await chapter.locator('[data-action="play"]').waitFor({ state: 'visible' });
    assert.equal(await chapter.getAttribute('data-playback'), 'idle');
    for (const [index, publication] of ['Noodle Notes', 'Weekend Atlas', 'Green Room'].entries()) {
      await chapter.getByRole('button', { name: `Open ${publication}`, exact: true }).focus();
      await page.keyboard.press('Enter');
      const story = chapter.locator('[data-layer="story"] img[data-current]');
      assert.match(await story.getAttribute('alt'), new RegExp(publication));
      await page.keyboard.press('ArrowUp');
      assert.equal(await chapter.getAttribute('data-view'), 'email');
      assert.match(await chapter.locator('[data-layer="email"] img[data-current]').getAttribute('alt'), new RegExp(publication));
      await page.keyboard.press('Escape');
      assert.equal(await chapter.getAttribute('data-view'), 'story');
      assert.match(await story.getAttribute('alt'), new RegExp(publication));
      if (index === 1) {
        await page.keyboard.press('ArrowLeft');
        assert.match(await story.getAttribute('alt'), /Noodle Notes/);
        await page.keyboard.press('ArrowRight');
      }
      await page.keyboard.press(index === 2 ? 'ArrowRight' : 'Escape');
      assert.equal(await chapter.getAttribute('data-view'), 'shelf');
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-select')), String(index));
    }
  } finally { await context.close(); }
});

test('the guided Stories tour pauses on demand and off screen, finishes once, and hands control to the visitor', async () => {
  const { page, context } = await openPage('/mail', 1280, { reducedMotion: 'no-preference' });
  try {
    const chapter = page.locator('#stories');
    const screen = chapter.locator('.stories-screen');
    // Start the clock above the chapter, then scroll into the tour like a visitor.
    await page.clock.install();
    await screen.evaluate(element => element.scrollIntoView({ behavior: 'instant', block: 'center' }));
    await chapter.getByRole('button', { name: 'Pause', exact: true }).waitFor();
    await page.clock.runFor(3500);
    assert.equal(await chapter.getAttribute('data-view'), 'story');
    await chapter.getByRole('button', { name: 'Pause' }).click();
    await page.clock.runFor(9000);
    assert.match(await chapter.locator('[data-layer="story"] [data-current]').getAttribute('alt'), /Noodle Notes/);
    await chapter.getByRole('button', { name: 'Resume' }).click();
    const waitForScreen = visible => screen.evaluate((element, expected) => new Promise(resolve => {
      const observer = new IntersectionObserver(([entry]) => {
        if (entry.isIntersecting === expected) { observer.disconnect(); resolve(); }
      });
      observer.observe(element);
    }), visible);
    await page.locator('#pricing h2').evaluate(element => element.scrollIntoView({ behavior: 'instant' }));
    await waitForScreen(false);
    await page.clock.runFor(18000);
    assert.equal(await chapter.getAttribute('data-view'), 'story');
    await screen.evaluate(element => element.scrollIntoView({ behavior: 'instant', block: 'center' }));
    await waitForScreen(true);
    await page.clock.runFor(19000);
    assert.equal(await chapter.getAttribute('data-playback'), 'ended');
    assert.equal(await chapter.getAttribute('data-view'), 'shelf');
    await chapter.getByRole('button', { name: 'Replay tour' }).click();
    await chapter.getByRole('button', { name: 'Open Green Room Story' }).click();
    await page.clock.runFor(18000);
    assert.equal(await chapter.getAttribute('data-playback'), 'manual');
    assert.match(await chapter.locator('[data-layer="story"] [data-current]').getAttribute('alt'), /Green Room/);
  } finally { await context.close(); }
});

test('Stories has a readable static shelf without JavaScript on a narrow phone', async () => {
  const { page, context } = await openPage('/mail#stories', 320, { javaScriptEnabled: false });
  try {
    const chapter = page.locator('#stories');
    assert.ok(await chapter.locator('.stories-shelf').isVisible());
    assert.ok(await chapter.locator('.mail-lead').isVisible());
    assert.equal(await chapter.getByRole('button').count(), 0);
    const box = await chapter.locator('.stories-device').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320);
  } finally { await context.close(); }
});

test('a vertical drag opens the original email, returns to its Story, then returns to the Inbox', async () => {
  const { page, context } = await openPage('/mail#stories', 390, { hasTouch: true });
  try {
    const chapter = page.locator('#stories');
    await chapter.getByRole('button', { name: 'Open Weekend Atlas', exact: true }).tap();
    const screen = chapter.locator('.stories-screen');
    const box = await screen.boundingBox();
    const drag = async direction => {
      const x = box.x + box.width / 2;
      const y = box.y + box.height * .52;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + direction * 85, { steps: 6 });
      await page.mouse.up();
    };
    await drag(-1);
    assert.equal(await chapter.getAttribute('data-view'), 'email');
    await drag(1);
    assert.equal(await chapter.getAttribute('data-view'), 'story');
    assert.match(await chapter.locator('[data-layer="story"] [data-current]').getAttribute('alt'), /Weekend Atlas/);
    await drag(1);
    assert.equal(await chapter.getAttribute('data-view'), 'shelf');
    assert.equal(await chapter.getAttribute('data-playback'), 'manual');
  } finally { await context.close(); }
});

test('each original email shows its publication’s cover photograph', async () => {
  const { page, context } = await openPage('/mail#stories');
  try {
    const chapter = page.locator('#stories[data-ready]');
    await chapter.waitFor();
    const errors = await chapter.evaluate(async section => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 8;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.imageSmoothingQuality = 'high';
      function sample(image, x, y, w, h) {
        ctx.drawImage(image, x, y, w, h, 0, 0, 8, 8);
        return ctx.getImageData(0, 0, 8, 8).data;
      }
      const covers = [...section.querySelectorAll('.stories-edition img')];
      const emails = [...section.querySelectorAll('[data-layer="email"] img')];
      return Promise.all(emails.map(async (email, i) => {
        const cover = covers[i];
        await cover.decode();
        const expected = sample(cover, 0, 0, cover.naturalWidth, cover.naturalHeight);
        // The native photo spans 85% of the screen. Compare its center crop
        // with the picker thumbnail, allowing the email headline to wrap.
        const h = email.naturalWidth * .85 * 506 / 900;
        const w = h * cover.naturalWidth / cover.naturalHeight;
        const x = (email.naturalWidth - w) / 2;
        let best = Infinity;
        for (let y = .28 * email.naturalHeight; y < .40 * email.naturalHeight; y += 4) {
          const actual = sample(email, x, y, w, h);
          const error = actual.reduce((sum, value, j) => sum + Math.abs(value - expected[j]), 0);
          best = Math.min(best, error / (8 * 8 * 3));
        }
        return best;
      }));
    });
    for (const [index, error] of errors.entries()) {
      assert.ok(error < 18, `email ${index + 1} should contain its own photograph (RGB error ${error.toFixed(1)})`);
    }
  } finally { await context.close(); }
});


test('the quiet comparison bridge links directly to /mail/compare and every competitor ?vs= view', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail#compare-preview', width);
    try {
      const band = page.locator('#compare-preview');
      assert.equal(await band.locator('h2').innerText(), 'Switching from somewhere else?');
      assert.equal(await band.locator('a.mail-button').getAttribute('href'), '/mail/compare');
      assert.equal(await band.locator('.compare-bridge-link').count(), 7);
      assert.equal(
        await band.locator('.compare-bridge-link', { hasText: 'HEY' }).getAttribute('href'),
        '/mail/compare?vs=hey'
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await context.close(); }
  }
});
