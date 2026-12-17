// BLANC_SITE_URL=http://127.0.0.1:4322 node --test test/site/mail-overview.test.mjs
//
// /mail as the owner chose it on December 9, 2026 ("a mix of A & B"): a white
// page in Allo, the headline "Rise and shine. It's inbox.day." with Sunrise
// gold on large text only, two iPhone captures on a tray, one annotated Inbox,
// the address and the Mac app beside ruled lists, a short comparison, pricing
// in two steps, one dark band of questions and a signed-off close
// (docs/website-mail-redesign-2026-12-04.md). iPhone first, with no Mac visuals.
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

// The Mac section's waitlist is open on the page: focus its email field.
async function openMacWaitlist(page) {
  await page.locator('#waitlistEmail').focus();
}

const fitsWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const reservations = JSON.parse(readFileSync(new URL('../../site/src/data/mail-reservations.json', import.meta.url)));
const iphoneBeta = JSON.parse(readFileSync(new URL('../../site/src/data/mail-iphone-beta.json', import.meta.url)));
// Champagne's accent (owner, December 9, 2026), MailThemeTokens.swift.
const SUNRISE = 'rgb(130, 94, 22)';
// The dark theme's gold, for gold type on the page's one dark card.
const DARK_GOLD = 'rgb(229, 197, 123)';
const PAPER = 'rgb(253, 252, 249)';

test('the hero leads with the headline, the address and one action, over the Mac and two iPhones', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail', width, { viewport: { width, height: 844 } });
    try {
      const hero = page.locator('.mail-hero');
      assert.equal(await page.locator('h1').innerText(), 'Rise and shine. It’s inbox.day.');
      // The whole headline is one ink, with no gold (owner, December 9, 2026).
      assert.equal(await hero.locator('h1 span').count(), 0);
      const lead = await hero.locator('.mail-hero-lead').innerText();
      assert.match(lead, new RegExp(`^Get a name like mira@${reservations.endings[0].replace('.', '\\.')} free in the iPhone beta`));
      assert.match(lead, /bring Gmail and Proton Mail beside it when the Mac app arrives\.$/);
      // The one primary action is the public TestFlight beta (owner, December 7, 2026).
      const primary = hero.locator('.mail-button');
      assert.equal(await primary.count(), 1);
      assert.equal((await primary.innerText()).replace(/\s+/g, ' '), 'Join the beta on TestFlight ↗');
      assert.equal(await primary.getAttribute('href'), iphoneBeta.joinUrl);
      assert.match(iphoneBeta.joinUrl, /^https:\/\/testflight\.apple\.com\/join\/[A-Za-z0-9]+$/);
      assert.equal(await primary.getAttribute('target'), '_blank');
      assert.equal(await primary.getAttribute('rel'), 'noopener');
      assert.deepEqual(await hero.locator('.mail-link').allInnerTexts(), reservations.open ? ['Reserve your address'] : []);
      if (reservations.open) assert.equal(await hero.locator('a.mail-link').getAttribute('href'), '/mail/reserve');
      assert.equal(await hero.locator('.mail-note').first().innerText(), 'Free while Blancmail is in beta, for iPhone with iOS 26 or later, and on the web at inbox.day.');
      const survey = hero.getByRole('link', { name: 'Take the two-minute survey' });
      assert.equal(await survey.getAttribute('href'), '/mail/beta-survey');
      const action = await primary.boundingBox();
      assert.ok(action.y + action.height <= 844, 'the primary action is on the first screen');

      // Day and night (owner, December 9, 2026): a stone band the width of the
      // window, the light Mac to the left and both iPhones overlapping at its
      // lower right, the dark Mailboxes over the reader and the light Inbox in front.
      const band = hero.locator('.mail-hero-band');
      const bandBox = await band.boundingBox();
      assert.equal(Math.round(bandBox.x), 0, `${width}px: the band starts at the window's edge`);
      assert.equal(Math.round(bandBox.width), await page.evaluate(() => document.documentElement.clientWidth));
      const shot = band.locator('.mail-shot');
      assert.deepEqual(await shot.locator('figcaption').allTextContents(), ['Preview builds']);
      assert.deepEqual(await shot.locator('.mail-device').evaluateAll(els => els.map(el => el.dataset.device)), ['mac', 'iphone', 'iphone']);
      const images = await shot.locator('img').all();
      assert.equal(images.length, 3);
      assert.match(await images[0].getAttribute('src'), /\/mail\/screens\/mac-hero-light\.webp$/);
      assert.match(await images[1].getAttribute('src'), /\/mail\/screens\/iphone-inbox-light\.webp$/);
      assert.match(await images[2].getAttribute('src'), /\/mail\/screens\/iphone-mailboxes-dark\.webp$/);
      assert.match(await images[0].getAttribute('alt'), /inbox\.day, Gmail and Proton Mail/);
      assert.match(await images[1].getAttribute('alt'), /mira@inbox\.day and Gmail/);
      const [mac, light, dark] = await Promise.all((await shot.locator('.mail-device').all()).map(el => el.boundingBox()));
      if (width >= 1000) {
        assert.ok(dark.x + dark.width / 2 < light.x, `${width}px: the dark Mailboxes stand left of the light Inbox, which overlaps it at most a little`);
        assert.ok(dark.x > mac.x + mac.width / 2 && light.x + light.width > mac.x + mac.width,
          'both iPhones stand on the Mac\'s right, the light Inbox past its edge');
        // The overlapping pair (owner, December 9, 2026): the Mailboxes behind
        // and higher, the Inbox in front and lower, both whole in the band.
        assert.ok(dark.y > mac.y && light.y > dark.y, 'the Mailboxes stand higher than the Inbox in front');
        assert.ok(light.y + light.height <= bandBox.y + bandBox.height, 'the iPhones are whole in the band');
        assert.ok(Math.abs(mac.x - (await page.locator('h1').boundingBox()).x) <= 2, 'the Mac starts at the measure, under the headline');
        const heading = await page.locator('h1').boundingBox();
        const lead = await hero.locator('.mail-hero-lead').boundingBox();
        assert.ok(lead.x > heading.x + heading.width, 'the lead stands beside the headline');
      } else {
        assert.ok(light.x + light.width <= dark.x, `${width}px: the light Inbox stands left of the dark Mailboxes`);
        assert.ok(light.y > mac.y + mac.height / 2, `${width}px: the iPhones sit below the Mac`);
      }
      assert.equal(await page.locator('.mail-capture-pending').count(), 0, 'no capture is pending');
      assert.equal(await page.locator('.mail-hero + section').getAttribute('id'), 'features');
      assert.ok(await fitsWidth(page));
    } finally { await context.close(); }
  }
});

