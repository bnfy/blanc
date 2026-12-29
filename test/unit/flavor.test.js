'use strict';

// Blanc Player is a second build of this source (spec
// docs/superpowers/specs/2026-11-29-blanc-player-identity-design.md). One
// flavor value, baked into the packaged package.json, decides which app is
// running, and everything Player must not do reads it.
const test = require('node:test');
const assert = require('node:assert/strict');

const { flavorOf, shouldMigrateBowserData, testFlavorFromEnv } = require('../../src/main/flavor');
const { appIdFor } = require('../../src/main/app-identity');
const { bananifyServiceAllowed } = require('../../src/main/bananify-services');
const { canSetDefaultBrowser } = require('../../src/main/default-browser-status');
const { appIconCatalogEnabled } = require('../../src/main/app-icon');

test('only an official Blanc package is Blanc; anything else fails closed as Player', () => {
  assert.equal(flavorOf({ productName: 'Blanc' }), 'blanc');
  assert.equal(flavorOf({ productName: 'Blanc', blancFlavor: 'blanc' }), 'blanc');
  assert.equal(flavorOf({ productName: 'Blanc Player', blancFlavor: 'player' }), 'player');
  assert.equal(flavorOf({ productName: 'Blanc Player' }), 'player');
  assert.equal(flavorOf({ productName: 'Fork', blancFlavor: 'blanc' }), 'player');
  assert.equal(flavorOf({ productName: 'Blanc', blancFlavor: 'player' }), 'player');
  assert.equal(flavorOf({}), 'player');
});

test('each flavor has its own app ID, and Blanc keeps the packaged one', () => {
  assert.equal(appIdFor('blanc'), 'me.bnfy.bowser');
  assert.equal(appIdFor('player'), 'me.bnfy.blanc.player');
  assert.equal(appIdFor('blanc'), require('../../package.json').build.appId);
});

test('Player never calls Bananify services, even under the name Blanc', () => {
  assert.equal(bananifyServiceAllowed('https://blanc.day/x', 'Blanc', 'player'), false);
  assert.equal(bananifyServiceAllowed('https://blanc.day/x', 'Blanc', 'blanc'), true);
  assert.equal(bananifyServiceAllowed('https://example.com/x', 'Blanc', 'player'), true);
  assert.equal(bananifyServiceAllowed('https://example.com/x', 'Blanc', 'blanc'), true);
});

test('Player never offers to become the default browser', () => {
  assert.equal(canSetDefaultBrowser({ app: { isPackaged: true }, platform: 'darwin', flavor: 'player' }), false);
  assert.equal(canSetDefaultBrowser({ app: { isPackaged: true }, platform: 'darwin', flavor: 'blanc' }), true);
  assert.equal(canSetDefaultBrowser({ app: { isPackaged: true }, platform: 'win32', flavor: 'player' }), false);
});

test('Player has one icon: no catalog, no Dock switching', () => {
  assert.equal(appIconCatalogEnabled({ platform: 'darwin', flavor: 'player' }), false);
  assert.equal(appIconCatalogEnabled({ platform: 'darwin', flavor: 'blanc' }), true);
  assert.equal(appIconCatalogEnabled({ platform: 'win32', flavor: 'blanc' }), false);
});

test('only Blanc copies the old Bowser data folder forward', () => {
  assert.equal(shouldMigrateBowserData({ isPackaged: true, flavor: 'player' }), false);
  assert.equal(shouldMigrateBowserData({ isPackaged: true, flavor: 'blanc' }), true);
  assert.equal(shouldMigrateBowserData({ isPackaged: false, flavor: 'blanc' }), false);
});

// The acceptance harness runs the development app as Player
// (spec 2026-11-30-blanc-player-reduced-role). The switch only exists in an
// unpackaged test run, and it can only turn Player on, never Blanc.
test('the test flavor applies only to an unpackaged test run and only turns Player on', () => {
  assert.equal(testFlavorFromEnv({ BLANC_TEST: '1', BLANC_TEST_FLAVOR: 'player' }, { defaultApp: true }), 'player');
  assert.equal(testFlavorFromEnv({ BLANC_TEST: '1', BLANC_TEST_FLAVOR: 'player' }, { defaultApp: false }), null);
  assert.equal(testFlavorFromEnv({ BLANC_TEST_FLAVOR: 'player' }, { defaultApp: true }), null);
  assert.equal(testFlavorFromEnv({ BLANC_TEST: '1', BLANC_TEST_FLAVOR: 'blanc' }, { defaultApp: true }), null);
  assert.equal(flavorOf({ productName: 'Blanc' }, { testFlavor: 'player' }), 'player');
  assert.equal(flavorOf({ productName: 'Blanc Player', blancFlavor: 'player' }, { testFlavor: null }), 'player');
});
