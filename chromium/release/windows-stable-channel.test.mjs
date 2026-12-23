// Blanc for Windows: who is offered which release, and the command that says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import {addRelease, describe, setRollout, withdraw} from './windows-stable-channel.mjs';
import {randomPlace, offerFor, placeOf, stableAnswer, turnFor, validateStable} from '../../cloudflare/update-worker/src/stable.js';
import {answerFor} from '../../cloudflare/update-worker/src/worker.js';

const read = file => fs.readFileSync(new URL('../../' + file, import.meta.url), 'utf8');
const committed = JSON.parse(read('cloudflare/update-worker/src/stable.json'));
const beta = JSON.parse(read('cloudflare/update-worker/src/release.json'));
const key = crypto.createHash('sha256').update(fs.readFileSync(new URL('../windows/keys/crx-public.der', import.meta.url))).digest('hex');
const record = (version, sha = 'ab') => ({version, sha256: sha.repeat(32), size: 1000, run: 'mini_installer.exe', publisherKeySha256: key});
const empty = {appId: committed.appId, releases: [], withdrawn: []};
const places = [...Array(100).keys()];
const reached = (data, app) => places.filter(p => offerFor(app, p, data)).length;
const OLD = '161.0.8219.980', NEW = '161.0.8219.985', NEXT = '161.0.8219.990';
const two = addRelease(addRelease(empty, record(OLD), 100), record(NEW, 'cd'), 25);

test('the committed data is valid, with its own app id, and the build uses the same one', () => {
  validateStable(committed);
  assert.notEqual(committed.appId, beta.appId);
  assert.ok(read('chromium/blanc/branding/win-release/updater.gni').includes(`browser_appid = "${committed.appId}"`));
});
test('every rollout reaches exactly its share, and widening never drops anyone', () => {
  for (const version of [OLD, NEW, NEXT, '162.0.9000.7', '2.0.0.1']) {
    assert.deepEqual(places.map(p => turnFor(p, version)).sort((a, b) => a - b), places, version);
  }
  for (const share of [0, 1, 5, 25, 50, 99, 100]) assert.equal(reached(setRollout(two, share), {version: OLD}), share);
  const first = version => places.filter(p => turnFor(p, version) < 25).join();
  assert.notEqual(first(NEW), first(NEXT), 'the same people are not always first');
});
test('asking by hand, installing and a withdrawn version skip the wait; 0% stops everyone', () => {
  const late = places.find(p => turnFor(p, NEW) >= 25);
  const offer = (app, data = two) => offerFor(app, late, data)?.version;
  assert.equal(offer({version: OLD}), undefined);
  assert.equal(offer({version: OLD, installsource: 'ondemand'}), NEW);
  assert.equal(offer({version: '0.0.0.0'}), NEW);
  assert.equal(offer({version: OLD}, withdraw(two, OLD)), NEW);
  const paused = setRollout(two, 0);
  assert.equal(offer({version: OLD, installsource: 'ondemand'}, paused), undefined);
  assert.equal(offer({version: '0.0.0.0'}, paused), OLD, 'a new installation gets the last good release');
});
test('a withdrawn release is offered to no one, and its people get the next one first', () => {
  const gone = withdraw(two, NEW);
  assert.equal(gone.releases[0].rollout, 0);
  assert.equal(offerFor({version: NEW, installsource: 'ondemand'}, 0, gone), null, 'never a lower version');
  assert.equal(offerFor({version: '0.0.0.0'}, 0, gone).version, OLD);
  assert.throws(() => setRollout(gone, 50), /withdrawn/);
  const fixed = addRelease(gone, record(NEXT, 'ef'), 1);
  assert.equal(reached(fixed, {version: NEW}), 100);
  assert.equal(reached(fixed, {version: OLD}), 1);
  assert.match(describe(fixed), /990: offered to 1%[\s\S]*985: withdrawn/);
});
test('someone far behind gets the last full release while the newest rolls out', () => {
  const versions = places.map(p => offerFor({version: '161.0.8219.900'}, p, two).version);
  assert.equal(versions.filter(v => v === NEW).length, 25);
  assert.equal(versions.filter(v => v === OLD).length, 75);
});
test('a place is given once, kept, and is all the server remembers of anyone', () => {
  assert.deepEqual(stableAnswer({version: OLD}, two, () => 42).cohort, 'place:42');
  assert.deepEqual(stableAnswer({version: OLD, cohort: 'place:7'}, two, () => 42).cohort, 'place:7');
  for (const bad of ['place:100', 'place:07', 'x', '', undefined, 7]) assert.equal(placeOf(bad), null);
  assert.match(stableAnswer({version: OLD}, two).cohort, /^place:\d{1,2}$/);
});
test('the beta is answered exactly as before and never sees a stable release', () => {
  const app = {appid: beta.appId, version: '1.0.0.0', updatecheck: {}};
  assert.deepEqual(answerFor(app, beta, two), answerFor(app, beta));
  assert.equal(answerFor(app, beta, two).updatecheck.nextversion, beta.version);
  assert.equal(answerFor(app, beta, two).cohort, undefined);
  const stable = answerFor({...app, appid: empty.appId.toUpperCase()}, beta, two, () => 0);
  assert.equal(stable.updatecheck.nextversion, NEW === stable.updatecheck.nextversion ? NEW : OLD);
  assert.equal(answerFor({...app, appid: empty.appId}, beta, empty).updatecheck.status, 'noupdate');
});
test('bad data and bad changes are refused', () => {
  assert.throws(() => addRelease(two, record(NEW), 5), /higher/);
  assert.throws(() => addRelease(withdraw(two, NEW), record('161.0.8219.984'), 5), /higher/);
  assert.throws(() => addRelease(two, {...record(NEXT), publisherKeySha256: '0'}, 5), /publisher key/);
  for (const value of [-1, 101, 2.5, 'x', '']) assert.throws(() => setRollout(two, value), /0 to 100/);
  assert.throws(() => setRollout(empty, 5), /no release/);
  assert.throws(() => withdraw(two, '1.2.3.4'), /on offer/);
  assert.throws(() => validateStable({...two, releases: [...two.releases].reverse()}), /newest to oldest/);
});

test('an installation\'s place is any of the hundred, equally likely', () => {
  const draws = [127, 100, 99, 0];
  assert.equal(randomPlace(() => draws.shift()), 99);
  assert.equal(randomPlace(() => draws.shift()), 0);
  const seen = new Set();
  for (let draw = 0; draw < 128; draw++) { const next = [draw, 0]; seen.add(randomPlace(() => next.shift())); }
  assert.equal(seen.size, 100);
  for (let i = 0; i < 200; i++) assert.ok(Number.isInteger(randomPlace()) && randomPlace() < 100);
});
