'use strict';

// Blanc for Android's launcher icon (scripts/android-app-icons.js). brand:check
// guards the bytes; this guards the shape every launcher relies on.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const { ANDROID_RES_DIR, ISLAND_RES_DIR, DENSITIES, ADAPTIVE_DP, SAFE_ZONE_DP, LEGACY_DP } = require('../../scripts/android-app-icons');

const ROOT = path.join(__dirname, '../..');
const res = (...parts) => path.join(ROOT, ANDROID_RES_DIR, ...parts);

test('every density has its legacy icon and adaptive layers at the right size', async () => {
  const expected = { mdpi: [48, 108], hdpi: [72, 162], xhdpi: [96, 216], xxhdpi: [144, 324], xxxhdpi: [192, 432] };
  assert.deepEqual(DENSITIES.map(([density]) => density), Object.keys(expected));
  for (const [density, [legacy, adaptive]] of Object.entries(expected)) {
    for (const [file, size] of [[`mipmap-${density}/app_icon.png`, legacy], [`mipmap-${density}/layered_app_icon.png`, adaptive],
      [`mipmap-${density}/layered_app_icon_background.png`, adaptive], [`drawable-${density}/themed_app_icon.png`, adaptive]]) {
      const { width, height } = await sharp(res(file)).metadata();
      assert.deepEqual([width, height], [size, size], `${density}/${file}`);
    }
  }
  assert.equal(LEGACY_DP, 48);
});

test('the mark stays inside the 66dp safe zone on every layer', async () => {
  for (const [density] of DENSITIES) {
    for (const file of [`mipmap-${density}/layered_app_icon.png`, `drawable-${density}/themed_app_icon.png`]) {
      const { data, info } = await sharp(res(file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      const center = info.width / 2;
      const radius = (SAFE_ZONE_DP / ADAPTIVE_DP) * info.width / 2;
      let opaque = 0;
      for (let y = 0; y < info.height; y += 1) {
        for (let x = 0; x < info.width; x += 1) {
          if (data[((y * info.width + x) * 4) + 3] <= 8) continue;
          opaque += 1;
          assert.ok(Math.hypot(x + 0.5 - center, y + 0.5 - center) <= radius, `${density}/${file} has artwork outside the safe zone at ${x},${y}`);
        }
      }
      assert.ok(opaque > info.width * info.height * 0.05, `${density}/${file} is nearly empty`);
    }
  }
});

// Android uses only the monochrome layer's alpha; one color keeps it honest
// (compositing may round an edge pixel by one).
test('the monochrome layer is one ink color', async () => {
  const { data } = await sharp(res('drawable-xxxhdpi', 'themed_app_icon.png')).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] > 128) assert.ok([0, 1, 2].every((c) => Math.abs(data[i + c] - 14) <= 1), `pixel ${i / 4} is ${data.slice(i, i + 3).join(',')}`);
  }
});

test('the Island uses the orange Blanc 2 mark at 22dp across Android densities', async () => {
  const expected = { mdpi: 22, hdpi: 33, xhdpi: 44, xxhdpi: 66, xxxhdpi: 88 };
  for (const [density, size] of Object.entries(expected)) {
    const mark = sharp(path.join(ROOT, ISLAND_RES_DIR, `drawable-${density}`, 'blanc_island_mark.png'));
    const { width, height } = await mark.metadata();
    const pixels = await mark.ensureAlpha().raw().toBuffer();
    assert.ok(pixels.some((alpha, i) => i % 4 === 3 && alpha === 255 &&
      pixels[i - 3] === 240 && pixels[i - 2] === 74 && pixels[i - 1] === 10), density);
    assert.deepEqual([width, height], [size, size], density);
  }
});

test('the background layer is white, edge to edge', async () => {
  const { data, info } = await sharp(res('mipmap-mdpi', 'layered_app_icon_background.png')).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) assert.deepEqual([data[i], data[i + 1], data[i + 2]], [255, 255, 255]);
});

test('Android launchers and themed icons use the same Sunrise 2 silhouette', async () => {
  for (const [density] of DENSITIES) {
    const icon = sharp(res('mipmap-' + density, 'layered_app_icon.png'));
    const themed = sharp(res('drawable-' + density, 'themed_app_icon.png'));
    const alpha = image => image.clone().extractChannel('alpha').raw().toBuffer();
    assert.deepEqual(await alpha(themed), await alpha(icon), density);
    const { sunriseMark } = require('../../scripts/mobile-sunrise');
    const { width } = await icon.metadata();
    const inset = width / 6;
    const expected = sharp(sunriseMark).resize(width - 2 * inset).extend({
      top: inset, bottom: inset, left: inset, right: inset, background: '#00000000',
    });
    assert.deepEqual(await alpha(icon), await alpha(expected), density);
  }
});
