// Combine the same outlined lettering and 2 used on the Start Page. No fonts,
// external URLs or runtime requests in the installer or Settings artwork.
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import os from 'node:os';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function shapes(name) {
  const svg = read(name);
  if (!svg.includes('<g ') || !svg.includes('</svg>')) throw Error(name);
  return svg.slice(svg.indexOf('<g '), svg.indexOf('</svg>')).trim();
}

const two = shapes('blanc/island/icons/blanc-2.svg');
for (const mode of ['light', 'dark']) {
  const name = `blanc/island/pages/blanc-2-wordmark-${mode}.svg`;
  const letters = shapes(`../docs/design-system/wordmark/blanc-wordmark-lettering-${mode}.svg`);
  const lockup = `<svg xmlns="http://www.w3.org/2000/svg" width="516" height="170" viewBox="0 0 516 170">
<title>Blanc 2</title>
<g transform="translate(0 30)">${letters}</g>
<g transform="translate(358 0) scale(.17)">${two}</g>
</svg>
`;
  if (process.argv.includes('--check')) {
    if (read(name) !== lockup) throw Error(`Regenerate ${name}`);
  } else fs.writeFileSync(path.join(root, name), lockup);
}

// Optional Mac art rebuild. Finder uses both the standard and Retina images.
// The release stage copies the finished TIFF and has no rendering dependency.
if (process.argv.includes('--mac')) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-dmg-art-'));
  try {
    const svg = read('blanc/branding/beta/installer/background.svg')
        .replace('<!-- wordmark -->', shapes('blanc/island/pages/blanc-2-wordmark-light.svg'));
    const image = n => path.join(dir, `background-${n}.tiff`);
    for (const n of [1, 2]) {
      const png = execFileSync('rsvg-convert', ['-w', String(n * 620)], {input: svg, maxBuffer: 4000000});
      execFileSync('magick', ['png:-', '-alpha', 'off', '-type', 'TrueColor',
        '-units', 'PixelsPerInch', '-density', String(n * 72), '-compress', 'LZW', image(n)], {input: png});
    }
    execFileSync('/usr/bin/tiffutil', ['-cathidpicheck', image(1), image(2), '-out',
      path.join(root, 'blanc/branding/beta/installer/background.tiff')]);
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}
