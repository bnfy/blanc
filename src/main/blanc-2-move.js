'use strict';

// Offers Blanc 2 and starts the move (spec
// docs/superpowers/specs/2026-12-28-blanc-1-to-blanc-2-upgrade-design.md).
// blanc-2-offer.js says who is offered it, blanc-2-updater.js downloads and
// installs. This asks the person in between: nothing installs without a click,
// and a click reads the offer once more, so a pause reaches a finished
// download too.

const crypto = require('node:crypto');
const { decide, parseOffer } = require('./blanc-2-offer');

// Automatic checks run every half hour, and the file is about 200 MB.
const RETRY_MS = 24 * 60 * 60 * 1000;

const sameFile = (a, b) => Boolean(a && b)
  && a.version === b.version && a.file.url === b.file.url && a.file.size === b.file.size && a.file.sha512 === b.file.sha512;
const sameWords = (a, b) => a.signIns === b.signIns && a.passkeys === b.passkeys;

/**
 * @param {object} options
 * @param {() => Promise<string|null>} options.readOffer null when there is no
 *   offer file; rejects when the server can't be reached
 * @param {{data: {place: ?number, declinedAt: number, failed: ?{sha512: string, at: number}}, update: Function}} options.store
 * @param {() => {usesUblock: boolean, hasPasskeys: boolean}} options.context
 * @param {() => boolean} options.canStart false while Blanc 1 has its own update
 * @param {() => Promise} options.tellOwnUpdate says what that update is doing
 * @param {(words: {offer, asked: boolean, intro: string, notes: string[]}) => Promise} options.instruct
 *   Linux: shows how to install the package (blanc-2-linux.js)
 */
