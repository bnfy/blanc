'use strict';

// When Blanc 1's updater turns to Blanc 2 (spec 2026-12-28): after its own
// check finds nothing, and never beside its own update.
const { englishT } = require('../support/english-t');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const IDS = ['electron', 'electron-updater', '../../src/main/windows-update-trust', '../../src/main/updater'].map((id) => require.resolve(id));
const tick = async () => { for (let i = 0; i < 10; i += 1) await new Promise(setImmediate); };

function load(t, { platform = 'darwin', env = {}, found = false, answer = 'none', factory } = {}) {
  const cached = IDS.map((id) => require.cache[id]);
  const host = Object.getOwnPropertyDescriptor(process, 'platform');
  const { setInterval } = global;
  const names = ['BLANC_UPDATE_CHANNEL', 'BLANC_UPDATE_STAGING_URL', 'BLANC_UPDATE_STAGING_ALLOW_HTTP', 'BLANC_UPDATE_STAGING_AUTO_INSTALL', 'BLANC_UPDATE_STAGING_STATUS_FILE', 'BLANC_2_OFFER_URL'];
  const before = names.map((name) => process.env[name]);
  let autoUpdater = null;
  t.after(() => {
    autoUpdater?.emit('error', new Error('the test is over')); // stops the download timer
    Object.defineProperty(process, 'platform', host);
    global.setInterval = setInterval;
    IDS.forEach((id, i) => { if (cached[i]) require.cache[id] = cached[i]; else delete require.cache[id]; });
    names.forEach((name, i) => { if (before[i] === undefined) delete process.env[name]; else process.env[name] = before[i]; });
  });
  names.forEach((name) => delete process.env[name]);
  Object.assign(process.env, env);
  Object.defineProperty(process, 'platform', { value: platform });
  const state = { dialogs: [], checks: [], answer, found, timer: null, deps: null, invalidated: 0 };
  global.setInterval = (callback) => { state.timer = callback; return 1; };
  const app = Object.assign(new EventEmitter(), { isPackaged: true, getVersion: () => '1.57.0', getPath: () => path.join(os.tmpdir(), 'blanc-updater-blanc-2') });
  autoUpdater = Object.assign(new EventEmitter(), {
    setFeedURL() {}, quitAndInstall() {}, install() {}, addQuitHandler() {},
    checkForUpdates: async () => ('result' in state ? state.result : state.found
      ? { isUpdateAvailable: true, updateInfo: { version: '1.58.0' }, cancellationToken: { cancel() {} } }
      : { isUpdateAvailable: false, updateInfo: { version: '1.57.0' } }),
  });
  const put = (id, exports) => { require.cache[id] = { id, filename: id, loaded: true, exports }; };
  put(IDS[0], {
    app, BrowserWindow: { getFocusedWindow: () => null, getAllWindows: () => [] },
    dialog: { showMessageBox: async (options) => { state.dialogs.push(options); return { response: 1 }; } },
  });
  put(IDS[1], { autoUpdater });
  put(IDS[2], {
    createWindowsUpdateTrustGate: ({ autoUpdater: updater }) => ({
      waitForCacheMaintenance: async () => {}, verifySignature: async () => null, isReady: () => true,
      acceptDownloaded: async () => { updater.autoInstallOnAppQuit = true; return null; },
      invalidate: () => { state.invalidated += 1; updater.autoInstallOnAppQuit = false; },
    }),
  });
  delete require.cache[IDS[3]];
  const updater = require(IDS[3]);
  updater.setupAutoUpdater({
    t: englishT,
    showIntelNotice: () => { state.dialogs.push({ message: 'the Intel notice' }); },
    createBlanc2Move: factory === undefined ? (deps) => {
      state.deps = deps;
      return { check: async (options) => { state.checks.push(options); return state.answer; }, isOffered: () => true };
    } : factory,
  });
  return { state, updater, autoUpdater };
}
const messages = ({ state }) => state.dialogs.map(({ message }) => message);

test('an automatic check that finds nothing for Blanc 1 looks for Blanc 2, quietly', async (t) => {
  const all = load(t);
  await tick();
  assert.deepEqual(all.state.checks, [{ asked: false }]);
  all.state.timer();
  await tick();
  assert.equal(all.state.checks.length, 2);
  assert.deepEqual(messages(all), []);
});

test('Blanc 1\'s own update goes first', async (t) => {
  const all = load(t, { found: true });
  await tick();
  assert.deepEqual(all.state.checks, []);
  assert.equal(all.state.deps.canStart(), false, 'it is downloading');
  await all.updater.checkForUpdatesManually();
  assert.deepEqual(messages(all), ['Downloading Blanc 1.58.0']);
  await all.state.deps.tellOwnUpdate();
  assert.deepEqual(messages(all), ['Downloading Blanc 1.58.0', 'Downloading Blanc 1.58.0']);
  all.autoUpdater.emit('update-downloaded', { version: '1.58.0' });
  await tick();
  assert.equal(all.state.deps.canStart(), false, 'it is waiting for a restart');
  all.state.timer();
  await tick();
  assert.deepEqual(all.state.checks, []);
});

test('a check by hand says one true thing', async (t) => {
  for (const [answer, said] of [
    ['none', ['You’re up to date']],
    ['downloading', ['Downloading Blanc 2']],
    ['asked-person', []],
    ['instructions', []],
    ['failed', ['Update check failed']],
    ['intel', ['the Intel notice']],
  ]) {
    await t.test(answer, async (inner) => {
      const all = load(inner, { answer });
      await tick();
      all.state.checks.length = 0;
      await all.updater.checkForUpdatesManually();
      assert.deepEqual(all.state.checks, [{ asked: true }]);
      assert.deepEqual(messages(all), said);
      assert.equal(all.state.deps.canStart(), true);
    });
  }
});

