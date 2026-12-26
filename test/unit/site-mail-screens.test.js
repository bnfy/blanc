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
const sharp = require('sharp');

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
    // One capture per chapter or mode, in reading order.
    assert.deepEqual(shots, ['<MailShot shots={[shot]} />', '<MailShot shots={[shot]} />']);
    const rows = read(file).split('\n').filter(line => line.trim().startsWith('shot: {'));
    assert.deepEqual(rows.map(row => /device: '(mac|iphone)'/.exec(row)?.[1]), ['mac', 'iphone', 'iphone', 'iphone', 'iphone']);
    assert.deepEqual(rows.map(row => /name: '([a-z-]+)'/.exec(row)?.[1]),
      ['mac-hero-light', 'iphone-spaces-light', 'shelf', 'iphone-party', 'iphone-vacation']);
    for (const body of rows) {
      assert.ok(/pending: '[^']{8,}'/.test(body) || (/name: '[a-z-]+'/.test(body) && /alt: '[^']{20,}'/.test(body)), body);
    }
  }
  const shot = read('src/components/MailShot.astro');
  assert.match(shot, /aria-label=\{`Screenshot to come: \$\{pending\}`\}/);
});

test('a deploy refuses /mail while a capture is still pending', () => {
  const scripts = JSON.parse(fs.readFileSync(path.join(SITE, '../package.json'), 'utf8')).scripts;
  assert.match(scripts['site:deploy'], /npm run site:build && .*node site\/scripts\/check-mail-captures\.mjs && npx wrangler pages deploy/);
  assert.match(read('scripts/check-mail-captures.mjs'), /aria-label="Screenshot to come: /);
});

test('the iPhone inbox, Spaces, Stories and Ghost previews use the full-width Ink tab bar', async () => {
  // The welcome screen has no tabs. Mailboxes and Vacation cover them with a sheet.
  const screens = ['iphone-inbox', 'iphone-inbox-light', 'iphone-spaces-light', 'iphone-party'];
  const files = screens.flatMap(name => [`screens/${name}.webp`, `screens/${name}-640.webp`]);
  for (const file of [...files, 'stories/shelf.webp']) {
    const data = await sharp(path.join(SITE, 'public/mail', file))
      .resize(90, 180, { fit: 'fill' }).removeAlpha().raw().toBuffer();
    // Sample both outer edges and the spaces between the three tab labels.
    for (const x of [1, 30, 60, 88]) {
      const pixel = (174 * 90 + x) * 3;
      assert.ok(data.subarray(pixel, pixel + 3).every(value => Math.abs(value - 15) < 6), file);
    }
  }
});
