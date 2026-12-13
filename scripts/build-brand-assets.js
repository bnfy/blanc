#!/usr/bin/env node

const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { createIco } = require('./build-windows-icons');
const { pngsEquivalent } = require('./png-equivalence');
const { colorwaySources } = require('./app-icon-colorways');
const { iosAppIconFiles } = require('./ios-app-icons');
const { androidAppIconFiles } = require('./android-app-icons');
const { distributionAssets } = require('./brand-distribution-assets');

const ROOT = path.join(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets/blanc-mark.svg');
// The approved vector geometry and original textured gold master share the
// native 1024-point canvas. Keep the master independent of SVG renderer rounding.
const { goldVector } = require('./sunrise-geometry');
const SUNRISE_SVG = 'assets/sunrise-mark.svg';
const SUNRISE_MASTER = 'assets/sunrise-mark-4096.png';
const SUNRISE_LOCK = 'assets/sunrise-mark.lock.json';
const SUNRISE_MASTER_SIZE = 4096;
const PAGES_DIR = path.join(ROOT, 'src/renderer/pages');
// Historical artwork/export inputs only. package.json excludes these B icons
// from the app payload; Settings and the native catalog expose Sunrise only.
// Mahjong's heritage tile artwork is separate and deliberately stays shipped.
const MONOGRAM_ICON_IDS = [
  'paper', 'ink', 'graphite', 'default', 'midnight', 'cream',
  'forest', 'sage', 'ember', 'plum', 'gold',
];
const ICON_COLORS = {
  sunrise: { background: [247, 240, 229] },
  'sunrise-dark': { background: [28, 26, 22] },
  paper: { background: [255, 255, 255], mark: [14, 14, 14] },
  ink: { background: [13, 13, 13], mark: [244, 244, 244] },
  graphite: { background: [98, 98, 98], mark: [244, 244, 244] },
  default: { background: [47, 70, 57], mark: [244, 244, 241] },
  midnight: { background: [20, 24, 21], mark: [68, 96, 79] },
  cream: { background: [247, 245, 238], mark: [47, 70, 57] },
  forest: { background: [31, 37, 31], mark: [107, 144, 128] },
  sage: { background: [107, 144, 128], mark: [255, 255, 255] },
  ember: { background: [130, 76, 59], mark: [246, 237, 228] },
  plum: { background: [74, 59, 82], mark: [230, 223, 238] },
  gold: { background: [32, 27, 16], mark: [194, 165, 102] },
};
const SOURCE_WIDTH = 290.91;
const SOURCE_HEIGHT = 344;
const ICON_CANVAS = 1024;
const ICON_MARK_HEIGHT = 544;
const ICON_MARK_CENTER = { x: 535.5, y: 511.5 };
const ICON_ERASE_REGION = { left: 296, top: 226, width: 480, height: 572 };
const SQUARE_EXPORT_BOX = { left: 170, top: 170, width: 684, height: 684 };
// Centered region large enough for the full mark. The tiny favicon ends at
// the upper edge of the horizon and keeps the disc and all seven rays.
const SUNRISE_CROP = { left: 356, top: 356, width: 3384, height: 3384 };
const SUNRISE_FAVICON_CROP = { left: 356, top: 356, width: 3384, height: 2147 };
const SUNRISE_ENHANCED_FIELDS = { light: [247, 240, 229], dark: [28, 26, 22] };
// The SVG leaves a hairline (7 to 12 master px) between the disc and the top
// horizon bar. It reads as a highlight in gold, but as a crack in a flat ink
// silhouette, so ink versions fill any vertical gap this short. The next
// shortest gap in the mark, between the lowest bars, is 40px.
const SUNRISE_INK_SEAM = 16;

// Fills vertical runs of transparency no taller than `limit` that have
// opaque artwork directly above and below (RGBA raw buffer, in place).
function closeVerticalSeams(data, width, height, limit) {
  const opaque = (x, y) => data[(((y * width) + x) * 4) + 3] >= 128;
  for (let x = 0; x < width; x += 1) {
    let y = 1;
    while (y < height) {
      if (!opaque(x, y) && opaque(x, y - 1)) {
        const start = y;
        while (y < height && !opaque(x, y)) y += 1;
        if (y < height && y - start <= limit) {
          // The rows bounding the gap are only partly opaque; include them.
          for (let fill = start - 1; fill <= y; fill += 1) data[(((fill * width) + x) * 4) + 3] = 255;
        }
      }
      y += 1;
    }
  }
}
const SUNRISE_FLAT_SIZE = 680;
const SUNRISE_FLAT_POSITION = 172;

const check = process.argv.includes('--check');
const changed = [];
const stale = [];

function sourceArtwork(source) {
  const match = source.match(/<g id="Layer_1-2"[^>]*>([\s\S]*)<\/g>\s*<\/svg>\s*$/);
  if (!match) throw new Error('assets/blanc-mark.svg has an unexpected structure');
  return match[1].split('\n').map((line) => line.trimEnd()).join('\n').trim();
}

function maskedMarkSvg({ artwork, canvasWidth, canvasHeight, markHeight, centerX, centerY, color, maskId = 'blanc-mark' }) {
  const scale = markHeight / SOURCE_HEIGHT;
  const markWidth = SOURCE_WIDTH * scale;
  const translateX = centerX - (markWidth / 2);
  const translateY = centerY - (markHeight / 2);
  const cutoutArtwork = artwork.replaceAll('class="cls-1"', 'class="blanc-cutout"');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvasWidth} ${canvasHeight}">
  <defs>
    <style>.blanc-cutout { fill: #000 !important; }</style>
    <mask id="${maskId}" x="0" y="0" width="${canvasWidth}" height="${canvasHeight}" maskUnits="userSpaceOnUse" style="mask-type:luminance">
      <g fill="#fff" transform="translate(${translateX.toFixed(5)} ${translateY.toFixed(5)}) scale(${scale.toFixed(8)})">
        ${cutoutArtwork}
      </g>
    </mask>
  </defs>
  <rect width="${canvasWidth}" height="${canvasHeight}" fill="${color}" mask="url(#${maskId})" />
</svg>
`;
}

function standaloneMarkSvg(artwork) {
  const cutoutArtwork = artwork.replaceAll('class="cls-1"', 'class="blanc-cutout"');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SOURCE_WIDTH} ${SOURCE_HEIGHT}">
  <style>
    .blanc-mark { fill: #0e0e0e; }
    .blanc-cutout { fill: #000 !important; }
    @media (prefers-color-scheme: dark) { .blanc-mark { fill: #f5f5f5; } }
  </style>
  <defs>
    <mask id="blanc-mark" x="0" y="0" width="${SOURCE_WIDTH}" height="${SOURCE_HEIGHT}" maskUnits="userSpaceOnUse" style="mask-type:luminance">
      <g fill="#fff">${cutoutArtwork}</g>
    </mask>
  </defs>
  <rect class="blanc-mark" width="${SOURCE_WIDTH}" height="${SOURCE_HEIGHT}" mask="url(#blanc-mark)" />
</svg>
`;
}

function siteBrandComponent(marks) {
  // The site's in-page mark. Sunrise is raster (see buildSunriseAssets), so the
  // component paints currentColor through the silhouette's alpha — the same
  // construction the app chrome uses for blanc:// favicons — with both masks
  // embedded so nothing is fetched at runtime. `small` swaps in the rays-only
  // crop for ≤16px placements, where the water lines collapse into noise.
  return `---
const { class: className, ariaLabel, small = false } = Astro.props;
---
<span class:list={['blanc-mark', { 'blanc-mark--small': small }, className]} role={ariaLabel ? 'img' : undefined} aria-label={ariaLabel} aria-hidden={ariaLabel ? undefined : 'true'}></span>
<style>
  .blanc-mark {
    display: block;
    background: currentColor;
    -webkit-mask: url("${marks.full}") center / contain no-repeat;
    mask: url("${marks.full}") center / contain no-repeat;
  }
  .blanc-mark--small {
    -webkit-mask-image: url("${marks.small}");
    mask-image: url("${marks.small}");
  }
</style>
`;
}

async function emit(relativePath, contents) {
  const target = path.join(ROOT, relativePath);
  const next = Buffer.isBuffer(contents) ? contents : Buffer.from(contents);
  const current = await fs.readFile(target).catch(() => null);
  if (current?.equals(next)) return;
  // Platform rounding noise is not staleness: leave the committed PNG alone.
  if (current && await pngsEquivalent(current, next)) return;
  if (check) {
    stale.push(relativePath);
    return;
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, next);
  changed.push(relativePath);
}

function pixelAt(data, info, x, y) {
  const offset = ((y * info.width) + x) * info.channels;
  return Array.from(data.subarray(offset, offset + 4));
}

function distance(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function cssRgbTuple(hex) {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}

function cssRgb(color) {
  return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
}

async function buildAppIcon(relativePath, artwork, palette) {
  const source = path.join(ROOT, relativePath);
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (info.width !== ICON_CANVAS || info.height !== ICON_CANVAS || info.channels !== 4) {
    throw new Error(`${relativePath} must be a 1024px RGBA icon`);
  }
  const actualBackground = pixelAt(data, info, 512, 160).slice(0, 3);
  if (distance(actualBackground, palette.background) > 2) {
    throw new Error(`${relativePath} no longer matches its canonical background color`);
  }
  const { background, mark } = palette;
  const region = ICON_ERASE_REGION;
  const blank = await sharp({
    create: { width: region.width, height: region.height, channels: 4, background: { r: background[0], g: background[1], b: background[2], alpha: 1 } },
  }).png().toBuffer();
  const markSvg = maskedMarkSvg({
    artwork,
    canvasWidth: ICON_CANVAS,
    canvasHeight: ICON_CANVAS,
    markHeight: ICON_MARK_HEIGHT,
    centerX: ICON_MARK_CENTER.x,
    centerY: ICON_MARK_CENTER.y,
    color: cssRgb(mark),
  });
  return sharp(data, { raw: info })
    .composite([
      { input: blank, left: region.left, top: region.top },
      { input: Buffer.from(markSvg) },
    ])
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

async function buildSquareExport(icon, background) {
  const box = SQUARE_EXPORT_BOX;
  const crop = await sharp(icon).extract(box).png().toBuffer();
  return sharp({
    create: { width: ICON_CANVAS, height: ICON_CANVAS, channels: 3, background: { r: background[0], g: background[1], b: background[2] } },
  }).composite([{ input: crop, left: box.left, top: box.top }]).png({ compressionLevel: 9 }).toBuffer();
}

function sunriseTileSvg({ dark }) {
  const stops = dark
    ? [
      ['0', '#292720'],
      ['0.52', '#1c1a16'],
      ['1', '#11100e'],
    ]
    : [
      ['0', '#fffaf1'],
      ['0.52', '#f7f0e5'],
      ['1', '#eee4d5'],
    ];
  const shadowOpacity = dark ? '0.5' : '0.24';
  return Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
      <defs>
        <linearGradient id="face" x1="0" y1="0" x2="0" y2="1">
          ${stops.map(([offset, color]) => `<stop offset="${offset}" stop-color="${color}"/>`).join('')}
        </linearGradient>
        <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="15" stdDeviation="18" flood-color="#000000" flood-opacity="${shadowOpacity}"/>
        </filter>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="184" fill="url(#face)" filter="url(#shadow)"/>
    </svg>
  `);
}

const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');

async function sunriseMaster() {
  const master = await fs.readFile(path.join(ROOT, SUNRISE_MASTER));
  const material = await fs.readFile(path.join(ROOT, 'assets/sunrise-gold-material.svg'), 'utf8');
  const svg = Buffer.from(goldVector(material));
  await emit(SUNRISE_SVG, svg);
  const lock = JSON.parse(await fs.readFile(path.join(ROOT, SUNRISE_LOCK), 'utf8'));
  if (lock.svg.sha256 !== sha256(svg) || lock.master.sha256 !== sha256(master)) {
    throw new Error('The Sunrise artwork differs from the approved brand lock.');
  }
  return master;
}

async function enhancedSunrise(master, size, field) {
  return sharp(master).resize(size, size).flatten({
    background: { r: field[0], g: field[1], b: field[2] },
  }).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
}

async function buildSunriseAssets(master) {
  const { data, info } = await sharp(master)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  if (info.width !== SUNRISE_MASTER_SIZE || info.height !== SUNRISE_MASTER_SIZE || info.channels !== 4) {
    throw new Error(`${SUNRISE_MASTER} must be a ${SUNRISE_MASTER_SIZE}px RGBA image`);
  }
  const cleaned = Buffer.from(data);
  for (let pixel = 0; pixel < info.width * info.height; pixel += 1) {
    const alphaIndex = pixel * 4 + 3;
    if (cleaned[alphaIndex] < 4) cleaned[alphaIndex] = 0;
  }
  const sourceOptions = {
    raw: { width: info.width, height: info.height, channels: 4 },
  };
  const motif = await sharp(cleaned, sourceOptions)
    .extract(SUNRISE_CROP)
    .resize(SUNRISE_FLAT_SIZE, SUNRISE_FLAT_SIZE, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  // The gold artwork at master resolution, for gold placements larger than
  // the flat motif (the 1024px email signature).
  const goldMaster = await sharp(await sharp(cleaned, sourceOptions).extract(SUNRISE_CROP).png().toBuffer())
    .trim({ threshold: 8 })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  const inked = Buffer.from(cleaned);
  closeVerticalSeams(inked, info.width, info.height, SUNRISE_INK_SEAM);
  const flatMotif = (buffer, crop) => sharp(buffer, sourceOptions)
    .extract(crop)
    .resize(SUNRISE_FLAT_SIZE, SUNRISE_FLAT_SIZE, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  const inkMotif = await flatMotif(inked, SUNRISE_CROP);
  const inkFaviconMotif = await flatMotif(inked, SUNRISE_FAVICON_CROP);
  const faviconMotif = await sharp(cleaned, sourceOptions)
    .extract(SUNRISE_FAVICON_CROP)
    .resize(SUNRISE_FLAT_SIZE, SUNRISE_FLAT_SIZE, {
      fit: 'contain',
      background: { r: 0, g: 0, b: 0, alpha: 0 },
      kernel: sharp.kernel.lanczos3,
    })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  // The mark at the Icon Composer layer's size and position on a 1024 canvas.
  const nativeLayerOf = async (buffer) => {
    return sharp(buffer, sourceOptions).resize(ICON_CANVAS, ICON_CANVAS)
      .png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  };
  const nativeLayer = await nativeLayerOf(cleaned);
  const inkNativeLayer = await nativeLayerOf(inked);

  const buildFlat = (dark) => sharp({
    create: {
      width: ICON_CANVAS,
      height: ICON_CANVAS,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    },
  }).composite([
    { input: sunriseTileSvg({ dark }), left: 0, top: 0 },
    { input: motif, left: SUNRISE_FLAT_POSITION, top: SUNRISE_FLAT_POSITION },
  ]).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();

  return {
    light: await buildFlat(false),
    dark: await buildFlat(true),
    faviconMotif,
    motif,
    inkMotif,
    inkFaviconMotif,
    nativeLayer,
    inkNativeLayer,
    goldMaster,
  };
}

// Sunrise Gold: soft gold in Light, polished gold in Dark, so it reads on
// either Dock. A cream, seam-closed silhouette (glass in Icon Composer) over a
// gold tile drawn as an image layer, because Icon Composer darkens a plain
// fill by itself in Dark; the Dark tile is a second image layer it swaps in.
const SUNRISE_GOLD_CREAM = [255, 247, 230];
const SUNRISE_GOLD_TILE_SVG = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#e3bf78"/><stop offset="1" stop-color="#be8d40"/>
    </linearGradient></defs>
    <rect width="1024" height="1024" fill="url(#g)"/>
  </svg>`);
const SUNRISE_GOLD_GLOW_SVG = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs><radialGradient id="glow" cx="512" cy="482" r="310" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#383838"/><stop offset="1" stop-color="#000000"/>
    </radialGradient></defs>
    <rect width="1024" height="1024" fill="url(#glow)"/>
  </svg>`);
// Polished gold: diagonal metallic bands with one highlight sweep.
const SUNRISE_GOLD_DARK_TILE_SVG = Buffer.from(`
  <svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#3b2709"/><stop offset=".22" stop-color="#7d5a22"/>
      <stop offset=".36" stop-color="#b48d45"/><stop offset=".46" stop-color="#805c23"/>
      <stop offset=".7" stop-color="#432d0d"/><stop offset=".86" stop-color="#6a4a1b"/>
      <stop offset="1" stop-color="#241705"/>
    </linearGradient></defs>
    <rect width="1024" height="1024" fill="url(#g)"/>
  </svg>`);

// Horizontal brushed-metal grain around mid gray, from a fixed seed so every
// build draws the same streaks.
async function brushedGrain() {
  let seed = 0x5eed;
  const random = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const noise = Buffer.alloc(ICON_CANVAS * ICON_CANVAS);
  for (let i = 0; i < noise.length; i += 1) noise[i] = Math.floor(random() * 256);
  const streak = 121;
  return sharp(noise, { raw: { width: ICON_CANVAS, height: ICON_CANVAS, channels: 1 } })
    // sharp's kernels are at least 3px tall; only the middle row is set.
    .convolve({
      width: streak,
      height: 3,
      kernel: [...new Array(streak).fill(0), ...new Array(streak).fill(1), ...new Array(streak).fill(0)],
      scale: streak,
    })
    .normalise()
    .linear(0.2, 0.4 * 255)
    .toColourspace('srgb')
    .png()
    .toBuffer();
}

// A motif's alpha painted one solid color, at the motif's own size.
async function recolor(motif, color) {
  const { width, height } = await sharp(motif).metadata();
  const alpha = await sharp(motif).ensureAlpha().extractChannel(3).raw().toBuffer();
  return sharp({ create: { width, height, channels: 3, background: { r: color[0], g: color[1], b: color[2] } } })
    .joinChannel(alpha, { raw: { width, height, channels: 1 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

// The flat Dock copy: the tile clipped to the flat 824px rounded rect with the
// flat icons' drop shadow, and a soft halo under the mark standing in for the
// glass layer's shadow (dark under the light tile, a cream glow on the dark).
async function flatSunriseGold(sunrise, tile, halo) {
  const tileFace = await sharp(tile).resize(824, 824).png().toBuffer();
  const frame = Buffer.from(`
    <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="1024" height="1024" viewBox="0 0 1024 1024">
      <defs>
        <clipPath id="tile"><rect x="100" y="100" width="824" height="824" rx="184"/></clipPath>
        <filter id="shadow" x="-20%" y="-20%" width="140%" height="150%">
          <feDropShadow dx="0" dy="15" stdDeviation="18" flood-color="#000000" flood-opacity="0.24"/>
        </filter>
      </defs>
      <rect x="100" y="100" width="824" height="824" rx="184" fill="#000000" filter="url(#shadow)"/>
      <image x="100" y="100" width="824" height="824" clip-path="url(#tile)" xlink:href="${pngDataUri(tileFace)}"/>
    </svg>`);
  const pad = 20;
  const haloLayer = await sharp(await recolor(sunrise.inkMotif, halo.color))
    .linear([1, 1, 1, halo.opacity], [0, 0, 0, 0])
    .extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .blur(halo.blur)
    .png()
    .toBuffer();
  return sharp({
    create: { width: ICON_CANVAS, height: ICON_CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  }).composite([
    { input: frame, left: 0, top: 0 },
    { input: haloLayer, left: SUNRISE_FLAT_POSITION - pad, top: SUNRISE_FLAT_POSITION - pad + halo.dy },
    { input: await recolor(sunrise.inkMotif, SUNRISE_GOLD_CREAM), left: SUNRISE_FLAT_POSITION, top: SUNRISE_FLAT_POSITION },
  ]).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
}

async function buildSunriseGoldAssets(sunrise) {
  const png = { compressionLevel: 9, adaptiveFiltering: true };
  const tile = await sharp(SUNRISE_GOLD_TILE_SVG)
    .composite([{ input: SUNRISE_GOLD_GLOW_SVG, blend: 'screen' }])
    .removeAlpha()
    .png(png)
    .toBuffer();
  const darkTile = await sharp(SUNRISE_GOLD_DARK_TILE_SVG)
    .composite([{ input: await brushedGrain(), blend: 'soft-light' }])
    .removeAlpha()
    .png(png)
    .toBuffer();
  return {
    tile,
    darkTile,
    nativeMark: await recolor(sunrise.inkNativeLayer, SUNRISE_GOLD_CREAM),
    flat: await flatSunriseGold(sunrise, tile, { color: [0, 0, 0], opacity: 0.22, blur: 5, dy: 6 }),
    flatDark: await flatSunriseGold(sunrise, darkTile, { color: SUNRISE_GOLD_CREAM, opacity: 0.45, blur: 9, dy: 0 }),
  };
}

async function raster(svg, width, height = width) {
  return sharp(Buffer.from(svg), { density: 384 })
    .resize(width, height, { fit: 'fill', kernel: sharp.kernel.lanczos3 })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

// A Sunrise motif (RGBA, transparent field) as a flat ink silhouette at `size`:
// the artwork's own alpha, painted one color — exactly what a CSS mask of the
// motif produces in the app chrome.
async function silhouettePng(motif, size, color = [14, 14, 14]) {
  const tight = await sharp(motif).trim({ threshold: 8 }).png().toBuffer();
  const alpha = await sharp(tight)
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: sharp.kernel.lanczos3 })
    .ensureAlpha()
    .extractChannel(3)
    .raw()
    .toBuffer();
  return sharp({ create: { width: size, height: size, channels: 3, background: { r: color[0], g: color[1], b: color[2] } } })
    .joinChannel(alpha, { raw: { width: size, height: size, channels: 1 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

function pngDataUri(png) {
  return `data:image/png;base64,${png.toString('base64')}`;
}

async function patchStaticBrandMark(relativePath, motif, placement) {
  const source = path.join(ROOT, relativePath);
  const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const background = pixelAt(data, info, placement.sampleX, placement.sampleY);
  const blank = await sharp({
    create: {
      width: placement.erase.width,
      height: placement.erase.height,
      channels: 4,
      background: { r: background[0], g: background[1], b: background[2], alpha: background[3] / 255 },
    },
  }).png().toBuffer();
  const mark = await silhouettePng(motif, placement.height, cssRgbTuple(placement.color));
  const output = await sharp(data, { raw: info }).composite([
    { input: blank, left: placement.erase.left, top: placement.erase.top },
    {
      input: mark,
      left: placement.erase.left + Math.round((placement.erase.width - placement.height) / 2),
      top: placement.erase.top + Math.round((placement.erase.height - placement.height) / 2),
    },
  ]).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
  await emit(relativePath, output);
}

async function buildSiteAssets(sunrise) {
  const ink = [14, 14, 14];
  const marks = {
    full: pngDataUri(await silhouettePng(sunrise.inkMotif, 256, ink)),
    small: pngDataUri(await silhouettePng(sunrise.inkFaviconMotif, 128, ink)),
  };
  await emit('site/src/components/BrandMark.astro', siteBrandComponent(marks));

  // The homepage's one-shot gold-to-ink reveal uses the same crop and alpha
  // as BrandMark, so its artwork never shifts while the gold fades away.
  const heroMotif = await sharp(sunrise.motif).trim({ threshold: 8 }).png().toBuffer();
  const heroMark = await sharp(heroMotif)
    .resize(256, 256, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: sharp.kernel.lanczos3 })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  await emit('site/public/sunrise-hero-mark.png', heroMark);
  // The blocker dialog uses the original gold mark, with the same bytes and
  // brand-generation check as the canonical website asset.
  await emit('src/renderer/sunrise-hero-mark.png', heroMark);
  // The tab connector plugin's icon is the same gold mark.
  await emit('plugins/blanc-tab-import/assets/sunrise-mark.png', heroMark);

  // Email signature (owner, December 13, 2026): the gold Sunrise, as on the
  // favicon, on a transparent field with a small margin. Gold reads on light
  // and dark message backgrounds, so the older URLs (still embedded in sent
  // email) no longer carry the white edging the ink mark needed.
  const signatureAt = async (size, inner) => {
    const mark = await sharp(sunrise.goldMaster)
      .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer();
    const offset = Math.round((size - inner) / 2);
    return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([{ input: mark, left: offset, top: offset }])
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer();
  };
  await emit('site/public/blanc-signature.png', await signatureAt(48, 43));
  await emit('site/public/blanc-signature-hires.png', await signatureAt(1024, 917));
  await emit('site/public/blanc-email-signature.png', await signatureAt(96, 86));
  await emit('site/public/blanc-email-signature-48.png', await signatureAt(48, 43));

  // The Arc welcome page shows the light macOS Spectrum tile edge to edge.
  const spectrumDock = path.join(ROOT, 'chromium/blanc/branding/beta/dock/SunriseSpectrum-light.png');
  const spectrumTile = await sharp(spectrumDock).extract({ left: 100, top: 100, width: 824, height: 824 })
    .resize(520, 520).webp({ quality: 95, alphaQuality: 100, effort: 6 }).toBuffer();
  await emit('site/public/arc/sunrise-spectrum-icon.webp', spectrumTile);

  // Favicons (owner's pick, December 13, 2026): the full gold Sunrise with no
  // tile, so it sits like other sites' icons in tabs and in the Island's pinned
  // tiles in light and dark. Every size is downsampled from the artwork, never
  // redrawn. The 180px touch icon is the light Dock icon's composition, full
  // bleed: the gold mark at 80% of the width on its cream field (sampled from
  // src/renderer/pages/icon-sunrise.png), since iOS fills a transparent icon
  // with black and rounds the corners itself.
  const faviconAt = (size) => sharp(heroMotif)
    .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: sharp.kernel.lanczos3 })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  await emit('site/public/favicon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">
  <image href="${pngDataUri(heroMark)}" width="256" height="256"/>
</svg>
`);
  const faviconSizes = [16, 20, 24, 32, 40, 48, 64];
  const faviconFrames = await Promise.all(faviconSizes.map(async (size) => ({ size, png: await faviconAt(size) })));
  const frame = (size) => faviconFrames.find((item) => item.size === size).png;
  await emit('site/public/favicon-16x16.png', frame(16));
  await emit('site/public/favicon-32x32.png', frame(32));
  const touchMark = await sharp(heroMotif)
    .resize(144, 144, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();
  const touchField = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180">
  <defs><linearGradient id="field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FEF9F0"/><stop offset="1" stop-color="#EEE5D6"/></linearGradient></defs>
  <rect width="180" height="180" fill="url(#field)"/>
</svg>`);
  await emit('site/public/apple-touch-icon.png', await sharp(touchField)
    .composite([{ input: touchMark, left: 18, top: 18 }])
    .flatten({ background: '#F7F0E5' })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer());
  await emit('site/public/favicon.ico', createIco(faviconFrames));

  // Press-kit mark: white 1024 square, mark in the centered 824px box
  // (unchanged geometry). Gold since December 13, 2026, as on the favicon.
  const logoOn = async (mark) => sharp({ create: { width: 1024, height: 1024, channels: 3, background: '#ffffff' } })
    .composite([{ input: mark, left: 100, top: 100 }])
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
  await emit('site/public/logo.png', await logoOn(await sharp(sunrise.goldMaster)
    .resize(824, 824, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer()));
  // The Product Hunt thumbnail records what that launch used: the ink mark.
  await emit(
    'docs/superpowers/plans/assets/product-hunt/thumbnail-240x240.png',
    await sharp(await logoOn(await silhouettePng(sunrise.inkMotif, 824, ink)))
      .resize(240, 240, { kernel: sharp.kernel.lanczos3 }).png({ compressionLevel: 9 }).toBuffer(),
  );

  await patchStaticBrandMark('site/public/press/blanc-1.0-launch-card-v2.png', sunrise.inkMotif, {
    sampleX: 120,
    sampleY: 104,
    erase: { left: 121, top: 110, width: 62, height: 72 },
    height: 62,
    color: '#0e0e0e',
  });
  await patchStaticBrandMark('site/public/press/blanc-1.0-launch-card-v3.png', sunrise.inkMotif, {
    sampleX: 110,
    sampleY: 92,
    erase: { left: 111, top: 93, width: 36, height: 43 },
    height: 36,
    color: '#0e0e0e',
  });
}

async function main() {
  const source = await fs.readFile(SOURCE, 'utf8');
  const artwork = sourceArtwork(source);
  const master = await sunriseMaster();

  // The enhanced Sunrise icons. The light 1024px one is the static icon for
  // Windows and Linux; the 4096px ones are the media kit's masters.
  const enhanced = {};
  for (const [id, field] of Object.entries(SUNRISE_ENHANCED_FIELDS)) {
    enhanced[id] = {
      small: await enhancedSunrise(master, ICON_CANVAS, field),
      large: await enhancedSunrise(master, SUNRISE_MASTER_SIZE, field),
    };
  }
  const platformIcon = enhanced.light.small;
  await emit('assets/sunrise-app-icon.png', platformIcon);
  await emit('export/app-icons-1024-square/icon-sunrise-enhanced-1024.png', enhanced.light.small);
  await emit('export/app-icons-1024-square/icon-sunrise-dark-enhanced-1024.png', enhanced.dark.small);
  await emit('export/app-icons-1024-square/icon-sunrise-4096.png', enhanced.light.large);
  await emit('export/app-icons-1024-square/icon-sunrise-dark-4096.png', enhanced.dark.large);
  await emit('site/public/press/blanc-sunrise-mark-4096.png', enhanced.light.large);

  const builtIcons = new Map();
  for (const id of MONOGRAM_ICON_IDS) {
    const relativePath = `src/renderer/pages/icon-${id}.png`;
    const icon = await buildAppIcon(relativePath, artwork, ICON_COLORS[id]);
    builtIcons.set(id, icon);
    await emit(relativePath, icon);

    await emit(
      `export/app-icons-1024-square/icon-${id}-1024.png`,
      await buildSquareExport(icon, ICON_COLORS[id].background),
    );
  }

  const sunrise = await buildSunriseAssets(master);
  for (const [id, icon] of [
    ['sunrise', sunrise.light],
    ['sunrise-dark', sunrise.dark],
  ]) {
    builtIcons.set(id, icon);
    await emit(`src/renderer/pages/icon-${id}.png`, icon);
    await emit(
      `export/app-icons-1024-square/icon-${id}-1024.png`,
      await buildSquareExport(icon, ICON_COLORS[id].background),
    );
  }

  await emit('build/icon.png', platformIcon);
  await emit('src/renderer/pages/icon.svg', standaloneMarkSvg(artwork));
  await emit('src/renderer/pages/sunrise-favicon-mark.png', sunrise.faviconMotif);
  await emit('src/renderer/pages/sunrise-mark.png', sunrise.motif);
  await emit('site/public/demo-assets/sunrise-mark.png', sunrise.motif);

  const nativeHeight = ICON_MARK_HEIGHT * (ICON_CANVAS / 824);
  const nativeCenterX = (ICON_CANVAS / 2) + (((ICON_MARK_CENTER.x - 511.5) / 824) * ICON_CANVAS);
  await emit('build/app-icons/Icon.icon/Assets/blanc-mark.svg', maskedMarkSvg({
    artwork,
    canvasWidth: ICON_CANVAS,
    canvasHeight: ICON_CANVAS,
    markHeight: nativeHeight,
    centerX: nativeCenterX,
    centerY: ICON_CANVAS / 2,
    color: '#0e0e0e',
  }));
  await emit('build/app-icons/Icon.icon/Assets/sunrise-mark.png', sunrise.nativeLayer);

  const gold = await buildSunriseGoldAssets(sunrise);
  await emit('build/app-icons/colorways/gold-tile.png', gold.tile);
  await emit('build/app-icons/colorways/sunrise-mark-cream.png', gold.nativeMark);
  await emit('src/renderer/pages/icon-sunrise-gold.png', gold.flat);
  await emit('build/app-icons/colorways/gold-tile-dark.png', gold.darkTile);
  await emit('src/renderer/pages/icon-sunrise-gold-dark.png', gold.flatDark);

  for (const [file, source] of Object.entries(colorwaySources())) {
    await emit(file, await raster(source, ICON_CANVAS));
  }

  // The iPhone's Icon Composer packages, after the Mac layers they reuse.
  for (const [file, contents] of Object.entries(await iosAppIconFiles())) {
    await emit(file, contents);
  }

  // Blanc for Android's launcher icon, in the fork's canonical source.
  for (const [file, contents] of Object.entries(await androidAppIconFiles(master, sunrise.inkMotif))) {
    await emit(file, contents);
  }

  await buildSiteAssets(sunrise);
  await distributionAssets(emit, master, platformIcon);

  // Keep the installer's cross-architecture Sharp settings in its own process.
  execFileSync(process.execPath, [path.join(ROOT, 'chromium/linux/generate-icons.mjs'), ...(check ? ['--check'] : [])], { stdio: 'inherit' });

  if (stale.length) {
    throw new Error(`Brand assets are stale:\n  ${stale.join('\n  ')}\nRun npm run brand:build and commit the generated files.`);
  }
  if (!check) {
    console.log(changed.length ? `Updated ${changed.length} brand assets.` : 'Brand assets already current.');
  } else {
    console.log('Brand assets are current.');
  }
}

main().catch((error) => {
  console.error(error.stack || error.message || error);
  process.exitCode = 1;
});
