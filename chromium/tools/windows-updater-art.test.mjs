// The Windows beta's installer and updater use Champagne artwork generated
// by windows-updater-art.sh from the Sunrise and S2 masters.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const file = rel => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const readJson = rel => JSON.parse(fs.readFileSync(file(rel), 'utf8'));
const sha = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const rgb = hex => parseInt(hex.slice(1), 16);
const champagne = readJson('../tokens/tokens.json').visualThemes.champagne;
const lock = readJson('blanc/branding/win-beta/updater/art.lock.json');
// Each image's size, as Chromium's art that it replaces (or, for the served
// logos, the 48×48 square the progress window expects).
const SIZES = {
  'blanc/branding/win-beta/updater/background_light.bmp': [496, 282],
  'blanc/branding/win-beta/updater/background_dark.bmp': [496, 282],
  'blanc/branding/win-beta/updater/error.bmp': [100, 60],
  'blanc/branding/win-beta/updater/error_dark.bmp': [100, 60],
  'blanc/branding/win-beta/updater/splash.bmp': [120, 120],
  '../cloudflare/update-worker/assets/logo_light.bmp': [48, 48],
  '../cloudflare/update-worker/assets/logo_dark.bmp': [48, 48],
};
// A 24-bit Windows bitmap (BITMAPINFOHEADER): width, height, bit depth.
const rowBytes = width => Math.ceil(width * 3 / 4) * 4;
function bmp(bytes) {
  assert.equal(bytes.subarray(0, 2).toString('latin1'), 'BM');
  assert.equal(bytes.readUInt32LE(30), 0, 'uncompressed BMP');
  return {width: bytes.readInt32LE(18), height: bytes.readInt32LE(22), bits: bytes.readUInt16LE(28), header: bytes.readUInt32LE(14)};
}

test('the artwork uses the pinned Sunrise and light S2 masters', () => {
  const sunrise = readJson('../assets/sunrise-mark.lock.json').master;
  assert.equal(lock.source, sunrise.sha256);
  assert.equal(lock.source, sha(fs.readFileSync(file(`../${sunrise.file}`))));
  const dir = '../docs/design-system/wordmark/';
  const wordmarks = readJson(dir + 'wordmarks.lock.json');
  const name = 'blanc-wordmark-stacked-light.svg';
  assert.equal(lock.wordmark, wordmarks[name]);
  assert.equal(lock.wordmark, sha(fs.readFileSync(file(dir + name))));
});

test('every updater image is pinned and the size Chromium expects', () => {
  assert.deepEqual(Object.keys(lock.files).sort(), Object.keys(SIZES).sort());
  for (const [rel, [w, h]] of Object.entries(SIZES)) {
    const bytes = fs.readFileSync(file(rel));
    assert.equal(sha(bytes), lock.files[rel], `${rel} matches the lock`);
    const info = bmp(bytes);
    assert.deepEqual([info.width, info.height, info.bits, info.header], [w, h, 24, 40], rel);
    assert.equal(bytes.length, 54 + h * rowBytes(w), `${rel} byte size`);
  }
});

// BMP3 stores BGR triples in bottom-up, four-byte-aligned rows.
function pixels(rel) {
  const bytes = fs.readFileSync(file(rel));
  const {width, height} = bmp(bytes);
  const row = rowBytes(width);
  const offset = bytes.readUInt32LE(10);
  const pixel = (x, y) => bytes.readUIntLE(offset + (height - 1 - y) * row + x * 3, 3);
  return {width, height, pixel};
}

function checkEdges({width, height, pixel}, canvas, name) {
  for (let x = 0; x < width; x++) {
    assert.equal(pixel(x, 0), canvas, `${name} top`);
    assert.equal(pixel(x, height - 1), canvas, `${name} bottom`);
  }
  for (let y = 0; y < height; y++) {
    assert.equal(pixel(0, y), canvas, `${name} left`);
    assert.equal(pixel(width - 1, y), canvas, `${name} right`);
  }
}

test('the Champagne canvas stays flat behind the controls and matches every opaque tile edge', () => {
  for (const theme of ['light', 'dark']) {
    const canvas = rgb(champagne[theme].canvas);
    const bg = pixels(`blanc/branding/win-beta/updater/background_${theme}.bmp`);
    // Leave the upper area and a 136px center strip clear even below the bar.
    for (let y = 0; y < bg.height; y++) {
      const inset = y < 178 ? 0 : 180;
      for (let x = inset; x < bg.width - inset; x++) {
        assert.equal(bg.pixel(x, y), canvas, `${theme} background at ${x},${y}`);
      }
    }
    const error = pixels(`blanc/branding/win-beta/updater/${theme === 'light' ? 'error' : 'error_dark'}.bmp`);
    const logo = pixels(`../cloudflare/update-worker/assets/logo_${theme}.bmp`);
    assert.equal(error.pixel(50, 30), rgb(champagne[theme].secondary), `${theme} error tone`);
    checkEdges(error, canvas, `${theme} error`);
    checkEdges(logo, canvas, `${theme} logo`);
  }
  checkEdges(pixels('blanc/branding/win-beta/updater/splash.bmp'), rgb(champagne.light.canvas), 'splash');
});