test('the page is Champagne paper and set in Allo, with one dark band and gold only on large text', async () => {
  const { page, context } = await openPage('/mail');
  try {
    const look = await page.evaluate(([gold, darkGold]) => {
      const css = selector => getComputedStyle(document.querySelector(selector));
      const text = [...document.querySelectorAll('main :is(h1, h2, h3, p, li, dt, dd, summary, a, th, td)')];
      return {
        page: css('.mail-home').backgroundColor,
        button: [css('.mail-hero .mail-button').backgroundColor, css('.mail-hero .mail-button').color],
        heading: [css('h1').fontFamily.split(',')[0].replace(/"/g, ''), css('h1').fontWeight],
        h2: [css('#tour-title').fontWeight, css('#tour-title').fontVariationSettings],
        notAllo: [...new Set(text.map(el => getComputedStyle(el).fontFamily.split(',')[0].replace(/"/g, '').trim()))].filter(f => f !== 'Allo'),
        allo: document.fonts.check('900 48px Allo'),
        dark: [...document.querySelectorAll('main section')].filter(el => {
          const [r, g, b] = getComputedStyle(el).backgroundColor.match(/\d+/g).map(Number);
          return r + g + b < 300 && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)';
        }).map(el => el.id),
        goldGround: [...document.querySelectorAll('main *')].filter(el => [gold, darkGold].includes(getComputedStyle(el).backgroundColor)).length,
        goldText: [...document.querySelectorAll('main *')].filter(el => [gold, darkGold].includes(getComputedStyle(el).color))
          .map(el => parseFloat(getComputedStyle(el).fontSize)),
      };
    }, [SUNRISE, DARK_GOLD]);
    assert.equal(look.page, PAPER);
    assert.deepEqual(look.button, ['rgb(35, 28, 17)', PAPER], 'Champagne ink, never a gold ground');
    assert.deepEqual(look.heading, ['Allo', '900']);
    assert.deepEqual(look.h2, ['900', '"ROND" 10']);
    assert.deepEqual(look.notAllo, [], 'no serif and no other face on /mail (owner, December 9, 2026)');
    assert.equal(look.allo, true, 'Allo loaded');
    assert.deepEqual(look.dark, ['support'], 'the questions are the one dark band');
    assert.equal(look.goldGround, 0, 'gold is never a ground');
    // Gold is an accent, and wherever it is text it is large. Since the
    // address card went to one address in paper (December 9, 2026) no text on
    // /mail needs it.
    assert.ok(look.goldText.every(size => size >= 24), `gold only on large text: ${look.goldText}`);
  } finally { await context.close(); }
});

test('Look closer marks five details on one Inbox capture, beside it on wide screens and in a numbered list on phones', async () => {
  const titles = ['Spaces', 'Sign-in codes, ready to copy', 'Attachments in the row', 'Newsletters as Stories', 'Write from anywhere'];
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail#features', width);
    try {
      const tour = page.locator('#features');
      assert.equal(await tour.locator('h2').innerText(), 'Look closer.');
      assert.deepEqual(await tour.locator('.mail-tour-note h3').allInnerTexts(), titles);
      assert.equal(await tour.locator('figcaption').count(), 0, 'no caption under the tour');
      const image = tour.locator('.mail-tour-phone img');
      assert.match(await image.getAttribute('alt'), /Studio Space.*Stories/);
      await image.evaluate(img => { img.loading = 'eager'; return img.decode(); });
      const geometry = await tour.evaluate(section => {
        const box = el => el.getBoundingClientRect().toJSON();
        return {
          phone: box(section.querySelector('.mail-tour-phone img')),
          dots: [...section.querySelectorAll('.mail-tour-dot')].map(box),
          notes: [...section.querySelectorAll('.mail-tour-note')].map(note => ({ box: box(note), side: note.classList.contains('mail-tour-note--left') ? 'left' : 'right', line: getComputedStyle(note, '::before') })),
          lines: [...section.querySelectorAll('.mail-tour-note')].map(note => {
            const style = getComputedStyle(note, '::before');
            return { left: parseFloat(style.left), right: parseFloat(style.right), width: parseFloat(style.width), top: parseFloat(style.top) };
          }),
        };
      });
      assert.equal(geometry.dots.length, 5);
      for (const [i, dot] of geometry.dots.entries()) {
        const cx = dot.x + dot.width / 2;
        const cy = dot.y + dot.height / 2;
        assert.ok(cy > geometry.phone.y && cy < geometry.phone.y + geometry.phone.height, `${width}px: dot ${i + 1} is on the capture`);
        assert.ok(dot.x + dot.width > geometry.phone.x - 2 && dot.x < geometry.phone.x + geometry.phone.width, `${width}px: dot ${i + 1} touches the capture`);
      }
      if (width >= 1040) {
        for (const [i, { box, side }] of geometry.notes.entries()) {
          const dot = geometry.dots[i];
          const cy = dot.y + dot.height / 2;
          const { width: lineWidth, top } = geometry.lines[i];
          assert.ok(Math.abs(box.y + top - cy) <= 2, `note ${i + 1}'s line meets its dot's height`);
          if (side === 'left') {
            assert.ok(box.x + box.width < geometry.phone.x, `note ${i + 1} stands left of the capture`);
            assert.ok(Math.abs(box.x + box.width + 15 + lineWidth - (dot.x + dot.width / 2)) <= 2, `note ${i + 1}'s line reaches its dot`);
          } else {
            assert.ok(box.x > geometry.phone.x + geometry.phone.width, `note ${i + 1} stands right of the capture`);
            assert.ok(Math.abs(box.x - 15 - lineWidth - (dot.x + dot.width / 2)) <= 2, `note ${i + 1}'s line reaches its dot`);
          }
        }
      } else {
        assert.deepEqual(await tour.locator('.mail-tour-dot').allInnerTexts(), ['1', '2', '3', '4', '5']);
        for (const { box } of geometry.notes) assert.ok(box.y > geometry.phone.y + geometry.phone.height, 'the notes follow the capture');
      }
      assert.ok(await fitsWidth(page));
    } finally { await context.close(); }
  }
});

// Private email (owner, December 9, 2026: the message path diagram). End to
// end only where it is: to Blanc addresses and published keys, never to
// Gmail; aliases say they aren't; the domain says it comes with the plan.
test('the private-email section shows each path candidly, then the three kinds of address', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail#address', width);
    try {
      const address = page.locator('#address');
      assert.equal(await address.locator('h2').innerText(), 'Private email, end-to-end encrypted.');
      assert.deepEqual((await address.locator('.mail-path-to').allTextContents()).map(text => text.trim()), ['To sam@inbox.day', 'To lee@proton.me', 'To ana@gmail.com']);
      assert.deepEqual(await address.locator('.mail-path-state').allInnerTexts(), ['End-to-end encrypted', 'End-to-end encrypted', 'Standard email']);
      assert.deepEqual(await address.locator('.mail-kind h3').allInnerTexts(), ['Your Blancmail address', 'Hide-my-email aliases', 'Your own domain']);
      // The free address leads on a dark card (owner, December 9, 2026: more
      // pop). Nobody picks an ending: the address is made at the first one and
      // the same name answers at the others, so the card names one address,
      // large, and the others in a quieter line (owner, December 9, 2026).
      const free = address.locator('.mail-kind--address');
      assert.equal(await free.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(35, 28, 17)');
      const [first, ...others] = reservations.endings;
      assert.equal(await free.locator('.mail-address-main').innerText(), `mira@${first}`);
      assert.equal(await free.locator('.mail-address-also').innerText(), `${others.map(ending => `mira@${ending}`).join(' and ')} reach you too.`);
      const sizes = await free.evaluate(card => ['.mail-address-main', '.mail-address-also'].map(selector => parseFloat(getComputedStyle(card.querySelector(selector)).fontSize)));
      assert.ok(sizes[0] >= 24 && sizes[0] > sizes[1] * 1.5, `one address leads (${sizes})`);
      // The aliases show one switch on and one off; the domain is a field.
      assert.deepEqual((await address.locator('.mail-alias').allTextContents()).map(text => text.replace(/\s+/g, ' ').trim()), ['maple.harbor.4821@blncmail.com On', 'quiet.fern.1207@blncmail.com Off']);
      assert.equal((await address.locator('.mail-domain-field').innerText()).trim(), 'mira@yourname.com');
      const text = await address.innerText();
      assert.match(text, /Mail you send from an alias isn’t end-to-end encrypted\./);
      assert.match(text, /With the plan/);
      assert.match(text, /Blanc’s server can read mail without end-to-end encryption as it arrives or is sent\./);
      // The drawings are decorative (the rows say it all), and the caption is
      // the figure's own.
      assert.equal(await address.locator('figure.mail-paths > figcaption').innerText(), 'One message from Mira, to three people.');
      assert.deepEqual(await address.locator('.mail-paths img').evaluateAll(imgs => imgs.map(img => img.alt)), ['', '', '', '']);
      // On desktop the ink leaves Mira's letter from one point and ends at each
      // envelope's middle: solid where encrypted, dotted to Gmail. The phone
      // stacks the rows without the lines.
      const ink = await address.evaluate(section => {
        if (getComputedStyle(section.querySelector('.mail-paths-ink')).display === 'none') return null;
        const plate = section.querySelector('.mail-paths-plate').getBoundingClientRect();
        return ['sam', 'lee', 'ana'].map(key => {
          const path = section.querySelector(`[data-ink="${key}"]`);
          const spot = section.querySelector(`[data-anchor="${key}"]`).getBoundingClientRect();
          const start = path.getPointAtLength(0);
          const end = path.getPointAtLength(path.getTotalLength());
          return {
            start: `${Math.round(start.x)},${Math.round(start.y)}`,
            gap: Math.round(spot.left - plate.left - end.x),
            off: Math.round(Math.abs(end.y - (spot.top + spot.height / 2 - plate.top))),
            dotted: getComputedStyle(path).strokeDasharray !== 'none',
          };
        });
      });
      if (width === 1440) {
        assert.equal(new Set(ink.map(line => line.start)).size, 1, `one start (${ink.map(line => line.start)})`);
        for (const line of ink) assert.ok(line.gap >= 0 && line.gap <= 16 && line.off <= 1, `the ink reaches its envelope (${JSON.stringify(line)})`);
        assert.deepEqual(ink.map(line => line.dotted), [false, false, true]);
      } else assert.equal(ink, null);
      assert.ok(await fitsWidth(page));
    } finally { await context.close(); }
  }
});

// The private-email drawing plays once, when it comes into view: before that
// the plate is empty (no flash of the finished picture), and it never loops.
// Replay is a real button, so it works from the keyboard too.
test('the private-email drawing plays once in view and replays from the keyboard', async () => {
  const { page, context } = await openPage('/mail', 1440, { reducedMotion: 'no-preference' });
  try {
    const figure = page.locator('#address .mail-paths');
    const art = page.locator('[data-art="sam"]');
    assert.equal(await art.evaluate(el => getComputedStyle(el).opacity), '0', 'nothing drawn before it is in view');
    await figure.locator('.mail-paths-plate').evaluate(el => el.scrollIntoView({ block: 'center' }));
    const settled = () => page.waitForFunction(() => document.querySelectorAll('#address .mail-path.is-settled').length === 3, null, { timeout: 5000 });
    await settled();
    await page.waitForTimeout(400);
    const done = await page.evaluate(() => [...document.querySelectorAll('#address [data-ink]')].map(ink => ink.getAttribute('style') || ''));
    assert.ok(done.every(style => !/opacity|dash/.test(style)), `the lines end in the stylesheet's look (${done})`);
    assert.equal(await art.evaluate(el => getComputedStyle(el).opacity), '1');
    const replay = figure.getByRole('button', { name: 'Replay' });
    await replay.focus();
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('#address .mail-path.is-settled').count(), 0, 'Replay starts the drawing again');
    await settled();
  } finally { await context.close(); }
  // Reduced motion (openPage's default) shows the finished drawing, no Replay.
  const still = await openPage('/mail#address', 1440);
  try {
    assert.equal(await still.page.locator('#address .mail-paths-replay').isVisible(), false, 'no Replay when the drawing stays still');
    assert.equal(await still.page.locator('[data-art="sam"]').evaluate(el => getComputedStyle(el).opacity), '1');
  } finally { await still.context.close(); }
});

// The Mac (owner, December 9, 2026: accounts merge): three accounts in the
// apps' account colours flow into one inbox, beside the three additions and
// the open waitlist form. A drawing, not a Mac screenshot.
test('the Mac section draws three accounts into one inbox and holds the open waitlist', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail#mac', width);
    try {
      const mac = page.locator('#mac');
      assert.equal(await mac.locator('h2').innerText(), 'Then Blancmail comes to your Mac.');
      assert.deepEqual(await mac.locator('.mail-mac-points h3').allInnerTexts(), ['Gmail and Proton Mail', 'Move from Proton', 'One Collection across accounts']);
      const drawing = mac.getByRole('img', { name: /Three accounts, mira@inbox\.day, Gmail and Proton Mail/ });
      assert.equal(await drawing.count(), 1);
      const tints = await mac.locator('.mail-merge-dot').evaluateAll(dots => dots.map(dot => getComputedStyle(dot).backgroundColor));
      assert.deepEqual(tints, ['rgb(21, 89, 170)', 'rgb(11, 138, 131)', 'rgb(27, 133, 79)']);
      assert.equal(await mac.locator('img, .mail-shot').count(), 0, 'no Mac screenshot');
      assert.equal(await mac.locator('#waitlistEmail').isVisible(), true, 'the waitlist form is open');
      assert.equal(await mac.locator('.mail-waitlist-label').innerText(), 'Get an email when Blancmail for Mac is ready');
      assert.doesNotMatch(await page.locator('main').innerText(), /Ask Blanc/);
      assert.ok(await fitsWidth(page));
    } finally { await context.close(); }
  }
});

