{
const __blancAllowed = new Set(["<svg data-hl=\"16\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path d=\"M3.84 3.84 L12.16 12.16 M12.16 3.84 L3.84 12.16\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path d=\"M5.84 1.75 L10.16 1.75 A0.73 0.73 0 0 1 10.72 2.91 L9.89 3.91 A0.65 0.65 0 0 0 9.75 4.31 L9.75 5.84 C9.75 6.34 9.81 6.48 10.18 6.81 L12.09 8.54 C12.50 8.91 12.57 9.06 12.57 9.61 L12.57 9.61 A0.65 0.65 0 0 1 11.91 10.25 L4.08 10.25 A0.65 0.65 0 0 1 3.43 9.61 L3.43 9.61 C3.43 9.06 3.49 8.91 3.90 8.54 L5.81 6.81 C6.18 6.48 6.25 6.34 6.25 5.84 L6.25 4.31 A0.65 0.65 0 0 0 6.10 3.91 L5.27 2.91 A0.73 0.73 0 0 1 5.84 1.75 Z\"/><path d=\"M8.25 10.25 L8.25 14.37\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path d=\"M3.14 5.75 L4.27 5.75 A0.68 0.68 0 0 0 4.73 5.58 L6.39 4.15 A1.1 1.1 0 0 1 8.25 4.98 L8.25 11.01 A1.1 1.1 0 0 1 6.39 11.84 L4.73 10.42 A0.68 0.68 0 0 0 4.27 10.25 L3.14 10.25 A1.36 1.36 0 0 1 1.75 8.9 L1.75 7.1 A1.36 1.36 0 0 1 3.14 5.75 Z\"/><path d=\"M10.75 5.52 A3.42 3.42 0 0 1 10.75 10.47 M12.76 3.51 A6.38 6.38 0 0 1 12.76 12.48\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path d=\"M3.14 5.75 L4.27 5.75 A0.66 0.66 0 0 0 4.73 5.58 L6.39 4.20 A1.06 1.06 0 0 1 8.25 5.00 L8.25 10.99 A1.06 1.06 0 0 1 6.39 11.79 L4.73 10.41 A0.66 0.66 0 0 0 4.27 10.25 L3.14 10.25 A1.32 1.32 0 0 1 1.75 8.9 L1.75 7.1 A1.32 1.32 0 0 1 3.14 5.75 Z\"/><path d=\"M10.89 5.97 L14.87 10.02 M14.87 5.97 L10.89 10.02\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><path d=\"M6.12 4.25 L8.69 6.82 C9.34 7.47 9.34 8.52 8.69 9.17 L6.12 11.74\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\" aria-hidden=\"true\"><circle cx=\"7.78\" cy=\"2.94\" r=\"1.40\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"7.78\" cy=\"8.22\" r=\"1.40\" fill=\"currentColor\" stroke=\"none\"/><circle cx=\"7.78\" cy=\"13.5\" r=\"1.40\" fill=\"currentColor\" stroke=\"none\"/></svg>"]);
const __blancMarkup = trustedTypes.createPolicy("blanc-static-vertical-tabs", {createHTML(value) { if (!__blancAllowed.has(value)) throw new TypeError('Unapproved static markup'); return value; }});
// Vertical-tabs presentation for the trusted chrome document. Main remains
// the sole owner of tab state; renderer.js feeds each tabs:updated payload to
// the single render() entry point below.
(() => {
  'use strict';

  const api = window.browserAPI;
  const rail = document.getElementById('verticalTabsRail');
  const list = document.getElementById('verticalTabsList');
  const useIslandButton = document.getElementById('verticalTabsUseIsland');
  const newTabButton = document.getElementById('verticalTabsNew');
  const newTabShortcut = document.getElementById('verticalTabsNewShortcut');
  const resizeHandle = document.getElementById('verticalTabsResizeHandle');
  const announcer = document.getElementById('verticalTabsAnnouncer');
  const newGroupButton = document.getElementById('verticalTabsNewGroup');
  const mainMenuButton = document.getElementById('mainMenuButton');
  const spaceMark = document.getElementById('pillSpace');
  const spaceMarkHome = spaceMark ? { parent: spaceMark.parentElement, next: spaceMark.nextElementSibling } : null;
  if (!api || !rail || !list || !useIslandButton || !newTabButton || !resizeHandle) return;

  /** Moves a strip control to `parent` (before `before`, or last), keeping
   * keyboard focus on it when it had focus. Returns whether it moved. */
  function moveKeepingFocus(element, parent, before = null) {
    if (!element || !parent) return false;
    if (element.parentElement === parent && (before === null ? !element.nextElementSibling : element.nextElementSibling === before)) return false;
    const hadFocus = document.activeElement === element;
    parent.insertBefore(element, before);
    if (hadFocus) element.focus({ preventScroll: true });
    return true;
  }

  /** Windows and Linux: the strip's main-menu button sits in the window's
   * top-left corner, which the rail owns in this layout, so the button moves
   * into the rail's first row (as the traffic lights do on macOS) and back to
   * the strip. Living in the rail, it takes the rail's look, stacking and
   * focus order rather than the strip's tint and auto-hide states. */
  function placeMainMenuButton(layout) {
    if (!mainMenuButton) return;
    if (layout === 'vertical') {
      const toolbar = useIslandButton.parentElement;
      if (toolbar.firstElementChild !== mainMenuButton) moveKeepingFocus(mainMenuButton, toolbar, toolbar.firstElementChild);
    } else {
      moveKeepingFocus(mainMenuButton, document.getElementById('strip'), document.getElementById('islandPill'));
    }
  }

  /** The Space mark moves into the rail's first row while tabs are vertical,
   * so the row says which Space this is and opens the Spaces menu. It goes
   * back to its place in the Island's markup otherwise, where it stays hidden:
   * the resting Island never shows it. renderer.js keeps painting it wherever
   * it is, and is told when it moves (its visibility depends on where it is). */
  function placeSpaceMark(layout) {
    if (!spaceMark || !spaceMarkHome) return;
    const moved = layout === 'vertical'
      ? moveKeepingFocus(spaceMark, useIslandButton.parentElement, useIslandButton)
      : moveKeepingFocus(spaceMark, spaceMarkHome.parent, spaceMarkHome.next?.parentElement === spaceMarkHome.parent ? spaceMarkHome.next : null);
    // Its visibility (hidden on the Island, shown in the rail) follows a move.
    if (moved) window.blancSpaceMark?.placed();
  }

  const ICONS = {
    close: '<svg data-hl="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.84 3.84 L12.16 12.16 M12.16 3.84 L3.84 12.16"/></svg>',
    pin: '<svg data-hl="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M5.84 1.75 L10.16 1.75 A0.73 0.73 0 0 1 10.72 2.91 L9.89 3.91 A0.65 0.65 0 0 0 9.75 4.31 L9.75 5.84 C9.75 6.34 9.81 6.48 10.18 6.81 L12.09 8.54 C12.50 8.91 12.57 9.06 12.57 9.61 L12.57 9.61 A0.65 0.65 0 0 1 11.91 10.25 L4.08 10.25 A0.65 0.65 0 0 1 3.43 9.61 L3.43 9.61 C3.43 9.06 3.49 8.91 3.90 8.54 L5.81 6.81 C6.18 6.48 6.25 6.34 6.25 5.84 L6.25 4.31 A0.65 0.65 0 0 0 6.10 3.91 L5.27 2.91 A0.73 0.73 0 0 1 5.84 1.75 Z"/><path d="M8.25 10.25 L8.25 14.37"/></svg>',
    audible: '<svg data-hl="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.14 5.75 L4.27 5.75 A0.68 0.68 0 0 0 4.73 5.58 L6.39 4.15 A1.1 1.1 0 0 1 8.25 4.98 L8.25 11.01 A1.1 1.1 0 0 1 6.39 11.84 L4.73 10.42 A0.68 0.68 0 0 0 4.27 10.25 L3.14 10.25 A1.36 1.36 0 0 1 1.75 8.9 L1.75 7.1 A1.36 1.36 0 0 1 3.14 5.75 Z"/><path d="M10.75 5.52 A3.42 3.42 0 0 1 10.75 10.47 M12.76 3.51 A6.38 6.38 0 0 1 12.76 12.48"/></svg>',
    muted: '<svg data-hl="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.14 5.75 L4.27 5.75 A0.66 0.66 0 0 0 4.73 5.58 L6.39 4.20 A1.06 1.06 0 0 1 8.25 5.00 L8.25 10.99 A1.06 1.06 0 0 1 6.39 11.79 L4.73 10.41 A0.66 0.66 0 0 0 4.27 10.25 L3.14 10.25 A1.32 1.32 0 0 1 1.75 8.9 L1.75 7.1 A1.32 1.32 0 0 1 3.14 5.75 Z"/><path d="M10.89 5.97 L14.87 10.02 M14.87 5.97 L10.89 10.02"/></svg>',
    caret: '<svg data-hl="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M6.12 4.25 L8.69 6.82 C9.34 7.47 9.34 8.52 8.69 9.17 L6.12 11.74"/></svg>',
    more: '<svg data-hl="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7.78" cy="2.94" r="1.40" fill="currentColor" stroke="none"/><circle cx="7.78" cy="8.22" r="1.40" fill="currentColor" stroke="none"/><circle cx="7.78" cy="13.5" r="1.40" fill="currentColor" stroke="none"/></svg>',
  };
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Derived render bookkeeping and pointer/focus interaction state only.
  // The authoritative tab/group model is never copied out of renderer.js.
  let lastSignature = null;
  let pendingFocusKey = null;
  let suppressFocusRestore = false;
  let resizeState = null;
  let resizePreviewFrame = 0;
  let queuedPreviewWidth = null;
  let widthMetrics = {
    width: 248,
    preferredWidth: 248,
    minWidth: 200,
    maxWidth: 360,
    defaultWidth: 248,
  };

  newTabShortcut.textContent = api.platform === 'darwin' ? '⌘T' : `${blancI18n.t('key.ctrl')} T`;

  function titleFor(tab) {
    return tab.title || (tab.private ? blancI18n.t('tab.untitledPrivate') : blancI18n.t('tab.untitled'));
  }

  function bucketKey(tab) {
    return JSON.stringify([tab.groupId ?? null, !!tab.pinned]);
  }

  function railSignature(payload) {
    return JSON.stringify({
      activeTabId: payload.activeTabId,
      selectedTabIds: payload.selectedTabIds ?? [],
      verticalTabsTextSize: payload.verticalTabsTextSize,
      groups: (payload.groups || []).map(({ id, name, collapsed, color }) => ({ id, name, collapsed, color: color ?? null })),
      tabs: (payload.tabs || []).map((tab) => ({
        id: tab.id,
        title: tab.title,
        pageTitle: tab.pageTitle,
        url: tab.url,
        favicon: tab.favicon,
        isLoading: tab.isLoading,
        private: tab.private,
        pinned: tab.pinned,
        muted: tab.muted,
        audible: tab.audible,
        asleep: tab.asleep,
        groupId: tab.groupId ?? null,
        splitId: tab.splitId ?? null,
      })),
      splits: (payload.splits || []).map(({ id, tabIds, focusedIndex }) => ({ id, tabIds, focusedIndex })),
    });
  }

  function invoke(label, action) {
    try {
      Promise.resolve(action()).catch((error) => {
        console.error(`Vertical tabs: ${label} failed`, error);
      });
    } catch (error) {
      console.error(`Vertical tabs: ${label} failed`, error);
    }
  }

  // Actions that hand keyboard focus to the Island or page must not have a
  // closely-following tabs:updated render restore focus back into the rail.
  function invokeLeavingRail(label, action) {
    pendingFocusKey = null;
    suppressFocusRestore = true;
    invoke(label, action);
  }

  function announce(message) {
    announcer.textContent = '';
    requestAnimationFrame(() => { announcer.textContent = message; });
  }

  function applyWidthMetrics(payload = {}) {
    const width = Number(payload.verticalTabsWidth);
    if (!Number.isFinite(width) || width <= 0) return false;
    const preferredWidth = Number(payload.verticalTabsPreferredWidth);
    const minWidth = Number(payload.verticalTabsMinWidth);
    const maxWidth = Number(payload.verticalTabsMaxWidth);
    const defaultWidth = Number(payload.verticalTabsDefaultWidth);
    widthMetrics = {
      width,
      preferredWidth: Number.isFinite(preferredWidth) ? preferredWidth : width,
      minWidth: Number.isFinite(minWidth) ? minWidth : 200,
      maxWidth: Number.isFinite(maxWidth) ? maxWidth : 360,
      defaultWidth: Number.isFinite(defaultWidth) ? defaultWidth : 248,
    };
    document.documentElement.style.setProperty('--vertical-tabs-w', `${width}px`);
    resizeHandle.setAttribute('aria-valuemin', String(widthMetrics.minWidth));
    resizeHandle.setAttribute('aria-valuemax', String(widthMetrics.maxWidth));
    resizeHandle.setAttribute('aria-valuenow', String(width));
    resizeHandle.setAttribute('aria-valuetext', blancI18n.t('rail.widthValue', { width }));
    return true;
  }

  function commitWidth(width, message) {
    invoke('resize vertical tabs', async () => {
      const committed = await api.setVerticalTabsWidth(width);
      if (message) announce(message(committed));
    });
  }

  function queueWidthPreview(width) {
    queuedPreviewWidth = width;
    if (resizePreviewFrame) return;
    resizePreviewFrame = requestAnimationFrame(() => {
      resizePreviewFrame = 0;
      const queued = queuedPreviewWidth;
      queuedPreviewWidth = null;
      api.previewVerticalTabsWidth(queued);
    });
  }

  function clearQueuedWidthPreview() {
    if (resizePreviewFrame) cancelAnimationFrame(resizePreviewFrame);
    resizePreviewFrame = 0;
    queuedPreviewWidth = null;
  }

  function faviconFallbackLabel(tab) {
    try {
      const host = new URL(tab?.url || '').hostname.replace(/^www\./i, '');
      return Array.from(host)[0]?.toUpperCase() || '•';
    } catch {
      return '•';
    }
  }

  // Large sessions should only sample icons as their rows enter the rail.
  const iconTabs = new WeakMap();
  const visibleIcons = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (!isIntersecting) continue;
      visibleIcons.unobserve(target);
      if (target.isConnected) window.checkFaviconContrast(target, iconTabs.get(target));
    }
  }, {root: list});

  function faviconFor(tab) {
    const favicon = document.createElement('span');
    favicon.className = `favicon vertical-tab-favicon${tab.isLoading ? ' loading' : ''}`;
    favicon.setAttribute('aria-hidden', 'true');
    if (tab.isLoading) return favicon;
    if (tab.url === 'blanc://newtab/') {
      favicon.classList.add('start-page');
    } else if ((tab.url || '').startsWith('blanc://')) {
      favicon.classList.add('internal');
    } else if (tab.favicon) {
      favicon.classList.add('has-icon');
      iconTabs.set(favicon, tab);
      visibleIcons.observe(favicon);
      favicon.style.backgroundImage = `url("${tab.favicon.replace(/[\\"]/g, '\\$&')}")`;
    } else {
      favicon.classList.add('fallback');
      favicon.textContent = faviconFallbackLabel(tab);
    }
    return favicon;
  }

  function makeMarker(className, html, label) {
    const marker = document.createElement('span');
    marker.className = className;
    marker.innerHTML = __blancMarkup.createHTML(html);
    marker.title = label;
    marker.setAttribute('aria-hidden', 'true');
    return marker;
  }

  function startTitleScroll(viewport, text) {
    if (reducedMotion.matches) return;
    const overflow = Math.ceil(text.scrollWidth - viewport.clientWidth);
    if (overflow <= 1) return;
    // Travel at a steady reading speed, bounded so unusually long page titles
    // neither race past nor leave the user waiting indefinitely.
    const duration = Math.max(1600, Math.min(12000, Math.round(overflow / 0.045)));
    viewport.style.setProperty('--vertical-tab-title-offset', `${-overflow}px`);
    viewport.style.setProperty('--vertical-tab-title-duration', `${duration}ms`);
    viewport.dataset.overflowing = 'true';
    viewport.classList.add('scrolling');
    // The native tooltip would cover the moving title. Screen readers retain
    // the complete button aria-label; reduced-motion users keep the tooltip
    // because this function exits before removing it.
    viewport.closest('.vertical-tab-primary')?.removeAttribute('title');
  }

  function stopTitleScroll(viewport) {
    viewport.classList.remove('scrolling');
    viewport.style.removeProperty('--vertical-tab-title-offset');
    viewport.style.removeProperty('--vertical-tab-title-duration');
    delete viewport.dataset.overflowing;
    const primary = viewport.closest('.vertical-tab-primary');
    if (primary && !primary.hasAttribute('title') && document.documentElement.dataset.railPreviews !== 'on') {
      primary.title = viewport.textContent;
    }
  }

  function visiblePrimaryButtons() {
    return [...list.querySelectorAll('.vertical-tab-primary')];
  }

  function setRovingPrimary(target) {
    for (const button of visiblePrimaryButtons()) {
      button.tabIndex = button === target ? 0 : -1;
    }
  }

  function movePrimaryFocus(current, destination) {
    const buttons = visiblePrimaryButtons();
    if (!buttons.length) return;
    const currentIndex = Math.max(0, buttons.indexOf(current));
    let next;
    if (destination === 'first') next = buttons[0];
    else if (destination === 'last') next = buttons[buttons.length - 1];
    else {
      const offset = destination === 'previous' ? -1 : 1;
      next = buttons[(currentIndex + offset + buttons.length) % buttons.length];
    }
    setRovingPrimary(next);
    next.focus();
    next.scrollIntoView({ block: 'nearest' });
  }

  function focusKeyFor(element) {
    return rail.contains(element) ? element.closest('[data-focus-key]')?.dataset.focusKey ?? null : null;
  }

  function closeTabFromRail(tab, keepFocus) {
    if (keepFocus) {
      const buttons = visiblePrimaryButtons();
      const current = buttons.findIndex((button) => button.dataset.tabId === tab.id);
      const fallback = buttons[current + 1] || buttons[current - 1];
      pendingFocusKey = fallback?.dataset.focusKey ?? null;
    }
    invoke('close tab', () => api.closeTab(tab.id));
  }

  function activateTab(tab) {
    invokeLeavingRail('activate tab', () => api.activateTabFromRail(tab.id));
  }

  function primaryKeydown(event, tab, primary, closeButton) {
    if (event.altKey && event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault();
      keyboardMove('tab', tab.id, event.key === 'ArrowUp' ? 'up' : 'down');
      return;
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      movePrimaryFocus(primary, 'previous');
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      movePrimaryFocus(primary, 'next');
    } else if (event.key === 'Home') {
      event.preventDefault();
      movePrimaryFocus(primary, 'first');
    } else if (event.key === 'End') {
      event.preventDefault();
      movePrimaryFocus(primary, 'last');
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      closeButton.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      activateTab(tab);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      closeTabFromRail(tab, true);
    }
  }

  function tabRow(tab, activeTabId) {
    const title = titleFor(tab);
    const active = tab.id === activeTabId;
    const row = document.createElement('div');
    row.className =
      'vertical-tab-row' +
      (active ? ' active' : '') +
      (tab.private ? ' private' : '') +
      (tab.isLoading ? ' loading' : '') +
      (tab.asleep ? ' quiet' : '') +
      ((lastPayload?.selectedTabIds ?? []).includes(tab.id) ? ' selected' : '');
    row.setAttribute('role', 'listitem');
    row.dataset.tabId = tab.id;
    row.dataset.bucket = bucketKey(tab);
    row.dataset.dragTab = '';
    row.dataset.pinned = String(!!tab.pinned);
    row.dataset.groupId = tab.groupId ?? '';
    row.dataset.dragTitle = title;

    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'vertical-tab-primary';
    primary.dataset.tabId = tab.id;
    primary.dataset.focusKey = `tab:${tab.id}`;
    primary.tabIndex = -1;
    const states = [
      active && blancI18n.t('rail.state.active'),
      (lastPayload?.selectedTabIds ?? []).includes(tab.id) && blancI18n.t('rail.state.selected'),
      tab.private && blancI18n.t('rail.state.private'),
      tab.pinned && blancI18n.t('rail.state.pinned'),
      tab.isLoading && blancI18n.t('rail.state.loading'),
      tab.asleep && blancI18n.t('rail.state.quiet'),
      tab.muted ? blancI18n.t('rail.state.muted') : tab.audible && blancI18n.t('rail.state.playingAudio'),
    ].filter(Boolean);
    const rowLabel = active ? blancI18n.t('rail.tab.current', { title }) : blancI18n.t('dot.switchTo', { title });
    primary.setAttribute(
      'aria-label',
      states.length ? blancI18n.t('rail.tab.withStates', { label: rowLabel, states: states.join(', ') }) : rowLabel
    );
    if (active) primary.setAttribute('aria-current', 'page');
    if (document.documentElement.dataset.railPreviews !== 'on') primary.title = tab.pageTitle || title;
    // A renamed pin drawn as a tile shows neither name, so its tooltip carries both (F46).
    if (primary.title && tab.pinned && !tab.groupId && tab.pageTitle && tab.pageTitle !== title) primary.title = `${title} — ${tab.pageTitle}`;
    // A tab title is page data, not interface copy (pseudo-locale sweep): only
    // this button's title attribute and the title text below are exempt.
    if (tab.title) primary.dataset.i18nIgnore = 'title';

    primary.appendChild(faviconFor(tab));
    const titleEl = document.createElement('span');
    titleEl.className = 'vertical-tab-title';
    titleEl.dataset.i18nIgnore = '';
    titleEl.setAttribute('aria-hidden', 'true');
    const titleText = document.createElement('span');
    titleText.className = 'vertical-tab-title-text';
    titleText.textContent = title;
    titleEl.appendChild(titleText);
    titleEl.addEventListener('pointerenter', () => startTitleScroll(titleEl, titleText));
    titleEl.addEventListener('pointerleave', () => stopTitleScroll(titleEl));
    primary.appendChild(titleEl);

    if (tab.private) {
      const privateMarker = document.createElement('span');
      privateMarker.className = 'vertical-tab-private';
      privateMarker.textContent = blancI18n.t('rail.private.marker');
      privateMarker.setAttribute('aria-hidden', 'true');
      primary.appendChild(privateMarker);
    }
    // Quiet is dim-only here too (row dim + the aria states entry above); see
    // the 2026-08-18 quiet-marker-dim-only spec before reintroducing a marker.
    if (tab.pinned) {
      primary.appendChild(makeMarker('vertical-tab-state vertical-tab-pin', ICONS.pin, blancI18n.t('rail.marker.pinned')));
    }
    if (tab.muted) {
      primary.appendChild(makeMarker('vertical-tab-state vertical-tab-audio muted', ICONS.muted, blancI18n.t('rail.marker.muted')));
    } else if (tab.audible) {
      primary.appendChild(makeMarker('vertical-tab-state vertical-tab-audio', ICONS.audible, blancI18n.t('rail.marker.playingAudio')));
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'vertical-tab-close';
    close.innerHTML = __blancMarkup.createHTML(ICONS.close);
    close.dataset.tooltip = blancI18n.t('rail.close', { title });
    close.setAttribute('aria-label', close.dataset.tooltip);
    close.dataset.focusKey = `close:${tab.id}`;
    // ArrowRight from the row primary reaches this sibling without placing
    // every close action into the document's sequential Tab order.
    close.tabIndex = -1;
    close.dataset.noDrag = '';

    primary.addEventListener('focus', () => setRovingPrimary(primary));
    primary.addEventListener('click', () => activateTab(tab));
    primary.addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      event.preventDefault();
      closeTabFromRail(tab, false);
    });
    primary.addEventListener('keydown', (event) => primaryKeydown(event, tab, primary, close));
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      closeTabFromRail(tab, event.detail === 0);
    });
    close.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        setRovingPrimary(primary);
        primary.focus();
      }
    });

    row.append(primary, close);
    return row;
  }

  // Pinned and loose always render a drop target: an empty one is a hidden
  // zone that CSS reveals only while a drag is active.
  function emptyZone(kind) {
    const zone = document.createElement('div');
    zone.className = 'drag-empty-zone';
    zone.dataset.dragSection = kind;
    zone.setAttribute('aria-hidden', 'true');
    return zone;
  }

  function staticBucket(label, kind, tabs, activeTabId) {
    if (!tabs.length) return emptyZone(kind);
    const section = document.createElement('section');
    section.dataset.dragSection = kind;
    if (kind === 'pinned' && !tabs.some((tab) => tab.splitId)) section.dataset.tiles = '';
    section.className = 'vertical-tabs-section';
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', label);

    const heading = document.createElement('h2');
    heading.className = 'vertical-tabs-section-heading';
    heading.textContent = label;
    const count = document.createElement('span');
    // A split counts once, as it is drawn (F53).
    count.textContent = String(TabSections.rowsOf(tabs.map((tab) => tab.id), tabs).length);
    heading.appendChild(count);
    section.appendChild(heading);
    for (const row of rowsFor(tabs, activeTabId)) section.appendChild(row);
    return section;
  }

  /** A run of ungrouped tabs: plain rows with no heading, set apart from the
   * tinted group blocks around it (as in the island). The heading text stays
   * its accessible name. */
  function looseRun(tabs, activeTabId) {
    const section = document.createElement('section');
    section.className = 'vertical-tabs-section vertical-tabs-run';
    section.dataset.dragSection = 'loose';
    section.setAttribute('role', 'group');
    section.setAttribute('aria-label', blancI18n.t('rail.section.tabs'));
    for (const row of rowsFor(tabs, activeTabId)) section.appendChild(row);
    return section;
  }

  // Split View (F53): a split's tabs are one row (TabSections.rowsOf).
  // Choosing it shows the split, focused on its last-focused pane.
  let railSplits = [];
  function rowsFor(tabs, activeTabId) {
    const byId = new Map(tabs.map((tab) => [tab.id, tab]));
    return TabSections.rowsOf(tabs.map((tab) => tab.id), tabs).map((row) => (row.kind === 'tab'
      ? tabRow(byId.get(row.id), activeTabId)
      : splitRow(row.splitId, row.tabIds.map((id) => byId.get(id)), activeTabId)));
  }
  function splitRow(splitId, members, activeTabId) {
    const split = railSplits.find((s) => s.id === splitId);
    const focused = members[Math.min(split?.focusedIndex ?? 0, members.length - 1)] ?? members[0];
    const titles = members.map((tab) => titleFor(tab));
    const label = titles.length > 2
      ? blancI18n.t('split.rowLabelMore', { first: titles[0], count: titles.length - 1 })
      : blancI18n.t('split.rowLabel', { first: titles[0], second: titles[1] ?? '' });
    const row = document.createElement('div');
    row.className = 'vertical-tab-row vertical-split-row'
      + (members.some((tab) => tab.id === activeTabId) ? ' active' : '')
      + ((lastPayload?.selectedTabIds ?? []).includes(focused?.id) ? ' selected' : '');
    row.setAttribute('role', 'listitem');
    row.dataset.splitId = splitId;
    if ((lastPayload?.selectedTabIds ?? []).includes(focused?.id)) row.dataset.tabId = focused.id;
    row.setAttribute('aria-label', blancI18n.t('split.rowName', { titles: titles.join(' + ') }));
    row.dataset.i18nIgnore = 'aria-label';
    const primary = document.createElement('button');
    primary.type = 'button';
    primary.className = 'vertical-tab-primary';
    primary.dataset.tabId = focused?.id ?? '';
    primary.dataset.focusKey = `split:${splitId}`;
    primary.tabIndex = -1;
    primary.setAttribute('aria-label', blancI18n.t('dot.switchTo', { title: label }) + ((lastPayload?.selectedTabIds ?? []).includes(focused?.id) ? ', ' + blancI18n.t('rail.state.selected') : ''));
    primary.dataset.i18nIgnore = 'aria-label';
    const icons = document.createElement('span');
    icons.className = 'vertical-split-icons';
    for (const tab of members.slice(0, 4)) icons.appendChild(faviconFor(tab));
    const titleEl = document.createElement('span');
    titleEl.className = 'vertical-tab-title';
    titleEl.dataset.i18nIgnore = '';
    titleEl.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.className = 'vertical-tab-title-text';
    text.textContent = label;
    titleEl.appendChild(text);
    primary.append(icons, titleEl);
    if (focused) primary.addEventListener('click', () => activateTab(focused));
    row.appendChild(primary);
    return row;
  }

  // The group menu (tab group colors spec §6): main draws it in the overlay
  // beside this header, from the ⋮ or a right-click (renderer.js).
  let openGroupMenuId = null;
  function openRailGroupMenu(groupId, headerRow) {
    const r = headerRow.getBoundingClientRect();
    openGroupMenuId = groupId;
    headerRow.classList.add('menu-open');
    api.openGroupMenu(groupId, { right: r.right, top: r.top, bottom: r.bottom });
  }
  window.blancRailGroupMenu = {
    open(groupId) {
      const row = list.querySelector(`.vertical-tabs-group[data-group-id="${CSS.escape(groupId)}"] .vertical-tabs-group-row`);
      if (row) openRailGroupMenu(groupId, row);
    },
    closed(groupId, { focus }) {
      openGroupMenuId = null;
      list.querySelectorAll('.vertical-tabs-group-row.menu-open').forEach((row) => row.classList.remove('menu-open'));
      if (focus) list.querySelector(`.vertical-tabs-group[data-group-id="${CSS.escape(groupId)}"] .vertical-tabs-group-more`)?.focus();
    },
  };

  function groupSection(group, members, activeTabId, index) {
    if (!members.length) return null;
    const section = document.createElement('section');
    section.className = 'vertical-tabs-section vertical-tabs-group';
    section.setAttribute('role', 'group');
    section.dataset.dragSection = 'group';
    section.dataset.groupId = group.id;
    // The gap above a group names its first tab (tab-drag.js).
    section.dataset.firstTabId = members[0].id;
    TabSections.paintGroup(section, group, 'group-colored');
    section.dataset.collapsed = String(!!group.collapsed);

    const containsActive = members.some((tab) => tab.id === activeTabId);
    const header = document.createElement('button');
    header.type = 'button';
    header.className =
      'vertical-tabs-group-header' +
      (group.collapsed ? ' collapsed' : '') +
      (containsActive && group.collapsed ? ' contains-active' : '');
    header.dataset.focusKey = `group:${group.id}`;
    header.dataset.dragHeader = '';
    header.dataset.groupId = group.id;
    header.dataset.dragTitle = group.name;
    header.setAttribute('aria-expanded', String(!group.collapsed));
    const groupLabel = {
      name: group.name,
      count: members.length,
      state: group.collapsed ? blancI18n.t('rail.group.collapsed') : blancI18n.t('rail.group.expanded'),
    };
    header.setAttribute(
      'aria-label',
      containsActive
        ? blancI18n.t('rail.group.labelWithCurrent', groupLabel)
        : blancI18n.t('rail.group.label', groupLabel)
    );
    const headerId = `vertical-tabs-group-${index}`;
    header.id = headerId;
    section.setAttribute('aria-labelledby', headerId);

    const caret = document.createElement('span');
    caret.className = 'vertical-tabs-group-caret';
    caret.innerHTML = __blancMarkup.createHTML(ICONS.caret);
    caret.setAttribute('aria-hidden', 'true');
    // The color dot before the name; the block carries --group-color.
    const colorDot = group.color ? document.createElement('span') : null;
    if (colorDot) {
      colorDot.className = 'group-color-dot';
      colorDot.setAttribute('aria-hidden', 'true');
    }
    const name = document.createElement('span');
    name.className = 'vertical-tabs-group-name';
    name.textContent = group.name;
    name.dataset.i18nIgnore = ''; // a user-chosen group name
    const count = document.createElement('span');
    count.className = 'vertical-tabs-group-count';
    count.textContent = String(members.length);
    header.append(...[caret, colorDot, name, count].filter(Boolean));
    if (containsActive && group.collapsed) {
      const activeMarker = document.createElement('span');
      activeMarker.className = 'vertical-tabs-group-active';
      activeMarker.title = blancI18n.t('rail.group.containsCurrent');
      activeMarker.setAttribute('aria-hidden', 'true');
      header.appendChild(activeMarker);
    }

    header.addEventListener('click', () => {
      pendingFocusKey = header.dataset.focusKey;
      invoke('toggle group', () => api.toggleGroupCollapsed(group.id));
    });
    header.addEventListener('keydown', (event) => {
      if (event.altKey && event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
        event.preventDefault();
        keyboardMove('group', group.id, event.key === 'ArrowUp' ? 'up' : 'down');
        return;
      }
      if (event.key === 'ArrowRight' && group.collapsed) {
        event.preventDefault();
        header.click();
      } else if (event.key === 'ArrowLeft' && !group.collapsed) {
        event.preventDefault();
        header.click();
      } else if (event.key === 'ArrowDown' && !group.collapsed) {
        const first = section.querySelector('.vertical-tab-primary');
        if (first) {
          event.preventDefault();
          setRovingPrimary(first);
          first.focus();
        }
      }
    });
    // The header and its ⋮ sit side by side: a button can't hold a button.
    const headerRow = document.createElement('div');
    headerRow.className = 'vertical-tabs-group-row' + (openGroupMenuId === group.id ? ' menu-open' : '');
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'vertical-tabs-group-more';
    more.dataset.noDrag = '';
    more.dataset.focusKey = `group-more:${group.id}`;
    more.innerHTML = __blancMarkup.createHTML(ICONS.more);
    more.setAttribute('aria-label', blancI18n.t('groupMenu.options'));
    more.setAttribute('aria-haspopup', 'dialog');
    more.addEventListener('click', (event) => {
      event.stopPropagation();
      openRailGroupMenu(group.id, headerRow);
    });
    headerRow.append(header, more);
    section.appendChild(headerRow);

    if (!group.collapsed) {
      const pinned = members.filter((tab) => tab.pinned);
      const regular = members.filter((tab) => !tab.pinned);
      for (const row of rowsFor([...pinned, ...regular], activeTabId)) section.appendChild(row);
    }
    return section;
  }

  function restoreRovingFocus(payload, focusKey, shouldRestore) {
    const primaries = visiblePrimaryButtons();
    if (!primaries.length) return;
    const requestedPrimary = primaries.find((button) => button.dataset.focusKey === focusKey);
    const activePrimary = primaries.find((button) => button.dataset.tabId === payload.activeTabId);
    setRovingPrimary(requestedPrimary || activePrimary || primaries[0]);

    if (!shouldRestore || !focusKey) return;
    const focusTarget = [...rail.querySelectorAll('[data-focus-key]')]
      .find((element) => element.dataset.focusKey === focusKey);
    if (focusTarget) {
      if (focusTarget.classList.contains('vertical-tab-primary')) setRovingPrimary(focusTarget);
      focusTarget.focus();
    }
  }

  // New group names what it acts on: every selected tab when several are,
  // else this tab. When main's gate refuses (newGroupTarget), it reads as
  // unavailable, as the tab menu greys out New Group…, but stays focusable so
  // keyboard focus isn't dropped. That is display only: a click always asks
  // main, which re-checks, because not every change to the gate is broadcast.
  // Attributes are written only when they change, so a shown tooltip isn't
  // redrawn on every tab update.
  function renderNewGroupButton(payload) {
    if (!newGroupButton) return;
    const label = blancI18n.t((payload.selectedTabIds?.length ?? 0) > 1 ? 'rail.newGroupSelection' : 'rail.newGroup');
    const unavailable = String(payload.canStartGroup === false);
    if (newGroupButton.dataset.tooltip !== label) newGroupButton.dataset.tooltip = label;
    if (newGroupButton.getAttribute('aria-label') !== label) newGroupButton.setAttribute('aria-label', label);
    if (newGroupButton.getAttribute('aria-disabled') !== unavailable) newGroupButton.setAttribute('aria-disabled', unavailable);
  }

  // A drag (or a settling drop) freezes only the list: the newest payload
  // waits here and is rendered exactly once when the drag ends.
  function render(payload = {}) {
    if (drag.isActive()) {
      deferredPayload = payload;
      if (payload.tabLayout !== 'vertical') { drag.cancel(); return; }
      drag.notePayload(payload);
      return;
    }
    renderNow(payload);
  }

  function renderNow(payload = {}) {
    const previousSelection = lastPayload?.selectedTabIds ?? [];
    if (JSON.stringify(previousSelection) !== JSON.stringify(payload.selectedTabIds ?? [])) {
      const count = payload.selectedTabIds?.length ?? 0;
      announce(blancI18n.t(count ? 'tabsSelection.count' : 'tabsSelection.cleared', { count }));
    }
    lastPayload = payload;
    renderNewGroupButton(payload);
    const layout = payload.tabLayout === 'vertical' ? 'vertical' : 'island';
    if (!applyWidthMetrics(payload)) {
      // A vertical payload without main's authoritative width is incomplete;
      // fail closed to Island instead of inventing renderer geometry.
      document.documentElement.dataset.tabLayout = 'island';
      placeMainMenuButton('island');
      placeSpaceMark('island');
      rail.hidden = true;
      visibleIcons.disconnect();
      lastSignature = null;
      return;
    }
    document.documentElement.dataset.tabLayout = layout;
    placeMainMenuButton(layout);
    placeSpaceMark(layout);
    rail.dataset.textSize = ['large', 'extra-large'].includes(payload.verticalTabsTextSize)
      ? payload.verticalTabsTextSize : 'default';
    rail.hidden = layout !== 'vertical';
    rail.dataset.activeTabId = payload.activeTabId || '';
    if (layout !== 'vertical') {
      visibleIcons.disconnect();
      lastSignature = null;
      return;
    }

    const signature = railSignature(payload);
    if (signature === lastSignature) return;
    lastSignature = signature;
    visibleIcons.disconnect();

    // A blurred chrome document retains its last activeElement. Never treat
    // that stale element as a restoration request: a later title/favicon/
    // loading broadcast must not pull focus back from page content or an
    // overlay after the explicit handoff has completed.
    const chromeOwnsFocus = document.hasFocus();
    const focusedKey = pendingFocusKey ||
      (chromeOwnsFocus ? focusKeyFor(document.activeElement) : null);
    const shouldRestoreFocus = !suppressFocusRestore && chromeOwnsFocus;
    pendingFocusKey = null;
    const scrollTop = list.scrollTop;
    const tabs = payload.tabs || [];
    const groups = payload.groups || [];
    railSplits = payload.splits || [];
    const activeTabId = payload.activeTabId;
    const knownGroupIds = new Set(groups.map((group) => group.id));
    const fragment = document.createDocumentFragment();

    const standalonePins = tabs.filter((tab) => tab.pinned && (tab.groupId ?? null) === null);
    fragment.appendChild(staticBucket(blancI18n.t('rail.section.pinned'), 'pinned', standalonePins, activeTabId));

    // Groups and runs of ungrouped tabs, in tab order, as the island draws
    // them (tab-sections.js). Invalid orphaned group ids should never escape
    // main's model, but keep their tabs visible as a run if a future
    // migration briefly produces one.
    const byId = new Map(tabs.map((tab) => [tab.id, tab]));
    let groupIndex = 0;
    let endsInRun = false;
    for (const entry of TabSections.sectionsOf(tabs)) {
      const members = entry.tabIds.map((id) => byId.get(id));
      const group = entry.groupId && knownGroupIds.has(entry.groupId)
        ? groups.find((candidate) => candidate.id === entry.groupId)
        : null;
      if (group) {
        const section = groupSection(group, members, activeTabId, groupIndex);
        groupIndex += 1;
        if (section) fragment.appendChild(section);
        endsInRun = false;
      } else {
        fragment.appendChild(looseRun(members.filter((tab) => !tab.pinned), activeTabId));
        endsInRun = true;
      }
    }
    // Below a last group there is still a place for an ungrouped tab: the
    // empty zone a drag reveals.
    if (!endsInRun) fragment.appendChild(emptyZone('loose'));

    list.replaceChildren(fragment);
    list.scrollTop = scrollTop;
    restoreRovingFocus(payload, focusedKey, shouldRestoreFocus);
  }

  const dragApi = window.blancTabDrag;
  let lastPayload = null;
  let deferredPayload = null;

  async function railMove(intent) {
    const message = dragApi.describeMove(lastPayload, intent);
    const focusKey = intent.kind === 'group' ? `group:${intent.id}` : `tab:${intent.id}`;
    pendingFocusKey = focusKey;
    let ok = false;
    try {
      ok = intent.kind === 'group'
        ? await api.reorderGroup(intent.id, intent.beforeGroupId)
        : await api.moveTab(intent.id, { groupId: intent.groupId, beforeId: intent.beforeId });
    } catch (error) {
      console.error('Vertical tabs: move failed', error);
    }
    if (ok === true) {
      announce(message);
    } else {
      // No broadcast will consume the focus intent of a rejected move.
      window.setTimeout(() => {
        if (pendingFocusKey === focusKey) pendingFocusKey = null;
      }, 100);
    }
    return ok === true;
  }

  const drag = dragApi.attach({
    list,
    document,
    window,
    onDrop: railMove,
    announce,
    onActiveChange(active) {
      if (active) { api.selectTab(null, 'clear'); return; }
      const payload = deferredPayload;
      deferredPayload = null;
      if (payload) renderNow(payload);
    },
  });

  function keyboardMove(kind, id, direction) {
    if (!lastPayload) return;
    const result = kind === 'group'
      ? dragApi.keyboardGroupMove(lastPayload, id, direction)
      : dragApi.keyboardTabMove(lastPayload, id, direction);
    if (!result) return;
    if (result.stop) {
      announce(result.stop === 'top' ? blancI18n.t('rail.move.top') : blancI18n.t('rail.move.bottom'));
      return;
    }
    invoke('move with keyboard', () => railMove(result.intent));
  }

  useIslandButton.addEventListener('click', () => {
    invokeLeavingRail('change tab layout', () => api.setTabLayout('island'));
  });
  newTabButton.addEventListener('click', () => {
    invokeLeavingRail('create tab', () => api.createTab(null, { focusAddress: true }));
  });
  newGroupButton?.addEventListener('click', () => {
    invokeLeavingRail('start a new group', () => api.beginNewGroup());
  });
  resizeHandle.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    resizeState = {
      pointerId: event.pointerId,
      startWidth: widthMetrics.preferredWidth,
      lastWidth: widthMetrics.width,
    };
    resizeHandle.setPointerCapture(event.pointerId);
    document.documentElement.dataset.verticalTabsResizing = 'true';
  });
  resizeHandle.addEventListener('pointermove', (event) => {
    if (!resizeState || resizeState.pointerId !== event.pointerId) return;
    const width = Math.round(event.clientX);
    resizeState.lastWidth = width;
    queueWidthPreview(width);
  });
  resizeHandle.addEventListener('pointerup', (event) => {
    if (!resizeState || resizeState.pointerId !== event.pointerId) return;
    const width = resizeState.lastWidth;
    resizeState = null;
    clearQueuedWidthPreview();
    delete document.documentElement.dataset.verticalTabsResizing;
    if (resizeHandle.hasPointerCapture(event.pointerId)) {
      resizeHandle.releasePointerCapture(event.pointerId);
    }
    commitWidth(width, (committed) => blancI18n.t('rail.widthAnnounce', { width: committed }));
  });
  resizeHandle.addEventListener('pointercancel', (event) => {
    if (!resizeState || resizeState.pointerId !== event.pointerId) return;
    const startWidth = resizeState.startWidth;
    resizeState = null;
    clearQueuedWidthPreview();
    delete document.documentElement.dataset.verticalTabsResizing;
    api.previewVerticalTabsWidth(startWidth);
  });
  resizeHandle.addEventListener('lostpointercapture', () => {
    if (!resizeState) return;
    const width = resizeState.lastWidth;
    resizeState = null;
    clearQueuedWidthPreview();
    delete document.documentElement.dataset.verticalTabsResizing;
    commitWidth(width, (committed) => blancI18n.t('rail.widthAnnounce', { width: committed }));
  });
  resizeHandle.addEventListener('dblclick', (event) => {
    event.preventDefault();
    commitWidth(
      widthMetrics.defaultWidth,
      (committed) => blancI18n.t('rail.widthReset', { width: committed })
    );
  });
  resizeHandle.addEventListener('keydown', (event) => {
    let nextWidth = null;
    const step = event.shiftKey ? 24 : 8;
    if (event.key === 'ArrowLeft') nextWidth = widthMetrics.width - step;
    if (event.key === 'ArrowRight') nextWidth = widthMetrics.width + step;
    if (event.key === 'Home') nextWidth = widthMetrics.minWidth;
    if (event.key === 'End') nextWidth = widthMetrics.maxWidth;
    if (event.key === 'Enter' || event.key === ' ') {
      nextWidth = widthMetrics.defaultWidth;
    }
    if (nextWidth === null) return;
    event.preventDefault();
    event.stopPropagation();
    commitWidth(nextWidth, (committed) => blancI18n.t('rail.widthAnnounce', { width: committed }));
  });
  list.addEventListener('click', (event) => {
    const primary = event.target.closest('.vertical-tab-primary');
    if (!primary || (!event.shiftKey && !(navigator.platform.includes('Mac') ? event.metaKey : event.ctrlKey))) return;
    event.preventDefault(); event.stopImmediatePropagation();
    primary.focus();
    api.selectTab(primary.dataset.tabId, event.shiftKey ? 'range' : 'toggle');
  }, true);
  list.addEventListener('keydown', (event) => {
    if (!event.shiftKey || event.altKey || !['ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const primary = event.target.closest('.vertical-tab-primary');
    if (!primary) return;
    event.preventDefault(); event.stopImmediatePropagation();
    primary.focus();
    api.selectTab(primary.dataset.tabId, event.key === 'ArrowUp' ? 'extend-up' : 'extend-down').then(id => {
      requestAnimationFrame(() => list.querySelector(`.vertical-tab-primary[data-tab-id="${CSS.escape(id ?? '')}"]`)?.focus());
    });
  }, true);
  rail.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !rail.dataset.activeTabId) return;
    if (lastPayload?.selectedTabIds?.length) {
      event.preventDefault(); event.stopPropagation(); api.selectTab(null, 'clear'); return;
    }
    event.preventDefault();
    event.stopPropagation();
    invokeLeavingRail(
      'return focus to active tab',
      () => api.activateTabFromRail(rail.dataset.activeTabId)
    );
  });
  // A rail-originated action hands focus to page/overlay content. Background
  // tab updates stay forbidden from restoring the rail until the user
  // deliberately focuses a rail control again.
  rail.addEventListener('focusin', () => {
    suppressFocusRestore = false;
  });

  api.onVerticalTabsWidth((metrics) => {
    applyWidthMetrics(metrics);
  });
  reducedMotion.addEventListener?.('change', (event) => {
    if (!event.matches) return;
    for (const title of rail.querySelectorAll('.vertical-tab-title.scrolling')) {
      stopTitleScroll(title);
    }
  });

  window.blancVerticalTabs = Object.freeze({ render });
})();

}
