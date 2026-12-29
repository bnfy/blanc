// Patch 0109 (owner, 2026-11-21: "rebrand it"): Chromium's "Set … as your
// default browser" dialog (chrome://default-browser-modal) speaks for Blanc.
// It showed Chromium's logo, a Google Chrome Settings picture, Google's blue
// and a sync claim Blanc doesn't make. Now: the Sunrise 2 logo (Chromium's
// product_logo.svg, used by every page that shows the product logo), a
// Settings picture naming Blanc Beta, the Sunrise palette, and true text.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';

const file = rel => fileURLToPath(new URL(`../${rel}`, import.meta.url));
const NAME = '0109-blanc-default-browser-dialog.patch';
const patch = fs.existsSync(file(`patches/${NAME}`)) ? fs.readFileSync(file(`patches/${NAME}`), 'utf8') : '';
// The added lines of one file's diff in the patch.
function added(name) {
  const start = patch.indexOf(`+++ b/${name}\n`);
  assert.ok(start >= 0, `0109 patches ${name}`);
  const end = patch.indexOf('\ndiff --git ', start);
  return patch.slice(start, end < 0 ? undefined : end).split('\n')
    .filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).join('\n');
}

test('patch 0109 follows 0108 in the desktop lane', () => {
  const lane = JSON.parse(fs.readFileSync(file('lanes/desktop.json'), 'utf8')).patches.map(p => p.split('/').pop());
  assert.equal(lane.indexOf(NAME), lane.indexOf('0108-blanc-no-environment-api-keys.patch') + 1);
});

test('the product logo matches the transparent Sunrise 2 artwork', () => {
  const logo = added('chrome/app/theme/chromium/product_logo.svg');
  assert.equal(logo, fs.readFileSync(file('blanc/island/pages/kickturn-sun.svg'), 'utf8').trim());
  assert.doesNotMatch(logo, /<image|data:image|id="tile"/);
  assert.doesNotMatch(logo, /#(1A73E8|4285F4|DB4437|0F9D58|F4B400)/i, 'none of Chromium\'s colors');
});

test('the Settings picture names Blanc Beta, not Google Chrome', () => {
  const svg = added('chrome/browser/resources/default_browser/default_browser_modal/settings_illustration.svg');
  assert.match(svg, />Blanc Beta</);
  assert.match(svg, /Make Blanc Beta your default browser/);
  assert.match(svg, />Set default</);
  assert.doesNotMatch(svg, /Google|Chrome/);
});

test('the header art and the dialog follow the profile\'s theme in Allo', () => {
  // Chromium's art is a fixed image, so CSS draws the rings and glow instead.
  assert.doesNotMatch(patch, /\+\+\+ b\/[^\n]*header_background/);
  const css = added('chrome/browser/resources/default_browser/default_browser_modal/app.css');
  // The profile's theme from the color mixer (0135), never fixed colors.
  assert.match(css, /--color-button-background-prominent: var\(--color-sys-primary\)/);
  assert.match(css, /--blanc-illustration-background: var\(--color-sys-base-tonal-container\)/);
  assert.doesNotMatch(css, /#[0-9a-f]{6}/i);
  assert.match(css, /content: linear-gradient\(transparent, transparent\);/);
  assert.doesNotMatch(css, /url\(header_background/);
  for (const color of ['--color-sys-divider', '--color-sys-primary', '--color-sys-base']) {
    assert.ok(css.includes(`var(${color})`), color);
  }
  // Dark mode's glow is the theme's muted surface, as Champagne's art had.
  assert.match(css, /--blanc-header-glow: var\(--color-sys-base-tonal-container\);/);
  assert.match(css, /font-family: 'Allo'/);
  // Allo is the error pages' copy, declared on the document.
  const page = added('chrome/browser/resources/default_browser/default_browser_modal/default_browser_modal.css');
  // Chromium's stylelint wants single quotes; the face is otherwise the same.
  const face = text => text.match(/@font-face \{[^}]*\}/)[0].replaceAll("'", '"');
  assert.equal(face(page), face(fs.readFileSync(new URL('../blanc/error_pages/allo-error-pages.css', import.meta.url), 'utf8')));
});

test('the dialog\'s text is true for Blanc: no sync claim', () => {
  const cc = added('chrome/browser/ui/webui/default_browser/default_browser_modal_ui.cc');
  assert.match(cc, /Make \$1 your default browser/);
  assert.match(cc, /Links you open in other apps will open in \$1\./);
  assert.match(cc, /In Windows Settings, select Set default next to \$1\./);
  assert.match(cc, /install_static::GetBaseAppName\(\)/, 'the channel\'s name on Windows');
  assert.doesNotMatch(cc, /synced|passwords|bookmarks/);
});
