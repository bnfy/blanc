// Allo @font-face rules for the card renderers (render-og-cards.mjs and
// render-press-card.mjs), embedded as data URLs so a card renders with no
// network. They are the website's own two faces, built and committed by
// build-site-fonts.py: titles in Allo Display (Black, roundness 10), every
// other line in Allo Text. A card stops rather than falling back to another
// face.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../public/fonts/allo');
const FACES = [
  ['Allo Text', 'allo-text-latin.woff2', '400 700'],
  ['Allo Display', 'allo-display-latin.woff2', '900'],
];

export function alloFontFaces() {
  return FACES.map(([family, file, weight]) => {
    const data = fs.readFileSync(path.join(DIR, file)).toString('base64');
    return `@font-face { font-family: '${family}'; src: url('data:font/woff2;base64,${data}') format('woff2'); font-weight: ${weight}; font-style: normal; }`;
  }).join('\n');
}
