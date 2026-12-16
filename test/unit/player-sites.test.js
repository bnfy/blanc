'use strict';

// Blanc Player's sites and link rule (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md):
// a window holds one site; a link the person clicks to another site opens in
// Blanc, except on and to sign-in pages, and everything a page does on its
// own (redirects, scripts, pop-ups) stays in Player so sign-in never breaks.
const test = require('node:test');
const assert = require('node:assert/strict');

const { siteOf, isSignInTarget, playerLinkDecision } = require('../../src/main/player-sites');

const NETFLIX = 'https://www.netflix.com/browse';

test('a site is the registrable domain, or the host when there is none', () => {
  assert.equal(siteOf('https://www.netflix.com/browse'), 'netflix.com');
  assert.equal(siteOf('https://open.spotify.com/'), 'spotify.com');
  assert.equal(siteOf('https://www.amazon.co.uk/'), 'amazon.co.uk');
  assert.equal(siteOf('HTTPS://WWW.NETFLIX.COM/'), 'netflix.com');
  assert.equal(siteOf('http://127.0.0.1:8080/'), '127.0.0.1');
  assert.equal(siteOf('http://localhost/'), 'localhost');
  assert.equal(siteOf('http://[::1]:9000/'), '[::1]');
  assert.equal(siteOf('blanc://settings/'), null);
  assert.equal(siteOf('file:///tmp/a.html'), null);
  assert.equal(siteOf('not a url'), null);
});

test('crossSiteClickGoesToBlanc', () => {
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://example.com/', activated: true, disposition: 'navigate',
  }), 'blanc');
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://example.com/', activated: true, disposition: 'foreground-tab',
  }), 'blanc');
});

test('signInAnchorStays', () => {
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://accounts.google.com/o/oauth2/auth', activated: true, disposition: 'navigate',
  }), 'allow');
});

test('onceOnSignInHostEverythingStays', () => {
  assert.equal(playerLinkDecision({
    windowSite: 'hulu.com', sourceUrl: 'https://accounts.google.com/signin', targetUrl: 'https://support.google.com/', activated: true, disposition: 'navigate',
  }), 'allow');
});

test('redirectsAndScriptsStay', () => {
  assert.equal(playerLinkDecision({
    windowSite: 'hulu.com', sourceUrl: 'https://www.hulu.com/', targetUrl: 'https://auth.example.com/', activated: false, disposition: 'navigate',
  }), 'allow');
});

test('popupStays', () => {
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://example.com/', activated: true, disposition: 'new-window',
  }), 'allow');
});

test('sameSiteNewTabUsesWindow', () => {
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://help.netflix.com/', activated: true, disposition: 'foreground-tab',
  }), 'same-window');
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://www.netflix.com/title/1', activated: false, disposition: 'background-tab',
  }), 'same-window');
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://www.netflix.com/title/1', activated: true, disposition: 'navigate',
  }), 'allow');
});

test('a page opening another site in a new tab without a click opens as a pop-up, never a second tab', () => {
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://example.com/', activated: false, disposition: 'foreground-tab',
  }), 'popup');
  // window.open() with no address.
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'about:blank', activated: false, disposition: 'foreground-tab',
  }), 'popup');
  // A target=_blank sign-in link stays in Player, as a pop-up.
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://accounts.google.com/o/oauth2/auth', activated: true, disposition: 'foreground-tab',
  }), 'popup');
  assert.equal(playerLinkDecision({
    windowSite: 'netflix.com', sourceUrl: NETFLIX, targetUrl: 'https://example.com/', activated: false, disposition: 'other',
  }), 'popup');
});

test('amazonSignInPathOnly', () => {
  assert.equal(isSignInTarget('https://www.amazon.com/ap/signin?x=1'), true);
  assert.equal(isSignInTarget('https://www.amazon.com/dp/B000'), false);
  assert.equal(isSignInTarget('https://appleid.apple.com/auth'), true);
  assert.equal(isSignInTarget('https://evil.example/accounts.google.com'), false);
  assert.equal(isSignInTarget('https://accounts.google.com.evil.example/'), false);
});
