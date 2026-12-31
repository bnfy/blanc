'use strict';

// Blanc 2, offered from inside Blanc 1 (spec
// docs/superpowers/specs/2026-12-28-blanc-1-to-blanc-2-upgrade-design.md).
// A small file on blanc.day names the Blanc 2 file and the share of people to
// move. Whoever asks gets it at once; everyone else waits for their turn; a
// share of 0 stops both. Pure: scripts/blanc-2-offer.mjs writes the file with
// the same rules this reads it by.

const MAX_OFFER_LENGTH = 16 * 1024;
const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024;
const ASK_AGAIN_MS = 7 * 24 * 60 * 60 * 1000;

const PLATFORM_NAMES = Object.freeze({ darwin: 'mac', win32: 'windows', linux: 'linux' });
// The name carries the offer's version, so an older Blanc, whose signature is
// just as good, can't be sent out as this one. The updater picks the Mac file
// by "arm64" in its name.
const isFileName = Object.freeze({
  darwin: (name, version) => name.startsWith(`Blanc-${version}-`) && /^[\w.-]*arm64[\w.-]*\.zip$/.test(name),
  win32: (name, version) => name === `Blanc-2-Move-${version}.exe`,
});
// The packages carry Chromium's number (chromium/release/linux-release.mjs on
// chromium/next); Blanc 1 only ever ran on 64-bit Intel and AMD Linux.
const PACKAGE_NAMES = Object.freeze({
  deb: /^blanc_(\d+(?:\.\d+){3})-1_amd64\.deb$/,
  rpm: /^blanc-(\d+(?:\.\d+){3})-1\.x86_64\.rpm$/,
});

function offerUrl(platform) {
  const name = PLATFORM_NAMES[platform];
  return name ? `https://blanc.day/updates/blanc-2/${name}.json` : null;
}

// A file of one of Blanc's own GitHub releases, or with `fileOrigin` of a
// rehearsal's own server (updater-policy.js). Nothing in it means anything to a
// shell, because Linux shows it inside a command.
function parseAddress(value, fileOrigin) {
  if (typeof value !== 'string' || !/^https?:\/\/[\w./:-]+$/.test(value)) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.username || url.password || url.href !== value) return null;
  const parts = url.pathname.split('/');
  if (fileOrigin) {
    if (url.origin !== fileOrigin) return null;
  } else if (url.origin !== 'https://github.com'
    || parts.length !== 7 || parts.slice(0, 5).join('/') !== '/bnfy/blanc/releases/download') return null;
  return { url: url.href, name: parts.at(-1) };
}

function parseFile(file, { version, platform, fileOrigin }) {
  if (!file || typeof file !== 'object') return null;
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_FILE_BYTES) return null;
  if (typeof file.sha512 !== 'string' || !/^[A-Za-z0-9+/]{86}==$/.test(file.sha512)) return null;
  const address = parseAddress(file.url, fileOrigin);
  if (!address || !isFileName[platform]?.(address.name, version)) return null;
  return { url: address.url, size: file.size, sha512: file.sha512 };
}

// Only addresses: blanc-2-linux.js writes the command, never the website.
function parsePackages(packages, { fileOrigin }) {
  const found = {};
  const builds = new Set();
  for (const [kind, name] of Object.entries(PACKAGE_NAMES)) {
    const address = parseAddress(packages?.[kind], fileOrigin);
    const [, build] = name.exec(address?.name ?? '') ?? [];
    if (!build) return null;
    found[kind] = address.url;
    builds.add(build);
  }
  return builds.size === 1 ? found : null;
}

/** The offer in `text`, or null when it is missing or damaged in any way. */
function parseOffer(text, { platform, fileOrigin = null } = {}) {
  if (typeof text !== 'string' || text.length > MAX_OFFER_LENGTH) return null;
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (!data || typeof data !== 'object' || data.schema !== 1) return null;
  const { version, share, signIns, passkeys } = data;
  if (typeof version !== 'string' || !/^[2-9]\d{0,2}\.\d{1,4}\.\d{1,4}$/.test(version)) return null;
  if (!Number.isInteger(share) || share < 0 || share > 100) return null;
  if (typeof signIns !== 'boolean' || typeof passkeys !== 'boolean') return null;
  const linux = platform === 'linux';
  const file = linux ? null : parseFile(data.file, { version, platform, fileOrigin });
  const packages = linux ? parsePackages(data.packages, { fileOrigin }) : null;
  if (linux ? !packages : !file) return null;
  return { version, share, signIns, passkeys, file, packages };
}

/**
 * What to do about `offer` here and now. `place` is this computer's random
 * number from 0 to 99; `translated` is an Intel build on Apple silicon.
 */
function decide({ offer, platform, arch, translated, asked, place, declinedAt, now }) {
  const none = (reason) => ({ action: 'none', reason });
  if (!offer) return none('no-offer');
  if (platform === 'darwin' && arch !== 'arm64' && !translated) return none('intel');
  if (offer.share === 0) return none('paused');
  if (!asked) {
    if (place >= offer.share) return none('not-your-turn');
    const since = now - declinedAt;
    // A clock set back would otherwise keep the answer in the future for good.
    if (declinedAt && since >= 0 && since < ASK_AGAIN_MS) return none('declined');
  }
  return { action: platform === 'linux' ? 'instructions' : 'download' };
}

module.exports = { ASK_AGAIN_MS, decide, offerUrl, parseOffer };
