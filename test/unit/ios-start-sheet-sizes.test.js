'use strict';
// The iPhone's Customize and clock sheets at phone sizes (owner, December 13, 2026: "several
// elements look undersized"): the fork's sheets are sized for desktop popovers, so ios-start.css
// sets iOS's sizes for the iPhone.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const css = fs.readFileSync(path.join(__dirname, '../../ios/Blanc/Blanc/StartPage/ios-start.css'), 'utf8');
const rule = selector => {
  const at = css.indexOf(`html[data-platform="ios"] ${selector} {`);
  assert.notEqual(at, -1, `no iPhone rule for ${selector}`);
  return css.slice(at, css.indexOf('}', at));
};

test('the sheets say what a row is at 17 pt and its detail at 15 pt', () => {
  assert.match(rule(':is(.customize-row-label, .customize-clock-title)'), /font-size: 17px/);
  assert.match(rule('.customize-label'), /font-size: 15px/);
  assert.match(css, /\.widget-tile-name, \.customize-clock-summary[\s\S]*?\{ font-size: 15px/);
});

test('the switch is iOS-sized and the stepper takes 44 pt targets', () => {
  assert.match(rule('.wallpaper-toggle-track'), /width: 51px; height: 31px/);
  assert.match(rule('.shortcut-step'), /width: 44px; height: 44px/);
  assert.match(rule('.shortcut-count'), /font-size: 17px/);
});
