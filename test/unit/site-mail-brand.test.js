'use strict';

// The Blancmail brand on /mail (owner, December 4, 2026): Allo, built from a
// pinned upstream release by site/scripts/build-mail-brand.py, the approved
// wordmark, and a claims ledger that holds every sentence the page shows
// (docs/website-mail-redesign-2026-12-04.md, under docs/marketing-claims.md).
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file))).digest('hex');

test('Allo ships as the built Latin subset with its OFL licence', () => {
  assert.equal(sha256('site/public/fonts/allo/allo-variable-latin.woff2'),
    '07c46d4c79b412f72da3d684800d3a8f28e32f3f1f386858a7db024f7e757c08',
    'rebuild with site/scripts/build-mail-brand.py and update this hash together');
  assert.match(read('site/public/fonts/allo/OFL.txt'), /SIL OPEN FONT LICENSE Version 1\.1/);
  const script = read('site/scripts/build-mail-brand.py');
  assert.match(script, /SOURCE_SHA256 = "6a83a31e89f416bf843ec00ca03c54c85747409e2a4ec8c763313ae0feb75df2"/);
  const css = read('site/src/styles/mail-brand.css');
  assert.match(css, /font-family: "Allo";\s*src: url\("\/fonts\/allo\/allo-text-latin\.woff2"\) format\("woff2"\);/);
  assert.match(css, /font-family: "Allo Display";\s*src: url\("\/fonts\/allo\/allo-display-latin\.woff2"\)/);
  // The display and text cuts are shared with the Blanc 2 homepage.
  assert.match(css, /"ROND" 10;\s*font-feature-settings: "ss01", "ss05", "clig" 0, "calt" 0;/);
  assert.match(css, /font-variation-settings: "ROND" 50;\s*font-feature-settings: "clig" 0, "calt" 0;/);
});

test('the wordmark files are versioned by their own content', () => {
  for (const tone of ['light', 'dark']) {
    const file = `site/public/mail/wordmark/blancmail-wordmark-${tone}.svg`;
    assert.match(read(file), /<title id="name">Blancmail<\/title>/);
    assert.ok(fs.statSync(path.join(ROOT, file)).size < 64 * 1024, `${file} stays light`);
  }
  // The lettering has no Sunrise of its own: the bar sets the site's Sunrise
  // mark before it (owner, December 9, 2026), and /mail signs off with it.
  const lettering = read('site/public/mail/wordmark/blancmail-lettering-light.svg');
  assert.match(lettering, /<title id="name">Blancmail<\/title>/);
  assert.doesNotMatch(lettering, /<image/, 'the lettering carries no Sunrise');
  for (const [file, svg] of [['site/src/components/MailSignoff.astro', 'blancmail-lettering-light'], ['site/src/components/MailBar.astro', 'blancmail-lettering-light']]) {
    const version = sha256(`site/public/mail/wordmark/${svg}.svg`).slice(0, 8);
    const uses = [...read(file).matchAll(new RegExp(`${svg}\\.svg\\?v=([0-9a-f]{8})`, 'g'))].map((match) => match[1]);
    assert.ok(uses.length > 0, file);
    for (const used of uses) assert.equal(used, version, `${file}: bump ?v= with the SVG`);
  }
  const bar = read('site/src/components/MailBar.astro');
  assert.doesNotMatch(bar, /blancmail-wordmark-/, 'the bar sets the mark and the lettering, not the wordmark');
  assert.match(bar, /<img class="mail-bar-mark"\s+src="\/lockup\/sunrise-mark-256\.webp"[^>]*alt="" \/><img class="mail-bar-wordmark"/, 'the Sunrise stands before the lettering');
});

test('/mail retires the gold envelope and the dark stage', () => {
  const page = read('site/src/pages/mail.astro');
  assert.doesNotMatch(page, /mail-envelope|envelope-stage|mail-gold-text|mail-shimmer/);
  assert.doesNotMatch(read('site/src/styles/mail-overview.css'), /mail-envelope|--mail-gilt|color-scheme: dark/);
  assert.match(page, /import '\.\.\/styles\/mail-brand\.css';/);
});

test('every sentence /mail shows is in the redesign ledger or an earlier Mail ledger', () => {
  const page = ['site/src/pages/mail.astro', 'site/src/pages/mail/address.astro', 'site/src/components/MailPricing.astro', 'site/src/components/MailVacation.astro']
    .map(read).join('\n');
  const ledger = [
    'docs/website-mail-redesign-2026-12-04.md', 'docs/website-mail-claims-2026-11-12.md',
    'docs/website-mail-claims-2026-11-17.md', 'docs/website-mail-offers-2026-11-20.md',
    'docs/website-mail-hero-2026-11-24.md',
  ].map(read).join('\n').replace(/[*`]/g, '')
    // Earlier ledgers wrote the name as two words; it is one word from December 4,
    // 2026 (decision 8), so their sentences are compared with the name as one word.
    .replaceAll('Blanc Mail', 'Blancmail');
  // Strings in the page's data: chapter and detail wording.
  const data = [...page.matchAll(/(?:eyebrow|title|text|note|action): '([^']+)'/g), ...page.matchAll(/\['([^']+)', '([^']+)'\]/g)]
    .flatMap((match) => match.slice(1)).filter((value) => / /.test(value));
  // Text written straight into the markup, between tags.
  const markup = [...page.replace(/^---[\s\S]*?---/, '').matchAll(/>([^<>{}]*[A-Za-z][^<>{}]*)</g)]
    .map((match) => match[1].trim()).filter((value) => !/[;\n=]/.test(value) && value.split(/\s+/).length >= 3);
  const missing = [...new Set([...data, ...markup])].filter((value) => !ledger.includes(value));
  assert.deepEqual(missing, []);
  assert.ok(data.length > 5 && markup.length > 10, 'the extraction found the page text');
});
