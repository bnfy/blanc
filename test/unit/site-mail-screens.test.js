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

test('iPhone previews use the current device size and the floating Create button where the rail is visible', async () => {
  // The Ghost selection replaces the rail. Mailboxes and Vacation cover it.
  const rail = new Set(['screens/iphone-inbox', 'screens/iphone-inbox-light', 'screens/iphone-spaces-light', 'stories/shelf']);
  const sources = [...rail, 'screens/iphone-party', 'screens/iphone-vacation', 'screens/iphone-mailboxes-dark',
    'screens/iphone-welcome', 'screens/iphone-welcome-dark'];
  for (const name of sources) {
    for (const [suffix, width, height] of [['', 1206, 2622], ['-640', 640, 1391]]) {
      const file = `${name}${suffix}.webp`;
      const image = sharp(path.join(SITE, 'public/mail', file));
      const info = await image.metadata();
      assert.deepEqual([info.width, info.height], [width, height], file);
      if (!rail.has(name)) continue;

      // At half the iPhone's point size the white plus is centered at (168, 404).
      // Sample the orange circle on both sides to distinguish it from the old toolbar.
      const data = await image.resize(201, 437).removeAlpha().raw().toBuffer();
      const pixel = (x) => data.subarray((404 * 201 + x) * 3, (404 * 201 + x + 1) * 3);
      assert.ok(pixel(168).every(value => value > 200), `${file} is missing the Create plus`);
      for (const x of [159, 176]) {
        const [r, g, b] = pixel(x);
        assert.ok(r > 200 && g < 150 && b < 100, `${file} is missing the Create circle`);
      }
    }
  }
});
