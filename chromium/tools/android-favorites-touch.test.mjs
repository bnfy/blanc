// The Favorites touch check's own rules (tests/android/favorites-touch.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {SEED, keyboardShown, touchProblems} from '../tests/android/favorites-touch.mjs';

test('touchProblems compares only what a step asks for', () => {
  const report = {title: 'Work', rows: ['Clients', 'GitHub'], dialog: false};
  assert.deepEqual(touchProblems(report, {title: 'Work', rows: ['Clients', 'GitHub']}), []);
  assert.deepEqual(touchProblems(report, {dialog: true}), ['dialog is false, not true']);
  assert.deepEqual(touchProblems(null, {dialog: true}), ['the page could not be read']);
});

test('keyboardShown reads the input method service', () => {
  assert.equal(keyboardShown('  mInputShown=true\n'), true);
  assert.equal(keyboardShown('  mInputShown=false\n'), false);
  assert.equal(keyboardShown(''), false);
});

test('the seed has two folders and favorites at the top level', () => {
  const top = SEED.items.filter(item => !item.folders).map(item => item.title);
  assert.deepEqual(top.sort(), ['Mail', 'News', 'Weather']);
  assert.ok(SEED.items.some(item => item.folders?.join() === 'Work,Clients'));
  assert.ok(SEED.clear);
});
