'use strict';

// The Blancmail pages show real screenshots only through MailShot.astro,
// which labels the images "Preview builds" per docs/marketing-claims.md.
// Each smaller copy is a display image built from its
// capture (site/scripts/build-display-images.mjs), so a recapture cannot
// leave a stale copy behind.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const SITE = path.resolve(__dirname, '../../site');
const read = (file) => fs.readFileSync(path.join(SITE, file), 'utf8');
// Recursive, .astro only: /mail/reserve/release lives in a folder of its own.
const mailPages = ['src/pages/mail.astro', ...fs.readdirSync(path.join(SITE, 'src/pages/mail'), { recursive: true })
  .filter((f) => f.endsWith('.astro')).map((f) => `src/pages/mail/${f.split(path.sep).join('/')}`)];

test('MailShot is the only way to show a Mail screenshot, and its caption is not optional', () => {
  const shot = read('src/components/MailShot.astro');
  assert.equal((shot.match(/<figcaption\b/g) ?? []).length, 1);
  assert.match(shot, /<figcaption>Preview builds<\/figcaption>/);
  assert.doesNotMatch(shot, /\{[^}]*&&\s*<figcaption|caption\s*[:=]/, 'the caption must not depend on a prop');
  const sources = fs.readdirSync(path.join(SITE, 'src'), { recursive: true })
    .filter((file) => /\.(astro|css|mjs|js|ts)$/.test(file) && file !== path.join('components', 'MailShot.astro'));
  for (const file of sources) {
    assert.doesNotMatch(read(path.join('src', file)), /mail\/screens\//, `${file} uses a Mail screenshot without MailShot`);
  }
});

test('only /mail shows native app previews, every one a real capture or a labelled pending frame', () => {
  for (const file of mailPages) {
    const shots = read(file).match(/<MailShot\b[^>]*>/g) ?? [];
    if (file !== 'src/pages/mail.astro') {
      assert.equal(shots.length, 0, file);
      continue;
    }
    // The hero capture lives in mail.astro; Collections and Spaces live inside MailOrganize.astro.
    assert.deepEqual(shots, ['<MailShot variant="hero" shots={heroShots} />']);
    const organize = read('src/components/MailOrganize.astro');
    const organizeShots = organize.match(/<MailShot\b[^>]*>/g) ?? [];
    assert.deepEqual(organizeShots, ['<MailShot shots={collectionsShot} />', '<MailShot shots={spacesShot} />']);
    for (const source of [read(file), organize]) {
      // iPhone first, with no Mac visuals for now (owner, December 4, 2026).
      assert.doesNotMatch(source, /device: 'mac'|\.\.\.MAC\b/, 'no Mac capture on /mail for now');
      for (const [, body] of source.matchAll(/\{ \.\.\.(?:MAC|IPHONE), ([^}]*)\}/g)) {
        assert.ok(/pending: '[^']{8,}'/.test(body) || (/name: '[a-z-]+'/.test(body) && /alt: '[^']{20,}'/.test(body)), body);
      }
    }
    assert.match(read(file), /const heroShots = \[\s*\{ \.\.\.IPHONE, priority: true,/);
  }
  const shot = read('src/components/MailShot.astro');
  assert.match(shot, /aria-label=\{`Screenshot to come: \$\{pending\}`\}/);
});

test('a deploy refuses /mail while a capture is still pending', () => {
  const scripts = JSON.parse(fs.readFileSync(path.join(SITE, '../package.json'), 'utf8')).scripts;
  assert.match(scripts['site:deploy'], /npm run site:build && .*node site\/scripts\/check-mail-captures\.mjs && npx wrangler pages deploy/);
  assert.match(read('scripts/check-mail-captures.mjs'), /aria-label="Screenshot to come: /);
});