// Hover (owner, December 9, 2026: microinteractions): with a mouse a card
// lifts onto white and its icon acts out the feature; Reduce Motion keeps
// only the colour change.
// The comparison (owner, December 9, 2026: a soft row only): the row under
// the pointer takes a faint tint; no column, bar or outline.
test('the comparison tints only the row under the pointer', async () => {
  const { page, context } = await openPage('/mail#compare', 1440);
  try {
    await page.locator('.mail-compare tbody tr').nth(2).locator('td').nth(2).hover();
    await page.waitForTimeout(300);
    const look = await page.evaluate(() => {
      const rows = document.querySelectorAll('.mail-compare tbody tr');
      const style = el => getComputedStyle(el);
      return {
        hovered: style(rows[2].children[3]).backgroundColor, label: style(rows[2].children[0]).backgroundColor,
        other: style(rows[0].children[3]).backgroundColor, shadow: style(rows[2].children[3]).boxShadow, bar: style(rows[2].children[0]).boxShadow,
      };
    });
    assert.equal(look.hovered, look.label, 'the whole row shares one tint');
    assert.notEqual(look.hovered, look.other, 'only that row tints');
    assert.deepEqual([look.shadow, look.bar], ['none', 'none'], 'no outline and no bar');
  } finally { await context.close(); }
});

