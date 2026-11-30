'use strict';

// Blanc Player's windows (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md): one
// window per site, opened at 1100 × 720 or 80% of the work area, whichever is
// smaller, centered, then where the person last left that site's window.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  defaultPlayerBounds, playerBoundsFor, playerRuntimeForSite, normalizeSavedBounds,
} = require('../../src/main/player-windows');

test('a new window is 1100 × 720 or 80% of the work area, centered', () => {
  assert.deepEqual(defaultPlayerBounds({ x: 0, y: 0, width: 1920, height: 1080 }), { x: 410, y: 180, width: 1100, height: 720 });
  assert.deepEqual(defaultPlayerBounds({ x: 0, y: 0, width: 1280, height: 800 }), { x: 128, y: 80, width: 1024, height: 640 });
  assert.deepEqual(defaultPlayerBounds({ x: 1920, y: 25, width: 1440, height: 875 }), { x: 2090, y: 113, width: 1100, height: 700 });
});

test('a site reopens where it was left, if that is still on a display', () => {
  const workAreas = [{ x: 0, y: 0, width: 1920, height: 1080 }];
  const saved = { 'netflix.com': { x: 100, y: 120, width: 900, height: 600 } };
  assert.deepEqual(playerBoundsFor('netflix.com', saved, workAreas, workAreas[0]), { x: 100, y: 120, width: 900, height: 600 });
  // A vanished display: the default on the display under the pointer.
  const gone = { 'netflix.com': { x: 3000, y: 120, width: 900, height: 600 } };
  assert.deepEqual(playerBoundsFor('netflix.com', gone, workAreas, workAreas[0]), { x: 410, y: 180, width: 1100, height: 720 });
  assert.deepEqual(playerBoundsFor('spotify.com', saved, workAreas, workAreas[0]), { x: 410, y: 180, width: 1100, height: 720 });
});

test('saved bounds drop anything malformed', () => {
  assert.deepEqual(normalizeSavedBounds({
    'netflix.com': { x: 1, y: 2, width: 900, height: 600 },
    'bad.com': { x: 'a', y: 2, width: 900, height: 600 },
    'tiny.com': { x: 1, y: 2, width: 10, height: 10 },
    __proto__: { x: 1, y: 2, width: 900, height: 600 },
  }), { 'netflix.com': { x: 1, y: 2, width: 900, height: 600 } });
  assert.deepEqual(normalizeSavedBounds(null), {});
});

test('a site has at most one live window', () => {
  const live = (site, extra = {}) => ({ player: { site }, window: { isDestroyed: () => false }, closing: false, ...extra });
  const closing = live('netflix.com', { closing: true });
  const destroyed = live('netflix.com', { window: { isDestroyed: () => true } });
  const netflix = live('netflix.com');
  assert.equal(playerRuntimeForSite([closing, destroyed, netflix, live('spotify.com')], 'netflix.com'), netflix);
  assert.equal(playerRuntimeForSite([closing, destroyed], 'netflix.com'), null);
  assert.equal(playerRuntimeForSite([{ mini: true, window: { isDestroyed: () => false } }], 'netflix.com'), null);
});

test("Player's open windows count minimized and hidden ones, never the unclaimed startup window", () => {
  const { playerOpenWindows } = require('../../src/main/player-windows');
  const win = (name, { destroyed = false, visible = true } = {}) => ({ name, isDestroyed: () => destroyed, isVisible: () => visible });
  const dormant = win('startup', { visible: false });
  const minimized = win('netflix', { visible: false });
  const settingsWindow = win('settings');
  const gone = win('closed', { destroyed: true });
  assert.deepEqual(playerOpenWindows([dormant, minimized, settingsWindow, gone], dormant).map((w) => w.name), ['netflix', 'settings']);
  assert.deepEqual(playerOpenWindows([dormant], dormant), []);
  assert.deepEqual(playerOpenWindows([minimized], null).map((w) => w.name), ['netflix']);
});
