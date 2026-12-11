// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// The Android Favorites page draws Hairline's 20-grid outlines exactly as icons.json has them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('favoritesIconsAreHairlineOutlinesUnchanged', () => {
  const {icons} = JSON.parse(read('chromium/blanc/hairline/icons.json'));
  const drawings = JSON.parse(read('chromium/blanc/android/pages/favorites-icons.js').match(/const DRAWINGS = (\{[\s\S]*?\n\});/)[1]);
  assert.ok(Object.keys(drawings).length >= 10);
  for (const [name, svg] of Object.entries(drawings)) assert.equal(svg, icons[name]?.o20, name);
});
