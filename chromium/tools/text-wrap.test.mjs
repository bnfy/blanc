// Text wrap's rules (blanc/android/pages/text-wrap.js), without a page. What it does to a real page,
// and to the person's place in it, is checked on the emulator: tests/android/text-wrap.mjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {test} from 'node:test';

const require = createRequire(import.meta.url);
const {zoomedIn, columnLeft, insetFor, widthFor, cssFor, nudge, MIN_WIDTH} = require('../blanc/android/pages/text-wrap.js');

test('a page counts as zoomed in once part of it is off the sides', () => {
  assert.equal(zoomedIn(412, 412), false);
  assert.equal(zoomedIn(400, 412), false);  // a slip of the fingers
  assert.equal(zoomedIn(206, 412), true);
  assert.equal(zoomedIn(0, 412), false);
});

test('text takes the screen less a margin, and never becomes a sliver', () => {
  assert.equal(widthFor(206), 197);
  assert.equal(widthFor(20), MIN_WIDTH);
});

test('an indented list lines up with its column, and ends where the paragraphs do', () => {
  assert.equal(columnLeft(40, [16, 16, 40, 300], 206), 16);
  assert.equal(insetFor(40, 16, 0, 206), 24);
  assert.equal(insetFor(16, 16, 0, 206), 0);
});

test('a separate column keeps its own left edge', () => {
  assert.equal(columnLeft(300, [16, 300], 206), 300);
  assert.equal(insetFor(300, 16, 0, 206), 0);
});

test('padding outside a block’s width comes off it', () => {
  assert.equal(insetFor(16, 16, 32, 206), 32);
});

test('one rule for each width in use', () => {
  const css = cssFor(197, [0, 24, 0]);
  assert.equal(css.match(/max-width/g).length, 2);
  assert.match(css, /="24"\]\{max-width:173px!important/);
  assert.match(cssFor(100, [90]), new RegExp(`max-width:${MIN_WIDTH}px`));
});

test('text that fits is moved only as far as it takes to show it', () => {
  assert.equal(nudge(10, 100, 206), null);    // in view
  assert.equal(nudge(10, 400, 206), null);    // can't be
  assert.equal(Math.round(nudge(-50, 100, 206)), 4);
  assert.equal(Math.round(nudge(150, 100, 206)), 102);
});

test('the build packages the script the browser asks for', () => {
  const read = file => fs.readFileSync(new URL(`../blanc/android/${file}`, import.meta.url), 'utf8');
  assert.ok(JSON.parse(read('pages.json')).local.includes('text-wrap.js'));
  assert.match(read('browser/text_wrap.cc'), /Find\("text-wrap\.js"\)/);
  assert.match(read('java/src/org/chromium/blanc/settings/SettingsStore.java'), /getBoolean\(TEXT_WRAP_KEY, false\)/);
});