test('Everything cards lift on hover, and hold still under Reduce Motion', async () => {
  for (const reducedMotion of ['no-preference', 'reduce']) {
    const { page, context } = await openPage('/mail#everything', 1440, { reducedMotion });
    try {
      const card = page.locator('.mail-feature', { hasText: 'Sign-in codes, ready to copy' });
      await card.hover();
      await page.waitForTimeout(700);
      const look = await card.evaluate(el => ({ card: getComputedStyle(el).transform, bg: getComputedStyle(el).backgroundColor, icon: getComputedStyle(el.querySelector('[data-icon="key"]')).transform }));
      assert.equal(look.bg, 'rgb(255, 255, 255)');
      if (reducedMotion === 'reduce') assert.deepEqual([look.card, look.icon], ['none', 'none']);
      else {
        assert.equal(look.card, 'matrix(1, 0, 0, 1, 0, -3)', 'the card lifts');
        assert.notEqual(look.icon, 'none', 'the key turns');
      }
    } finally { await context.close(); }
  }
});

// Everything in Blancmail (owner, December 9, 2026): every feature as a card,
// after the Mac section and before the comparison, iPhone first, then the
// five the Mac app adds, each marked Mac.
test('Everything in Blancmail lists every feature as a card, marking what the Mac adds', async () => {
  const expectations = [[1440, 4], [1024, 3], [700, 2], [390, 2]];
  for (const [width, columns] of expectations) {
    const { page, context } = await openPage('/mail', width);
    try {
      const state = await page.evaluate(() => {
        const section = document.getElementById('everything');
        const ids = [...document.querySelectorAll('main > section[id]')].map(el => el.id);
        const cards = [...section.querySelectorAll('.mail-feature')];
        return {
          order: ids.slice(ids.indexOf('mac'), ids.indexOf('mac') + 3),
          heading: section.querySelector('h2').textContent.trim(),
          count: cards.length,
          icons: cards.every(card => (card.querySelector('.mail-feature-icon path')?.getAttribute('d') || '').length > 20),
          mac: cards.filter(card => card.querySelector('.mail-feature-tag')).map(card => card.querySelector('h3').textContent.trim()),
          columns: getComputedStyle(section.querySelector('.mail-features')).gridTemplateColumns.split(' ').length,
          overflow: document.documentElement.scrollWidth > innerWidth,
          inside: cards.every(card => { const r = card.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }),
        };
      });
      assert.deepEqual(state.order, ['mac', 'everything', 'compare'], `${width}px: between the Mac section and the comparison`);
      assert.equal(state.heading, 'Everything in Blancmail.');
      assert.equal(state.count, 20);
      assert.ok(state.icons, 'every card has its Hairline icon');
      assert.deepEqual(state.mac, ['Your own domain, with the plan', 'Gmail and Proton Mail, with the Mac app', 'Move from Proton, with the Mac app', 'Rules that read like sentences, with the Mac app', 'Ghost Mode, with the Mac app', 'Templates and Send Later, with the Mac app'], 'the Mac and Plan cards say so to screen readers too');
      assert.equal(state.columns, columns, `${width}px: ${columns} across`);
      assert.ok(!state.overflow && state.inside, `${width}px: the cards stay inside the page`);
      const lines = await page.locator('#everything .mail-feature p').evaluateAll(lines => lines.filter(line => line.checkVisibility()).length);
      assert.equal(lines, width <= 560 ? 0 : 20, `${width}px: ${width <= 560 ? 'tiles start folded' : 'every line shows'}`);
      assert.equal(await page.locator('#everything').getByRole('heading', { level: 3 }).count(), 20, `${width}px: every card keeps its heading`);
    } finally { await context.close(); }
  }
});

