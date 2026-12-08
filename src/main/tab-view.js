'use strict';

// Everything createTab does to a tab's WebContentsView: constructing it here,
// and (see wireTabView, added alongside) registering its listeners and setup
// calls. It lives outside main.js so the exact same construction and wiring can
// be replayed later on a tab whose renderer was discarded — the private-session
// ternary in particular must exist in exactly one place, or a rebuilt private
// tab silently joins the default session while the chrome still paints the
// dashed private pill.
const path = require('path');
const { WebContentsView, session, dialog, nativeTheme } = require('electron');
const settings = require('./settings');
const bookmarks = require('./bookmarks');
const history = require('./history');
const sync = require('./sync');
const { attachContextMenu } = require('./context-menu');
const { recordTitle } = require('./inert-local-file');
const { createRecognizer } = require('./mouse-gestures');
const { webrtcPolicyFor } = require('./network-privacy');
const { effectiveTabMuted, noteMediaStarted } = require('./tab-audio');
const {
  shouldClearFaviconOnNavigate,
  refineDeclaredStaticFavicon,
  updateFaviconAfterDomReady,
  updateFaviconFromPage,
} = require('./favicon-policy');
const { blockableHostname } = require('./adblock-exceptions');
const { queueTabNavigation, shouldPresentTabLoadFailure, reloadOrRetry } = require('./tab-navigation');
const { keepsFallback, httpFallbackFor } = require('./typed-https-fallback');
const { commitEntryMarks, freshCertificateRecord } = require('./certificate-history');
const { installExternalNavigationHandlers } = require('./external-protocols');
const { isForbiddenTopLevelUrl } = require('./top-level-url-policy');
const { isVisiblePaneId, foregroundOpenRole } = require('./glance-focus');
const { primeLoadingBackground } = require('./tab-loading-background');
const { mayBuildFreshView, inertViewMayShow, inertPageUrl } = require('./document-policy');
const { persistableUrl } = require('./session-snapshot');
const { trackDownloadGestures } = require('./downloads');

let deps = null;
let mouseGestureSettings = null;
const gestureSettings = () => {
  if (!mouseGestureSettings) {
    const current = settings.getSettings();
    mouseGestureSettings = { enabled: current.mouseGesturesEnabled, mapping: current.mouseGestureMapping };
  }
  return mouseGestureSettings;
};

const TAB_WEB_PREFERENCES = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  // Chromium's built-in PDF viewer is a plugin; without this flag
  // PDFs download instead of rendering inline.
  plugins: true,
  // Exposes a data API to our own blanc:// pages ONLY — see the guards in
  // tab-preload.js and pages.js. Ordinary web content gets only the
  // unprivileged, session-wide Chrome compatibility surface.
  preload: path.join(__dirname, 'tab-preload.js'),
};

/** Non-persistent session shared by all private tabs for this app run. */
let privateBrowsingSession = null;
let profileSessionRegistry = null;
const PRIVATE_PARTITION = 'private-browsing'; // no `persist:` prefix = memory only
const getNormalBrowsingSession = (profileId = 'default') =>
  profileSessionRegistry?.normal(profileId) ?? session.defaultSession;
const getPrivateBrowsingSession = (profileId = 'default') =>
  profileSessionRegistry?.private(profileId)
  ?? (privateBrowsingSession ??= session.fromPartition(PRIVATE_PARTITION));

function configureProfileSessions(registry) {
  profileSessionRegistry = registry;
}

/** After wc.close(), view.webContents reads back UNDEFINED, not destroyed —
 *  see main.js's reloadTabAfterSettingsFanout, where this exact dereference
 *  killed main once. Two steps, always: read, then test. */
const liveViewContents = (view) => {
  const wc = view?.webContents;
  return wc && !wc.isDestroyed() ? wc : null;
};
const liveContents = (tab) => liveViewContents(tab?.view);

/**
 * The ONLY place a tab's WebContentsView is constructed. Never navigates,
 * never registers a listener.
 *
 * Refuses (returns null) for a tab that inherits a page's document policy and
 * isn't inert: a page-opened child may carry its opener's HTML/CSP sandbox,
 * which Electron 44.9+ applies only to the WebContents it creates itself and
 * no longer lets Blanc read or reapply. A fresh view would load that page
 * unrestricted, so the caller keeps the record inert instead
 * (document-policy.js). An inert tab's view only ever shows Blanc's own page.
 * @param {{private?: boolean, profileId?: string, inheritsDocumentPolicy?: boolean, inert?: boolean}} tab
 *   a main-process tab record. Safe to call before the record exists (createTab does).
 * @returns {import('electron').WebContentsView | null}
 */
function createTabView(tab) {
  if (!mayBuildFreshView(tab)) return null;
  const profileId = tab?.profileId ?? 'default';
  const browsingSession = tab?.private
    ? getPrivateBrowsingSession(profileId)
    : getNormalBrowsingSession(profileId);
  const view = new WebContentsView({
    webPreferences: { ...TAB_WEB_PREFERENCES, session: browsingSession },
  });
  primeTabLoadingBackground(view, tab);
  return view;
}

/** Load a dark or private tab on its theme's page color instead of a white
 *  flash (tab-loading-background.js). Needs only the tab's privacy, so it is
 *  safe before the tab record exists. */
function primeTabLoadingBackground(view, tab) {
  return primeLoadingBackground(view, {
    dark: nativeTheme.shouldUseDarkColors,
    private: tab?.private === true,
  });
}

