// Windows night 20261204-0400 (F41-named-workspaces:16): the Spaces menu's
// morph pinned its height to scrollHeight, 2px short of its border-box, so
// the list overflowed and Windows showed a scrollbar that moved every row's
// Edit button when it went. Shipping fixes it in bnfy/blanc#1881; until the
// Spaces menu pin moves past that, the fork carries the same change as a
// MENU_EDITS entry on the pinned workspace-ui.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {MENU_EDITS} from './island-renderer.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const served = fs.readFileSync(path.join(root, 'blanc/island/workspace-ui.js'), 'utf8');

test('the Spaces menu morphs to its full box, with any running morph cleared first', () => {
  const morph = served.slice(served.indexOf('    function morph(before) {'), served.indexOf("      popup.style.setProperty('--ws-height', `${before}px`);"));
  assert.match(morph, /popup\.classList\.remove\('morphing'\);\n\s+const after = popup\.offsetHeight;/);
  assert.doesNotMatch(morph, /popup\.scrollHeight/);
});

test('the fix is a declared edit on the pinned file, so regenerating keeps it', () => {
  assert.ok((MENU_EDITS['workspace-ui.js'] ?? []).some(([find, replace]) =>
    find.includes('const after = popup.scrollHeight;') && replace.includes('const after = popup.offsetHeight;')));
});
