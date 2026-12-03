// Run with a preview candidate config and a new output directory. Only the
// preview test launch can stand in for release or supply a disposable source.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {NativeFixture} from './lib/fixture.mjs';
import {installDriver} from './lib/test-driver.mjs';
import {assertNodeRuntime, assertRendering} from './lib/render-guard.mjs';
import {createWorld} from './world.mjs';
import {readSettings} from './adapters/commands.mjs';
import {makeImportSource, digestTree} from './lib/profile-import-fixture.mjs';

assertNodeRuntime();
const [configFile, out] = process.argv.slice(2);
const config = JSON.parse(fs.readFileSync(configFile));
fs.mkdirSync(out);
const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-first-launch-'));
const result = {candidate: config.candidate, checks: []};
const strings = JSON.parse(fs.readFileSync(new URL('../blanc/fork-strings.json', import.meta.url)));
const text = key => strings['settings.profileImport.' + key].en;
const replacement = '--blanc-test-replacement-import';
const running = '--blanc-test-import-running';
const sourceFlag = folder => '--blanc-test-import-source=' + folder;

// Keep the test attached to its original window. Session restoration has a
// separate native check. Both Personal and the named profile are imported.
const {userData} = makeImportSource(parent, folder => fs.unlinkSync(path.join(folder, 'session.json')));
const source = sourceFlag(userData);
const before = digestTree(userData);
let fixture;
let world;
async function close() {
  if (!fixture) return;
  const current = fixture;
  fixture = null;
  const exit = await current.close();
  const log = path.join(current.directory, 'browser.log');
  if (fs.existsSync(log)) fs.copyFileSync(log, path.join(out, path.basename(current.directory) + '.log'));
  assert.equal(exit?.code, 0, 'candidate exits cleanly');
}
async function launch(name, flags) {
  await close();
  fixture = new NativeFixture();
  fixture.extraArgs = flags;
  world = createWorld(fixture);
  await fixture.launch(config, path.join(parent, name), {testHooks: true, diskAssets: false});
  await installDriver(fixture.host);
  await assertRendering(expression => fixture.host.eval(expression));
}
async function relaunch(flags) {
  fixture.extraArgs = flags;
  await world.relaunch();
}
const marker = () => world.native('profileImportState');
const favorites = () => world.api('listFavorites');
async function quiet() {
  assert.equal((await world.native('settingsSheetState')).attached, false);
  assert.ok(!(await fixture.targets()).some(t => t.url.startsWith('chrome://settings/help')));
}
async function rowWith(key) {
  // Observe the already-open sheet. Opening Settings here would hide a
  // startup regression.
  return world.waitFor(() => readSettings(world, (_, d) => {
    const status = d.find('#blancImportStatus');
    if (!status || !status.getBoundingClientRect().height) return null;
    return {status: status.textContent.trim(), button: d.find('#blancImportStart').textContent.trim()};
  }), row => row?.status === text(key), 'automatic Settings row: ' + key, 45000);
}

try {
  await launch('manual-only', [source]);
  await quiet();
  assert.deepEqual(await marker(), {});
  assert.deepEqual(await favorites(), []);
  result.checks.push('beta-like launch with a source stays manual');

  await launch('fresh', [replacement, source]);
  await rowWith('done');
  const imported = await marker();
  assert.equal(imported.firstLaunch, 'complete');
  assert.equal(Object.keys(imported.profiles).length, 2);
  const urls = (await favorites()).map(entry => entry.url);
  assert.deepEqual(urls, ['https://personal.example.com/zeta', 'https://personal.example.com/alpha']);
  await relaunch([replacement, source]);
  await quiet();
  assert.deepEqual((await marker()).profiles, imported.profiles);
  assert.deepEqual((await favorites()).map(entry => entry.url), urls);
  result.checks.push('first launch imports both profiles, second launch stays quiet and adds nothing');

  await launch('waiting', [replacement, source, running]);
  assert.equal((await rowWith('running')).button, text('retry'));
  assert.equal((await marker()).profiles, undefined);
  assert.deepEqual(await favorites(), []);
  await relaunch([replacement, source]);
  await rowWith('done');
  assert.equal((await marker()).firstLaunch, 'complete');
  result.checks.push('a running released app is refused and the next launch retries');

  await launch('declined', [replacement, source, running]);
  await rowWith('running');
  await readSettings(world, (_, d) => d.find('#blancImportDecline').click());
  await world.waitFor(marker, m => m.firstLaunch === 'declined', 'decline recorded');
  await relaunch([replacement, source]);
  await quiet();
  assert.deepEqual(await favorites(), []);
  result.checks.push('declining in the notice keeps the next launch quiet');

  const empty = path.join(parent, 'unrecognized');
  fs.mkdirSync(empty);
  await launch('failed', [replacement, sourceFlag(empty)]);
  assert.equal((await rowWith('noSource')).button, text('retry'));
  assert.deepEqual(await favorites(), []);
  await world.native('setImportSource', [userData]);
  await readSettings(world, (_, d) => d.find('#blancImportStart').click());
  await rowWith('done');
  assert.equal((await marker()).firstLaunch, 'complete');
  result.checks.push('unrecognized source leaves fresh data and the Settings retry completes');

  const named = 'profile_22222222222242228222222222222222';
  const damaged = makeImportSource(parent, folder => {
    fs.unlinkSync(path.join(folder, 'session.json'));
    fs.writeFileSync(path.join(folder, 'profiles', named, 'history.json'), '{');
  });
  const damagedBefore = digestTree(damaged.userData);
  await launch('partial', [replacement, sourceFlag(damaged.userData)]);
  assert.equal((await rowWith('partial')).button, text('retry'));
  const partial = await marker();
  assert.equal(partial.firstLaunch, 'pending');
  assert.deepEqual(Object.keys(partial.profiles), ['personal']);
  await relaunch([replacement, source]);
  await rowWith('done');
  const resumed = await marker();
  assert.equal(resumed.firstLaunch, 'complete');
  assert.deepEqual(resumed.profiles.personal, partial.profiles.personal);
  assert.ok(resumed.profiles[named]);
  assert.equal(digestTree(damaged.userData), damagedBefore);
  result.checks.push('after a partial failure the next launch fills only the missing profile');

  await launch('no-source', [replacement, sourceFlag(path.join(parent, 'absent'))]);
  await world.waitFor(marker, m => m.firstLaunch === 'no-source', 'absent source recorded');
  await quiet();
  await relaunch([replacement, source]);
  await quiet();
  assert.equal((await marker()).firstLaunch, 'no-source');
  assert.deepEqual(await favorites(), []);
  result.checks.push('absent source is silent, including when a source appears on a later launch');

  assert.equal(digestTree(userData), before);
  result.checks.push('Electron fixture remains byte-for-byte unchanged');
  await close();
  result.result = 'pass';
} catch (error) {
  result.result = error.code === 'BLANC_ENVIRONMENT_STOP' ? 'blocked-environment' : 'fail';
  result.error = String(error.stack);
  process.exitCode = 1;
} finally {
  try { await close(); } catch (error) {
    result.exitError = String(error.stack);
    result.result = 'fail';
    process.exitCode = 1;
  }
  fs.rmSync(parent, {recursive: true, force: true});
  fs.writeFileSync(path.join(out, 'result.json'), JSON.stringify(result, null, 2) + '\n');
  console.log(JSON.stringify(result));
}
