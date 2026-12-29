// Windows night 20261204-0400 (F41-named-workspaces:16): the Spaces menu's
// morph pinned its height to scrollHeight, 2px short of its border-box, so
// the list overflowed and Windows showed a scrollbar that moved every row's
// Edit button when it went. Keep the fix from bnfy/blanc#1881.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const served = fs.readFileSync(path.join(root, 'blanc/island/workspace-ui.js'), 'utf8');

test('the Spaces menu morphs to its full box, with any running morph cleared first', () => {
  const morph = served.slice(served.indexOf('    function morph(before) {'), served.indexOf("      popup.style.setProperty('--ws-height', `${before}px`);"));
  assert.match(morph, /popup\.classList\.remove\('morphing'\);\n\s+const after = popup\.offsetHeight;/);
  assert.doesNotMatch(morph, /popup\.scrollHeight/);
});

test('an interrupted morph targets the new border box and clears on transition end', () => {
  const classes = new Set(['morphing']);
  const heights = [];
  let finish;
  const popup = {
    classList: {add: name => classes.add(name), remove: name => classes.delete(name)},
    get offsetHeight() { return classes.has('morphing') ? 100 : 162; },
    scrollHeight: 160,
    style: {setProperty(name, value) { if (name === '--ws-height') heights.push(value); }},
    addEventListener(name, fn) { if (name === 'transitionend') finish = fn; },
    removeEventListener() {},
  };
  const morph = served.match(/    function morph\(before\) \{[^]*?\n    \}/)[0];
  vm.runInNewContext(morph + '\nmorph(100);', {popup, win: {}, setTimeout() {}});
  assert.deepEqual(heights, ['100px', '162px']);
  assert.ok(classes.has('morphing'));
  finish();
  assert.ok(!classes.has('morphing'));
});
