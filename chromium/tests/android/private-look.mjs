// A private tab on Android reads as one dark look whatever the phone's own
// appearance is: the Island's labels and icons stand out against what is
// drawn behind them, at rest and in the open palette, in light and in dark.
// The private Start Page is captured for a person to look at.
//   node chromium/tests/android/private-look.mjs --apk <ChromePublic.apk> --evidence <dir> [--measure]
// --measure records without judging, for an older build. Names its emulator
// with ANDROID_SERIAL and puts the phone's appearance back.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {nodeBounds} from './island-menu.mjs';

const PACKAGE = 'me.bnfy.blanc.dev';
// Text needs 4.5:1, an icon 3:1 (WCAG 1.4.3 and 1.4.11). A disabled control
// recedes but still has to be seen.
const FLOOR = {text: 4.5, icon: 3, disabled: 1.6};

// An 8-bit RGB or RGBA PNG's pixels, as `adb exec-out screencap -p` writes it.
export function decodePng(png) {
  let at = 8, width = 0, height = 0, channels = 0;
  const data = [];
  while (at < png.length) {
    const size = png.readUInt32BE(at), type = png.toString('latin1', at + 4, at + 8), body = png.subarray(at + 8, at + 8 + size);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0); height = body.readUInt32BE(4); channels = {2: 3, 6: 4}[body[9]];
      if (body[8] !== 8 || !channels || body[12]) throw Error('Unexpected PNG format');
    } else if (type === 'IDAT') data.push(body);
    at += 12 + size;
  }
  const raw = zlib.inflateSync(Buffer.concat(data)), stride = width * channels, out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[y * stride + x - channels] : 0, up = y ? out[(y - 1) * stride + x] : 0;
      const corner = y && x >= channels ? out[(y - 1) * stride + x - channels] : 0;
      let add = 0;
      if (filter === 1) add = left;
      else if (filter === 2) add = up;
      else if (filter === 3) add = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      } else if (filter) throw Error('Unexpected PNG filter');
      out[y * stride + x] = raw[y * (stride + 1) + 1 + x] + add;
    }
  }
  return {width, height, at: (x, y) => [0, 1, 2].map(n => out[y * stride + x * channels + n])};
}

const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = p => 0.2126 * lin(p[0]) + 0.7152 * lin(p[1]) + 0.0722 * lin(p[2]);
// The surface is a rectangle's commonest tone, the ink the tone farthest from
// it that at least 1.5% of its pixels reach (native-private-look.mjs).
export function contrastIn(image, b) {
  const px = [], bins = new Map();
  for (let y = Math.max(0, b.top); y < Math.min(image.height, b.bottom); y++)
    for (let x = Math.max(0, b.left); x < Math.min(image.width, b.right); x++) px.push(image.at(x, y));
  for (const p of px) { const key = Math.round(lum(p) * 100); if (!bins.has(key)) bins.set(key, []); bins.get(key).push(p); }
  const common = [...bins.values()].sort((a, c) => c.length - a.length)[0];
  const surface = [0, 1, 2].map(n => Math.round(common.reduce((s, p) => s + p[n], 0) / common.length)), base = lum(surface);
  const ranked = px.map(p => { const l = lum(p); return [(Math.max(l, base) + 0.05) / (Math.min(l, base) + 0.05), p]; }).sort((a, c) => c[0] - a[0]);
  const ink = ranked[Math.floor(ranked.length * 0.015)];
  return {surface, ink: ink[1], contrast: +ink[0].toFixed(2)};
}

// An icon fills about 24 of its button's 44 to 48 dp, so read the middle: over
// the whole button a thin arrow is too few of its pixels to count.
const glyph = b => {
  const x = Math.round((b.right - b.left) * 0.27), y = Math.round((b.bottom - b.top) * 0.27);
  return {left: b.left + x, top: b.top + y, right: b.right - x, bottom: b.bottom - y};
};

// A label's box can be far wider than its words, as a section heading's is, so
// read only where something is drawn on the surface.
export function words(image, b) {
  const base = lum(contrastIn(image, b).surface), box = {left: Infinity, top: Infinity, right: -1, bottom: -1};
  for (let y = Math.max(0, b.top); y < Math.min(image.height, b.bottom); y++)
    for (let x = Math.max(0, b.left); x < Math.min(image.width, b.right); x++) {
      const l = lum(image.at(x, y));
      if ((Math.max(l, base) + 0.05) / (Math.min(l, base) + 0.05) < 1.3) continue;
      box.left = Math.min(box.left, x); box.right = Math.max(box.right, x + 1);
      box.top = Math.min(box.top, y); box.bottom = Math.max(box.bottom, y + 1);
    }
  return box.right < 0 ? b : box;
}

