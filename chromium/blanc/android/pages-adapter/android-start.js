// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// Blanc for Android's Start Page: the desktop fork's page (chromium/blanc/island/pages, copied to
// android/pages/start/ by tools/android-pages.mjs) on a phone. Loaded first, before the fork's own
// scripts, from chrome://blanc/newtab.html; android-start.css draws the phone layout.
(function () {
  'use strict';
  const root = document.documentElement;
  root.dataset.platform = 'android';
  window.blancAndroidVisualTheme = id => { document.documentElement.dataset.visualTheme = id; };
  // The fork's page is a desktop page: without this a phone lays it out 980 px wide.
  const viewport = document.createElement('meta');
  viewport.name = 'viewport';
  viewport.content = 'width=device-width, initial-scale=1, viewport-fit=cover';
  document.head.append(viewport);

  // Where the Island sits (Settings → Island position, as on the iPhone): android-start.css makes
  // room for it from the mark. Native code answers (blanc_pages_ui.cc); this page keeps the answer,
  // so the next Start Page is laid out for it from its first paint instead of jumping into place.
  const ISLAND_KEY = 'blanc.android.island';
  const islandAt = value => value === 'top' ? 'top' : 'bottom';
  function stored() {
    try { return localStorage.getItem(ISLAND_KEY); } catch { return null; }
  }
  root.dataset.island = islandAt(stored());
  window.blancAndroidIsland = value => {
    root.dataset.island = islandAt(value);
    try { localStorage.setItem(ISLAND_KEY, root.dataset.island); } catch { /* the mark still applies */ }
    // The clock is placed from the header and the footer, which just moved.
    dispatchEvent(new Event('resize'));
  };
  window.chrome?.send?.('blancAndroidIsland', []);

  // blanc:// links the fork's adapter doesn't take: the pages Android serves open here, Settings
  // through native code; anything else isn't a page on Android.
  const PAGES = ['bookmarks', 'history', 'shortcuts'];
  document.addEventListener('click', event => {
    const anchor = event.target?.closest?.('a[href^="blanc:"]');
    if (!anchor || event.defaultPrevented) return;
    const link = /^blanc:\/\/([a-z-]+)\/?([?#].*)?$/.exec(anchor.getAttribute('href'));
    event.preventDefault();
    if (link && PAGES.includes(link[1])) location.assign('/' + link[1] + '.html' + (link[2] || ''));
    else if (link && link[1] === 'settings') window.bowserPages?.start?.openSettings?.('settings').catch(() => {});
  });

  // The Billboard clock's height before any fitting scale (below), for the stylesheet: the line
  // under the clock and the shortcuts sit below it, whatever font and height the clock has.
  function measureClock(row) {
    new ResizeObserver(() => {
      root.style.setProperty('--android-clock-height', row.offsetHeight + 'px');
    }).observe(row);
  }

  // The clock's figures at the middle of the screen (#1504). The stylesheet puts the middle of the
  // clock's box at the middle of the page, which starts below the status bar, and a box's middle
  // isn't its figures' middle either. This measures the figures from the clock's font, as CSS lays
  // out its one line, and android-start.css moves the clock by the difference.
  function centerClock(clock) {
    const context = document.createElement('canvas').getContext('2d');
    const editing = document.getElementById('clockPopover');
    function place() {
      // While the clock is edited it sits at the top as its own preview; place it again after.
      if (editing?.matches(':popover-open')) return;
      const style = getComputedStyle(clock);
      context.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
      const m = context.measureText(clock.textContent);
      // The baseline sits where the font's ascent and descent, centered in the line, put it; the
      // figures reach up and down from there.
      const figures = innerHeight / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2
        + (m.actualBoundingBoxDescent - m.actualBoundingBoxAscent) / 2;
      // A page that starts below the status bar (screen.availTop tall) and fills the screen's
      // height, under the navigation bar or not, centers on the screen; one sharing it (split
      // screen, the keyboard up) on itself.
      const full = innerHeight >= screen.availHeight - 3;
      const middle = full ? screen.height / 2 - screen.availTop : innerHeight / 2;
      let nudge = middle - figures, fit = 1;
      // With shortcuts on show, the clock moves up as far as they need to sit above Customize
      // (owner, November 14: they landed under it), but never under the date; if that isn't
      // enough, it also shrinks until every row fits. With none, the week's blocked line under the
      // clock gets the same room: on a short screen a centered clock put it over Customize.
      const shortcuts = document.getElementById('bbFavorites');
      // Kickturn puts the date below the clock and the weekly count in Customize.
      const kickturn = document.body.dataset.kickturn !== undefined;
      const caption = document.getElementById('privateCaption') ||
        document.getElementById(kickturn ? 'startDate' : 'bbBlocked');
      const footer = document.querySelector('.ledger-footer');
      const header = document.querySelector('.start-header');
      // The clock is placed from the page's top, Billboard's content from its own, under the date.
      const billboard = shortcuts?.closest('.billboard');
      if (billboard) root.style.setProperty('--android-billboard-top', (billboard.getBoundingClientRect().top + scrollY) + 'px');
      const shown = element => element && !element.hidden && element.getClientRects().length > 0;
      const below = shown(shortcuts) && shortcuts.childElementCount ? shortcuts
        : shown(caption) && caption.textContent.trim() ? caption : null;
      if (below && footer) {
        const row = clock.closest('.bb-clock-row') || clock;
        const height = row.offsetHeight;
        const drawn = row.getBoundingClientRect();
        const rows = below.getBoundingClientRect();
        // What lies between the clock's bottom and the shortcuts (the line under it and a gap); it
        // doesn't change as the clock moves or scales.
        const gap = rows.top - drawn.bottom;
        if (caption?.id === 'privateCaption') {
          nudge -= (gap + rows.height) / 2;
        }
        const top = (header ? header.getBoundingClientRect().bottom + scrollY : 0) + 8;
        // The rider enters the lower 36% of the portrait crop. Keep the
        // shortcut rows in the clear sky above it, even after rotation.
        const limit = kickturn && innerWidth <= innerHeight
          ? Math.min(footer.getBoundingClientRect().top, innerHeight * 0.63)
          : footer.getBoundingClientRect().top;
        const bottom = limit - 16 - rows.height - gap;
        fit = Math.max(0.35, Math.min(1, (bottom - top) / height));
        const half = height * fit / 2;
        nudge = Math.min(nudge, Math.max(top + half, bottom - half) - innerHeight / 2);
      }
      root.style.setProperty('--android-clock-nudge', nudge.toFixed(2) + 'px');
      root.style.setProperty('--android-clock-fit', fit.toFixed(3));
    }
    place();
    new MutationObserver(place).observe(clock, {attributes: true, characterData: true, childList: true, subtree: true});
    new ResizeObserver(place).observe(clock);
    editing?.addEventListener('toggle', () => requestAnimationFrame(place));
    const shortcuts = document.getElementById('bbFavorites');
    if (shortcuts) {
      new MutationObserver(place).observe(shortcuts, {attributes: true, attributeFilter: ['hidden'], childList: true});
      new ResizeObserver(place).observe(shortcuts);
    }
    // Watch both lines so changing wallpapers remeasures the newly visible one.
    for (const id of ['bbBlocked', 'startDate', 'privateCaption']) {
      const blocked = document.getElementById(id);
      if (!blocked) continue;
      new MutationObserver(place).observe(blocked, {attributes: true, attributeFilter: ['hidden'], childList: true, characterData: true, subtree: true});
      new ResizeObserver(place).observe(blocked);
    }
    addEventListener('resize', place);
    document.fonts.addEventListener('loadingdone', place);
  }

  // blanc://settings#start-page and the Island menu's Customize Start Page open the Start Page at
  // #customize: Customize is where these choices live.
  function openCustomizeFromAddress() {
    if (location.hash !== '#customize') return;
    history.replaceState(null, '', location.pathname + location.search);
    const popover = document.getElementById('customizePopover');
    // The page wires the popover's state on DOMContentLoaded; open it after that.
    setTimeout(() => { try { popover?.showPopover(); } catch { /* already open */ } }, 0);
  }

  // A long press on a shortcut or a favorite opens its menu, a sheet over the bottom of the screen
  // (owner, November 14: the pin and × buttons were too small to tap). Each entry presses the
  // page's own button, which android-start.css hides from sight but leaves to screen readers, so
  // pinning, unpinning and hiding work exactly as the fork's page does them. The long press is
  // the page's alone: Chromium's own link menu doesn't open.
  const t = (key, params) => window.blancI18n?.t?.(key, params) ?? key;
  function shortcutMenu() {
    let menu = document.getElementById('androidShortcutMenu');
    if (menu) return menu;
    menu = document.createElement('div');
    menu.id = 'androidShortcutMenu';
    menu.className = 'android-shortcut-menu';
    menu.popover = 'auto';
    menu.setAttribute('role', 'menu');
    document.body.append(menu);
    return menu;
  }
  function openShortcutMenu(item) {
    const link = item.querySelector('a[href]');
    if (!link) return false;
    const pin = item.querySelector('.bb-site-pin, .fav-pin');
    const hide = item.querySelector('.bb-site-dismiss');
    const label = item.querySelector('.bb-fav .label, .fav .name');
    const title = (label?.title || label?.textContent || link.textContent || '').trim();
    const entries = [];
    if (pin) {
      entries.push([t(item.classList.contains('pinned') ? 'tabMenu.unpinStartPage' : 'tabMenu.pinStartPage'),
        () => pin.click(), 'pin']);
    }
    entries.push([t('contextMenu.openLinkInNewTab'), () => window.open(link.href, '_blank', 'noopener'), 'open']);
    if (hide) entries.push([t('newtab.billboard.hideTitle', {title}), () => hide.click(), 'hide']);
    const menu = shortcutMenu();
    const heading = document.createElement('div');
    heading.className = 'android-shortcut-menu-title';
    heading.id = 'androidShortcutTitle';
    heading.textContent = title;
    menu.setAttribute('aria-labelledby', heading.id);
    heading.dataset.i18nIgnore = '';
    const buttons = entries.map(([text, run, action]) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'menuitem');
      button.dataset.action = action;
      button.textContent = text;
      if (action === 'pin' || action === 'hide') {
        button.append(window.blancStartPins.glyph(document, action === 'pin' ? 'pin' : 'close'));
      }
      button.addEventListener('click', () => { menu.hidePopover(); run(); });
      return button;
    });
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.setAttribute('role', 'menuitem');
    cancel.className = 'android-shortcut-menu-cancel';
    cancel.dataset.action = 'cancel';
    cancel.textContent = t('common.cancel');
    cancel.addEventListener('click', () => menu.hidePopover());
    menu.replaceChildren(heading, ...buttons, cancel);
    menu.showPopover();
    buttons[0]?.focus({preventScroll: true});
    return true;
  }
  document.addEventListener('contextmenu', event => {
    const item = event.target?.closest?.('#bbFavorites .bb-site, .fav-item');
    if (item && openShortcutMenu(item)) event.preventDefault();
  });

  // Keep the page's controls (including their save handlers and translated
  // names). Move the live cover between the summary and the wallpaper editor.
  function setupCustomize() {
    const cols = document.getElementById('customizeCols');
    if (!cols) return;
    const sheet = document.getElementById('customizePopover');
    const home = cols.firstElementChild;
    const wallpaper = cols.querySelector('.customize-col-wallpaper');
    const cover = document.getElementById('customWallpaperCover');
    const picker = document.getElementById('wallpaperSourcePicker');
    const clock = document.getElementById('clockStyleOpen');
    const clockSheet = document.getElementById('clockPopover');
    // Center the clock in the space above the sheet, even when a
    // translated label wraps or the Island changes sides.
    const editorSize = new ResizeObserver(entries => {
      for (const {target} of entries) {
        if (!target.matches(':popover-open')) continue;
        root.style.setProperty('--customize-height', target.offsetHeight + 'px');
      }
    });
    editorSize.observe(sheet);
    editorSize.observe(clockSheet);
    const t = window.blancI18n.t;
    const isPrivate = root.dataset.theme === 'private';
    const header = document.createElement('div');
    header.className = 'customize-head';
    const title = document.createElement('h2');
    const back = document.getElementById('clockPopoverBack').cloneNode(true);
    back.removeAttribute('id');
    function doneButton(popover) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'customize-done';
      button.setAttribute('aria-label', t('shield.done'));
      button.addEventListener('click', () => popover.hidePopover());
      return button;
    }
    header.append(back, title, doneButton(sheet));
    sheet.prepend(header);
    clockSheet.querySelector('.clock-popover-head').lastElementChild.replaceWith(doneButton(clockSheet));

    const previews = document.createElement('div');
    previews.className = 'customize-previews';
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'edit-wallpaper';
    const label = document.getElementById('customizeWallpaperLabel');
    label.hidden = true;
    edit.append(label.textContent);
    if (!isPrivate) previews.append(edit);
    clock.closest('.customize-clock-section').remove();
    previews.append(clock);
    home.prepend(previews);
    // The private page offers just its time-of-day toggle, never a photo.
    if (isPrivate) home.append(wallpaper);
    for (const tile of home.querySelectorAll('.widget-tile')) {
      const track = document.createElement('span');
      track.className = 'wallpaper-toggle-track';
      track.setAttribute('aria-hidden', 'true');
      tile.append(track);
    }

    function showWallpaper(open) {
      home.hidden = open;
      wallpaper.hidden = !open && !isPrivate;
      back.hidden = !open;
      title.textContent = open ? label.textContent : t('newtab.customize.button');
      sheet.setAttribute('aria-label', open ? label.textContent : t('newtab.customize.label'));
      if (open) picker.after(cover);
      else if (!isPrivate) edit.prepend(cover);
      cols.scrollTop = 0;
    }
    function goBack() {
      showWallpaper(false);
      edit.focus({preventScroll: true});
    }
    edit.addEventListener('click', () => {
      showWallpaper(true);
      back.focus({preventScroll: true});
    });
    back.addEventListener('click', goBack);
    sheet.addEventListener('keydown', event => {
      if (event.key === 'Escape' && home.hidden) {
        event.preventDefault();
        goBack();
      }
    });
    sheet.addEventListener('beforetoggle', event => {
      if (event.newState === 'open') showWallpaper(false);
    });
    showWallpaper(false);
  }

  document.addEventListener('DOMContentLoaded', () => {
    setupCustomize();
    // Use the Blanc 2 clock and move the live date out of the old masthead.
    // The shared page rewrites the statistics line on every refresh, so keep
    // the mobile disclosure separate from it and from the desktop quit hint.
    if (root.dataset.theme === 'private') {
      document.body.dataset.privateStart = '';
      const caption = document.createElement('div');
      caption.id = 'privateCaption';
      const notice = document.getElementById('footerLeft');
      notice.textContent = window.blancI18n.t('hint.private');
      caption.append(document.getElementById('startDate'), notice);
      document.getElementById('bbBlocked').before(caption);
    }
    const clock = document.getElementById('bbClock');
    if (clock) {
      measureClock(clock.closest('.bb-clock-row') || clock);
      centerClock(clock);
    }
    openCustomizeFromAddress();
  }, {once: true});
  addEventListener('hashchange', openCustomizeFromAddress);
})();
