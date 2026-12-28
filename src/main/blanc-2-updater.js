'use strict';

// Downloads and starts Blanc 2, beside Blanc 1's own updater (updater.js) and
// never through it. A second electron-updater instance shares two things with
// the first, so both are handled here:
//
// - the download folder, which either one empties: Blanc 2 gets a folder inside
//   Blanc 1's, so Blanc 1's uninstaller still finds it;
// - on a Mac, the one native updater an app has: whichever update pointed it at
//   a file last is the one it installs, so Blanc 2 points it again at the click.
//
// Nothing installs on quit. Only install() installs, and only what download()
// checked.

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { createDownloadStallWatchdog } = require('./updater-download');
const { createWindowsUpdateTrustGate } = require('./windows-update-trust');

/**
 * @param {object} options
 * @param {import('./blanc-2-offer').Offer} options.offer
 * @param {(fraction: number) => void} options.onProgress 0 to 1, then -1 when it ends
 * @param {() => () => void} options.holdBlanc1 keeps Blanc 1's own update from
 *   installing as Blanc quits; returns the way back
 * @param {boolean} options.reopen Mac: false in the packaged smoke, because the
 *   new Blanc would open with the computer's own profile
 */
function createBlanc2Updater({
  offer,
  platform = process.platform,
  logger = console,
  onProgress = () => {},
  holdBlanc1 = () => () => {},
  reopen = true,
  library = require('electron-updater'),
  createGate = createWindowsUpdateTrustGate,
  createWatchdog = createDownloadStallWatchdog,
}) {
  class Blanc2Provider extends library.Provider {
    constructor(_options, _updater, runtimeOptions) { super(runtimeOptions); }

    async getLatestVersion() {
      const { url, size, sha512 } = offer.file;
      return { version: offer.version, files: [{ url, size, sha512 }], path: url, sha512 };
    }

    resolveFiles(info) {
      return info.files.map((file) => ({ url: new URL(file.url), info: file }));
    }
  }

  const windows = platform === 'win32';
  const Updater = windows ? library.NsisUpdater : library.MacUpdater;
  const updater = new Updater({ provider: 'custom', updateProvider: Blanc2Provider });
  updater.logger = logger;
  updater.autoDownload = false;
  updater.autoInstallOnAppQuit = false;
  updater.allowDowngrade = false;
  updater.disableDifferentialDownload = true;
  updater.disableWebInstaller = true;
  const config = updater.configOnDisk;
  updater.configOnDisk = {
    get value() {
      return config.value.then((values) => ({
        ...values, updaterCacheDirName: path.join(values.updaterCacheDirName ?? 'blanc-updater', 'blanc-2'),
      }));
    },
  };

  let downloaded = null; // the checked file
  let watchdog = null;
  const gate = windows ? createGate({ autoUpdater: updater, logger, installOnQuit: false }) : null;
  if (gate) {
    updater.verifyUpdateCodeSignature = (publishers, file) => {
      watchdog?.disarm(); // the bytes are here; checking them has its own limit
      return gate.verifySignature(publishers, file);
    };
  }
  updater.on('download-progress', ({ percent }) => {
    watchdog?.touch();
    if (Number.isFinite(percent)) onProgress(percent / 100);
  });

  const isReady = () => downloaded !== null && (!gate || gate.isReady());

  async function discard() {
    downloaded = null;
    gate?.invalidate();
    updater.closeServerIfExists?.();
    await updater.downloadedUpdateHelper?.clear();
  }

  async function download() {
    downloaded = null;
    const found = await updater.checkForUpdates();
    if (found?.isUpdateAvailable !== true) throw new Error(`Blanc ${offer.version} can't be installed here`);
    let file;
    watchdog = createWatchdog({ onStall: () => found.cancellationToken.cancel() });
    watchdog.arm();
    try {
      [file] = await updater.downloadUpdate(found.cancellationToken);
    } finally {
      watchdog.disarm();
      onProgress(-1);
    }
    const { size } = await fs.promises.stat(file);
    if (size !== offer.file.size) {
      await discard();
      throw new Error(`Blanc ${offer.version} is ${size} bytes, not ${offer.file.size}`);
    }
    const refused = gate ? await gate.acceptDownloaded({ downloadedFile: file }) : null;
    if (refused !== null) throw new Error(refused);
    downloaded = file;
  }

  // The question can stay open for days, and the library only looks whether a
  // file it downloaded is still there.
  async function checkAgain() {
    const hash = createHash('sha512');
    try {
      for await (const chunk of fs.createReadStream(downloaded)) hash.update(chunk);
      if (hash.digest('base64') === offer.file.sha512) return;
    } catch (error) {
      logger.warn(`[blanc 2] ${error?.message ?? error}`);
    }
    await discard();
    throw new Error(`Blanc ${offer.version} changed since it was downloaded`);
  }

  // The library's own quitAndInstall() on a Mac installs whatever the native
  // updater holds, and leaves a listener behind when that fails.
  async function installOnMac() {
    const { app, autoUpdater: native } = require('electron');
    await updater.downloadUpdate(); // already here: this only serves it again
    const served = `http://127.0.0.1:${updater.server.address().port}/`;
    await new Promise((resolve, reject) => {
      const settle = (finish) => (value) => {
        native.removeListener('update-downloaded', taken);
        native.removeListener('error', failed);
        native.removeListener('update-not-available', refused);
        finish(value);
      };
      const failed = settle(reject);
      const refused = () => failed(new Error(`macOS did not accept Blanc ${offer.version}`));
      const done = settle(resolve);
      const taken = (_event, _notes, _name, _date, url) => {
        // Blanc 1's own update can still finish here. That one isn't ours.
        if (String(url).startsWith(served)) done();
      };
      native.on('update-downloaded', taken);
      native.on('error', failed);
      native.on('update-not-available', refused);
      native.checkForUpdates();
    });
    if (reopen) native.quitAndInstall();
    else app.quit();
  }

  // The library's own quitAndInstall() quits before it knows whether the
  // installer started. The arguments are the ones it passes.
  async function installOnWindows() {
    const { app, autoUpdater: native } = require('electron');
    await updater.spawnLog(downloaded, ['--updated', '/S', '--force-run']);
    native.emit('before-quit-for-update');
    app.quit();
  }

  /** Resolves once Blanc has been asked to quit; rejects if it goes on running. */
  async function install() {
    if (!isReady()) throw new Error(`Blanc ${offer.version} has not been downloaded`);
    const release = holdBlanc1();
    try {
      await checkAgain();
      await (windows ? installOnWindows() : installOnMac());
    } catch (error) {
      release();
      throw error;
    }
  }

  return { download, install, discard, isReady };
}

module.exports = { createBlanc2Updater };