// Phones fold the cards into tiles (owner, December 9, 2026: less scrolling):
// the name only, and a tap or the keyboard opens the line. The title stays a
// heading with a button inside it. Wider screens, and phones without script,
// show every line with no buttons; a tile the reader opened stays open when
// the phone turns sideways and back.
test('on phones a feature tile opens its line by tap or keyboard; wider screens keep every line open', async () => {
  const { page, context } = await openPage('/mail', 390, { hasTouch: true, isMobile: true });
  try {
    const tiles = page.locator('#everything .mail-feature');
    const ghost = tiles.filter({ hasText: 'Ghost Mode' });
    assert.equal(await page.locator('.mail-features-hint').isVisible(), true, 'the hint shows on phones');
    assert.equal(await ghost.locator('p').isVisible(), false, 'folded at first');
    const toggle = ghost.getByRole('button', { name: /^Ghost Mode\s*, with the Mac app$/ });
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    // A tap anywhere on the tile opens it.
    await ghost.scrollIntoViewIfNeeded();
    const box = await ghost.boundingBox();
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 8);
    assert.equal(await ghost.locator('p').innerText(), 'Hide a conversation, then unlock it with Touch ID or your password.');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#everything').getByRole('heading', { name: /^Ghost Mode\s*, with the Mac app$/, level: 3 }).count(), 1, 'the title is still a heading');
    await tiles.nth(0).locator('.mail-feature-toggle').focus();
    await page.keyboard.press('Enter');
    assert.equal(await tiles.nth(0).locator('p').isVisible(), true, 'Enter opens a tile');
    const height = await page.locator('#everything').evaluate(el => el.getBoundingClientRect().height);
    // Twenty folded tiles, two across: ten rows.
    assert.ok(height < 1800, `the section stays short on a phone (${Math.round(height)}px)`);
    // Sideways and back: no buttons while wide, and the opened tiles stay open.
    await page.setViewportSize({ width: 844, height: 390 });
    // The width change reaches the page's media-query listener a moment later.
    await page.waitForFunction(() => !document.querySelector('.mail-features').classList.contains('is-folding'));
    assert.equal(await page.locator('#everything button').count(), 0, 'no buttons on a wide screen');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('.mail-features').classList.contains('is-folding'));
    assert.equal(await ghost.locator('p').isVisible(), true, 'Ghost Mode is still open');
    assert.equal(await tiles.nth(1).locator('p').isVisible(), false, 'Spaces is still folded');
  } finally { await context.close(); }
  const wide = await openPage('/mail', 1440);
  try {
    assert.equal(await wide.page.locator('#everything button').count(), 0, 'no dead buttons on a wide screen');
    assert.equal(await wide.page.locator('.mail-features-hint').isVisible(), false, 'no tap hint on a wide screen');
  } finally { await wide.context.close(); }
  const plain = await openPage('/mail', 390, { javaScriptEnabled: false });
  try {
    const lines = await plain.page.locator('#everything .mail-feature p').evaluateAll(lines => lines.filter(line => line.checkVisibility()).length);
    assert.equal(lines, 20, 'without script a phone shows every line');
    assert.equal(await plain.page.locator('.mail-features-hint').isVisible(), false, 'and no tap hint');
  } finally { await plain.context.close(); }
});

