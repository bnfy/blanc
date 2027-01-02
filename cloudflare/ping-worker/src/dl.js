// Pure logic for the website's /dl/* counted download redirect.
// No Workers APIs here — unit-tested by test/unit/ping-worker-dl.test.js.

// The site's download targets. The release-asset ones mirror site/src/scripts/site.js
// pickAsset: a Mac UA can't reveal arm64 vs x64, so there is deliberately no '/dl/mac' —
// generic Mac CTAs go to /download where both artifacts are explicit. The
// betas are fixed redirects (fixedDownload).
export const DL_TARGETS = new Set(['mac-arm64', 'mac-x64', 'win', 'linux', 'beta', 'beta-win',
  'beta-linux-x64-deb', 'beta-linux-x64-rpm', 'beta-linux-arm64-deb', 'beta-linux-arm64-rpm']);

// Blanc Beta, the Chromium preview (owner, 2026-11-14): /dl/beta is counted like
// the others but always answers with the current beta's DMG, never the latest
// (stable) release. Update with site/src/data/blanc-beta.json for each beta;
// test/unit/site-blanc-beta.test.js keeps the two equal.
export const BETA_DOWNLOAD = 'https://github.com/bnfy/blanc/releases/download/chromium-beta-2.0.0-beta.38/Blanc-Beta-2.0.0-beta.38-mac-arm64.dmg';

// Blanc Beta for Windows (owner, 2026-11-21): /dl/beta-win answers with its
// public online installer. Update with site/src/data/blanc-beta-windows.json;
// test/unit/site-blanc-beta-windows.test.js keeps the two equal.
export const BETA_WINDOWS_DOWNLOAD = 'https://github.com/bnfy/blanc/releases/download/chromium-beta-windows-161.0.8219.1007/Blanc-Beta-Setup-161.0.8219.1007.exe';

// Blanc Beta for Linux (owner, 2026-11-23): one counted route per package.
// Update with site/src/data/blanc-beta-linux.json;
// test/unit/site-blanc-beta-linux.test.js keeps the two equal.
const BETA_LINUX_RELEASE = 'https://github.com/bnfy/blanc/releases/download/chromium-beta-linux-161.0.8219.1009/';
export const BETA_LINUX_DOWNLOADS = Object.freeze({
  'beta-linux-x64-deb': BETA_LINUX_RELEASE + 'blanc-beta_161.0.8219.1009-1_amd64.deb',
  'beta-linux-x64-rpm': BETA_LINUX_RELEASE + 'blanc-beta-161.0.8219.1009-1.x86_64.rpm',
  'beta-linux-arm64-deb': BETA_LINUX_RELEASE + 'blanc-beta_161.0.8219.1009-1_arm64.deb',
  'beta-linux-arm64-rpm': BETA_LINUX_RELEASE + 'blanc-beta-161.0.8219.1009-1.aarch64.rpm',
});

export function fixedDownload(target) {
  if (target === 'beta') return BETA_DOWNLOAD;
  if (target === 'beta-win') return BETA_WINDOWS_DOWNLOAD;
  return Object.hasOwn(BETA_LINUX_DOWNLOADS, target) ? BETA_LINUX_DOWNLOADS[target] : null;
}

// Public Ads Manager data-source identifier. The API credential stays in the
// OPENAI_CONVERSIONS_API_KEY Worker secret and never enters source or the site.
export const OPENAI_PIXEL_ID = 'KgcfQzLTx8Dr91nDiQLFAk';
export const OPENAI_CONVERSION_EVENT = 'blanc_download';

export function validOppref(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 2048;
}

// Deliberately contains no user object, IP, user agent, email, or persistent
// Blanc identifier. opt_out also asks OpenAI not to use this event for future
// user-level personalization.
export function buildDownloadConversionEvent({ target, oppref, timestampMs, eventId }) {
  if (!DL_TARGETS.has(target) || !validOppref(oppref)) return null;
  if (!Number.isSafeInteger(timestampMs) || typeof eventId !== 'string' || !eventId) return null;
  return {
    id: eventId,
    type: 'custom',
    custom_event_name: OPENAI_CONVERSION_EVENT,
    timestamp_ms: timestampMs,
    oppref,
    source_url: `https://blanc.day/dl/${target}`,
    action_source: 'web',
    opt_out: true,
    data: { type: 'custom', platform: target },
  };
}

// Containment pins: a target listed here redirects to a fixed asset instead of
// the latest release, for when a release must not reach new downloads on one
// platform. Empty since 1.43.1 restored Linux (1.43.0's AppImage needed glibc
// 2.38, so Linux was held at 1.42.1 from October 24, 2026 until 1.43.1).
export const PINNED_DOWNLOADS = Object.freeze({});

export function pinnedDownload(target) {
  return Object.hasOwn(PINNED_DOWNLOADS, target) ? PINNED_DOWNLOADS[target] : null;
}

// Pick the artifact for a target from a release's assets
// ([{name, browser_download_url}]). Returns null when the release has no such
// artifact (e.g. releases that intentionally omit mac-x64) — callers must then
// fall back to the releases page rather than promising a file that isn't there.
export function pickAsset(assets, target) {
  if (!Array.isArray(assets)) return null;
  const named = assets.filter((a) => typeof a?.name === 'string');
  if (target === 'mac-arm64' || target === 'mac-x64') {
    const dmgs = named.filter((a) => a.name.endsWith('.dmg'));
    if (target === 'mac-x64') return dmgs.find((a) => !a.name.includes('arm64')) || null;
    return dmgs.find((a) => a.name.includes('arm64')) || null;
  }
  if (target === 'win') return named.find((a) => a.name.endsWith('.exe')) || null;
  if (target === 'linux') return named.find((a) => a.name.endsWith('.AppImage')) || null;
  return null;
}

// KV counter key for one day's clicks on one target: dl:2026-08-28:win
// Never expires — dl:* counters are growth history (active:* convention).
export function dlCountKey(dayBucket, target) {
  return `dl:${dayBucket}:${target}`;
}

// Reshape readMap('dl:') output ({'2026-08-28:win': 3, ...}) into
// {'2026-08-28': {win: 3, ...}, ...} for /stats.
export function groupDlCounts(flat) {
  const out = {};
  for (const [key, count] of Object.entries(flat)) {
    const sep = key.indexOf(':');
    if (sep === -1) continue;
    (out[key.slice(0, sep)] ??= {})[key.slice(sep + 1)] = count;
  }
  return out;
}
