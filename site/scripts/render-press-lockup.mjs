#!/usr/bin/env node
// Renders the media kit's logo downloads from the approved wordmark masters:
// Blanc's horizontal (H3) lockup from docs/design-system/wordmark/ and the
// Blancmail wordmark from site/public/mail/wordmark/ (built by
// build-mail-brand.py). Each comes in ink (the light master, for light
// grounds) and white (the dark master, for dark grounds), as SVG, a
// 3000px-wide transparent PNG, WebP previews, and a 480px PNG for email, where
// WebP and SVG images don't display everywhere.
//
//   node site/scripts/render-press-lockup.mjs           (write)
//   node site/scripts/render-press-lockup.mjs --check   (fail if stale)
//
// Each SVG includes clear space of 10% of
// the lockup’s height on every side. librsvg renders slightly differently on
// each platform, so --check compares the SVGs byte for byte and checks only
// that every raster exists at its size.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sharp = createRequire(path.join(ROOT, 'package.json'))('sharp');
const OUT = path.join(ROOT, 'site/public/press');
// Each master's own box, which the clear space is measured from.
// Keep the published press dimensions and center Ping and the original lettering.
const mailBox = [814.75, 179.25];
const LOGOS = [
  {
    name: 'blanc-lockup',
    box: [531.34, 138], boxText: 'viewBox="0 0 531.34 138.00" width="531.34" height="138.00"',
    masters: { ink: 'docs/design-system/wordmark/blanc-wordmark-horizontal-light.svg', white: 'docs/design-system/wordmark/blanc-wordmark-horizontal-dark.svg' },
  },
  // Older mail clients use a fixed 480 × 93 slot.
  {
    name: 'blanc-mail-lockup',
    emailHeight: 93,
    box: mailBox, boxText: 'viewBox="-30.1 -26 710 224" width="649.80" height="205"',
    masters: { ink: 'site/public/mail/wordmark/blancmail-wordmark-light.svg', white: 'site/public/mail/wordmark/blancmail-wordmark-dark.svg' },
  },
];
const PNG_WIDTH = 3000;
const PREVIEW_WIDTHS = [600, 1200];
// Emails draw the lockup 160px wide; 480px keeps it sharp on 3x screens.
const EMAIL_PNG_WIDTH = 480;
const check = process.argv.includes('--check');

function paddedBox([W, H]) {
  const pad = Number((H * 0.1).toFixed(2));
  return [-pad, -pad, Number((W + 2 * pad).toFixed(2)), Number((H + 2 * pad).toFixed(2))];
}

function compose(logo, color, viewBox) {
  const file = logo.masters[color];
  const master = fs.readFileSync(path.join(ROOT, file), 'utf8');
  if (!master.includes(logo.boxText)) throw new Error(`${file}: unexpected box; expected ${logo.boxText}`);
  if (logo.name === 'blanc-mail-lockup') {
    const tone = color === 'ink' ? 'light' : 'dark';
    const ping = fs.readFileSync(path.join(ROOT, 'site/public/mail/wordmark', `ping-${tone}.png`)).toString('base64');
    const letters = master.match(/<g fill="#[0-9A-F]+" transform="translate\(7.15 94\)">.*<\/g>/)?.[0];
    if (!letters) throw new Error('Unexpected Blancmail lettering master');
    const width = 102.5 * 1.51;
    const height = width * 561 / 793;
    const offset = width + 102.5 * 0.39;
    const x = (mailBox[0] - offset - 635.5) / 2;
    const cy = mailBox[1] / 2;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.join(' ')}" width="${viewBox[2]}" height="${viewBox[3]}" role="img" aria-labelledby="name description"><title id="name">Blancmail</title><desc id="description">Ping beside the Blancmail lettering.</desc><image x="${x}" y="${cy - height / 2}" width="${width}" height="${height}" href="data:image/png;base64,${ping}"/><g transform="translate(${x + offset - 7.15} ${cy - 144.75})">${letters}</g></svg>\n`;
  }
  return master.replace(logo.boxText, `viewBox="${viewBox.join(' ')}" width="${viewBox[2]}" height="${viewBox[3]}"`);
}

const problems = [];
const rel = (p) => path.relative(ROOT, p);
const files = (name, color) => ({
  svg: path.join(OUT, `${name}-${color}.svg`),
  png: path.join(OUT, `${name}-${color}.png`),
  previews: PREVIEW_WIDTHS.map((width) => [width, path.join(OUT, `${name}-${color}-${width}.webp`)]),
  email: path.join(OUT, `${name}-${color}-${EMAIL_PNG_WIDTH}.png`),
});

for (const logo of LOGOS) for (const color of Object.keys(logo.masters)) {
  if (process.argv.includes('--mail') && logo.name !== 'blanc-mail-lockup') continue;
  const viewBox = paddedBox(logo.box);
  const height = (width) => Math.round(width * viewBox[3] / viewBox[2]);
  const f = files(logo.name, color);
  const svg = compose(logo, color, viewBox);
  if (check) {
    if (!fs.existsSync(f.svg) || fs.readFileSync(f.svg, 'utf8') !== svg) problems.push(`${rel(f.svg)} no longer matches its master`);
    const rasters = [[f.png, PNG_WIDTH], [f.email, EMAIL_PNG_WIDTH], ...f.previews.map(([w, p]) => [p, w])];
    for (const [file, width] of rasters) {
      if (!fs.existsSync(file)) { problems.push(`${rel(file)} is missing`); continue; }
      const meta = await sharp(file).metadata();
      const expectedHeight = file === f.email && logo.emailHeight ? logo.emailHeight : height(width);
      if (meta.width !== width || Math.abs(meta.height - expectedHeight) > 1) problems.push(`${rel(file)} is ${meta.width} × ${meta.height}, expected ${width} × ${expectedHeight}`);
    }
    continue;
  }
  fs.writeFileSync(f.svg, svg);
  const density = (width) => 72 * width / viewBox[2];
  await sharp(Buffer.from(svg), { density: density(PNG_WIDTH) }).resize({ width: PNG_WIDTH }).png({ compressionLevel: 9 }).toFile(f.png);
  const email = sharp(Buffer.from(svg), { density: density(EMAIL_PNG_WIDTH) * 2 });
  if (logo.emailHeight) email.resize(EMAIL_PNG_WIDTH, logo.emailHeight, { fit: 'cover' });
  else email.resize({ width: EMAIL_PNG_WIDTH });
  await email.png({ compressionLevel: 9 }).toFile(f.email);
  for (const [width, file] of f.previews) {
    await sharp(Buffer.from(svg), { density: density(width) * 2 }).resize({ width }).webp({ quality: 90, alphaQuality: 100 }).toFile(file);
  }
  console.log(`wrote ${rel(f.svg)}, ${rel(f.png)} (${PNG_WIDTH} × ${height(PNG_WIDTH)}), the email PNG and previews`);
}

if (problems.length) {
  console.error(`Press lockup is stale (run node site/scripts/render-press-lockup.mjs):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
if (check) console.log('press lockup up to date');
