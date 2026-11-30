'use strict';

// What exists in Blanc Player (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md).
// Player is a video window: Back, Forward, Reload, Find, zoom, full screen,
// 1Password fill, permission prompts and its own Settings and recent-sites
// pages. Every IPC handler, internal page, browser command, menu key and
// overlay mode outside these lists is refused in Player, so a feature added
// to Blanc later stays out of Player until someone lists it here. In Blanc
// every check allows everything. Pure: no Electron.
const { FLAVOR } = require('./flavor');

// Channels registered through chromeHandle/chromeOn (and pages.js's handle)
// that a Player window's documents may call.
const PLAYER_CHANNELS = Object.freeze(new Set([
  // The strip's own geometry and tooltips.
  'chrome:layout', 'chrome:island-rect', 'chrome:tooltip-show', 'chrome:tooltip-hide',
  // Find, the Windows/Linux main-menu button, 1Password fill.
  'chrome:open-find', 'chrome:open-main-menu', 'chrome:onepassword-fill', 'fill:reply',
  // The page's own navigation.
  'tabs:back', 'tabs:forward', 'tabs:reload', 'tabs:stop', 'tabs:find', 'tabs:find-stop', 'tabs:get-all',
  // Window controls (Windows, Linux), the overlay's find capsule, permission prompts.
  'window:close', 'window:maximize', 'window:minimize',
  'overlay:close', 'overlay:panel-drawn', 'permissions:respond',
  // Player's own (spec: the Blanc button, the lines under the Island).
  'chrome:player-blanc', 'chrome:player-notice-dismiss', 'chrome:player-notice-action',
  // Player's internal pages (pages.js).
  'pages:settings:get', 'pages:settings:set', 'pages:settings:clear-site-data',
  'pages:player-home:list', 'pages:player-home:open', 'pages:player-home:remove', 'pages:player-home:open-blanc',
]));

// blanc:// hosts Player may load.
const PLAYER_PAGE_HOSTS = Object.freeze(new Set(['settings', 'player-home']));

// browser-shortcuts.js command ids. close-tab is ⌘W / Ctrl+W, which closes
// a Player window (it has one page).
const PLAYER_COMMANDS = Object.freeze(['close-tab', 'find', 'reload', 'hard-reload', 'back', 'forward', 'settings']);

// menu-accelerators.js ids.
const PLAYER_MENU_ACCELERATORS = Object.freeze([
  'close-window', 'fill-onepassword', 'zoom-in', 'zoom-in-alternate', 'zoom-out', 'zoom-reset',
]);

const PLAYER_OVERLAY_MODES = Object.freeze(new Set(['find']));

const isBlanc = (flavor) => flavor === 'blanc';

function allowsChannel(channel, flavor = FLAVOR) {
  return isBlanc(flavor) || PLAYER_CHANNELS.has(channel);
}

function allowsPage(url, flavor = FLAVOR) {
  if (isBlanc(flavor)) return true;
  let parsed;
  try { parsed = new URL(String(url)); } catch { return false; }
  return parsed.protocol === 'blanc:' && PLAYER_PAGE_HOSTS.has(parsed.hostname);
}

function allowsCommand(id, flavor = FLAVOR) {
  return isBlanc(flavor) || PLAYER_COMMANDS.includes(id);
}

function allowsMenuAccelerator(id, flavor = FLAVOR) {
  return isBlanc(flavor) || PLAYER_MENU_ACCELERATORS.includes(id);
}

function allowsOverlayMode(mode, flavor = FLAVOR) {
  return isBlanc(flavor) || PLAYER_OVERLAY_MODES.has(mode);
}

module.exports = {
  PLAYER_CHANNELS, PLAYER_PAGE_HOSTS, PLAYER_COMMANDS, PLAYER_MENU_ACCELERATORS, PLAYER_OVERLAY_MODES,
  allowsChannel, allowsPage, allowsCommand, allowsMenuAccelerator, allowsOverlayMode,
};
