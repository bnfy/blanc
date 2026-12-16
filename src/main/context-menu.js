const { Menu, clipboard } = require('electron');
const settings = require('./settings');
const { VIEW_SOURCE_PREFIX, canViewSource } = require('./view-source');
const { linkMenuItems } = require('./glance-open-link');
const { requestSaveDialog } = require('./downloads');
const { playerLinkMenuItems } = require('./player-context-menu');

/**
 * Right-click menu for tab web content. Electron ships NO default context
 * menu — without this, right-click does nothing at all.
 *
 * `actions` supplies tab-model callbacks so this module doesn't import
 * main.js (which requires this file — avoid the cycle):
 *   openBackgroundTab(url) — new tab, not activated
 *   openTab(url)           — new tab, activated
 *   openInGlance(url)      — new tab that becomes the Glance reference
 *   t(key, params)         — the interface translator
 */
function attachContextMenu(wc, actions, menuGate = null) {
  const { t } = actions;
  const showContextMenu = (params) => {
    const items = [];
    const push = (item) => items.push(item);
    const sep = () => {
      if (items.length && items[items.length - 1].type !== 'separator') push({ type: 'separator' });
    };

    // Blanc Player (actions.player): a link opens in Blanc, and nothing
    // here opens a tab, a search or a page source (spec
    // 2026-11-30-blanc-player-reduced-role).
    const player = actions.player ?? null;
    const linkItems = player
      ? playerLinkMenuItems(params, { openInBlanc: player.openInBlanc, copyLink: (url) => clipboard.writeText(url) }, t)
      : linkMenuItems(params, {
        openBackgroundTab: actions.openBackgroundTab,
        openInGlance: actions.openInGlance,
        spaceItems: actions.spaceItems,
        copyLink: (url) => clipboard.writeText(url),
      }, t);
    if (linkItems.length) {
      linkItems.forEach(push);
      sep();
    }

    if (params.mediaType === 'image' && params.srcURL) {
      if (!player) push({ label: t('contextMenu.openImageInNewTab'), click: () => actions.openBackgroundTab(params.srcURL) });
      push({ label: t('contextMenu.copyImage'), click: () => wc.copyImageAt(params.x, params.y) });
      push({ label: t('contextMenu.copyImageAddress'), click: () => clipboard.writeText(params.srcURL) });
      push({
        label: t('contextMenu.saveImageAs'),
        // "Save Image As…" always asks where, even when downloads don't (#1591).
        click: () => {
          requestSaveDialog(params.srcURL);
          wc.downloadURL(params.srcURL);
        },
      });
      sep();
    }

    if (params.isEditable) {
      for (const suggestion of (params.dictionarySuggestions ?? []).slice(0, 5)) {
        push({ label: suggestion, click: () => wc.replaceMisspelling(suggestion) });
      }
      if (params.misspelledWord) {
        push({
          label: t('contextMenu.addToDictionary'),
          click: () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord),
        });
      }
      sep();
      // Explicit calls (not menu roles) so edits always target this tab's
      // webContents, never whatever happens to hold focus.
      push({ label: t('menu.undo'), accelerator: 'CmdOrCtrl+Z', click: () => wc.undo() });
      push({ label: t('menu.redo'), accelerator: 'Shift+CmdOrCtrl+Z', click: () => wc.redo() });
      sep();
      push({ label: t('menu.cut'), accelerator: 'CmdOrCtrl+X', enabled: !!params.selectionText, click: () => wc.cut() });
      push({ label: t('menu.copy'), accelerator: 'CmdOrCtrl+C', enabled: !!params.selectionText, click: () => wc.copy() });
      push({ label: t('menu.paste'), accelerator: 'CmdOrCtrl+V', click: () => wc.paste() });
      push({ label: t('menu.selectAll'), accelerator: 'CmdOrCtrl+A', click: () => wc.selectAll() });
      sep();
    } else if (params.selectionText.trim()) {
      push({ label: t('menu.copy'), accelerator: 'CmdOrCtrl+C', click: () => wc.copy() });
      const query = params.selectionText.trim().slice(0, 100);
      const shown = query.length > 30 ? `${query.slice(0, 30)}…` : query;
      if (!player) push({ label: t('contextMenu.searchFor', { query: shown }), click: () => actions.openTab(settings.searchUrlFor(query)) });
      sep();
    }

    // Plain page background: navigation controls.
    if (!params.linkURL && !params.isEditable && !params.selectionText.trim() && params.mediaType === 'none') {
      push({ label: t('contextMenu.back'), enabled: actions.canGoBack?.() ?? wc.navigationHistory.canGoBack(), click: () => actions.goBack ? actions.goBack() : wc.navigationHistory.goBack() });
      push({ label: t('contextMenu.forward'), enabled: actions.canGoForward?.() ?? wc.navigationHistory.canGoForward(), click: () => actions.goForward ? actions.goForward() : wc.navigationHistory.goForward() });
      push({ label: t('menu.reload'), click: () => actions.reload ? actions.reload() : wc.reload() });
      const reader = player ? null : actions.readerAction?.();
      if (reader && (reader.active || /^https?:/.test(wc.getURL()))) {
        push({ label: t(reader.active ? 'reader.exit' : 'reader.enter'), click: reader.click });
      }
      // New tab, NOT in-place — and don't "simplify" this to wc.loadURL().
      // Chromium REPLACES the current history entry when navigating to
      // view-source: of the page you're already on (measured: entry count
      // stays flat), so Back would silently skip the article you were
      // reading and land on whatever preceded it. A fresh tab leaves Back
      // dead instead, which the pill's "source" chip exists to escape.
      // `pageURL` is the top-level document even when the right-click
      // landed inside a subframe.
      if (!player && canViewSource(params.pageURL)) {
        push({
          label: t('contextMenu.viewSource'),
          click: () => actions.openTab(`${VIEW_SOURCE_PREFIX}${params.pageURL}`),
        });
      }
      sep();
    }

    // Blanc Player offers Inspect only in development builds.
    if (!player || player.inspect) push({ label: t('contextMenu.inspect'), click: () => wc.inspectElement(params.x, params.y) });
    const extensionItems = actions.extensionItems?.(params) ?? [];
    if (extensionItems.length) { sep(); for (const item of extensionItems) push(item); }

    Menu.buildFromTemplate(items).popup();
  };
  wc.on('context-menu', (_event, params) => {
    if (menuGate?.(params) === false) return;
    showContextMenu(params);
  });
}

module.exports = { attachContextMenu };
