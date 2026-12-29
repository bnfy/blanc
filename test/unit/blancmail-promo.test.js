'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the card minimizes and opens again, and nothing closes it for good (owner, 2026-12-04)', () => {
  const html = read('src/renderer/pages/newtab.html');
  const js = read('src/renderer/pages/newtab.js');
  const messages = JSON.parse(read('copy/messages/en.json'));
  assert.ok(!fs.existsSync(path.join(root, 'src/main/blancmail-promo.js')), 'no snooze clock');
  assert.equal(messages['newtab.blancmail.hide'], undefined);
  assert.match(html, /id="blancmailPromoMinimize"[^>]*data-i18n-aria-label="newtab\.blancmail\.minimize"/);
  assert.match(html, /id="blancmailPromoPill"[^>]*aria-controls="blancmailPromo"[^>]*aria-expanded="false"[^>]*data-i18n-aria-label="newtab\.blancmail\.expand"/);
  const card = html.slice(html.indexOf('<aside id="blancmailPromo"'), html.indexOf('</aside>', html.indexOf('<aside id="blancmailPromo"')));
  assert.equal((card.match(/<button/g) || []).length, 1, 'the card has one button: Minimize');
  assert.match(js, /blancmailPromoMinimize\.addEventListener\('click', \(\) => \{\s*setBlancmailPromoMinimized\(true\);/);
  assert.match(js, /blancmailPromoPill\.addEventListener\('click', \(\) => \{\s*setBlancmailPromoMinimized\(false\);/);
  // Following Reserve folds it away for next time, never retires it.
  assert.match(js, /blancmailPromoReserve\.addEventListener\('click', \(\) => \{\s*setBlancmailPromoMinimized\(true\);/);
});

test('its state is device-local, validated, and reaches every start page', () => {
  const settings = read('src/main/settings.js');
  const main = read('src/main/main.js');
  const pages = read('src/main/pages.js');
  const preload = read('src/main/tab-preload.js');
  const schema = JSON.parse(read('settings-schema/schema.json'));
  const synced = settings.match(/const SYNCED_KEYS = \[[^\]]*\]/)[0];

  assert.match(settings, /blancmailPromoMinimized: false,/);
  assert.match(settings, /if \(typeof partial\.blancmailPromoMinimized === 'boolean'\)/);
  assert.doesNotMatch(synced, /blancmailPromo/);
  assert.ok(schema.internalDefaults.includes('blancmailPromoMinimized'));
  assert.match(main, /blancmailPromoMinimized: current\.blancmailPromoMinimized === true,/);
  assert.match(main, /setBlancmailPromoMinimized: \(minimized\) => \{\s*if \(typeof minimized !== 'boolean'\) return false;/);
  assert.match(pages, /handle\('pages:start:blancmail-promo-minimize', 'newtab', \(minimized\) =>/);
  assert.match(preload, /setBlancmailPromoMinimized: \(minimized\) => invoke\('pages:start:blancmail-promo-minimize', minimized\)/);
});

test('the card links to the reserve page, never in private tabs, and shows beside What’s new', () => {
  const html = read('src/renderer/pages/newtab.html');
  const js = read('src/renderer/pages/newtab.js');
  assert.match(html, /<aside id="blancmailPromo"[^>]*hidden>/);
  assert.match(html, /id="blancmailPromoReserve"[^>]*href="https:\/\/blanc\.day\/mail\/reserve"/);
  // The card sits outside the footer; only its pill joins the footer.
  const footer = html.slice(html.indexOf('<footer id="layoutFooter"'), html.indexOf('</footer>'));
  assert.doesNotMatch(footer, /id="blancmailPromo"/);
  assert.match(js, /if \(isPrivate \|\| !blancmailPromo\.known \|\| blancmailPromo\.setupPending\) return false;/);
  assert.match(js, /function blancmailPromoDue\(\) \{[^}]*return startupCard\.hidden;\s*\}/, 'What’s new no longer holds the card back');
  assert.match(js, /!whatsNewEl\.hidden \|\| blancmailPromoDue\(\)/, 'Patron waits while the card or its pill shows');
});

test('every language names Blancmail in one word and keeps “free” on reserving', () => {
  for (const locale of ['en', 'de', 'es', 'fr', 'it', 'pt-BR']) {
    const messages = JSON.parse(read(`copy/messages/${locale}.json`));
    const text = ['name', 'title', 'body', 'reserve', 'minimize', 'expand'].map((key) => messages[`newtab.blancmail.${key}`].message).join(' ');
    assert.equal(messages['newtab.blancmail.name'].message, 'Blancmail', locale);
    assert.doesNotMatch(text, /Blanc Mail/, locale);
    assert.match(messages['newtab.blancmail.body'].message, /\{ending\}/, `${locale} shows the address ending`);
    assert.doesNotMatch(text, /end-to-end|Ende-zu-Ende|de extremo a extremo|de bout en bout|ponta a ponta/i, locale);
  }
});

test('the card wears the Blancmail brand of blanc.day/mail', () => {
  const html = read('src/renderer/pages/newtab.html');
  const css = read('src/renderer/pages/pages.css');
  // The wordmark and Allo are byte-identical copies of the website's.
  for (const [app, site] of [
    ['src/renderer/pages/blancmail-wordmark-light.svg', 'site/public/mail/wordmark/blancmail-wordmark-light.svg'],
    ['src/renderer/pages/blancmail-wordmark-dark.svg', 'site/public/mail/wordmark/blancmail-wordmark-dark.svg'],
    ['src/renderer/pages/allo-variable-latin.woff2', 'site/public/fonts/allo/allo-variable-latin.woff2'],
    ['src/renderer/pages/allo-OFL.txt', 'site/public/fonts/allo/OFL.txt'],
  ]) {
    assert.ok(fs.readFileSync(path.join(root, app)).equals(fs.readFileSync(path.join(root, site))), `${app} matches ${site}`);
  }
  assert.match(html, /<img src="blancmail-wordmark-light\.svg"[^>]*alt="Blancmail" data-i18n-alt="newtab\.blancmail\.name"/);
  // Wordmark, headline and line are centred on the card (owner, 2026-12-04).
  assert.match(css, /\.blancmail-promo-wordmark img \{[^}]*margin: 0 auto;/);
  assert.match(css, /\.blancmail-promo-title \{[^}]*text-align: center;/);
  assert.match(css, /\.blancmail-promo-body \{[^}]*text-align: center;/);
  assert.match(css, /font-family: "Allo";\s*src: url\("allo-variable-latin\.woff2"\)/);
  // Allo is the card's face alone; the rest of the app keeps Instrument Sans.
  const alloUses = css.match(/"Allo"/g).length;
  assert.equal(alloUses, 2, 'one @font-face and the card');
  assert.doesNotMatch(css, /Blubird/);
});

// v1.55.0 chose the form by measuring the page, so on a crowded Start Page the
// card first appeared as the pill (or not at all) and its pill wouldn't open it.
test('the card is an overlay: it opens unless minimized, whatever the page holds (owner, 2026-12-04)', () => {
  const js = read('src/renderer/pages/newtab.js');
  const form = /function blancmailPromoForm\(\) \{([\s\S]*?)\n\}/.exec(js)?.[1] ?? '';
  assert.match(form, /if \(!blancmailPromoDue\(\) \|\| migrationChecklistOpen\(\)\) return 'none';\s*return blancmailPromo\.minimized \? 'pill' : 'card';\s*$/);
  assert.doesNotMatch(js, /blancmailPromoHasRoom|blancmailPromoFits/, 'nothing on the page decides the form');
  // The first appearance waits once, then shows whatever form is due by then.
  assert.match(js, /blancmailPromoTimer = setTimeout\(\(\) => \{\s*blancmailPromoTimer = 0;\s*blancmailPromoSettled = true;\s*renderBlancmailPromo\(\);/);
});

// Minimized, the card is a capsule in the footer's left group, after the
// Patron slot (both never show together), Ping before the Blancmail
// lettering (owner, 2026-12-04).
test('the minimized card is a footer capsule: Ping, then the lettering, in the left group', () => {
  const html = read('src/renderer/pages/newtab.html');
  const left = html.slice(html.indexOf('<span class="footer-left">'), html.indexOf('<span class="footer-appearance">'));
  assert.match(left, /<span id="patronCallout"[\s\S]*?<\/span>\s*<button id="blancmailPromoPill"[\s\S]*?<\/button>\s*<span id="whatsNew"/);
  const pill = /<button id="blancmailPromoPill"[\s\S]*?<\/button>/.exec(left)[0];
  assert.deepEqual([...pill.matchAll(/<img [^>]*src="([^"]+)"/g)].map((m) => m[1]), ['blancmail-wordmark-light.svg#ping', 'blancmail-lettering-light.svg']);
  assert.match(pill, /<source srcset="blancmail-lettering-dark\.svg" media="\(prefers-color-scheme: dark\)"/);
  // The lettering is the wordmark's own lettering, cropped, without Ping above it.
  assert.match(pill, /srcset="blancmail-wordmark-dark\.svg#ping"/);
  for (const tone of ['light', 'dark']) {
    const wordmark = read(`src/renderer/pages/blancmail-wordmark-${tone}.svg`);
    assert.match(wordmark, /<view id="ping" viewBox=/);
    const lettering = read(`src/renderer/pages/blancmail-lettering-${tone}.svg`);
    assert.doesNotMatch(lettering, /<image/);
    assert.equal(/<g [\s\S]*<\/g>/.exec(lettering)[0], /<g [\s\S]*<\/g>/.exec(wordmark)[0]);
    assert.match(lettering, /viewBox="7\.15 93\.5 635\.5 102\.5"/);
  }
});
