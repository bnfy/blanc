'use strict';

// The updater that carries Blanc 2 beside Blanc 1's own (spec 2026-12-28).
// This runs the real electron-updater; only Electron, the network and the
// Windows signature check are stand-ins.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blanc-2-updater-'));
// The library keeps downloads in the system's cache folder: use one of ours.
const saved = {};
for (const name of ['HOME', 'USERPROFILE', 'LOCALAPPDATA', 'XDG_CACHE_HOME']) {
  saved[name] = process.env[name];
  process.env[name] = root;
}
const cache = path.join(process.platform === 'darwin' ? path.join(root, 'Library', 'Caches') : root, 'blanc-updater');
const resources = path.join(root, 'resources');
fs.mkdirSync(resources);
fs.writeFileSync(path.join(resources, 'app-update.yml'), 'provider: github\nowner: bnfy\nrepo: blanc\nupdaterCacheDirName: blanc-updater\npublisherName:\n  - Bananify Creative\n');
const savedResources = process.resourcesPath;
Object.defineProperty(process, 'resourcesPath', { value: resources, configurable: true });
// The Mac file is for Apple silicon, wherever these tests run.
const savedArch = Object.getOwnPropertyDescriptor(process, 'arch');
Object.defineProperty(process, 'arch', { ...savedArch, value: 'arm64' });

const native = Object.assign(new EventEmitter(), {
  feed: null, checks: 0, quits: 0,
  setFeedURL(options) { this.feed = options; },
  checkForUpdates() { this.checks += 1; },
  quitAndInstall() { this.quits += 1; this.emit('before-quit-for-update'); },
});
const app = Object.assign(new EventEmitter(), {
  isPackaged: true, quits: 0,
  whenReady: async () => {}, getVersion: () => '1.57.0', getName: () => 'Blanc',
  getPath: () => root, quit() { this.quits += 1; },
});
const electronId = require.resolve('electron');
const savedElectron = require.cache[electronId];
require.cache[electronId] = { id: electronId, filename: electronId, loaded: true, exports: { app, autoUpdater: native, session: { fromPartition: () => ({}) }, net: {} } };

const library = require('electron-updater');
const { CancellationError } = require('builder-util-runtime');
const { createWindowsUpdateTrustGate } = require('../../src/main/windows-update-trust');
const { createBlanc2Updater } = require('../../src/main/blanc-2-updater');

test.after(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  }
  Object.defineProperty(process, 'resourcesPath', { value: savedResources, configurable: true });
  Object.defineProperty(process, 'arch', savedArch);
  if (savedElectron) require.cache[electronId] = savedElectron; else delete require.cache[electronId];
  fs.rmSync(root, { recursive: true, force: true });
});

const BYTES = Buffer.from('the new browser');
const sha512 = (bytes) => createHash('sha512').update(bytes).digest('base64');
const quiet = { info() {}, warn() {}, error() {}, debug() {} };

function make(t, { platform = 'darwin', bytes = BYTES, size = BYTES.length, hash = sha512(BYTES), signature = null, hang = false, ...options } = {}) {
  fs.rmSync(cache, { recursive: true, force: true });
  native.removeAllListeners();
  app.removeAllListeners();
  Object.assign(native, { feed: null, checks: 0, quits: 0 });
  app.quits = 0;
  const seen = { requests: [], spawned: [], updater: null, stall: null };
  const executor = {
    async download(url, destination, { sha512: expected, onProgress, cancellationToken }) {
      seen.requests.push(url.href);
      if (hang) await new Promise((_, reject) => cancellationToken.onCancel(() => reject(new CancellationError())));
      onProgress?.({ percent: 50, transferred: 1, total: 2, bytesPerSecond: 1 });
      if (sha512(bytes) !== expected) throw Object.assign(new Error('sha512 checksum mismatch'), { code: 'ERR_CHECKSUM_MISMATCH' });
      fs.writeFileSync(destination, bytes);
    },
  };
  const observed = (Updater) => class extends Updater {
    constructor(...args) { super(...args); this.httpExecutor = executor; seen.updater = this; }
    async spawnLog(file, args) { seen.spawned.push([path.basename(file), ...args]); if (seen.spawnError) throw seen.spawnError; return true; }
  };
  const name = platform === 'win32' ? 'Blanc-2-Move-2.0.0.exe' : 'Blanc-2.0.0-mac-arm64.zip';
  const offer = {
    version: '2.0.0', share: 10, signIns: true, passkeys: true, packages: null,
    file: { url: `https://github.com/bnfy/blanc/releases/download/v2.0.0/${name}`, size, sha512: hash },
  };
  const blanc2 = createBlanc2Updater({
    offer, platform, logger: quiet,
    library: { ...library, Provider: library.Provider, MacUpdater: observed(library.MacUpdater), NsisUpdater: observed(library.NsisUpdater) },
    createGate: (gate) => createWindowsUpdateTrustGate({ ...gate, verify: async () => signature }),
    createWatchdog: ({ onStall }) => { seen.stall = onStall; return { arm() {}, touch() {}, disarm() {} }; },
    ...options,
  });
  t.after(() => seen.updater.closeServerIfExists?.());
  return { blanc2, seen, offer, file: path.join(cache, 'blanc-2', 'pending', name) };
}

