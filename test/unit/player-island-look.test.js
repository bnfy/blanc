'use strict';

// Blanc Player's look (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md,
// December 22, 2026 amendment): Blanc's own icon and colors, no branding of
// its own, and an Island sized like the latest Blanc Beta's. December 23, 2026:
// the Island is always dark, with fully round ends.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf8');
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rule = (css, selector) => {
  const at = strip(css).split('\n').join(' ').split('}').map((block) => block.split('{'))
    .filter((parts) => parts.at(-2)?.split(';').at(-1).trim() === selector);
  assert.ok(at.length, selector);
  return Object.fromEntries(at.flatMap((parts) => parts.at(-1).split(';').map((line) => line.trim()).filter(Boolean)
    .map((line) => [line.slice(0, line.indexOf(':')).trim(), line.slice(line.indexOf(':') + 1).trim()])));
};
const PLAYER = ':root[data-flavor="player"]';
const app = read('src/renderer/styles.css');
const beta = read('chromium/blanc/island/styles.css');

test("Player ships Blanc's own icons", () => {
  const blanc = require('../../package.json').build;
  const player = require('../../build/player.config.cjs');
  for (const os of ['mac', 'win', 'linux']) assert.equal(player[os].icon, blanc[os].icon, os);
});

test('the Island carries no name or mark of its own', () => {
  assert.doesNotMatch(read('src/renderer/index.html'), /player-brand|pillPlayerBrand/);
});

test("the Island and its line are always dark, in dark mode's own colors", () => {
  const dark = /@media \(prefers-color-scheme: dark\) \{\s*:root \{([\s\S]*?)\}/.exec(strip(app))[1];
  const values = Object.fromEntries([...dark.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
  const own = rule(app, `${PLAYER} :is(#islandPill, .player-notice)`);
  for (const name of ['--island-resting-surface', '--island-resting-edge', '--shadow-island-resting', '--surface',
    '--surface-raised', '--border', '--text', '--text-dim', '--accent', '--accent-dim']) {
    assert.ok(values[name], name);
    assert.equal(own[name], values[name], name);
  }
  // The page's color is inherited already computed, so the Island sets its own.
  assert.equal(own.color, 'var(--text)');
  assert.equal(own['color-scheme'], 'dark');
  // Its sizes and colors apply in both appearances: no light or dark variant.
  assert.doesNotMatch(strip(app), /prefers-color-scheme[^}]*data-flavor="player"/);
});

test('the Island has fully round ends', () => {
  const pill = rule(app, `${PLAYER} #islandPill`);
  assert.equal(pill['border-radius'], 'var(--radius-full)');
  assert.equal(pill['corner-shape'], 'round');
  assert.equal(rule(app, ':root')['--radius-full'], '999px');
});

test("the Island has the latest Blanc Beta's sizes", () => {
  const root = rule(beta, ':root');
  const base = rule(app, ':root');
  // Already the same in both builds, so Player sets nothing for these.
  for (const name of ['--island-resting-height', '--pill-zoom', '--strip-h']) assert.equal(base[name], root[name], name);
  const same = (selector, props, fallback = true) => {
    const theirs = rule(beta, selector);
    const ours = { ...(fallback ? rule(app, selector) : {}), ...rule(app, `${PLAYER} ${selector}`) };
    for (const prop of props) assert.equal(ours[prop], theirs[prop], `${selector} ${prop}`);
  };
  same('#islandPill', ['--pill-content-scale', 'gap', 'margin-top', 'height', 'zoom']);
  same('.pill-btn', ['width', 'height']);
  same('#pillNav .pill-btn svg', ['width', 'height'], false);
  same('#pillDomain', ['font-size', 'font-weight']);
  assert.deepEqual(rule(app, '#pillFavicon').width, rule(beta, '#pillFavicon').width);
  const reload = rule(beta, '#pillActions .pill-reload svg');
  assert.equal(rule(app, `${PLAYER} #pillNav .pill-btn[data-mode] svg`).width, reload.width);
});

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

test("Player's pages use Blanc's warm palette and read at 4.5:1 in light and dark", () => {
  const scope = rule(read('src/renderer/pages/player-home.css'), 'body.player-home');
  const pages = strip(read('src/renderer/pages/pages.css'));
  const values = (name) => [...pages.matchAll(new RegExp(`${name}:\\s*([^;]+);`, 'g'))].map((match) => match[1].trim());
  const palettes = [0, 1].map((index) => (token) => {
    const source = /^var\((--sunrise-[a-z-]+)\)$/.exec(scope[token]);
    assert.ok(source, `${token} comes from the Sunrise palette`);
    return rgba(values(source[1])[index]);
  });
  for (const [index, color] of palettes.entries()) {
    const theme = ['light', 'dark'][index];
    for (const face of ['--bg', '--surface', '--surface-raised']) {
      for (const text of ['--text', '--text-dim']) {
        const ratio = contrast(color(text), color(face));
        assert.ok(ratio >= 4.5, `${theme} ${text} on ${face}: ${ratio.toFixed(2)}`);
      }
      const button = contrast(color('--text'), over(color('--accent-dim'), color(face)));
      assert.ok(button >= 4.5, `${theme} button on ${face}: ${button.toFixed(2)}`);
    }
  }
});
