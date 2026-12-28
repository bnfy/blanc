'use strict';

// Blanc Player shares Blanc 2's Sunrise 2 icon and palette. The Island stays
// dark and fully round beside a film, regardless of desktop appearance.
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

const home = read('src/renderer/pages/player-home.css');
const palette = rule(home, 'body.player-home');
function color(name, dark) {
  const pair = /^light-dark\((#[0-9a-f]{6}), (#[0-9a-f]{6})\)$/i.exec(palette[name]);
  assert.ok(pair, name);
  return pair[dark ? 2 : 1];
}

test('Player ships the browser’s Sunrise 2 icon and leaves legacy Blanc alone', async () => {
  const player = require('../../build/player.config.cjs');
  assert.equal(player.win.icon, 'chromium/blanc/branding/win/blanc.ico');
  assert.equal(player.linux.icon, 'chromium/blanc/branding/linux/product_logo_256.png');
  for (const os of ['linux', 'win']) assert.ok(fs.statSync(path.join(__dirname, '../..', player[os].icon)).size);
  assert.notEqual(player.mac.icon, require('../../package.json').build.mac.icon);
  const icon = JSON.parse(read(player.mac.icon + '/icon.json'));
  const layer = icon.groups[0].layers[0];
  assert.equal(layer.glass, true);
  assert.equal(icon.groups[0].specular, true);
  assert.equal(icon.fill['automatic-gradient'], 'extended-srgb:1.00000,1.00000,1.00000,1.00000');
  assert.equal(icon['fill-specializations'][0].appearance, 'dark');
  const sharp = require('sharp');
  const artwork = read('chromium/blanc/branding/ink.svg').replace(/<g id="tile">.*<\/g>/, '');
  const painted = await sharp(path.join(__dirname, '../..', player.mac.icon, 'Assets', layer['image-name'])).raw().toBuffer();
  const original = await sharp(Buffer.from(artwork)).raw().toBuffer();
  assert.ok(original.equals(painted), 'the native tile uses the browser’s paint without the static backdrop');
});

test('the launch window uses the Player campaign artwork and the current Blanc mark locally', () => {
  const asset = (file) => fs.readFileSync(path.join(__dirname, '../..', file));
  assert.ok(asset('src/renderer/pages/player-popcorn.webp').equals(asset('site/public/blanc-2/popcorn.webp')));
  assert.equal(read('src/renderer/pages/player-blanc-2.svg'), read('chromium/blanc/island/icons/blanc-2.svg'));
  assert.doesNotMatch(home, /sunrise-|https?:/);
});

test('the Island carries no name or mark of its own', () => {
  assert.doesNotMatch(read('src/renderer/index.html'), /player-brand|pillPlayerBrand/);
});

test('the Island and notices always use the dark Blanc palette', () => {
  const own = rule(app, `${PLAYER} :is(#islandPill, .player-notice)`);
  const roles = {
    '--surface': '--surface', '--surface-raised': '--muted-surface', '--border': '--separator',
    '--text': '--ink', '--text-dim': '--secondary', '--accent': '--accent',
    '--on-accent': '--on-accent', '--accent-dim': '--selected',
  };
  for (const [name, role] of Object.entries(roles)) assert.equal(own[name], color(role, true), role);
  assert.equal(own['--island-resting-surface'], `rgba(${rgb(own['--surface']).join(', ')}, 0.94)`);
  for (const name of ['--island-resting-edge', '--shadow-island-resting']) assert.ok(own[name], name);
  assert.equal(own.color, 'var(--text)');
  assert.equal(own['color-scheme'], 'dark');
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

function rgb(value) {
  return [1, 3, 5].map(i => Number.parseInt(value.slice(i, i + 2), 16));
}
const luminance = ([r, g, b]) => {
  const lin = (c) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

test('Player uses Blanc at first paint and keeps 4.5:1 text contrast in both appearances', () => {
  assert.equal(palette['--toggle-on'], '#F04A0A');
  const main = read('src/main/main.js');
  assert.ok(main.includes(`backgroundColor: nativeTheme.shouldUseDarkColors ? '${color('--canvas', true)}' : '${color('--canvas', false)}'`));
  for (const dark of [false, true]) {
    const check = (a, b) => {
      const ratio = contrast(rgb(color(a, dark)), rgb(color(b, dark)));
      assert.ok(ratio >= 4.5, `${dark ? 'dark' : 'light'} ${a} on ${b}: ${ratio.toFixed(2)}`);
    };
    for (const face of ['--canvas', '--surface', '--muted-surface', '--row-hover', '--selected']) {
      for (const text of ['--ink', '--secondary']) check(text, face);
    }
    check('--on-accent', '--accent');
  }
});
