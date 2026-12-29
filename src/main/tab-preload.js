// Least-privilege bridge for Blanc's internal pages. Each host receives only
// the capabilities used by that document; main independently binds every IPC
// call to the exact live WebContents and expected host.
const { contextBridge, ipcRenderer } = require('electron');
// Isolated-world invalidation only: no API is exposed to ordinary websites,
// and no DOM values, URLs, colors, or pixels cross this channel. Main chooses
// its own live foreground view and coalesces all requests before sampling.
// The internal hosts match SUNRISE_PAGES in page-tint-policy.js, which this
// sandboxed preload cannot require.
if (typeof process !== 'undefined' && process.isMainFrame && (/^https?:$/.test(window.location.protocol)
  || (window.location.protocol === 'blanc:' && ['newtab', 'mahjong', 'bookmarks'].includes(window.location.host)))) {
  let pending = null;
  let lastSignal = -Infinity;
  let observing = false;
  const atTop = (node) => {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    if (!element) return false;
    if (element === document.documentElement || element === document.body || document.head?.contains(element)) return true;
    const box = element.getBoundingClientRect();
    return box.top <= 32 && box.bottom >= 0 && box.width > 0;
  };
  const signal = () => {
    if (document.hidden || pending !== null) return;
    pending = setTimeout(() => {
      pending = null;
      if (document.hidden) return;
      lastSignal = performance.now();
      ipcRenderer.send('page-tint:changed');
    }, Math.max(0, 100 - (performance.now() - lastSignal)));
  };
  const observer = new MutationObserver((records) => {
    // Large framework batches still produce only one bounded notification.
    if (records.length > 20 || records.some(record => atTop(record.target))) signal();
  });
  const stop = () => {
    observer.disconnect(); observing = false;
    if (pending !== null) clearTimeout(pending);
    pending = null;
  };
  const start = () => {
    if (document.hidden || observing || !document.documentElement) return;
    observing = true;
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true, attributes: true,
      attributeFilter: ['class', 'style', 'data-wallpaper-phase'],
    });
    signal();
  };
  window.addEventListener('scroll', signal, { passive: true });
  window.addEventListener('resize', signal, { passive: true });
  for (const event of ['load', 'transitionrun', 'animationstart']) {
    document.addEventListener(event, event => { if (atTop(event.target)) signal(); }, true);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); else start(); });
  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', start);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
}


