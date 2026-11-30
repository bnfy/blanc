'use strict';

// Blanc Player's recent sites (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md): the
// sites Player has opened, newest first, at most 20, for the window Player
// shows when it is opened directly. A row keeps the site, the host it last
// opened (so Spotify reopens at open.spotify.com) and its scheme, a name and
// when; never a page address. Device-local (player-sites.json), never synced.
// Pure.

const MAX_SITES = 20;
const MAX_TITLE = 120;
const HOST = /^[a-z0-9.-]+(?::\d{1,5})?$|^\[[0-9a-f:.]+\](?::\d{1,5})?$/i;

function normalizeRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const { site, host, title, at, scheme } = raw;
  if (typeof site !== 'string' || !site || site.length > 253) return null;
  if (typeof host !== 'string' || !HOST.test(host)) return null;
  if (!Number.isFinite(at)) return null;
  const name = typeof title === 'string' && title.trim() ? title.trim().slice(0, MAX_TITLE) : site;
  return { site, host: host.toLowerCase(), scheme: scheme === 'http' ? 'http' : 'https', title: name, at };
}

function normalizeSites(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const row of raw.map(normalizeRow)) {
    if (!row || seen.has(row.site)) continue;
    seen.add(row.site);
    out.push(row);
  }
  return out.sort((a, b) => b.at - a.at).slice(0, MAX_SITES);
}

function recordSite(list, row) {
  const next = normalizeRow(row);
  if (!next) return normalizeSites(list);
  return normalizeSites([next, ...normalizeSites(list).filter((item) => item.site !== next.site)]);
}

function removeSite(list, site) {
  return normalizeSites(list).filter((item) => item.site !== site);
}

const letters = (text) => String(text).toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The site's own name from a page title ("Stranger Things | Netflix" →
 * "Netflix"): the title part whose letters match the domain's first label
 * (primevideo.com → "Prime Video"), else the domain. Never what's playing. */
function siteNameFromTitle(title, site) {
  const label = letters(String(site).split('.')[0]);
  const parts = String(title ?? '').split(/\s+[|–—·•:-]\s+|^\s+|\s+$/).map((part) => part.trim()).filter(Boolean);
  const match = label ? parts.find((part) => letters(part) === label) : null;
  return match ? match.slice(0, MAX_TITLE) : site;
}

module.exports = { MAX_SITES, normalizeSites, recordSite, removeSite, siteNameFromTitle };