test('it never downloads, installs on quit, or takes a partial file by itself', (t) => {
  for (const platform of ['darwin', 'win32']) {
    const { seen, blanc2 } = make(t, { platform });
    const { updater } = seen;
    assert.notEqual(updater, library.autoUpdater);
    assert.equal(updater.autoDownload, false);
    assert.equal(updater.autoInstallOnAppQuit, false);
    assert.equal(updater.allowDowngrade, false);
    assert.equal(updater.disableDifferentialDownload, true);
    assert.equal(updater.disableWebInstaller, true);
    assert.equal(blanc2.isReady(), false);
  }
});

test('it downloads the offer\'s file and nothing else', async (t) => {
  for (const platform of ['darwin', 'win32']) {
    const fractions = [];
    const { blanc2, seen, offer, file } = make(t, { platform, onProgress: (fraction) => fractions.push(fraction) });
    await blanc2.download();
    assert.deepEqual(seen.requests, [offer.file.url]);
    assert.deepEqual(fs.readFileSync(file), BYTES);
    assert.equal(blanc2.isReady(), true);
    assert.deepEqual(fractions, [0.5, -1], 'the progress bar is cleared at the end');
    assert.deepEqual([seen.spawned.length, native.checks, native.quits, app.quits], [0, 0, 0, 0], 'nothing is installed');
  }
});

test('Blanc 1\'s own waiting update is left alone', async (t) => {
  const { blanc2 } = make(t);
  const own = path.join(cache, 'pending');
  fs.mkdirSync(own, { recursive: true });
  fs.writeFileSync(path.join(own, 'Blanc-1.58.0.zip'), 'blanc 1');
  fs.writeFileSync(path.join(own, 'update-info.json'), JSON.stringify({ fileName: 'Blanc-1.58.0.zip', sha512: 'x' }));
  await blanc2.download();
  await blanc2.discard();
  assert.deepEqual(fs.readdirSync(own).sort(), ['Blanc-1.58.0.zip', 'update-info.json']);
});

test('a wrong or cut-off file is refused and removed', async (t) => {
  for (const change of [{ bytes: Buffer.from('something else') }, { bytes: BYTES.subarray(0, 4) }, { size: BYTES.length + 1 }]) {
    const { blanc2, file } = make(t, change);
    await assert.rejects(blanc2.download());
    assert.equal(blanc2.isReady(), false);
    assert.equal(fs.existsSync(file), false);
    await assert.rejects(blanc2.install());
    assert.equal(native.checks + native.quits, 0);
  }
});

test('Windows refuses a file from another publisher', async (t) => {
  const { blanc2, seen } = make(t, { platform: 'win32', signature: 'installer signed by an unexpected publisher' });
  await assert.rejects(blanc2.download(), /unexpected publisher/);
  assert.equal(blanc2.isReady(), false);
  await assert.rejects(blanc2.install());
  assert.deepEqual(seen.spawned, []);
  assert.equal(app.quits, 0);
});

test('Windows checks the publisher of a file kept from an earlier launch too', async (t) => {
  const { blanc2, seen, file, offer } = make(t, { platform: 'win32', signature: 'installer signed by an unexpected publisher' });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, BYTES);
  fs.writeFileSync(path.join(path.dirname(file), 'update-info.json'), JSON.stringify({ fileName: path.basename(file), sha512: offer.file.sha512 }));
  await assert.rejects(blanc2.download(), /unexpected publisher/);
  assert.deepEqual(seen.requests, [], 'it was not downloaded again');
  assert.equal(blanc2.isReady(), false);
});

test('a download that stops moving is given up', async (t) => {
  const { blanc2, seen } = make(t, { hang: true });
  const download = blanc2.download();
  while (!seen.requests.length) await new Promise(setImmediate);
  seen.stall();
  await assert.rejects(download);
  assert.equal(blanc2.isReady(), false);
});

test('nothing installs before a download', async (t) => {
  const { blanc2 } = make(t);
  await assert.rejects(blanc2.install(), /not been downloaded/);
  assert.equal(native.checks, 0);
});

test('Windows starts the move, quits, and holds Blanc 1\'s own update back', async (t) => {
  const order = [];
  const { blanc2, seen } = make(t, { platform: 'win32', holdBlanc1: () => { order.push('held'); return () => order.push('released'); } });
  await blanc2.download();
  assert.deepEqual(order, []);
  await blanc2.install();
  await new Promise(setImmediate);
  assert.deepEqual(seen.spawned, [['Blanc-2-Move-2.0.0.exe', '--updated', '/S', '--force-run']]);
  assert.equal(app.quits, 1);
  assert.deepEqual(order, ['held']);
});

