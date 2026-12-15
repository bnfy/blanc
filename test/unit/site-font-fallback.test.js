const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');

// The web fonts swap in after first paint. Without a metric-matched fallback
// the phone hero heading wrapped to two lines and then one, shifting the hero
// 46px (CLS 0.06 measured on 2026-10-05). The site's own type is Allo (Blanc
// 2.0, December 2026), falling back to Arial matched to Allo's metrics; the
// product replicas' Inter stacks name Inter's fallback.
test('every website Allo and Inter stack names its metric-matched fallback, and none names Newsreader or Blubird', () => {
  const css = read('site/src/styles/site.css');
  assert.match(css, /@font-face \{ font-family: "Inter Fallback"; src: local\("Arial"\)[^}]*size-adjust:/);
  assert.match(css, /@font-face \{ font-family: "Allo Fallback"; src: local\("Arial"\)[^}]*size-adjust: 101\.91%;/);
  assert.match(css, /@font-face \{ font-family: "Allo Text"; src: url\("\/fonts\/allo\/allo-text-latin\.woff2"\)/);
  assert.match(css, /@font-face \{ font-family: "Allo Display"; src: url\("\/fonts\/allo\/allo-display-latin\.woff2"\)[^}]*font-weight: 900;/);
  assert.match(css, /--font-site-text: "Allo Text", "Allo Fallback",/);
  assert.match(css, /--font-site-display: "Allo Display", "Allo Display Fallback",/);
  const stacks = [...css.matchAll(/(?:font-family:|font:|--[a-z-]*font[a-z-]*:)[^;]*/g)].map(match => match[0]);
  const inter = stacks.filter(stack => /\bInter\b/.test(stack) && !/Inter Fallback";/.test(stack));
  assert.ok(inter.length >= 1, 'the Inter stack was found');
  for (const stack of inter) assert.match(stack, /Inter Fallback/, stack);
  for (const file of ['site/src/styles/site.css', 'site/src/styles/mail.css', 'site/src/styles/revamp.css', 'site/src/styles/home.css']) {
    const pageStacks = [...read(file).matchAll(/(?:font-family:|font:|--[a-z-]*font[a-z-]*:)[^;}]*/g)].map(match => match[0]);
    for (const stack of pageStacks) assert.doesNotMatch(stack, /Newsreader|Blubird/, `${file}: ${stack}`);
  }
  // Both faces are committed (SIL OFL 1.1) and rebuilt byte for byte by
  // site/scripts/build-site-fonts.py from the pinned Allo 1.2.3 release.
  for (const face of ['allo-text-latin.woff2', 'allo-display-latin.woff2', 'OFL.txt']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'site/public/fonts/allo', face)), face);
  }
});

test('the page head preloads both Allo faces and loads no Blubird or Newsreader', () => {
  const layout = read('site/src/layouts/BaseLayout.astro');
  for (const face of ['allo-text-latin', 'allo-display-latin']) {
    assert.match(layout, new RegExp(`<link rel="preload" href="/fonts/allo/${face}\\.woff2" as="font" type="font/woff2" crossorigin>`), face);
  }
  assert.doesNotMatch(layout, /blubird|newsreader/i);
  assert.equal(fs.existsSync(path.join(ROOT, 'site/src/styles/blubird.css')), false);
});

// Every heading is Allo Display (Black, its one weight) at 0 tracking, and
// text is Allo Text. Product replicas draw Blanc 2.0 in the app's own Allo
// file, through --font-app. Since
// October 22, 2026 a small Display title (24px and under) may open up to
// +0.03em; never negative.
test('headings use Allo Display at weight 900 and 0 tracking, and text uses Allo Text', () => {
  const css = read('site/src/styles/site.css');
  assert.match(css, /--site-font-patron: var\(--font-brand-display\);/);
  assert.match(css, /--site-font-display: var\(--font-brand-display\);/);
  assert.match(css, /--font-brand-display: var\(--font-site-display\);/);
  assert.match(css, /--font-brand-text: var\(--font-site-text\);/);
  assert.match(css, /html, body \{[^}]*font-family: var\(--font-brand-text\);/);
  // Drawings of the app use Blanc 2.0's face, the fork's own Allo file.
  assert.match(css, /--font-app: "Blanc App Allo", var\(--font-ui\);/);
  const sheets = fs.readdirSync(path.join(ROOT, 'site/src/styles')).filter(name => name.endsWith('.css'));
  for (const name of sheets) {
    for (const [, body] of read(`site/src/styles/${name}`).matchAll(/\{([^{}]*)\}/g)) {
      if (!/var\(--site-font-(display|patron)\)|var\(--font-brand-display\)/.test(body)) continue;
      const where = `${name}: ${body.trim().slice(0, 120)}`;
      // Allo Display has one weight: a rule asks for the Black it draws.
      assert.doesNotMatch(body, /font-weight:\s*[1-8]00\b|font:\s*[1-8]00\s/, where);
      assert.doesNotMatch(body, /letter-spacing:\s*-/, where);
      const tracking = body.match(/letter-spacing:\s*([\d.]+)(em|px)?/);
      if (!tracking || Number(tracking[1]) === 0) continue;
      // Positive tracking only on small titles, and only a little.
      assert.equal(tracking[2], 'em', `${where}: positive tracking is set in em`);
      assert.ok(Number(tracking[1]) <= 0.03, `${where}: at most +0.03em`);
      const size = body.match(/font-size:\s*([\d.]+)px/);
      assert.ok(size && Number(size[1]) <= 24, `${where}: positive tracking needs a fixed font-size of 24px or less`);
    }
  }
});
