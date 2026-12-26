'use strict';

// Blanc 2 is the primary icon. The original Sunrise remains selectable.
// Sunrise Amber Glass is authored in Icon Composer and kept as made.
// This catalog generates the other packages.
//
// Bronze, Dawn and Gold use the Classic Icon Composer sun, ray and water masks, each a
// flat-painted glass layer that Icon Composer lights. Sunrise, Sunrise Dark,
// Spectrum and Amber reuse the Mac's documents and layers unchanged.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { createIconDocument, iconComposerColor } = require('./after-pack-app-icons');
const APP_ICON_ASSETS = require('../src/main/app-icon-assets');
const { appIcons: SCHEMA_ICONS } = require('../settings-schema/schema.json');

const ROOT = path.join(__dirname, '..');
const IOS_APP_ICON_DIR = 'ios/Blanc/Blanc/AppIcons';
const SCHEMA_LABELS = new Map(SCHEMA_ICONS.map((icon) => [icon.id, icon.label]));

// The primary icon comes first. Shared icons take their labels from the settings schema.
const IOS_APP_ICONS = Object.freeze([
  ['blanc-2', 'AppIcon', 'Blanc 2'],
  ['sunrise', 'Sunrise'],
  ['sunrise-amber-glass', 'SunriseAmberGlass', 'Sunrise Amber Glass'],
  ['sunrise-bronze', 'SunriseBronze', 'Sunrise Bronze'],
  ['sunrise-gold', 'SunriseGold'],
  ['sunrise-dawn', 'SunriseDawn', 'Sunrise Dawn'],
  ['sunrise-dark', 'SunriseDark'],
  ['sunrise-spectrum', 'SunriseSpectrum'],
  ['sunrise-amber', 'SunriseAmber'],
].map(([id, nativeName, label = SCHEMA_LABELS.get(id)]) => Object.freeze({ id, nativeName, label })));

const SHARED_PLATFORMS = { circles: ['watchOS'], squares: 'shared' };
const CANVAS = 1024;
const PNG = { compressionLevel: 9, adaptiveFiltering: true };

const { cx, cy: HORIZON } = require('./sunrise-geometry');
const SUN = { x: cx };

// Icon Composer appearance switches for image layers.
const LIGHT_ONLY = [{ appearance: 'dark', value: true }, { appearance: 'tinted', value: true }];
const DARK_ONLY = [{ value: true }, { appearance: 'dark', value: false }, { appearance: 'tinted', value: true }];
const NOT_TINTED = [{ appearance: 'tinted', value: true }];

const solid = (hex) => ({ solid: iconComposerColor(hex) });
const linear = (top, bottom) => ({
  'linear-gradient': [iconComposerColor(top), iconComposerColor(bottom)],
  orientation: { start: { x: 0.5, y: 0 }, stop: { x: 0.5, y: 1 } },
});