test('the Mac waitlist reuses the email confirmation flow', async () => {
  const { page, context } = await openPage('/mail');
  try {
    await answerWaitlist(page, 200);
    await page.locator('#waitlistEmail').focus();
    await page.keyboard.type('reader@example.com');
    await page.keyboard.press('Enter');
    await page.locator('#waitlist .mail-waitlist-status', { hasText: 'Check your inbox to confirm your place.' }).waitFor();
  } finally { await context.close(); }
});

test('the short comparison puts Blancmail beside four mailbox services and links to every source', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail#compare', width);
    try {
      const compare = page.locator('#compare');
      assert.equal(await compare.locator('h2').innerText(), 'How it compares.');
      assert.deepEqual(await compare.locator('thead th:not(:first-child)').allInnerTexts(), ['Blancmail', 'Proton Mail', 'Gmail', 'iCloud+', 'HEY']);
      assert.deepEqual(await compare.locator('tbody th').allInnerTexts(), ['Price', 'Ads', 'End-to-end encryption', 'Stored mail locked with your own key', 'Your own domain', 'Hide-my-email aliases', 'Built-in AI']);
      assert.equal(await compare.locator('tbody td.is-us').count(), 7);
      assert.equal(await compare.locator('td.is-us').first().innerText(), '$49.99 a year; free in the beta');
      assert.equal(await compare.locator('a[href="/mail/compare"]').innerText(), 'See all eight, with every source');
      assert.match(await compare.locator('.mail-fine').innerText(), /^Checked December 8, 2026\. Blanc’s server can read mail/);
      // On a phone the table scrolls inside its own frame; the page does not.
      assert.ok(await fitsWidth(page));
    } finally { await context.close(); }
  }
});