/**
 * Supply the main-process operations that tab setup calls back into. Keeping
 * these explicit lets a discarded tab replay its exact wiring without this
 * module owning the process-wide tab map or a window runtime.
 */
function initTabView(injected) {
  const required = [
    'tabs', 'windowRuntimes', 'bindWindowRuntime', 'tabIdByWebContentsId',
    'broadcastTabs', 'scheduleBroadcastTabs', 'scheduleSampleTint', 'scheduleMenuRebuild',
    'createTab', 'setActiveTab', 'closeTab', 'openInternalPage',
    'currentChromeLayout', 'currentTabBounds', 'hideOverlay', 'hasLiveWindow',
    'reclaimAddressBarFocus', 'shouldReclaimAddressBarFocus',
    'installChromeShortcuts', 'watchCursorFor',
    'isUtilityUrl', 'handOffToOs', 'setTabFavicon',
    'isStartupGateActive', 'startupQueuedNavigations',
    'onMainFrameCommit', 'noteWakeSuppressed', 'notePopupChild',
    'registerPopupCaptureSurface', 'clearTabCaptureState', 'recordRendererCrash',
    'dispatchMouseGesture',
    'sanitizeCertificate', 'certificateErrorQuery',
    'certificateExceptions', 'certificateObserver', 't', 'tabZoom',
  ];
  for (const name of required) {
    if (injected?.[name] === undefined) throw new Error(`initTabView missing dependency: ${name}`);
  }
  deps = injected;
  settings.onSettingsChanged((current) => {
    mouseGestureSettings = { enabled: current.mouseGesturesEnabled, mapping: current.mouseGestureMapping };
  });
}

/**
 * Attach every per-tab webContents listener and setup call. It never removes
 * listeners itself: a later renderer replacement installs a new view and
 * leaves stale callbacks harmless through the guards below.
 *
 * @param {object} tab the tab record, whose view has already been set to view
 * @param {import('electron').WebContentsView} view
 * @param {{owner: object, adopted: boolean}} options the owning runtime; an
 *   adopted view is Chromium's already-created window.open child
 */
/** Every (event, handler) pair the last wireTabView call added to a given
 *  WebContents. Recorded by before/after diff so no call site changes; lets
 *  unwireTabView remove EXACTLY our listener set. Name-based stripping is
 *  wrong in both directions (proven live): blanket removeAllListeners()
 *  severs Electron's internal '-'-prefixed window-open pipeline (SIGSEGV on
 *  a held page's window.open), and stripping all PUBLIC names removes
 *  Electron's own visibility/teardown bookkeeping ("Object has been
 *  destroyed" in BrowserWindow.visibilityChanged). */
const wiredListeners = new WeakMap();

/** Remove exactly the listeners the last wireTabView call installed on this
 *  WebContents, leaving every Electron-owned listener (any name) intact.
 *  This rule also applies immediately before close(): Electron can deliver
 *  queued visibility/teardown work after close has destroyed the native
 *  object, so removeAllListeners() is never safe on a managed WebContents. */
function unwireTabView(wc) {
  for (const [event, handler] of wiredListeners.get(wc) ?? []) {
    wc.removeListener(event, handler);
  }
  wiredListeners.delete(wc);
}

/** Ask whether to leave a page that objects to unloading (a beforeunload
 * handler), over `parent`. Electron's polarity is deliberately inverted:
 * preventing will-prevent-unload lets the unload proceed, and leaving the
 * event alone keeps the page, silently when nothing asks (#1477). */
function answerUnloadObjection(event, parent) {
  const choice = dialog.showMessageBoxSync(parent, {
    type: 'question',
    buttons: [deps.t('tabView.leave.leave'), deps.t('tabView.leave.stay')],
    defaultId: 0,
    cancelId: 1,
    message: deps.t('tabView.leave.message'),
    detail: deps.t('tabView.leave.detail'),
  });
  if (choice === 0) event.preventDefault();
}

/** Allow a certificate failure that matches a Continue made in a tab of this
 * session (same origin, certificate and error). Never answers synchronously:
 * Electron 45 emits certificate-error on the WebContents and then on `app`,
 * and an answer between the two crashes the browser (#1424). Returns whether
 * it allowed; a refusal leaves `callback` to Electron's default deny. */
function allowContinuedCertificate(certificateExceptions, wc, event, { url, error, certificate }, callback) {
  if (!certificateExceptions.matches(wc.session, { url, error, certificate, now: Date.now() })) return false;
  event.preventDefault();
  setImmediate(() => callback(true));
  return true;
}

