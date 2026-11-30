'use strict';

// Blanc Player keeps only a video window (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md):
// one allowlist decides which messages, pages, commands, menu keys and
// overlay modes exist there, and refuses everything else, so a feature added
// to Blanc later is absent from Player until someone lists it.
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  allowsChannel, allowsPage, allowsCommand, allowsMenuAccelerator, allowsOverlayMode, playerSettingsPatch,
  PLAYER_CHANNELS, PLAYER_COMMANDS, PLAYER_MENU_ACCELERATORS,
} = require('../../src/main/player-surface');
const { BROWSER_COMMAND_IDS } = require('../../src/main/browser-shortcuts');
const { MENU_ACCELERATOR_IDS } = require('../../src/main/menu-accelerators');

test('blanc allows everything', () => {
  assert.equal(allowsChannel('chrome:workspaces-open', 'blanc'), true);
  assert.equal(allowsChannel('chrome:anything-new', 'blanc'), true);
  assert.equal(allowsPage('blanc://history/', 'blanc'), true);
  assert.equal(allowsCommand('new-tab', 'blanc'), true);
  assert.equal(allowsMenuAccelerator('toggle-glance', 'blanc'), true);
  assert.equal(allowsOverlayMode('palette', 'blanc'), true);
});

test('player refuses Blanc features', () => {
  for (const channel of ['chrome:workspaces-open', 'chrome:open-island', 'tabs:create', 'chrome:favorites-list',
    'chrome:open-shield', 'chrome:open-spaces', 'tabs:reopen-closed', 'chrome:mini-keep', 'groups:rename']) {
    assert.equal(allowsChannel(channel, 'player'), false, channel);
  }
  for (const page of ['blanc://history/', 'blanc://newtab/', 'blanc://mahjong/', 'blanc://bookmarks/',
    'blanc://downloads/', 'blanc://shortcuts/', 'blanc://settings/']) {
    assert.equal(allowsPage(page, 'player'), false, page);
  }
  for (const command of ['new-tab', 'new-window', 'new-private-tab', 'reopen-tab', 'next-tab', 'address', 'history', 'downloads']) {
    assert.equal(allowsCommand(command, 'player'), false, command);
  }
  for (const id of ['toggle-glance', 'toggle-vertical-tabs', 'toggle-island-autohide', 'tab-1', 'favorites-add', 'show-shortcuts']) {
    assert.equal(allowsMenuAccelerator(id, 'player'), false, id);
  }
  for (const mode of ['panel', 'palette', 'spaces', 'shield', 'switcher', 'group-menu']) {
    assert.equal(allowsOverlayMode(mode, 'player'), false, mode);
  }
});

test('player keeps the video window', () => {
  for (const channel of ['tabs:back', 'tabs:forward', 'tabs:reload', 'tabs:stop', 'chrome:open-find',
    'chrome:layout', 'chrome:island-rect', 'permissions:respond', 'fill:reply', 'window:close',
    // A certificate warning's Continue (the spec keeps certificate warnings).
    'pages:error:continue-unsafe']) {
    assert.equal(allowsChannel(channel, 'player'), true, channel);
  }
  assert.equal(allowsPage('blanc://player-settings/', 'player'), true);
  assert.equal(allowsPage('blanc://player-home/', 'player'), true);
  assert.equal(allowsPage('blanc://player-home/', 'blanc'), true);
  for (const command of ['reload', 'back', 'forward', 'find', 'close-tab', 'settings']) {
    assert.equal(allowsCommand(command, 'player'), true, command);
  }
  for (const id of ['zoom-in', 'zoom-out', 'zoom-reset', 'fill-onepassword']) {
    assert.equal(allowsMenuAccelerator(id, 'player'), true, id);
  }
  assert.equal(allowsOverlayMode('find', 'player'), true);
});

test('unknown names are refused in Player', () => {
  assert.equal(allowsChannel('chrome:something-new', 'player'), false);
  assert.equal(allowsPage('blanc://something-new/', 'player'), false);
  assert.equal(allowsPage('https://example.com/', 'player'), false);
  assert.equal(allowsPage('not a url', 'player'), false);
  assert.equal(allowsCommand('something-new', 'player'), false);
  assert.equal(allowsOverlayMode(undefined, 'player'), false);
});

test('every name Player keeps exists in Blanc', () => {
  for (const id of PLAYER_COMMANDS) assert.ok(BROWSER_COMMAND_IDS.includes(id), id);
  for (const id of PLAYER_MENU_ACCELERATORS) assert.ok(MENU_ACCELERATOR_IDS.includes(id), id);
  assert.ok(PLAYER_CHANNELS.size > 0);
});

test('player settings writes keep only the keys Player has', () => {
  assert.deepEqual(playerSettingsPatch({
    adblockEnabled: false, adblockExceptions: ['netflix.com'], onePasswordEnabled: true, onePasswordAccount: 'me',
    syncEnabled: true, theme: 'light', blockingProvider: 'ublock-origin', linkRoutes: [], usagePing: true,
  }, 'player'), { adblockEnabled: false, adblockExceptions: ['netflix.com'], onePasswordEnabled: true, onePasswordAccount: 'me' });
  assert.deepEqual(playerSettingsPatch(null, 'player'), {});
  assert.deepEqual(playerSettingsPatch({ theme: 'light' }, 'blanc'), { theme: 'light' });
});

test('player never selects uBlock Origin', () => {
  const { blockingSettingsFor } = require('../../src/main/player-surface');
  const stored = { adblockProvider: 'ublock-origin', adblockEnabled: true };
  const settings = { getSettings: () => ({ ...stored }), setSettings: (patch) => Object.assign(stored, patch) };
  assert.equal(blockingSettingsFor(settings, 'blanc'), settings);
  const player = blockingSettingsFor(settings, 'player');
  assert.equal(player.getSettings().adblockProvider, 'blanc');
  assert.equal(player.getSettings().adblockEnabled, true);
  player.setSettings({ adblockEnabled: false });
  assert.equal(stored.adblockEnabled, false);
  assert.equal(stored.adblockProvider, 'ublock-origin', "Player never rewrites Blanc's stored choice");
});
