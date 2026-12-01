'use strict';

// Blanc Player's link items in the page's context menu (spec
// docs/superpowers/specs/2026-11-30-blanc-player-reduced-role-design.md): a
// web link opens in Blanc; nothing opens a tab, Glance, Space or private
// window, which Player doesn't have. Pure.

function playerLinkMenuItems(params, actions, t) {
  const url = params?.linkURL;
  if (!url) return [];
  const items = [];
  if (/^https?:\/\//i.test(url)) {
    items.push({ label: t('player.menu.openLinkInBlanc'), click: () => actions.openInBlanc(url) });
  }
  items.push({ label: t('contextMenu.copyLinkAddress'), click: () => actions.copyLink(url) });
  return items;
}

module.exports = { playerLinkMenuItems };