function wireTabView(tab, view, { owner, adopted }) {
  if (!deps) throw new Error('wireTabView called before initTabView');
  const {
    tabs, windowRuntimes, bindWindowRuntime, tabIdByWebContentsId,
    broadcastTabs, scheduleBroadcastTabs, scheduleSampleTint, scheduleMenuRebuild,
    createTab, setActiveTab, closeTab, openInternalPage,
    currentChromeLayout, currentTabBounds, hideOverlay, hasLiveWindow,
    reclaimAddressBarFocus, shouldReclaimAddressBarFocus,
    installChromeShortcuts, watchCursorFor,
    isUtilityUrl, handOffToOs, setTabFavicon,
    isStartupGateActive, startupQueuedNavigations,
    onMainFrameCommit, noteWakeSuppressed, notePopupChild,
    registerPopupCaptureSurface, clearTabCaptureState, recordRendererCrash,
    dispatchMouseGesture,
    sanitizeCertificate, certificateErrorQuery,
    certificateExceptions, certificateObserver, tabZoom,
  } = deps;
  const id = tab.id;
  const wc = view.webContents;
  tabZoom.prepare(wc);
  // A real click or key press here lets one download skip Save As (#1591).
  trackDownloadGestures(wc);
  const gesture = createRecognizer();
  const heldModifiers = new Set();
  let gestureButton = null;
  let pendingClick = null;
  let replayEventsRemaining = 0;
  let replayButton = null;
  let suppressMenuUntil = 0;
  // Snapshot pre-existing listeners so the closing diff records exactly what
  // THIS call adds — Electron's own listeners are never in the recorded set.
  const preWired = new Map(wc.eventNames().map((n) => [n, new Set(wc.listeners(n))]));
  const getOwner = () => windowRuntimes.runtimeForTab(id) ?? owner;
  installChromeShortcuts(wc, getOwner);
  // Workspace residency can transfer a live view without navigation. Resolve
  // its current owner for each event, including shortcuts and popup policy.
  const boundToTab = (fn) => bindWindowRuntime(getOwner, fn);
  /** Show an inert tab's explanation page again, keeping its real address. */
  const restoreInertPage = () => {
    const back = inertPageUrl(persistableUrl(tab.url), tab.title);
    queueTabNavigation(wc, {
      isCurrent: () => tab.inert && tab.view?.webContents === wc && !wc.isDestroyed(),
      run: (contents) => contents.loadURL(back),
    });
  };
  wc.on('before-input-event', boundToTab((_event, input) => {
    const modifier = { Alt: 'alt', Shift: 'shift', Control: 'control', Meta: 'meta' }[input.key];
    if (!modifier) return;
    if (input.type === 'keyDown') heldModifiers.add(modifier);
    else if (input.type === 'keyUp') heldModifiers.delete(modifier);
  }));
  wc.on('before-mouse-event', boundToTab((event, mouse) => {
    // Replayed clicks pass through once without starting another gesture.
    if (replayEventsRemaining && ['mouseDown', 'mouseUp'].includes(mouse.type) && mouse.button === replayButton) {
      replayEventsRemaining -= 1;
      if (!replayEventsRemaining) replayButton = null;
      return;
    }
    const enabled = gestureSettings().enabled;
    if (!enabled || !isVisiblePaneId(getOwner(), id) || tab.view?.webContents !== wc) {
      gesture.cancel(); gestureButton = null; pendingClick = null; return;
    }
    // Electron's before-mouse-event omits modifiers on some runtimes, even
    // when the underlying mouse input carries them. Merge the observed keys.
    const modifiers = [...new Set([...(mouse.modifiers ?? []), ...heldModifiers])];
    const trackpadGesture = mouse.button === 'left' && modifiers.includes('alt');
    if (mouse.type === 'mouseDown' && (mouse.button === 'right' || trackpadGesture)) {
      suppressMenuUntil = 0;
      pendingClick = null;
      const disallowed = mouse.button === 'right'
        ? ['shift', 'control', 'ctrl', 'alt', 'meta', 'command', 'cmd', 'leftbuttondown', 'middlebuttondown']
        : ['shift', 'control', 'ctrl', 'meta', 'command', 'cmd', 'rightbuttondown', 'middlebuttondown'];
      if (modifiers.some((m) => disallowed.includes(m))) {
        gesture.cancel(); gestureButton = null; return;
      }
      gesture.start(mouse.x, mouse.y);
      gestureButton = mouse.button;
      // Delay the press until up: a right-down can open a context menu, and an
      // Option-left drag would otherwise select text before it becomes a gesture.
      event.preventDefault();
      pendingClick = {
        x: mouse.x, y: mouse.y, clickCount: mouse.clickCount || 1, button: mouse.button,
        modifiers: trackpadGesture ? [...new Set([...modifiers, 'alt'])] : modifiers,
      };
    } else if (mouse.type === 'mouseMove' && gesture.held) {
      if (mouse.button && mouse.button !== gestureButton) { gesture.cancel(); gestureButton = null; pendingClick = null; return; }
      if (gesture.move(mouse.x, mouse.y)) event.preventDefault();
    } else if (mouse.type === 'mouseUp' && mouse.button === gestureButton && gesture.held) {
      event.preventDefault();
      const wasGesture = gesture.moved;
      const pattern = gesture.finish();
      gestureButton = null;
      const action = gestureSettings().mapping[pattern];
      if (wasGesture && mouse.button === 'right') suppressMenuUntil = Date.now() + 350;
      if (action) {
        pendingClick = null;
        dispatchMouseGesture(getOwner(), tab, action);
      } else if (wasGesture) {
        pendingClick = null;
      } else if (pendingClick) {
        const { x, y, clickCount, button, modifiers: clickModifiers } = pendingClick;
        const upX = mouse.x; const upY = mouse.y;
        pendingClick = null;
        setImmediate(() => {
          if (tab.view?.webContents === wc && !wc.isDestroyed()) {
            replayEventsRemaining = 2;
            replayButton = button;
            wc.sendInputEvent({ type: 'mouseDown', x, y, button, clickCount, modifiers: clickModifiers });
            wc.sendInputEvent({ type: 'mouseUp', x: upX, y: upY, button, clickCount, modifiers: clickModifiers });
          }
        });
      }
    } else if (mouse.type === 'mouseLeave') {
      gesture.cancel(); gestureButton = null; pendingClick = null;
    }
  }));
  wc.on('blur', boundToTab(() => { heldModifiers.clear(); gesture.cancel(); gestureButton = null; pendingClick = null; }));
  watchCursorFor(wc, () => currentTabBounds(tab), boundToTab);

  wc.setWebRTCIPHandlingPolicy(webrtcPolicyFor(settings.getSettings().webrtcPolicy));
  if (effectiveTabMuted(tab)) wc.setAudioMuted(true);
  const syncNavState = () => {
    tab.canGoBack = wc.navigationHistory.canGoBack();
    tab.canGoForward = wc.navigationHistory.canGoForward();
    tab.url = wc.getURL();
    tab.bookmarked = bookmarks.isBookmarked(tab.url);
  };

  wc.on('audio-state-changed', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    tab.audible = wc.isCurrentlyAudible();
    scheduleBroadcastTabs();
  }));
  // pageState carries no media currentTime, so waking a media tab lands at
  // 0:00. Once this document plays media it must not be quieted; only a new
  // main-frame commit clears the signal.
  wc.on('media-started-playing', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // Both visible panes count as foreground: the reference is on screen and
    // the user pressed play there.
    const owner = getOwner();
    const visible = !owner.resident && (id === owner.activeTabId || id === owner.glanceTabId);
    if (noteMediaStarted(tab, visible)) wc.setAudioMuted(true);
  }));
  wc.on('page-title-updated', boundToTab((_e, title) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // An inert tab keeps its own title, which its explanation page only
    // repeats; a page that briefly committed before the lock put the
    // explanation back never renames it.
    if (tab.inert) return;
    // An inert local-file record keeps its saved title on screen.
    tab.title = recordTitle(tab, title);
    if (tab.historyEligible && !noteWakeSuppressed(tab)) history.updateTitle(tab.url, title);
    broadcastTabs();
  }));
  wc.on('page-favicon-updated', boundToTab((_e, favicons) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    const pending = updateFaviconFromPage(tab, favicons, { setTabFavicon })
      .catch(() => false);
    tab.faviconPending = pending;
    pending.finally(() => {
      if (tab.faviconPending !== pending) return;
      tab.faviconPending = null;
      if (tab.sleeping || tab.view?.webContents !== wc) return;
      // Chromium can replay a document's original ICO after the DOM pass chose
      // its SVG. Re-read the settled document and refine only when the source
      // left behind is one of its declared static icons; dynamic page state
      // such as an unread badge keeps winning.
      refineDeclaredStaticFavicon(tab, wc, { setTabFavicon })
        .catch(() => {});
    });
  }));
  wc.on('dom-ready', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    updateFaviconAfterDomReady(tab, wc, { setTabFavicon })
      .catch(() => {});
  }));
  wc.on('did-start-loading', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    tab.isLoading = true;
    broadcastTabs();
  }));
  wc.on('did-stop-loading', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    tab.isLoading = false;
    syncNavState();
    deps.readerLoaded?.(tab);
    broadcastTabs();
    scheduleSampleTint(tab);
    sync.captureTabIcon(tab).catch(() => {});
  }));
  wc.on('did-change-theme-color', boundToTab((_e, color) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    tab.themeColor = typeof color === 'string' && /^#[0-9a-fA-F]{6}$/.test(color) ? color : null;
    scheduleSampleTint(tab);
    scheduleBroadcastTabs();
  }));
  wc.on('did-navigate', boundToTab((_e, url, httpResponseCode) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // Only Blanc's page may commit in an inert view; anything else is put back.
    if (tab.inert && !inertViewMayShow(String(url))) {
      restoreInertPage();
      return;
    }
    // Chromium keeps an entry for each cancelled attempt. Once Blanc's page
    // commits, history holds only it: Back and Forward have nothing to reach.
    if (tab.inert) setImmediate(() => { if (!wc.isDestroyed() && tab.inert) wc.navigationHistory.clear(); });
    tab.navEpoch++;
    tabZoom.applyToTab(tab, wc, String(url));
    deps.noteMainFrameCommitted?.(tab, wc, url);
    // The not-secure mark belongs to the history entry that committed
    // (certificate spec §4.5). The session-wide certificate observer is
    // deliberately not consulted: a host-scoped trusted record says nothing
    // about which document an entry holds.
    const nav = wc.navigationHistory;
    const { state: entryMarks, record: documentException } = commitEntryMarks(tab.certificateEntryMarks, {
      entryUrls: nav.getAllEntries().map((entry) => entry.url),
      activeIndex: nav.getActiveIndex(),
      committedUrl: url,
      freshRecord: freshCertificateRecord({
        committedUrl: url,
        pending: tab.pendingCertificateException,
        stored: certificateExceptions.get(wc.session, url),
      }),
    });
    tab.pendingCertificateException = null;
    tab.certificateEntryMarks = entryMarks;
    tab.documentCertificateException = documentException;
    const shouldReclaimChromeFocus = url === tab.url && getOwner().tabsWantingAddressBarFocus.has(id) && getOwner().activeTabId === id;
    if (url !== tab.url) getOwner().tabsWantingAddressBarFocus.delete(id);
    tab.blockedCount = 0;
    tab.pageBg = null;
    tab.themeColor = null;
    if (shouldClearFaviconOnNavigate(tab.url, url)) setTabFavicon(tab, null);
    syncNavState();
    tab.historyEligible = !tab.private && (httpResponseCode ?? 200) < 400;
    onMainFrameCommit(tab, { url, httpResponseCode });
    // A history visit also feeds the first-day browsing signal: same
    // eligibility (no private tabs, no >= 400, no quiet-tab wake reloads);
    // the scheme check is in day-one-signals.js. Optional so tests can wire
    // tabs without it.
    if (tab.historyEligible && !noteWakeSuppressed(tab)) {
      history.addVisit(url, wc.getTitle());
      deps.noteWebPageLoaded?.(url);
    }
    broadcastTabs();
    scheduleMenuRebuild();
    if (shouldReclaimChromeFocus) reclaimAddressBarFocus(id);
  }));
  wc.on('did-navigate-in-page', boundToTab((_e, url, isMainFrame) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    if (isMainFrame) { tab.navEpoch++; deps.readerInvalidated?.(tab); }
    // A same-document navigation of a visible pane replaces what a fill
    // message about that pane was about — dismiss it (optional dep), and
    // re-probe the new route for the ambient hint.
    if (isMainFrame && isVisiblePaneId(getOwner(), id)) deps.dismissFillStatusForNavigation?.(getOwner(), id);
    if (isMainFrame) { deps.onFillHintInPageNavigation?.(tab); deps.readerLoaded?.(tab); }
    syncNavState();
    if (isMainFrame && tab.historyEligible && !noteWakeSuppressed(tab)) history.addVisit(url, wc.getTitle());
    broadcastTabs();
    if (isMainFrame) sync.captureTabIcon(tab).catch(() => {});
  }));
  wc.on('did-start-navigation', boundToTab((_e, url, isInPlace, isMainFrame) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // Gate-refusal attribution counts new-document starts only, never commits
    // or same-document navigations (src/main/gate-refusals.js).
    if (isMainFrame && !isInPlace) deps.gateRefusals?.noteNavigationStart(wc.id);
    if (isMainFrame) {
      tab.navEpoch++;
      if (!String(url).startsWith('blanc://error')) tab.certificateError = null;
      if (!isInPlace && !keepsFallback(tab.typedHttpsFallback, url)) tab.typedHttpsFallback = null;
    }
    // Main-frame navigation of a visible pane dismisses a visible fill
    // message about that pane immediately — a decision must not stay
    // actionable, nor an error notice persist, over the successor page (same
    // posture as the shield dismissal below). The other pane's message stays.
    if (isMainFrame && isVisiblePaneId(getOwner(), id)) deps.dismissFillStatusForNavigation?.(getOwner(), id);
    // The outgoing document's hint is stale the moment navigation starts.
    if (isMainFrame) { deps.onFillHintNavigationStart?.(tab); deps.readerInvalidated?.(tab); }
    if (
      isMainFrame
      && getOwner().overlayMode === 'shield'
      && id === getOwner().activeTabId
      && blockableHostname(url) !== getOwner().shieldPopoverHost
    ) {
      hideOverlay({ refocusContent: false });
    }
  }));
  wc.once('did-finish-load', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    if (shouldReclaimAddressBarFocus(id)) reclaimAddressBarFocus(id, { consume: true });
  }));
  // PERSISTENT load listener for the ambient hint — the `.once` above fires
  // only for the WebContents' first document; later full-page navigations
  // would clear the hint at did-start-navigation and never re-probe.
  wc.on('did-finish-load', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    deps.onFillHintLoad?.(tab);
  }));
  wc.on('focus', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // Which visible pane holds focus decides where ⌘R, ⌘W, ⌘F … go. Focus
    // in the reference deliberately does not change roles.
    deps.noteFocusedPane?.(getOwner(), id);
    if (shouldReclaimAddressBarFocus(id)) reclaimAddressBarFocus(id, { consume: true });
  }));
  // Attaching a view can fire a transient focus on it and then hand focus
  // back to the other pane without a focus event there; re-check on blur.
  wc.on('blur', boundToTab(() => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    const owner = getOwner();
    setImmediate(() => deps.syncFocusedPane?.(owner));
  }));

  // Content may not navigate into privileged blanc:// pages. Main-initiated
  // navigation uses loadURL and therefore bypasses this page-initiated guard.
  wc.on('will-navigate', boundToTab((event, targetUrl) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // An inert tab never leaves Blanc's page: a link on it (New Tab, then a
    // favorite) opens in a new ordinary tab instead (document-policy.js).
    if (tab.inert && !inertViewMayShow(String(targetUrl))) {
      event.preventDefault();
      // Not from inside this navigation event: a new tab's WebContents is
      // built once it has returned.
      setImmediate(boundToTab(() => {
        if (isUtilityUrl(targetUrl)) openInternalPage(targetUrl);
        else if (!isForbiddenTopLevelUrl(targetUrl) && !handOffToOs(targetUrl)) {
          setActiveTab(createTab(targetUrl, { private: tab.private }));
        }
      }));
      return;
    }
    if (/^chrome-extension:/i.test(targetUrl) && !wc.getURL().startsWith('chrome-extension://')) { event.preventDefault(); return; }
    if (getOwner().resident && !/^https?:/i.test(targetUrl)) { event.preventDefault(); return; }
    // Blanc Player: a link the person clicked to another site opens in Blanc.
    if (deps.playerLinkRule?.(tab, wc, String(targetUrl), 'navigate') === 'blanc') { event.preventDefault(); return; }
    if (isForbiddenTopLevelUrl(targetUrl)) {
      event.preventDefault();
      return;
    }
    if (isUtilityUrl(targetUrl)) {
      event.preventDefault();
      if (wc.getURL().startsWith('blanc://')) openInternalPage(targetUrl);
      return;
    }
    if (/^blanc:/i.test(targetUrl) && !wc.getURL().startsWith('blanc://')) event.preventDefault();
  }));
  wc.on('will-redirect', boundToTab((event, url, _isInPlace, isMainFrame) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    if ((isMainFrame ?? event?.isMainFrame) && tab.inert && !inertViewMayShow(String(url))) event.preventDefault();
  }));
  // ERR_ABORTED is an ordinary cancelled load. The startup gate deliberately
  // queues HTTP(S) navigation until the blocker is ready, so do not replace
  // that controlled cancellation with an error page.
  wc.on('did-fail-load', boundToTab((_e, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // An inert tab never gets an error page, which could offer to load the
    // page. The lock's cancelled request (main.js inertRequestVeto) commits
    // Chromium's own error page, so the explanation goes back; if the
    // explanation itself failed, the tab is left as it is, without a loop.
    if (tab.inert && isMainFrame) {
      if (!inertViewMayShow(String(validatedURL))) restoreInertPage();
      return;
    }
    if (noteWakeSuppressed(tab)) return;
    if (!isMainFrame || !validatedURL) return;
    // Default-off diagnostics: how each main-frame failure was handled and the
    // gate state at that moment. Observation only.
    const traceFailure = outcome => deps.navigationTrace?.record('did-fail-load', { webContentsId: wc.id, navEpoch: tab.navEpoch, private: tab.private,
      url: validatedURL, code: errorCode, outcome, gate: isStartupGateActive(tab) ? 'active' : 'inactive', queued: startupQueuedNavigations.has(wc.id) });
    if (!shouldPresentTabLoadFailure(wc, errorCode, validatedURL)) {
      // A refusal whose failure is ignored here can never match a later load.
      deps.gateRefusals?.settle(wc.id, validatedURL);
      traceFailure('not-presented');
      return;
    }
    if (isStartupGateActive(tab) && startupQueuedNavigations.has(wc.id) && /^https?:/i.test(validatedURL)) {
      deps.gateRefusals?.settle(wc.id, validatedURL);
      traceFailure('gate-suppressed');
      return;
    }
    // A navigation the gate refused, queued and replayed can report its own -20
    // after the replay began. That failure is the refusal's, not the replay's:
    // never show it as an error page. Matches only the replayed refusal of this
    // URL while no other navigation has started, once, unless a provider
    // blocked the replay itself (src/main/gate-refusals.js).
    if (deps.gateRefusals?.consumeLateFailure(wc.id, validatedURL, errorCode)) {
      traceFailure('gate-refused-late');
      return;
    }
    // An address from the address bar that doesn't answer HTTPS is tried once
    // over HTTP instead of showing an error page (typed-https-fallback.js).
    const httpFallback = httpFallbackFor(tab.typedHttpsFallback, { code: errorCode, url: validatedURL });
    tab.typedHttpsFallback = null;
    if (httpFallback) {
      tab.certificateError = null;
      traceFailure('http-fallback');
      queueTabNavigation(wc, {
        isCurrent: () => !tab.sleeping && liveContents(tab) === wc && windowRuntimes.runtimeForTab(id) === getOwner(),
        run: contents => contents.loadURL(httpFallback),
      });
      return;
    }
    traceFailure('error-page');
    const canContinue = !!tab.certificateError && certificateExceptions.isEligible({
      url: tab.certificateError.url,
      error: tab.certificateError.error,
      certificate: tab.certificateError.certificate,
      verifiedThisRun: certificateObserver.wasVerifiedThisRun(wc.session, tab.certificateError.url),
    });
    const q = tab.certificateError
      ? certificateErrorQuery(tab.certificateError, {
          url: validatedURL,
          code: errorCode,
          desc: errorDescription,
        }, { canContinue, t: deps.t })
      : new URLSearchParams({ url: validatedURL, code: String(errorCode), desc: errorDescription });
    // A load uBO's automatic recovery cancelled gets a one-time token, so
    // that page (and only that page) reloads once uBO is back.
    const outage = !tab.certificateError && errorCode === -20 ? deps.claimOutage?.(tab, wc, validatedURL) : null;
    if (outage) q.set('outage', outage);
    queueTabNavigation(wc, {
      isCurrent: () => !tab.sleeping && liveContents(tab) === wc && windowRuntimes.runtimeForTab(id) === getOwner(),
      run: contents => contents.loadURL(`blanc://error/?${q}`),
    });
  }));
  // Chromium remains authoritative. A local failure the user chose to
  // continue past (certificate spec §4.2) is allowed only on an exact
  // origin+fingerprint+error+validity match; everything else is rejected,
  // and subframe failures stay denied without replacing the visible page.
  //
  // Never call `callback` while this event is being emitted. Electron 45 emits
  // it here and then on `app`, both reading a URL the request owns, and an
  // answer frees the request before the second emit, which crashes the browser
  // on a failing subframe (#1424). Electron denies by default once both emits
  // finish, so a refusal leaves `callback` alone. An allow waits a macrotask:
  // Node drains microtasks and nextTicks between the two emits.
  wc.on('certificate-error', boundToTab((event, failedUrl, error, certificate, callback, isMainFrame) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    const sanitized = sanitizeCertificate(certificate);
    if (allowContinuedCertificate(certificateExceptions, wc, event, { url: failedUrl, error, certificate: sanitized }, callback)) {
      if (isMainFrame) tab.pendingCertificateException = { url: failedUrl, certificate: sanitized };
      return;
    }
    if (isMainFrame) {
      tab.certificateError = {
        url: failedUrl,
        error,
        certificate: sanitized,
      };
    }
  }));
  // A destroyed view's gate refusals can never fail late into another tab.
  const refusalContentsId = wc.id;
  wc.once('destroyed', () => deps.gateRefusals?.forget(refusalContentsId));
  // Adopted window.open children can die outside closeTab. A sleeping tab
  // deliberately destroys its own view, so it must not prune the tab record.
  wc.once('destroyed', boundToTab(() => {
    deps.readerForgotten?.(tab);
    if (tab.sleeping) return;
    closeTab(id);
  }));
  wc.on('render-process-gone', boundToTab((_e, details) => {
    deps.readerCrashed?.(tab);
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    // A dead renderer holds no tracks. Explicit rather than relying on the
    // error page's commit — that loadURL can itself fail (spec §3.2).
    clearTabCaptureState(tab);
    if (details.reason === 'clean-exit') return;
    recordRendererCrash('tab', details);
    // An inert tab recovers to its explanation page, never the crash page,
    // whose Retry would offer to load the page (document-policy.js).
    if (tab.inert) {
      restoreInertPage();
      return;
    }
    const q = new URLSearchParams({ url: tab.url, code: details.reason, desc: deps.t('error.crashed') });
    queueTabNavigation(wc, {
      isCurrent: () => !tab.sleeping && liveContents(tab) === wc && windowRuntimes.runtimeForTab(id) === getOwner(),
      run: contents => contents.loadURL(`blanc://error/?${q}`),
    });
  }));
  wc.on('will-prevent-unload', boundToTab((event) => {
    if (tab.sleeping || tab.view?.webContents !== wc || getOwner().resident) return;
    answerUnloadObjection(event, hasLiveWindow() ? getOwner().window : undefined);
  }));
  wc.on('found-in-page', boundToTab((_e, result) => {
    if (tab.sleeping || tab.view?.webContents !== wc) return;
    if (deps.isFindTarget?.(getOwner(), id) ?? id === getOwner().activeTabId) {
      getOwner().overlayView?.webContents.send('chrome:find-result', {
        activeMatchOrdinal: result.activeMatchOrdinal,
        matches: result.matches,
      });
    }
  }));

  /** Show a foreground tab this page opened: as the main page, or into
   * Glance when the reference opened it (foregroundOpenRole). setGlanceTab
   * re-checks ownership and liveness; a tab that closed or moved meanwhile
   * simply stays where it is. */
  const showOpenedTab = (newId, role) => {
    if (role !== 'glance') return setActiveTab(newId);
    Promise.resolve(deps.setGlanceTab?.(newId)).catch(() => {});
  };

  // target=_blank becomes an adopted managed tab; featureful new-window
  // requests (OAuth/SSO and payments) keep a real BrowserWindow so their
  // opener survives. Both paths preserve opener relationships.
  const applyWindowOpenPolicy = (targetWc) => {
    installExternalNavigationHandlers(targetWc, boundToTab(handOffToOs),
      (url, source, event) => deps.allowManagedExtensionNavigation?.(tab, targetWc, url, source, event) === true);
    targetWc.setWindowOpenHandler(boundToTab(({ url: targetUrl, disposition, referrer, postBody }) => {
      if (getOwner().resident) return { action: 'deny' };
      if (isForbiddenTopLevelUrl(targetUrl)) return { action: 'deny' };
      if (isUtilityUrl(targetUrl)) {
        if (targetWc.getURL().startsWith('blanc://')) openInternalPage(targetUrl);
        return { action: 'deny' };
      }
      if (/^blanc:/i.test(targetUrl) && !targetWc.getURL().startsWith('blanc://')) return { action: 'deny' };
      const source = targetWc.getURL();
      const managedExtension = /^chrome-extension:/i.test(targetUrl) && deps.allowManagedExtensionNavigation?.(tab, targetWc, targetUrl, source, { isMainFrame: true }) === true;
      if (!managedExtension && handOffToOs(targetUrl, { source })) return { action: 'deny' };
      // A link rule may send a link the person opened in a new tab to another
      // profile or Space (#1199). Popups ('new-window', opener intact), form
      // posts and anything a page opened on its own stay (routeInAppLink).
      if (!managedExtension && deps.routeInAppLink?.(tab, targetWc, targetUrl, disposition, { postBody })) return { action: 'deny' };
      // Blanc Player: another site's link goes to Blanc; a same-site new tab
      // loads in this window, which has no tabs; any other new-tab request
      // opens as a plain pop-up, never a second, hidden tab.
      const playerDecision = managedExtension ? 'allow' : deps.playerLinkRule?.(tab, targetWc, targetUrl, disposition);
      if (playerDecision === 'blanc' || playerDecision === 'same-window') return { action: 'deny' };
      if (disposition === 'new-window' || playerDecision === 'popup') {
        return {
          action: 'allow',
          outlivesOpener: true,
          overrideBrowserWindowOptions: {
            autoHideMenuBar: true,
            webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
          },
        };
      }
      return {
        action: 'allow',
        outlivesOpener: true,
        overrideBrowserWindowOptions: { webPreferences: { plugins: true } },
        createWindow: boundToTab((options) => {
          // Ctrl/Cmd-click and middle-click can defer WebContents creation.
          // Let createTab construct and load those tabs in the source profile's
          // normal/private session. Existing window.open children must instead
          // be adopted without a competing loadURL, preserving their opener.
          const childView = options.webContents
            ? new WebContentsView({ webContents: options.webContents })
            : null;
          // The child inherits the opener's privacy (createTab below).
          if (childView) primeTabLoadingBackground(childView, tab);
          // Read at open time: a foreground tab the reference opened becomes
          // the reference, leaving the main page and its focus untouched.
          const role = foregroundOpenRole(getOwner(), tab.id);
          // A discarded opener leaves this child's window.opener unusable.
          // Like a plain new tab, a link child opens ungrouped (CLAUDE.md →
          // Tab groups): it inherits the opener's privacy, not its group.
          const newId = createTab(targetUrl, {
            private: tab.private, view: childView, managedExtension,
            openerTabId: childView ? tab.id : null,
            // Chromium reads the disposition from the click's modifiers even
            // when the page's own script calls window.open, so a background
            // child is one the person asked for, not a hand-off: it keeps
            // its opener for Quiet Tabs but never holds a space switch.
            openedInBackground: disposition === 'background-tab',
            // Every page-opened child may carry its opener's HTML/CSP sandbox.
            // Electron applies it to the WebContents it built and tells Blanc
            // nothing about it, so the record is marked from birth and Blanc
            // never builds it a fresh view (document-policy.js).
            inheritsDocumentPolicy: true,
            httpReferrer: childView ? null : referrer,
          });
          if (disposition !== 'background-tab') setImmediate(() => showOpenedTab(newId, role));
          return liveContents(tabs.get(newId));
        }),
      };
    }));
    targetWc.on('did-create-window', boundToTab((childWindow, details) => {
      const childId = childWindow.webContents.id;
      const isManagedTab = [...tabs.values()].some((candidate) => liveContents(candidate)?.id === childId);
      if (!isManagedTab) {
        applyWindowOpenPolicy(childWindow.webContents);
        notePopupChild(tab.id, childWindow, targetWc.id, details?.url);
        const childWc = childWindow.webContents;
        const childWcId = childWc.id;
        // A pop-up (Proxmox's console window, say) shares its opener's
        // session, so it honors a Continue made in a tab for the same origin
        // and certificate, for its page and its WebSockets. It has no warning
        // page and never records a choice: anything else is left to
        // Electron's default deny.
        childWc.on('certificate-error', (event, failedUrl, error, certificate, callback) => {
          allowContinuedCertificate(certificateExceptions, childWc, event,
            { url: failedUrl, error, certificate: sanitizeCertificate(certificate) }, callback);
        });
        // Its page can object to being left (Proxmox's console does while
        // connected). Unanswered, Electron keeps the window open and its
        // close button does nothing (#1477), so it asks like a tab does.
        childWc.on('will-prevent-unload', (event) => {
          answerUnloadObjection(event, childWindow);
        });
        windowRuntimes.registerAuxiliaryContent(getOwner(), childWcId);
        // Alongside — not via — auxiliaryOwner: popup capture state must
        // survive detachWindow on macOS close/reopen (spec §3.3).
        registerPopupCaptureSurface(childWc);
        childWc.once('destroyed', bindWindowRuntime(getOwner, () => {
          windowRuntimes.unregisterAuxiliaryContent(childWcId);
        }));
      }
    }));
  };
  applyWindowOpenPolicy(wc);
  attachContextMenu(wc, {
    t: deps.t,
    readerAction: () => deps.readerAction?.(tab),
    extensionItems: (params) => deps.extensionContextItems?.(tab, params) ?? [],
    // On a blanc://error page, Reload retries the address that failed.
    reload: () => { if (!wc.isDestroyed()) reloadOrRetry(wc); },
    openBackgroundTab: boundToTab((targetUrl) => {
      if (handOffToOs(targetUrl)) return;
      if (isForbiddenTopLevelUrl(targetUrl)) return;
      if (deps.routeInAppLink?.(tab, null, targetUrl, 'background-tab', { fromMenu: true })) return;
      createTab(targetUrl, { private: tab.private });
    }),
    openTab: boundToTab((targetUrl) => {
      if (handOffToOs(targetUrl)) return;
      if (isForbiddenTopLevelUrl(targetUrl)) return;
      if (deps.routeInAppLink?.(tab, null, targetUrl, 'foreground-tab', { fromMenu: true })) return;
      const role = foregroundOpenRole(getOwner(), tab.id);
      showOpenedTab(createTab(targetUrl, { private: tab.private }), role);
    }),
    spaceItems: boundToTab((url, text) => deps.linkSpaceMenuItems?.(tab, url, text) ?? []),
    // Open Link in Glance: main owns the guards and the role change.
    openInGlance: boundToTab((targetUrl) => deps.openLinkInGlance?.(tab, targetUrl)),
    // Blanc Player: its own short menu (Open Link in Blanc, no new tabs).
    player: deps.playerContextMenu ?? null,
  }, () => {
    if (!gestureSettings().enabled) return true;
    if (Date.now() < suppressMenuUntil) return false;
    return !gesture.held;
  });

  const wired = [];
  for (const name of wc.eventNames()) {
    for (const handler of wc.listeners(name)) {
      if (!preWired.get(name)?.has(handler)) wired.push([name, handler]);
    }
  }
  wiredListeners.set(wc, wired);
}

module.exports = {
  createTabView,
  primeTabLoadingBackground,
  wireTabView,
  unwireTabView,
  initTabView,
  liveContents,
  liveViewContents,
  TAB_WEB_PREFERENCES,
  configureProfileSessions,
  getNormalBrowsingSession,
  getPrivateBrowsingSession,
  PRIVATE_PARTITION,
};