const svg = (defs, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${CANVAS}" height="${CANVAS}" viewBox="0 0 ${CANVAS} ${CANVAS}">`
  + `<defs>${defs}</defs>${body}</svg>`;
const stops = (list) => list.map(([offset, color, opacity = 1]) =>
  `<stop offset="${offset}" stop-color="${color}" stop-opacity="${Number(opacity.toFixed(4))}"/>`).join('');
const vertical = (id, list, y1, y2) =>
  `<linearGradient id="${id}" x1="0" y1="${y1}" x2="0" y2="${y2}" gradientUnits="userSpaceOnUse">${stops(list)}</linearGradient>`;
const FULL = (paint) => `<rect width="${CANVAS}" height="${CANVAS}" fill="${paint}"/>`;

const raster = (source) => sharp(Buffer.from(source)).png(PNG).toBuffer();

// Sky above the horizon, water below.
const sceneTile = (sky, sea) => svg(
  vertical('sky', sky, 0, HORIZON) + vertical('sea', sea, HORIZON, CANVAS),
  FULL('url(#sky)') + `<rect y="${HORIZON}" width="${CANVAS}" height="${CANVAS - HORIZON}" fill="url(#sea)"/>`,
);

// A soft light behind the sun.
const glow = (inner, outer, radius, opacity) => svg(
  `<radialGradient id="glow" cx="${SUN.x}" cy="${HORIZON - 40}" r="${radius}" gradientUnits="userSpaceOnUse">`
    + `${stops([[0, inner, opacity], [0.45, inner, opacity * 0.55], [1, outer, 0]])}</radialGradient>`,
  FULL('url(#glow)'),
);

// The sun's reflection, a tall soft oval under the horizon.
const reflection = (color, opacity) => svg(
  `<radialGradient id="reflection" cx="${SUN.x}" cy="${HORIZON + 30}" r="260" gradientUnits="userSpaceOnUse" `
    + `gradientTransform="translate(${SUN.x} ${HORIZON}) scale(0.62 1) translate(${-SUN.x} ${-HORIZON})">`
    + `${stops([[0, color, opacity], [0.55, color, opacity * 0.6], [1, color, 0]])}</radialGradient>`,
  `<ellipse cx="${SUN.x}" cy="${HORIZON + 120}" rx="230" ry="210" fill="url(#reflection)"/>`,
);

// The water lines' paint: `center` under the sun, fading to `edge`.
const waterWarmth = (center, edge) => svg(
  `<radialGradient id="warmth" cx="${SUN.x}" cy="660" r="230" gradientUnits="userSpaceOnUse" `
    + `gradientTransform="translate(${SUN.x} 660) scale(1 2.2) translate(${-SUN.x} -660)">`
    + `${stops([[0, center], [0.55, center], [1, edge]])}</radialGradient>`,
  FULL('url(#warmth)'),
);

const verticalPaint = (list, y1, y2) => svg(vertical('paint', list, y1, y2), FULL('url(#paint)'));

// Paint the exact authored layers. Keeping each alpha intact also keeps the
// bottom reflection as sharp as the top one at Home Screen sizes.
async function classicParts() {
  const dir = path.join(ROOT, 'build/app-icons/Icon.icon');
  const doc = JSON.parse(fs.readFileSync(path.join(dir, 'icon.json')));
  const parts = {};
  for (const group of doc.groups) {
    const overlays = group.layers.map(layer => ({ input: path.join(dir, 'Assets', layer['image-name']) }));
    const image = await sharp({ create: { width: CANVAS, height: CANVAS, channels: 4, background: '#00000000' } })
      .composite(overlays).png().toBuffer();
    const name = group.name === 'Horizon and reflections' ? 'water' : group.name.toLowerCase();
    parts[name] = await sharp(image).extractChannel('alpha').raw().toBuffer();
  }
  return parts;
}

// An alpha painted with one color (hex) or an SVG paint covering the canvas.
async function paint(alpha, fill) {
  // Rendered to raw RGB first: in one pipeline, removeAlpha() would also drop
  // the joined alpha, since sharp applies it last.
  const rgb = fill.startsWith('#')
    ? await sharp({ create: { width: CANVAS, height: CANVAS, channels: 3, background: fill } }).raw().toBuffer()
    : await sharp(Buffer.from(fill)).removeAlpha().raw().toBuffer();
  return sharp(rgb, { raw: { width: CANVAS, height: CANVAS, channels: 3 } })
    .joinChannel(alpha, { raw: { width: CANVAS, height: CANVAS, channels: 1 } })
    .png(PNG)
    .toBuffer();
}

const glassGroup = (layer, settings) => ({ layers: [{ glass: true, ...layer }], specular: true, ...settings });
const tileLayer = (imageName, name, hidden, extra = {}) =>
  ({ glass: false, 'image-name': imageName, name, 'hidden-specializations': hidden, ...extra });

async function dawnPackage(parts) {
  const images = {
    'water.png': await paint(parts.water, waterWarmth('#FFC98A', '#FFFFFF')),
    'sun.png': await paint(parts.sun, verticalPaint([[0, '#FFE08A'], [1, '#FF9440']], 440, HORIZON)),
    'rays.png': await paint(parts.rays, '#FFFFFF'),
    'glow.png': await raster(glow('#FFF3D8', '#FFE7C0', 330, 0.85)),
    'night.png': await raster(sceneTile(
      [[0, '#0E1530'], [0.6, '#2C2347'], [1, '#7A3E3A']],
      [[0, '#5A3238'], [1, '#0E1328']],
    )),
    'sky.png': await raster(sceneTile(
      [[0, '#7FAEDF'], [0.45, '#C3C3E2'], [0.8, '#F7C9A6'], [1, '#FFD59A']],
      [[0, '#F2B48E'], [0.5, '#9C9FC6'], [1, '#6E8CC0']],
    )),
  };
  const doc = {
    fill: linear('#A9C6E6', '#F6CDA8'),
    'fill-specializations': [{ appearance: 'dark', value: linear('#121A33', '#3B2433') }],
    groups: [
      glassGroup({ 'image-name': 'water.png', name: 'Water' }, {
        shadow: { kind: 'neutral', opacity: 0.3 },
        translucency: { enabled: true, value: 0.35 },
        'blur-material': 0.6,
        lighting: 'individual',
      }),
      glassGroup({ 'image-name': 'sun.png', name: 'Sun' }, {
        shadow: { kind: 'layer-color', opacity: 0.6 },
        translucency: { enabled: true, value: 0.2 },
      }),
      glassGroup({ 'image-name': 'rays.png', name: 'Rays' }, {
        shadow: { kind: 'neutral', opacity: 0.3 },
        translucency: { enabled: true, value: 0.35 },
      }),
      { layers: [
        tileLayer('glow.png', 'Glow', LIGHT_ONLY),
        tileLayer('night.png', 'Night', DARK_ONLY),
        tileLayer('sky.png', 'Sky', LIGHT_ONLY),
      ] },
    ],
  };
  return { doc, images };
}

async function goldPackage(parts) {
  const images = {
    'water.png': await paint(parts.water, waterWarmth('#FFFFFF', '#FBE6BC')),
    'sun.png': await paint(parts.sun, '#FFF7E4'),
    'rays.png': await paint(parts.rays, '#FFFAEE'),
    'reflection.png': await raster(reflection('#FFF1CF', 0.9)),
    'glow.png': await raster(glow('#FFF1CC', '#FFE2A0', 300, 0.55)),
    'tile.png': await raster(svg(vertical('tile', [[0, '#FBE2A6'], [0.45, '#EDBE6A'], [1, '#C98B3A']], 0, CANVAS), FULL('url(#tile)'))),
  };
  // In Dark the cream mark turns gold on a near-black fill.
  const goldGlass = (imageName, name, translucency, darkFill) => glassGroup(
    { 'image-name': imageName, name, 'fill-specializations': [{ appearance: 'dark', value: solid(darkFill) }] },
    {
      shadow: { kind: 'layer-color', opacity: 0.55 },
      translucency: { enabled: true, value: translucency },
      lighting: 'individual',
    },
  );
  const doc = {
    fill: linear('#F3CD82', '#C98B3A'),
    'fill-specializations': [{ appearance: 'dark', value: linear('#2A2218', '#14110D') }],
    groups: [
      goldGlass('water.png', 'Water', 0.45, '#E9B860'),
      goldGlass('sun.png', 'Sun', 0.35, '#F0C46E'),
      goldGlass('rays.png', 'Rays', 0.35, '#E9B860'),
      { layers: [
        tileLayer('reflection.png', 'Reflection', NOT_TINTED),
        tileLayer('glow.png', 'Glow', NOT_TINTED, { 'opacity-specializations': [{ appearance: 'dark', value: 0.35 }] }),
        tileLayer('tile.png', 'Tile', LIGHT_ONLY),
      ] },
    ],
  };
  return { doc, images };
}

// The Sunrise turned inside out (owner, 2026-11-11, option C of three): the
// cream of Sunrise's tile becomes a glass mark, and the bronze of its brushed
// sun becomes the tile, with Gold's warm glow behind the sun and its
// reflection in the water. In Dark the tile is a deep bronze-brown and the
// mark stays cream.
async function bronzePackage(parts) {
  const images = {
    'water.png': await paint(parts.water, waterWarmth('#FFFDF7', '#F3E6CC')),
    'sun.png': await paint(parts.sun, '#FBF5EA'),
    'rays.png': await paint(parts.rays, '#F7F0E5'),
    'reflection.png': await raster(reflection('#FFE9C4', 0.55)),
    'glow.png': await raster(glow('#FFE2B0', '#E8B470', 300, 0.45)),
    'tile.png': await raster(svg(vertical('tile', [[0, '#C68E4C'], [0.55, '#8F5A26'], [1, '#4E3012']], 0, CANVAS), FULL('url(#tile)'))),
  };
  const creamGlass = (imageName, name, translucency) => glassGroup({ 'image-name': imageName, name }, {
    shadow: { kind: 'layer-color', opacity: 0.5 },
    translucency: { enabled: true, value: translucency },
    lighting: 'individual',
  });
  const doc = {
    fill: linear('#C68E4C', '#4E3012'),
    'fill-specializations': [{ appearance: 'dark', value: linear('#3A2616', '#160F09') }],
    groups: [
      creamGlass('water.png', 'Water', 0.35),
      creamGlass('sun.png', 'Sun', 0.25),
      creamGlass('rays.png', 'Rays', 0.25),
      { layers: [
        tileLayer('reflection.png', 'Reflection', NOT_TINTED),
        tileLayer('glow.png', 'Glow', NOT_TINTED, { 'opacity-specializations': [{ appearance: 'dark', value: 0.3 }] }),
        tileLayer('tile.png', 'Tile', LIGHT_ONLY),
      ] },
    ],
  };
  return { doc, images };
}

// A Mac icon as an iPhone package: its own document and layers, unchanged
// but for the platforms it declares.
function macPackage(definition) {
  const imageDir = definition.imageDir ?? 'build/app-icons/Icon.icon/Assets';
  const names = [
    definition.imageName ?? 'sunrise-mark.png',
    ...(definition.extraLayers ?? []).map((extra) => extra.imageName),
    definition.rimImageName,
    definition.darkRimImageName,
    definition.tileImageName,
    definition.darkTileImageName,
  ].filter(Boolean);
  const images = Object.fromEntries(names.map((name) => [name, fs.readFileSync(path.join(ROOT, imageDir, name))]));
  return { doc: createIconDocument(definition), images };
}

// Every package but the authored Amber Glass, which is retained verbatim.
async function iosAppIconFiles() {
  const parts = await classicParts();
  // Match the desktop Blanc2 stack in chromium/blanc/branding/beta/build-catalog.mjs.
  const mark = await sharp(path.join(ROOT, 'chromium/blanc/island/icons/blanc-2.svg'))
    .resize(864, 864).extend({ top: 80, bottom: 80, left: 80, right: 80, background: '#00000000' })
    .png(PNG).toBuffer();
  const packages = {
    AppIcon: {
      doc: createIconDocument({
        background: '#2F271F', darkBackground: '#1D1814',
        imageName: 'blanc-2.png', layerName: 'Blanc 2', glass: true, specular: true,
      }),
      images: { 'blanc-2.png': mark },
    },
    Sunrise: macPackage(APP_ICON_ASSETS.sunrise),
    SunriseBronze: await bronzePackage(parts),
    SunriseGold: await goldPackage(parts),
    SunriseDawn: await dawnPackage(parts),
    SunriseDark: macPackage(APP_ICON_ASSETS['sunrise-dark']),
    SunriseSpectrum: macPackage(APP_ICON_ASSETS['sunrise-spectrum']),
    SunriseAmber: macPackage(APP_ICON_ASSETS['sunrise-amber']),
  };
  const files = {};
  for (const [nativeName, { doc, images }] of Object.entries(packages)) {
    const dir = `${IOS_APP_ICON_DIR}/${nativeName}.icon`;
    files[`${dir}/icon.json`] = `${JSON.stringify({ ...doc, 'supported-platforms': SHARED_PLATFORMS }, null, 2)}\n`;
    for (const [name, bytes] of Object.entries(images)) files[`${dir}/Assets/${name}`] = bytes;
  }
  return files;
}

/**
 * sha256 over a package's files: sorted relative paths, each with its bytes.
 * Dotfiles (Finder's .DS_Store) are skipped.
 */
function packageDigest(packageDir) {
  const hash = crypto.createHash('sha256');
  const files = fs.readdirSync(packageDir, { recursive: true })
    .map((name) => name.split(path.sep).join('/'))
    .filter((name) => !name.split('/').some((part) => part.startsWith('.')))
    .filter((name) => fs.statSync(path.join(packageDir, name)).isFile())
    .sort();
  for (const name of files) hash.update(`${name}\0`).update(fs.readFileSync(path.join(packageDir, name)));
  return hash.digest('hex');
}

module.exports = { IOS_APP_ICONS, IOS_APP_ICON_DIR, iosAppIconFiles, packageDigest };
