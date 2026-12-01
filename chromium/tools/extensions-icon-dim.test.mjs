// Patch 0124: the Island's Extensions button is always the plain puzzle
// piece, dimmed where no extension may run. The owner didn't want Chromium's
// checkmark ("extensions allowed on this site") or its crossed-out variant
// (owner, 2026-11-30).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const PATCH = 'patches/0124-blanc-extensions-icon-dim.patch';

test('Island windows draw the default icon for every state, and only Island windows', () => {
  const patch = read(PATCH);
  assert.match(patch, /^\+\+\+ b\/chrome\/browser\/ui\/views\/extensions\/extensions_toolbar_button\.cc$/m);
  // The state picks the dimming; the icon is always kDefault's.
  assert.match(patch, /^\+ {2}if \(blanc_prototype::IsIslandWindow\(browser_\)\) \{\n\+\s+blanc_dimmed_ = state == ExtensionsToolbarViewModel::\n\+\s+ExtensionsToolbarButtonState::kAllExtensionsBlocked;\n\+\s+SetVectorIcon\(ExtensionsToolbarViewModel::GetToolbarButtonIcon\(\n\+\s+ExtensionsToolbarViewModel::ExtensionsToolbarButtonState::kDefault\)\);$/m);
  // Other windows keep Chromium's per-state icon.
  assert.match(patch, /^\+ {2}\} else \{\n\+ {4}SetVectorIcon\(ExtensionsToolbarViewModel::GetToolbarButtonIcon\(state\)\);\n\+ {2}\}$/m);
  // The original unconditional call is the one line removed.
  assert.deepEqual(patch.match(/^-[^-].*$/gm), [
    '-  SetVectorIcon(ExtensionsToolbarViewModel::GetToolbarButtonIcon(state));',
  ]);
});

test('the name and tooltip still follow the state, so screen readers hear it', () => {
  assert.match(read(PATCH), /^ {3}GetViewAccessibility\(\)\.SetName\(\n {7}ExtensionsToolbarViewModel::GetToolbarButtonAccessibleText\(state\)\);$/m);
});

test('dimmed is the pill\'s disabled ink, the dim color at 45%, and hover stays full ink', () => {
  const patch = read(PATCH);
  assert.match(patch, /^ {3}if \(state == STATE_HOVERED \|\| state == STATE_PRESSED\)\n {5}return dark \? SkColorSetRGB\(245, 245, 245\) : SkColorSetRGB\(17, 17, 17\);\n(\+ {2}\/\/.*\n)*\+ {2}if \(blanc_dimmed_\)\n\+ {4}return dark \? SkColorSetARGB\(115, 156, 156, 156\)\n\+\s+: SkColorSetARGB\(115, 107, 107, 107\);\n {3}return dark \? SkColorSetRGB\(156, 156, 156\) : SkColorSetRGB\(107, 107, 107\);$/m);
  // 45% of 255, as the pill's own disabled buttons mix --text-dim.
  assert.equal(Math.round(0.45 * 255), 115);
  assert.match(read('blanc/island/styles.css'),
    /\.pill-btn:disabled \{ color: color-mix\(in srgb, var\(--text-dim\) 45%, transparent\);/);
});

test('the flag starts undimmed and lives on the button', () => {
  const patch = read(PATCH);
  assert.match(patch, /^\+\+\+ b\/chrome\/browser\/ui\/views\/extensions\/extensions_toolbar_button\.h$/m);
  assert.match(patch, /^\+ {2}bool blanc_dimmed_ = false;$/m);
});

test('the desktop lane applies it after the baseline it builds on', () => {
  const {patches} = JSON.parse(read('lanes/desktop.json'));
  assert.ok(patches.includes(PATCH));
  assert.ok(patches.indexOf(PATCH) > patches.indexOf('patches/baseline/0001-foundation-baseline.patch'));
});
