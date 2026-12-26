// The runner's bundle is shipping's sync from the pinned tag plus the shims, and in a bare V8
// context, with nothing of Node's, it syncs against the real Worker code.
import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {bundle, hashHeader, sha256} from './build-sync-bundle.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const runner = path.resolve(here, '../blanc/services/sync_runner');
const {peer} = require('../tests/android/support/sync-peer.cjs');
const {createSyncFixture} = require('../../test/desktop/support/sync-fixture.js');
const tag = (t => t.bundleTag ?? t.shippingTag)(JSON.parse(fs.readFileSync(path.resolve(here, '../tracker.json'), 'utf8')));

test('the committed bundle and its hash are what the tag and the shims produce', () => {
  const text = bundle(tag);
  assert.equal(fs.readFileSync(path.join(runner, 'generated/sync-bundle.js'), 'utf8'), text);
  assert.equal(fs.readFileSync(path.join(runner, 'bundle_hash.h'), 'utf8'), hashHeader(sha256(text)));
});

test('every shipped module in the bundle is byte for byte the tag\'s', () => {
  const text = fs.readFileSync(path.join(runner, 'generated/sync-bundle.js'), 'utf8');
  const root = path.resolve(here, '../..');
  for (const file of ['src/main/sync.js', 'src/main/sync-crypto.js', 'src/main/bookmarks.js', 'src/main/settings.js', 'src/main/shared-spaces-model.js'])
    assert.ok(text.includes(execFileSync('git', ['-C', root, 'show', `${tag}:${file}`], {encoding: 'utf8', maxBuffer: 1e8})), file);
});

test('Buffer matches Node on what sync encodes', () => {
  const Bare = peer('prelude', 'http://127.0.0.1:1').context.Buffer;
  for (const text of ['', 'plain', 'é€😀', 'lone \ud83d surrogate', '\u0000\u007f\u0080\u07ff\u0800\uffff']) {
    for (const encoding of ['hex', 'base64', 'base64url']) assert.equal(Bare.from(text).toString(encoding), Buffer.from(text).toString(encoding), text);
    assert.equal(Bare.from(Bare.from(text).toString('base64'), 'base64').toString(), Buffer.from(text).toString(), text);
    assert.equal(Bare.byteLength(text), Buffer.byteLength(text), text);
  }
  for (const hex of ['ff', 'c0af', 'e28', 'f09f98', 'eda080', 'f4908080', 'c3a9ff'])
    assert.equal(Bare.from(hex, 'hex').toString(), Buffer.from(hex, 'hex').toString(), hex);
});

const urls = device => [...device.module('bookmarks').listBookmarks()].map(b => b.url).sort();

test('two devices pair and sync a Favorite both ways', async () => {
  const worker = await createSyncFixture();
  try {
    const first = peer('First', worker.url), second = peer('Second', worker.url);
    assert.equal((await first.sync.startNew({handle: 'tester'})).ok, true);
    first.module('bookmarks').saveFavorite('https://example.org/first', 'First');
    await first.pass();
    first.sync.resetRequestWindowForTest();
    const pairing = await first.sync.beginPairing();
    assert.equal((await second.sync.joinWithCode(pairing.code)).ok, true);
    await second.pass();
    assert.deepEqual(urls(second), ['https://example.org/first']);
    second.module('bookmarks').saveFavorite('https://example.org/second', 'Second');
    await second.pass();
    await first.pass();
    assert.deepEqual(urls(first), ['https://example.org/first', 'https://example.org/second']);
    assert.ok(first.stores['sync.json'], 'stores reach the host');
    assert.ok(!Buffer.from(first.stores['sync.json']).toString().includes(pairing.code));
  } finally {
    await worker.close();
  }
});

