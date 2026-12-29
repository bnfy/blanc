const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { FileMatcher } = require('app-builder-lib/out/fileMatcher');

const ROOT = path.resolve(__dirname, '..', '..');
const NEW_GEOMETRY = 'M232.18,150.8';
const OLD_GEOMETRY = 'M153.05,123.49';
const ICON_IDS = ['sunrise', 'sunrise-dark', 'paper', 'ink'];

function source(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), 'utf8');
}

test('packaged UI excludes retired B app icons and keeps Sunrise and Mahjong tiles', () => {
  const pkg = JSON.parse(source('package.json'));
  const filter = new FileMatcher(ROOT, '/unused', (value) => value, pkg.build.files).createFilter();
  const pages = path.join(ROOT, 'src/renderer/pages');
  const icons = fs.readdirSync(pages).filter((name) => /^icon-.*\.png$/.test(name));
  for (const name of ['icon.svg', ...icons]) {
    const file = path.join(pages, name);
    const current = [
      'icon-sunrise.png', 'icon-sunrise-dark.png', 'icon-sunrise-gold.png', 'icon-sunrise-gold-dark.png',
      'icon-sunrise-spectrum.png', 'icon-sunrise-spectrum-dark.png', 'icon-sunrise-amber.png', 'icon-sunrise-amber-dark.png',
    ].includes(name);
    assert.equal(filter(file, fs.statSync(file)), current, `${name}: shipped only for current Sunrise variants`);
  }
  for (const name of fs.readdirSync(pages).filter((name) => name.startsWith('mahjong-'))) {
    const file = path.join(pages, name);
    assert.equal(filter(file, fs.statSync(file)), true, `${name}: heritage tile artwork remains packaged`);
  }
});

test('UI code does not reference retired monogram assets or embed their geometry', () => {
  const renderer = path.join(ROOT, 'src/renderer');
  const retired = /(?:icon-(?:paper|ink|graphite|default|midnight|cream|forest|sage|ember|plum|gold)\.png|icon\.svg|ob-blanc-mark|M232\.18,150\.8|M153\.05,123\.49)/;
  for (const file of fs.readdirSync(renderer, { recursive: true }).filter((name) => /\.(?:html|css|js)$/.test(name))) {
    assert.doesNotMatch(fs.readFileSync(path.join(renderer, file), 'utf8'), retired, file);
  }
});