if (window.location.protocol === 'blanc:') {
  const host = window.location.host;
  const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);
  const surface = {
    close: () => invoke('pages:surface:close'),
    /** Tell main Escape should close an in-page consumer first (Settings pickers). */
    armEscape: (armed) => invoke('pages:surface:escape-arm', !!armed),
    onEscape: (callback) => {
      const listener = () => callback();
      ipcRenderer.on('pages:surface:escape', listener);
      return () => ipcRenderer.removeListener('pages:surface:escape', listener);
    },
  };
  // Start Page pins, for the Start Page and the Favorites page alike.
  const startPins = {
    list: () => invoke('pages:pins:list'),
    pin: (url, title) => invoke('pages:pins:pin', url, title),
    unpin: (url) => invoke('pages:pins:unpin', url),
    onChanged: (callback) => {
      ipcRenderer.on('pages:pins:changed', () => callback());
    },
  };
  let api = null;

  if (host === 'newtab') {
    api = {
      appVersion: () => invoke('pages:app-version'),
      bookmarks: {
        list: () => invoke('pages:bookmarks:list'),
        clearFavicon: (url) => invoke('pages:bookmarks:clear-favicon', url),
        browserSources: () => invoke('pages:bookmarks:browser-sources'),
        importBrowser: (id) => invoke('pages:bookmarks:import-browser', id),
        import: () => invoke('pages:bookmarks:import'),
      },
      pins: startPins,
      start: {
        data: () => invoke('pages:start:data'),
        topSites: (options) => invoke('pages:start:top-sites', options),
        focusGroup: (id) => invoke('pages:start:focus-group', id),
        openSpaces: () => invoke('pages:start:open-spaces'),
        setWidget: (name, on) => invoke('pages:start:set-widget', name, on),
        setShortcutCount: (count) => invoke('pages:start:set-shortcut-count', count),
        setWidgetPlace: (left, right) => invoke('pages:start:set-widget-place', left, right),
        setWidgetSize: (card, size) => invoke('pages:start:set-widget-size', card, size),
        reportBackdrop: (spec) => invoke('pages:start:backdrop', spec),
        onBackdropBand: (callback) => {
          ipcRenderer.on('pages:start:backdrop-band', (_event, band) => callback(band));
        },
        setDynamicWallpaper: (enabled) => invoke('pages:start:set-dynamic-wallpaper', enabled),
        wallpaper: () => invoke('pages:start:wallpaper'),
        setWallpaper: (source) => invoke('pages:start:set-wallpaper', source),
        setWallpaperWash: (wash) => invoke('pages:start:set-wallpaper-wash', wash),
        setWallpaperStyle: (style) => invoke('pages:start:set-wallpaper-style', style),
        setWallpaperColor: (preset) => invoke('pages:start:set-wallpaper-color', preset),
        setWallpaperFill: (fill) => invoke('pages:start:set-wallpaper-fill', fill),
        setWallpaperFollowSpace: (enabled) => invoke('pages:start:set-wallpaper-follow-space', enabled),
        setClock: (partial) => invoke('pages:start:set-clock', partial),
        chooseWallpaper: () => invoke('pages:start:choose-wallpaper'),
        removeWallpaper: () => invoke('pages:start:remove-wallpaper'),
        openMahjong: (background = false) => invoke('pages:start:open-mahjong', !!background),
        openIsland: (char) => invoke('pages:start:open-island', char),
        retryStartup: () => invoke('pages:start:startup-retry'),
        continueWithoutBlocking: () => invoke('pages:start:startup-continue'),
        recoverSession: (choice) => invoke('pages:start:recover-session', choice),
        completePrivacy: (choices) => invoke('pages:start:privacy-complete', choices),
        sharedQuestion: () => invoke('pages:start:shared-question'),
        sharedQuestionAnswer: (id, on) => invoke('pages:start:shared-question-answer', id, on),
        openSettings: (section) => invoke('pages:start:open-settings', section),
        dismissMigrationChecklist: () => invoke('pages:start:migration-checklist-dismiss'),
        dismissPatronCallout: () => invoke('pages:start:patron-callout-dismiss'),
        setBlancmailPromoMinimized: (minimized) => invoke('pages:start:blancmail-promo-minimize', minimized),
        dismissWhatsNew: () => invoke('pages:start:whats-new-dismiss'),
        onUtilitySheetVisibility: (callback) => {
          ipcRenderer.on('pages:start:utility-sheet-visibility', (_event, visible) => callback(visible === true));
        },
        defaultBrowser: () => invoke('pages:default-browser:get'),
        setDefaultBrowser: () => invoke('pages:default-browser:set'),
        onboardingSet: (partial) => invoke('pages:start:onboarding-set', partial),
        onStatus: (callback) => {
          ipcRenderer.on('pages:start:status', (_event, status) => callback(status));
        },
        onVisibility: (callback) => {
          ipcRenderer.on('pages:start:visibility', (_event, visible) => callback(visible));
        },
        onRemoteTabs: (callback) => {
          ipcRenderer.on('pages:start:remote-tabs', (_event, devices) => callback(devices));
        },
        openSent: (id) => invoke('pages:start:open-sent', id),
        dismissSent: (id) => invoke('pages:start:dismiss-sent', id),
        onSentItems: (callback) => {
          ipcRenderer.on('pages:start:sent-items', (_event, items) => callback(items));
        },
      },
    };
  } else if (host === 'mahjong') {
    api = {
      mahjong: { played: () => invoke('pages:mahjong:played') },
    };
  } else if (host === 'error') {
    // Argument-free by design: main resolves this tab's own certificate
    // failure and re-checks eligibility (certificate spec §4.4).
    api = {
      errorPage: {
        continueUnsafe: () => invoke('pages:error:continue-unsafe'),
        blockingRestartable: () => invoke('pages:error:blocking-restartable'),
        restartBlocking: () => invoke('pages:error:blocking-restart'),
      },
    };
  } else if (host === 'player-settings') {
    // Blanc Player's own Settings: only what Player keeps.
    api = {
      settings: {
        get: () => invoke('pages:settings:get'),
        set: (partial) => invoke('pages:settings:set', partial),
        language: (code, restart) => invoke('pages:settings:language', code, restart),
        checkForUpdates: () => invoke('pages:settings:check-for-updates'),
      },
      permissions: {
        list: () => invoke('pages:permissions:list'),
        remove: (key) => invoke('pages:permissions:remove', key),
      },
      playerSettings: {
        sites: () => invoke('pages:player-settings:sites'),
        clearSiteData: (site) => invoke('pages:player-settings:clear-site-data', site),
      },
    };
  } else if (host === 'player-home') {
    // Blanc Player's recent-sites window: the list, and nothing else.
    api = {
      playerHome: {
        list: () => invoke('pages:player-home:list'),
        open: (site) => invoke('pages:player-home:open', site),
        remove: (site) => invoke('pages:player-home:remove', site),
        openBlanc: () => invoke('pages:player-home:open-blanc'),
      },
    };
  } else if (host === 'tab-handoff') {
    api = {
      surface,
      tabHandoff: {
        get: () => invoke('pages:tab-handoff:get'),
        accept: (destination) => invoke('pages:tab-handoff:accept', destination),
        cancel: () => invoke('pages:tab-handoff:cancel'),
      },
    };
  } else if (host === 'bookmarks') {
    // Favorites is a page in a tab (no sheet surface). It redraws when
    // Favorites change anywhere else.
    api = {
      bookmarks: {
        capabilities: () => invoke('pages:bookmarks:capabilities'),
        list: () => invoke('pages:bookmarks:list'),
        remove: (id) => invoke('pages:bookmarks:remove', id),
        clearFavicon: (url) => invoke('pages:bookmarks:clear-favicon', url),
        import: () => invoke('pages:bookmarks:import'),
        export: () => invoke('pages:bookmarks:export'),
        browserSources: () => invoke('pages:bookmarks:browser-sources'),
        importBrowser: (id) => invoke('pages:bookmarks:import-browser', id),
        setFolder: (id, folder) => invoke('pages:bookmarks:set-folder', id, folder),
        renameFolder: (oldName, newName) => invoke('pages:bookmarks:rename-folder', oldName, newName),
        removeFolder: (name) => invoke('pages:bookmarks:remove-folder', name),
        // The Favorites manager (F63).
        tree: () => invoke('pages:bookmarks:tree'),
        createFolder: (parentPath, name) => invoke('pages:bookmarks:create-folder', parentPath, name),
        moveFolder: (path, newParentPath) => invoke('pages:bookmarks:move-folder', path, newParentPath),
        move: (ids, path) => invoke('pages:bookmarks:move', ids, path),
        reorder: (path, orderKeys) => invoke('pages:bookmarks:reorder', path, orderKeys),
        removeMany: (ids) => invoke('pages:bookmarks:remove-many', ids),
        edit: (id, changes) => invoke('pages:bookmarks:edit', id, changes),
        onChanged: (callback) => {
          ipcRenderer.on('pages:bookmarks:changed', () => callback());
        },
      },
      pins: startPins,
    };
  } else if (host === 'history') {
    api = {
      surface,
      history: {
        list: (opts) => invoke('pages:history:list', opts),
        remove: (url, visitedAt) => invoke('pages:history:remove', url, visitedAt),
        clear: () => invoke('pages:history:clear'),
      },
      archive: {
        list: (opts) => invoke('pages:archive:list', opts),
        restore: (id) => invoke('pages:archive:restore', id),
        forget: (id) => invoke('pages:archive:forget', id),
        clear: () => invoke('pages:archive:clear'),
      },
    };
  } else if (host === 'downloads') {
    api = {
      surface,
      downloads: {
        list: () => invoke('pages:downloads:list'),
        cancel: (id) => invoke('pages:downloads:cancel', id),
        resume: (id) => invoke('pages:downloads:resume', id),
        retry: (id) => invoke('pages:downloads:retry', id),
        open: (id) => invoke('pages:downloads:open', id),
        show: (id) => invoke('pages:downloads:show', id),
        clearFinished: () => invoke('pages:downloads:clear-finished'),
      },
    };
  } else if (host === 'shortcuts') {
    api = {
      surface,
      shortcuts: { list: () => invoke('pages:shortcuts:list') },
    };
  } else if (host === 'tab-import') {
    api = {
      surface,
      tabImport: {
        sources: () => invoke('pages:tab-import:sources'),
        openSource: (id, options) => invoke('pages:tab-import:open-source', id, options),
        setSelection: (sessionId, selection) =>
          invoke('pages:tab-import:set-selection', sessionId, selection),
        suggestSourceGroups: (sessionId) =>
          invoke('pages:tab-import:suggest-source-groups', sessionId),
        suggestEmbed: (sessionId) =>
          invoke('pages:tab-import:suggest-embed', sessionId),
        submitEmbeddings: (sessionId, generation, matrix) =>
          invoke('pages:tab-import:submit-embeddings', sessionId, generation, matrix),
        apply: (sessionId, request) =>
          invoke('pages:tab-import:apply', sessionId, request),
        cancel: (sessionId) => invoke('pages:tab-import:cancel', sessionId),
        arcDetect: () => invoke('pages:arc-import:detect'),
        arcRead: (source) => invoke('pages:arc-import:read', source),
        arcApply: (sessionId, request) => invoke('pages:arc-import:apply', sessionId, request),
        arcCancel: (sessionId) => invoke('pages:arc-import:cancel', sessionId),
      },
    };
  } else if (host === 'settings') {
    api = {
      surface,
      settings: {
        get: () => invoke('pages:settings:get'),
        blockingStatus: () => invoke('pages:blocking:status'),
        blockingRetry: () => invoke('pages:blocking:retry'),
        blockingOpen: (tool) => invoke('pages:blocking:open', tool),
        onBlockingStatus: (callback) => {
          ipcRenderer.on('pages:blocking:status', (_event, status) => callback(status));
        },
        checkForUpdates: () => invoke('pages:settings:check-for-updates'),
        drmStatus: () => invoke('pages:settings:drm-status'),
        drmRestart: () => invoke('pages:settings:drm-restart'),
        set: (partial) => invoke('pages:settings:set', partial),
        wallpaper: () => invoke('pages:start:wallpaper'),
        setWallpaper: (source) => invoke('pages:start:set-wallpaper', source),
        setWallpaperWash: (wash) => invoke('pages:start:set-wallpaper-wash', wash),
        setWallpaperStyle: (style) => invoke('pages:start:set-wallpaper-style', style),
        chooseWallpaper: () => invoke('pages:start:choose-wallpaper'),
        removeWallpaper: () => invoke('pages:start:remove-wallpaper'),
        language: (code, restart) => invoke('pages:settings:language', code, restart),
        linkTargets: () => invoke('pages:settings:link-targets'),
        setLinkRoutes: (routes) => invoke('pages:settings:link-routes:set', routes),
        downloadFolder: () => invoke('pages:settings:download-folder'),
        chooseDownloadFolder: () => invoke('pages:settings:download-folder:choose'),
        resetDownloadFolder: () => invoke('pages:settings:download-folder:reset'),
        onAppearance: (callback) => {
          ipcRenderer.on('pages:settings:appearance', (_event, status) => callback(status));
        },
        activateSupporter: (key) => invoke('pages:settings:supporter-activate', key),
        sharedSpacesAcknowledge: (id) => invoke('pages:settings:shared-spaces-acknowledge', id),
        sharedSpacesOpen: (id) => invoke('pages:settings:shared-spaces-open', id),
        sharedSpacesStatus: () => invoke('pages:settings:shared-spaces-status'),
        sharedSpacesPreview: (options) => invoke('pages:settings:shared-spaces-preview', options),
        sharedSpacesApply: (payload) => invoke('pages:settings:shared-spaces-apply', payload),
        syncGet: () => invoke('pages:settings:sync-get'),
        syncEnable: (payload) => invoke('pages:settings:sync-enable', payload),
        syncPreflight: (payload) => invoke('pages:settings:sync-preflight', payload),
        syncDisable: (opts) => invoke('pages:settings:sync-disable', opts),
        syncNow: () => invoke('pages:settings:sync-now'),
        syncTabsSet: (on) => invoke('pages:settings:sync-tabs-set', on),
        syncDeviceNameSet: (name) => invoke('pages:settings:sync-device-name-set', name),
        syncDevices: () => invoke('pages:settings:sync-devices'),
        syncPairBegin: () => invoke('pages:settings:sync-pair-begin'),
        syncPairCancel: () => invoke('pages:settings:sync-pair-cancel'),
        syncPairState: () => invoke('pages:settings:sync-pair-state'),
        syncJoinCode: (code) => invoke('pages:settings:sync-join-code', code),
        syncSwitchCode: (payload) => invoke('pages:settings:sync-switch-code', payload),
        syncRecoveryCodeCopy: () => invoke('pages:settings:sync-recovery-code-copy'),
        syncStartNew: () => invoke('pages:settings:sync-start-new'),
        syncRecoveryPromptDismiss: () => invoke('pages:settings:sync-recovery-prompt-dismiss'),
        syncPairWatch: (visible) => invoke('pages:settings:sync-pair-watch', visible),
        onSyncPairJoined: (callback) => {
          ipcRenderer.on('pages:settings:sync-pair-joined', (_event, device) => callback(device));
        },
        welcomeTour: () => invoke('pages:settings:welcome-tour'),
        onePasswordStatus: () => invoke('pages:settings:onepassword-status'),
        onePasswordVerify: (account) => invoke('pages:settings:onepassword-verify', account),
        openOnePasswordApp: () => invoke('pages:settings:open-onepassword-app'),
        trustReceipt: () => invoke('pages:settings:trust-receipt'),
        openTrustLink: (kind) => invoke('pages:settings:open-trust-link', kind),
      },
      profiles: {
        list: () => invoke('pages:profiles:list'),
        create: (name) => invoke('pages:profiles:create', name),
        open: (id) => invoke('pages:profiles:open', id),
        rename: (id, name) => invoke('pages:profiles:rename', id, name),
        remove: (id, confirmation) => invoke('pages:profiles:remove', id, confirmation),
      },
      permissions: {
        list: () => invoke('pages:permissions:list'),
        remove: (key) => invoke('pages:permissions:remove', key),
      },
      zoom: {
        list: () => invoke('pages:zoom:list'),
        remove: (site) => invoke('pages:zoom:remove', site),
        clear: () => invoke('pages:zoom:clear'),
      },
      defaultBrowser: {
        get: () => invoke('pages:default-browser:get'),
        set: () => invoke('pages:default-browser:set'),
      },
      clearBrowsingData: () => invoke('pages:clear-browsing-data'),
      resetInstallId: () => invoke('pages:telemetry:reset-install-id'),
      diagnostics: {
        status: () => invoke('pages:diagnostics:status'),
        export: () => invoke('pages:diagnostics:export'),
        clear: () => invoke('pages:diagnostics:clear'),
      },
    };
  }

  if (api) contextBridge.exposeInMainWorld('bowserPages', api);
}
