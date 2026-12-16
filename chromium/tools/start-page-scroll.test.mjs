// The Start Page's widget columns and Customize popover (owner, 2026-12-04):
// on a wide window the columns scroll with the page instead of standing still
// over it, and the Customize scroller keeps a chosen widget's outside ring whole.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const chromium = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(chromium, 'blanc/island/pages/newtab-prototype.css'), 'utf8');

test('the wide window\'s widget columns scroll with the page', () => {
  const wide = css.match(/@media \(min-width: 1200px\) \{\s*\.bb-widgets \{ display: contents; \}\s*\.bb-rail \{([^}]*)\}/)?.[1] ?? '';
  assert.match(wide, /position: absolute;/);
  assert.doesNotMatch(css, /\.bb-rail[^{]*\{[^}]*position: fixed/s);
});

test('the Customize columns leave room for rings drawn outside their controls', () => {
  const cols = css.match(/\.customize-cols \{([^}]*)\}/)?.[1] ?? '';
  assert.match(cols, /overflow-y: auto;/);
  assert.match(cols, /padding-inline: 4px; margin-inline: -4px;/);
});