async function boundsOf(input, predicate) {
  const { data, info } = await sharp(input).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const bounds = { minX: info.width, minY: info.height, maxX: -1, maxY: -1 };
  for (let y = 0; y < info.height; y += 1) {
    for (let x = 0; x < info.width; x += 1) {
      const offset = ((y * info.width) + x) * info.channels;
      const [r, g, b, a] = data.subarray(offset, offset + 4);
      if (!predicate(r, g, b, a)) continue;
      bounds.minX = Math.min(bounds.minX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
  }
  return {
    ...bounds,
    width: bounds.maxX - bounds.minX + 1,
    height: bounds.maxY - bounds.minY + 1,
  };
}

test('the supplied B mark remains available as heritage source artwork', () => {
  const canonical = source('assets/blanc-mark.svg');
  assert.match(canonical, /viewBox="0 0 290\.91 344"/);
  assert.match(canonical, new RegExp(NEW_GEOMETRY.replace('.', '\\.')));
  assert.match(canonical, /class="cls-1"/, 'source preserves the supplied distressed highlights');

  const pkg = JSON.parse(source('package.json'));
  assert.equal(pkg.scripts['brand:build'], 'node scripts/build-brand-assets.js');
  assert.equal(pkg.scripts['brand:check'], 'node scripts/build-brand-assets.js --check');
  assert.match(pkg.scripts['substrate:check'], /brand:check/);
  assert.match(source('.github/workflows/parity-guards.yml'), /\n  substrate:[\s\S]*?run: npm ci[\s\S]*?run: npm run brand:check\n/,
    'CI runs the brand check after installing sharp');
});

test('archived monogram vectors preserve their supplied geometry as transparent cutouts', () => {
  const generated = [
    'src/renderer/pages/icon.svg',
    'build/app-icons/Icon.icon/Assets/blanc-mark.svg',
  ];
  for (const relativePath of generated) {
    const text = source(relativePath);
    assert.match(text, new RegExp(NEW_GEOMETRY.replace('.', '\\.')), `${relativePath} has the new mark`);
    assert.doesNotMatch(text, new RegExp(OLD_GEOMETRY.replace('.', '\\.')), `${relativePath} drops the old mark`);
    assert.match(text, /mask/, `${relativePath} keeps distress as negative space`);
    assert.match(text, /blanc-cutout/, `${relativePath} identifies the supplied white cutouts`);
  }

  const onboarding = source('src/renderer/pages/newtab.html');
  assert.doesNotMatch(onboarding, /ob-blanc-mark|icon\.svg/);
  assert.equal((onboarding.match(/srcset="icon-sunrise-dark\.png"/g) ?? []).length, 2);
  assert.equal((onboarding.match(/src="icon-sunrise\.png"/g) ?? []).length, 2);
  assert.doesNotMatch(onboarding, new RegExp(OLD_GEOMETRY.replace('.', '\\.')));
});

test('current and archived icon artwork retain their canonical identity sources', async () => {
  for (const id of ICON_IDS) {
    assert.equal(fs.existsSync(path.join(ROOT, `src/renderer/pages/icon-${id}.png`)), true, id);
    assert.equal(fs.existsSync(path.join(ROOT, `export/app-icons-1024-square/icon-${id}-1024.png`)), true, `${id} export`);
  }

  const paper = path.join(ROOT, 'src/renderer/pages/icon-paper.png');
  const mark = await boundsOf(paper, (r, g, b, a) => a > 24 && ((r + g + b) / 3) < 128);
  assert.ok(mark.width >= 455 && mark.width <= 465, `Paper mark width is ${mark.width}px`);
  assert.ok(mark.height >= 540 && mark.height <= 548, `Paper mark height is ${mark.height}px`);

  const platformSource = fs.readFileSync(path.join(ROOT, 'assets/sunrise-app-icon.png'));
  const platformIcon = fs.readFileSync(path.join(ROOT, 'build/icon.png'));
  assert.deepEqual(platformIcon, platformSource);
  // The iPhone icon is the Icon Composer package (ios-app-icons.test.js); the
  // flat asset-catalog icon it replaced must not come back beside it.
  assert.equal(fs.existsSync(path.join(ROOT, 'ios/Blanc/Blanc/Assets.xcassets/AppIcon.appiconset')), false);
  assert.equal(fs.existsSync(path.join(ROOT, 'ios/Blanc/Blanc/AppIcons/AppIcon.icon/icon.json')), true);
  assert.ok(fs.statSync(path.join(ROOT, 'build/windows-icons/icon-sunrise.ico')).size > 10_000);
});

test('internal pages use Sunrise artwork instead of the retired B favicon', () => {
  const pages = [
    'bookmarks', 'downloads', 'error', 'history',
    'mahjong', 'newtab', 'settings', 'shortcuts', 'tab-handoff', 'tab-import',
  ];
  for (const page of pages) {
    const html = source(`src/renderer/pages/${page}.html`);
    assert.match(html, /<link rel="icon" type="image\/png" href="icon-sunrise\.png" \/>/, page);
    assert.doesNotMatch(html, /<link rel="icon"[^>]*href="icon\.svg"/, page);
  }

  const chromeStyles = source('src/renderer/styles.css');
  assert.match(chromeStyles, /\.favicon\.internal\s*\{[^}]*mask:\s*url\("pages\/sunrise-favicon-mark\.png"\)/);
  assert.doesNotMatch(chromeStyles, /\.favicon\.internal\s*\{[^}]*url\("pages\/icon\.svg"\)/);
  assert.match(chromeStyles, /#islandPill #pillFavicon\.internal\s*\{[^}]*display:\s*none/);
  assert.match(chromeStyles, /#islandPill \.dot-peek\.internal::after\s*\{[^}]*display:\s*none/);
});

test('the tiny monochrome Sunrise omits every water line beneath the sun', async () => {
  const file = path.join(ROOT, 'src/renderer/pages/sunrise-favicon-mark.png');
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let widestOpaqueRun = 0;
  for (let y = 0; y < info.height; y += 1) {
    let run = 0;
    for (let x = 0; x < info.width; x += 1) {
      const alpha = data[((y * info.width) + x) * info.channels + 3];
      run = alpha > 24 ? run + 1 : 0;
      widestOpaqueRun = Math.max(widestOpaqueRun, run);
    }
  }
  assert.equal(info.width, 680);
  assert.equal(info.height, 680);
  assert.ok(widestOpaqueRun < 450, `unexpected horizontal water line spans ${widestOpaqueRun}px`);
});

test('website identity, OpenGraph, press, and retained social outputs are all covered', () => {
  for (const relativePath of [
    'site/public/logo.png',
    'site/public/favicon.ico',
    'site/public/favicon-16x16.png',
    'site/public/favicon-32x32.png',
    'site/public/apple-touch-icon.png',
    'site/public/og-image.png',
    'site/public/feature-island.png',
    'site/public/feature-ad-blocking.png',
    'site/public/feature-command-palette.png',
    'site/public/feature-private-tabs.png',
    'site/public/feature-tab-groups.png',
    'site/public/press/blanc-press-card.png',
    'site/public/press/blanc-1.0-launch-card-v2.png',
    'site/public/press/blanc-1.0-launch-card-v3.png',
    'docs/superpowers/plans/assets/product-hunt/thumbnail-240x240.png',
    'marketing/article-assets/ai-clean-browser/ai-clean-workspace-header-5x2.jpg',
    'marketing/article-assets/ai-clean-browser/ai-clean-workspace-cover-3x2.jpg',
    'marketing/article-assets/ai-clean-browser/tabs-are-unfinished-context.jpg',
    'marketing/article-assets/ai-clean-browser/expanded-source.jpeg',
    'marketing/article-assets/ai-clean-browser/resting-clean-source.jpeg',
    'marketing/article-assets/ai-clean-browser/resting-source.jpeg',
    'marketing/social/quiet-tabs-carousel/quiet-tabs-carousel-4-1080x1350.png',
    'marketing/social/quiet-tabs-carousel/quiet-tabs-vertical-1080x1920.mp4',
    'marketing/social/tab-count-confession/tab-count-confession-motion-4.png',
    'marketing/social/tab-count-confession/tab-count-confession-tiktok-8.png',
  ]) {
    assert.ok(fs.statSync(path.join(ROOT, relativePath)).size > 0, relativePath);
  }

  const ogRenderer = source('site/scripts/render-og-cards.mjs');
  const pressRenderer = source('site/scripts/render-press-card.mjs');
  // Full-colour social art uses the original gold Sunrise artwork (docs/brand-usage.md).
  assert.match(ogRenderer, /path\.join\(PUBLIC_ROOT, 'sunrise-hero-mark\.png'\)/);
  assert.match(pressRenderer, /path\.join\(SITE_ROOT, 'public\/favicon\.svg'\)/);
  assert.match(source('marketing/article-assets/ai-clean-browser/compose.py'), /src\/renderer\/pages\/icon-ink\.png/);
  assert.match(source('marketing/social/quiet-tabs-carousel/render.js'), /site\/public\/logo\.png/);
  assert.match(source('marketing/social/tab-count-confession/render.js'), /site\/public\/logo\.png/);
});

async function regionBounds(relativePath, region, predicate) {
  const buffer = await sharp(path.join(ROOT, relativePath)).extract(region).png().toBuffer();
  return boundsOf(buffer, predicate);
}

const isInk = (r, g, b, a) => a > 24 && ((r + g + b) / 3) < 128;

test('Media uses Sunrise 2 and no page paints the retired ink Sunrise', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'site/src/components/BrandMark.astro')), false, 'the ink BrandMark component is gone');
  const media = source('site/src/pages/media.astro');
  assert.match(media, /<img class="media-index-mark" src="\/blanc-2\/sunrise-2\.svg"/);
  const files = [];
  (function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) walk(full);
      else if (/\.(astro|css|js|mjs)$/.test(name)) files.push(full);
    }
  })(path.join(ROOT, 'site/src'));
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(text, /BrandMark|blanc-mark--small/, path.relative(ROOT, file));
  }
});