test('pricing reads as two steps, free now and the plan after, with Polar checkout open', async () => {
  for (const width of [390, 1440]) {
    const { page, context } = await openPage('/mail#pricing', width);
    try {
      const pricing = page.locator('#pricing');
      assert.equal(await pricing.locator('h2').innerText(), 'One plan, with your address included.');
      const [now, later] = await pricing.locator('.mail-price-step').all();
      assert.equal((await now.innerText()).replace(/\s+/g, ' '), 'Now, in the iPhone beta Free Your address and aliases, with 1 GB, while the beta runs.');
      assert.equal((await later.innerText()).replace(/\s+/g, ' '), 'Subscribe now, or after the beta $49.99 a year or $5.99 a month · reserved an address? $34.99 the first year Subscribe yearly ↗ or monthly');
      assert.equal(await pricing.locator('.mail-price-gap').innerText(), 'At least 30 days’ notice');
      assert.deepEqual(await pricing.locator('.mail-price-included strong').allInnerTexts(), ['15 GB', '1 domain', '10 aliases']);
      const [a, b] = await Promise.all([now.boundingBox(), later.boundingBox()]);
      if (width >= 1000) assert.ok(Math.abs(a.y - b.y) < 1 && a.x < b.x, 'side by side');
      else assert.ok(b.y > a.y + a.height && Math.abs(a.x - b.x) < 1, 'stacked');
      const text = await pricing.innerText();
      // No app-only plan, address add-on or Bundle for new customers (owner, December 7, 2026).
      assert.doesNotMatch(text, /Bundle|add-on|\+ Address|trial on your Mac|recommended|most popular/i);
      // Public checkout opened December 16, 2026 (owner): one Polar checkout link per plan.
      const buy = await page.locator('main a[href*="polar.sh"]').evaluateAll((links) => links.map((link) => link.getAttribute('href')));
      assert.equal(buy.length, 2);
      for (const href of buy) assert.match(href, /^https:\/\/buy\.polar\.sh\/polar_cl_[A-Za-z0-9]+$/);
      assert.ok(await fitsWidth(page));
    } finally { await context.close(); }
  }
});