test('a copy that cannot update itself is not offered Blanc 2 by a check by hand', async (t) => {
  const all = load(t);
  await tick();
  all.state.checks.length = 0;
  all.state.result = null; // what the library answers when its updater is off
  await all.updater.checkForUpdatesManually();
  assert.deepEqual(all.state.checks, []);
  assert.deepEqual(messages(all), ['You’re up to date']);
});

test('Blanc Player has no Blanc 2', async (t) => {
  const all = load(t, { factory: null });
  await all.updater.checkForUpdatesManually();
  assert.deepEqual(messages(all), ['You’re up to date']);
  assert.equal(all.updater.isBlanc2Offered(), false);
});

test('a copy that does not update itself is never offered Blanc 2', async (t) => {
  const all = load(t, { env: { BLANC_UPDATE_CHANNEL: 'something' } });
  await tick();
  assert.equal(all.state.deps, null);
  assert.equal(all.updater.isBlanc2Offered(), false);
});

test('everyone reads the same address; only a staging copy may use another', async (t) => {
  await t.test('public', (inner) => {
    const { state, updater } = load(inner, { env: { BLANC_2_OFFER_URL: 'http://127.0.0.1:4810/mac.json' } });
    assert.equal(state.deps.offerUrl, 'https://blanc.day/updates/blanc-2/mac.json');
    assert.equal(state.deps.fileOrigin, null);
    assert.equal(state.deps.reopen, true);
    assert.equal(updater.isBlanc2Offered(), true);
  });
  const staging = { BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: 'http://127.0.0.1:4810/feed/', BLANC_UPDATE_STAGING_ALLOW_HTTP: '1' };
  await t.test('staging', (inner) => {
    const { state } = load(inner, { env: { ...staging, BLANC_2_OFFER_URL: 'http://127.0.0.1:4810/mac.json' } });
    assert.equal(state.deps.offerUrl, 'http://127.0.0.1:4810/mac.json');
    assert.equal(state.deps.fileOrigin, 'http://127.0.0.1:4810');
  });
  await t.test('staging without one', (inner) => {
    assert.equal(load(inner, { env: staging }).state.deps, null, 'a staging copy never reads the public offer');
  });
});

test('the packaged smoke records each Blanc 2 question and presses its first button', async (t) => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-2-smoke-')), 'status.json');
  t.after(() => fs.rmSync(path.dirname(file), { recursive: true, force: true }));
  const { state } = load(t, { env: {
    BLANC_UPDATE_CHANNEL: 'staging', BLANC_UPDATE_STAGING_URL: 'http://127.0.0.1:4810/feed/', BLANC_UPDATE_STAGING_ALLOW_HTTP: '1',
    BLANC_2_OFFER_URL: 'http://127.0.0.1:4810/mac.json', BLANC_UPDATE_STAGING_AUTO_INSTALL: '1', BLANC_UPDATE_STAGING_STATUS_FILE: file,
  } });
  await tick();
  assert.deepEqual(await state.deps.showDialog({ message: 'Blanc 2 is ready for you', buttons: ['Update to Blanc 2', 'Not Now'] }), { response: 0 });
  const status = () => { const { phase, error } = JSON.parse(fs.readFileSync(file, 'utf8')); return { phase, error }; };
  assert.deepEqual(status(), { phase: 'blanc2-asked', error: 'Blanc 2 is ready for you' });
  await state.deps.showDialog({ message: 'Blanc 2 isn’t available right now' });
  assert.deepEqual(status(), { phase: 'blanc2-told', error: 'Blanc 2 isn’t available right now' });
  assert.equal(state.dialogs.length, 0);
  assert.equal(state.deps.reopen, false);
});

test('Blanc 1\'s own update cannot install beside the move, and comes back if the move fails', async (t) => {
  await t.test('Mac', async (inner) => {
    const { state, autoUpdater } = load(inner);
    assert.equal(autoUpdater.autoInstallOnAppQuit, true);
    const release = state.deps.holdBlanc1();
    assert.equal(autoUpdater.autoInstallOnAppQuit, false);
    release();
    assert.equal(autoUpdater.autoInstallOnAppQuit, true);
  });
  await t.test('Windows', async (inner) => {
    const { state, autoUpdater } = load(inner, { platform: 'win32', found: true });
    await tick();
    autoUpdater.emit('update-available', { version: '1.58.0' });
    autoUpdater.emit('update-downloaded', { version: '1.58.0' });
    await tick();
    assert.equal(autoUpdater.autoInstallOnAppQuit, true);
    state.invalidated = 0;
    const release = state.deps.holdBlanc1();
    assert.equal(autoUpdater.autoInstallOnAppQuit, false);
    assert.equal(state.invalidated, 1, 'a check still running cannot arm it again');
    release();
    state.dialogs.length = 0;
    state.timer();
    await tick();
    autoUpdater.emit('update-downloaded', { version: '1.58.0' });
    await tick();
    assert.equal(autoUpdater.autoInstallOnAppQuit, true, 'the next check brings it back');
    assert.deepEqual(state.dialogs.map(({ message }) => message), ['Update 1.58.0 downloaded']);
  });
});
