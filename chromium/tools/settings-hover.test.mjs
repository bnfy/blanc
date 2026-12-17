// Patch 0139: Settings' row hover. Rows sit in white cards on the page color,
// and the palette's accentDim is nearly that page color, so a hovered row read
// as a hole in its card (owner, 2026-12-16). The hover is halfway from the card
// to the page, as the Island's own --row-hover is, in every theme.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const patch = fs.readFileSync(path.join(root, 'patches/0139-blanc-visual-theme.patch'), 'utf8');
const added = patch.split('\n').filter(line => line.startsWith('+') && !line.startsWith('+++'))
    .map(line => line.slice(1)).join('\n');

const hex = value => [1, 3, 5].map(i => parseInt(value.slice(i, i + 2), 16));
const mix = (a, b) => hex(a).map((v, i) => (v + hex(b)[i]) / 2);
const distance = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

test('Settings rows hover halfway from the card to the page, never in accentDim', () => {
  assert.match(added, /'--cr-hover-background-color': `color-mix\(in srgb, \$\{p\.bg\} 50%, \$\{p\.raised\}\)`/);
  assert.doesNotMatch(added, /'--cr-hover-background-color': p\.accentDim/);
});

test('in every theme and appearance the hover differs from both the page and the card', () => {
  const palettes = [...added.matchAll(/bg: '(#[0-9A-Fa-f]{6})', raised: '(#[0-9A-Fa-f]{6})'/g)];
  assert.equal(palettes.length, 16, 'eight themes, light and dark');
  for (const [, bg, raised] of palettes) {
    const hover = mix(bg, raised);
    assert.ok(distance(hover, hex(bg)) >= 2, `${bg}/${raised}: hover is not the page color`);
    assert.ok(distance(hover, hex(raised)) >= 2, `${bg}/${raised}: hover is not the card color`);
  }
});
