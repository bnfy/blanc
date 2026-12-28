// The root brand generator still publishes Blanc 1's original gold assets.
// Serve them under the archive, and give Browser the standard discovery URLs.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import sharp from 'sharp';

// The Site workflow checks out assets/ but not the app build scripts.
// The multi-size ICO was exported with the shared Windows icon encoder.
async function images() {
  const original = file => readFile(new URL('../public/' + file, import.meta.url));
  const mark = await readFile(new URL('../../assets/sunrise-2.svg', import.meta.url));
  const png = size => sharp(mark).resize(size);
  const icons = new Map([
    ['favicon.ico', await original('blanc-2/favicon.ico')],
    ['favicon.svg', mark],
    ['favicon-16x16.png', await png(16).png().toBuffer()],
    ['favicon-32x32.png', await png(32).png().toBuffer()],
    ['apple-touch-icon.png', await png(180).flatten({ background: '#fff' }).png().toBuffer()],
  ]);
  for (const name of [...icons.keys()]) icons.set('blanc-1/' + name, await original(name));
  icons.set('blanc-2/sunrise-2.svg', mark);
  icons.set('blanc-2/blanc.day.png', await png(128).png().toBuffer());
  // Keep previously published download links working.
  icons.set('blanc-2/ink-dock.png', await original('blanc-2/sunrise-2-dark.png'));
  icons.set('blanc-2/blanc-2-cream-dock.png', await original('blanc-2/blanc-2-white-dock.png'));
  return icons;
}

export default function browserIcons() {
  return {
    name: 'browser-icons',
    hooks: {
      'astro:server:setup': async ({ server }) => {
        const icons = await images();
        const types = { '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
        server.middlewares.use((req, res, next) => {
          const name = req.url.split('?')[0].slice(1);
          if (!icons.has(name)) return next();
          res.setHeader('Content-Type', types[extname(name)]);
          res.end(icons.get(name));
        });
      },
      'astro:build:done': async ({ dir }) => {
        await mkdir(new URL('blanc-1/', dir), { recursive: true });
        for (const [name, bytes] of await images()) await writeFile(new URL(name, dir), bytes);
      },
    },
  };
}
