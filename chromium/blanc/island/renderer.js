{
const __blancAllowed = new Set(["<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M3.84 3.84 L12.16 12.16 M12.16 3.84 L3.84 12.16\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M3.00 8.25 L12.99 8.25\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M6.59 1.75 L9.40 1.75 C13.56 1.75 14.25 2.43 14.25 6.59 L14.25 9.40 C14.25 13.56 13.56 14.25 9.40 14.25 L6.59 14.25 C2.43 14.25 1.75 13.56 1.75 9.40 L1.75 6.59 C1.75 2.43 2.43 1.75 6.59 1.75 Z\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M9.87 4.25 L7.30 6.82 C6.65 7.47 6.65 8.52 7.30 9.17 L9.87 11.74\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M6.12 4.25 L8.69 6.82 C9.34 7.47 9.34 8.52 8.69 9.17 L6.12 11.74\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M8.25 3.25 L8.25 13.24 M3.25 8.25 L13.24 8.25\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M14.25 7.98 A6.38 6.38 0 1 1 7.86 1.60 A6.93 6.93 0 0 1 12.65 3.65 L13.76 4.76 M14.25 1.60 L14.25 3.60 C14.25 4.51 13.51 5.25 12.60 5.25 L10.60 5.25\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M1.75 8 A6.25 6.25 0 1 0 14.25 8 A6.25 6.25 0 1 0 1.75 8 Z\"/><path d=\"M6.78 5.75 L9.21 5.75 A1.10 1.10 0 0 1 10.25 6.78 L10.25 9.21 A1.10 1.10 0 0 1 9.21 10.25 L6.78 10.25 A1.10 1.10 0 0 1 5.75 9.21 L5.75 6.78 A1.10 1.10 0 0 1 6.78 5.75 Z\" fill=\"currentColor\" stroke=\"none\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M8 14.17 C7.73 14.17 7.47 14.09 7.25 13.91 C4.11 11.48 1.6 9.28 1.6 6.23 C1.6 4.16 3.18 2.48 5.26 2.48 C6.41 2.48 7.42 3.05 8 3.93 C8.57 3.05 9.58 2.48 10.73 2.48 C12.81 2.48 14.4 4.16 14.4 6.23 C14.4 9.28 11.88 11.48 8.75 13.91 C8.53 14.09 8.26 14.17 8 14.17 Z\"/></svg>","<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M8.25 1.48 L8.25 8.93 M4.53 6.04 L6.93 8.4 C7.66 9.11 8.79 9.11 9.46 8.4 L11.67 6.04 M1.75 9.69 L1.75 11.97 A2.28 2.28 0 0 0 4.07 14.25 L12.10 14.25 A2.28 2.28 0 0 0 14.25 11.97 L14.25 9.69\"/></svg>"]);
const __blancMarkup = trustedTypes.createPolicy("blanc-static-renderer", {createHTML(value) { if (!__blancAllowed.has(value)) throw new TypeError('Unapproved static markup'); return value; }});
// Renderer for the chrome strip — the slim band the resting island pill
// floats in, plus window controls. The island's
// expanded states live in a separate overlay WebContentsView (overlay.js)
// so they can float over the web content.
(() => {
  const { platform } = window.browserAPI;
  const isMac = platform === 'darwin';
  document.documentElement.dataset.platform = platform;
  // The floating Island (auto-hide, float style) runs this document again in
  // small views above the page, each showing one element of the strip.
  const floatSurface = window.location.hostname === 'float' || window.location.search === '?surface=float';
  if (floatSurface) document.documentElement.dataset.surface = 'float';
  // The floating Glance card's chrome runs it again too, showing only the
  // card (main.js ensureGlanceCardView).
  const glanceSurface = window.location.hostname === 'glance' || window.location.search === '?surface=glance';
  if (glanceSurface) document.documentElement.dataset.surface = 'glance';
  // Copies of the strip draw from its broadcasts but never report geometry:
  // the strip itself is the one authority.
  const copySurface = floatSurface || glanceSurface;
  // Window coordinates of an element: its place on the strip stage (#chrome).
  // The strip's stage sits at the window's origin; a float view's stage is
  // shifted by the view's origin and, mid-slide, by the slide.
  const stageRect = (el) => {
    const r = el.getBoundingClientRect();
    const stage = document.getElementById('chrome').getBoundingClientRect();
    const left = r.left - stage.left;
    const top = r.top - stage.top;
    return { x: left, y: top, left, top, right: left + r.width, bottom: top + r.height, width: r.width, height: r.height };
  };
  if (isMac) document.body.classList.add('mac');

  // Tooltips for the strip's buttons (the pill, the Glance header, the side
  // list). Each carries data-tooltip rather than a native title, like the
  // overlay's (overlay.js islandTip), so the two look and time alike. The
  // strip is only 68px tall and the page view covers anything past it, so
  // main draws the tip in its own small view (tooltip.html): this measures it
  // with the same .island-tip styles and asks main to float it under the
  // button. Visual only; each button's aria-label already says the same.
  const stripTipMeasure = document.createElement('div');
  stripTipMeasure.className = 'island-tip';
  stripTipMeasure.setAttribute('aria-hidden', 'true');
  document.body.append(stripTipMeasure);
  const STRIP_TIP_DELAY_MS = 350;
  let stripTipTarget = null;
  let stripTipTimer = 0;
  let stripTipShown = false;
  let stripTipPointer = null;

  function showStripTip(el) {
    const text = el.dataset.tooltip;
    if (!text || !el.isConnected) return;
    stripTipMeasure.textContent = text;
    const tip = stripTipMeasure.getBoundingClientRect();
    const box = stageRect(el);
    window.browserAPI.showTooltip({
      text,
      anchor: { x: box.x, y: box.y, width: box.width, height: box.height },
      width: tip.width,
      height: tip.height,
      privateTheme: document.documentElement.dataset.theme === 'private',
    });
    stripTipShown = true;
  }

  function hideStripTip() {
    clearTimeout(stripTipTimer);
    stripTipTarget = null;
    if (!stripTipShown) return;
    stripTipShown = false;
    window.browserAPI.hideTooltip();
  }

  function aimStripTip(el, delay) {
    if (el === stripTipTarget) return;
    hideStripTip();
    if (!el || !el.dataset.tooltip) return;
    stripTipTarget = el;
    if (delay) stripTipTimer = setTimeout(() => showStripTip(el), delay);
    else showStripTip(el);
  }

  document.addEventListener('pointermove', (e) => {
    stripTipPointer = { x: e.clientX, y: e.clientY };
    aimStripTip(e.target.closest?.('[data-tooltip]') || null, STRIP_TIP_DELAY_MS);
  });
  document.documentElement.addEventListener('pointerleave', () => {
    stripTipPointer = null;
    hideStripTip();
  });
  document.addEventListener('pointerdown', hideStripTip, true);
  document.addEventListener('focusin', (e) => {
    const el = e.target.closest?.('[data-tooltip]');
    if (el && el.matches(':focus-visible')) aimStripTip(el, 0);
  });
  document.addEventListener('focusout', (e) => {
    if (e.target === stripTipTarget) hideStripTip();
  });
  // The strip redraws its buttons on every tab update: carry the tip over to
  // whatever button now sits under a still pointer, and keep a shown tip's
  // text current (a download count, Reload turning into Stop).
  new MutationObserver((mutations) => {
    if (!stripTipTarget) return;
    if (!stripTipTarget.isConnected) {
      const shown = stripTipShown;
      const under = stripTipPointer
        && document.elementFromPoint(stripTipPointer.x, stripTipPointer.y)?.closest('[data-tooltip]');
      hideStripTip();
      if (under) aimStripTip(under, shown ? 0 : STRIP_TIP_DELAY_MS);
    } else if (stripTipShown && mutations.some((m) => m.target === stripTipTarget && m.type === 'attributes')) {
      showStripTip(stripTipTarget);
    }
  }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-tooltip'] });

  // Right-click opens the pill's unified menu, or a vertical-rail row's tab
  // menu (both native, built in main). Everywhere else on the strip — window
  // controls, empty drag band — shows nothing. Rail rows record their tab id
  // at event time (same mechanism as the overlay's rows): main reads the id
  // instead of hit-testing coordinates the strip may have re-rendered under.
  document.addEventListener('contextmenu', (e) => {
    // The Glance header's title and empty area address the reference tab;
    // its buttons are controls and open nothing.
    const onGlanceHeader = !!e.target.closest('#glanceHeader') && !e.target.closest('button, [role="button"]');
    window.__blancCtxRowTabId =
      e.target.closest('.vertical-tab-row[data-tab-id]')?.dataset.tabId
      ?? (onGlanceHeader ? state.glanceTabId : null)
      ?? null;
    // A rail group header opens its group menu (tab group colors spec §6).
    const groupHeader = window.__blancCtxRowTabId == null
      ? e.target.closest('.vertical-tabs-group-row')?.querySelector('.vertical-tabs-group-header[data-group-id]')
      : null;
    if (groupHeader) {
      e.preventDefault();
      window.blancRailGroupMenu?.open(groupHeader.dataset.groupId);
      return;
    }
    // The Space mark in the rail's first row opens the Spaces menu, as a
    // click does; on the Island it is part of the pill and its menu.
    const railSpaceMark = e.target.closest('.vertical-tabs-toolbar #pillSpace');
    if (railSpaceMark) {
      e.preventDefault();
      railSpaceMark.click();
      return;
    }
    if (!e.target.closest('#islandPill') && window.__blancCtxRowTabId == null) {
      e.preventDefault();
    }
  });

  const chromeEl = document.getElementById('chrome');
  const stripEl = document.getElementById('strip');
  const islandPill = document.getElementById('islandPill');
  const pillDots = document.getElementById('pillDots');
  const pillNav = document.getElementById('pillNav');
  const pillActions = document.getElementById('pillActions');
  const pillFavicon = document.getElementById('pillFavicon');
  const pillDomain = document.getElementById('pillDomain');
  const pillSlash = document.getElementById('pillSlash');
  const pillShortcuts = document.getElementById('pillShortcuts');
  const pillFillHint = document.getElementById('pillFillHint');
  const fillHintLabel = blancI18n.t('pill.fillHint', {
    shortcut: isMac ? '⌥⌘P' : `${blancI18n.t('key.ctrl')}+${blancI18n.t('key.shift')}+P`,
  });
  pillFillHint.dataset.tooltip = fillHintLabel;
  pillFillHint.setAttribute('aria-label', fillHintLabel);
  const pillShield = document.getElementById('pillShield');
  const pillShieldCount = document.getElementById('pillShieldCount');
  const pillSpace = document.getElementById('pillSpace');
  const pillSpaceSymbol = document.getElementById('pillSpaceSymbol');
  const pillSpaceName = document.getElementById('pillSpaceName');
  const pillCapture = document.getElementById('pillCapture');
  const pillCaptureMic = document.getElementById('pillCaptureMic');
  const pillCaptureCam = document.getElementById('pillCaptureCam');
  const pillDisplayShare = document.getElementById('pillDisplayShare');
  const pillInsecure = document.getElementById('pillInsecure');
  const pillPrivateChip = document.getElementById('pillPrivateChip');
  const pillSourceChip = document.getElementById('pillSourceChip');
  const pillMiniOpen = document.getElementById('pillMiniOpen');
  const pillMiniSpaces = document.getElementById('pillMiniSpaces');
  const windowControls = document.getElementById('windowControls');
  const mainMenuButton = document.getElementById('mainMenuButton');
  const glanceCard = document.getElementById('glanceCard');
  const glanceHeader = document.getElementById('glanceHeader');
  const glanceFavicon = document.getElementById('glanceFavicon');
  const glanceTitle = document.getElementById('glanceTitle');
  const glancePrivate = document.getElementById('glancePrivate');
  const glanceIdentity = document.querySelector('#glanceHeader .glance-tab-identity');
  let shownGlanceTabId = null;
  const glanceOpenAsTab = document.getElementById('glanceOpenAsTab');
  const glanceKeepSplit = document.getElementById('glanceKeepSplit');
  const glanceChange = document.getElementById('glanceChange');
  const glanceClose = document.getElementById('glanceClose');
  const glanceBack = document.getElementById('glanceBack');
  const glanceReload = document.getElementById('glanceReload');
  const glanceStatus = document.getElementById('glanceStatus');

  let state = {
    tabs: [],
    activeTabId: null,
    glanceTabId: null,
    groups: [],
    tabLayout: 'island',
  };
  let glanceLayout = null;
  /** Overlay mode mirrored from main — the pill hides while the command
   * bar is expanded in place ('panel'); the palette keeps it visible. */
  let islandMode = null;
  /** Resolved app appearance pushed by main before prefers-color-scheme has
   * propagated. Cleared as soon as the media query catches up so --bg remains
   * the canonical steady-state color. */
  let pendingThemeAppearance = null;
  let themeHandoffPending = false;
  const darkSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

  const ICONS = {
    close: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M3.84 3.84 L12.16 12.16 M12.16 3.84 L3.84 12.16"/></svg>',
    minimize: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M3.00 8.25 L12.99 8.25"/></svg>',
    maximize: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M6.59 1.75 L9.40 1.75 C13.56 1.75 14.25 2.43 14.25 6.59 L14.25 9.40 C14.25 13.56 13.56 14.25 9.40 14.25 L6.59 14.25 C2.43 14.25 1.75 13.56 1.75 9.40 L1.75 6.59 C1.75 2.43 2.43 1.75 6.59 1.75 Z"/></svg>',
  };

  // Shared by the downloads button's own glyph and its submerged copy in the
  // cistern, which must be the same drawing at a different size.
  const DOWNLOAD_D = 'M8.25 1.48 L8.25 8.93 M4.53 6.04 L6.93 8.4 C7.66 9.11 8.79 9.11 9.46 8.4 L11.67 6.04 M1.75 9.69 L1.75 11.97 A2.28 2.28 0 0 0 4.07 14.25 L12.10 14.25 A2.28 2.28 0 0 0 14.25 11.97 L14.25 9.69';
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PILL_ICONS = {
    back: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M9.87 4.25 L7.30 6.82 C6.65 7.47 6.65 8.52 7.30 9.17 L9.87 11.74"/></svg>',
    forward: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M6.12 4.25 L8.69 6.82 C9.34 7.47 9.34 8.52 8.69 9.17 L6.12 11.74"/></svg>',
    plus: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M8.25 3.25 L8.25 13.24 M3.25 8.25 L13.24 8.25"/></svg>',
    reload: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M14.25 7.98 A6.38 6.38 0 1 1 7.86 1.60 A6.93 6.93 0 0 1 12.65 3.65 L13.76 4.76 M14.25 1.60 L14.25 3.60 C14.25 4.51 13.51 5.25 12.60 5.25 L10.60 5.25"/></svg>',
    // Deliberately NOT an ✕ (which is what most browsers use for stop): the
    // pill's trailing cluster already ends in the close-tab ✕, so a loading
    // tab drew a second, near-identical ✕ two buttons away from it. The ring
    // is the reload arc's own r=5, so the glyph doesn't change size when the
    // two swap; the filled square inside reads as an action rather than
    // progress, which the favicon slot's spinner (.favicon.loading) already
    // carries a centimetre to the left.
    stop: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M1.75 8 A6.25 6.25 0 1 0 14.25 8 A6.25 6.25 0 1 0 1.75 8 Z"/><path d="M6.78 5.75 L9.21 5.75 A1.10 1.10 0 0 1 10.25 6.78 L10.25 9.21 A1.10 1.10 0 0 1 9.21 10.25 L6.78 10.25 A1.10 1.10 0 0 1 5.75 9.21 L5.75 6.78 A1.10 1.10 0 0 1 6.78 5.75 Z" fill="currentColor" stroke="none"/></svg>',
    heart: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M8 14.17 C7.73 14.17 7.47 14.09 7.25 13.91 C4.11 11.48 1.6 9.28 1.6 6.23 C1.6 4.16 3.18 2.48 5.26 2.48 C6.41 2.48 7.42 3.05 8 3.93 C8.57 3.05 9.58 2.48 10.73 2.48 C12.81 2.48 14.4 4.16 14.4 6.23 C14.4 9.28 11.88 11.48 8.75 13.91 C8.53 14.09 8.26 14.17 8 14.17 Z"/></svg>',
    download: "<svg data-hl=\"16\" viewBox=\"0 0 16 16\"><path d=\"M8.25 1.48 L8.25 8.93 M4.53 6.04 L6.93 8.4 C7.66 9.11 8.79 9.11 9.46 8.4 L11.67 6.04 M1.75 9.69 L1.75 11.97 A2.28 2.28 0 0 0 4.07 14.25 L12.10 14.25 A2.28 2.28 0 0 0 14.25 11.97 L14.25 9.69\"/></svg>",
    // The only ✕ in the pill; see `stop` above. Drawn 8 units across — larger
    // than the panel row's close (overlay.js ICONS.close) — so it carries the
    // same optical weight as its neighbours, reload's r=5 ring and the heart,
    // instead of reading a size smaller beside them.
    close: '<svg data-hl="16" viewBox="0 0 16 16"><path d="M3.84 3.84 L12.16 12.16 M12.16 3.84 L3.84 12.16"/></svg>',
  };

  // ---- Split View (F53, spec D9): pane cards and dividers --------------
  // Main sends each pane's card and page rect (split-layout.js). The page
  // views sit inside the cards, so this document draws each card's border
  // and the dividers in the space around them; the corner tabs are views of
  // their own (main.js). Geometry rides CSS custom properties.
  const splitPanesEl = document.getElementById('splitPanes');
  const splitFrames = new Map(); // tabId -> card element
  let splitLayoutState = null;

  const placeAt = (el, rect) => {
    el.style.setProperty('--split-x', `${rect.x}px`);
    el.style.setProperty('--split-y', `${rect.y}px`);
    el.style.setProperty('--split-w', `${rect.width}px`);
    el.style.setProperty('--split-h', `${rect.height}px`);
  };

  function splitFrame(tabId) {
    let el = splitFrames.get(tabId);
    if (el) return el;
    el = document.createElement('div');
    el.className = 'split-pane-frame';
    el.dataset.tabId = tabId;
    el.setAttribute('aria-hidden', 'true');
    splitFrames.set(tabId, el);
    // Cards come before the dividers, in the order they are made.
    splitPanesEl.insertBefore(el, splitPanesEl.querySelector('.split-divider'));
    return el;
  }

  function splitDivider(index, axis) {
    const el = document.createElement('div');
    el.className = 'split-divider';
    el.tabIndex = 0;
    el.setAttribute('role', 'separator');
    el.setAttribute('aria-label', blancI18n.t('split.dividerLabel'));
    el.dataset.index = String(index);
    el.dataset.axis = axis;
    el.setAttribute('aria-orientation', axis === 'x' ? 'vertical' : 'horizontal');
    const grip = document.createElement('span');
    grip.className = 'split-divider-grip';
    el.append(grip);
    let drag = null;
    const report = (point) => {
      if (!splitLayoutState) return;
      window.browserAPI.resizeSplit(splitLayoutState.splitId, index, axis, point);
    };
    el.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || el.dataset.saved !== 'true') return;
      event.preventDefault();
      const r = el.getBoundingClientRect();
      drag = { pointerId: event.pointerId, dx: event.clientX - (r.left + r.width / 2), dy: event.clientY - (r.top + r.height / 2) };
      el.setPointerCapture(event.pointerId);
    });
    const finish = (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      drag = null;
      if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
    };
    el.addEventListener('pointermove', (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      // A release this document never heard (it landed in a page view) must
      // not leave the divider following a plain hover.
      if (!(event.buttons & 1)) { finish(event); return; }
      report({ x: Math.round(event.clientX - drag.dx), y: Math.round(event.clientY - drag.dy) });
    });
    el.addEventListener('pointerup', finish);
    el.addEventListener('pointercancel', finish);
    el.addEventListener('lostpointercapture', () => { drag = null; });
    el.addEventListener('dblclick', () => splitLayoutState && window.browserAPI.resetSplit(splitLayoutState.splitId));
    el.addEventListener('keydown', (event) => {
      if (!splitLayoutState || el.dataset.saved !== 'true') return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        window.browserAPI.resetSplit(splitLayoutState.splitId);
        return;
      }
      const keys = axis === 'x' ? { ArrowLeft: -1, ArrowRight: 1 } : { ArrowUp: -1, ArrowDown: 1 };
      const dir = keys[event.key];
      if (!dir) return;
      event.preventDefault();
      const r = el.getBoundingClientRect();
      const step = Math.round(window.innerWidth * (event.shiftKey ? 0.05 : 0.02)) * dir;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      report(axis === 'x' ? { x: Math.round(cx + step), y: Math.round(cy) } : { x: Math.round(cx), y: Math.round(cy + step) });
    });
    return el;
  }

  function renderSplitPanes(layout) {
    splitLayoutState = layout;
    const visible = !!layout?.panes?.length;
    splitPanesEl.hidden = !visible;
    stripEl.classList.toggle('split-open', visible);
    if (!visible) {
      for (const el of splitFrames.values()) el.remove();
      splitFrames.clear();
      splitPanesEl.querySelectorAll('.split-divider').forEach((el) => el.remove());
      return;
    }
    const keep = new Set(layout.panes.map((p) => p.tabId));
    for (const [tabId, el] of splitFrames) {
      if (!keep.has(tabId)) { el.remove(); splitFrames.delete(tabId); }
    }
    for (const pane of layout.panes) {
      const el = splitFrame(pane.tabId);
      el.hidden = !pane.frame;
      if (pane.frame) placeAt(el, pane.frame);
      el.classList.toggle('focused', !!pane.focused);
      el.classList.toggle('private', !!pane.private);
    }
    const existing = [...splitPanesEl.querySelectorAll('.split-divider')];
    layout.dividers.forEach((d, i) => {
      let el = existing[i];
      if (!el || el.dataset.index !== String(d.index) || el.dataset.axis !== d.axis) {
        el?.remove();
        el = splitDivider(d.index, d.axis);
      }
      el.dataset.saved = String(!!d.saved);
      placeAt(el, d.rect);
      // Re-appending a divider would move it in the DOM, which drops its
      // pointer capture in the middle of a drag.
      if (!el.isConnected) splitPanesEl.append(el);
    });
    existing.slice(layout.dividers.length).forEach((el) => el.remove());
  }

  // The reference header reuses the pill's own back and reload glyphs.
  glanceBack.innerHTML = __blancMarkup.createHTML(PILL_ICONS.back);
  glanceReload.innerHTML = __blancMarkup.createHTML(PILL_ICONS.reload);
  glanceReload.dataset.mode = 'reload';

  /** A quiet icon button for the pill. stopPropagation keeps a click on the
   * button from bubbling to the pill (which would open the panel). */
  function pillButton(iconKey, title, onClick) {
    const b = document.createElement('button');
    b.className = 'pill-btn';
    b.innerHTML = __blancMarkup.createHTML(PILL_ICONS[iconKey]);
    b.dataset.tooltip = title;
    b.setAttribute('aria-label', title);
    // Don't let a mouse click focus the button. Reload (and friends) retain
    // focus after a click since they don't navigate away; a later keypress
    // then flips :focus-visible on and paints a stray circular ring
    // (border-radius:50%) in the resting pill. preventDefault on mousedown
    // keeps the focus ring for keyboard (Tab) users only, where it belongs.
    b.addEventListener('mousedown', (e) => e.preventDefault());
    b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
    return b;
  }

  const backBtn = pillButton('back', blancI18n.t('pill.back'), () => state.activeTabId && window.browserAPI.goBack(state.activeTabId));
  const forwardBtn = pillButton('forward', blancI18n.t('pill.forward'), () => state.activeTabId && window.browserAPI.goForward(state.activeTabId));
  pillNav.append(backBtn, forwardBtn);

  const newTabShortcut = window.browserAPI.platform === 'darwin' ? '⌘T' : `${blancI18n.t('key.ctrl')}+T`;
  const newTabBtn = pillButton('plus', blancI18n.t('pill.newTab.title', { shortcut: newTabShortcut }), () => {
    window.browserAPI.createTab(null, { focusAddress: true });
  });
  newTabBtn.id = 'pillNewTab';
  newTabBtn.classList.add('pill-shortcut');
  newTabBtn.setAttribute('aria-label', blancI18n.t('tab.new'));
  pillSlash.after(newTabBtn);
  const reloadBtn = pillButton('reload', blancI18n.t('pill.reload'), () => {
    const t = activeTab();
    if (!t) return;
    if (t.isLoading) window.browserAPI.stop(t.id);
    else window.browserAPI.reload(t.id);
  });
  const favoriteBtn = pillButton('heart', blancI18n.t('pill.favorite'), () => window.browserAPI.toggleBookmark());
  favoriteBtn.id = 'pillHeart';
  // The first controls to give way in a slim Island (fitIslandDots); both
  // stay reachable from ⌘L, the menus and the keyboard.
  forwardBtn.classList.add('pill-slim-hide');
  favoriteBtn.classList.add('pill-slim-hide');
  const closeBtn = pillButton('close', blancI18n.t('pill.closeTab'), () => {
    if (state.activeTabId) window.browserAPI.closeTab(state.activeTabId);
  });
  closeBtn.classList.add('pill-close');
  reloadBtn.classList.add('pill-reload');
  pillActions.append(reloadBtn, favoriteBtn, closeBtn);

  let downloadState = { active: 0, hasRecent: false, receivedBytes: 0, totalBytes: 0 };
  const downloadsBtn = pillButton('download', blancI18n.t('pill.downloads'), () => {
    window.browserAPI.openPage('downloads');
    window.browserAPI.acknowledgeDownloads();
  });
  downloadsBtn.classList.add('pill-download');
  downloadsBtn.hidden = true;
  pillActions.append(downloadsBtn);

  // The cistern: while a download is in flight the button fills like a vessel,
  // its surface a pair of drifting waves, and the glyph goes under as the level
  // rises. Built with DOM methods rather than innerHTML — the markup is static,
  // so there's no injection today, but this document holds browserAPI and an
  // HTML sink in it isn't worth three lines of convenience.
  const svgEl = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    return el;
  };
  const span = (cls) => {
    const el = document.createElement('span');
    el.className = cls;
    return el;
  };
  // A 6-period sine on a 240×20 box, midline y=10, closed below into a slab so
  // the crest reads as the fluid's surface rather than a floating line.
  const WAVE_D = 'M0 10 Q 10 0 20 10 T 40 10 T 60 10 T 80 10 T 100 10 T 120 10 T 140 10 T 160 10 T 180 10 T 200 10 T 220 10 T 240 10 V 21 H 0 Z';
  const wave = (cls) => {
    const svg = svgEl('svg', {
      class: `dl-wave ${cls}`,
      viewBox: '0 0 240 20',
      preserveAspectRatio: 'none',
      'aria-hidden': 'true',
    });
    svg.append(svgEl('path', { d: WAVE_D }));
    return svg;
  };

  const fluid = span('dl-fluid');
  fluid.append(wave('w1'), wave('w2'));
  const vessel = span('dl-vessel');
  vessel.append(fluid);
  const under = span('dl-under');
  const underGlyph = svgEl('svg', { viewBox: '0 0 16 16', 'data-hl': '16', 'aria-hidden': 'true' });
  underGlyph.append(svgEl('path', { d: DOWNLOAD_D }));
  under.append(underGlyph);
  downloadsBtn.append(span('dl-glass'), vessel, under);

  // The download-complete sequence, per the design handoff's PORT-CHECKLIST:
  // the waves still at a full vessel, a check pops out of a solid accent disc
  // for ~3s, and then the vessel stays *held full* — it does not fall back to
  // the idle glyph. Without this the level, being derived from in-flight
  // bytes, dropped to zero the instant `active` emptied, so finishing a
  // download drained the vessel. The held vessel then fades out by itself
  // (owner, 2026-12-14: it shouldn't need a click to clear), DL_HOLD_MS after
  // it first held, by acknowledging the downloads as opening them would.
  const DL_CHECK_MS = 3000;
  const DL_HOLD_MS = 8000;
  const DL_FADE_MS = 240;
  let lastCompletionSeen = null;
  let checkTimer = null;
  let holdTimer = null;

  // A check knocked out of the disc: the disc paints --accent and sets its own
  // color to --surface-raised, so the stroke reads as a hole in it.
  const doneDisc = span('dl-done-disc');
  const checkGlyph = svgEl('svg', { viewBox: '0 0 16 16', 'data-hl': '16', 'aria-hidden': 'true' });
  checkGlyph.append(svgEl('path', { d: 'M2.8 8.41 L4.95 10.56 C5.60 11.21 6.65 11.21 7.30 10.56 L13.2 4.67' }));
  doneDisc.append(checkGlyph);
  downloadsBtn.append(doneDisc);

  function renderDownloads() {
    const { active, hasRecent, receivedBytes, totalBytes, lastCompletedAt } = downloadState;
    const wasHidden = downloadsBtn.hidden;
    downloadsBtn.hidden = !(active > 0 || hasRecent);
    // The button takes or gives back room in the Island.
    if (downloadsBtn.hidden !== wasHidden) fitIslandDots();
    downloadsBtn.classList.toggle('active', active > 0);

    // Keyed off the timestamp changing rather than `active` falling to 0, so a
    // cancelled download never borrows the finished one's celebration. No
    // first-observation guard is needed or wanted: main holds lastCompletedAt
    // in memory and starts every launch at null, so any value at all belongs to
    // this session — suppressing the first would cost every session its first
    // completion, which is the common case of exactly one.
    if (lastCompletedAt && lastCompletedAt !== lastCompletionSeen) {
      lastCompletionSeen = lastCompletedAt;
      // A download still running behind this one keeps the vessel live; the
      // check belongs to the moment the last of them lands.
      if (active === 0) {
        clearTimeout(checkTimer);
        downloadsBtn.classList.add('dl-check');
        checkTimer = setTimeout(() => {
          checkTimer = null;
          downloadsBtn.classList.remove('dl-check');
        }, DL_CHECK_MS);
      }
    }

    // Held full is the resting state for an unacknowledged completed download,
    // so it keys off hasRecent rather than a timer — main clears that when the
    // downloads page opens, which is exactly step 4 of the sequence.
    const heldFull = hasRecent && active === 0;
    downloadsBtn.classList.toggle('dl-done', heldFull);
    if (heldFull && !holdTimer) {
      holdTimer = setTimeout(() => {
        downloadsBtn.classList.add('dl-leaving');
        holdTimer = setTimeout(() => window.browserAPI.acknowledgeDownloads(), DL_FADE_MS);
      }, DL_HOLD_MS);
    } else if (!heldFull) {
      clearTimeout(holdTimer);
      holdTimer = null;
      downloadsBtn.classList.remove('dl-leaving');
    }
    if (!heldFull && checkTimer) {
      clearTimeout(checkTimer);
      checkTimer = null;
      downloadsBtn.classList.remove('dl-check');
    }

    const pct = heldFull
      ? 1
      : active > 0 && totalBytes > 0 ? Math.min(1, receivedBytes / totalBytes) : 0;
    downloadsBtn.style.setProperty('--dl-progress', String(pct));

    downloadsBtn.dataset.tooltip = active > 0
      ? blancI18n.t('pill.downloading', { count: active })
      : heldFull ? blancI18n.t('pill.downloadDone') : blancI18n.t('pill.downloads');
    downloadsBtn.setAttribute('aria-label', downloadsBtn.dataset.tooltip);
  }
  renderDownloads();

  // --- Window controls (non-mac only; macOS gets native traffic lights) ---
  if (!isMac) {
    let mainMenuOpen = false;
    mainMenuButton.hidden = false;
    mainMenuButton.addEventListener('click', async () => {
      if (mainMenuOpen) return;
      const rect = stageRect(mainMenuButton);
      mainMenuOpen = true;
      mainMenuButton.setAttribute('aria-expanded', 'true');
      try {
        await window.browserAPI.openMainMenu({ x: rect.left, y: rect.bottom });
      } finally {
        mainMenuOpen = false;
        mainMenuButton.setAttribute('aria-expanded', 'false');
      }
    });

    const mk = (icon, title, onClick, extraClass) => {
      const b = document.createElement('button');
      b.innerHTML = __blancMarkup.createHTML(icon);
      b.title = title;
      if (extraClass) b.classList.add(extraClass);
      b.addEventListener('click', onClick);
      return b;
    };
    windowControls.append(
      mk(ICONS.minimize, blancI18n.t('window.minimize'), () => window.browserAPI.minimizeWindow()),
      mk(ICONS.maximize, blancI18n.t('window.maximize'), () => window.browserAPI.maximizeWindow()),
      mk(ICONS.close, blancI18n.t('window.close'), () => window.browserAPI.closeWindow(), 'close-btn')
    );
  }

  function activeTab() {
    return state.tabs.find((t) => t.id === state.activeTabId) || null;
  }

  function glanceTab() {
    return state.tabs.find((t) => t.id === state.glanceTabId) || null;
  }

  /** The page URL behind a `view-source:` URL, else null. Chromium's
   * view-source: is a non-special scheme, so `new URL(...).host` is '' and
   * the pill would fall back to the literal "new tab".
   * (Keep in sync with overlay.js.) */
  function viewSourceTarget(url) {
    if (!url?.startsWith('view-source:')) return null;
    // A bare "view-source:" has no page behind it — null, not '', so callers
    // can trust a truthy result to be a URL worth parsing.
    return url.slice('view-source:'.length) || null;
  }

  /** Short label for a tab's location: host for web pages, page name for
   * internal ones, empty for a blank new tab. */
  function tabDomain(tab) {
    if (tab?.extensionName && tab.url && !tab.url.startsWith('blanc://newtab')) return tab.extensionName;
    return TabSections.locationLabel(tab?.url);
  }


  /** Which of the three things the pill's label is showing right now. */
  function pillLabelMode(tab) {
    if (tab?.isLoading) return 'loading';
    return tabDomain(tab) ? 'domain' : 'placeholder';
  }

  // A brief confirmation ("Link copied") shown in the label's place, over
  // whatever mode the tab is in. It outlives the ~10/s tabs:updated renders
  // through this flag rather than a DOM state, and the timer re-renders the
  // real label when it ends.
  const PILL_NOTICE_KEYS = {
    'link-copied': 'pill.notice.linkCopied',
    'clean-link-copied': 'pill.notice.cleanLinkCopied',
    'route-on': 'pill.notice.routeOn',
    'route-off': 'pill.notice.routeOff',
    'route-limit': 'pill.notice.routeLimit',
    'route-unavailable': 'pill.notice.routeUnavailable',
  };
  const PILL_NOTICE_MS = 1600;
  let pillNoticeKey = null;
  let lastActiveTab = null;
  let pillNoticeTimer = null;
  function showPillNotice(kind) {
    if (platform === 'linux' && kind?.kind === 'update-ready') {
      if (frameElement?.id !== 'strip' && frameElement?.id !== 'floatPill') return;
      let button = document.getElementById('pillRestartToUpdate');
      if (!kind.version) {
        if (!button) return;
        button.remove();
      } else if (button) {
        button.dataset.version = kind.version;
        return;
      } else {
        button = document.createElement('button');
        button.id = 'pillRestartToUpdate';
        button.type = 'button';
        button.textContent = blancI18n.t('pill.restartToUpdate');
        button.dataset.version = kind.version;
        button.addEventListener('click', event => {
          event.stopPropagation();
          if (event.isTrusted) location.assign('/restartToUpdate?' + encodeURIComponent(button.dataset.version));
        });
        pillDomain.after(button);
      }
      fitIslandDots();
      requestAnimationFrame(reportIslandRect);
      return;
    }
    const key = PILL_NOTICE_KEYS[kind];
    if (!key) return;
    pillNoticeKey = key;
    clearTimeout(pillNoticeTimer);
    pillNoticeTimer = setTimeout(() => {
      pillNoticeKey = null;
      pillNoticeTimer = null;
      renderPillLabel(lastActiveTab);
    }, PILL_NOTICE_MS);
    renderPillLabel(lastActiveTab);
    glanceStatus.textContent = blancI18n.t(key);
  }

  // No transition guard here, deliberately. The placeholder's motion is a CSS
  // animation on #pillDomain itself — an element that is never recreated — so
  // the ~10/s tabs:updated broadcasts cannot restart it. (The caret this
  // replaced WAS a child element, and rebuilding it each broadcast did restart
  // its animation, which is what the removed guard existed for.) Writing
  // textContent replaces a text node inside the animated element; it does not
  // touch the animation. classList.toggle with an unchanged force value is a
  // no-op, so the class does not churn either.
  function renderPillLabel(tab) {
    lastActiveTab = tab;
    const next = pillNoticeKey ? 'notice' : pillLabelMode(tab);
    pillDomain.textContent = next === 'notice' ? blancI18n.t(pillNoticeKey)
      : next === 'loading' ? blancI18n.t('tab.loading')
        : next === 'domain' ? tabDomain(tab)
          : blancI18n.t('pill.placeholder');
    // A host name is page data, not interface copy (pseudo-locale sweep).
    pillDomain.toggleAttribute('data-i18n-ignore', next === 'domain');
    pillDomain.classList.toggle('dim', next === 'loading');
    pillDomain.classList.toggle('placeholder', next === 'placeholder');
    pillDomain.classList.toggle('notice', next === 'notice');
    pillSlash.hidden = next !== 'placeholder';
  }

  function faviconFallbackLabel(tab) {
    try {
      const host = new URL(tab?.url || '').hostname.replace(/^www\./i, '');
      return Array.from(host)[0]?.toUpperCase() || '•';
    } catch {
      return '•';
    }
  }

  // Use the same identity for painting and for the cached tab row. The
  // native snapshot reports the Start Page as blanc://newtab/.
  function internalFaviconClass(url) {
    if (!url?.startsWith('blanc://')) return '';
    return url === 'blanc://newtab/' ? 'start-page' : 'internal';
  }

  function setFavicon(el, tab, base = 'favicon') {
    el.className = base + (tab?.isLoading ? ' loading' : '');
    el.style.backgroundImage = '';
    el.textContent = '';
    if (!tab || tab.isLoading) return;
    const internal = internalFaviconClass(tab.url);
    if (internal) {
      el.classList.add(internal);
    } else if (tab.favicon) {
      el.classList.add('has-icon');
      el.style.backgroundImage = `url("${tab.favicon.replace(/[\\"]/g, '\\$&')}")`;
    } else {
      // A site with no usable image still gets a recognizable identity instead
      // of the old anonymous gray box. The real favicon replaces this on the
      // next tabs:updated broadcast if a later candidate succeeds.
      el.classList.add('fallback');
      el.textContent = faviconFallbackLabel(tab);
    }
  }

  /** True when the pill's trailing controls run past its far edge. Compares
   * the trailing inset with the leading one, so it needs no knowledge of the
   * pill's padding or zoom. */
  function pillOverflows() {
    const pill = islandPill.getBoundingClientRect();
    const first = [...islandPill.children].find((element) => element.getBoundingClientRect().width > 0);
    if (!first) return false;
    const inset = first.getBoundingClientRect().left - pill.left;
    return pill.right - pillActions.getBoundingClientRect().right < inset - 1;
  }

  /** The page's address is cut short. Only a real address counts: the
   * placeholder and the loading label may truncate like any hint. */
  function addressTruncated() {
    if (pillDomain.classList.contains('placeholder') || pillDomain.classList.contains('dim')) return false;
    return pillDomain.scrollWidth > pillDomain.clientWidth + 1;
  }

  /** When the pill is narrower than its contents (a narrow window or rail
   * layout), the address keeps priority and the rest gives way in order: fewer
   * dots, with the rest folded into +N (the active tab always keeps its
   * dot); then, with one dot left, Forward and Favorite hide. Only then may
   * the address truncate. Any change to the room or to what the Island shows
   * starts again from the full Island, so it grows back when room returns;
   * when nothing changed, the last fit stands and nothing is measured. */
  function fitIslandDots() {
    const cap = dotCap();
    const full = islandTabPresentation(cap);
    const key = islandFitKey(full, cap);
    let needsMeasure = key !== dotFitKey;
    if (needsMeasure) {
      dotFitKey = key;
      dotBudget = cap;
      islandPill.classList.remove('slim');
    }
    // With the rail or a split the row is hidden, so skip straight to slim.
    const dotsShown = state.tabLayout !== 'vertical' && !stripEl.classList.contains('split-open');
    for (;;) {
      const row = dotBudget === cap ? full : islandTabPresentation(dotBudget);
      const signature = dotsSignature(row);
      if (signature !== lastDotsSig) {
        lastDotsSig = signature;
        pillDots.replaceChildren(...islandDots(row));
      } else if (!needsMeasure) {
        return; // Same layout and icons. Keep focus and hover through count updates.
      }
      needsMeasure = true;
      if (!pillOverflows() && !addressTruncated()) break;
      if (dotsShown && dotBudget > 1) dotBudget -= 1;
      else if (!islandPill.classList.contains('slim')) islandPill.classList.add('slim');
      else break;
    }
  }

  /** The fit depends on the pin well and open icon counts, the room the
   * stylesheet gives the pill (styles.css #islandPill max-width rules follow
   * the window, the platform, the rail and Glance — read from those inputs,
   * not the computed max-width, which the fit's own .uncentred changes),
   * which chips are showing, and the address. Not the blocked count: it is a
   * badge over the shield and takes no width. No layout. */
  function islandFitKey(full, cap) {
    const root = document.documentElement;
    const shown = [...islandPill.children, ...pillShortcuts.children, ...pillActions.children]
      .map((element) => (element.hidden ? 0 : 1)).join('');
    return [
      // A float view copies a strip of the window's width, not its own.
      floatSurface ? root.style.getPropertyValue('--float-stage-width') : window.innerWidth,
      root.dataset.platform, state.tabLayout, root.style.getPropertyValue('--vertical-tabs-w'),
      shown, state.tabs.length, state.activeTabId, pillDomain.textContent,
      // In a narrow pill a pin can move into or out of +N without changing
      // the visible ids. Refit from the full row if its geometry changed.
      state.islandSize, stripEl.classList.contains('split-open'), full.pinned.length, full.section.length,
      cap,
    ].join('|');
  }

  // Loading the interface fonts changes label widths without changing the fit key.
  document.fonts.addEventListener('loadingdone', () => {
    dotFitKey = '';
    fitIslandDots();
    glanceHeaderFitKey = '';
    fitGlanceHeader();
    requestAnimationFrame(() => reportIslandRect());
  });

  /** The pill's on-screen width without the proximity swell (reportIslandRect
   * applies the same correction). */
  function pillWidth() {
    const k = islandPill.classList.contains('shield-open') || islandPill.classList.contains('spaces-open') ? 0 : Number(islandPill.style.getPropertyValue('--island-k')) || 0;
    return islandPill.getBoundingClientRect().width / (1 + ISLAND_SCALE * k);
  }

  /** With Glance open the fill chip follows the focused pane, like the fill. */
  function renderFillHint() {
    const hintTab = glanceLayout?.focusedPane === 'glance' ? glanceTab() : activeTab();
    pillFillHint.hidden = !(hintTab?.fillHint === true
      && typeof window.browserAPI.fillLoginFromOnePassword === 'function');
  }

  function renderGlance() {
    const tab = glanceTab();
    // The card's chrome draws on the glance surface only; the strip itself
    // no longer draws anything for Glance.
    const visible = glanceSurface && !!tab && !!glanceLayout?.card;
    glanceCard.hidden = !visible;
    glanceHeader.hidden = !visible;
    if (!visible) {
      shownGlanceTabId = null;
      fitGlanceHeader();
      return;
    }

    // The view is the card plus its resize ring; the card sits inside it. The
    // ring above shrinks when the card meets the top of the page area.
    const { chrome, frame } = glanceLayout.card;
    const root = document.documentElement;
    root.style.setProperty('--glance-card-w', `${frame.width}px`);
    root.style.setProperty('--glance-card-h', `${frame.height}px`);
    root.style.setProperty('--glance-ring-top', `${frame.y - chrome.y}px`);
    glanceCard.classList.toggle('private', !!tab.private);
    glanceCard.classList.toggle('focused', glanceLayout.focusedPane === 'glance');
    glanceHeader.classList.toggle('private', !!tab.private);
    glanceHeader.classList.toggle('focused', glanceLayout.focusedPane === 'glance');
    // A different reference (Make main, Change): the favicon, title and chip
    // cross-fade over 120 ms (styles.css .swapping) instead of changing in
    // one frame. The panes themselves swap at once.
    if (shownGlanceTabId != null && shownGlanceTabId !== tab.id) {
      glanceIdentity.classList.add('swapping');
      requestAnimationFrame(() => requestAnimationFrame(() => glanceIdentity.classList.remove('swapping')));
    }
    shownGlanceTabId = tab.id;
    setFavicon(glanceFavicon, tab);
    if (glanceFavicon.classList.contains('has-icon')) window.checkFaviconContrast(glanceFavicon, tab);
    glancePrivate.hidden = !tab.private;
    // Over a split (#1441) there's no split to make: splits hold two tabs,
    // and the panes already are one.
    glanceKeepSplit.hidden = (state.splits ?? []).some((split) => split.tabIds.includes(state.activeTabId));
    glanceBack.disabled = !tab.canGoBack;
    const glanceReloadMode = tab.isLoading ? 'stop' : 'reload';
    if (glanceReload.dataset.mode !== glanceReloadMode) {
      glanceReload.dataset.mode = glanceReloadMode;
      glanceReload.innerHTML = __blancMarkup.createHTML(PILL_ICONS[glanceReloadMode]);
      const label = blancI18n.t(glanceReloadMode === 'stop' ? 'pill.stop' : 'pill.reload');
      glanceReload.dataset.tooltip = label;
      glanceReload.setAttribute('aria-label', label);
    }
    // The card names its site: the favicon and the host (spec). The page's
    // title rides along as the header's tooltip. A page with no host yet
    // (loading, a new tab) keeps a word in its place.
    glanceTitle.textContent = tabDomain(tab) || tab.title
      || (tab.isLoading ? blancI18n.t('tab.loading') : tab.private ? blancI18n.t('tab.privateLabel') : blancI18n.t('tab.new'));
    glanceHeader.title = tab.title || glanceTitle.textContent;
    fitGlanceHeader();
  }

  // A narrow card gives up header room one step at a time, in this order:
  // the actions' labels (they keep their names and tooltips), the GLANCE
  // label, then the host once it would be cut below about 8 characters (the
  // favicon stays). Measured on the live header, so every label and language
  // counts, and only when an input changed (the host, the card's width).
  const GLANCE_HEADER_STEPS = ['compact-actions', 'no-eyebrow', 'no-host'];
  const GLANCE_HOST_FLOOR = 64;
  let glanceHeaderFitKey = '';
  function fitGlanceHeader() {
    const key = glanceHeader.hidden ? '' : [glanceTitle.textContent, glanceLayout?.card?.header.width ?? '', glanceKeepSplit.hidden, glancePrivate.hidden].join('|');
    if (key === glanceHeaderFitKey) return;
    glanceHeaderFitKey = key;
    glanceHeader.classList.remove(...GLANCE_HEADER_STEPS);
    if (glanceHeader.hidden) return;
    const crowded = () => glanceHeader.scrollWidth > glanceHeader.clientWidth + 1
      || (glanceTitle.scrollWidth > glanceTitle.clientWidth + 1 && glanceTitle.getBoundingClientRect().width < GLANCE_HOST_FLOOR);
    for (const step of GLANCE_HEADER_STEPS) {
      if (!crowded()) break;
      glanceHeader.classList.add(step);
    }
  }


  /** Faux header: paint the strip with the active page's own top-edge
   * color so it reads as a continuation of the site, not a chrome bar.
   * Private tabs take only a sampled Start Page wallpaper (main samples
   * nothing else for them); a private site's theme-color never tints. */
  function applyStripTint(tab) {
    if (copySurface) return;
    // A theme handoff invalidates the previous website sample. Ignore any
    // stale tabs:updated payload still in flight until main clears/resamples it.
    const tint = (!themeHandoffPending && (tab?.private ? tab.pageBg : (tab?.pageBg || tab?.themeColor))) || null;
    // Preview the requested mode in the active palette until the media
    // query catches up. A Private tab always keeps its own planes.
    const root = document.documentElement;
    if (!tab?.private) {
      if (pendingThemeAppearance) root.dataset.theme = pendingThemeAppearance;
      else if (root.dataset.theme !== 'private') delete root.dataset.theme;
    }
    if (!tint) {
      // The normal strip transition is for site-to-site faux-header changes.
      // A theme preview should land in this interaction frame, not animate
      // for another transition after the command has already completed.
      stripEl.classList.toggle('theme-optimistic', !tab?.private && themeHandoffPending);
      stripEl.style.setProperty('--page-bg', 'var(--bg)');
      // On Windows/Linux the window controls use the current theme tokens.
      // Keep their dark-background treatment in step with the early strip
      // paint while those tokens are still catching up.
      stripEl.classList.toggle('tint-dark', pendingThemeAppearance === 'dark');
      return;
    }
    stripEl.classList.remove('theme-optimistic');
    stripEl.style.setProperty('--page-bg', tint);
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16));
    stripEl.classList.toggle('tint-dark', 0.299 * r + 0.587 * g + 0.114 * b < 128);
  }

  function themeAppearanceMatchesMedia(appearance) {
    return darkSchemeQuery.matches === (appearance === 'dark');
  }

  function releaseOptimisticThemeAppearance() {
    if (!pendingThemeAppearance || !themeAppearanceMatchesMedia(pendingThemeAppearance)) return;
    pendingThemeAppearance = null;
    themeHandoffPending = false;
    applyStripTint(activeTab());
  }

  window.browserAPI.onThemeAppearance((appearance) => {
    if (appearance === 'pending') {
      // "System" cannot be resolved until main removes an explicit override.
      // Disable the strip transition now; a resolved appearance follows.
      pendingThemeAppearance = null;
      themeHandoffPending = true;
      applyStripTint(activeTab());
      return;
    }
    if (appearance !== 'light' && appearance !== 'dark') return;
    // If Chromium won the race, use the tokenized CSS immediately. Otherwise
    // bridge only the gap until matchMedia's change event below releases it.
    pendingThemeAppearance = themeAppearanceMatchesMedia(appearance) ? null : appearance;
    themeHandoffPending = !!pendingThemeAppearance;
    applyStripTint(activeTab());
  });
  darkSchemeQuery.addEventListener('change', releaseOptimisticThemeAppearance);

  const DOT_CAP = 8;
  /** The most dots the person wants (Settings → Appearance → Tab icons on
   * the Island, blanc.island.tab_indicators, patch 0144): 0 shows none, and
   * no +N either; 1–8 cap the row. Anything else is the full cap. */
  function dotCap() {
    const count = state.islandTabIndicators;
    return Number.isInteger(count) && count >= 0 && count <= DOT_CAP ? count : DOT_CAP;
  }
  /** How many dots fit right now: dotCap(), or fewer when the pill is too
   * narrow for its controls (fitIslandDots). */
  let dotBudget = DOT_CAP;
  let dotFitKey = '';
  /** A pin drawn as a tile: one in a group stays with its group. */
  const isTilePin = (t) => !!t.pinned && !t.groupId;

  /** The last tab outside the tiles that was active, so an active tile can keep
   * showing the section the person came from (#1174). */
  let lastSectionTabId = null;

  /** The resting Island is current context, not a false total-tab map:
   * the pinned tiles, then the active section (named group or loose tabs).
   * Only ungrouped pins are tiles, as in the rail and the panel (V41, owner,
   * 2026-12-24): a group's pins lead its own icons and show with it. With a
   * tile active, the section is the one the person was last on.
   * Every node remains one real tab. A window-wide +N accounts for
   * everything not directly shown.
   *
   * The budget (eight unless the person chose fewer) is a hard total, and
   * a budget of 0 shows nothing, not even +N. When pins + the active
   * section exceed it, retain the active tab, then as many pins as fit,
   * then use the remaining slots for an active-containing window of the
   * current section. Quiet
   * state is deliberately irrelevant: discarding a renderer must not make
   * its tab disappear, move, or churn the dot DOM. */
  function islandTabPresentation(budget) {
    const tab = activeTab();
    if (!tab || budget < 1) return { pinned: [], section: [], shown: [], hidden: 0 };

    const pins = state.tabs.filter(isTilePin);

    const activeWindow = (members, capacity, focus = tab) => {
      if (members.length <= capacity) return members;
      const activeIdx = Math.max(0, members.indexOf(focus));
      const start = activeIdx < capacity
        ? 0
        : Math.min(activeIdx - (capacity - 1), members.length - capacity);
      return members.slice(start, start + capacity);
    };

    const byId = new Map(state.tabs.map((t) => [t.id, t]));
    // Sections leave out the tiles and put a group's pins first (tab-sections.js).
    const membersOf = (entry) => entry.tabIds.map((id) => byId.get(id)).filter(Boolean);
    const sections = TabSections.sectionsOf(state.tabs).filter((entry) => membersOf(entry).length);

    // An active tile keeps the tiles and a section, so a pinned tab doesn't
    // push every other tab into +N: the section the person was last on (the
    // first when none is known yet). With only tiles, they are the whole set:
    // no section gap and no duplicate active dot.
    if (isTilePin(tab)) {
      const entry = sections.find((e) => e.tabIds.includes(lastSectionTabId)) ?? sections[0];
      const pinned = activeWindow(pins, entry ? Math.max(1, budget - 1) : budget);
      const members = entry ? membersOf(entry) : [];
      const anchor = members.find((t) => t.id === lastSectionTabId) ?? members[0];
      const section = entry ? activeWindow(members, budget - pinned.length, anchor) : [];
      const shown = [...pinned, ...section];
      return {
        pinned,
        section,
        shown,
        hidden: Math.max(0, state.tabs.length - shown.length),
      };
    }
    lastSectionTabId = tab.id;

    // Reserve one slot for the active tab before applying pinned-first
    // priority. Any additional pins remain included in +N.
    const pinned = pins.slice(0, Math.max(0, budget - 1));
    // The active tab's group, or its run of ungrouped tabs (tab-sections.js:
    // ungrouped tabs between groups form separate runs, spec 2026-10-17).
    const sectionMembers = membersOf(sections.find((entry) => entry.tabIds.includes(tab.id)) ?? { tabIds: [tab.id] });
    const section = activeWindow(sectionMembers, budget - pinned.length);
    const shown = [...pinned, ...section];
    return {
      pinned,
      section,
      shown,
      hidden: Math.max(0, state.tabs.length - shown.length),
    };
  }

  function islandDots({ pinned, section, hidden }) {
    const nodes = [];
    for (const [tabs, className] of [[pinned, 'pin-dock-well'], [section, 'loose-tabs']]) {
      if (!tabs.length) continue;
      const cluster = document.createElement('span');
      cluster.className = className;
      cluster.append(...tabs.map(tabDot));
      nodes.push(cluster);
    }
    if (hidden > 0) {
      const more = document.createElement('button');
      more.className = 'pill-overflow';
      more.textContent = `+${hidden}`;
      more.dataset.tooltip = blancI18n.t('pill.moreTabs', { count: hidden });
      more.setAttribute('aria-label', more.dataset.tooltip);
      more.addEventListener('click', (e) => { e.stopPropagation(); window.browserAPI.openIsland(); });
      nodes.push(more);
    }
    return nodes;
  }

  /** Everything the dot row's DOM depends on, as a string. Deliberately omits
   * blockedCount (the shield owns it): tab loads emit ~10 tabs:updated/s that
   * only bump blocked counts, and rebuilding the row on each would restart a
   * hovered peek's reveal and drop keyboard focus off a focused dot. */
  function dotsSignature({ pinned, shown, hidden }) {
    return JSON.stringify({
      // A pin can change clusters without changing the visible ids.
      pinnedCount: pinned.length,
      shown: shown.map((t) => ({
        id: t.id,
        active: t.id === state.activeTabId,
        loading: t.isLoading,
        private: t.private,
        // A colored group's dots take its color (tab group colors spec §5).
        color: t.groupId ? (state.groups || []).find((g) => g.id === t.groupId)?.color ?? null : null,
        title: t.title || 'untitled',
        // While loading, setFavicon deliberately ignores both URL and favicon;
        // omit them here too so an irrelevant favicon event cannot churn the
        // row before the loading state changes.
        favicon: t.isLoading
          ? 'loading'
          : internalFaviconClass(t.url) || t.favicon || faviconFallbackLabel(t),
      })),
      hidden,
    });
  }
  let lastDotsSig = null;

  function tabDot(t) {
    const dot = document.createElement('button');
    // Stable identity lets trusted chrome tests and future focus restoration
    // address a dot without relying on page titles, which are not unique.
    dot.dataset.tabId = t.id;
    // A colored group's dots take its color (tab group colors spec §5).
    const dotGroup = t.groupId ? (state.groups || []).find((g) => g.id === t.groupId) : null;
    dot.className =
      'island-dot ' + (isTilePin(t) ? 'mini-pin-tile pinned' : 'loose-fav-btn') +
      (t.id === state.activeTabId ? ' active' : '') +
      (t.isLoading ? ' loading' : '') +
      (t.private ? ' private' : '');
    TabSections.paintGroup(dot, dotGroup, 'dot-group-colored');
    const dotTitle = t.title || blancI18n.t('tab.untitled');
    dot.dataset.tooltip = dotTitle;
    // A tab title is page data, not interface copy (pseudo-locale sweep).
    if (t.title) dot.dataset.i18nIgnore = '';
    // A dot is a switch target, not a status field: quiet is carried by the
    // row-level dim on the panel row and rail, never on the dot.
    dot.setAttribute('aria-label', blancI18n.t('dot.switchTo', { title: dotTitle }));
    // One favicon at rest and on hover/focus. The title stays in the
    // strip's tooltip, and the button supplies the accessible name.
    const icon = document.createElement('span');
    icon.setAttribute('aria-hidden', 'true');
    setFavicon(icon, t, 'dot-icon dot-peek favicon');
    dot.appendChild(icon);
    dot.addEventListener('click', (e) => {
      e.stopPropagation(); // switch without expanding
      window.browserAPI.switchTab(t.id);
    });
    return dot;
  }

  // ---- Blanc Spaces mark (F41) ----
  // The strip reads the same projection as the Spaces menu and only draws the
  // current space's mark: its symbol and name on its colour, or the grey
  // Spaces planet (SpaceIdentity.SPACES_GLYPH) when this window is in no
  // space. The resting Island never shows it (owner, November 11, 2026: the
  // closed Island keeps its room, and Spaces live in the open Island's ⌘L
  // footer); it is drawn only in the vertical tabs rail's first row.
  let spaces = { items: [], tint: 'mark' };
  let markedSpace = { id: null, index: -1 };
  let spaceMarkPainted = false;
  function symbolSvg(elements) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('data-hl', '16');
    for (const [tag, attrs] of elements) {
      const node = document.createElementNS(SVG_NS, tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
      svg.append(node);
    }
    return svg;
  }
  function chromeTheme() {
    if (document.documentElement.dataset.theme === 'private') return 'private';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  // The menu lines up with the mark but hangs from the Island's bottom edge,
  // so it never covers the Island (spec D18). In the vertical tabs rail's header
  // (vertical-tabs.js placeSpaceMark; on macOS its second row, under the traffic
  // lights) it hangs from whichever is lower, the mark or the Island, so it
  // covers neither. With the mark hidden (it is
  // never shown on the Island) the menu lines up with the Island instead.
  function spacesAnchor() {
    const anchor = !pillMiniSpaces.hidden ? pillMiniSpaces : pillSpace.hidden ? islandPill : pillSpace;
    const bottom = Math.max(stageRect(anchor).bottom, stageRect(islandPill).bottom);
    return { left: stageRect(anchor).left, bottom };
  }
  const spaceMarkOnIsland = () => islandPill.contains(pillSpace);
  // The mark keeps its place in the Island's markup (vertical-tabs.js moves it
  // back there when tabs leave the rail), but the resting Island never shows
  // it. In the rail's first row it always shows (with no Spaces, the Spaces
  // glyph offers them). vertical-tabs.js calls placed() whenever it moves it.
  function placeSpaceMarkState() {
    pillSpace.hidden = document.documentElement.hasAttribute('data-mini-window') || spaceMarkOnIsland();
  }
  window.blancSpaceMark = Object.freeze({ placed: placeSpaceMarkState });
  function renderSpaceMark() {
    const items = Array.isArray(spaces.items) ? spaces.items : [];
    const index = items.findIndex((w) => w.active);
    const bound = index >= 0 ? items[index] : null;
    const state = bound ? 'space' : items.length ? 'neutral' : 'none';
    const widthBefore = pillSpace.hidden ? 0 : pillSpace.getBoundingClientRect().width;
    pillSpace.dataset.state = state;
    placeSpaceMarkState();
    document.documentElement.dataset.spaceTint = spaces.tint || 'mark';
    if (bound) {
      // The quiet mark: the space's exact colour fills the square behind its
      // symbol (white or black on it); data-edge outlines a colour that would
      // vanish into the Island. The band wash is only for the dev tint switch.
      const theme = chromeTheme();
      const painted = SpaceIdentity.paint(bound.color, theme) ?? SpaceIdentity.paint(SpaceIdentity.PRESETS[0].hex, theme);
      pillSpace.style.setProperty('--space-fill', painted.fill);
      pillSpace.style.setProperty('--space-on', painted.on);
      pillSpace.dataset.edge = String(painted.edge);
      document.documentElement.style.setProperty('--space-band-wash', SpaceIdentity.wash(painted.fill, theme));
      pillSpace.dataset.tooltip = blancI18n.t('spaces.mark.current', { name: bound.name });
    } else {
      pillSpace.style.removeProperty('--space-fill');
      pillSpace.style.removeProperty('--space-on');
      delete pillSpace.dataset.edge;
      document.documentElement.style.removeProperty('--space-band-wash');
      pillSpace.dataset.tooltip = blancI18n.t('footer.workspaces');
    }
    pillSpace.setAttribute('aria-label', pillSpace.dataset.tooltip);
    const symbol = bound ? (SpaceIdentity.isSymbol(bound.symbol) ? bound.symbol : SpaceIdentity.SYMBOL_IDS[0]) : 'neutral';
    if (pillSpaceSymbol.dataset.symbol !== symbol) {
      pillSpaceSymbol.replaceChildren(symbolSvg(bound ? SpaceIdentity.SYMBOLS[symbol] : SpaceIdentity.SPACES_GLYPH));
      pillSpaceSymbol.dataset.symbol = symbol;
    }
    pillSpaceName.textContent = bound?.name ?? '';
    const next = { id: bound?.id ?? null, index };
    if (spaceMarkPainted && next.id !== markedSpace.id) animateSpaceSwitch(markedSpace.index, index, widthBefore);
    markedSpace = next;
    spaceMarkPainted = true;
  }
  // A switch slides the new mark in from the side it comes from in the list
  // (moving down the list, content moves up) while the mark settles to its
  // new width — critically damped, no overshoot.
  // Reduce Motion keeps only a cross-fade.
  function animateSpaceSwitch(fromIndex, toIndex, widthBefore) {
    const easing = 'cubic-bezier(.2, .9, .25, 1)';
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (const node of [pillSpaceSymbol, pillSpaceName]) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
      return;
    }
    const dir = toIndex > fromIndex ? 1 : -1;
    for (const node of [pillSpaceSymbol, pillSpaceName]) {
      node.animate([{ transform: `translateY(${7 * dir}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing });
    }
    const widthAfter = pillSpace.hidden ? 0 : pillSpace.getBoundingClientRect().width;
    if (widthBefore && widthAfter && widthBefore !== widthAfter) {
      pillSpace.animate([{ width: `${widthBefore}px` }, { width: `${widthAfter}px` }], { duration: 320, easing });
    }
  }
  function applySpaces(payload) {
    spaces = payload && Array.isArray(payload.items) ? payload : { items: [], tint: 'mark' };
    renderSpaceMark();
  }
  window.browserAPI.listWorkspaces().then(applySpaces, () => {});
  window.browserAPI.onWorkspacesUpdated(applySpaces);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', renderSpaceMark);
  // Pressing the mark while its menu is open closes the menu: the press takes
  // focus from the overlay, whose blur closes it before the click arrives. The
  // click then says so, and main never reopens it (a blink).
  let pressedWhileOpen = false;
  pillSpace.addEventListener('pointerdown', () => { pressedWhileOpen = pillSpace.getAttribute('aria-expanded') === 'true'; });
  pillSpace.addEventListener('mousedown', (e) => e.preventDefault());
  pillSpace.addEventListener('click', (e) => {
    e.stopPropagation(); // the pill's own click opens the ⌘L panel
    const closing = pressedWhileOpen; pressedWhileOpen = false;
    window.browserAPI.openSpacesMenu({ ...spacesAnchor(), closing });
  });

  function render() {
    // Mini Window (#1138): Open in Blanc leads the Island, and the rail's
    // Space mark hides (CSS), since a mini window holds no Space.
    const miniWindow = state.miniWindow === true;
    document.documentElement.toggleAttribute('data-mini-window', miniWindow);
    pillMiniOpen.hidden = !miniWindow;
    pillMiniSpaces.hidden = !miniWindow;
    pillMiniSpaces.disabled = !state.miniWindowCanMove;
    requestAnimationFrame(() => reportIslandRect());
    // Split View headers follow their pages (title, Back, loading).
    // The rail is a presentation of this same trusted payload, not another
    // tab store. Its module also applies the layout attribute/width used to
    // center the resting Island over the remaining website pane.
    window.blancVerticalTabs?.render(state);

    const tab = activeTab();

    backBtn.disabled = !tab?.canGoBack;
    forwardBtn.disabled = !tab?.canGoForward;
    const reloadMode = tab?.isLoading ? 'stop' : 'reload';
    if (reloadBtn.dataset.mode !== reloadMode) {
      reloadBtn.dataset.mode = reloadMode;
      reloadBtn.innerHTML = __blancMarkup.createHTML(PILL_ICONS[reloadMode]);
      reloadBtn.dataset.tooltip = reloadMode === 'stop' ? blancI18n.t('pill.stop') : blancI18n.t('pill.reload');
      reloadBtn.setAttribute('aria-label', reloadBtn.dataset.tooltip);
    }
    // Nothing to close with no tabs. This has to ride the tab render pass:
    // renderDownloads() only runs on download broadcasts, so a session with
    // no downloads would never re-evaluate it.
    closeBtn.hidden = !state.tabs.length;

    // Favorites only apply to real web pages (blanc:// and private tabs are
    // no-ops in main), so mirror the overlay and disable the heart otherwise.
    const favoritable = /^https?:\/\//.test(tab?.url || '');
    favoriteBtn.disabled = !favoritable;
    favoriteBtn.classList.toggle('on', favoritable && !!tab?.bookmarked);
    favoriteBtn.dataset.tooltip = tab?.bookmarked ? blancI18n.t('pill.unfavorite') : blancI18n.t('pill.favorite');
    favoriteBtn.setAttribute('aria-label', favoriteBtn.dataset.tooltip);

    // The dot row is fitted after renderGlance below: the pill's width
    // depends on the Glance geometry it applies.

    setFavicon(pillFavicon, tab);
    renderPillLabel(tab);

    // tab.connection is main's single derivation (null while loading, so the
    // old page's security state can't linger under a "Loading…" domain).
    const securityWarning = ['insecure', 'certificate-error', 'certificate-exception'].includes(tab?.siteInfo?.state);
    pillInsecure.hidden = !securityWarning;
    pillInsecure.dataset.tooltip = tab?.siteInfo?.title ?? blancI18n.t('pill.insecure.fallback');
    pillInsecure.setAttribute('aria-label', blancI18n.t('pill.insecure.open', { title: pillInsecure.dataset.tooltip }));

    pillPrivateChip.hidden = !tab?.private;
    // A view-source tab is opened fresh, so Back is dead and the island has
    // no per-tab close control — without this chip the tab is a dead end.
    // Suppressed on a private tab (view-source inherits the opener's privacy):
    // the private chip already closes the tab, and two adjacent ✕ chips doing
    // the same thing is noise.
    pillSourceChip.hidden = !viewSourceTarget(tab?.url) || !!tab?.private;

    // Fill-hint chip (spec §5): the active tab declared an authoritative
    // login form and 1Password fill is configured. Click = the normal
    // explicit fill — an invitation, never an action. Gated on the API
    // existing so Windows/Linux never surface it.
    renderFillHint();

    // Shield chip: state fully derived in main (shield-model.js) and shipped
    // on the broadcast — the strip only renders. Always present on a page
    // with a blockable host, so the popover entry point never vanishes.
    const shield = tab?.shield ?? { mode: 'hidden', count: 0, title: '' };
    pillShield.hidden = shield.mode === 'hidden';
    pillShield.classList.toggle('shield-off', shield.mode === 'off');
    pillShield.classList.toggle('shield-quiet', shield.mode === 'quiet');
    pillShield.classList.toggle('shield-restarting', shield.mode === 'restarting');
    pillShieldCount.textContent = shield.mode === 'count' ? String(shield.count) : '';
    pillShield.dataset.tooltip = shield.title;
    pillShield.setAttribute('aria-label', shield.title);

    // Capture chip: WINDOW-WIDE — lit while any tab or popup captures
    // (spec §6.1), unlike every per-active-tab neighbour in the pill.
    const cap = state.captureChip ?? { audio: false, video: false };
    pillCapture.hidden = !cap.audio && !cap.video;
    // toggleAttribute, not .hidden — SVGElement has no hidden IDL property,
    // so the property form silently does nothing on these glyphs.
    pillCaptureMic.toggleAttribute('hidden', !cap.audio);
    pillCaptureCam.toggleAttribute('hidden', !cap.video);
    const capTitle = cap.audio && cap.video ? blancI18n.t('capture.both')
      : cap.video ? blancI18n.t('capture.camera') : blancI18n.t('capture.microphone');
    pillCapture.dataset.tooltip = capTitle;
    pillCapture.setAttribute('aria-label', capTitle);

    // Display-share chip: WINDOW-WIDE — pending picker or active share on
    // any tab in this window, including a backgrounded sharing tab.
    const shares = state.displayShares ?? [];
    pillDisplayShare.hidden = shares.length === 0;
    const shareTitle = shares.length !== 1 ? blancI18n.t('share.count', { count: shares.length })
      : shares[0].pending ? blancI18n.t('share.choosing')
        : shares[0].surfaceLabel ? blancI18n.t('share.sharing', { surface: shares[0].surfaceLabel })
          : shares[0].description ? shares[0].description + ' — ' + blancI18n.t('capture.controls')
            : blancI18n.t('share.sharingScreen');
    pillDisplayShare.dataset.tooltip = shareTitle;
    pillDisplayShare.setAttribute('aria-label', shareTitle);

    // The private theme scope follows the active tab.
    if (tab?.private) document.documentElement.dataset.theme = 'private';
    else delete document.documentElement.dataset.theme;
    // The space mark's ink depends on that theme, so it is drawn after it.
    renderSpaceMark();

    applyStripTint(tab);
    renderGlance();
    fitIslandDots();

    // The strip's draggable region is registered at the WINDOW level and
    // hit-tests above every WebContentsView — with the command bar overlay
    // expanded over the strip band, it would swallow clicks meant for the
    // panel's input row (the ✕, nav buttons). Suspend it while overlaid.
    stripEl.classList.toggle('drag-suspended', islandMode === 'panel' || islandMode === 'palette');
  }

  // Quick exit: either chip closes the active tab — the private chip leaves
  // private mode, the source chip is the way back out of a page-source tab
  // (whose Back is dead). One shared handler so the two can't drift apart.
  pillMiniOpen.addEventListener('click', (e) => {
    e.stopPropagation();
    window.browserAPI.keepMiniWindow();
  });
  // Move to Space (#1734): the Spaces menu, in its move mode. A press while
  // the menu is open closes it, as the Space mark's does.
  let miniSpacesPressedWhileOpen = false;
  pillMiniSpaces.addEventListener('pointerdown', () => { miniSpacesPressedWhileOpen = pillMiniSpaces.getAttribute('aria-expanded') === 'true'; });
  pillMiniSpaces.addEventListener('mousedown', (e) => e.preventDefault());
  pillMiniSpaces.addEventListener('click', (e) => {
    e.stopPropagation();
    const closing = miniSpacesPressedWhileOpen; miniSpacesPressedWhileOpen = false;
    window.browserAPI.openSpacesMenu({ ...spacesAnchor(), closing });
  });

  for (const chip of [pillPrivateChip, pillSourceChip]) {
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      if (state.activeTabId) window.browserAPI.closeTab(state.activeTabId);
    });
  }

  // The chip toggles the site-protection popover; stopPropagation keeps the
  // pill's own click (open panel) out of it. Enter/Space come free — it's a
  // real <button>, and islandPill's keydown guard ignores focused children.
  function shieldAnchorFor(trigger) {
    const button = trigger === 'insecure' ? pillInsecure : pillShield;
    const r = stageRect(button);
    return { right: r.right, center: r.left + r.width / 2, bottom: r.bottom, trigger };
  }
  pillShield.addEventListener('click', (e) => {
    e.stopPropagation();
    window.browserAPI.openShieldPopover(shieldAnchorFor('shield'));
  });

  pillFillHint.addEventListener('click', (e) => {
    e.stopPropagation();
    window.browserAPI.fillLoginFromOnePassword?.();
  });

  // The not-secure badge is the popover's second door — same room, anchored
  // under whichever control was clicked. Enter/Space come free (real button).
  pillInsecure.addEventListener('click', (e) => {
    e.stopPropagation();
    if (activeTab()?.siteInfo?.state === 'certificate-error') {
      window.browserAPI.openIsland();
      return;
    }
    window.browserAPI.openShieldPopover(shieldAnchorFor('insecure'));
  });

  pillCapture.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = stageRect(pillCapture);
    window.browserAPI.openCapturePopover({ right: r.right });
  });

  pillDisplayShare.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = stageRect(pillDisplayShare);
    window.browserAPI.openCapturePopover({ right: r.right, trigger: 'display' });
  });

  glanceBack.addEventListener('click', (event) => {
    event.stopPropagation();
    if (state.glanceTabId) window.browserAPI.goBack(state.glanceTabId);
  });
  glanceReload.addEventListener('click', (event) => {
    event.stopPropagation();
    if (!state.glanceTabId) return;
    if (glanceReload.dataset.mode === 'stop') window.browserAPI.stop(state.glanceTabId);
    else window.browserAPI.reload(state.glanceTabId);
  });
  glanceKeepSplit.addEventListener('click', (event) => {
    event.stopPropagation();
    window.browserAPI.keepGlanceAsSplit();
  });
  glanceOpenAsTab.addEventListener('click', (event) => {
    event.stopPropagation();
    window.browserAPI.openGlanceAsTab();
  });
  glanceChange.addEventListener('click', (event) => {
    event.stopPropagation();
    window.browserAPI.openGlancePicker();
  });
  glanceClose.addEventListener('click', (event) => {
    event.stopPropagation();
    window.browserAPI.closeGlance();
  });

  // ---- The floating Glance card: drag the header to move it, an edge or
  // corner to resize it, double-click the header to reset it. The view moves
  // with the card, so the drag follows screen coordinates. The lifecycle is
  // glance-card-drag.js (each step from the last frame main returned; a
  // release mid-step ends the drag); a layout for a newer card generation
  // cancels it.
  const cardDrag = globalThis.GlanceCardDrag.createCardDrag({
    send: (kind, input) => (kind === 'move'
      ? window.browserAPI.moveGlanceCard({ generation: input.generation, dx: input.dx, dy: input.dy })
      : window.browserAPI.resizeGlanceCard({ generation: input.generation, edge: input.edge, dx: input.dx, dy: input.dy })),
    schedule: (fn) => requestAnimationFrame(fn),
  });
  const cardFrameOfLayout = () => {
    const frame = glanceLayout?.card?.frame;
    return frame ? { ...frame } : null;
  };
  function startCardDrag(event, edge) {
    const frame = cardFrameOfLayout();
    if (event.button !== 0 || !frame) return;
    event.preventDefault();
    cardDrag.start({ pointerId: event.pointerId, edge, generation: glanceLayout.generation, x: event.screenX, y: event.screenY, frame });
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function moveCardDrag(event) {
    cardDrag.move(event.pointerId, event.screenX, event.screenY);
  }
  function endCardDrag(event) {
    cardDrag.end(event.pointerId, event.screenX, event.screenY);
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }
  const onHeaderBackground = (event) => !event.target.closest('button, [role="button"], a, input');
  glanceHeader.addEventListener('pointerdown', (event) => { if (onHeaderBackground(event)) startCardDrag(event, null); });
  glanceHeader.addEventListener('pointermove', moveCardDrag);
  glanceHeader.addEventListener('pointerup', endCardDrag);
  glanceHeader.addEventListener('pointercancel', endCardDrag);
  glanceHeader.addEventListener('dblclick', (event) => {
    if (!onHeaderBackground(event) || !glanceLayout) return;
    cardDrag.cancel();
    window.browserAPI.resetGlanceCard({ generation: glanceLayout.generation });
  });
  // The Move or resize control: it drags like the header, and from the
  // keyboard the arrow keys move the card 16 px (Shift: 64 px), Option or
  // Alt with an arrow resizes it from its bottom-right corner, and Enter
  // resets it. Each change is announced in the card's own live region (the
  // strip's sits in another document), at most every half second so holding
  // a key doesn't flood it.
  const CARD_KEY_STEP = 16;
  const CARD_KEY_STEP_LARGE = 64;
  const glanceMove = document.getElementById('glanceMove');
  const glanceCardStatus = document.getElementById('glanceCardStatus');
  let cardAnnounceAt = 0;
  let cardAnnounceTimer = 0;
  function announceCard(message) {
    const wait = Math.max(0, cardAnnounceAt + 500 - Date.now());
    clearTimeout(cardAnnounceTimer);
    cardAnnounceTimer = setTimeout(() => {
      cardAnnounceAt = Date.now();
      glanceCardStatus.textContent = message;
    }, wait);
  }
  glanceMove.addEventListener('pointerdown', (event) => startCardDrag(event, null));
  glanceMove.addEventListener('pointermove', moveCardDrag);
  glanceMove.addEventListener('pointerup', endCardDrag);
  glanceMove.addEventListener('pointercancel', endCardDrag);
  glanceMove.addEventListener('keydown', async (event) => {
    if (!glanceLayout) return;
    const generation = glanceLayout.generation;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (await window.browserAPI.resetGlanceCard({ generation })) announceCard(blancI18n.t('glance.status.reset'));
      return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = arrows[event.key];
    if (!direction) return;
    event.preventDefault();
    const step = event.shiftKey ? CARD_KEY_STEP_LARGE : CARD_KEY_STEP;
    const dx = direction[0] * step;
    const dy = direction[1] * step;
    if (event.altKey) {
      const frame = await window.browserAPI.resizeGlanceCard({ generation, edge: 'se', dx, dy });
      if (frame) announceCard(blancI18n.t('glance.status.resized', { width: frame.width, height: frame.height }));
      return;
    }
    if (await window.browserAPI.moveGlanceCard({ generation, dx, dy })) announceCard(blancI18n.t('glance.status.moved'));
  });
  for (const edge of document.querySelectorAll('.glance-card-edge[data-edge]')) {
    edge.addEventListener('pointerdown', (event) => startCardDrag(event, edge.dataset.edge));
    edge.addEventListener('pointermove', moveCardDrag);
    edge.addEventListener('pointerup', endCardDrag);
    edge.addEventListener('pointercancel', endCardDrag);
  }

  islandPill.addEventListener('click', () => window.browserAPI.openIsland());
  islandPill.addEventListener('keydown', (e) => {
    // Only when the pill itself is focused — a focused child button (tab
    // dot, folded group capsule) must keep its own Enter/Space activation.
    if (e.target !== islandPill) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      window.browserAPI.openIsland();
      return;
    }
    // Typing while the pill has keyboard focus goes where the caret says it
    // does. Extended here rather than in a second listener so the pill's
    // activation semantics stay in one place.
    if (!globalThis.blancTypeToOpen.isTypeToOpenKey(e, isMac)) return;
    e.preventDefault();
    window.browserAPI.openIslandTyping(e.key);
  });

  // The "/" chip. stopPropagation keeps the click off the pill, which would
  // otherwise also open the panel — with no prefill, landing on the tab
  // switcher instead of the command list. mousedown preventDefault keeps the
  // focus ring for keyboard users only, same as pillButton.
  pillSlash.addEventListener('mousedown', (e) => e.preventDefault());
  pillSlash.addEventListener('click', (e) => {
    e.stopPropagation();
    window.browserAPI.openIslandCommands();
  });

  // Double-click on empty strip area zooms the window (desktop convention).
  // Not in a float view: its bare strip is the margin around its one element.
  stripEl.addEventListener('dblclick', (e) => {
    if (platform !== 'linux' && e.target === stripEl && !floatSurface) window.browserAPI.maximizeWindow();
  });
  // The covered strip's top band zooms the window the same way.
  const dragBand = document.getElementById('dragBand');
  if (platform !== 'linux') dragBand.addEventListener('dblclick', () => window.browserAPI.maximizeWindow());

  // Permission prompts render in their own floating bottom-center view
  // (permission.html/permission.js) — the strip no longer hosts them.

  // --- State sync ---
  // Island size (#1292): CSS scales the pill and the strip; the strip's
  // ResizeObserver then reports the new height to main. Main starts a new
  // window at the saved size's height, so the strip reports nothing until it
  // has drawn at that size, or the page would jump on every launch.
  let islandSizeApplied = false;
  const applyIslandSize = (size) => {
    const next = size || 'default';
    if (document.documentElement.dataset.islandSize !== next) document.documentElement.dataset.islandSize = next;
    if (!islandSizeApplied) {
      islandSizeApplied = true;
      requestAnimationFrame(() => reportLayout());
    }
  };

  window.browserAPI.onTabsUpdated((payload) => {
    state = payload;
    applyIslandSize(state.islandSize);
    render();
  });
  window.browserAPI.onPageTint(({ id, color }) => {
    const tab = activeTab();
    // Main samples a private tab only on its Start Page (page-tint-policy.js).
    if (!tab || tab.id !== id || !/^#[0-9a-f]{6}$/i.test(color)) return;
    tab.pageBg = color;
    applyStripTint(tab);
  });
  window.browserAPI.onGlanceLayout((layout) => {
    // A newer card (closed, reopened or changed) ends a drag begun on the old one.
    cardDrag.cancelUnless(layout?.generation);
    glanceLayout = layout;
    // Read by the acceptance steps, which drive the card's bridge as its drag does.
    if (glanceSurface) document.documentElement.dataset.glanceGeneration = layout ? String(layout.generation) : '';
    // Only the Glance header and the fill chip depend on this message. A full
    // render() here would re-apply the rail width from the last tabs payload
    // on every resize, snapping the rail back mid-drag.
    renderGlance();
    renderFillHint();
    fitIslandDots();
    requestAnimationFrame(() => reportIslandRect());
  });
  window.browserAPI.onSplitLayout((layout) => {
    renderSplitPanes(layout);
    fitIslandDots();
  });
  window.browserAPI.onGlanceStatus((message) => {
    glanceStatus.textContent = message;
  });
  window.browserAPI.onPillNotice(showPillNotice);
  // The panel expanded in place ('panel') covers the pill, so the pill hides,
  // but only once main reports that the overlay has actually drawn the panel
  // over it. The two are separate views painting on their own schedules:
  // hiding the pill on the island-state alone left nothing on screen until the
  // overlay caught up, a blink on every click and the whole island gone
  // whenever the overlay was slow. Any other mode uncovers it at once (in
  // onIslandState); the palette never covers it.
  window.browserAPI.onIslandCovered(() => {
    if (islandMode === 'panel') islandPill.classList.add('covered');
  });

  // Auto-hide moves the page over the strip, but the strip's drag region
  // hit-tests above every view: left on, it would drag the window from the
  // page's top band and (on Wayland) keep the page from seeing the pointer.
  window.browserAPI.onStripHidden((hidden) => {
    stripEl.classList.toggle('strip-hidden', hidden === true);
  });

  // A float view is a clipped window onto a full-size copy of the strip: main
  // says which element it shows and where the view sits, and the stage is
  // offset so that element lands exactly where the strip draws it. The strip
  // underneath stays the only one reporting geometry.
  if (floatSurface) {
    const root = document.documentElement;
    window.browserAPI.onFloatFrame(({ role, x, y, width, height, stageWidth }) => {
      root.dataset.floatRole = role;
      root.style.setProperty('--float-x', `${x}px`);
      root.style.setProperty('--float-y', `${y}px`);
      root.style.setProperty('--float-width', `${width}px`);
      root.style.setProperty('--float-height', `${height}px`);
      root.style.setProperty('--float-stage-width', `${stageWidth}px`);
      // The pill fits the strip's room, which may just have changed.
      fitIslandDots();
    });
    let showGeneration = 0;
    window.browserAPI.onFloatShown((shown) => {
      const generation = ++showGeneration;
      if (!shown) {
        root.classList.remove('float-shown');
        return;
      }
      // Two frames: the view has just become visible, and the slide must start
      // from above the window edge rather than land at once.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (generation === showGeneration) root.classList.add('float-shown');
      }));
    });
  }
  // end float surface

  window.browserAPI.onIslandState(({ mode, trigger, restoreTrigger, nativePopup }) => {
    islandMode = mode;
    if (mode !== 'panel') islandPill.classList.remove('covered');
    // Expanding over the pill: drop its proximity swell at once (restIsland).
    if (mode === 'panel' || mode === 'palette') restIsland();
    // Truthful per-control expanded state: the popover is one surface with
    // two doors, and only the door that opened it reads as expanded.
    const shieldOpen = mode === 'shield';
    islandPill.classList.toggle('shield-open', shieldOpen && !nativePopup);
    pillShield.setAttribute('aria-expanded', String(shieldOpen && trigger === 'shield'));
    pillSpace.setAttribute('aria-expanded', String(mode === 'spaces'));
    pillMiniSpaces.setAttribute('aria-expanded', String(mode === 'spaces'));
    islandPill.classList.toggle('spaces-open', mode === 'spaces');
    pillInsecure.setAttribute('aria-expanded', String(shieldOpen && trigger === 'insecure'));
    pillCapture.setAttribute('aria-expanded', String(mode === 'capture'));
    pillDisplayShare.setAttribute('aria-expanded', String(mode === 'capture'));
    glanceChange.setAttribute('aria-expanded', String(mode === 'glance'));
    if (restoreTrigger === 'capture' || restoreTrigger === 'display') {
      const display = pillCapture.hidden || (restoreTrigger === 'display' && !pillDisplayShare.hidden);
      (display ? pillDisplayShare : pillCapture).focus();
    }
    if (restoreTrigger === 'glance-change') glanceChange.focus();
    // Escape dismissal: main has already focused this webContents, so a DOM
    // focus() here lands in a focused document and paints the ring.
    if (restoreTrigger === 'shield') pillShield.focus();
    else if (restoreTrigger === 'insecure') pillInsecure.focus();
    // The resting Island hides the mark, so focus goes back to the Island.
    if (restoreTrigger === 'spaces') (pillSpace.hidden ? islandPill : pillSpace).focus();
    // The side list's group menu closed: its header row forgets the open
    // state, and Escape hands focus back to that header's ⋮.
    if (mode === null && typeof trigger === 'string' && trigger.startsWith('group-menu:')) {
      window.blancRailGroupMenu?.closed(trigger.slice('group-menu:'.length), { focus: restoreTrigger === 'group-menu' });
    }
    render();
  });
  window.browserAPI.onDownloadsActivity((payload) => {
    downloadState = payload;
    renderDownloads();
  });
  window.browserAPI.getAllTabs().then((payload) => {
    state = payload;
    applyIslandSize(state.islandSize);
    render();
  });

  // --- Report strip height so main can size tab views below it. ---
  function reportLayout() {
    if (copySurface || !islandSizeApplied) return;
    window.browserAPI.reportChromeLayout(chromeEl.getBoundingClientRect().height);
  }
  new ResizeObserver(reportLayout).observe(chromeEl);
  requestAnimationFrame(reportLayout);

  // --- Island proximity: the pill reacts to the cursor approaching. ---------
  // Main does the measuring — the cursor is usually over the page, which this
  // document never sees — and sends back how close it is. This side only tells
  // main where the pill is, and paints what comes back.
  //
  // The reported box is the RESTING one, with the effect's own transform
  // divided back out. Reporting the transformed box would let the pill chase
  // itself: closer reads as bigger reads as closer.
  const ISLAND_SCALE = 0.02;    // keep in step with #islandPill in styles.css
  const ISLAND_RISE = 2;
  const hoverQuery = matchMedia('(any-hover: hover) and (any-pointer: fine)');

  let lastIslandReport = '';
  // Hover-open's target: the favicon and domain, full pill height, never the
  // buttons, dots or chips around them. Unscaled like the pill rectangle (the
  // swell grows from the top center). The Not-secure badge between favicon
  // and domain is a button of its own, so while it shows only the domain counts.
  const islandUrlArea = (pill, scale, y, height) => {
    const parts = [pillDomain.getBoundingClientRect()];
    if (pillInsecure.hidden) parts.push(pillFavicon.getBoundingClientRect());
    const visible = parts.filter((part) => part.width > 0);
    if (!visible.length) return null;
    const left = Math.min(...visible.map((part) => part.left));
    const right = Math.max(...visible.map((part) => part.right));
    const center = pill.left + pill.width / 2;
    return { x: center + (left - center) / scale, y, width: (right - left) / scale, height };
  };
  const boxOf = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
  };
  const reportIslandRect = () => {
    if (copySurface) return;
    const r = islandPill.getBoundingClientRect();
    if (!r.width) return;
    const k = islandPill.classList.contains('shield-open') || islandPill.classList.contains('spaces-open') ? 0 : Number(islandPill.style.getPropertyValue('--island-k')) || 0;
    const scale = 1 + ISLAND_SCALE * k;
    // transform-origin is the top centre, so the top edge only moves by the rise.
    const width = r.width / scale;
    const height = r.height / scale;
    const trigger = pillShield.getAttribute('aria-expanded') === 'true' ? 'shield'
      : pillInsecure.getAttribute('aria-expanded') === 'true' ? 'insecure' : null;
    const y = r.top + ISLAND_RISE * k;
    const hoverRect = islandUrlArea(r, scale, y, height);
    // Windows and Linux: where the window controls and the main-menu button
    // sit, so a floating Island can draw its copies of them in place.
    const controlsBox = isMac ? null : boxOf(windowControls);
    // With vertical tabs the menu button lives in the rail's first row, which
    // the page never covers (vertical-tabs.js placeMainMenuButton): never
    // float it.
    const menuBox = isMac || state.tabLayout === 'vertical' ? null : boxOf(mainMenuButton);
    const rect = {
      x: (r.left + r.width / 2) - width / 2,
      y,
      width,
      height,
      hoverCapable: hoverQuery.matches,
      ...(hoverRect ? { hoverRect } : {}),
      ...(trigger ? { shieldAnchor: shieldAnchorFor(trigger) } : {}),
      ...(pillSpace.getAttribute('aria-expanded') === 'true' ? { spacesAnchor: spacesAnchor() } : {}),
      ...(controlsBox ? { windowControlsRect: controlsBox } : {}),
      ...(menuBox ? { menuButtonRect: menuBox } : {}),
    };
    const serialized = JSON.stringify(rect);
    if (serialized === lastIslandReport) return;
    lastIslandReport = serialized;
    window.browserAPI.reportIslandRect(rect);
  };
  if (platform === 'linux') {
    window.addEventListener('blanc-window-buttons', ({ detail: { leading, trailing, buttons, zoom } }) => {
      const style = document.documentElement.style;
      style.setProperty('--window-controls-leading-w', leading / zoom + 'px');
      style.setProperty('--window-controls-w', trailing / zoom + 'px');
      dragBand.style.height = 'calc(var(--drag-band-h) / ' + zoom + ')';
      // A narrow vertical rail puts its menu row below a left-hand cluster.
      const bottom = Math.max(0, ...buttons.filter(b => b.x < leading).map(b => b.y + b.height));
      style.setProperty('--window-controls-leading-h', bottom / zoom + 'px');
      dotFitKey = '';
      fitIslandDots();
      requestAnimationFrame(reportIslandRect);
    });
  }
  new ResizeObserver(reportIslandRect).observe(islandPill);
  // The observer only sees the pill's SIZE change. A window resize re-centers
  // the pill without resizing it, which left this rect stale — and the ⌘L
  // morph (and proximity glow) anchored to where the centre USED to be,
  // visibly growing out of the left or right instead of the pill.
  window.addEventListener('resize', reportIslandRect);
  hoverQuery.addEventListener('change', reportIslandRect);
  requestAnimationFrame(reportIslandRect);

  // Main's value is a target, and it arrives on main's clock (at most ~60 a
  // second, only while the cursor moves). Ease toward it once per DISPLAY
  // frame instead. A CSS transition restarted on every message moved in
  // stop-start steps on a 120 Hz screen (about one frame in five barely moved,
  // then the pill lurched), and that gets worse as the refresh rate rises.
  const ISLAND_EASE_MS = 60;    // time constant: ~95% of the way in 180 ms
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let islandTarget = 0;
  let islandShown = 0;
  let islandFrame = 0;
  let islandFrameAt = 0;
  const paintIslandK = (next) => {
    islandPill.style.setProperty('--island-k', String(next));
    islandPill.classList.toggle('proximity-active', next > 0);
  };
  const stepIslandK = (now) => {
    const dt = Math.min(64, Math.max(0, now - islandFrameAt));
    islandFrameAt = now;
    islandShown += (islandTarget - islandShown) * (1 - Math.exp(-dt / ISLAND_EASE_MS));
    // 0.01 of k is under 0.1 px of movement; settle there rather than restyle
    // for another 200 ms of invisible steps.
    if (Math.abs(islandTarget - islandShown) < 0.01) islandShown = islandTarget;
    paintIslandK(Math.round(islandShown * 10000) / 10000);
    islandFrame = islandShown === islandTarget ? 0 : requestAnimationFrame(stepIslandK);
  };
  // Paint the pill at rest this frame, with no easing. Also used when the
  // island expands: the panel starts on the pill's RESTING box, so a pill
  // easing down from a swell would show its edge around the panel's first
  // frames.
  const restIsland = () => {
    cancelAnimationFrame(islandFrame);
    islandFrame = 0;
    islandTarget = 0;
    islandShown = 0;
    paintIslandK(0);
  };
  window.browserAPI.onIslandProximity(({ k }) => {
    if (reducedMotion.matches) {
      // The effect is off entirely under reduced motion (styles.css forces the
      // transform to none), so the value must say so too: reportIslandRect
      // divides the scale for --island-k back out of the measured box.
      restIsland();
      return;
    }
    islandTarget = Number(k) || 0;
    if (!islandFrame) {
      // Time the first step from the message, so the pace is the same at any
      // refresh rate.
      islandFrameAt = performance.now();
      islandFrame = requestAnimationFrame(stepIslandK);
    }
  });
})();

}
