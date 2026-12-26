// The Favorites layout between several devices: forks before and after they had its store, and
// shipping desktop. One value, one clock, and nobody uploading at anybody.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {bundle} from './build-sync-bundle.mjs';
const require = createRequire(import.meta.url);
const {Fork, Desktop} = require('../tests/android/support/fork-favorites.cjs');
const {storm} = require('../tests/android/support/favorites-storm.cjs');
const {createSyncFixture} = require('../../test/desktop/support/sync-fixture.js');
const account = {handle: 'layout', passphrase: 'correct horse battery staple'};
const BEFORE = bundle('v1.46.0');

async function trio(t) {
  const worker = await createSyncFixture();
  t.after(() => worker.close());
  // The older fork only passes: it has no layout step.
  const fork = new Fork('Fork', worker), older = new Desktop('Older', worker, {source: BEFORE}), desktop = new Desktop('Desktop', worker);
  for (const name of ['a', 'b', 'c']) { fork.save(name, 'Work'); fork.save(`${name}2`, 'Home'); }
  for (const each of [fork, older, desktop]) assert.equal((await each.device.sync.enable(account)).ok, true);
  const settle = async (rounds = 3) => { for (let i = 0; i < rounds; i++) for (const each of [fork, older, desktop]) await each.pass(); };
  const uploads = () => worker.requests.filter(request => request.method === 'PUT' && request.store === 'settings').length;
  const sent = device => { const {values, meta, tieBreakers} = device.module('settings').exportForSync(); return JSON.stringify([values.favoritesLayout, meta.favoritesLayout, tieBreakers.favoritesLayout]); };
  await settle();
  return {worker, fork, older, desktop, settle, uploads, sent};
}

test('an older fork carries the layout whole and never undoes it', async t => {
  const {fork, older, desktop, settle, uploads, sent} = await trio(t);
  desktop.arrange('Work', 'c', 'a', 'b');
  await settle();
  const {value, at, tie} = desktop.store.exportForSync();
  assert.equal(sent(older.device), JSON.stringify([value, at, tie]));
  older.device.module('settings').setSettings({searchEngine: 'google'});
  await settle();
  assert.equal(desktop.device.module('settings').getSettings().searchEngine, 'google', 'its own change arrived');
  assert.deepEqual(fork.names('Work'), ['c', 'a', 'b']);
  assert.equal(desktop.clock(), at);
  const before = uploads();
  await settle();
  assert.equal(uploads(), before);
});

test('edits on two devices end on one value and one clock', async t => {
  const {fork, older, desktop, settle, uploads, sent} = await trio(t);
  fork.arrange('Work', 'b', 'a', 'c');
  desktop.arrange('Home', 'c2', 'b2', 'a2');
  await settle();
  for (const each of [fork, desktop]) {
    assert.deepEqual(each.names('Work'), ['b', 'a', 'c']);
    assert.deepEqual(each.names('Home'), ['c2', 'b2', 'a2']);
  }
  const {value, at, tie} = desktop.store.exportForSync(), before = uploads();
  assert.equal(sent(older.device), JSON.stringify([value, at, tie]));
  await settle();
  assert.equal(fork.clock(), at);
  assert.equal(desktop.clock(), at);
  assert.equal(uploads(), before, 'nobody has anything left to send');
});

for (const seeds of [[1, 2, 3, 4], [5, 6, 7, 8]]) test(`random edits on three devices settle (${seeds.join(', ')})`, async () => {
  for (const seed of seeds) for (const phone of [false, true]) assert.equal(await storm(seed, {phone}), null, `seed ${seed}${phone ? ', as on a phone' : ''}`);
});