// Shipping up to v1.56.1 uploaded Favorites after every download. An upload makes every other
// open device download them, so two devices with nothing to say went on in turn (bnfy/blanc#2185).
test('Favorites that did not change are not uploaded', async () => {
  const worker = await createSyncFixture();
  try {
    const first = peer('First', await worker.clientEndpoint('first')), second = peer('Second', await worker.clientEndpoint('second'));
    assert.equal((await first.sync.startNew({handle: 'tester'})).ok, true);
    const saved = device => device.module('bookmarks');
    saved(first).saveFavorite('https://example.org/one', 'One');
    saved(first).saveFavorite('https://example.org/two', 'Two');
    await first.pass();
    first.sync.resetRequestWindowForTest();
    assert.equal((await second.sync.joinWithCode((await first.sync.beginPairing()).code)).ok, true);
    const round = async () => {
      const from = worker.requests.length;
      for (let n = 0; n < 2; n++) for (const device of [first, second]) {
        device.sync.resetRequestWindowForTest();
        await device.sync.syncNow(['bookmarks']);
      }
      return worker.requests.slice(from).filter(r => r.method === 'PUT' && r.store === 'bookmarks').length;
    };
    await round();
    assert.equal(await round(), 0, 'nothing new');
    saved(second).saveFavorite('https://example.org/three', 'Three');
    assert.equal(await round(), 1, 'a new favorite goes up once');
    assert.deepEqual(urls(first), ['https://example.org/one', 'https://example.org/three', 'https://example.org/two']);
    saved(first).removeBookmark([...saved(first).listBookmarks()].find(b => b.url.endsWith('/two')).id);
    assert.equal(await round(), 1, 'so does a delete');
    assert.deepEqual(urls(second), ['https://example.org/one', 'https://example.org/three']);
    assert.equal(await round(), 0);
  } finally {
    await worker.close();
  }
});

// The rule is shipping's, carried until the pinned tag has it.
test('the added Favorites rule is shipping\'s own, and a tag that has it gets no second one', () => {
  const builder = fs.readFileSync(path.join(here, 'build-sync-bundle.mjs'), 'utf8');
  assert.match(builder, /id === 'src\/main\/sync\.js' && !\/\\bfavoritesUpToDate\\b\/\.test\(source\)/);
  const shipping = fs.readFileSync(path.resolve(here, '../../src/main/bookmark-data.js'), 'utf8');
  const rule = text => /function favoritesUpToDate[\s\S]*?\n *\}\n/.exec(text)?.[0].split('\n').map(line => line.trim()).join('\n');
  const added = rule(fs.readFileSync(path.join(runner, 'shims/favorites-quiet.js'), 'utf8'));
  assert.ok(added);
  // This branch gets shipping's copy with the next merge of main.
  if (shipping.includes('function favoritesUpToDate')) assert.equal(added, rule(shipping));
});

test('a setting this bundle does not know survives a merge and is published again', async () => {
  const device = peer('Keeps', 'http://127.0.0.1:1');
  const settings = device.module('settings');
  settings.mergeFromSync({values: {futureSetting: 'kept', theme: 'dark'}, meta: {futureSetting: 5, theme: 6}, tieBreakers: {futureSetting: 'z'}});
  const out = settings.exportForSync();
  assert.equal(out.values.futureSetting, 'kept');
  assert.equal(out.meta.futureSetting, 5);
  assert.equal(out.tieBreakers.futureSetting, 'z');
  assert.equal(settings.getSettings().futureSetting, undefined, 'never applied');
  settings.mergeFromSync({values: {futureSetting: 'older'}, meta: {futureSetting: 4}});
  assert.equal(settings.exportForSync().values.futureSetting, 'kept', 'an older clock loses');
  const again = peer('Again', 'http://127.0.0.1:1', {stores: device.stores});
  assert.equal(again.module('settings').exportForSync().values.futureSetting, 'kept', 'kept across a restart');
});

test('a value this version cannot hold for a known setting is published as it came', () => {
  const device = peer('Newer enum', 'http://127.0.0.1:1');
  const settings = device.module('settings');
  settings.mergeFromSync({values: {theme: 'sepia'}, meta: {theme: 7}, tieBreakers: {theme: 'z'}});
  assert.notEqual(settings.getSettings().theme, 'sepia', 'never applied');
  assert.equal(settings.exportForSync().values.theme, 'sepia');
  settings.setSettings({theme: 'dark'});
  assert.equal(settings.exportForSync().values.theme, 'dark', 'a change here wins with its newer clock');
});