test('the Blanc 1 archive retains the original gold favicon without a tile', async () => {
  const favicon = source('site/public/favicon.svg');
  assert.doesNotMatch(favicon, /<rect/, 'no tile behind the mark');
  const embedded = favicon.match(/<image [^>]*href="data:image\/png;base64,([^"]+)"/);
  assert.ok(embedded, 'embeds the raster artwork');
  assert.ok(Buffer.from(embedded[1], 'base64').equals(fs.readFileSync(path.join(ROOT, 'site/public/sunrise-hero-mark.png'))),
    'embeds the same gold mark as sunrise-hero-mark.png');
  assert.doesNotMatch(favicon, new RegExp(NEW_GEOMETRY.replace('.', '\\.')), 'drops the retired B');

  const ico = fs.readFileSync(path.join(ROOT, 'site/public/favicon.ico'));
  const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + i * 16] || 256);
  assert.deepEqual(sizes, [16, 20, 24, 32, 40, 48, 64], 'carries a frame for each tab and tile size');
  for (const file of ['favicon-16x16.png', 'favicon-32x32.png']) {
    const { data, info } = await sharp(path.join(ROOT, 'site/public', file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(data[3], 0, `${file} has a transparent corner, not a tile`);
    let gold = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200 && data[i] > data[i + 2] + 40) gold += 1;
    assert.ok(gold > info.width, `${file} draws the gold mark`);
  }
});

