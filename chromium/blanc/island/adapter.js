'use strict';
// Shared by the Island drawer, /send and the tab context menu. Older
// snapshots may only have a user-supplied device name.
function blancDeviceTile({platform, name}) {
  const mobile = /iphone|ipad|ios|android|phone|pixel|galaxy/i.test(platform || name);
  const tile = document.createElement('span');
  tile.className = 'device-glyph';
  const icons = document.getElementById('tabMenuIcons').content;
  tile.append(icons.querySelector(mobile ? '[data-icon="smartphone"]' : '[data-icon="laptop"]').cloneNode(true));
  return tile;
}

if (location.origin === 'chrome://blanc-prototype' && parent !== window) {
  window.browserAPI = parent.BlancPrototypeHost.apiForDocument(document);
  // The prototype's auxiliary WebView does not receive macOS's native
  // selectAll: edit command. Handle it only for this trusted UI's text fields.
  window.addEventListener('keydown', (event) => {
    // Auxiliary WebViews do not always forward Cocoa menu accelerators.
    if (event.metaKey && event.altKey && !event.ctrlKey && !event.shiftKey && event.code === 'KeyV') {
      event.preventDefault();
      parent.BlancPrototypeHost.toggleTabLayout();
      return;
    }
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey
        && event.key.toLowerCase() === 'a'
        && (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)) {
      event.preventDefault();
      event.target.select();
      return;
    }
    // The overlay's own keydown handler (overlay.js) answers every Escape
    // there, and the Glance picker's hands focus back to its Change control.
    // A second, generic close raced that hand-back and often won it. The
    // Glance card's Escape is the host's own too (escapeFromGlanceCard).
    if (event.key === 'Escape' && !location.pathname.endsWith('/overlay.html')
        && new URLSearchParams(location.search).get('surface') !== 'glance') {
      event.preventDefault();
      parent.BlancPrototypeHost.escape();
    }
  });
  // Chromium's auxiliary WebView has no Electron context-menu event. Use a
  // keyboard-accessible chrome menu with actions resolved by native tab ID.
  let menu = null;
  let menuOrigin = null;
  let menuEpoch = 0;
  // The Island, resting pill and rail all render this menu in the overlay.
  // The menu's children are replaced in place so the host can track its hit
  // area without changing the native glass underneath the Island.
  let backToActions = null;
  const localized = (key, fallback, values) => {
    try {
      const value = window.blancI18n?.t?.(key, values);
      return typeof value === 'string' && value && value !== key ? value : fallback;
    } catch { return fallback; }
  };
  const dismissMenu = (restoreFocus = false) => {
    ++menuEpoch;
    backToActions = null;
    menu?.remove(); menu = null;
    // A tab marked only as this menu's target goes back to unmarked; a
    // several-tab selection the person made stays (host.js endTabMenu).
    window.browserAPI.endTabMenu();
    const origin = menuOrigin; menuOrigin = null;
    if (restoreFocus && origin?.isConnected) origin.focus();
  };
  window.browserAPI.onOverlayHide?.(() => dismissMenu());
  window.addEventListener('pagehide', () => dismissMenu());
  document.addEventListener('pointerdown', event => { if (!menu?.contains(event.target)) dismissMenu(); });
  document.addEventListener('keydown', event => {
    if (!menu) return;
    if (event.key === 'Tab') { dismissMenu(true); return; }
    if (event.key === 'Escape' || (event.key === 'ArrowLeft' && backToActions)) {
      event.preventDefault(); event.stopImmediatePropagation();
      if (backToActions) backToActions();
      else dismissMenu(true);
      return;
    }
    if (event.key === 'ArrowRight' && document.activeElement?.matches('[aria-haspopup="menu"]') &&
        menu.contains(document.activeElement)) {
      event.preventDefault(); event.stopImmediatePropagation();
      document.activeElement.click();
      return;
    }
    if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      event.preventDefault();
      event.stopImmediatePropagation();
      const buttons = [...menu.querySelectorAll('button:not(:disabled)')];
      if (!buttons.length) return;
      const current = buttons.indexOf(document.activeElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
        : current < 0 ? (event.key === 'ArrowDown' ? 0 : buttons.length - 1)
        : (current + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
      buttons[next].focus();
    }
  }, true);

  function glyph(name) {
    return document.getElementById('tabMenuIcons').content.querySelector('[data-icon="' + name + '"]').cloneNode(true);
  }
  function siteIcon(tab) {
    const internal = tab.url?.startsWith('blanc://');
    if (!internal && !tab.favicon?.startsWith('data:image/')) return glyph('globe');
    const img = document.createElement('img');
    img.alt = '';
    img.src = internal ? 'icons/blanc-2.svg' : tab.favicon;
    if (!internal) window.checkFaviconContrast(img, tab);
    return img;
  }
  function heading(label, icon) {
    const header = document.createElement('div');
    header.className = 'prototype-tab-menu-header';
    header.textContent = label;
    if (icon) header.prepend(icon);
    menu.append(header);
  }
  function separator() {
    const line = document.createElement('hr');
    line.className = 'prototype-tab-menu-separator';
    menu.append(line);
  }
  function item(icon, label, action, {disabled = false, id, checked, list = false} = {}) {
    const button = document.createElement('button');
    button.type = 'button';
    button.tabIndex = -1;
    button.disabled = disabled;
    button.setAttribute('role', 'menuitem');
    if (id) button.dataset.action = id;
    button.textContent = label;
    button.prepend(typeof icon === 'string' ? glyph(icon) : icon);
    if (typeof checked === 'boolean') {
      button.setAttribute('role', 'menuitemradio');
      button.setAttribute('aria-checked', String(checked));
      if (checked) button.append(glyph('check'));
    }
    if (list) {
      button.setAttribute('aria-haspopup', 'menu');
      button.append(glyph('chevron-right'));
    }
    button.addEventListener('click', () => {
      if (list) { showChoices(button, label, action); return; }
      dismissMenu();
      Promise.resolve(action()).catch(error => parent.BlancPrototypeHost.notice(error.message));
    });
    menu.append(button);
    return button;
  }
  function showChoices(trigger, label, populate) {
    const actions = [...menu.children];
    const scroll = menu.scrollTop;
    const top = menu.offsetTop;
    const rowTop = trigger.getBoundingClientRect().top;
    const name = menu.getAttribute('aria-label');
    backToActions = () => {
      backToActions = null;
      menu.replaceChildren(...actions);
      menu.setAttribute('aria-label', name);
      fitMenu(menu.offsetLeft, top);
      menu.scrollTop = scroll;
      trigger.focus();
    };
    menu.replaceChildren();
    menu.setAttribute('aria-label', label);
    const back = document.createElement('button');
    back.type = 'button';
    back.tabIndex = -1;
    back.setAttribute('role', 'menuitem');
    back.setAttribute('aria-label', localized('menu.back', 'Back'));
    back.className = 'prototype-tab-menu-back';
    back.textContent = label;
    back.prepend(glyph('chevron-left'));
    back.addEventListener('click', backToActions);
    menu.append(back);
    separator();
    populate();
    fitMenu(menu.offsetLeft, rowTop - 8);
    menu.scrollTop = 0;
    (menu.querySelector('button:not(:disabled):not(.prototype-tab-menu-back)') || back).focus({preventScroll: true});
  }
  function fitMenu(left, top) {
    menu.style.left = Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, left)) + 'px';
    menu.style.top = Math.max(8, Math.min(innerHeight - menu.offsetHeight - 8, top)) + 'px';
  }
  window.addEventListener('resize', () => {
    if (menu?.isConnected) fitMenu(menu.offsetLeft, menu.offsetTop);
  });
  function placeMenu(event) {
    document.body.append(menu);
    // Prefer the side with room to leave the pointer clear of the actions.
    const width = menu.offsetWidth;
    const x = event.clientX;
    fitMenu(x + width + 14 <= innerWidth ? x + 6 : x - width - 6, event.clientY);
    menu.querySelector('button:not(:disabled)')?.focus({preventScroll: true});
  }
  async function batchMenu(state, event, requestEpoch) {
    const ids = [...state.selectedTabIds];
    const members = state.tabs.filter(tab => ids.includes(tab.id));
    const [rules, spaces] = await Promise.all([
      window.browserAPI.selectedTabsMenuState(ids), window.browserAPI.listWorkspaces(),
    ]);
    if (requestEpoch !== menuEpoch || !menu) return;
    const run = (action, options) => () => window.browserAPI.runSelectedTabsAction(`batch-${action}`, { ...options, selectedTabIds: ids });
    const batch = (action, icon, key, fallback, enabled) =>
      item(icon, localized(key, fallback), run(action), {disabled: !enabled, id: 'batch-' + action});
    const name = localized('tabsMenu.header', `${ids.length} tabs`, {count: ids.length});
    menu.setAttribute('aria-label', name);
    heading(name, glyph('copy'));
    separator();
    const pinned = members.every(tab => tab.pinned), muted = members.every(tab => tab.muted);
    batch('pin', pinned ? 'pin-off' : 'pin', pinned ? 'tabsMenu.unpin' : 'tabsMenu.pin', pinned ? 'Unpin Tabs' : 'Pin Tabs', rules.canMutate);
    batch('mute', muted ? 'volume' : 'volume-x', muted ? 'tabsMenu.unmute' : 'tabsMenu.mute', muted ? 'Unmute Tabs' : 'Mute Tabs', rules.canMutate);
    batch('reload', 'refresh', 'tabsMenu.reload', 'Reload Tabs', rules.canReload);
    batch('quiet', 'leaf', 'tabsMenu.quiet', 'Quiet Tabs', rules.canQuiet);
    batch('copy', 'link', 'tabsMenu.copy', 'Copy Links', rules.canCopy);
    separator();
    if (spaces.items.length) item('orbit', localized('tabMenu.moveToSpace', 'Move to Space'), () => {
      for (const space of spaces.items) {
        item('orbit', space.name, run('space-move', {workspaceId: space.id}),
          {disabled: !rules.canPlace || space.active, checked: !!space.active, id: 'batch-space-move'});
      }
      separator();
      batch('space-new', 'plus', 'tabMenu.newSpace', 'New Space…', rules.canPlace && spaces.items.length < 25);
    }, {disabled: !rules.canPlace, list: true, id: 'batch-space'});
    const grouped = members.some(tab => tab.groupId);
    item('folder', localized('tabMenu.moveToGroup', 'Move to Group'), () => {
      for (const group of state.groups ?? []) {
        item('folder', group.name, run('group-move', {groupId: group.id}),
          {disabled: !rules.canGroup, checked: members.every(tab => tab.groupId === group.id), id: 'batch-group-move'});
      }
      if (state.groups?.length) separator();
      if (grouped) batch('group-none', 'minus', 'tabMenu.removeFromGroup', 'Remove from Group', rules.canMove);
      batch('group-new', 'folder-plus', 'tabMenu.newGroup', 'New Group…', rules.canGroup);
    }, {disabled: !rules.canMove || (!rules.canGroup && !grouped), list: true, id: 'batch-group'});
    batch('new-window', 'app-window', 'tabsMenu.newWindow', 'Move Tabs to New Window', rules.canMove);
    separator();
    batch('close', 'x', 'tabsMenu.close', 'Close Tabs', rules.canMutate);
    placeMenu(event);
  }
  document.addEventListener('contextmenu', async event => {
    if (menu?.contains(event.target)) { event.preventDefault(); return; }
    const deviceRow = event.target.closest('#islandDrawer [data-device-id]');
    if (deviceRow) {
      event.preventDefault();
      dismissMenu(); menuOrigin = document.activeElement;
      menu = document.createElement('div'); menu.className = 'prototype-tab-menu';
      menu.setAttribute('role', 'menu');
      item('pencil', localized('deviceMenu.rename', 'Rename Device…'),
        () => window.browserAPI.beginRenameDevice(deviceRow.dataset.deviceId));
      placeMenu(event); return;
    }
    const row = event.target.closest('[data-tab-id]');
    // blancTabId: the strip sent its menu here (below), naming the tab.
    if (!row && !event.blancTabId && !event.target.closest('#islandPill')) return;
    if (event.target.closest('input,textarea')) return;
    event.preventDefault();
    const origin = document.activeElement;
    dismissMenu();
    const requestEpoch = menuEpoch;
    const state = await window.browserAPI.getAllTabs();
    if (requestEpoch !== menuEpoch) return;
    // A site icon or pinned tile on the closed Island names its own tab; the
    // rest of the Island means the current one.
    const id = event.blancTabId || row?.dataset.tabId || state.activeTabId;
    const tabIndex = state.tabs.findIndex(item => item.id === id);
    if (tabIndex < 0) return;
    const tab = state.tabs[tabIndex];
    const canCloseAbove = state.tabs.slice(0, tabIndex).some(item => !item.pinned);
    const canCloseBelow = state.tabs.slice(tabIndex + 1).some(item => !item.pinned);
    const split = state.splits?.find(s => s.tabIds.includes(id));
    const selectable = !!row?.closest('.vertical-tab-row,.tab-row,.split-row');
    const single = event.blancSingleTabMenu ?? !selectable;
    const selected = (state.selectedTabIds ?? []).includes(id);
    if (split && row?.closest('.vertical-tab-row') && !selected) return;
    const batch = !single && !state.contextMenuSelection && selected && state.selectedTabIds.length > 1;
    if (!single && !selected && await window.browserAPI.prepareTabMenu(id) === false) return;
    if (requestEpoch !== menuEpoch) return;
    if (location.pathname.endsWith('/index.html')) {
      const stripRect = window.frameElement.getBoundingClientRect();
      const x = stripRect.left + event.clientX, y = stripRect.top + event.clientY;
      await window.browserAPI.openIsland();
      if (requestEpoch !== menuEpoch) return;
      setTimeout(() => {
        if (requestEpoch !== menuEpoch) return;
        const frame = parent.document.getElementById('overlay');
        // The panel has no row for a tab in a folded group or a split's second
        // pane, so the event carries the tab and its row is only the target.
        const target = [...frame.contentDocument.querySelectorAll('[data-tab-id]')].find(el => el.dataset.tabId === id)
          ?? frame.contentDocument.body;
        const overlayRect = frame.getBoundingClientRect();
        target.dispatchEvent(Object.assign(new frame.contentWindow.MouseEvent('contextmenu', {
          bubbles: true, cancelable: true, clientX: x - overlayRect.left, clientY: y - overlayRect.top,
        }), {blancSingleTabMenu: single, blancTabId: id}));
      }, 100);
      return;
    }
    menuOrigin = origin;
    menu = document.createElement('div');
    menu.className = 'prototype-tab-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-label', tab.title || tab.url || localized('tab.untitled', 'Tab'));
    if (batch) { await batchMenu(state, event, requestEpoch); return; }
    // Read native state for the targeted tab before mounting any actions.
    // Native also rechecks the committed URL when toggling a Start Page pin.
    const canSend = tab.canSend === true && !tab.private;
    const [groupRules, targets, startPin, spaces] = await Promise.all([
      window.browserAPI.selectedTabsMenuState([id]),
      canSend ? window.browserAPI.listSendTargets().catch(() => []) : [],
      window.browserAPI.startPinMenuState(id).catch(() => null),
      tab.private ? null : window.browserAPI.listWorkspaces().catch(() => null),
    ]);
    if (requestEpoch !== menuEpoch || !menu) return;

    let site = tab.title || localized('tab.untitled', 'Tab');
    try {
      const url = new URL(tab.url);
      if (['http:', 'https:'].includes(url.protocol)) site = url.host;
    } catch { /* use the title */ }
    heading(site, siteIcon(tab));
    separator();
    item('heart', localized(tab.bookmarked ? 'tabMenu.removeFavorite' : 'tabMenu.saveFavorite',
      tab.bookmarked ? 'Remove from Favorites' : 'Save to Favorites'), () => window.browserAPI.toggleBookmark(id),
      {disabled: tab.private || !/^https?:\/\//.test(tab.url || '')});
    item(tab.pinned ? 'pin-off' : 'pin', split
      ? localized(tab.pinned ? 'tabMenu.unpinSplit' : 'tabMenu.pinSplit', tab.pinned ? 'Unpin Split' : 'Pin Split')
      : localized(tab.pinned ? 'tabMenu.unpin' : 'tabMenu.pin', tab.pinned ? 'Unpin Tab' : 'Pin Tab'),
      () => window.browserAPI.toggleTabPinned(id));
    if (tab.pinned) {
      item('arrow-undo', localized('tabMenu.returnPinnedHome', 'Back to Pinned Page'),
        () => window.browserAPI.returnPinnedHome(id), {disabled: !tab.pinnedHome?.canReturn});
      item('home', localized('tabMenu.setPinnedHome', 'Use Current Page as Pinned Home'),
        () => window.browserAPI.setPinnedHome(id), {disabled: !tab.pinnedHome?.canSet});
    }
    item('grid-2x2', startPin?.pinned ? localized('tabMenu.unpinStartPage', 'Unpin from Start Page')
      : localized('tabMenu.pinStartPage', 'Pin to Start Page'), async () => {
      const changed = await window.browserAPI.toggleStartPin(id, startPin.url);
      if (!changed) parent.BlancPrototypeHost.notice('This page could not be changed on the Start Page.');
    }, {disabled: !startPin?.enabled});

    separator();
    item('refresh', localized('menu.reload', 'Reload'), () => window.browserAPI.reload(id));
    item('copy', localized('tabMenu.duplicate', 'Duplicate'), () => window.browserAPI.duplicateTab(id));
    item('plus', localized('tabMenu.newTabBelow', 'New Tab Below'), () => window.browserAPI.newTabBelow(id));
    item('pencil', localized('tabMenu.rename', 'Rename Tab…'), () => window.browserAPI.beginRenameTab(id));
    if (tab.pageTitle != null) item('undo', localized('tabMenu.resetTitle', 'Reset Tab Title'), () => window.browserAPI.renameTab(id, ''));
    item(tab.muted ? 'volume' : 'volume-x', localized(tab.muted ? 'tabMenu.unmute' : 'tabMenu.mute',
      tab.muted ? 'Unmute Tab' : 'Mute Tab'), () => window.browserAPI.toggleTabMuted(id));
    if (typeof tab.siteMuted === 'boolean') {
      item('globe', localized(tab.siteMuted ? 'tabMenu.unmuteSite' : 'tabMenu.muteSite',
        tab.siteMuted ? 'Unmute Site' : 'Mute Site'), () => window.browserAPI.toggleSiteMute(id));
    }

    separator();
    // Glance floats over the current page or an existing split. When the
    // destination is a pane, keep the other page underneath it.
    if (split || id !== state.activeTabId) {
      item('picture-in-picture', localized('tabMenu.glance', 'Open in Glance'), async () => {
        if (split) {
          const other = split.tabIds.find(tabId => tabId !== id);
          await window.browserAPI.removeFromSplit(id);
          await window.browserAPI.switchTab(other);
        }
        await window.browserAPI.setGlanceTab(id);
      }, {disabled: !split && id === state.glanceTabId});
    }
    if (split) {
      item('columns', localized('tabMenu.removeFromSplit', 'Remove from Split View'), () => window.browserAPI.removeFromSplit(id));
    } else {
      // Shipping's Split with ▸ (F53): this tab's own group first, then each
      // other group under a note saying how the group rule moves the pick.
      const free = state.tabs.filter(t => t.id !== id && !t.private === !tab.private && !t.asleep
        && !state.splits?.some(s => s.tabIds.includes(t.id)));
      const ownGroup = state.groups?.find(g => g.id === tab.groupId);
      const sections = [{ tabs: free.filter(t => (t.groupId ?? null) === (tab.groupId ?? null)), header: ownGroup?.name }];
      for (const group of state.groups ?? []) {
        if (group.id === tab.groupId) continue;
        sections.push({ tabs: free.filter(t => t.groupId === group.id), header: ownGroup
          ? window.blancI18n.t('split.menuMovesInto', { group: ownGroup.name })
          : window.blancI18n.t('split.menuMovesOutOf', { group: group.name }) });
      }
      if (ownGroup) sections.push({ tabs: free.filter(t => t.groupId == null),
        header: window.blancI18n.t('split.menuMovesInto', { group: ownGroup.name }) });
      const shown = sections.filter(section => section.tabs.length);
      item('columns', localized('tabMenu.splitWith', 'Split with'), () => {
        for (const section of shown) {
          if (section.header) heading(section.header);
          for (const other of section.tabs) {
            const button = item(siteIcon(other), other.title || other.url, () => window.browserAPI.createSplit(id, other.id));
            button.dataset.tabId = other.id;
          }
        }
      }, {disabled: !shown.length, list: true});
    }
    // canGroup is false for every pinned tab, but native moves a pin into an
    // existing group and keeps it pinned, so joining one needs only canMove.
    const groups = state.groups ?? [];
    item('folder', localized('tabMenu.moveToGroup', 'Move to Group'), () => {
      for (const group of groups) {
        item('folder', group.name, () => window.browserAPI.setTabGroup(id, group.id),
          {checked: tab.groupId === group.id, id: 'group-move'});
      }
      if (groups.length) separator();
      if (tab.groupId) item('minus', localized('tabMenu.removeFromGroup', 'Remove from Group'),
        () => window.browserAPI.setTabGroup(id, null), {id: 'group-none'});
      item('folder-plus', localized('tabMenu.newGroup', 'New Group…'), () => window.browserAPI.beginNewGroupForTab(id),
        {disabled: !groupRules.canGroup, id: 'group-new'});
    }, {disabled: !groupRules.canMove || (!groups.length && !groupRules.canGroup), list: true, id: 'group'});
    if (spaces?.items?.length) {
      const canMove = state.tabs.length > 1 && !tab.asleep && !tab.audible && !tab.capturing && /^https?:\/\//.test(tab.url || '');
      const canCreate = spaces.items.length < 25;
      const reachable = spaces.items.some(space => !space.active);
      item('orbit', localized('tabMenu.moveToSpace', 'Move to Space'), () => {
        for (const space of spaces.items) {
          const button = item('orbit', space.name, () => {
            if (!space.active) return window.browserAPI.moveTabToSpace(id, space.id);
          }, {checked: !!space.active});
          button.dataset.workspaceId = space.id;
        }
        separator();
        item('plus', localized('tabMenu.newSpace', 'New Space…'), () => window.browserAPI.beginNewSpaceForTab(id),
          {disabled: !canCreate, id: 'space-new'});
      }, {disabled: !(canMove && (reachable || canCreate)), list: true});
    }
    if (canSend) {
      item('send', localized('tabMenu.sendToDevice', 'Send to Device'), () => {
        heading(site, siteIcon(tab));
        if (!targets.length) item('monitor-smartphone', localized('sends.none', 'No other devices available'), () => {}, {disabled: true});
        for (const target of targets) {
          const choice = item(blancDeviceTile(target), target.name, async () => {
            const result = await window.browserAPI.sendTabToDevice(id, target.id);
            parent.BlancPrototypeHost.notice(result.status === 'sent'
              ? localized('sends.sent', `Sent to ${target.name}`, {device: target.name})
              : localized(result.status === 'unavailable' ? 'sends.unavailable' : 'sends.failed', 'Could not send this tab.'));
          });
          choice.append(glyph('send'));
        }
      }, {list: true});
    }

    separator();
    item('arrow-up', localized('tabMenu.closeAbove', 'Close Tabs Above'), () => window.browserAPI.closeAbove(id), {disabled: !canCloseAbove});
    item('arrow-down', localized('tabMenu.closeBelow', 'Close Tabs Below'), () => window.browserAPI.closeBelow(id), {disabled: !canCloseBelow});
    item('x', localized('menu.closeTab', 'Close Tab'), () => window.browserAPI.closeTab(id));
    if (split) item('circle-x', localized('tabMenu.closeSplit', 'Close Split View'), () => window.browserAPI.closeSplit(id));
    placeMenu(event);
  });
  window.addEventListener('unhandledrejection', (event) => {
    parent.BlancPrototypeHost.notice(event.reason?.message ?? String(event.reason));
  });
}
