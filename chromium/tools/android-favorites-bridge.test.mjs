// The Favorites bridge check's own rules (tests/android/favorites-bridge.mjs): where favorites
// are in a tree() reply, and what's wrong with an answer or a place.
import test from 'node:test';
import assert from 'node:assert/strict';
import {SEED, answerProblems, placeProblems, placesOf} from '../tests/android/favorites-bridge.mjs';

const tree = {path: '', name: '', fixed: false, favorites: [{title: 'Top'}], folders: [
  {path: 'Work', name: 'Work', fixed: false, favorites: [{title: 'Mail'}],
    folders: [{path: 'Work › Clients', name: 'Clients', fixed: false, favorites: [{title: 'Acme'}], folders: []}]},
]};

test('placesOf names each favorite\'s folder path', () => {
  assert.deepEqual(Object.fromEntries(placesOf(tree)), {Top: '', Mail: 'Work', Acme: 'Work › Clients'});
  assert.deepEqual(placeProblems(tree, placesOf(tree)), []);
});

test('answerProblems checks only the keys asked for', () => {
  assert.deepEqual(answerProblems({ok: true, path: 'Work', existed: true}, {ok: true, existed: true}), []);
  assert.deepEqual(answerProblems({ok: false, error: 'fixed'}, {ok: false, error: 'cycle'}), ['error is "fixed", not "cycle"']);
  assert.deepEqual(answerProblems(null, {ok: true}), ['answered null']);
});

test('placeProblems reports a favorite in the wrong folder or missing', () => {
  assert.deepEqual(placeProblems(tree, {Acme: 'Work › Clients', Top: ''}), []);
  assert.deepEqual(placeProblems(tree, {Acme: 'Clients', Gone: ''}),
    ['Acme is in "Work › Clients", not "Clients"', 'Gone is in undefined, not ""']);
});

test('the seed holds what the check needs', () => {
  const urls = SEED.items.map(item => item.url);
  assert.equal(urls.filter(url => url === 'https://dup.example/').length, 2, 'one address in two folders');
  assert.ok(SEED.items.some(item => item.folders?.includes('Work › Old')), 'a folder literally named with the separator');
  assert.ok(SEED.items.some(item => item.root === 'bar'), 'a favorite under Bookmarks bar');
  const deep = SEED.items.find(item => item.folders?.[0] === 'Deep');
  assert.equal(deep.folders.join(' › ').length, 95);
});