test('logo.png keeps the press-kit geometry with the gold Sunrise mark', async () => {
  const file = path.join(ROOT, 'site/public/logo.png');
  const mark = await boundsOf(file, (r, g, b, a) => a > 24 && Math.min(r, g, b) < 230);
  assert.ok(mark.height >= 756 && mark.height <= 764, `mark height is ${mark.height}px (approved aspect ratio at the 824px width)`);
  assert.ok(mark.width >= 780, `Sunrise is near-square; the B was ~697px wide, got ${mark.width}px`);
  // Gold since December 13, 2026, as on the favicon: most of the mark is gold.
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  let marked = 0;
  let gold = 0;
  for (let i = 0; i < data.length; i += info.channels) {
    if (Math.min(data[i], data[i + 1], data[i + 2]) >= 230) continue;
    marked += 1;
    if (data[i] - data[i + 2] > 70) gold += 1;
  }
  assert.ok(gold > marked / 2, `logo.png draws the gold mark (${gold} of ${marked})`);
});

test('the launch cards carry the square Sunrise mark at the old placements', async () => {
  const v2 = await regionBounds('site/public/press/blanc-1.0-launch-card-v2.png', { left: 121, top: 110, width: 62, height: 72 }, isInk);
  assert.ok(v2.height >= 56 && v2.height <= 58, `v2 mark height ${v2.height}px`);
  assert.ok(v2.width >= 58, `v2 mark is near-square, got ${v2.width}px wide`);
  const v3 = await regionBounds('site/public/press/blanc-1.0-launch-card-v3.png', { left: 111, top: 93, width: 36, height: 43 }, isInk);
  assert.ok(v3.height >= 32 && v3.height <= 34, `v3 mark height ${v3.height}px`);
  assert.ok(v3.width >= 33, `v3 mark is near-square, got ${v3.width}px wide`);
});

