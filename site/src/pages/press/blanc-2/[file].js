import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';
import sharp from 'sharp';
import { islands, posters, logos, icons, captures, kit, shortDescription, longDescription } from '../../../data/media-kit.mjs';

const artwork = [...islands, ...logos];
const photos = [...captures, ...posters];

// Astro writes these once at build time. Screenshots in the kit are the
// original PNGs, independent of the lighter WebP files used on the page.
export function getStaticPaths() {
  return [kit, ...artwork.map(item => item.png), ...photos.map(item => item.preview)]
    .map(path => ({ params: { file: basename(path) }, props: { path } }));
}

async function asset(path) {
  const source = artwork.find(item => item.png === path);
  if (source) {
    const density = 72 * (source.scale ?? 5);
    return sharp('public' + source.svg, { density }).png().toBuffer();
  }
  return readFile('public' + path);
}

async function archive() {
  const files = {};
  for (const item of [...artwork, ...icons, ...photos]) {
    for (const path of [item.svg, item.png].filter(Boolean)) {
      files[basename(path)] = await asset(path);
    }
  }
  files['Blanc 2.txt'] = strToU8([
    'Blanc 2 · Bananify', shortDescription, longDescription,
    'The Island comes in light and dark, open and closed. Each includes an SVG and a transparent PNG. The open artwork shows a sample session with pinned sites, recently closed tabs, two tab groups and browser controls.',
    'The five launch posters include four portrait images and one landscape image. These are campaign illustrations.',
    'The iPhone and iPad screenshots show a preview build with sample tabs. Android screenshots show Blanc 2.1.0. On iPad, Split View shows a Nodding Off story beside blanc.day. The Android tab grid also features Nodding Off.',
    'The Mac screenshots show the Kickturn Start Page by day and by night in Blanc Beta 36, with Liquid Glass on the Island and the orange Ping mark on the Blancmail button. Sunrise 2 is the default browser icon. Light and dark Mac icons are included.',
    'For editorial use, keep the wordmark and the orange 2 together. See https://github.com/bnfy/blanc/blob/main/ASSET-LICENSE.md',
    'Press contact: support@blanc.day\nhttps://blanc.day/media',
  ].join('\n\n'));
  // The large PNG files are already compressed. Use a fixed date for repeatable builds.
  return zipSync(files, { level: 0, mtime: new Date(2026, 11, 24) });
}

export async function GET({ props: { path } }) {
  if (path === kit) return new Response(await archive(), { headers: { 'Content-Type': 'application/zip' } });
  const shot = photos.find(item => item.preview === path);
  if (shot) {
    const width = shot.height > shot.width ? 880 : 1280;
    const preview = await sharp('public' + shot.png).resize({ width, withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
    return new Response(preview, { headers: { 'Content-Type': 'image/webp' } });
  }
  return new Response(await asset(path), { headers: { 'Content-Type': 'image/png' } });
}
