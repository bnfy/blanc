import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { strToU8, zipSync } from 'three/addons/libs/fflate.module.js';
import sharp from 'sharp';
import { logos, icons, captures, kit, shortDescription, longDescription } from '../../../data/media-kit.mjs';

// Astro writes these once at build time. Screenshots in the kit are the
// original PNGs, independent of the lighter WebP files used on the page.
export function getStaticPaths() {
  return [kit, ...logos.map(item => item.png), ...captures.map(item => item.preview)]
    .map(path => ({ params: { file: basename(path) }, props: { path } }));
}

async function asset(path) {
  const logo = logos.find(item => item.png === path);
  if (logo) return sharp('public' + logo.svg, { density: 360 }).png().toBuffer();
  return readFile('public' + path);
}

async function archive() {
  const files = {};
  for (const item of [...logos, ...icons, ...captures]) {
    for (const path of [item.svg, item.png].filter(Boolean)) {
      files[basename(path)] = await asset(path);
    }
  }
  files['Blanc 2.txt'] = strToU8([
    'Blanc 2 desktop beta · Bananify', shortDescription, longDescription,
    'The Mac screenshots show the Start Page in day and night modes. Ink is the default Mac beta icon.',
    'For editorial use, keep the wordmark and the orange 2 together. See https://github.com/bnfy/blanc/blob/main/ASSET-LICENSE.md',
    'Press contact: support@blanc.day\nhttps://blanc.day/media',
  ].join('\n\n'));
  // The large PNG files are already compressed. Use a fixed date for repeatable builds.
  return zipSync(files, { level: 0, mtime: new Date(2026, 11, 24) });
}

export async function GET({ props: { path } }) {
  if (path === kit) return new Response(await archive(), { headers: { 'Content-Type': 'application/zip' } });
  const shot = captures.find(item => item.preview === path);
  if (shot) {
    const preview = await sharp('public' + shot.png).resize(1280).webp({ quality: 88 }).toBuffer();
    return new Response(preview, { headers: { 'Content-Type': 'image/webp' } });
  }
  return new Response(await asset(path), { headers: { 'Content-Type': 'image/png' } });
}