test('the site lockups draw the Blanc 2.0 masters at their own geometry', () => {
  const css = source('site/src/styles/revamp.css') + source('site/src/styles/media.css');
  assert.match(css, /\.media-index-mark \{ display: block; width: 18px; height: 18px;/);
  for (const [, body] of css.matchAll(/\.media-index-mark \{([^}]*)\}/g)) {
    assert.equal(body.match(/width: (\d+)px/)?.[1], body.match(/height: (\d+)px/)?.[1], `.media-index-mark is square, got ${body.trim()}`);
  }
  // BlancLockup.astro places the Sunrise and the H4 lettering exactly as the
  // horizontal (H3) and stacked (S2) masters do (docs/design-system/wordmark/).
  const lockup = source('site/src/components/BlancLockup.astro');
  for (const [layout, file] of [['horizontal', 'horizontal'], ['stacked', 'stacked']]) {
    const master = source(`docs/design-system/wordmark/blanc-wordmark-${file}-light.svg`);
    const [, w, h] = master.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    const image = master.match(/<image x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)"/);
    const word = master.match(/<g[^>]*transform="translate\(([\d.]+) ([\d.]+)\)"/);
    const row = lockup.match(new RegExp(`${layout}: \\{ width: ([\\d.]+), height: ([\\d.]+), sunrise: \\[([-\\d., ]+)\\], word: \\[([\\d., ]+)\\] \\}`));
    assert.ok(row, `${layout} geometry`);
    assert.equal(Number(row[1]), Number(w), `${layout} width`);
    assert.equal(Number(row[2]), Number(h), `${layout} height`);
    assert.deepEqual(row[3].split(',').map(Number), [Number(image[1]), Number(image[2]), Number(image[3])], `${layout} Sunrise`);
    assert.deepEqual(row[4].split(',').map(Number), [Number(word[1]), Number(word[2])], `${layout} lettering`);
  }
  // The masthead's small lockup and the footer's larger one; the footer's
  // ink turns Blanc White on the homepage's dark footer.
  assert.match(source('site/src/components/Header.astro'), /<BlancLockup class="site-lockup site-lockup--small" \/>/);
  assert.match(source('site/src/components/Footer.astro'), /<BlancLockup class="site-lockup site-lockup--display" \/>/);
  assert.match(css, /\.website-footer--dark \.site-lockup \{\s*color: var\(--site-wordmark-white\);\s*\}/);
});

test('the demo island hides the favicon slot on internal pages like the shipped app', () => {
  // The resting-Island figures draw the app's own pill, so they take the
  // app's rule for that slot and mark an internal page's favicon with it.
  const art = source('site/src/lib/native-island-art.mjs');
  assert.match(art, /'#islandPill #pillFavicon\.internal'/);
  assert.match(art, /class="favicon internal"/);
  assert.match(source('src/renderer/styles.css'), /#islandPill #pillFavicon\.internal \{\s*display: none;/);
});

test('the touch icon is the light Dock icon, full bleed: the gold mark on its cream field', async () => {
  const { data, info } = await sharp(path.join(ROOT, 'site/public/apple-touch-icon.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 180);
  const at = (x, y) => data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4);
  for (const [x, y] of [[0, 0], [179, 0], [0, 179], [179, 179]]) {
    const [r, g, b, a] = at(x, y);
    assert.equal(a, 255, 'opaque corner: iOS fills a transparent icon with black');
    assert.ok(r > 230 && g > 220 && b > 205 && r - b < 30, `cream corner at ${x},${y}: ${r},${g},${b}`);
  }
  let gold = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] - data[i + 2] > 70) gold += 1;
  assert.ok(gold > 2000, 'draws the gold mark');
});