test('runner.flush saves a pending store now', async () => {
  const device = peer('Flush', 'http://127.0.0.1:1');
  device.module('bookmarks').saveFavorite('https://example.org/flushed', 'Flushed');
  assert.equal(device.stores['bookmarks.json'], undefined, 'still debounced');
  await new Promise(done => device.context.__call('runner.flush', '[]', done));
  assert.match(Buffer.from(device.stores['bookmarks.json']).toString(), /flushed/);
});

test('a call is saved before it answers', async () => {
  const device = peer('Saved', 'http://127.0.0.1:1');
  const answer = await new Promise(done => device.context.__call('bookmarks.saveFavorite', '["https://example.org/kept","Kept"]', (ok, value) => done({ok, value})));
  assert.equal(answer.ok, true);
  const saved = JSON.parse(Buffer.from(device.stores['bookmarks.json']).toString());
  assert.deepEqual(saved.items.map(item => item.url), ['https://example.org/kept']);
});

// The browser holds its whole Sync lane until a call answers, so every call answers: a failure
// after the method returned (saving, or a result JSON can't carry) is still a reply.
test('a call answers even when saving or sending its result fails', async () => {
  const device = peer('Answers', 'http://127.0.0.1:1');
  const call = (method, args) => Promise.race([
    new Promise(done => device.context.__call(method, args, (ok, value) => done({ok, value}))),
    new Promise(done => setTimeout(() => done('never answered'), 2000)),
  ]);
  device.module('bookmarks').exportForSync = () => ({count: 1n});
  const unsendable = await call('bookmarks.exportForSync', '[]');
  assert.equal(unsendable.ok, false, JSON.stringify(unsendable));
  const electron = device.context.__require('shim:electron');
  const flush = electron.__flush;
  electron.__flush = () => { throw new Error('disk full'); };
  try {
    const unsaved = await call('bookmarks.saveFavorite', '["https://example.org/unsaved","Unsaved"]');
    assert.deepEqual(unsaved, {ok: false, value: 'disk full'});
    const flushed = await call('runner.flush', '[]');
    assert.deepEqual(flushed, {ok: false, value: 'disk full'});
  } finally {
    electron.__flush = flush;
  }
});

test('Recently closed is only there with the Spaces switch on', async () => {
  const worker = await createSyncFixture();
  try {
    const device = peer('Closes', worker.url);
    assert.equal((await device.sync.startNew({handle: 'closer'})).ok, true);
    const call = (method, args = []) => new Promise(done => device.context.__call(method, JSON.stringify(args), (ok, value) => done({ok, value: JSON.parse(value)})));
    const item = {id: 'row-1', url: 'https://example.org/closed', title: 'Closed', closedAt: Date.now(), spaceId: null};
    assert.equal((await call('closed.add', [item])).value, false);
    assert.deepEqual((await call('closed.inbox')).value, []);
    device.sync.setSyncSpaces(true);
    assert.equal((await call('closed.add', [item])).value, true);
    const own = device.module('synced-closed').rebind(device.sync.sharedContext().accountId).data.devices;
    assert.deepEqual(Object.values(own).flatMap(entry => [...entry.items]).map(row => row.id), ['row-1']);
    // Clear all needs only Sync on, as on the iPhone: this phone's entry empties with the switch off.
    device.sync.setSyncSpaces(false);
    await call('closed.clear');
    const cleared = device.module('synced-closed').rebind(device.sync.sharedContext().accountId).data.devices;
    assert.deepEqual(Object.values(cleared).flatMap(entry => [...entry.items]), []);
  } finally {
    await worker.close();
  }
});

test('a pairing code survives the save after its own call', async () => {
  const worker = await createSyncFixture();
  try {
    const device = peer('Pairs', worker.url);
    await device.sync.startNew({handle: 'tester'});
    device.sync.resetRequestWindowForTest();
    const call = (method, args = []) => new Promise(done => device.context.__call(method, JSON.stringify(args), (ok, value) => done({ok, value: JSON.parse(value)})));
    const {value} = await call('sync.beginPairing');
    assert.equal(value.ok, true);
    await call('bookmarks.listBookmarks');
    assert.equal((await call('sync.pairingState')).value.active, true);
    const other = peer('Joins', worker.url);
    assert.equal((await other.sync.joinWithCode(value.code)).ok, true);
  } finally {
    await worker.close();
  }
});
