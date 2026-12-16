'use strict';

// Blanc Player's sites and link rule (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md).
// A Player window holds one site: a page's registrable domain. A link the
// person clicks (reported by link-route-preload.js) to another site opens in
// Blanc, unless it was clicked away from the window's own site or leads to a
// sign-in page; everything a page does on its own (redirects, script
// navigations, pop-ups) stays in Player, so sign-in never breaks. Pure.
const { getDomain } = require('tldts-experimental');

// Sign-in pages a video site's "Continue with …" links lead to. They stay in
// Player. Adding one is a reviewed change, pinned by player-sites.test.js.
const SIGN_IN_TARGETS = Object.freeze([
  { host: 'accounts.google.com' },
  { host: 'appleid.apple.com' },
  { host: 'idmsa.apple.com' },
  { host: 'www.facebook.com' },
  { host: 'm.facebook.com' },
  { host: 'login.microsoftonline.com' },
  { host: 'login.live.com' },
  { host: 'www.amazon.com', pathPrefix: '/ap/' },
].map(Object.freeze));

const NEW_TAB_DISPOSITIONS = new Set(['foreground-tab', 'background-tab']);

function webUrl(url) {
  try {
    const parsed = new URL(String(url));
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed : null;
  } catch {
    return null;
  }
}

/** The page's registrable domain, lowercase; the host itself for an IP
 * address or a name with none (localhost); null for anything but http(s). */
function siteOf(url) {
  const parsed = webUrl(url);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  return getDomain(host, { allowPrivateDomains: false }) ?? host;
}

function isSignInTarget(url) {
  const parsed = webUrl(url);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase();
  return SIGN_IN_TARGETS.some((target) => target.host === host
    && (!target.pathPrefix || parsed.pathname.startsWith(target.pathPrefix)));
}

/** Where a navigation or new-window request in a Player window goes:
 * 'blanc' (open it in Blanc instead), 'same-window' (a new-tab request loads
 * in this window, which has no tabs), 'popup' (any other new-tab request
 * opens as a plain pop-up, never a second, hidden tab) or 'allow' (a
 * navigation, or a pop-up the page asked for, as the page asked).
 * `activated`: link-route-preload.js reported exactly this address as a link
 * the person clicked in the window's top-level page. */
function playerLinkDecision({ windowSite, sourceUrl, targetUrl, activated, disposition }) {
  if (disposition === 'new-window') return 'allow';
  const opensWindow = disposition !== 'navigate';
  const stay = opensWindow ? 'popup' : 'allow';
  const targetSite = siteOf(targetUrl);
  const sameSite = targetSite !== null && targetSite === windowSite;
  if (NEW_TAB_DISPOSITIONS.has(disposition) && sameSite) return 'same-window';
  if (!activated) return stay;
  if (siteOf(sourceUrl) !== windowSite) return stay;
  if (isSignInTarget(targetUrl)) return stay;
  if (targetSite !== null && !sameSite) return 'blanc';
  return stay;
}

module.exports = { SIGN_IN_TARGETS, siteOf, isSignInTarget, playerLinkDecision };