test('the email signature images are the gold Sunrise on a transparent field', async () => {
  for (const [file, size] of [
    ['blanc-signature.png', 48],
    ['blanc-signature-hires.png', 1024],
    ['blanc-email-signature.png', 96],
    ['blanc-email-signature-48.png', 48],
  ]) {
    const { data, info } = await sharp(path.join(ROOT, 'site/public', file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.equal(info.width, size, file);
    assert.equal(data[3], 0, `${file} has a transparent margin`);
    let opaque = 0;
    let gold = 0;
    let white = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      opaque += 1;
      if (data[i] - data[i + 2] > 70) gold += 1;
      if (data[i] > 245 && data[i + 1] > 245 && data[i + 2] > 245) white += 1;
    }
    assert.ok(gold > opaque / 2, `${file} draws the gold mark`);
    // The ink versions had a white outline; the gold's own highlights are a sliver.
    assert.ok(white < opaque * 0.02, `${file} carries no white edging (${white} of ${opaque})`);
  }
});

test('the site icon links carry a version query so cached favicons refetch after a mark change', () => {
  const layout = source('site/src/layouts/BaseLayout.astro');
  const browser = source('site/src/components/BrowserIcons.astro');
  for (const entry of ['site/src/layouts/BaseLayout.astro', 'site/src/pages/index.astro', 'site/src/pages/pair.astro']) {
    assert.match(source(entry), /<BrowserIcons\s*\/>/, entry);
  }
  for (const file of ['favicon.ico', 'favicon.svg', 'favicon-32x32.png', 'favicon-16x16.png', 'apple-touch-icon.png']) {
    assert.ok(browser.includes('href="/' + file + '?v=sunrise-2"'), file + ' uses Sunrise 2');
    assert.ok(layout.includes('href="/blanc-1/' + file + '?v=sunrise-gold"'), file + ' keeps the archived Sunrise');
  }
  assert.doesNotMatch(browser + layout, /href="\/(?:blanc-1\/)?(?:favicon[^"?]*|apple-touch-icon\.png)"/, 'no unversioned icon link remains');
});

test('brand checks treat one-level platform rounding as current but catch real pixel changes', async () => {
  const { pngsEquivalent } = require('../../scripts/png-equivalence');
  const png = (pixels, width = 2) => sharp(Buffer.from(pixels), {
    raw: { width, height: pixels.length / (width * 4), channels: 4 },
  }).png().toBuffer();
  const base = await png([247, 240, 229, 255, 14, 14, 14, 255]);

  assert.equal(await pngsEquivalent(base, await png([248, 239, 229, 255, 14, 14, 15, 255])), true,
    'one level of macOS/Linux rasterizer rounding is not staleness');
  assert.equal(await pngsEquivalent(base, await png([249, 240, 229, 255, 14, 14, 14, 255])), false,
    'a two-level colour change is a real change');
  assert.equal(await pngsEquivalent(base, await png([247, 240, 229, 255, 14, 14, 14, 254])), true,
    'alpha rounding gets the same one-level allowance');
  assert.equal(await pngsEquivalent(await png([255, 0, 0, 1, 14, 14, 14, 255]), await png([0, 0, 0, 1, 14, 14, 14, 255])), true,
    'a nearly clear pixel whose stored colour swings with premultiplied rounding draws the same');
  assert.equal(await pngsEquivalent(await png([255, 0, 0, 128, 14, 14, 14, 255]), await png([0, 0, 0, 128, 14, 14, 14, 255])), false,
    'a visible translucent colour change is a real change');
  assert.equal(await pngsEquivalent(base, await png([247, 240, 229, 128, 14, 14, 14, 255])), false,
    'an opacity change is a real change');
  assert.equal(await pngsEquivalent(base, await png([247, 240, 229, 255], 1)), false,
    'different dimensions never match');
  assert.equal(await pngsEquivalent(Buffer.from('<svg/>'), Buffer.from('<svg/>')), false,
    'non-PNG outputs keep the exact byte comparison');
});
