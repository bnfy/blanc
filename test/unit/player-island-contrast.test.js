'use strict';

// Blanc Player's Island colors (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md):
// every text on the warm black face, the Blanc button's gold tint and the
// line under the Island reads at 4.5:1 or better.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../../src/renderer/styles.css'), 'utf8');
const scope = /:root\[data-flavor="player"\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
const token = (name) => {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(scope)?.[1]?.trim();
  assert.ok(value, `--${name} in the Player scope`);
  return value;
};

function rgba(value) {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const parts = /^rgba\(([^)]+)\)$/.exec(value)[1].split(',').map((part) => Number(part.trim()));
  return parts;
}
const over = (top, bottom) => top.slice(0, 3).map((c, i) => c * top[3] + bottom[i] * (1 - top[3])).concat(1);
const luminance = ([r, g, b]) => {
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('Player text reads at 4.5:1 on both ends of the Island face', () => {
  const text = rgba(token('player-text'));
  for (const face of ['player-face-top', 'player-face']) {
    assert.ok(contrast(text, rgba(token(face))) >= 4.5, face);
  }
  assert.ok(contrast(rgba(token('player-text-dim')), rgba(token('player-face-top'))) >= 4.5, 'dim text');
});

test('the Blanc button reads at 4.5:1 on its gold tint', () => {
  const tint = over(rgba(token('player-accent-tint')), rgba(token('player-face-top')));
  assert.ok(contrast(rgba(token('player-accent')), tint) >= 4.5);
});

test("the line's button reads at 4.5:1", () => {
  const button = over(rgba('rgba(243, 234, 217, 0.10)'), rgba(token('player-face')));
  assert.ok(contrast(rgba(token('player-text')), button) >= 4.5);
});
