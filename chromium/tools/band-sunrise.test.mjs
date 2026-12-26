// The launch Sunrise over the Island's band (shipping #1624): the page's
// launch Sunrise covers it with a flat animated sky, and the band, which
// otherwise continues the page's wallpaper, plays the same sky in step from
// when the page started it. These keep the pieces joined: the page marks the
// start, the adapter reports it, native passes a recent start through, and
// the host plays the page's own keyframes with its timing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const island = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc/island');
const read = file => fs.readFileSync(path.join(island, file), 'utf8');
const frames = (css, name) => new RegExp(`@keyframes ${name} \\{(.*)\\}\\n`).exec(css)?.[1];

test('the band plays the page\'s own Sunrise keyframes, with its timing', () => {
  const page = read('pages/newtab-prototype.css');
  const host = read('host.css');
  assert.ok(frames(page, 'launch-sunrise-sky'));
  assert.equal(frames(host, 'band-sunrise-sky'), frames(page, 'launch-sunrise-sky'));
  assert.equal(frames(host, 'band-sunrise-out'), frames(page, 'launch-sunrise-out'));
  // No additional hold before the signature. Both layers use the same timeline.
  assert.match(page, /\.launch-sunrise, \.launch-sunrise-sky \{\s*animation-duration: 1\.5s;\s*animation-timing-function: linear;/);
  assert.match(host, /#bandSunrise \{[^}]*animation-duration: 1\.5s;\s*animation-timing-function: linear;/);
  assert.match(read('band-backdrop.js'), /const SUNRISE_MS = 1500;/);
});

test('the page marks the Sunrise\'s start and end, and the adapter reports it', () => {
  const page = read('pages/newtab.js');
  const body = /function playLaunchSunrise\(\) \{([\s\S]*?)\n\}/.exec(page)?.[1] ?? '';
  assert.match(body, /document\.body\.dataset\.launchSunriseAt = String\(Date\.now\(\)\);\s*$/);
  assert.match(body, /const end = \(\) => \{[^}]*delete document\.body\.dataset\.launchSunriseAt;/);
  const adapter = read('pages/newtab-adapter.js');
  assert.match(adapter, /Number\(document\.body\.dataset\.launchSunriseAt\)/);
  assert.match(adapter, /out\.sunriseAt = sunriseAt/);
});

test('native passes only a recent whole start through, without refusing the wallpaper', () => {
  const cc = fs.readFileSync(path.join(island, '../browser/ui/blanc_prototype_ui.cc'), 'utf8');
  const handler = /method == "islandBackdrop"[\s\S]*?IslandBackdrop\(contents/.exec(cc)?.[0] ?? '';
  assert.match(handler, /number\(in\.Find\("sunriseAt"\), now - 10000, now \+ 1000\)/);
  assert.match(handler, /\*sunrise_at == std::floor\(\*sunrise_at\)\) spec->Set\("sunriseAt", \*sunrise_at\)/);
  // It's read after the spec is made, so a bad start never drops the spec.
  assert.ok(handler.indexOf('spec = base::DictValue()') < handler.indexOf('"sunriseAt"'));
});

test('the Mac underlay can paint the opening sky while its renderer and the Island start', () => {
  const cc = read('../browser/ui/blanc_prototype_ui.cc');
  const band = /\nvoid IslandBackdrop\([^;{]*\) \{[\s\S]*?\n\}/.exec(cc)[0];
  assert.ok(band.indexOf('page.SetUserData(kGlassBandSpecKey') < band.indexOf('IsRenderFrameLive()'));
  assert.match(band, /HasWebUIBindings\([\s\S]*?return;[\s\S]*?frame->ExecuteJavaScript/);
  const wallpaper = /class GlassBandWallpaper[\s\S]*?\n};/.exec(cc)[0];
  const sky = frames(read('host.css'), 'band-sunrise-sky').match(/#([0-9a-f]{6})/)[1];
  const rgb = sky.match(/../g).map(byte => '0x' + byte).join(', ');
  assert.ok(wallpaper.includes('SkColorSetRGB(' + rgb + ')'));
  assert.match(wallpaper, /if \(spec.sunrise_at\)[\s\S]*?launch_fill_\.Start\([\s\S]*?IsDocumentOnLoadCompleted/);
  assert.match(wallpaper, /void ClearLaunchFill\(\) \{\s*launch_fill_\.Stop\(\);\s*SetBackground\(nullptr\);/);
});

test('the band continues each timed layer with the wash and crop computed by the page', () => {
  const css = read('pages/pages.css');
  assert.match(css, /\.start-wallpaper-layer \{[^}]*background-image: var\(--start-wallpaper-scrim-image\), var\(--start-wallpaper-overlay\), var\(--wallpaper-image\);/);
  const adapter = read('pages/newtab-adapter.js');
  assert.match(adapter, /let image = style\.backgroundImage;/);
  assert.match(adapter, /for \(const layer of document\.querySelectorAll\('\.start-wallpaper-layer'\)\) \{\s*const style = getComputedStyle\(layer\);[^}]*layers\.push\(painter\(style,/);
  assert.match(adapter, /observer\.observe\(layer, [^;]*'data-wallpaper-phase'/);
  const host = read('band-backdrop.js');
  assert.match(host, /element\.style\.backgroundImage = backdropImage\(layer\.image\);/);
  assert.match(host, /element\.style\.backgroundPosition = typeof layer\.position === 'string' \? layer\.position/);
});
