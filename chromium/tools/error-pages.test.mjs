// Desktop patch 0136. Inspect the resources after application, including the
// fork-owned stylesheets that grit will inline into the three HTML files.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {drawing} from './hairline.mjs';

const root = path.resolve(import.meta.dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const patch = 'patches/0136-blanc-error-and-interstitial-style.patch';
const net = 'components/neterror/resources';
const core = 'components/security_interstitials/core';
const common = `${core}/common/resources`;
const browser = `${core}/browser/resources`;
const pages = 'blanc/error_pages';

function applyPatch() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-error-pages-'));
  try {
    const files = [...read(patch).matchAll(/^\+\+\+ b\/(.+)$/gm)].map(m => m[1]);
    for (const file of files) {
      const target = path.join(dir, file);
      fs.mkdirSync(path.dirname(target), {recursive: true});
      fs.copyFileSync(path.join(root, 'upstream', file), target);
    }
    execFileSync('git', ['apply', path.join(root, patch)], {cwd: dir});
    return Object.fromEntries(files.map(file => [file, fs.readFileSync(path.join(dir, file), 'utf8')]));
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
}

const patched = applyPatch();
const palette = patched[`${common}/interstitial_core.css`];
const shared = patched[`${common}/interstitial_common.css`];
const network = patched[`${net}/neterror.css`];
const warnings = read(`${pages}/warnings.css`);
const icons = read(`${pages}/hairline.css`);
const themes = read(`${pages}/visual-themes.css`);
const THEME_ATTRIBUTES = / data-visual-theme="\$i18n\{blancVisualTheme\}" data-blanc-private="\$i18n\{blancPrivate\}"/;

test('Allo is reproducible, self-contained and carries its copyright and OFL', () => {
  execFileSync(process.execPath, [path.join(root, 'tools/error-page-font.mjs'), '--check']);
  const css = read(`${pages}/allo-error-pages.css`);
  const license = read('blanc/island/pages/allo-OFL.txt').trim();
  assert.ok(css.includes(license));
  const notice = read('blanc/notices/THIRD_PARTY_NOTICES.txt');
  assert.ok(notice.includes(license));
  assert.match(notice, /error_pages\/allo-error-pages\.css/);
  assert.match(css, /font-weight: 400 700;/);
  const font = Buffer.from(css.match(/data:font\/woff2;base64,([^"]+)/)[1], 'base64');
  assert.equal(font.toString('ascii', 0, 4), 'wOF2');
  assert.ok(font.length < 55 * 1024, 'keep the inline subset small');
  assert.match(palette, /font-family: "Allo", system-ui, sans-serif;/);
  assert.match(palette, /font-feature-settings: "clig" 0, "calt" 0;/);
});

test('all three flattened pages resolve local styles and preserve security choices', () => {
  for (const file of [`${net}/neterror.html`, `${browser}/interstitial_large.html`,
    `${browser}/interstitial_large_without_promo.html`]) {
    const html = patched[file];
    const styles = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)]
      .map(m => path.posix.join(path.posix.dirname(file), m[1]));
    for (const sheet of [`${pages}/allo-error-pages.css`, `${pages}/hairline.css`,
      `${pages}/visual-themes.css`, `${common}/interstitial_core.css`, `${common}/interstitial_common.css`]) {
      assert.ok(styles.includes(sheet), `${file} must include ${sheet}`);
    }
    // The browser names the profile's theme (patch 0143) and nothing else
    // sets a page color the Island could mistake for the site's.
    assert.ok(styles.indexOf(`${pages}/visual-themes.css`) < styles.indexOf(`${common}/interstitial_core.css`));
    assert.match(html, THEME_ATTRIBUTES);
    assert.doesNotMatch(html, /theme-color/);
    if (file.startsWith(net)) {
      assert.ok(styles.includes(`${net}/neterror.css`));
      assert.doesNotMatch(html, /font-family:/);
    } else {
      assert.ok(styles.includes(`${pages}/warnings.css`));
      assert.doesNotMatch(html, /interstitial_(?:safebrowsing|httpsonly|ssl|lookalikeurl|insecureform|badclock|captiveportal)/);
      const stripStyles = s => s.replace(/^  <(?:link rel="stylesheet"|meta name="theme-color").*\n/gm, '')
        .replace(THEME_ATTRIBUTES, '');
      assert.equal(stripStyles(html), stripStyles(read('upstream/' + file)));
    }
  }
  for (const file of Object.keys(patched)) {
    if (file.startsWith(core)) assert.match(file, /\.(css|html)$/);
  }
  assert.match(warnings, /\.safe-browsing #icon\s*\{\s*mask-image: var\(--hl-shield-ban\)/);
  assert.match(warnings, /\.ssl, \.safe-browsing,[^{]+#icon\s*\{\s*background-color: var\(--danger\)/);
});

function contrast(a, b) {
  function luminance(hex) {
    const [r, g, b] = hex.slice(1).match(/../g).map(pair => parseInt(pair, 16) / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

test('only the profile\'s theme and danger supply colors, legible in every theme, with thin focus', () => {
  const {visualThemes, tokens} = JSON.parse(read('../tokens/tokens.json'));
  const danger = tokens.find(t => t.name === 'danger').values;
  const modes = palette.split('@media (prefers-color-scheme: dark)');
  const roles = {
    'background-color': 'canvas', surface: 'surface', 'muted-surface': 'muted-surface',
    'heading-color': 'ink', 'text-color': 'secondary', glyph: 'glyph', 'link-color': 'accent',
    'primary-button-text-color': 'on-accent',
  };
  assert.deepEqual(Object.fromEntries([...modes[0].matchAll(/--([\w-]+): var\(--blanc-([\w-]+)\);/g)]
    .map(m => [m[1], m[2]])), roles);
  for (const [index, mode] of ['light', 'dark'].entries()) {
    assert.deepEqual([...modes[index].matchAll(/--([\w-]+): (#[\da-f]+);/gi)].map(m => [m[1], m[2]]),
      [['danger', danger[mode]]]);
  }
  for (const [id, theme] of Object.entries(visualThemes)) {
    for (const mode of ['light', 'dark', 'private']) {
      const t = mode === 'private' ? {...theme.dark, ...theme.privatePlanes} : theme[mode];
      for (const bg of [t.canvas, t.surface, t.mutedSurface]) {
        for (const fg of [t.ink, t.secondary, t.accent]) assert.ok(contrast(fg, bg) >= 4.5, `${id} ${mode}: ${fg} on ${bg}`);
      }
      assert.ok(contrast(t.onAccent, t.accent) >= 4.5, `${id} ${mode}`);
      assert.ok(contrast(danger[mode === 'light' ? 'light' : 'dark'], t.canvas) >= 3, `${id} ${mode}`);
    }
  }
  const css = [shared, network, warnings, patched[`${browser}/interstitial_superviseduserverify.css`],
    palette.replace(/--danger: #[\da-f]+;/gi, '')].join('\n');
  assert.doesNotMatch(css, /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|color)\(|google-blue|\bblue\b|Roboto/i);
  // Reject named colors too. CanvasText is the user's forced-colors foreground.
  for (const [, value] of css.matchAll(/^\s*(?:color|background(?:-color)?|border-color|--[\w-]*color|--danger|--glyph): ([^;]+);/gm)) {
    assert.match(value, /^(?:var\(--[\w-]+\)|currentColor|transparent|CanvasText)$/);
  }
  const definitions = new Set([...(css + palette + icons + themes).matchAll(/(--[\w-]+):/g)].map(m => m[1]));
  for (const [, name] of css.matchAll(/var\((--[\w-]+)\)/g)) assert.ok(definitions.has(name), name);
  assert.match(palette, /--primary-button-fill-color: var\(--link-color\);/);
  assert.match(shared, /border-radius: 999px;/);
  assert.match(shared, /button:focus-visible,[^{]+\{\s*outline: 1px solid/);
  assert.doesNotMatch(css, /outline: (?!1px solid)/);
});

test('offline errors keep the localized heading and show Hairline Wi-Fi off without a game', () => {
  const ts = patched[`${net}/neterror.ts`];
  assert.doesNotMatch(ts, /Runner|dino_game|dinoGame|updateInitialInstruction|heading\.msg\s*=/);
  assert.doesNotMatch(patched[`${net}/neterror.html`] + network, /runner-|offline-resources|offline-sprite|error-offline|arcade-mode|<canvas|<audio/);
  assert.match(ts, /initializeEasterEggHighScore: \(\) => undefined/);
  assert.match(ts, /function updateForDnsProbe[^}]+onTemplateDataReceived\(newData\)/);
  assert.match(network, /\.icon-offline\s*\{\s*mask-image: var\(--hl-wifi-off\)/);
  const data = icons.match(/--hl-wifi-off: url\("data:image\/svg\+xml;base64,([^"]+)/)[1];
  assert.ok(Buffer.from(data, 'base64').toString().includes(drawing('wifi-off', {grid: 20})));
});

// Owner, December 11, 2026: Blanc never promotes Google's enhanced Safe
// Browsing on its warnings. Chromium shows the box whenever enhanced protection
// is off (Safe Browsing need not be on), and its script only clears `hidden`,
// so the warnings' stylesheet hides it outright.
test('the warnings hide the enhanced protection box', () => {
  const css = read(`${pages}/warnings.css`);
  const rule = css.match(/#enhanced-protection-message\s*\{([^}]*)\}/);
  assert.ok(rule, 'warnings.css has a rule for #enhanced-protection-message');
  assert.match(rule[1], /display:\s*none\s*!important/);
  assert.doesNotMatch(css, /#enhanced-protection-message\s+\.icon/, 'no styling left for a hidden box');
});