test('the dark FAQ band opens with the first answer and is keyboard operable', async () => {
  const { page, context } = await openPage('/mail#support');
  try {
    const faq = page.locator('#support');
    assert.equal(await faq.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(21, 17, 10)');
    assert.equal(await faq.locator('h2').innerText(), 'Questions, answered.');
    assert.deepEqual(await faq.locator('summary').allInnerTexts(), [
      'How do I join the iPhone beta?', 'Do I need a new email address?', 'What is encrypted in a Blanc mailbox?',
      'Can I try Blancmail first?', 'What does reserving a name get me?', 'What happens to my Proton address when I switch?',
    ]);
    assert.deepEqual(await faq.locator('details').evaluateAll(all => all.map(d => d.open)), [true, false, false, false, false, false]);
    for (const [title, answer] of [
      ['What is encrypted in a Blanc mailbox?', /recipients and dates remain visible/],
      ['Can I try Blancmail first?', /30 days’ notice/],
    ]) {
      const question = faq.locator('details').filter({ has: page.locator('summary', { hasText: title }) });
      await question.locator('summary').focus();
      await page.keyboard.press('Enter');
      assert.ok(await question.locator('p').isVisible());
      assert.match(await question.locator('p').innerText(), answer);
    }
    assert.equal(await faq.locator('a[href^="mailto:"]').getAttribute('href'), 'mailto:support@blanc.day');
    assert.equal(await faq.locator('a', { hasText: 'Support page' }).getAttribute('href'), '/support?product=mail');
  } finally { await context.close(); }
});

test('the page signs off with the lettering, the beta and its links', async () => {
  const { page, context } = await openPage('/mail#download');
  try {
    const close = page.locator('#download');
    assert.equal(await close.locator('.mail-signoff-yours').innerText(), 'Yours,');
    assert.equal(await close.locator('img').getAttribute('alt'), 'Blancmail');
    assert.equal(await close.locator('.mail-button').getAttribute('href'), iphoneBeta.joinUrl);
    assert.deepEqual(await close.locator('nav a').evaluateAll(all => all.map(a => a.getAttribute('href'))),
      [...(reservations.open ? ['/mail/reserve'] : []), '/mail/beta-survey', '/mail/privacy', '/mail/terms', 'mailto:support@blanc.day']);
  } finally { await context.close(); }
});

test('a link to a section lands with its heading below the bars', async () => {
  for (const id of ['features', 'address', 'mac', 'compare', 'pricing', 'support', 'download']) {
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
    const m = await page.evaluate(() => {
      const box = selector => document.querySelector(selector).getBoundingClientRect();
      return { field: box('#waitlistEmail').height, button: box('#waitlist button[type=submit]').toJSON(), fieldBottom: box('#waitlistEmail').bottom };
    });
    assert.ok(m.field >= 40, `the field is ${m.field}px tall`);
    assert.ok(m.button.top >= m.fieldBottom, 'the button sits below the field');
    assert.ok(await fitsWidth(page));
  } finally { await context.close(); }
});

test('the Mac section holds the one waitlist; the bar’s call to action is the beta', async () => {
  const { page, context } = await openPage('/mail');
  try {
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('form[data-mail-waitlist]')].map(f => f.id)), ['waitlist']);
    assert.equal(await page.locator('.mail-bar-join').getAttribute('href'), iphoneBeta.joinUrl);
  } finally { await context.close(); }
});

test('a waitlist error shows under the Mac form, which can try again', async () => {
  for (const [status, message] of [
    [400, 'That address didn’t look right. Please check it and try again.'],
    [503, 'We couldn’t add you just now. Please try again later.'],
  ]) {
    const { page, context } = await openPage('/mail');
    try {
      await answerWaitlist(page, status);
      await openMacWaitlist(page);
      await page.keyboard.type('reader@example.com');
      await page.keyboard.press('Enter');
      await page.locator('#waitlist .mail-waitlist-status', { hasText: message }).waitFor();
      assert.equal(await page.locator('#waitlist button[type=submit]').isEnabled(), true, `${status}: can try again`);
    } finally { await context.close(); }
  }
  // No answer at all (the catch-all aborts the request).
  const { page, context } = await openPage('/mail');
  try {
    await openMacWaitlist(page);
    await page.keyboard.type('reader@example.com');
    await page.keyboard.press('Enter');
    await page.locator('#waitlist .mail-waitlist-status', { hasText: 'We couldn’t add you just now. Please try again later.' }).waitFor();
  } finally { await context.close(); }
});
