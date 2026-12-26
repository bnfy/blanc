'use strict';

// Blanc 2 launcher assets. The adaptive foreground and themed silhouette
// share one mask, and older launchers get the same composition pre-cropped.
// Files carry the names Chromium's own icons use (chrome/android/java/
// res_chromium_base), so patch 0101 only points chrome_base_module_resources
// at these and sets the adaptive icons' layers (res_base/drawable/ic_launcher*).

const sharp = require('sharp');

const ANDROID_RES_DIR = 'chromium/blanc/android/res';
// The Island's own resources (chromium/blanc/android/BUILD.gn: island_view_resources).
const ISLAND_RES_DIR = 'chromium/blanc/android/island/res';
const DENSITIES = Object.freeze([['mdpi', 1], ['hdpi', 1.5], ['xhdpi', 2], ['xxhdpi', 3], ['xxxhdpi', 4]]);
// Adaptive layers are 108dp; launchers mask them to any shape inside the
// central 72dp, and only a 66dp circle is guaranteed visible.
const ADAPTIVE_DP = 108;
const SAFE_ZONE_DP = 66;
const LEGACY_DP = 48;
const BLANC_TWO = require.resolve('../chromium/blanc/island/icons/blanc-2.svg');
const ISLAND_MARK_DP = 22;
// Leave clearance around the diagonal brush strokes inside the circular mask.
const MARK_DP = SAFE_ZONE_DP * 0.80;
const LEGACY_CORNER_SHARE = 0.18;
const FIELD = '#2F271F';
const INK = { r: 14, g: 14, b: 14 };
const PNG = { compressionLevel: 9, adaptiveFiltering: true };

const px = (dp, scale) => Math.round(dp * scale);

// Rasterize at the target size so the rays stay sharp even at mdpi.
async function foreground(size, tint) {
  const w = Math.round(size * MARK_DP / ADAPTIVE_DP);
  let layer = sharp(BLANC_TWO).resize(w, w);
  if (tint) {
    const alpha = await layer.ensureAlpha().extractChannel(3).png().toBuffer();
    layer = sharp({ create: { width: w, height: w, channels: 3, background: tint } }).joinChannel(alpha);
  }
  return sharp({ create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: await layer.png().toBuffer(), left: Math.round((size - w) / 2), top: Math.round((size - w) / 2) }])
    .png(PNG)
    .toBuffer();
}

// The legacy icon: the adaptive composition's visible 72dp, rounded.
async function legacy(size) {
  const canvas = Math.round(size * (ADAPTIVE_DP / 72));
  const inset = Math.round((canvas - size) / 2);
  const layer = await foreground(canvas);
  const radius = Math.round(size * LEGACY_CORNER_SHARE);
  const shape = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${radius}" fill="#fff"/></svg>`);
  const visible = await sharp(layer).extract({ left: inset, top: inset, width: size, height: size }).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: FIELD } })
    .composite([{ input: visible }, { input: shape, blend: 'dest-in' }])
    .png(PNG)
    .toBuffer();
}

// The adaptive background: the field, edge to edge.
const background = (size) => sharp({ create: { width: size, height: size, channels: 3, background: FIELD } }).png(PNG).toBuffer();

// Rasterize the shared version mark at each Android density.
async function islandMark(size) {
  const fitted = await sharp(BLANC_TWO).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 }, kernel: sharp.kernel.lanczos3 }).png().toBuffer();
  return sharp(fitted).png(PNG).toBuffer();
}

async function androidAppIconFiles() {
  const files = {};
  for (const [density, scale] of DENSITIES) {
    const dir = `${ANDROID_RES_DIR}/mipmap-${density}`;
    files[`${dir}/app_icon.png`] = await legacy(px(LEGACY_DP, scale));
    files[`${dir}/layered_app_icon.png`] = await foreground(px(ADAPTIVE_DP, scale));
    files[`${dir}/layered_app_icon_background.png`] = await background(px(ADAPTIVE_DP, scale));
    files[`${ANDROID_RES_DIR}/drawable-${density}/themed_app_icon.png`] = await foreground(px(ADAPTIVE_DP, scale), INK);
    files[`${ISLAND_RES_DIR}/drawable-${density}/blanc_island_mark.png`] = await islandMark(px(ISLAND_MARK_DP, scale));
  }
  return files;
}

module.exports = { ANDROID_RES_DIR, ISLAND_RES_DIR, DENSITIES, ADAPTIVE_DP, SAFE_ZONE_DP, LEGACY_DP, androidAppIconFiles };