test('Windows installs nothing when the file changed after it was checked', async (t) => {
  const order = [];
  const { blanc2, seen, file } = make(t, { platform: 'win32', holdBlanc1: () => { order.push('held'); return () => order.push('released'); } });
  await blanc2.download();
  fs.writeFileSync(file, 'swapped');
  await assert.rejects(blanc2.install());
  assert.deepEqual(seen.spawned, []);
  assert.equal(app.quits, 0);
  assert.deepEqual(order, ['held', 'released']);
});

test('a Mac installs nothing when the file changed after it was checked', async (t) => {
  for (const later of ['something else', Buffer.from(BYTES).fill(120)]) {
    const order = [];
    const { blanc2, file } = make(t, { holdBlanc1: () => { order.push('held'); return () => order.push('released'); } });
    await blanc2.download();
    fs.writeFileSync(file, later);
    await assert.rejects(blanc2.install(), /changed/);
    assert.equal(native.checks + native.quits, 0);
    assert.equal(blanc2.isReady(), false, 'the next check downloads it again');
    assert.equal(fs.existsSync(file), false);
    assert.deepEqual(order, ['held', 'released']);
  }
});

test('Windows goes on running when the installer does not start', async (t) => {
  const order = [];
  const { blanc2, seen } = make(t, { platform: 'win32', holdBlanc1: () => { order.push('held'); return () => order.push('released'); } });
  await blanc2.download();
  seen.spawnError = Object.assign(new Error('spawn EPERM'), { code: 'EPERM' });
  await assert.rejects(blanc2.install(), /EPERM/);
  await new Promise(setImmediate);
  assert.equal(app.quits, 0);
  assert.deepEqual(order, ['held', 'released']);
  seen.spawnError = null;
  await blanc2.install();
  assert.equal(app.quits, 1, 'it can be tried again');
});

test('quitting for the move is announced, as for any update', async (t) => {
  const { blanc2 } = make(t, { platform: 'win32' });
  let announced = 0;
  native.on('before-quit-for-update', () => { announced += 1; assert.equal(app.quits, 0); });
  await blanc2.download();
  await blanc2.install();
  assert.equal(announced, 1);
});

test('a Mac installs Blanc 2 even when Blanc 1\'s own update landed after it', async (t) => {
  const { blanc2, seen } = make(t);
  await blanc2.download();
  // Both use the one updater macOS gives an app: Blanc 1's update points it at
  // its own file, and says that one has been downloaded.
  native.setFeedURL({ url: 'http://127.0.0.1:1' });
  native.emit('update-downloaded', {}, '', '1.58.0', null, 'http://127.0.0.1:1/blanc-1.zip');
  const installed = blanc2.install();
  while (!native.checks) await new Promise(setImmediate);
  const served = `http://127.0.0.1:${seen.updater.server.address().port}`;
  assert.equal(native.feed.url, served);
  native.emit('update-downloaded', {}, '', '1.58.0', null, 'http://127.0.0.1:1/blanc-1.zip');
  await new Promise(setImmediate);
  assert.equal(native.quits, 0, 'Blanc 1 finishing late does not restart into Blanc 1');
  native.emit('update-downloaded', {}, '', '2.0.0', null, `${served}/file.zip`);
  await installed;
  assert.equal(native.quits, 1);
  assert.equal(native.checks, 1);
});

test('the packaged smoke installs without reopening, which would use the real profile', async (t) => {
  const { blanc2, seen } = make(t, { reopen: false });
  await blanc2.download();
  const installed = blanc2.install();
  while (!native.checks) await new Promise(setImmediate);
  native.emit('update-downloaded', {}, '', '2.0.0', null, `http://127.0.0.1:${seen.updater.server.address().port}/file.zip`);
  await installed;
  assert.equal(native.quits, 0);
  assert.equal(app.quits, 1);
});

test('a Mac that cannot install it says so, gives Blanc 1 its updates back, and can try again', async (t) => {
  const order = [];
  const { blanc2, seen } = make(t, { holdBlanc1: () => { order.push('held'); return () => order.push('released'); } });
  await blanc2.download();
  const before = native.listenerCount('update-downloaded');
  const failed = blanc2.install();
  while (native.checks < 1) await new Promise(setImmediate);
  native.emit('error', new Error('code signature did not pass validation'));
  await assert.rejects(failed, /code signature/);
  assert.deepEqual(order, ['held', 'released']);
  assert.equal(native.listenerCount('update-downloaded'), before, 'nothing is left waiting to restart Blanc');
  const again = blanc2.install();
  while (native.checks < 2) await new Promise(setImmediate);
  native.emit('update-downloaded', {}, '', '2.0.0', null, `http://127.0.0.1:${seen.updater.server.address().port}/file.zip`);
  await again;
  assert.equal(native.quits, 1);
});

test('a dropped download is gone and cannot be installed', async (t) => {
  const { blanc2, file } = make(t);
  await blanc2.download();
  await blanc2.discard();
  assert.equal(fs.existsSync(file), false);
  assert.equal(blanc2.isReady(), false);
  await assert.rejects(blanc2.install());
});
