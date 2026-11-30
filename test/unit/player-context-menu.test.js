'use strict';

// Blanc Player's page context menu (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md): a
// link offers Open Link in Blanc and Copy Link; nothing that opens a tab,
// Glance, Space or private window.
const test = require('node:test');
const assert = require('node:assert/strict');

const { playerLinkMenuItems } = require('../../src/main/player-context-menu');

const t = (key) => key;

test('a web link offers Open Link in Blanc and Copy Link', () => {
  const opened = [];
  const copied = [];
  const items = playerLinkMenuItems({ linkURL: 'https://example.com/a' }, {
    openInBlanc: (url) => opened.push(url),
    copyLink: (url) => copied.push(url),
  }, t);
  assert.deepEqual(items.map((item) => item.label), ['player.menu.openLinkInBlanc', 'contextMenu.copyLinkAddress']);
  items[0].click();
  items[1].click();
  assert.deepEqual(opened, ['https://example.com/a']);
  assert.deepEqual(copied, ['https://example.com/a']);
});

test('a non-web link only offers Copy Link; no link, nothing', () => {
  const items = playerLinkMenuItems({ linkURL: 'mailto:a@example.com' }, { openInBlanc() {}, copyLink() {} }, t);
  assert.deepEqual(items.map((item) => item.label), ['contextMenu.copyLinkAddress']);
  assert.deepEqual(playerLinkMenuItems({ linkURL: '' }, { openInBlanc() {}, copyLink() {} }, t), []);
});
