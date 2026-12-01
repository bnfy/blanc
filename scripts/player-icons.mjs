// Blanc Player's icons: Stillwater Play (owner's pick, November 30, 2026, from
// a Codex design round, replacing Picture Reel), a brushed-gold play triangle
// over two tapered reflections on a warm graphite tile, set on its optical
// center.
//   assets/player-icon/stillwater-play.svg          the 1024-unit master
//   assets/player-icon/stillwater-play-{16,32}.svg  simplified drawings for
//                                                   small sizes, on whole pixels
// Renders:
//   build/player-icons/icon.png  1024 px full-bleed tile (Mac and Linux), as
//                                build/icon.png is for Blanc
//   build/player-icons/icon.ico  the nine Windows frames build-windows-icons.js
//                                writes for Blanc: 16 from the 16 px drawing,
//                                20 to 32 from the 32 px drawing, the rest from
//                                the master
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
const MASTER = 'assets/player-icon/stillwater-play.svg';
const SMALL = { 16: 'assets/player-icon/stillwater-play-16.svg', 32: 'assets/player-icon/stillwater-play-32.svg' };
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

const sourceFor = (size) => (size <= 16 ? SMALL[16] : size <= 32 ? SMALL[32] : MASTER);

async function write() {
  const png = await render(MASTER, 1024);
  const frames = [];
  for (const size of ICON_SIZES) frames.push({ size, png: await render(sourceFor(size), size) });
  const ico = createIco(frames);
  await fs.mkdir(path.dirname(at(PNG)), { recursive: true });
  await fs.writeFile(at(PNG), png);
  await fs.writeFile(at(ICO), ico);
  const lock = {};
  for (const [key, file] of [['master', MASTER], ['small16', SMALL[16]], ['small32', SMALL[32]], ['png', PNG], ['ico', ICO]]) {
    lock[key] = { path: file, sha256: sha256(await fs.readFile(at(file))) };
  }
  await fs.writeFile(at(LOCK), `${JSON.stringify(lock, null, 2)}\n`);
  console.log(`wrote ${PNG}, ${ICO} and ${LOCK}`);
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
