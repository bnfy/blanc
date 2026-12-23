'use strict';

// Blanc Player's Island colors (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md):
// every text on the navy face, the line under the Island and the recent-sites
// and Settings pages' rows, buttons and coral reads at 4.5:1 or better.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const scopeOf = (css, selector) => {
  const at = css.indexOf(`${selector} {`);
  assert.ok(at >= 0, selector);
  return css.slice(at, css.indexOf('}', at));
};
const tokensIn = (scope) => (name) => {
  const value = new RegExp(`--${name}:\\s*([^;]+);`).exec(scope)?.[1]?.trim();
  assert.ok(value, `--${name} in the Player scope`);
  return value;
};
const token = tokensIn(scopeOf(read('src/renderer/styles.css'), ':root[data-flavor="player"]'));
const pageToken = tokensIn(scopeOf(read('src/renderer/pages/player-home.css'), 'body.player-home'));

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

test('Player text reads at 4.5:1 on the Island and on the line under it', () => {
  const face = rgba(token('player-face'));
  assert.ok(contrast(rgba(token('player-text')), face) >= 4.5, 'text');
  assert.ok(contrast(rgba(token('player-text-dim')), face) >= 4.5, 'dim text');
  for (const fill of ['player-fill', 'player-fill-hover']) {
    assert.ok(contrast(rgba(token('player-text')), over(rgba(token(fill)), face)) >= 4.5, fill);
  }
});

test("Player's own pages read at 4.5:1 on rows, buttons and the coral tint", () => {
  const face = rgba(pageToken('player-face'));
  assert.equal(pageToken('player-face'), token('player-face'), 'the pages and the Island share one navy');
  for (const fill of ['player-row', 'player-fill']) {
    const row = over(rgba(pageToken(fill)), face);
    assert.ok(contrast(rgba(pageToken('player-text')), row) >= 4.5, `text on ${fill}`);
    assert.ok(contrast(rgba(pageToken('player-text-dim')), row) >= 4.5, `dim text on ${fill}`);
  }
  for (const tint of ['player-accent-tint', 'player-accent-tint-hover']) {
    assert.ok(contrast(rgba(pageToken('player-accent')), over(rgba(pageToken(tint)), face)) >= 4.5, tint);
  }
});
