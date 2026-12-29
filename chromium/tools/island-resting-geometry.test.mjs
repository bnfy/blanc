// The resting pill's geometry belongs to styles.css. Additional stylesheets
// may add slots but must leave that geometry alone.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const island = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../blanc/island');
const FORK_STYLES = ['prototype.css', 'host.css', 'extensions.css'];
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const rules = css => [...strip(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({selector: selector.trim(), body}));
const RESTING = /#islandPill(?![\w-])(?!\.(?:proximity-active))|#pill[A-Z]\w*|\.pill-btn|\.pill-sep|\.island-dot|\.pin-dock-well|\.mini-pin-tile|\.loose-tabs|\.loose-fav-btn/;
const GEOMETRY = /(^|;|\s)(gap|width|height|min-width|max-width|margin[\w-]*|padding[\w-]*|border-radius|zoom|font-size|--island-resting-[\w-]+|--shadow-island-resting|--pill-zoom|--strip-h)\s*:/;

test('the fork stylesheets do not change the resting pill geometry', () => {
  const found = [];
  for (const file of FORK_STYLES) {
    const p = path.join(island, file);
    if (!fs.existsSync(p)) continue;
    for (const {selector, body} of rules(fs.readFileSync(p, 'utf8'))) {
      if (selector.startsWith('@') || !RESTING.test(selector)) continue;
      if (/#islandPanel|panel/i.test(selector) && !/#islandPill/.test(selector)) continue;
      if (GEOMETRY.test(body)) found.push(`${file}: ${selector} { ${body.trim()} }`);
    }
  }
  assert.deepEqual(found, []);
});

const styles = fs.readFileSync(path.join(island, 'styles.css'), 'utf8');
const mainRules = rules(styles.replace(/@import [^;]+;/g, ''));
const rule = name => mainRules.find(r => r.selector === name)?.body;

test('workbench measurements survive the pill zoom and scale with the larger address sizes', () => {
  assert.match(rule(':root'), /--pill-zoom: 1\.15;/);
  assert.match(rule(':root'), /--island-resting-height: 44px;/);
  assert.match(rule(':root[data-island-size="large"]'), /--island-text-scale: 1\.1304;\s*--island-resting-height: 50px;/);
  assert.match(rule(':root[data-island-size="extra-large"]'), /--island-text-scale: 1\.2609;\s*--island-resting-height: 56px;/);
  const pill = rule('#islandPill');
  assert.ok(pill.includes('height: calc(var(--island-resting-height) / var(--pill-zoom))'));
  assert.ok(pill.includes('--pill-content-scale: calc(var(--island-text-scale, 1) / var(--pill-zoom))'));
  assert.ok(pill.includes('padding: 0 calc(10px * var(--pill-content-scale))'));
  for (const axis of ['width', 'height']) assert.ok(rule('.pill-btn').includes(axis + ': calc(26px * var(--pill-content-scale))'));
  assert.match(rule('.pill-btn'), /border-radius: 50%/);
  assert.match(rule('#pillDots'), /zoom: var\(--pill-content-scale\); gap: 5px;/);
  assert.match(rule('#pillActions'), /gap: 5px;/);
  assert.match(styles, /#islandPill svg\[data-hl\] \* \{ vector-effect: non-scaling-stroke; \}/);
  assert.match(styles, /#islandPill svg\[data-hl\] \* \{ stroke-width: 1\.22px !important;/);
});

test('Direction D uses a recessed pin well, raised selection and frameless open tabs', () => {
  assert.match(rule('.pin-dock-well'), /gap: 3px;\s*padding: 2px 3px;\s*border-radius: 8px;\s*corner-shape: squircle;\s*background: var\(--subtle-fill\);\s*border: 1px solid var\(--hairline\);/);
  assert.match(rule('.island-dot'), /width: 20px;\s*height: 20px;\s*padding: 0;\s*border-radius: 5\.5px;\s*background: transparent;/);
  assert.match(rule('.mini-pin-tile.active'), /background: var\(--surface\);\s*border-color: var\(--raised-edge\);\s*box-shadow:/);
  // Group-tinted open tabs need room so their squares don't touch (owner, December 14, 2026).
  assert.match(rule('.loose-tabs'), /gap: 4px;/);
  assert.match(rule('.loose-tabs > .island-dot::before'), /inset: -3px -2px;/);
  assert.match(rule('.loose-fav-btn.active::after'), /width: 10px;\s*height: 2px;\s*border-radius: 999px;\s*background: var\(--accent\);/);
  assert.match(rule('.dot-icon.favicon'), /width: 13px;\s*height: 13px;/);
  assert.match(rule('.island-dot.private'), /outline: 1px dashed/);
  assert.match(rule('.pill-overflow'), /font-variant-numeric: tabular-nums/);
  assert.match(rule(':root[data-tab-layout="vertical"] #pillDots'), /display: none/);
  assert.match(rule('#strip.split-open #pillDots'), /display: none/);
  assert.doesNotMatch(styles, /#pillDots\.icons|\.island-dot\.pinned|\.island-dot\.active::after/);
});