// Patch 0105: the Windows beta's updater resources name Blanc's art; every
// other build keeps Chromium's.
test('patch 0105 points the Windows beta\'s installer and updater at the Sunrise art', () => {
  const patch = fs.readFileSync(file('patches/0105-blanc-windows-updater-art.patch'), 'utf8');
  const lane = readJson('lanes/desktop.json').patches.map(p => p.split('/').pop());
  assert.equal(lane.indexOf('0105-blanc-windows-updater-art.patch'), lane.indexOf('0104-blanc-skip-chromium-welcome.patch') + 1);
  const added = name => {
    const start = patch.indexOf(`+++ b/${name}\n`);
    assert.ok(start >= 0, `0105 patches ${name}`);
    const end = patch.indexOf('\n--- ', start);
    return patch.slice(start, end < 0 ? undefined : end).split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).join('\n');
  };
  const ui = added('chrome/updater/win/ui/resources/resources_en.rc');
  assert.match(ui, /#if defined\(BLANC_UPDATER_BRANDING\)/);
  for (const [id, path] of [['IDI_APP', 'blanc/branding/win/blanc.ico'], ['IDB_ERROR_ILLUSTRATION', 'blanc/branding/win-beta/updater/error.bmp'],
    ['IDB_ERROR_ILLUSTRATION_DARK', 'blanc/branding/win-beta/updater/error_dark.bmp'], ['IDB_BACKGROUND_LIGHT', 'blanc/branding/win-beta/updater/background_light.bmp'],
    ['IDB_BACKGROUND_DARK', 'blanc/branding/win-beta/updater/background_dark.bmp']])
    assert.match(ui, new RegExp(`^\\+${id}\\s+(ICON|BITMAP)\\s+"${path.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"$`, 'm'), id);
  const setup = added('chrome/updater/win/installer/installer.rc');
  assert.match(setup, /IDI_MINI_INSTALLER\s+ICON\s+"blanc\/branding\/win\/blanc\.ico"/);
  assert.match(setup, /IDB_LOGO\s+BITMAP\s+"blanc\/branding\/win-beta\/updater\/splash\.bmp"/);
  // The define, for the Windows beta only.
  for (const name of ['chrome/updater/win/ui/resources/BUILD.gn', 'chrome/updater/win/installer/BUILD.gn']) {
    assert.match(added(name), /if \(blanc_channel == "beta"\)/, name);
    assert.match(added(name), /BLANC_UPDATER_BRANDING/, name);
  }
});

// Patch 0105, owner 2026-11-21 ("plain Sunrise"): Chromium badges the install
// window's taskbar icon with IDI_INSTALLER_BADGE, an alias of IDI_APP, which
// 0105 makes the Sunrise; the downloaded logo plus that badge drew two suns.
// Blanc's install window keeps the plain IDI_APP Sunrise instead.
test('patch 0105 keeps the install window\'s taskbar icon the plain Sunrise', () => {
  const patch = fs.readFileSync(file('patches/0105-blanc-windows-updater-art.patch'), 'utf8');
  const start = patch.indexOf('+++ b/chrome/updater/win/ui/progress_wnd.cc\n');
  assert.ok(start >= 0, '0105 patches progress_wnd.cc');
  const end = patch.indexOf('\ndiff --git ', start);
  const hunk = patch.slice(start, end < 0 ? undefined : end);
  const added = hunk.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1).trim());
  assert.ok(added.includes('#if defined(BLANC_UPDATER_BRANDING)'), 'only for the Windows beta');
  assert.ok(added.some(l => /^UpdateWindowIcon\(\/\*big_bitmap=\*\/nullptr, \/\*small_bitmap=\*\/nullptr,$/.test(l)), 'no logo bitmaps: IDI_APP, unbadged');
  // Chromium's badged call stays for every other build.
  assert.match(hunk, /^[ +] {2}UpdateWindowIcon\(big_logo, small_logo, effective_dpi, IDI_INSTALLER_BADGE\);$/m);
  assert.doesNotMatch(hunk, /^- {2}UpdateWindowIcon\(big_logo/m);
  const manifest = readJson('upstream/manifest.json');
  assert.ok(manifest.files['chrome/updater/win/ui/progress_wnd.cc'], 'the pristine file is pinned');
});
