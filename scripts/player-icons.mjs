// Blanc Player's icons: Split Sun in Dawn (owner's pick, December 22, 2026, from
// a Codex design round, replacing Stillwater Play), a sun split at the horizon
// whose gap opens into a play symbol: a coral sun over blue water.
//   assets/player-icon/dawn.svg       the 1024-unit master, on Blanc's cream
//   assets/player-icon/dawn-16.svg    the 16 px drawing, its horizon one whole
//                                     pixel (the master's gap is two at 32 px)
//   assets/player-icon/mark-dark.svg  the bare mark for Player's navy interface
//   build/player-icons/Icon.icon      the Mac's Icon Composer package: the same
//                                     two shapes, cream in Light, navy in Dark.
//                                     Its tile has no plain "fill", because one
//                                     beside the variants makes macOS ignore Dark
// Renders:
//   build/player-icons/icon.png             1024 px full-bleed tile (Linux)
//   build/player-icons/icon.ico             the nine Windows frames
//                                           build-windows-icons.js writes for
//                                           Blanc: 16 from the 16 px drawing,
//                                           the rest from the master
//   src/renderer/pages/player-mark.png      the bare mark, 128 px
// SVG rendering differs between machines (assets/sunrise-mark.lock.json says
// why), so --write renders once and records SHA-256s in
// assets/player-icon/lock.json, and --check compares the files with the lock.
//   node scripts/player-icons.mjs --write
//   node scripts/player-icons.mjs --check
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const { ICON_SIZES, createIco } = require('./build-windows-icons.js');

const ROOT = path.join(import.meta.dirname, '..');
const MASTER = 'assets/player-icon/dawn.svg';
const SMALL = 'assets/player-icon/dawn-16.svg';
const MARK = 'assets/player-icon/mark-dark.svg';
const COMPOSER = 'build/player-icons/Icon.icon';
const MARK_PNG = 'src/renderer/pages/player-mark.png';
const PNG = 'build/player-icons/icon.png';
const ICO = 'build/player-icons/icon.ico';
const LOCK = 'assets/player-icon/lock.json';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const at = (file) => path.join(ROOT, file);
const PNG_OPTIONS = { compressionLevel: 9, adaptiveFiltering: true };

// Render an SVG at `size` px, supersampled 4x and reduced, as Blanc's own
// icons are drawn from a 4096 master.
async function render(file, size) {
  const svg = await fs.readFile(at(file));
  const { width } = await sharp(svg).metadata();
  const big = await sharp(svg, { density: 72 * ((size * 4) / width) }).resize(size * 4, size * 4).png().toBuffer();
  return sharp(big).resize(size, size, { kernel: sharp.kernel.lanczos3 }).png(PNG_OPTIONS).toBuffer();
}

const sourceFor = (size) => (size <= 16 ? SMALL : MASTER);

async function write() {
  const png = await render(MASTER, 1024);
  const frames = [];
  for (const size of ICON_SIZES) frames.push({ size, png: await render(sourceFor(size), size) });
  const ico = createIco(frames);
  await fs.mkdir(path.dirname(at(PNG)), { recursive: true });
  await fs.writeFile(at(PNG), png);
  await fs.writeFile(at(ICO), ico);
  await fs.writeFile(at(MARK_PNG), await render(MARK, 128));
  const lock = {};
  for (const [key, file] of [
    ['master', MASTER], ['small16', SMALL], ['mark', MARK],
    ['composer', `${COMPOSER}/icon.json`], ['composerSun', `${COMPOSER}/Assets/Sun.svg`], ['composerWater', `${COMPOSER}/Assets/Water.svg`],
    ['png', PNG], ['ico', ICO], ['markPng', MARK_PNG],
  ]) {
    lock[key] = { path: file, sha256: sha256(await fs.readFile(at(file))) };
  }
  await fs.writeFile(at(LOCK), `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`wrote ${PNG}, ${ICO}, ${MARK_PNG} and ${LOCK}`);
}

async function check() {
  const lock = JSON.parse(await fs.readFile(at(LOCK), 'utf8'));
  for (const entry of Object.values(lock)) {
    if (sha256(await fs.readFile(at(entry.path))) !== entry.sha256) {
      throw new Error(`${entry.path} differs from ${LOCK}; run node scripts/player-icons.mjs --write and show the owner the new render`);
    }
  }
  console.log('Blanc Player icons match their lock.');
}

(process.argv.includes('--write') ? write() : check())
  .catch((error) => { console.error(error.message || error); process.exitCode = 1; });