function createBlanc2Move({
  readOffer, store, makeUpdater, showDialog, t, context, canStart, tellOwnUpdate, instruct,
  platform = process.platform, arch = process.arch, translated = false,
  fileOrigin = null, now = Date.now, logger = console,
}) {
  let latest = null; // the last offer read
  let job = null; // { offer, updater, downloading, asked }
  let asking = false;

  async function read() {
    latest = parseOffer(await readOffer(), { platform, fileOrigin });
    return latest;
  }

  function place() {
    const kept = store.data.place;
    if (Number.isInteger(kept) && kept >= 0 && kept < 100) return kept;
    const made = crypto.randomInt(100);
    store.update((data) => { data.place = made; });
    return made;
  }

  const decision = (offer, asked) => decide({
    offer, platform, arch, translated, asked, place: place(), declinedAt: store.data.declinedAt, now: now(),
  });
  // Whether this very file is still the one to install.
  const stillOffered = ({ offer }) => sameFile(latest, offer) && decision(latest, true).action === 'download';

  // An automatic try of a file that just failed would only fetch it all again.
  function failedLately({ file }) {
    const { sha512, at } = store.data.failed ?? {};
    const since = now() - at;
    return sha512 === file.sha512 && since >= 0 && since < RETRY_MS;
  }

  const sayUnavailable = () => showDialog({
    type: 'info', message: t('move.unavailable.message'), detail: t('move.unavailable.detail'),
  });

  // Only what concerns this person.
  function words(offer) {
    const { usesUblock, hasPasskeys } = context();
    return {
      intro: t(offer.signIns ? 'move.ready.detail' : 'move.ready.detailNoSignIns'),
      notes: [
        t(platform === 'linux' ? 'move.linux.protected' : 'move.ready.player'),
        usesUblock && t('move.ready.ublock'),
        hasPasskeys && !offer.passkeys && t('move.ready.passkeys'),
      ].filter(Boolean),
    };
  }

  // Automatic checks run every half hour: after an answer they wait a week.
  const rest = () => store.update((data) => { data.declinedAt = now(); });

  /** False when the words changed since the person read them. */
  async function install(current) {
    try {
      await read();
    } catch (error) {
      await showDialog({ type: 'warning', message: t('update.checkFailed.message'), detail: error.message });
      return true;
    }
    if (!stillOffered(current)) {
      await current.updater.discard();
      await sayUnavailable();
      return true;
    }
    // It arrived while the question was open. The file stays for afterwards.
    if (!canStart()) {
      await tellOwnUpdate();
      return true;
    }
    if (!sameWords(latest, current.offer)) return false;
    rest(); // should it fail, or a page keep Blanc open
    try {
      await current.updater.install();
    } catch (error) {
      logger.error(`[blanc 2] could not start the move: ${error?.stack ?? error}`);
      await sayUnavailable();
    }
    return true;
  }

  /** `latest` names the same file as `current`, perhaps with newer words. */
  async function ask(current) {
    if (asking) return;
    asking = true;
    try {
      let answered = false;
      while (!answered) {
        current.offer = latest;
        const { intro, notes } = words(current.offer);
        const { response } = await showDialog({
          type: 'info',
          buttons: [t('move.update'), t('move.later')],
          defaultId: 0,
          noLink: true, // ordinary buttons on Windows
          cancelId: 1, // Esc and closing mean Not Now; Electron's default is the first button
          message: t('move.ready.message'),
          detail: [intro, ...notes].join('\n\n'),
        });
        if (response !== 0) {
          rest();
          return;
        }
        answered = await install(current);
      }
    } finally {
      asking = false;
    }
  }

  async function download(current, previous) {
    try {
      if (previous?.updater && sameFile(previous.offer, current.offer)) current.updater = previous.updater;
      else {
        // Both would use the same folder.
        await previous?.updater?.discard();
        current.updater = makeUpdater(current.offer);
      }
      await current.updater.download();
    } catch (error) {
      current.downloading = false;
      store.update((data) => { data.failed = { sha512: current.offer.file.sha512, at: now() }; });
      logger.error(`[blanc 2] download failed: ${error?.stack ?? error}`);
      if (current.asked) {
        await showDialog({
          type: 'warning',
          message: t('update.failed.message'),
          detail: t('update.failed.detail', { error: error?.message ?? error, command: t('menu.checkForUpdates') }),
        });
      }
      return;
    }
    current.downloading = false;
    if (store.data.failed) store.update((data) => { data.failed = null; });
    // Blanc 1's own update goes first; the next check asks about this file.
    if (!canStart()) return;
    if (stillOffered(current)) {
      await ask(current);
      return;
    }
    // Replaced or paused meanwhile. Whoever asked was told it was downloading.
    if (await check({ asked: current.asked }) === 'none' && current.asked) await sayUnavailable();
  }

  /** Reads the offer and does what it says. A download goes on after this returns. */
  async function check({ asked = false } = {}) {
    let offer;
    try {
      offer = await read();
    } catch (error) {
      logger.warn(`[blanc 2] could not read the offer: ${error?.message ?? error}`);
      return 'failed';
    }
    const { action, reason } = decision(offer, asked);
    if (action === 'none') return reason === 'intel' ? 'intel' : 'none';
    if (asking) return 'asked-person';
    if (!canStart()) return 'none';
    if (action === 'instructions') {
      asking = true;
      try {
        await instruct({ offer, asked, ...words(offer) });
      } finally {
        asking = false;
        rest();
      }
      return 'instructions';
    }
    if (job?.downloading) {
      job.asked ||= asked;
      return 'downloading';
    }
    if (job && sameFile(job.offer, offer) && job.updater?.isReady()) {
      await ask(job);
      return 'asked-person';
    }
    if (!asked && failedLately(offer)) return 'none';
    const previous = job;
    job = { offer, updater: null, downloading: true, asked };
    download(job, previous).catch((error) => logger.error(`[blanc 2] ${error?.stack ?? error}`));
    return 'downloading';
  }

  /** Whether asking would get Blanc 2, from the last offer read. */
  const isOffered = () => decision(latest, true).action !== 'none';

  return { check, isOffered };
}

module.exports = { createBlanc2Move };
