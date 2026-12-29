// Browser's Linux launcher PNGs also supply the frames in its Windows ICO.
// Player still uses the earlier linux/product_logo_256.png and win/blanc.ico.
import fs from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import sunrise from '../../scripts/sunrise-2.js';
import windows from '../../scripts/build-windows-icons.js';

const {values} = parseArgs({options: {output: {type: 'string'}, check: {type: 'boolean'}}});
const output = values.output ?? fileURLToPath(new URL('../blanc/branding/browser/', import.meta.url));
if (!values.check) await fs.mkdir(output, {recursive: true});

async function emit(name, image) {
  const file = path.join(output, name);
  if (values.check) {
    if (!(await fs.readFile(file)).equals(image)) throw new Error(`Stale browser icon: ${file}`);
  } else {
    await fs.writeFile(file, image);
  }
}

// Keep the desktop's 32 px outer inset and continuous corners. The fine
// outline keeps the white tile legible against a light desktop.
sharp.simd(false);
const tile = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">
  <path fill="${sunrise.sunriseBackground}" stroke="#dedbd9" stroke-width="10"
    d="M512 32C721 32 829 32 911 113C992 195 992 303 992 512C992 721 992 829 911 911C829 992 721 992 512 992C303 992 195 992 113 911C32 829 32 721 32 512C32 303 32 195 113 113C195 32 303 32 512 32Z"/>
</svg>`);
const mark = await sharp(sunrise.sunriseMark).resize(960, 960).png().toBuffer();
const source = await sharp(tile).composite([{input: mark}]).png().toBuffer();
const frames = [];
for (const size of [16, 24, 32, 48, 64, 128, 256]) {
  const png = await sharp(source).resize(size, size, {kernel: 'lanczos3', fastShrinkOnLoad: false})
    .png({compressionLevel: 0, adaptiveFiltering: false}).toBuffer();
  await emit(`product_logo_${size}.png`, png);
  frames.push({size, png});
}
await emit('blanc.ico', windows.createIco(frames));
