'use strict';

// The Island's finished-download button clears by itself (owner, 2026-12-14:
// it shouldn't need a click). test/desktop/download-button-clears-smoke.mjs
// proves it with a real download; this keeps the timing and the fade.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const read = (file) => fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'renderer', file), 'utf8');

test('a finished download holds for the check and a few seconds, then clears itself', () => {
  const js = read('renderer.js');
  assert.match(js, /const DL_CHECK_MS = 3000;\n {2}const DL_HOLD_MS = 8000;\n {2}const DL_FADE_MS = 240;/);
  // The hold starts once per held state, fades, then acknowledges the
  // downloads as opening them would; a new download or a click cancels it.
  assert.match(js, /if \(heldFull && !holdTimer\) \{\n\s+holdTimer = setTimeout\(\(\) => \{\n\s+downloadsBtn\.classList\.add\('dl-leaving'\);\n\s+holdTimer = setTimeout\(\(\) => window\.browserAPI\.acknowledgeDownloads\(\), DL_FADE_MS\);\n\s+\}, DL_HOLD_MS\);\n\s+\} else if \(!heldFull\) \{\n\s+clearTimeout\(holdTimer\);\n\s+holdTimer = null;\n\s+downloadsBtn\.classList\.remove\('dl-leaving'\);/);
});

test('the fade matches DL_FADE_MS, and reduced motion drops only the fade', () => {
  const css = read('styles.css');
  assert.match(css, /\.pill-download\.dl-leaving \{ opacity: 0; transition: opacity 240ms ease; \}/);
  const reduced = css.slice(css.indexOf('.pill-download .dl-wave { animation: none; }'));
  assert.match(reduced.slice(0, 200), /\.pill-download\.dl-leaving \{ transition: none; \}/);
});