// Blanc's own labels and buttons in a UI dump, outside the page. The palette
// is a window of its own whose views have no ids, and no page is in its dump.
export function marks(xml) {
  const found = [], page = xml.includes('android.webkit.WebView') || xml.includes('compositor_view_holder');
  for (const [node] of xml.matchAll(/<node[^>]*>/g)) {
    const value = name => new RegExp(` ${name}="([^"]*)"`).exec(node)?.[1] ?? '';
    const id = value('resource-id').split('/')[1] ?? '', box = /\[(\d+),(\d+)\]\[(\d+),(\d+)\]/.exec(value('bounds'));
    if (value('package') !== PACKAGE || (page && !id.startsWith('blanc_')) || !box) continue;
    const kind = /TextView|EditText/.test(value('class')) && value('text') ? 'text' : /ImageView|ImageButton/.test(value('class')) ? 'icon' : '';
    const [left, top, right, bottom] = box.slice(1).map(Number);
    if (!kind || right - left < 8 || bottom - top < 8) continue;
    found.push({kind: value('enabled') === 'false' ? 'disabled' : kind, id: id || value('text') || value('content-desc'), label: value('text') || value('content-desc'),
      bounds: {left, top, right, bottom}});
  }
  return found;
}

function main(argv) {
  const option = name => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const apk = option('--apk'), evidence = option('--evidence');
  if (!apk || !evidence) throw Error('Usage: private-look.mjs --apk <path> --evidence <dir> [--measure]');
  fs.mkdirSync(evidence, {recursive: true});
  const adb = (...args) => execFileSync('adb', args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024});
  const sleep = s => execFileSync('sleep', [String(s)]);
  const dump = () => { adb('shell', 'uiautomator', 'dump', '/sdcard/blanc-ui.xml'); return adb('shell', 'cat', '/sdcard/blanc-ui.xml'); };
  const tap = query => {
    const b = nodeBounds(dump(), query);
    if (b) { adb('shell', 'input', 'tap', String(Math.round((b.left + b.right) / 2)), String(Math.round((b.top + b.bottom) / 2))); sleep(2); }
    return !!b;
  };
  const cases = [], failures = [];
  const look = name => {
    const xml = dump(), png = execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 64 * 1024 * 1024});
    fs.writeFileSync(path.join(evidence, `${name}.png`), png); fs.writeFileSync(path.join(evidence, `${name}.xml`), xml);
    const image = decodePng(png), read = marks(xml).map(m => ({...m, ...contrastIn(image, m.kind === 'text' ? words(image, m.bounds) : glyph(m.bounds))}));
    if (!read.length) failures.push(`${name}: found nothing to read`);
    for (const m of read) if (name.startsWith('private') && m.contrast < FLOOR[m.kind]) failures.push(`${name}: ${m.id} (${m.label}) ${m.contrast}:1`);
    cases.push({name, marks: read});
    console.log(name, read.map(m => `${m.id}${m.kind === 'disabled' ? ' (disabled)' : ''} ${m.contrast}`).join(', '));
  };
  adb('install', '-r', apk);
  try {
    for (const system of ['light', 'dark']) {
      adb('shell', 'cmd', 'uimode', 'night', system === 'dark' ? 'yes' : 'no');
      adb('shell', 'pm', 'clear', PACKAGE);
      adb('shell', 'monkey', '-p', PACKAGE, '-c', 'android.intent.category.LAUNCHER', '1');
      sleep(8);
      for (const text of ['Browse without pairing', 'Continue', 'Not now']) tap({text});
      for (const kind of ['ordinary', 'private']) {
        if (kind === 'private' && !(tap({id: 'blanc_island_menu'}) && tap({text: 'New Private Tab'}))) { failures.push(`${system}: no New Private Tab`); break; }
        sleep(4);
        look(`${kind}-rest-${system}`);
        if (!tap({id: 'blanc_island_domain'})) { failures.push(`${kind} ${system}: the palette did not open`); continue; }
        sleep(1);
        look(`${kind}-palette-${system}`);
        adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); sleep(1);
        if (!nodeBounds(dump(), {id: 'blanc_island_menu'})) { adb('shell', 'input', 'keyevent', 'KEYCODE_BACK'); sleep(1); }
      }
      adb('shell', 'am', 'force-stop', PACKAGE);
    }
  } finally {
    adb('shell', 'cmd', 'uimode', 'night', 'no');
  }
  const measured = argv.includes('--measure'), result = failures.length && !measured ? 'fail' : 'pass';
  fs.writeFileSync(path.join(evidence, 'result.json'), JSON.stringify({result, failures, cases}, null, 1) + '\n');
  if (failures.length) console.error(failures.join('\n'));
  process.exitCode = result === 'pass' ? 0 : 1;
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) main(process.argv.slice(2));
