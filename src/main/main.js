const { app, BrowserWindow, View, WebContentsView, session, ipcMain, Menu, nativeTheme, nativeImage, dialog, shell, net, powerMonitor, webContents, clipboard, utilityProcess, systemPreferences, desktopCapturer, screen, globalShortcut } = require('electron');
// Playwright's loader forces --password-store=basic before loading this entry.
// Sync acceptance uses a real, unlocked CI keyring: select it before ready,
// after that loader, without relaxing safeStorage's plaintext-fallback guard.
if (!app.isPackaged && process.platform === 'linux' && process.env.BLANC_TEST === '1'
    && process.env.BLANC_TEST_SECURE_STORAGE === '1') {
  app.commandLine.removeSwitch('password-store');
  app.commandLine.appendSwitch('password-store', 'gnome-libsecret');
}
const { enforceLinuxSandbox } = require('./linux-sandbox-launch');
if (!enforceLinuxSandbox({ app, dialog, shell, clipboard })) return;
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const packageMetadata = require('../../package.json');
const drmSupport = require('./drm-support').createDrmSupport({
  app, session, BrowserWindow, metadata: packageMetadata,
  components: packageMetadata.blancRuntime === 'ecs' ? require('electron').components : undefined,
});
// A DRM build never loads local files, so their saved tabs are records only
// (kept even when the file is missing). Set before anything restores or saves.
require('./local-html-files').setLocalFilesRecordOnly(drmSupport.enabled);
const { installMacOSQuitVisibilityGate } = require('./macos-quit');
const {
  savesSessionEntry,
  shouldClearPersistedWindowState,
  windowCloseSessionEffect,
  windowStateName,
  windowStatePersistenceOptions,
} = require('./window-state-persistence');
const miniWindow = require('./mini-window');
const miniSwitch = require('./mini-switch');

// Electron's default uncaught-exception path raises a native modal dialog,
// which can leave the acceptance runner reporting green while app.close()
// waits behind an invisible main-process failure. Test runs record the exact
// stack in their throwaway profile instead; the parent harness turns any entry
// into a failed scenario. Production keeps Electron's ordinary crash handling.
if (process.env.BLANC_TEST === '1' && process.env.BLANC_TEST_UNCAUGHT_LOG) {
  process.on('uncaughtException', (error, origin) => {
    try {
      fs.appendFileSync(
        process.env.BLANC_TEST_UNCAUGHT_LOG,
        `${origin || 'uncaughtException'}\n${error?.stack || error}\n\n`,
        { encoding: 'utf8', mode: 0o600 }
      );
    } catch {}
    // Continuing after an uncaught main-process exception is unsafe. The
    // synchronous record above is the only cleanup this test process needs;
    // exit without Electron's modal error dialog so the harness can report it.
    process.exit(1);
  });
}

installMacOSQuitVisibilityGate({ app, BrowserWindow });
const {
  setupAdBlocker,
  installRequestCoordinator,
  attachAdBlockerToSession,
  setAdBlockEnabled,
  onRequestBlocked,
  coordinator: blockingCoordinator,
} = require('./adblock');
const { createBlockingProviders } = require('./blocking-providers');
const { ublockTool } = require('./ublock-tool-url');
const { createBlockingRecovery } = require('./blocking-recovery');
const { createAppRestarter } = require('./app-restart');
const { createMainI18n, testOverrides: i18nTestOverrides } = require('./i18n');
const I18N_LOCALES = require('./i18n-locales.json');
const { popupGeometry, validPopupSender, validPopupMessage, wirePopupDismissal } = require('./ublock-popup-host');
const { blockableHostname, resolveBlockAdsCommand } = require('./adblock-exceptions');
const { createReaderMode } = require('./reader-mode');
const { createDarkWebsitesService } = require('./dark-websites-service');
const { browserCommandDefinition, createBrowserCommandExecutor, installBrowserShortcuts, matchBrowserShortcut } = require('./browser-shortcuts');
const { inputMatchesAccelerator, menuAccelerator } = require('./menu-accelerators');
const { queueTabNavigation, reloadContents, reloadOrRetry, errorPageRetryTarget } = require('./tab-navigation');
const { typedHttpsFallback } = require('./typed-https-fallback');
const { outageReloadTarget } = require('./ublock-recovery');
const islandProximity = require('./island-proximity');
const {
  recordActivation,
  previousSurvivor,
  previousActiveSurvivor,
} = require('./tab-activation');
const tabSwitcherModule = require('./tab-switcher');
const { createLaunchSunrise } = require('./launch-sunrise');
const {
  shieldChipState, shieldPopoverModel, shieldProviderModel, connectionFor, committedUrlOf, activeConnection,
} = require('./shield-model');
const {
  sanitizeCertificate,
  createCertificateObserver,
  buildSiteInfo,
  certificateErrorQuery,
} = require('./site-security');
const { createCertificateExceptions } = require('./certificate-exceptions');
const { emptyEntryMarks } = require('./certificate-history');
const { webrtcPolicyFor, hostResolverOptionsFor } = require('./network-privacy');
const {
  mergeDisabledFeatures,
  captureDisabledFeatures,
  applyLinuxCaptureOzone,
} = require('./display-capture-flags');
const {
  installBadgeApiPolicy,
  startApplicationBadgeGuard,
} = require('./app-badge-policy');
const {
  WEBRTC_AUDIO_BUFFER_GET_CHANNEL,
  sendWebrtcAudioBufferMode,
} = require('./webrtc-audio-buffer');
const { createNativeMediaAccessGate } = require('./native-media-access');
const {
  chromeClientHintPlatform,
  chromeClientHintArchitecture,
  chromeClientHintBitness,
  chromeClientHintPlatformVersion,
} = require('./chrome-client-hints');
const { registerPagesScheme, setupPages } = require('./pages');
const {
  CHROME_PARTITION,
  CHROME_INDEX_URL,
  CHROME_OVERLAY_URL,
  CHROME_FLOAT_URL,
  CHROME_GLANCE_URL,
  CHROME_PERMISSION_URL,
  CHROME_FILL_STATUS_URL,
  CHROME_TOOLTIP_URL,
  CHROME_SPLIT_TAB_URL,
  CHROME_DISPLAY_CAPTURE_HELPER_URL,
  setupChromeProtocol,
} = require('./chrome-protocol');
const { tooltipRequest, tooltipBounds } = require('./tooltip-geometry');
const { evaluateAdmission, evaluateDocumentVisible, isVisiblePane } = require('./display-capture-admission');
const { parseDisplayMediaOptions } = require('./display-capture-constraints');
const { createBrokerRegistry } = require('./display-capture-state');
const { projectDisplayShares } = require('./display-capture-indicator');
const { createDisplayCapturePicker } = require('./display-capture-picker');
const { showOverlayView, hideOverlayView } = require('./overlay-view-lifecycle');
const { attachTabView, releaseTabView } = require('./tab-view-lifecycle');
const { filterSignaling, collectLocalAddresses } = require('./display-capture-ice');
const { captureRuntimeForPlatform } = require('./capture-platform');
const CAPTURE_RUNTIME = captureRuntimeForPlatform();
const {
  createHelperAuthority,
  createHelperSession,
  attachHelperWindow,
  installDisplayCaptureBroker,
} = require('./' + CAPTURE_RUNTIME.broker);
const { createLazyDisplayCaptureBroker } = require('./display-capture-lazy');
const {
  setupPermissionPolicy, setPermissionPrompter, setCaptureGrantObserver, setPermissionDecisionObserver,
  mediaQueryState, setHeldRequesterCheck, localNetworkPolicyFor, localNetworkQueryState,
  setLocalNetworkDecisionObserver,
} = require('./permissions');
// Every browsing session's permission policy, plus its Local Network Access
// gate in the request coordinator (spec 2026-11-17-local-network-access).
function installPermissionPolicy(targetSession, options) {
  setupPermissionPolicy(targetSession, options);
  blockingCoordinator.setLocalNetworkPolicy(targetSession, localNetworkPolicyFor(targetSession));
}
const nativeMediaAccess = createNativeMediaAccessGate({
  platform: process.platform,
  systemPreferences,
});
const nativeMediaPermissionOptions = {
  requestNativeMediaAccess: nativeMediaAccess.request,
  nativeMediaAccessState: nativeMediaAccess.state,
};
const { setupAutoUpdater, checkForUpdatesManually, isBlanc2Offered } = require('./updater');
const { createBlanc2Move } = require('./blanc-2-move');
const { createBlanc2Updater } = require('./blanc-2-updater');
const { createOfferReader } = require('./blanc-2-offer-reader');
const blanc2Linux = require('./blanc-2-linux');
const { cleanRelaunchEnvironment } = require('./drm-relaunch');
const { isIntelMac, shouldShow: shouldShowIntelNotice, showIntelNotice } = require('./intel-notice');
const {
  sendLaunchPing,
  sendMahjongPlay,
  sendDayOneSignal,
  installMeta,
  markDayOneSent,
  productUsageAllowed,
} = require('./telemetry');
const { createDayOneSignals } = require('./day-one-signals');
const {
  canSetDefaultBrowser,
  createDefaultBrowserStatus,
  requestDefaultBrowser,
} = require('./default-browser-status');
const { shouldRemindDefaultBrowser, REMINDER_DELAY_MS } = require('./default-browser-reminder');
const { execFileSync, spawn } = require('node:child_process');
const diagnostics = require('./diagnostics');
const sync = require('./sync');
const sharedSpaceState = require('./shared-spaces');
const sharedSpaceModel = require('./shared-spaces-model');
const { createRuntimeSync } = require('./shared-spaces-runtime');
const tabsync = require('./tabsync');
const tabicons = require('./tabicons');
const iconRaster = require('./icon-raster');
const { releaseHiddenWindowsOnLastClose } = require('./last-window-close');
const { sanitizeFavicon, sanitizeIconBytes } = require('./favicon-sanitizer');
const { readIconBytes } = require('./favicon-network');
const {
  resolvedFavicon,
  shouldClearFaviconOnNavigate,
  updateFaviconAfterDomReady,
} = require('./favicon-policy');
const { effectiveTabMuted, shownMuted, revealTabAudio } = require('./tab-audio');
const { hostOf, siteMuteKey, createSiteMutes } = require('./site-mute');
// Mute Site: hosts muted until Blanc quits (tab menu additions spec §4).
const siteMutes = createSiteMutes();
const { shouldSamplePageTint, isPageTintSignal } = require('./page-tint-policy');
const { createPageTintController } = require('./page-tint-controller');
const { validFavicon } = require('./bookmark-validate');
const { resolveDownloadFolder, normalizeDownloadFolder } = require('./download-folder');
const {
  setupDownloads,
  setDownloadRequesterCheck,
  setDownloadActivityObserver,
  setDownloadSavePolicy,
  downloadsActivity,
  acknowledgeDownloads,
  discardProfileDownloads,
  listDownloads,
  showDownloadInFolder,
} = require('./downloads');
const { attachAddressMenu } = require('./address-menu');
const { installDockMenu } = require('./dock-menu');
const { createDockReopenLifecycle } = require('./dock-reopen');
/** Handle from installDockMenu ({ update }); null until app-ready (macOS). */
let dockMenuHandle = null;
const { buildTabContextMenu, pinLabelKey, closableTabIds, closableBeside, pickSurvivorTabId, isCopyable } = require('./tab-context-menu-model');
const { cleanLinkForCopy } = require('./clean-link');
const { attachChromeMenu, attachRowMenu, toElectronTemplate: tabMenuTemplate } = require('./tab-context-menu');
const { attachWorkspaceRowMenu } = require('./workspace-context-menu');
const settings = require('./settings');
const wallpaper = require('./wallpaper');
const { effectiveSource } = require('./wallpaper-model');
const { colorWallpaper } = require('./start-page-paint');
const { pageWidgets } = require('./start-widgets');
const { normalizeBackdrop, backdropBand, backdropPayload, stripImages } = require('./start-backdrop');
const { clockStyleFromSettings } = require('./start-clock-style');
const SpaceIdentity = require('../renderer/space-identity');
// Bangs: the pure grammar and the generated catalog the Island shares with
// main, and main's resolver over the settings (spec
// docs/superpowers/specs/2026-10-16-bangs-design.md).
const Bangs = require('../renderer/pages/bangs');
const bangsCatalog = require('../renderer/pages/bangs-catalog');
const { createBangResolver } = require('./bang-resolution');
const bangResolver = createBangResolver({ settings, catalog: bangsCatalog, Bangs });
const { createBangIcons } = require('./bang-icons');
const bangIconsPolicy = require('./bang-icons-policy');
/** The chrome documents' view of the bang settings (chrome:bangs and the
 * bangs:changed push share this one literal so the bridge check can read it). */
function bangsState() {
  const state = bangResolver.state();
  return { enabled: state.enabled, custom: state.custom, recent: state.recent };
}
const patron = require('./patron');
const bookmarks = require('./bookmarks');
const favoritesLayout = require('./favorites-layout');
const { mayWriteFavoriteFavicon } = require('./bookmark-data');
const history = require('./history');
const archive = require('./archive');
const { siteKey: topSiteKey } = require('./top-sites');
const startPagePins = require('./start-page-pins');
const { JsonStore, discardProfileStoreEntries, enableTempSweep } = require('./store');
const { persistableUrl, persistableEntries, sessionTabMeta, metaAfterHistoryClear } = require('./session-snapshot');
const { runSpaceMove, appendTabToCapture, emptiedCapture } = require('./space-move');
const documentPolicy = require('./document-policy');
const { pinnedHomeFor, applyPinnedHomes } = require('./pinned-home');
const { normalizeTabName, displayTitle, resolveTabRename } = require('./tab-name');
const { blockingPages } = require('./space-switch-guard');
const {
  PRIMARY_WINDOW_ID,
  loadWorkspace,
  buildSaveShape,
  removeProfileWorkspaces,
} = require('./session-workspace');
const {
  RECOVERY_WINDOW_ID,
  freshRecoveryWindow,
  recoveryHostWindow,
  summarizeRecoveryWindows,
  validRecoveryChoice,
} = require('./session-recovery');
const { DEFAULT_PROFILE_ID } = require('./local-profile-model');
const {
  migrationChecklistState,
  migrationChecklistForTab,
  spaceTaskIntroduction,
  defaultTaskIntroduction,
  iphoneTaskIntroduction,
} = require('./migration-checklist');
const { patronCalloutSnoozedUntil } = require('./patron-callout');
const { whatsNewOnLaunch, whatsNewState, whatsNewCheckDue, whatsNewAfterCheck, whatsNewPageUrl } = require('./whats-new');
const { checkWhatsNewPage } = require('./whats-new-check');
const localProfiles = require('./local-profiles');
const profileDeletions = require('./profile-deletions');
const {
  withLocalProfile,
  activeLocalProfileId,
  setFocusedLocalProfile,
} = require('./local-profile-context');
const { filterRestoredSession, restoreTargetId, restoredLastViewedAt } = require('./session-restore');
const { KNOWN_PAGES, UTILITY_PAGES, isUtilityUrl } = require('./utility-pages');
const siteZoom = require('./site-zoom');
const { createTabZoom } = require('./tab-zoom');
const {
  MAX_TAB_IMPORT_ENVELOPE_BYTES,
  MAX_TAB_IMPORT_TABS,
  TAB_IMPORT_RELAY_ORIGIN,
  decryptTabHandoffEnvelope,
  parseTabImportUrl,
  readBoundedResponseBytes,
  sanitizeTabHandoff,
  tabImportClaimUrl,
  tabImportUrlsFromArgv,
} = require('./tab-import-handoff');
const { bananifyServiceAllowed } = require('./bananify-services');
const { registerWindowsTabImportProtocol } = require('./tab-import-protocol');
const {
  sleepCandidates,
  singleFlight,
  mayDiscardRenderer,
  trimSnapshot,
  TAB_SLEEP_DELAY_MS,
  MAX_SLEEP_SNAPSHOTS,
} = require('./tab-sleep');
const { TAB_ARCHIVE_DELAY_MS, ARCHIVE_GRACE_MS, archiveCandidates, buildArchiveEntry } = require('./tab-archive');
const { findReusableNewTab, NEW_TAB_URL, PRIVATE_NEW_TAB_URL } = require('./new-tab-reuse');
const adblockStats = require('./adblock-stats');
const {
  createCaptureRecord, applyGrant, applySettlement, applyFrameReport,
  projection: captureProjection, clearRecord: clearCaptureRecord,
} = require('./capture-state');
const { hasExclusiveRenderer, hasBeforeUnloadListener, terminateRenderer } = require('./renderer-discard');
const {
  createTabView,
  primeTabLoadingBackground,
  wireTabView,
  unwireTabView,
  initTabView,
  liveContents,
  liveViewContents,
  TAB_WEB_PREFERENCES,
  configureProfileSessions,
  getPrivateBrowsingSession,
} = require('./tab-view');
const { createProfileSessionRegistry } = require('./profile-sessions');
const { setupWebAuthn } = require('./webauthn');
const { classifyExternalNavigation, createExternalHandoff } = require('./external-protocols');
const { isTrustedSender } = require('./ipc-trust');
const {
  appIconCatalogEnabled,
  createDockIconApplier,
  setWindowsAppUserModelId,
  windowsDevelopmentIconPath,
} = require('./app-icon');
const { FLAVOR, shouldMigrateBowserData, isPlayer } = require('./flavor');
// What exists in Blanc Player; in Blanc every check allows everything
// (spec 2026-11-30-blanc-player-reduced-role).
const playerSurface = require('./player-surface');
const playerSites = require('./player-sites');
const playerWindows = require('./player-windows');
const playerRecentSites = require('./player-recent-sites');
const blancApp = require('./blanc-app');
const { createSearchSuggestionService } = require('./search-suggestions');
const { createAdblockStartupController } = require('./adblock-startup');
const {
  normalizeTabLayout,
  normalizeVerticalTabsWidth,
  calculateChromeLayout,
  calculateShieldBounds,
  calculateSpacesBounds,
  calculateCaptureBounds,
} = require('./chrome-layout');
const { cardGeometry, fractionsToFrame, CARD_PAGE_RADIUS: GLANCE_PAGE_RADIUS } = require('./glance-card');
const { onScreenFocusedContents } = require('./focused-contents');
const { createGlanceCardController } = require('./glance-card-controller');
const {
  visiblePaneIds,
  isVisiblePaneId,
  livePaneId,
  commandTargetTab,
  focusedPane,
  glanceLayoutPayload,
  foregroundOpenRole,
} = require('./glance-focus');
const { moveTab: resolveTabMove, reorderItems } = require('./tab-order');
const { CLOSED_SECTION_ID, clampClosedSlot, reconcileClosedSlot } = require('./closed-slot');
const { sectionsOf, normalizeOrder, itemsOf, layoutItems, legacyOrder, placeInGroup, numberedTabIds } = require('../renderer/tab-sections');
const { createSplit, splitForTab, normalizeSplitOrder, removeFromSplit: splitWithout, placeAfterSplit, splitEligible, splitPinned, captureSplits, restoreSplits } = require('./split-model');
const {
  computeSplitLayout, splitLayoutPayload, layoutForDivider, defaultSplitLayout,
  cornerTabBounds, cornerTabHit, cornerTabSite, PANE_RADIUS, PANE_BORDER,
} = require('./split-layout');
const { normalizeGroupName, sameGroupName, recaseSessionData } = require('./group-name-case');
const { sanitizeGroupColor, groupRecord } = require('./group-color');
const { deviceNamesEqual } = require('./device-names');
const { attachDeviceHeaderMenu } = require('./device-context-menu');
const { planTabEdits, runPerTab } = require('./tabs-batch');
const { emptySelection, selectionState, pruneSelection, selectTabs, selectionRows } = require('./tab-selection');
const { canOpenLinkInSpace, linkTitle, openLinkInSpace: openLinkInSpaceWith } = require('./space-open-link');
const { openLinkInGlance: openLinkInGlanceWith } = require('./glance-open-link');
const { acceptOverlayDragState, resetOverlayDragState, overlayDragActive } = require('./overlay-drag-state');
const { HOVER_OPEN_DWELL_MS, initialHoverState, pointInRect, hoverStep } = require('./island-hover-open');
const islandAutoHideModule = require('./island-autohide');
const { stripHeightFor, scaleForIslandSize } = require('./island-size');
const {
  installPlatformMainMenuShortcut,
  menuLabelText,
  popupPlatformMainMenu,
} = require('./platform-main-menu');
const { showAboutPanel } = require('./about-panel');
const { inviteFriend } = require('./invite-friend');
const { xdgOpen } = require('./xdg-open');
const { localHtmlPathsFromArgv, webUrlsFromArgv } = require('./startup-urls');
const { bringExternalWindowToFront, externalWindowRuntime } = require('./window-activation');
const { createExternalUrlHandoff } = require('./external-url-handoff');
const {
  matchLinkRoute, linkRoutesWithoutProfile, resolveRoutedRuntime, inAppRouteDestination,
  siteLinkRouteState, siteRouteSwitchModel, setSiteLinkRoute, removeSiteLinkRoute,
} = require('./link-routes');
const { isForbiddenTopLevelUrl } = require('./top-level-url-policy');
const { createSwipeGate, readSwipePreferences, swipeNavigationAction } = require('./swipe-navigation');
const { isSupportedLocalHtmlUrl, restorableLocalHtmlUrl } = require('./local-html-files');
const { localHtmlRefusalMessage, refusalReason } = require('./local-html-refusal');
const { localFileTabPlan, keepsLocalFile, isInertRecord, recordTitle } = require('./inert-local-file');
const { createTabImportSessionStore, SESSION_TTL_MS } = require('./tab-import-session');
const {
  sanitizeCandidateInput,
  proposeFromSourceGroups,
  proposeFromFolders,
  proposeFromEmbeddings,
  validateProposal,
} = require('./tab-import-organizer');
const { planTabImportApply } = require('./tab-import-apply');
const {
  computeBatchInsertAt,
  reorderTabOrderForBatch,
  resolveBatchGroupId,
} = require('./tab-import-batch');
const { createOnePasswordClient } = require('./onepassword-client');
const {
  isOnePasswordAvailable,
  isOnePasswordDeviceSupported,
  matchesOnePasswordShortcut,
  onePasswordAccelerator,
} = require('./onepassword-availability');
const { findOnePasswordApp, openOnePasswordApp } = require('./onepassword-app');
const { createCredentialFillController } = require('./credential-fill-controller');
const { createFillStatusSurface } = require('./fill-status-surface');
const { pickerAnchorPoint, parseWebUrl: parseOnePasswordWebUrl, FILL_WORLD_ID } = require('./onepassword-policy');
const { buildHintProbeScript, configTransition, createFillHintScheduler } = require('./fill-hint');
const { FILL_KINDS, MODES: FILL_MODES } = require('./fill-status-kinds');
const { fillCopy } = require('../renderer/fill-status-copy');
const {
  holdEligibility, mayParkTabView, sanitizeSnapshot, buildTabEntry, buildGroupEntry, buildSplitEntry, buildBatchEntry,
  expireHolds, expireEntries, projectEntries, CLOSED_GRACE_MS, CLOSED_ENTRY_TTL_MS,
  MAX_CLOSED_ENTRIES,
} = require('./closed-tabs');
// The profile-scoped Named Workspaces store and its pure decision model
// (single-window binding, resolveOpen). See the "Named Workspaces" section
// below (near closeGroup) for the capture/apply/switch seams that use them.
const namedWorkspaces = require('./workspaces');
const { readArcSidebarFile, readDetectedArcSidebar, detectArcSidebar } = require('./arc-import-source');
const { createArcImportService } = require('./arc-import');
const { createWorkspaceController } = require('./workspace-controller');
const { otherProfileSpaces } = require('./spaces-across-profiles');
const { transferSession, roomPlan, releaseOverCap, undoRebindTarget } = require('./workspace-residency');
const { scratchSwitchGuardResult, MAX_WORKSPACES } = require('./workspaces-model');

// The SDK never loads in main. Only macOS, Windows and Linux create the lazy
// client; any other platform cannot fork a credential broker. The broker
// utility process (macOS's Plugin helper) starts only after an explicit Fill
// command reaches the controller below.
const ONE_PASSWORD_AVAILABLE = isOnePasswordAvailable();
// Windows on Arm runs x64 Blanc translated, where 1Password's Arm64 SDK
// library can't load: fill, Verify and Settings say so instead of trying.
const ONE_PASSWORD_DEVICE_SUPPORTED = isOnePasswordDeviceSupported({
  runningUnderARM64Translation: app.runningUnderARM64Translation,
});
const onePasswordBroker = ONE_PASSWORD_AVAILABLE
  ? createOnePasswordClient({ utilityProcess, deviceSupported: ONE_PASSWORD_DEVICE_SUPPORTED })
  : null;

const newTabUrl = () => settings.getSettings().homePage || NEW_TAB_URL;
const certificateObserver = createCertificateObserver();
// Session-only "continue anyway" choices for local certificate failures
// (certificate spec §4.1). Eviction closes the session's pooled connections
// so a connection cannot outlive its exception.
const certificateExceptions = createCertificateExceptions({
  onEvict: (browsingSession) => { browsingSession.closeAllConnections?.()?.catch?.(() => {}); },
});
// Exact, unpackaged-only gate for the Electron acceptance harness. A stray
// BLANC_TEST=0/false in a real launch must not weaken normal chrome behavior.
const acceptanceTestMode = !app.isPackaged && process.env.BLANC_TEST === '1';
/** Acceptance only: act as Windows or Linux on another platform, in main and
 * in the chrome renderers (passed to them as --blanc-test-platform), so the
 * floating Island's window controls can be tested on any machine. */
const testPlatform = acceptanceTestMode && ['win32', 'linux'].includes(process.env.BLANC_TEST_PLATFORM)
  ? process.env.BLANC_TEST_PLATFORM : null;
/** Main-menu requests recorded instead of shown while the platform is faked. */
const testMainMenuRequests = [];

/** The platform the chrome is drawn for: the real one outside acceptance. */
function chromePlatform() {
  return testPlatform ?? process.platform;
}

/** webPreferences for the documents that draw the strip. */
function stripWebPreferences() {
  return testPlatform ? { additionalArguments: [`--blanc-test-platform=${testPlatform}`] } : {};
}

// Site icons on the ⌘L panel's bang rows: icons saved from visits first,
// then copies kept from Blanc's icon server, then that server on demand.
// Device-level like recent bangs, cleared with them, never synced. Design:
// docs/superpowers/specs/2026-10-17-bang-icons-in-app-design.md.
const bangIcons = createBangIcons({
  store: new JsonStore('bang-icons', { records: [] }),
  readIconBytes,
  sanitizeIconBytes,
  catalogHosts: bangIconsPolicy.catalogHostSet(bangsCatalog),
});
// The acceptance harness runs offline; scenarios stub the server through the
// test hook instead.
if (acceptanceTestMode) bangIcons.setFetcherForTest(async () => null);
// Every host whose icon an overlay was given since the last history clear,
// so a clear can withdraw them from the overlays' memory too.
const bangIconHostsShown = new Set();
function broadcastBangIcon(host, icon) {
  forEachWindowRuntime((runtime) => {
    if (runtime.overlayView && !runtime.overlayView.webContents.isDestroyed()) {
      runtime.overlayView.webContents.send('bang-icons:changed', { host, icon });
    }
  }, { liveOnly: true });
}
bangIcons.onChange((host, icon) => {
  if (icon) bangIconHostsShown.add(host);
  broadcastBangIcon(host, icon);
});
// Interface language: resolved once at whenReady (first statement) and frozen
// for this process; a change applies on relaunch through changeUiLanguage().
// Resolution only returns registry codes, so the dynamic paths are bounded.
const mainI18n = createMainI18n({
  locales: I18N_LOCALES,
  settings,
  getPreferredSystemLanguages: () => app.getPreferredSystemLanguages(),
  getSystemLocale: () => app.getSystemLocale(),
  restartApp: () => restartApp(),
  overrides: i18nTestOverrides({ isPackaged: app.isPackaged, env: process.env }),
  strict: acceptanceTestMode,
  loadStrings: (code) => require(`../renderer/pages/strings.${code}.js`),
  loadStringsSource: (code) => fs.readFileSync(path.join(__dirname, `../renderer/pages/strings.${code}.js`), 'utf8'),
});
const ublockTestMode = acceptanceTestMode && process.env.BLANC_UBLOCK_TEST === '1';
if (acceptanceTestMode) require('../../scripts/preflight-electron-runtime').verifyElectronRuntime({
  root: app.getAppPath(), runningVersion: process.versions.electron,
});
// Test-only: the most recent forced fill decision's resolution, so the
// acceptance keyboard scenarios can assert WHICH verb a real keypress
// produced. Written solely by showFillStatusForTest's continuation.
let testFillStatusOutcome = null;

const { AsyncLocalStorage } = require('node:async_hooks');
const windowRuntimes = require('./window-runtime-registry');
const { isValidPrefillChar } = require('./island-typing');

// The owning window-runtime for the current async execution — set by
// bindWindowRuntime at every event registration and sanctioned root, carried
// through timers and late callbacks by AsyncLocalStorage.
const windowRuntimeContext = new AsyncLocalStorage();

/** The primary runtime survives a macOS dock close. Secondary runtimes are
 * discarded when their native window closes. */
let primaryRuntime = null;
let focusedRuntime = null;
let profileSessionRegistry = null;
let blockingProviders = null;
let adblockStartupState = { phase: 'idle', attempt: 0, error: null };
let adblockStartupController = null;
const ublockAuxiliaryTabs = new Map();
const ublockPopups = new Map();
function closeUblockPopup(runtimeId, { restoreFocus = false } = {}) {
  const popup = ublockPopups.get(runtimeId);
  if (!popup) return;
  ublockPopups.delete(runtimeId);
  popup.dismissal?.dispose();
  popup.runtime.window?.removeListener('closed', popup.onClosed);
  popup.runtime.window?.removeListener('resize', popup.onResize);
  if (!popup.runtime.window?.isDestroyed()) popup.runtime.window?.contentView.removeChildView(popup.view);
  popup.view.webContents?.close();
  if (popup.runtime.window && !popup.runtime.window.isDestroyed()) {
    const mode = popup.runtime.overlayMode;
    const restore = restoreFocus && !mode;
    if (restore) popup.runtime.window.webContents.focus();
    stripSurfaces(popup.runtime).send('chrome:island-state', {
      mode, trigger: mode === 'shield' ? popup.runtime.shieldTrigger : null,
      restoreTrigger: restore ? 'shield' : null,
    });
  }
}
function watchUblockPopupOutsideContents(tab) {
  const popup = ublockPopups.get(tab.runtimeId);
  const wc = liveContents(tab);
  if (!popup || !wc) return;
  popup.dismissal.watch(wc, () => tabs.get(tab.id) === tab
    && tab.runtimeId === popup.runtime.id && liveContents(tab) === wc);
}
function restorableUblockTool(url, profileId = rt().profileId) {
  const provider = blockingProviders?.forTab({ private: false, profileId });
  return provider?.status().phase === 'ready' && !!ublockTool(url, provider.extensionId);
}
function openUblockTool(tool, requestedUrl = null) {
  if (!['dashboard', 'logger'].includes(tool)) return false;
  const provider = blockingProviders?.forTab({ private: false, profileId: rt().profileId });
  if (!provider?.extensionId || provider.status().phase !== 'ready') return false;
  const page = tool === 'logger' ? 'logger-ui.html' : 'dashboard.html';
  let targetUrl = null;
  if (requestedUrl !== null) {
    if (ublockTool(requestedUrl, provider.extensionId) !== tool) return false;
    const parsed = new URL(requestedUrl);
    if (tool === 'logger') parsed.searchParams.delete('popup');
    targetUrl = parsed.href;
  }
  const existing = [...tabs.values()].find(tab => !tab.private && tab.profileId === rt().profileId && ublockTool(tab.url, provider.extensionId) === tool);
  if (existing) {
    const owner = windowRuntimes.runtimeForTab(existing.id);
    if (owner) {
      withWindowRuntime(owner, () => {
        createMainWindow(owner, { ensureStartTab: false });
        if (targetUrl && existing.asleep) wakeTab(existing.id, { navigateTo: targetUrl }).catch(() => {});
        else if (targetUrl && liveContents(existing)?.getURL() !== targetUrl) liveContents(existing)?.loadURL(targetUrl).catch(() => {});
        setActiveTab(existing.id);
        owner.window?.show(); owner.window?.focus();
      });
      return true;
    }
  }
  const id = createTab(targetUrl || `chrome-extension://${provider.extensionId}/${page}`, { managedExtension: true });
  if (!id) return false;
  setActiveTab(id);
  return true;
}
function layoutUblockPopup(popup) {
  if (!popup.runtime.window || popup.runtime.window.isDestroyed() || !popup.view.webContents || popup.view.webContents.isDestroyed()) return;
  const { bounds, state } = popupGeometry(popup.runtime, popup.anchor, popup.naturalHeight);
  popup.view.setBounds(bounds);
  popup.view.webContents.send('ublock:popup-state', state);
}
ipcMain.on('ublock:popup', (event, message) => {
  if (!validPopupMessage(message)) return;
  const popup = [...ublockPopups.values()].find(item => item.view.webContents === event.sender);
  if (!popup || !validPopupSender(event, popup, profileSessionRegistry.normal(popup.runtime.profileId))) return;
  if (message.action === 'layout') {
    popup.naturalHeight = message.height; layoutUblockPopup(popup); return;
  }
  const { runtime, anchor, tabId } = popup;
  closeUblockPopup(runtime.id, { restoreFocus: message.action === 'close' });
  if (message.action === 'back') withWindowRuntime(runtime, () => {
    const tab = tabs.get(tabId);
    if (!tab || tab.private || !activeShieldPopover()) return;
    setShieldAnchor(anchor); runtime.shieldTrigger = 'shield';
    broadcastTabs(); showOverlay('shield');
  });
});
async function openUblockPopup(anchor) {
  const runtime = rt();
  if (ublockPopups.has(runtime.id)) { closeUblockPopup(runtime.id); return; }
  const tab = tabs.get(runtime.activeTabId);
  const provider = blockingProviders?.forTab(tab);
  if (!provider?.extensionId || provider.status().phase !== 'ready') { openInternalPage('blanc://settings/'); return; }
  const generation = runtime.surfaceGeneration;
  if (tab.asleep) await wakeTab(tab.id);
  if (runtime.surfaceGeneration !== generation || runtime.activeTabId !== tab.id
      || runtime.window?.isDestroyed() || !liveContents(tab)) return;
  provider.refresh();
  const tabId = provider.registry.idForTab(tab);
  const view = new WebContentsView({ webPreferences: {
    session: profileSessionRegistry.normal(runtime.profileId),
    preload: path.join(__dirname, 'ublock-popup-preload.js'),
    sandbox: true, contextIsolation: true, nodeIntegration: false,
  } });
  const wc = view.webContents;
  view.setBackgroundColor('#00000000');
  const popup = { runtime, tabId: tab.id, view, anchor: anchor || {}, naturalHeight: 490,
    url: `chrome-extension://${provider.extensionId}/popup-fenix.html?tabId=${tabId}` };
  popup.onResize = () => layoutUblockPopup(popup);
  popup.onClosed = () => closeUblockPopup(runtime.id);
  ublockPopups.set(runtime.id, popup);
  layoutUblockPopup(popup);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('will-navigate', event => event.preventDefault());
  wc.on('before-input-event', (event, input) => {
    if (input.key === 'Escape') { event.preventDefault(); closeUblockPopup(runtime.id, { restoreFocus: true }); }
  });
  popup.dismissal = wirePopupDismissal({
    window: runtime.window,
    outsideContents: [
      runtime.window.webContents,
      runtime.overlayView?.webContents,
      ...FLOAT_ROLES.map((role) => liveFloatRecord(runtime, role)?.view.webContents),
    ].filter(Boolean),
    dismiss: () => { if (ublockPopups.get(runtime.id) === popup) closeUblockPopup(runtime.id); },
  });
  for (const item of tabs.values()) if (item.runtimeId === runtime.id) watchUblockPopupOutsideContents(item);
  runtime.window.once('closed', popup.onClosed);
  runtime.window.on('resize', popup.onResize);
  runtime.window.contentView.addChildView(view);
  try {
    await wc.loadURL(popup.url);
    if (ublockPopups.get(runtime.id) !== popup) return;
    if (runtime.surfaceGeneration !== generation || runtime.activeTabId !== tab.id
        || runtime.window?.isDestroyed() || wc.isDestroyed()) {
      closeUblockPopup(runtime.id);
      return;
    }
    stripSurfaces(runtime).send('chrome:island-state', { mode: 'shield', trigger: 'shield' });
    popup.ready = true;
    wc.focus();
  }
  catch {
    if (ublockPopups.get(runtime.id) === popup) closeUblockPopup(runtime.id);
  }
}
let installProfileSessionPolicies = () => {};

/** Wrap a callback so it (and everything it schedules) resolves to `runtime`. */
function bindWindowRuntime(runtime, fn) {
  return (...args) => {
    const current = typeof runtime === 'function' ? runtime() : runtime;
    return withLocalProfile(current?.profileId ?? DEFAULT_PROFILE_ID,
      () => windowRuntimeContext.run(current, () => fn(...args)));
  };
}

/** The runtime owning the current execution. Native and IPC entry points bind
 * their owner explicitly; the focused fallback is only for legacy production
 * roots that cannot identify a sender. Acceptance stays strict. */
function currentRuntime() {
  const bound = windowRuntimeContext.getStore();
  if (bound) return bound;
  if (acceptanceTestMode) {
    throw new Error('currentRuntime() outside any bindWindowRuntime scope');
  }
  return focusedRuntime ?? primaryRuntime;
}

/** Terse accessor for per-window state. Every former module global reads
 * through here, which is what makes the ownership boundary greppable. */
const rt = currentRuntime;

// The runtime must exist before app.whenReady does anything — later sweeps
// make createOverlay() and the IPC trust path read currentRuntime(), and both
// run from startup contexts.
primaryRuntime = windowRuntimes.createRuntime({ id: PRIMARY_WINDOW_ID });
focusedRuntime = primaryRuntime;

// F40 import state is main-process-only. Selecting a profile reads its bounded
// restorable open-tab session once; exact URLs never cross the page bridge.
const tabImportSessions = createTabImportSessionStore();
const tabImportSourceReaders = new Map(); // sessionId -> owner + reader + generation
const tabImportSourceRequests = new Map(); // runtimeId -> current async source-read identity

function beginTabImportSourceRead() {
  const runtime = rt();
  const request = {};
  const generation = runtime.surfaceGeneration;
  tabImportSourceRequests.set(runtime.id, request);
  return () => tabImportSourceRequests.get(runtime.id) === request &&
    runtime.surfaceGeneration === generation &&
    !!runtime.window && !runtime.window.isDestroyed() &&
    sameUtilityPage(runtime.utilitySheetUrl, 'blanc://tab-import/');
}

function tabImportOwner() {
  return { runtimeId: rt().id, profileId: rt().profileId };
}

function sameTabImportOwner(record, owner) {
  return !!record && record.runtimeId === owner.runtimeId && record.profileId === owner.profileId;
}

function forgetTabImportSource(sessionId) {
  return tabImportSourceReaders.delete(String(sessionId ?? ''));
}

function forgetTabImportForRuntime(runtimeId, reason = 'runtime-destroyed') {
  tabImportSourceRequests.delete(runtimeId);
  for (const [sessionId, record] of tabImportSourceReaders) {
    if (record.runtimeId === runtimeId) tabImportSourceReaders.delete(sessionId);
  }
  return tabImportSessions.destroyForRuntime(runtimeId, reason);
}

function expireTabImportSessions(at = Date.now()) {
  for (const [sessionId, record] of tabImportSourceReaders) {
    if (at - record.lastTouchAt >= SESSION_TTL_MS) {
      tabImportSourceReaders.delete(sessionId);
      tabImportSessions.destroySession(sessionId, 'expired');
    }
  }
  // Also catches a future session without a source reader. Source-backed
  // sessions were destroyed above so the store call remains idempotent.
  tabImportSessions.expireIdleSessions(at);
}

function openTabImportSource({ sourceKind, sourceLabel, readCandidates } = {}) {
  const owner = tabImportOwner();
  if (typeof readCandidates !== 'function') return { error: 'source-unavailable' };
  // createSession enforces one session per runtime; mirror that replacement
  // in the source-reader map so an old source snapshot cannot outlive its ticket.
  for (const [sessionId, record] of tabImportSourceReaders) {
    if (record.runtimeId === owner.runtimeId) tabImportSourceReaders.delete(sessionId);
  }
  const created = tabImportSessions.createSession({
    ...owner,
    sourceKind: String(sourceKind ?? '').slice(0, 40),
    sourceLabel: String(sourceLabel ?? '').slice(0, 120),
  });
  tabImportSourceReaders.set(created.sessionId, {
    ...owner,
    generation: created.generation,
    readCandidates,
    lastTouchAt: Date.now(),
  });
  return created;
}

function ownedTabImportSource(sessionId) {
  const key = String(sessionId ?? '');
  const owner = tabImportOwner();
  const record = tabImportSourceReaders.get(key);
  if (!record) return { error: 'session-unavailable' };
  if (!sameTabImportOwner(record, owner)) return { error: 'forbidden' };
  if (Date.now() - record.lastTouchAt >= SESSION_TTL_MS) {
    tabImportSourceReaders.delete(key);
    tabImportSessions.destroySession(key, 'expired');
    return { error: 'session-unavailable' };
  }
  record.lastTouchAt = Date.now();
  return { key, owner, record };
}

function dropUnavailableTabImportSource(sessionId, result) {
  if (result?.error === 'session-unavailable') forgetTabImportSource(sessionId);
  return result;
}

async function loadTabImportCandidates(sessionId) {
  const resolved = ownedTabImportSource(sessionId);
  if (resolved.error) return resolved;
  let read;
  try {
    read = await resolved.record.readCandidates();
  } catch {
    return { error: 'unreadable' };
  }
  if (!read || read.error) return read ?? { error: 'unreadable' };
  const assigned = tabImportSessions.assignCandidates(
    resolved.key,
    read.candidates,
    resolved.owner,
  );
  if (assigned.error) return dropUnavailableTabImportSource(resolved.key, assigned);
  // A newly loaded source invalidates vectors from an earlier preview.
  tabImportSessions.clearEmbeddings(resolved.key, resolved.owner);
  const projection = tabImportSessions.projectCandidates(resolved.key, resolved.owner);
  if (projection.error) return dropUnavailableTabImportSource(resolved.key, projection);
  return {
    generation: resolved.record.generation,
    candidates: projection.candidates,
    windowCount: Number(read.windowCount) || 0,
    excludedCount: Number(read.excludedCount) || 0,
  };
}

function setTabImportSelection(sessionId, selection) {
  const resolved = ownedTabImportSource(sessionId);
  if (resolved.error) return resolved;
  const changed = tabImportSessions.setSelection(resolved.key, selection, resolved.owner);
  if (changed.error) return dropUnavailableTabImportSource(resolved.key, changed);
  // Selection changes alter worker row order/cardinality, so old vectors are
  // never eligible for a later proposal even within the same session.
  tabImportSessions.clearEmbeddings(resolved.key, resolved.owner);
  const projection = tabImportSessions.projectCandidates(resolved.key, resolved.owner);
  if (projection.error) return dropUnavailableTabImportSource(resolved.key, projection);
  return { generation: resolved.record.generation, candidates: projection.candidates };
}

function selectedTabImportProjection(sessionId) {
  const resolved = ownedTabImportSource(sessionId);
  if (resolved.error) return resolved;
  const projection = tabImportSessions.projectCandidates(resolved.key, resolved.owner);
  if (projection.error) return dropUnavailableTabImportSource(resolved.key, projection);
  return {
    ...resolved,
    selected: projection.candidates.filter((candidate) =>
      candidate.selected && !candidate.excluded),
    excludedIds: projection.candidates
      .filter((candidate) => candidate.excluded)
      .map((candidate) => candidate.candidateId),
  };
}

function validatedTabImportProposal(selected, excludedIds, proposal) {
  const checked = validateProposal(proposal, {
    selectedIds: selected.map((candidate) => candidate.candidateId),
    excludedIds,
  });
  return checked.ok ? { proposal: checked.proposal } : { error: 'invalid-proposal' };
}

function suggestTabImportSourceGroups(sessionId) {
  const projected = selectedTabImportProjection(sessionId);
  if (projected.error) return projected;
  return validatedTabImportProposal(
    projected.selected,
    projected.excludedIds,
    proposeFromSourceGroups(projected.selected),
  );
}

function startTabImportEmbedding(sessionId) {
  const projected = selectedTabImportProjection(sessionId);
  if (projected.error) return projected;
  tabImportSessions.clearEmbeddings(projected.key, projected.owner);
  return {
    generation: projected.record.generation,
    // sanitizeCandidateInput is the complete worker/model allowlist: opaque
    // id, bounded title, hostname, and folder path only.
    candidates: projected.selected.map(sanitizeCandidateInput),
  };
}

function normalizeTabImportEmbeddingMatrix(matrix, expectedRows) {
  if (!Array.isArray(matrix) || matrix.length !== expectedRows || matrix.length > 500) return null;
  let dimensions = null;
  const normalized = [];
  for (const row of matrix) {
    const values = Array.isArray(row)
      ? row
      : (ArrayBuffer.isView(row) ? Array.from(row) : null);
    if (!values || values.length < 1 || values.length > 4096) return null;
    if (dimensions === null) dimensions = values.length;
    if (values.length !== dimensions || !values.every((value) => Number.isFinite(value))) return null;
    normalized.push(values.map(Number));
  }
  return normalized;
}

function submitTabImportEmbeddings(sessionId, generation, matrix) {
  const projected = selectedTabImportProjection(sessionId);
  if (projected.error) return projected;
  const normalized = normalizeTabImportEmbeddingMatrix(matrix, projected.selected.length);
  if (!normalized) return { error: 'invalid-embeddings' };
  const stored = tabImportSessions.storeEmbeddings(
    projected.key,
    generation,
    normalized,
    projected.owner,
  );
  if (stored.error) return dropUnavailableTabImportSource(projected.key, stored);
  const proposal = proposeFromEmbeddings(projected.selected, normalized);
  const validated = validatedTabImportProposal(
    projected.selected,
    projected.excludedIds,
    proposal,
  );
  if (!validated.error) return validated;
  // A malformed/unsuitable model result fails closed to the deterministic
  // folder organizer; there is no cloud fallback.
  const fallback = validatedTabImportProposal(
    projected.selected,
    projected.excludedIds,
    proposeFromFolders(projected.selected),
  );
  return fallback.error ? fallback : { ...fallback, fallback: true };
}

// Task 11 replaces this no-mutation floor with the transactional batch apply
// seam. Keeping the endpoint delegated through main prevents pages.js or the
// utility renderer from ever acquiring direct tab/group mutation access.
let tabCreationBatchDepth = 0;
let tabStateBroadcastSuppressionDepth = 0;
let tabImportApplyBroadcasted = false;
let acceptanceTabStateBroadcastCount = 0;

function isTabCreationBatched() {
  return tabCreationBatchDepth > 0;
}

function ownedTabImportSession(sessionId) {
  const key = String(sessionId ?? '');
  const owner = tabImportOwner();
  const owned = tabImportSessions.ownSession(key, owner);
  if (owned.error) return dropUnavailableTabImportSource(key, owned);
  return {
    key,
    owner,
    generation: owned.generation,
    state: owned.state,
    focusTabId: owned.focusTabId,
    tabIds: owned.tabIds,
  };
}

function tabImportRelayOrigin() {
  // Acceptance may point at a throwaway loopback relay. Packaged builds are
  // permanently pinned to the production origin regardless of environment.
  if (acceptanceTestMode && process.env.BLANC_TEST_TAB_IMPORT_RELAY) {
    try {
      const candidate = new URL(process.env.BLANC_TEST_TAB_IMPORT_RELAY);
      if (candidate.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(candidate.hostname)) {
        return candidate.origin;
      }
    } catch {}
  }
  return TAB_IMPORT_RELAY_ORIGIN;
}

function tabHandoffRuntime() {
  // Never a mini window (#1138): tabs from another device belong in an
  // ordinary window.
  const preferred = focusedRuntime ?? primaryRuntime;
  if (preferred?.window && !preferred.window.isDestroyed() && !preferred.mini) return preferred;
  return windowRuntimes.all().find((runtime) => runtime.window && !runtime.window.isDestroyed() && !runtime.mini)
    ?? primaryRuntime;
}

function focusPendingTabHandoff() {
  const runtime = pendingTabHandoff
    ? windowRuntimes.all().find((candidate) => candidate.id === pendingTabHandoff.runtimeId)
    : null;
  if (!runtime?.window || runtime.window.isDestroyed()) return false;
  withWindowRuntime(runtime, () => {
    if (!sameUtilityPage(runtime.utilitySheetUrl, 'blanc://tab-handoff/')) {
      showUtilityPage('blanc://tab-handoff/');
    }
    bringExternalWindowToFront(app, runtime.window);
    liveUtilitySheet(runtime)?.wc.focus();
  });
  return true;
}

function tabHandoffErrorMessage(code) {
  const t = mainI18n.t;
  if (code === 'invalid-expiry') return t('handoff.error.invalidExpiry');
  if (code === 'too-many-tabs') return t('handoff.error.tooManyTabs', { limit: MAX_TAB_IMPORT_TABS });
  if (code === 'empty') return t('handoff.error.empty');
  if (code === 'multiple-active-tabs') return t('handoff.error.multipleActive');
  if (code === 'decryption-failed' || code === 'invalid-envelope' || code === 'invalid-payload') {
    return t('handoff.error.unverified');
  }
  if (code === 'unavailable') return t('handoff.error.unavailable');
  if (code === 'offline') return t('handoff.error.offline');
  if (code === 'service-unavailable') return t('handoff.error.serviceUnavailable');
  return t('handoff.error.generic');
}

async function claimTabHandoff(parsed) {
  // A renamed build may not use Bananify's relay (bananify-services.js).
  const origin = tabImportRelayOrigin();
  if (!bananifyServiceAllowed(origin)) throw new Error('service-unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const response = await net.fetch(tabImportClaimUrl(parsed.id, origin), {
      method: 'POST',
      redirect: 'error',
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw new Error('unavailable');
    const maxResponseBytes = Math.ceil(MAX_TAB_IMPORT_ENVELOPE_BYTES * 4 / 3) + 2048;
    const bytes = await readBoundedResponseBytes(response, maxResponseBytes);
    let envelope;
    try { envelope = JSON.parse(bytes.toString('utf8')); } catch { throw new Error('invalid-envelope'); }
    return await decryptTabHandoffEnvelope(envelope, parsed.key, parsed.id);
  } catch (error) {
    if (controller.signal.aborted || error?.name === 'AbortError') throw new Error('offline');
    if (['unavailable', 'invalid-envelope', 'decryption-failed', 'invalid-payload', 'invalid-expiry'].includes(error?.message)) throw error;
    throw new Error('offline');
  } finally {
    clearTimeout(timer);
  }
}

async function processTabHandoff(url) {
  const parsed = parseTabImportUrl(url);
  if (!parsed || tabHandoffClaimInFlight) return false;
  const runtime = tabHandoffRuntime();
  if (!runtime?.window || runtime.window.isDestroyed()) {
    pendingTabHandoffUrls.splice(0, 0, url);
    return false;
  }
  const profile = localProfiles.getLocalProfile(runtime.profileId)
    ?? localProfiles.getLocalProfile(DEFAULT_PROFILE_ID);
  const loadingImport = {
    state: 'loading',
    runtimeId: runtime.id,
    profileId: profile?.id ?? DEFAULT_PROFILE_ID,
    profileName: profile?.name ?? 'Personal',
  };
  const requestId = Symbol('tab-handoff-request');
  activeTabHandoffRequest = requestId;
  pendingTabHandoff = loadingImport;
  tabHandoffClaimInFlight = true;
  try {
    refreshTabHandoffSheet(runtime);
    const raw = await claimTabHandoff(parsed);
    const clean = sanitizeTabHandoff(raw);
    if (!clean.ok) throw new Error(clean.error);
    // Escape/Cancel while the claim was in flight permanently discards its
    // eventual result. The relay record is already one-time at this point.
    if (activeTabHandoffRequest !== requestId || pendingTabHandoff !== loadingImport) return false;
    pendingTabHandoff = {
      state: 'ready',
      runtimeId: runtime.id,
      profileId: profile?.id ?? DEFAULT_PROFILE_ID,
      profileName: profile?.name ?? 'Personal',
      payload: clean.value,
      skippedCount: clean.skippedCount,
    };
  } catch (error) {
    if (activeTabHandoffRequest !== requestId || pendingTabHandoff !== loadingImport) return false;
    pendingTabHandoff = {
      state: 'error',
      runtimeId: runtime.id,
      profileId: profile?.id ?? DEFAULT_PROFILE_ID,
      profileName: profile?.name ?? 'Personal',
      error: error?.message ?? 'failed',
      message: tabHandoffErrorMessage(error?.message),
    };
  } finally {
    if (activeTabHandoffRequest === requestId) {
      activeTabHandoffRequest = null;
      tabHandoffClaimInFlight = false;
      // A dismissed retrieval owns no sheet. Its one queued replacement is
      // started only after this retrieval settles, never concurrently.
      if (pendingTabHandoff?.state === 'waiting') {
        const replacement = pendingTabHandoff.url;
        pendingTabHandoff = null;
        pendingTabHandoffUrls.push(replacement);
      }
      flushTabHandoffs();
    }
  }
  // A replacement may already be loading. Never repaint the old request.
  if (pendingTabHandoff?.runtimeId === runtime.id
    && ['ready', 'error'].includes(pendingTabHandoff.state)) refreshTabHandoffSheet(runtime);
  return true;
}

function refreshTabHandoffSheet(runtime) {
  if (runtime.window && !runtime.window.isDestroyed()) {
    withWindowRuntime(runtime, () => {
      if (sameUtilityPage(runtime.utilitySheetUrl, 'blanc://tab-handoff/')) {
        hideUtilitySheet({ refocusContent: false, discardTabHandoff: false });
      }
      showUtilityPage('blanc://tab-handoff/');
      bringExternalWindowToFront(app, runtime.window);
    });
  }
}

function queueTabHandoff(url) {
  if (!parseTabImportUrl(url)) return false;
  if (['ready', 'waiting', 'loading'].includes(pendingTabHandoff?.state)) {
    focusPendingTabHandoff();
    return true;
  }
  const runtime = tabHandoffRuntime();
  if (!tabHandoffsFlushable || !runtime?.window || runtime.window.isDestroyed()) {
    if (!pendingTabHandoffUrls.length) pendingTabHandoffUrls.push(url);
    return true;
  }
  if (pendingTabHandoff?.state === 'error') pendingTabHandoff = null;
  if (tabHandoffClaimInFlight) {
    // A link may already be queued while every window was closed. It keeps
    // its slot when a window reopens; a later invocation must not replace it.
    const replacement = pendingTabHandoffUrls.shift() ?? url;
    pendingTabHandoff = { state: 'waiting', runtimeId: runtime.id, url: replacement };
    try { refreshTabHandoffSheet(runtime); }
    catch {
      pendingTabHandoff = null;
      // Preserve the link if the native sheet could not be constructed.
      if (!pendingTabHandoffUrls.length) pendingTabHandoffUrls.push(replacement);
    }
    return true;
  }
  processTabHandoff(url).catch(() => {});
  return true;
}

function flushTabHandoffs() {
  if (!tabHandoffsFlushable) return;
  const url = pendingTabHandoffUrls.shift();
  pendingTabHandoffUrls.length = 0;
  if (url) queueTabHandoff(url);
}

function pendingTabHandoffProjection() {
  if (!pendingTabHandoff || pendingTabHandoff.runtimeId !== rt().id) return { state: 'empty' };
  if (pendingTabHandoff.state === 'waiting') return { state: 'waiting' };
  if (pendingTabHandoff.state === 'loading') return { state: 'loading' };
  if (pendingTabHandoff.state === 'error') {
    return { state: 'error', message: pendingTabHandoff.message };
  }
  const handoff = pendingTabHandoff.payload;
  return {
    state: 'ready',
    sourceBrowser: handoff.sourceBrowser,
    profileName: pendingTabHandoff.profileName,
    skippedCount: pendingTabHandoff.skippedCount,
    tabs: handoff.tabs.map((tab) => ({
      title: tab.title,
      domain: new URL(tab.url).hostname,
      active: tab.active,
    })),
  };
}

function cancelPendingTabHandoff() {
  if (pendingTabHandoff?.runtimeId === rt().id) pendingTabHandoff = null;
  hideUtilitySheet();
  return { ok: true };
}

function destroyQuietTabRecord(id) {
  const tab = tabs.get(id);
  if (!tab || windowRuntimes.runtimeForTab(id) !== rt()) return;
  forgetTabWebContentsIds(id);
  tabs.delete(id);
  popupChildCounts.delete(id);
  windowRuntimes.detachTab(id);
  rt().tabOrder = rt().tabOrder.filter((tid) => tid !== id);
  rt().activationHistory = (rt().activationHistory ?? []).filter((tid) => tid !== id);
}

function rollbackQuietTabBatch(rollback) {
  for (const id of rollback.tabIds) destroyQuietTabRecord(id);
  rt().tabOrder = [...rollback.priorTabOrder];
  if (rollback.createdGroupIds.length) {
    const created = new Set(rollback.createdGroupIds);
    rt().groups = rt().groups.filter((group) => !created.has(group.id));
  }
}

function createQuietTabsBatch(runtime, tabSpecs, { insertAt } = {}) {
  return withWindowRuntime(runtime, () => {
    if (!Array.isArray(tabSpecs) || !tabSpecs.length || tabSpecs.length > 500) {
      return { error: 'invalid-spec' };
    }
    const rollback = {
      tabIds: [],
      createdGroupIds: [],
      priorTabOrder: [...rt().tabOrder],
    };
    tabCreationBatchDepth += 1;
    try {
      const createdIds = [];
      const tabIdByCandidateId = {};
      for (const spec of tabSpecs) {
        if (!spec || typeof spec.candidateId !== 'string' || typeof spec.url !== 'string') {
          rollbackQuietTabBatch(rollback);
          return { error: 'invalid-spec' };
        }
        let groupId = null;
        if (spec.groupName) {
          groupId = resolveBatchGroupId(rt().groups, spec.groupName, rollback.createdGroupIds);
          if (!groupId) {
            rollbackQuietTabBatch(rollback);
            return { error: 'invalid-spec' };
          }
        }
        const id = createTab(spec.url, {
          asleep: true,
          title: spec.title,
          favicon: spec.favicon,
          groupId,
          pinned: spec.pinned === true,
          private: false,
        });
        if (!id) {
          rollbackQuietTabBatch(rollback);
          return { error: 'invalid-tab' };
        }
        createdIds.push(id);
        tabIdByCandidateId[spec.candidateId] = id;
        rollback.tabIds.push(id);
      }
      const targetInsert = Number.isInteger(insertAt)
        ? insertAt
        : computeBatchInsertAt(rt().tabOrder, rt().activeTabId);
      rt().tabOrder = reorderTabOrderForBatch(rt().tabOrder, createdIds, targetInsert);
      return {
        tabIds: createdIds,
        tabIdByCandidateId,
        createdGroupIds: [...rollback.createdGroupIds],
      };
    } catch {
      rollbackQuietTabBatch(rollback);
      return { error: 'invalid-tab' };
    } finally {
      tabCreationBatchDepth -= 1;
    }
  });
}

function broadcastTabImportSurfaceOnce() {
  if (tabImportApplyBroadcasted) return;
  tabImportApplyBroadcasted = true;
  broadcastTabs();
  scheduleMenuRebuild();
}

function completeTabImportSuccess(sessionId) {
  forgetTabImportSource(sessionId);
  tabImportSessions.destroySession(sessionId, 'applied');
  settings.setSettings({ tabImportCompleted: true });
  hideUtilitySheet();
  showOverlay('panel', { purpose: { postImportWorkspace: true } });
}

function activateTabImportFocusTab(focusTabId) {
  // Waking the first quiet tab can emit did-start-loading synchronously, and
  // setActiveTab emits again after attaching it. Neither intermediate view is
  // useful to render; publish the complete imported state exactly once.
  tabStateBroadcastSuppressionDepth += 1;
  try {
    setActiveTab(focusTabId, { focusContent: true, dismissUtilitySheet: false });
  } finally {
    tabStateBroadcastSuppressionDepth -= 1;
  }
  const activated = rt().activeTabId === focusTabId && tabs.has(focusTabId);
  broadcastTabImportSurfaceOnce();
  return activated;
}

function applyTabImport(sessionId, request = {}) {
  if (request?.retryActivation || request?.phase === 'activation-retry') {
    const owned = ownedTabImportSession(sessionId);
    if (owned.error) return owned;
    if (owned.state !== 'tabsApplied') return { error: 'session-not-ready' };
    if (request.generation && request.generation !== owned.generation) {
      return { error: 'stale-generation' };
    }
    if (!owned.focusTabId) return { error: 'session-not-ready' };
    tabImportApplyBroadcasted = false;
    if (!activateTabImportFocusTab(owned.focusTabId)) {
      broadcastTabImportSurfaceOnce();
      return {
        ok: false,
        phase: 'activation',
        retryable: true,
        generation: owned.generation,
        tabIds: owned.tabIds,
      };
    }
    completeTabImportSuccess(owned.key);
    return { ok: true, tabIds: owned.tabIds };
  }

  const resolved = ownedTabImportSource(sessionId);
  if (resolved.error) return resolved;

  const applied = tabImportSessions.resolveApply(resolved.key, request, resolved.owner);
  if (applied.error) return dropUnavailableTabImportSource(resolved.key, applied);

  const candidates = applied.entries.map((entry) => ({
    candidateId: entry.candidateId,
    url: entry.url,
    title: entry.title,
    favicon: entry.favicon,
    pinned: entry.pinned,
  }));
  const proposal = {
    version: 1,
    groups: applied.groups.map((group) => ({
      suggestionId: group.name,
      name: group.name,
      candidateIds: [...group.candidateIds],
    })),
    ungroupedCandidateIds: [...applied.ungroupedCandidateIds],
  };
  const plan = planTabImportApply({
    candidates,
    proposal,
    existingGroupNames: rt().groups.map((group) => group.name),
  });
  if (plan.error) return { error: 'invalid-proposal' };

  tabImportApplyBroadcasted = false;
  const priorTabOrder = [...rt().tabOrder];
  // Imported tabs and groups land at the bottom, like any new tab: the tab
  // order is drawn as is, so splicing beside the active tab would pull a
  // same-named group up or split a run (spec 2026-10-17).
  const insertAt = rt().tabOrder.length;
  const batch = createQuietTabsBatch(rt(), plan.tabs, { insertAt });
  if (batch.error) return batch;

  pruneEmptyGroups();

  const focusTabId = batch.tabIdByCandidateId[plan.focusCandidateId];
  if (!focusTabId) {
    rollbackQuietTabBatch({
      tabIds: batch.tabIds,
      createdGroupIds: batch.createdGroupIds,
      priorTabOrder,
    });
    return { error: 'invalid-proposal' };
  }

  const marked = tabImportSessions.markTabsApplied(resolved.key, applied.generation, {
    tabIds: batch.tabIds,
    focusTabId,
  });
  if (marked.error) {
    rollbackQuietTabBatch({
      tabIds: batch.tabIds,
      createdGroupIds: batch.createdGroupIds,
      priorTabOrder,
    });
    return dropUnavailableTabImportSource(resolved.key, marked);
  }
  forgetTabImportSource(resolved.key);

  if (!activateTabImportFocusTab(focusTabId)) {
    broadcastTabImportSurfaceOnce();
    return {
      ok: false,
      phase: 'activation',
      retryable: true,
      generation: applied.generation,
      tabIds: batch.tabIds,
    };
  }

  completeTabImportSuccess(resolved.key);
  return { ok: true, tabIds: batch.tabIds };
}

function cancelTabImport(sessionId) {
  const resolved = ownedTabImportSource(sessionId);
  if (resolved.error) return resolved;
  tabImportSessions.destroySession(resolved.key, 'cancel');
  forgetTabImportSource(resolved.key);
  return { ok: true };
}

// Acceptance-only readers below are passed to test-hook.js only when
// acceptanceTestMode is true. They project the same opaque candidate shape as
// the renderer and invoke the real owner-bound apply path; exact URLs and
// source-reader closures never leave this module.
function currentTabImportAcceptanceProjection(runtimeId) {
  if (!acceptanceTestMode) return { error: 'test-hook-unavailable' };
  const runtime = windowRuntimes.all()
    .find((candidate) => String(candidate.id) === String(runtimeId));
  if (!runtime) return { error: 'runtime-unavailable' };
  const owner = { runtimeId: runtime.id, profileId: runtime.profileId };
  const entry = [...tabImportSourceReaders.entries()]
    .find(([, record]) => sameTabImportOwner(record, owner));
  if (!entry) return { error: 'session-unavailable' };
  const [sessionId] = entry;
  const owned = tabImportSessions.ownSession(sessionId, owner);
  if (owned.error) return dropUnavailableTabImportSource(sessionId, owned);
  const projected = tabImportSessions.projectCandidates(sessionId, owner);
  if (projected.error) return dropUnavailableTabImportSource(sessionId, projected);
  const selected = projected.candidates.filter((candidate) =>
    candidate.selected && !candidate.excluded);
  const checked = validateProposal(proposeFromSourceGroups(selected), {
    selectedIds: selected.map((candidate) => candidate.candidateId),
    excludedIds: projected.candidates
      .filter((candidate) => candidate.excluded)
      .map((candidate) => candidate.candidateId),
  });
  return {
    sessionId,
    generation: owned.generation,
    state: owned.state,
    candidates: projected.candidates,
    proposal: checked.ok ? checked.proposal : null,
  };
}

function applyTabImportAcceptanceFromRuntime(runtimeId, sessionId, request) {
  if (!acceptanceTestMode) return { error: 'test-hook-unavailable' };
  const runtime = windowRuntimes.all()
    .find((candidate) => String(candidate.id) === String(runtimeId));
  if (!runtime) return { error: 'runtime-unavailable' };
  return withWindowRuntime(runtime, () => applyTabImport(sessionId, request));
}

function withWindowRuntime(runtime, work) {
  if (!runtime) return undefined;
  return withLocalProfile(
    runtime.profileId,
    () => windowRuntimeContext.run(runtime, work)
  );
}

function forEachWindowRuntime(work, { liveOnly = false } = {}) {
  for (const runtime of windowRuntimes.all()) {
    if (liveOnly && (!runtime.window || runtime.window.isDestroyed())) continue;
    withWindowRuntime(runtime, () => work(runtime));
  }
}

function runtimeForPageWebContents(wc) {
  if (!wc) return null;
  const tabId = tabIdByWebContentsId.get(wc.id);
  if (tabId) return windowRuntimes.runtimeForTab(tabId);
  // Utility sheets are trusted internal-page surfaces, but deliberately NOT
  // registered as chrome surfaces: doing so would confer the rich tabs/window
  // IPC namespace on their narrow tab-preload bridge.
  for (const runtime of windowRuntimes.all()) {
    if (liveViewContents(runtime.utilitySheetView) === wc) return runtime;
  }
  return windowRuntimes.runtimeForChromeWebContentsId(wc.id);
}

// Exact packaged-smoke gate for the corrupt-cache/offline recovery path.
// It is deliberately inert in ordinary launches and keeps the acceptance
// harness's unpackaged-only semantics unchanged.
const requestedPackagedAdblockFailureTestMode =
  app.isPackaged && process.env.BLANC_TEST === '1'
    ? process.env.BLANC_TEST_ADBLOCK_FAILURE
    : null;
const packagedAdblockFailureTestMode =
  requestedPackagedAdblockFailureTestMode === 'once' ||
  requestedPackagedAdblockFailureTestMode === 'always'
    ? requestedPackagedAdblockFailureTestMode
    : null;
let packagedAdblockInitializationFailuresRemaining =
  packagedAdblockFailureTestMode === 'once' ? 1 : 0;

// A Windows taskbar button must inherit the same stable identity as the
// installed shortcut before any BrowserWindow exists.
setWindowsAppUserModelId({ app });

// Dev runs (`npm start`) get their own userData so a dev instance never
// shares — and corrupts — the installed app's profile: two Chromium
// browser processes writing one profile's LevelDB/extension state
// SIGSEGVs both (observed 2026-07-04, identical CrBrowserMain crashes in
// dev and installed builds within seconds of each other).
if (!app.isPackaged) {
  app.setPath('userData', `${app.getPath('userData')}-Dev`);
}

// One-time migration for existing installs: userData's location is
// derived from productName, so the Bowser -> Blanc rename would otherwise
// start every existing user on an empty profile. Copy the old directory
// forward exactly once, before anything (JsonStores, adblock cache,
// single-instance lock) touches the new one.
if (shouldMigrateBowserData({ isPackaged: app.isPackaged })) {
  const oldUserDataDir = path.join(app.getPath('appData'), 'Bowser');
  const newUserDataDir = app.getPath('userData');
  if (!fs.existsSync(newUserDataDir) && fs.existsSync(oldUserDataDir)) {
    fs.cpSync(oldUserDataDir, newUserDataDir, { recursive: true });
  }
}

// Snapshot whether this is a genuinely new Blanc profile before Chromium's
// ready phase creates its own directories. settings.json is not sufficient:
// old versions did not write it until a setting changed, while session.json
// and the other product stores still prove the app has run before.
const existingProfileMarkers = [
  'settings.json',
  'session.json',
  'history.json',
  'bookmarks.json',
  'downloads.json',
  'sync.json',
  'install.json',
];
settings.setExistingProfileHint(
  existingProfileMarkers.some((name) =>
    fs.existsSync(path.join(app.getPath('userData'), name))
  )
);

const tabImportProtocolRegistration = registerWindowsTabImportProtocol(app);
if (tabImportProtocolRegistration.attempted && !tabImportProtocolRegistration.registered) {
  console.warn('[tab-handoff] could not register blanc-import as a Windows protocol client');
}

// One production instance per profile: a second launch defers to the first.
// The unpackaged acceptance harness already has a unique userData directory;
// do not let a running installed Blanc make isolated test launches impossible.
// acceptanceTestMode is airtight (`!app.isPackaged && BLANC_TEST === '1'`).
const ownsInstanceLock = acceptanceTestMode || app.requestSingleInstanceLock();
if (!ownsInstanceLock) {
  app.quit();
} else {
  // Blanc holds the user-data lock now, so no other instance owns orphan temps.
  if (!acceptanceTestMode) enableTempSweep();
  if (process.platform === 'win32' && settings.getSettings().hardwareVideoDecoding === false) {
    app.commandLine.appendSwitch('disable-accelerated-video-decode');
  }
  diagnostics.start();
  app.on('second-instance', (_e, commandLine) => {
    const runtime = resolveExternalRuntime();
    withWindowRuntime(runtime, () => {
      const files = localHtmlPathsFromArgv(commandLine);
      openExternalUrls(urlsFromArgv(commandLine));
      openLocalHtmlFiles(files);
      // Tab handoff belongs to Blanc; Blanc Player never takes blanc-import links.
      if (!isPlayer()) for (const url of tabImportUrlsFromArgv(commandLine)) queueTabHandoff(url);
      // Blanc Player opened again with no address: the recent sites.
      if (isPlayer()) {
        if (!urlsFromArgv(commandLine).length) openPlayerHome();
        return;
      }
      // A handed-over file opens its own preview window; raising the browser
      // window then would bury it.
      if (!urlsFromArgv(commandLine).length && !files.length && rt().window && !rt().window.isDestroyed()) {
        bringExternalWindowToFront(app, rt().window);
      }
    });
  });

  // Migrate state left by the retired general extension/store integration.
  // Preserve website Service Workers and all managed uBO state; the narrowly
  // gated uBO provider is independent of the retired extension-store runtime.
  // The opt-in 1Password SDK runs separately in its own utility process.
  const staleExtensionState = [
    'Extensions', 'Extension State', 'Extension Scripts', 'Extension Rules', '.running',
  ];
  try {
    const userData = app.getPath('userData');
    const migration = path.join(userData, 'legacy-extension-cleanup-v1');
    if (!fs.existsSync(path.join(userData, 'managed-ublock'))) {
      // Claim the one-time marker with a single exclusive create, never a
      // separate existence check: an existing marker or symlink means the
      // cleanup already ran (or another process owns it) and is left alone.
      let marker = null;
      try {
        marker = fs.openSync(migration, 'wx', 0o600);
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
      }
      if (marker !== null) {
        let completed = false;
        try {
          for (const entry of staleExtensionState) {
            fs.rmSync(path.join(userData, entry), { recursive: true, force: true });
          }
          fs.writeFileSync(marker, '1\n');
          completed = true;
        } finally {
          fs.closeSync(marker);
          // Release the claim on failure so the next launch retries the cleanup.
          if (!completed) fs.rmSync(migration, { force: true });
        }
      }
    }
  } catch (err) {
    console.warn('[cleanup] could not clear stale extension state:', err.message);
  }
}

// URLs and declared HTML documents handed over by the OS. macOS delivers them
// via 'open-url' / 'open-file' (both can fire before 'ready' — those queue
// until the window and session restore are up); Windows/Linux web URLs arrive
// on the command line, at startup or through 'second-instance'.
let externalUrlsFlushable = false;
const externalUrlHandoff = createExternalUrlHandoff({
  application: app,
  isReady: () => externalUrlsFlushable,
  isQuitting: () => isQuitting,
  getRuntime: (preferred, destination, placement) => destination
    ? routedExternalRuntime(destination, preferred, placement) : externalFallbackRuntime(preferred, placement),
  // A mini window made for a link (#1734 part 3) opens without a start tab:
  // the link is its only tab.
  ensureWindow: (runtime, { background = false } = {}) => {
    const fresh = runtime.miniForLink === true;
    runtime.miniForLink = false;
    createMainWindow(runtime, { ensureStartTab: !fresh, inactive: background });
  },
  isWindowReady: (runtime) => runtime.chromeReady && !runtime.closing
    && runtime.window && !runtime.window.isDestroyed(),
  withRuntime: withWindowRuntime,
  routeFor: linkRouteDestination,
  createTab: (url, { destination, ...options } = {}) => {
    const id = createRoutedTab(url, destination, options);
    // A link joining a mini window that isn't in front restarts its hour, so
    // it doesn't close with a tab nobody has seen (#1734 part 3).
    const runtime = rt();
    if (runtime.mini && !runtime.window?.isFocused()) armMiniWindowIdle(runtime);
    return id;
  },
  activateTab: (id) => setActiveTab(id),
  revealWindow: (window) => bringExternalWindowToFront(app, window),
});
const pendingTabHandoffUrls = [];
let tabHandoffsFlushable = false;
let pendingTabHandoff = null;
let tabHandoffClaimInFlight = false;
let activeTabHandoffRequest = null;

// While enabled blocking is compiling its lists, main-frame HTTP(S)
// navigations are held here. Local blanc:// chrome remains available, so an
// offline filter failure always has a usable recovery surface.
let startupNavigationGateActive = false;
const startupQueuedNavigations = new Map();
// Default-off gate diagnostics (BLANC_NAVIGATION_TRACE); never alters a decision.
const { navigationTrace } = require('./navigation-trace');
// Navigations the startup/profile gate refused and queued: their own failure
// can arrive after the gate replayed them (src/main/gate-refusals.js).
const gateRefusals = require('./gate-refusals').createGateRefusals();
// A provider or policy cancelling a replayed request is a real block: show it.
blockingCoordinator.observeCancel(({ webContentsId, url }) => gateRefusals.disarm(webContentsId, url));
const profileNavigationGates = require('./profile-navigation-gates').createProfileNavigationGates({
  coordinator: blockingCoordinator, queued: startupQueuedNavigations,
  resolveContents: id => {
    const tab = tabs.get(tabIdByWebContentsId.get(id));
    const wc = liveContents(tab);
    return wc && wc.id === id ? { tab, wc } : null;
  },
  ready: profileId => blockingProviders?.status(profileId).phase === 'ready',
  enabled: () => settings.getSettings().adblockEnabled,
  startupActive: () => startupNavigationGateActive,
  trace: navigationTrace,
  onRefused: (webContentsId, url) => gateRefusals.noteRefused(webContentsId, url),
  onReplay: (webContentsId, url) => gateRefusals.armReplay(webContentsId, url),
});

function installStartupNavigationGate(sessions) {
  startupNavigationGateActive = true;
  const listener = (details) => {
    if (
      !startupNavigationGateActive ||
      details.resourceType !== 'mainFrame' ||
      !/^https?:/i.test(details.url)
    ) {
      return false;
    }
    let queued = false;
    if (details.method === 'GET' && Number.isInteger(details.webContentsId) && details.webContentsId > 0) {
      startupQueuedNavigations.set(details.webContentsId, details.url);
      gateRefusals.noteRefused(details.webContentsId, details.url);
      queued = true;
    }
    const gateTab = tabs.get(tabIdByWebContentsId.get(details.webContentsId));
    navigationTrace.record('startup-gate-cancel', { requestId: details.id, webContentsId: details.webContentsId, navEpoch: gateTab?.navEpoch,
      private: gateTab?.private, resourceType: details.resourceType, url: details.url, method: details.method, queued });
    return true;
  };
  for (const browsingSession of sessions) {
    blockingCoordinator.setGate(browsingSession, listener);
  }
}

function releaseStartupNavigationGate(sessions, { blockerAttached }) {
  navigationTrace.record('startup-gate-release', { count: startupQueuedNavigations.size, outcome: blockerAttached ? 'blocker-attached' : 'continued-without-blocker' });
  startupNavigationGateActive = false;
  for (const browsingSession of sessions) blockingCoordinator.setGate(browsingSession, null);
  // A successful blocker attachment has already replaced the temporary
  // listener with its composed network policy. If startup continues without
  // the blocker, replace the gate with the ordinary request policy instead of
  // leaving the session without an onBeforeRequest policy.
  if (!blockerAttached) {
    for (const browsingSession of sessions) {
      installRequestCoordinator(browsingSession);
    }
  }

  profileNavigationGates.reconcile();

  const deferredWakes = [...pendingWakes];
  pendingWakes.clear();
  for (const tabId of deferredWakes) wakeTab(tabId).catch(() => {});

  const queued = [...startupQueuedNavigations.entries()];
  for (const [webContentsId, url] of queued) {
    if (profileNavigationGates.owns(webContentsId)) {
      navigationTrace.record('startup-gate-replay', { webContentsId, outcome: 'profile-gate-owns' });
      continue;
    }
    startupQueuedNavigations.delete(webContentsId);
    // A throwing predicate does not skip an entry — it propagates out of find
    // and leaves every queued tab behind the startup gate. This two-step read
    // handles missing and already-destroyed views alike.
    const tab = [...tabs.values()].find(
      (candidate) => liveContents(candidate)?.id === webContentsId
    );
    const wc = liveContents(tab);
    if (!wc) {
      gateRefusals.forget(webContentsId);
      navigationTrace.record('startup-gate-replay', { webContentsId, private: tab?.private, outcome: 'no-live-tab' });
      continue;
    }
    navigationTrace.record('startup-gate-replay', { webContentsId, navEpoch: tab.navEpoch, private: tab.private, url, outcome: 'replayed' });
    gateRefusals.armReplay(webContentsId, url);
    wc.loadURL(url).catch(() => {});
  }
}

let launchPingSent = false;
let whatsNewCheckStarted = false;
// Set once anything else asks Blanc for a tab (a link, a file, a tab import),
// so the What's New tab never takes the foreground from it.
let launchHandedUrls = false;
const defaultBrowserStatus = createDefaultBrowserStatus({ app, platform: process.platform, execFileSync });
const defaultBrowserSettable = () => canSetDefaultBrowser({ app, platform: process.platform });
// The moving-in checklist's "Make Blanc your default" completes the first
// time Blanc is seen as the default and stays done if the user later
// switches away, like the other tasks. Checked at launch, after a request,
// and when Blanc regains focus (the OS prompt or Windows' Default apps page
// answers after the request returns).
function noteDefaultBrowser() {
  if (settings.getSettings().defaultBrowserMigrationCompleted || !defaultBrowserSettable()) return false;
  let isDefault = false;
  try {
    isDefault = defaultBrowserStatus().isDefault === true;
  } catch {
    isDefault = false;
  }
  if (isDefault) settings.setSettings({ defaultBrowserMigrationCompleted: true });
  return isDefault;
}
const DEFAULT_BROWSER_FOCUS_CHECK_MS = 30 * 1000;
let lastDefaultBrowserFocusCheck = 0;
function noteDefaultBrowserOnFocus() {
  // Only while the checklist could still show the task: on Windows the
  // check reads the registry synchronously.
  if (settings.getSettings().migrationChecklistDismissed || !settings.isFirstRunComplete()) return;
  const now = Date.now();
  if (now - lastDefaultBrowserFocusCheck < DEFAULT_BROWSER_FOCUS_CHECK_MS) return;
  lastDefaultBrowserFocusCheck = now;
  noteDefaultBrowser();
}

// The one later ask (default-browser-reminder.js), a native dialog on the
// focused window once startup has settled. Marked shown before it opens, so
// a crash or a second window can never ask twice.
function scheduleDefaultBrowserReminder() {
  setTimeout(() => {
    const current = settings.getSettings();
    if (!shouldRemindDefaultBrowser({
      firstRunCompletedAt: current.firstRunCompletedAt,
      now: Date.now(),
      firstRunComplete: settings.isFirstRunComplete(),
      reminderShown: current.defaultBrowserReminderShown,
      canSet: defaultBrowserSettable(),
      // Someone who made Blanc the default once and later switched away
      // chose that; they are not asked again.
      isDefault: () => current.defaultBrowserMigrationCompleted || noteDefaultBrowser(),
    })) return;
    const win = (focusedRuntime ?? primaryRuntime)?.window;
    if (!win || win.isDestroyed()) return;
    settings.setSettings({ defaultBrowserReminderShown: true });
    const t = mainI18n.t;
    dialog.showMessageBox(win, {
      type: 'question',
      message: t('defaultBrowser.reminder.title'),
      detail: t('defaultBrowser.reminder.body'),
      buttons: [t('defaultBrowser.reminder.set'), t('defaultBrowser.reminder.later')],
      defaultId: 0,
      cancelId: 1,
      noLink: true,
    }).then(({ response }) => {
      if (response !== 0) return;
      requestDefaultBrowser({ app, platform: process.platform, shell });
      noteDefaultBrowser();
      dayOneSignals.checkDefault();
    }).catch(() => {});
  }, REMINDER_DELAY_MS).unref?.();
}
// First-day retention signals (docs/superpowers/specs/2026-10-09-first-day-
// retention-signals-design.md). Same consent rule as every other event, plus:
// only after this process sent its launch report.
const dayOneSignals = createDayOneSignals({
  readMeta: () => installMeta(),
  markSent: (signal) => markDayOneSent(signal),
  send: (signal) => sendDayOneSignal(signal),
  canSend: () => app.isPackaged
    && settings.isFirstRunComplete()
    && settings.getSettings().usagePing === true
    && launchPingSent,
  isDefaultBrowser: () => defaultBrowserStatus().isDefault,
});
function maybeSendLaunchPing() {
  if (
    launchPingSent ||
    !settings.isFirstRunComplete() ||
    !settings.getSettings().usagePing
  ) return;
  launchPingSent = true;
  sendLaunchPing();
  dayOneSignals.start();
}

// After a feature update, open that release's What's New page on blanc.day
// once, but only after asking whether it exists (the site deploy can trail the
// release, and a release may have no page). One check per launch, while the
// Start Page pill is live; the answer also points the pill at the page.
async function maybeOpenWhatsNew() {
  if (!app.isPackaged || whatsNewCheckStarted) return;
  whatsNewCheckStarted = true;
  const version = app.getVersion();
  if (!whatsNewCheckDue(settings.getSettings(), { version, now: Date.now() })) return;
  const url = whatsNewPageUrl(version);
  if (!bananifyServiceAllowed(url)) return;
  const found = await checkWhatsNewPage(url, { fetch: net.fetch });
  // The window that gets the tab is the one focused once the answer arrives.
  withWindowRuntime(focusedRuntime ?? primaryRuntime, () => {
    const { patch, openUrl } = whatsNewAfterCheck(settings.getSettings(), {
      version,
      found,
      // Never over a link, a tab import or an open sheet: the tab stays owed
      // for a later launch instead.
      canOpen: !isQuitting && hasLiveWindow() && !launchHandedUrls && !rt().utilitySheetUrl && !pendingTabHandoff,
    });
    if (!patch) return;
    // Settings changes re-broadcast the Start Page status, pill included.
    settings.setSettings(patch);
    if (openUrl) setActiveTab(createTab(openUrl), { focusContent: true });
  });
}

function maybeSendProductUsage(wc, report) {
  const tabId = tabIdByWebContentsId.get(wc?.id);
  const tab = tabId ? tabs.get(tabId) : null;
  const current = settings.getSettings();
  if (!tab || !productUsageAllowed({
    firstRunComplete: settings.isFirstRunComplete(),
    usagePing: current.usagePing,
    privateTab: tab.private,
  })) return false;
  return report();
}

// Command-line/default-browser URL handoff remains web-only. Local HTML files
// arrive separately: through macOS's open-file event below, and on Windows and
// Linux as absolute HTML paths (or, on Linux, file: URIs) on the command line
// (localHtmlPathsFromArgv, #1630), all into openLocalHtmlFiles. Typed file: URLs, other argv paths, web-page file
// links, popups, and arbitrary file types all stay rejected.
const urlsFromArgv = webUrlsFromArgv;

function resolveExternalRuntime(preferred = focusedRuntime) {
  return externalWindowRuntime(windowRuntimes.all(), preferred ?? focusedRuntime, primaryRuntime, focusedRuntime);
}

// F60 link routing (link-routes.js). A rule names a profile, optionally a
// Space and a private tab; a rule whose profile (or one being deleted) or
// Space is gone is skipped, so the link falls through to the next rule and
// finally to resolveExternalRuntime, exactly as before.
const linkRouteLiveness = {
  isLiveProfile: (id) => !!localProfiles.getLocalProfile(id)
    && !profileDeletions.hasPendingProfileDeletion(id) && !deletingProfileIds.has(id),
  isLiveSpace: (profileId, spaceId) => withLocalProfile(profileId, () => !!namedWorkspaces.get(spaceId)),
};

function linkRouteDestination(url) {
  const route = matchLinkRoute(settings.getSettings().linkRoutes, url, linkRouteLiveness);
  return route ? { ...route.destination } : null;
}

// Links opened from a page inside Blanc (#1199), with Settings → Profiles →
// "Also for links I open in a new tab" on. A routed tab is built fresh in the
// destination's session, so it must never be a child that would have
// inherited its opener's sandbox (CLAUDE.md, Inherited document policy):
// a page-opened tab routes only when link-route-preload.js reported, from
// this tab's own top-level page, a trusted activation of a link to exactly
// this URL in the last second (linkActivations; used once), and never from a
// tab that itself carries an inherited policy. A page's own window.open,
// el.click(), a sandboxed iframe's link, a featureful popup (whose opener an
// OAuth flow needs) and a form post (whose body a fresh tab would lose) all
// stay. `fromMenu` opens come from Blanc's native context menu, which opens
// an ordinary tab either way. Returns true when the rule took the link, which
// then opens like a link from another app.
const IN_APP_ROUTE_ACTIVATION_MS = 1000;
const LINK_ROUTE_ACTIVATED_CHANNEL = 'link-route:activated';
const linkActivations = new Map();
ipcMain.on(LINK_ROUTE_ACTIVATED_CHANNEL, (event, url) => {
  // Only a tab's own top-level page; link-route-preload.js runs nowhere else.
  if (!event.senderFrame || event.senderFrame.parent) return;
  if (typeof url !== 'string' || url.length > 8192 || !/^https?:\/\//i.test(url)) return;
  const tab = tabs.get(tabIdByWebContentsId.get(event.sender.id));
  if (!tab || tab.private || tab.inheritsDocumentPolicy) return;
  linkActivations.set(event.sender.id, { url, at: Date.now() });
});

// Two-finger swipe Back and Forward (#1638). swipe-navigation-preload.js
// reports, from a tab's own top-level page, a sideways swipe the page
// couldn't scroll; swipe-navigation.js turns it into Back or Forward, or
// nothing when this Mac has two-finger page swipes off. Only a page you can
// see navigates (the window's tab, a split pane or its Glance), once per
// gesture (createSwipeGate), exactly as the Island's Back and Forward would.
const SWIPE_NAVIGATION_CHANNEL = 'swipe-navigation:swipe';
const swipeGates = new WeakMap();
function swipeGateFor(wc) {
  let gate = swipeGates.get(wc);
  if (!gate) {
    gate = createSwipeGate(Date.now());
    swipeGates.set(wc, gate);
    wc.on('input-event', (_event, input) => { if (input.type === 'mouseWheel') gate.wheel(Date.now()); });
  }
  return gate;
}
ipcMain.on(SWIPE_NAVIGATION_CHANNEL, (event, direction) => {
  if (!event.senderFrame || event.senderFrame.parent) return;
  const tab = tabs.get(tabIdByWebContentsId.get(event.sender.id));
  const wc = tab ? liveContents(tab) : null;
  if (!wc || wc !== event.sender) return;
  const owner = windowRuntimes.runtimeForTab(tab.id);
  if (!owner || owner.closing || !isVisiblePaneId(owner, tab.id)) return;
  const action = swipeNavigationAction(direction, readSwipePreferences(systemPreferences, process.platform));
  if (!action) return;
  if (!swipeGateFor(wc).take()) return;
  if (action === 'back') {
    if (readerMode.exit(tab)) return;
    if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  } else {
    readerMode.exit(tab);
    if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  }
});

function routeInAppLink(tab, sourceWc, url, disposition, { fromMenu = false, postBody = null } = {}) {
  if (settings.getSettings().linkRoutesInApp !== true || !tab || tab.private || tab.inheritsDocumentPolicy) return false;
  if (disposition !== 'foreground-tab' && disposition !== 'background-tab') return false;
  if (postBody || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return false;
  if (!fromMenu) {
    const activation = sourceWc && liveContents(tab) === sourceWc ? linkActivations.get(sourceWc.id) : null;
    if (!activation || activation.url !== url || !(Date.now() - activation.at <= IN_APP_ROUTE_ACTIVATION_MS)) return false;
    linkActivations.delete(sourceWc.id);
  }
  const owner = windowRuntimes.runtimeForTab(tab.id);
  if (!owner) return false;
  const destination = inAppRouteDestination(linkRouteDestination(url), { ...linkRouteHere(owner), private: tab.private });
  if (!destination) return false;
  // Out of the window-open handler first: the destination may need a window.
  setImmediate(() => externalUrlHandoff.openRouted(url, destination, { activate: disposition === 'foreground-tab' }));
  // Read out in the window the link left, so it's clear where it went.
  if (owner.window && !owner.window.isDestroyed()) {
    const name = linkRouteDestinationName(destination) ?? '';
    const where = destination.private ? mainI18n.t('settings.linkRoutes.destinationPrivate', { destination: name }) : name;
    stripSurfaces(owner).send('chrome:glance-status', mainI18n.t('linkRoutes.announce.opened', { destination: where }));
  }
  return true;
}

/** A rule destination's name as Settings writes it: the profile, or
 * "profile, Space". null when the profile is gone. */
function linkRouteDestinationName({ profileId, spaceId }) {
  const profile = localProfiles.getLocalProfile(profileId);
  if (!profile || !linkRouteLiveness.isLiveProfile(profileId)) return null;
  const space = spaceId ? withLocalProfile(profileId, () => namedWorkspaces.get(spaceId)?.name) : null;
  return space ? mainI18n.t('settings.linkRoutes.destinationSpace', { profile: profile.name, space }) : profile.name;
}

// Window focus order per runtime, for "the profile's most recently focused
// window". Main-process only.
const runtimeFocusSerials = new WeakMap();
let runtimeFocusSerial = 0;
let linkRouteSpaceSerial = 0;

const isLiveBrowserRuntime = (runtime) => windowRuntimes.all().includes(runtime)
  && !runtime.closing && !runtime.resident && !runtime.mini && runtime.window && !runtime.window.isDestroyed();

/** The window a routed link opens in (link-routes.js resolveRoutedRuntime):
 * a Space that isn't showing opens in a new window (D2); if that is refused
 * or fails, a new window of the Space's profile. */
function routedExternalRuntime(destination, preferred, { background = false } = {}) {
  return resolveRoutedRuntime(destination, preferred, {
    runtimes: windowRuntimes.all().filter(isLiveBrowserRuntime),
    focusOrder: (runtime) => runtimeFocusSerials.get(runtime) ?? 0,
    openSpace: (target) => openSpaceInProfile(target, { background }).runtime ?? null,
    openProfileWindow: (profileId) => newRoutedProfileRuntime(profileId, { background }),
  });
}

/** Open a Space of `profileId` without touching any window's tabs: bring
 * forward the window of that profile showing it, or open it in a new window
 * of that profile. Link routing and the Spaces menu share this one path
 * (spec 2026-11-19-spaces-across-profiles §5.1). Returns the controller's
 * result and, on success, the live window of that profile.
 * `background`: a link routed from a middle-click or Cmd/Ctrl-click (#1199)
 * shows a window it has to open without focusing it. */
function openSpaceInProfile({ profileId, spaceId }, { background = false } = {}) {
  if (!linkRouteLiveness.isLiveProfile(profileId)) return { result: { ok: false, error: 'profile-unavailable' }, runtime: null };
  // The controller needs only a profile and a lock id from its caller when
  // opening elsewhere; no window of this profile need exist yet.
  const caller = { id: `space-open-${++linkRouteSpaceSerial}`, profileId };
  let result;
  try {
    result = withLocalProfile(profileId, () => workspaceController.open(caller, spaceId, { newWindow: true }));
  } catch {
    return { result: { ok: false, error: 'activation-failed' }, runtime: null };
  }
  if (!result?.ok) return { result: result ?? { ok: false, error: 'activation-failed' }, runtime: null };
  broadcastWorkspacesUpdated();
  const target = windowRuntimes.all().find((runtime) => String(runtime.id) === result.windowId);
  if (!target) return { result, runtime: null };
  createMainWindow(target, { inactive: background });
  return { result, runtime: isLiveBrowserRuntime(target) && target.profileId === profileId ? target : null };
}

/** Create an empty Space in `profileId` and open it in a new window of that
 * profile. Tabs never change profile, so it always starts empty (spec §4.4). */
function createSpaceInProfile(profileId, name, { color, symbol } = {}) {
  if (!linkRouteLiveness.isLiveProfile(profileId)) return { ok: false, error: 'profile-unavailable' };
  const caller = { id: `space-create-${++linkRouteSpaceSerial}`, profileId };
  let result;
  try {
    result = withLocalProfile(profileId, () => workspaceController.create(caller, name, { newWindow: true, color, symbol }));
  } catch {
    return { ok: false, error: 'activation-failed' };
  }
  if (result?.ok || result?.workspaceId) broadcastWorkspacesUpdated();
  if (result?.ok) noteSpaceCreated(profileId);
  return result ?? { ok: false, error: 'activation-failed' };
}

/** Every Spaces menu lists other profiles by name: refresh them once a
 * profile is created, renamed or deleted. Returns `result` unchanged. */
function afterProfileChange(result) {
  Promise.resolve(result).then(() => broadcastWorkspacesUpdated()).catch(() => {});
  return result;
}

/** A Spaces action that brought ANOTHER window forward: close this window's
 * menu now, without handing focus back to its page. Left to the menu's own
 * close (or the overlay's blur), the refocus made this window key again and
 * the other window fell behind (found by F41-86 on the Mac Studio). */
function settleElsewhere(result) {
  if (result?.ok && result.windowId && result.windowId !== String(rt().id)) hideOverlay({ refocusContent: false });
}

/** The other profile a Spaces call names, or null for this window's own
 * profile (today's path, unchanged). */
function otherProfileTarget(opts) {
  const profileId = typeof opts?.profileId === 'string' ? opts.profileId : null;
  return profileId && profileId !== rt().profileId ? profileId : null;
}

// A new window of the profile holding just the routed link: no Start Page
// tab is added beside it (createRoutedTab selects the link). A macOS primary
// whose window was closed keeps its tabs: reopen it, as an unrouted link does.
function newRoutedProfileRuntime(profileId, { background = false } = {}) {
  if (primaryRuntime.profileId === profileId && windowRuntimes.all().includes(primaryRuntime)
    && !primaryRuntime.resident && (!primaryRuntime.window || primaryRuntime.window.isDestroyed())) {
    return primaryRuntime;
  }
  const runtime = windowRuntimes.createRuntime({ id: createWindowRuntimeId(), profileId });
  createMainWindow(runtime, { ensureStartTab: false, inactive: background });
  return runtime;
}

/** The Settings page's choices for a rule's destination: live profiles and
 * their Spaces, ids and names only. */
function linkRouteTargets() {
  const profiles = localProfiles.listLocalProfiles()
    .filter((profile) => linkRouteLiveness.isLiveProfile(profile.id))
    .map(({ id, name }) => ({ id, name }));
  const spaces = profiles.flatMap((profile) => withLocalProfile(profile.id, () => namedWorkspaces.list())
    .map((space) => ({ id: space.id, name: space.name, profileId: profile.id })));
  return { profiles, spaces };
}

function createRoutedTab(url, destination, options) {
  const id = createTab(url, { ...options, private: destination?.private === true });
  // A window opened for a routed link starts empty; an earlier URL of a
  // multi-URL handoff must still leave it showing a tab. Focusing the page
  // would make a window opened in the background the key window (macOS), so
  // only a focused window's page takes focus; a foreground link is activated
  // and its window revealed by the handoff afterwards.
  if (id && rt().activeTabId == null) setActiveTab(id, { focusContent: rt().window?.isFocused() === true });
  if (!id && !rt().tabOrder.length) {
    const start = createTab(newTabUrl());
    if (start) setActiveTab(start, { focusContent: false });
  }
  return id;
}

function openExternalUrls(urls) {
  if (urls?.length) launchHandedUrls = true;
  // Blanc Player opens each web address in its site's window, never through
  // Blanc's link routing or into an ordinary window.
  if (isPlayer()) return openPlayerUrls(urls);
  externalUrlHandoff.open(urls);
}

function openLocalHtmlFiles(paths) {
  if (paths?.length) launchHandedUrls = true;
  // Every Windows and Linux launch asks with whatever the command line held; an empty
  // list must not wait on (or log for) the ECS preview runtime.
  if (!paths?.length) return;
  if (drmSupport.enabled) {
    void drmSupport.openLocalFiles(paths).then(showLocalHtmlRefusals)
      .catch(() => console.warn('Local HTML preview could not open'));
    return;
  }
  externalUrlHandoff.openLocalFiles(paths);
}

// A refused file must say why: on Windows and Linux a second launch carrying a file
// deliberately doesn't raise Blanc, so without this nothing at all happens.
// Finder sends one open-file event per selected file, so refusals arriving
// together share one message.
let pendingLocalHtmlRefusals = null;
function showLocalHtmlRefusals(refused) {
  if (!refused?.length) return;
  console.warn('Local HTML preview refused', refused.map(({ error }) => refusalReason(error)).join(', '));
  if (pendingLocalHtmlRefusals) { pendingLocalHtmlRefusals.push(...refused); return; }
  pendingLocalHtmlRefusals = [...refused];
  setTimeout(() => {
    const batch = pendingLocalHtmlRefusals;
    pendingLocalHtmlRefusals = null;
    try {
      const options = { type: 'warning', ...localHtmlRefusalMessage(mainI18n.t, batch),
        buttons: [mainI18n.t('dialog.ok')], noLink: true };
      const win = BrowserWindow.getFocusedWindow();
      (win && !win.isDestroyed() ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options))
        .catch(() => {});
    } catch (error) { console.warn('Local HTML refusal message failed:', error.message); }
  }, 300);
}

// Shared across windows: only one pending external-app confirmation at a time.
const handOffToOs = createExternalHandoff({
  getWindow: () => hasLiveWindow() ? rt().window : null,
  getApplicationName: (url) => app.getApplicationNameForProtocol(url),
  showMessageBox: (parent, options) => dialog.showMessageBox(parent, options),
  openExternal: (url) => shell.openExternal(url),
  t: mainI18n.t,
});

// Electron navigation events do not expose a user-gesture bit. Native input
// events do, and unlike DOM events they cannot be synthesized by a web page.
// A fresh click or activation key permits one more page-initiated app prompt.
app.on('web-contents-created', (_event, wc) => {
  wc.on('before-mouse-event', (_inputEvent, mouse) => {
    if (mouse.type === 'mouseDown') handOffToOs.noteUserGesture();
  });
  wc.on('before-input-event', (_inputEvent, input) => {
    if (input.type === 'keyDown' && !input.isAutoRepeat
      && (input.key === 'Enter' || input.key === ' ')) handOffToOs.noteUserGesture();
  });
  // A link activation (routeInAppLink) never outlives its page.
  const id = wc.id;
  wc.once('destroyed', () => linkActivations.delete(id));
});

function flushExternalUrls() {
  externalUrlHandoff.flush();
}

function acceptPendingTabHandoff(destination = 'current-window') {
  if (!['current-window', 'new-window'].includes(destination)) {
    return { ok: false, error: 'invalid-destination' };
  }
  if (pendingTabHandoff?.state !== 'ready' || pendingTabHandoff.runtimeId !== rt().id) {
    return { ok: false, error: 'unavailable' };
  }
  const accepted = pendingTabHandoff;
  const result = openTabHandoffWindow({
    destination,
    reviewRuntime: rt(),
    profileId: accepted.profileId,
    handoffTabs: accepted.payload.tabs,
  });
  if (result.ok) {
    pendingTabHandoff = null;
    hideUtilitySheet({ refocusContent: false });
  }
  return result;
}

app.on('open-url', (event, url) => {
  event.preventDefault();
  const runtime = resolveExternalRuntime();
  withWindowRuntime(runtime, () => {
    if (queueTabHandoff(url)) return;
    openExternalUrls([url]);
  });
});

// Must be registered before ready: Finder and LaunchServices may deliver the
// first document while Electron is still starting. Conversion requires an
// existing regular HTML/XHTML file, and createTab requires the explicit
// allowLocalFile capability again before it will admit the resulting file URL.
app.on('open-file', (event, filePath) => {
  event.preventDefault();
  const runtime = resolveExternalRuntime();
  withWindowRuntime(runtime, () => openLocalHtmlFiles([filePath]));
});

// Must happen before app 'ready'.
registerPagesScheme();

const chromeMajor = process.versions.chrome?.split('.')[0];
const chromeFull = process.versions.chrome;
const chromeReducedVersion = chromeMajor ? `${chromeMajor}.0.0.0` : null;

function chromeLikeUserAgent(ua) {
  let next = ua
    .replace(/\sblanc\/[\d.]+/i, '')
    .replace(/\sElectron\/[\d.]+/, '');
  if (chromeReducedVersion) {
    next = next.replace(/Chrome\/[\d.]+/, `Chrome/${chromeReducedVersion}`);
  }
  return next;
}

// Strip Electron/app tokens and use Chrome's reduced UA form so sites see
// the same low-entropy UA shape as desktop Chrome.
app.userAgentFallback = chromeLikeUserAgent(app.userAgentFallback);

// Hide the FedCM API (and on macOS disable Catap loopback so display-share
// can use the older Screen & System Audio Recording path). Must happen
// Linux additionally disables WebRTC input-volume adjustment to avoid the
// measured loopback monitor attenuation. This also affects page microphones;
// simultaneous microphone/camera/system-audio remains a packaged release gate.
// before app 'ready'. Silently no-ops if Chromium retires a feature name
// (an Electron bump that brings back Google-login 400s should recheck here
// first — also see the CDP client-hints override and onBeforeSendHeaders
// fallback below). Chromium ships
// the JS surface (IdentityCredential) but Electron has no account-chooser
// UI behind it, so FedCM calls can only ever fail with "Error retrieving
// a token". Google Identity Services feature-detects the API, commits to
// the FedCM sign-in path, and after its popup completes dies at
// accounts.google.com/gis_transform with a 400 — "Sign in with Google"
// broken on every site using GIS. With the API absent, GIS falls back to
// its legacy popup flow, which works (see setWindowOpenHandler's
// 'new-window' handling). Comma-joined with any existing value: repeated
// disable-features switches replace, not merge, so appending blind would
// clobber argv flags (and a future second appendSwitch would drop FedCm).
const priorDisabledFeatures = app.commandLine.getSwitchValue('disable-features');
app.commandLine.appendSwitch(
  'disable-features',
  mergeDisabledFeatures(priorDisabledFeatures, [
    'FedCm',
    ...captureDisabledFeatures(process.platform),
  ])
);
// Before ready: Wayland sessions must not fall through to X11 ozone/capture.
applyLinuxCaptureOzone(app.commandLine);

// Override client-hints branding at the Chromium level via CDP so both HTTP
// Sec-CH-UA headers AND navigator.userAgentData.brands report Chrome.
// Google Identity Services checks brands client-side before opening the
// OAuth popup; onBeforeSendHeaders only patches HTTP headers and can't
// reach the JS-visible API under contextIsolation. The debugger session is
// lightweight, invisible (no infobar in Electron), and coexists with
// DevTools. Must be registered before app 'ready' so the very first
// webContents (the chrome window) is caught.
if (chromeMajor) {
  const greaseBrand = { brand: 'Not;A=Brand', version: '8' };
  const chromeBrands = [
    greaseBrand,
    { brand: 'Chromium', version: chromeMajor },
    { brand: 'Google Chrome', version: chromeMajor },
  ];
  const chromeFullVersionList = [
    { brand: greaseBrand.brand, version: `${greaseBrand.version}.0.0.0` },
    { brand: 'Chromium', version: chromeFull },
    { brand: 'Google Chrome', version: chromeFull },
  ];
  const uaMetadata = {
    brands: chromeBrands,
    fullVersionList: chromeFullVersionList,
    platform: chromeClientHintPlatform(),
    platformVersion: chromeClientHintPlatformVersion(),
    architecture: chromeClientHintArchitecture(),
    bitness: chromeClientHintBitness(),
    model: '',
    mobile: false,
    wow64: false,
  };
  app.on('web-contents-created', (_event, wc) => {
    try { wc.debugger.attach('1.3'); } catch { return; }
    wc.debugger.sendCommand('Emulation.setUserAgentOverride', {
      userAgent: app.userAgentFallback,
      userAgentMetadata: uaMetadata,
    }).catch(() => {});
    wc.debugger.on('detach', () => {});
  });
}

/** Privileged chrome must never become a general-purpose browser surface. */
function lockPrivilegedNavigation(wc, trustedUrl) {
  const allowOnlyExactMainFrame = (event) => {
    if (event.url !== trustedUrl || event.isMainFrame !== true) event.preventDefault();
  };
  wc.on('will-navigate', allowOnlyExactMainFrame);
  wc.on('will-frame-navigate', allowOnlyExactMainFrame);
  wc.on('will-redirect', allowOnlyExactMainFrame);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
}

// Window background behind everything so resizes and load flashes stay
// in-theme. The renderer gets the resolved appearance at the same time: a
// nativeTheme source change reaches prefers-color-scheme asynchronously, and
// without the push the untinted strip behind the Island visibly trails the
// Settings control.
const chromeBackgroundColor = (
  appearance = nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
) =>
  (appearance === 'dark' ? '#0e0e0e' : '#f4f4f1');
const resolvedThemeAppearance = () =>
  (nativeTheme.shouldUseDarkColors ? 'dark' : 'light');
let lastNativeThemeAppearance = resolvedThemeAppearance();
let appliedThemeSource = null;

function applyChromeThemeAppearance(appearance) {
  if (!hasLiveWindow()) return;
  const resolved = appearance === 'dark' || appearance === 'light'
    ? appearance
    : resolvedThemeAppearance();
  rt().window.setBackgroundColor(chromeBackgroundColor(resolved));
  stripSurfaces(rt()).send(
    'chrome:theme-appearance',
    resolved
  );
}

function beginChromeThemeAppearance(appearance) {
  if (!hasLiveWindow()) return;
  // An explicit target can paint immediately. "system" has no trustworthy
  // cross-platform resolved value until Electron removes the prior override,
  // but the renderer can still disable its transition before that happens.
  if (appearance === 'dark' || appearance === 'light') {
    rt().window.setBackgroundColor(chromeBackgroundColor(appearance));
  }
  stripSurfaces(rt()).send('chrome:theme-appearance', appearance ?? 'pending');
}

function refreshActivePageTintForThemeChange() {
  const generation = ++rt().themeTintRefreshGeneration;
  const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
  if (!tab || !shouldSamplePageTint(tab)) return;
  rt().pageTintController?.pause();

  // The captured top-edge pixels and meta theme-color both describe the old
  // color scheme. Drop them before the page repaints so the strip cannot keep
  // showing a stale site color during the handoff.
  const hadTint = !!(tab.pageBg || tab.themeColor);
  tab.pageBg = null;
  tab.themeColor = null;
  if (hadTint) broadcastTabs();
  scheduleSampleTint(tab);

  // Color-scheme media queries repaint asynchronously in the tab renderer.
  // Repaint requests share the single-flight controller. Its pause guard
  // invalidates old captures; these retries also recover if an early request
  // coincided with navigation or a not-yet-visible view.
  for (const delay of [32, 160, 400, 800]) {
    setTimeout(() => {
      if (generation !== rt().themeTintRefreshGeneration) return;
      scheduleSampleTint(tab);
    }, delay);
  }
}

// nativeTheme.themeSource drives prefers-color-scheme in every renderer —
// chrome UI, internal pages, and the web content itself see one theme.
function applyTheme() {
  const source = settings.getSettings().theme;
  // The settings listener runs for every preference write. Only a real theme
  // source change should invalidate and re-sample the active website tint.
  if (source === appliedThemeSource) return;
  appliedThemeSource = source;
  // Explicit choices are known before Electron does any native-theme work:
  // push them first so the strip can paint in the same interaction frame.
  // "system" must be resolved after removing the prior override.
  const explicitAppearance = source === 'dark' || source === 'light' ? source : null;
  forEachWindowRuntime(() => {
    beginChromeThemeAppearance(explicitAppearance);
    refreshActivePageTintForThemeChange();
  }, { liveOnly: true });
  nativeTheme.themeSource = source;
  if (!explicitAppearance) {
    forEachWindowRuntime(() => applyChromeThemeAppearance(), { liveOnly: true });
  }
}

function handleNativeThemeUpdated() {
  const appearance = resolvedThemeAppearance();
  forEachWindowRuntime(() => applyChromeThemeAppearance(appearance), { liveOnly: true });
  if (appearance === lastNativeThemeAppearance) return;
  lastNativeThemeAppearance = appearance;
  applyAppIcon();
  // Covers live OS appearance changes while the setting is "system". Explicit
  // app theme changes already invalidated before assigning themeSource; doing
  // it again here is harmless and keeps this path self-contained.
  forEachWindowRuntime(refreshActivePageTintForThemeChange, { liveOnly: true });
  // The shield popover's Dark website note depends on the appearance.
  forEachWindowRuntime(() => broadcastTabs(), { liveOnly: true });
}

// Swap the chosen macOS Dock icon. Windows uses one fixed Sunrise icon embedded
// into Blanc.exe by electron-builder. Every settings write and appearance
// change calls this; the applier skips the slow reload unless the icon the
// Dock would show changes.
let applyDockIcon;
function applyAppIcon({ force = false } = {}) {
  // Blanc Player shows its bundle's one icon and never swaps the Dock's.
  if (!appIconCatalogEnabled()) return;
  // getSettings() already falls back a stale retired icon id (hand-edited or
  // copied settings.json) to the default — nothing further to validate here.
  const { appIcon } = settings.getSettings();
  const developmentPreviewPath = !app.isPackaged && process.env.BLANC_DEV_DOCK_ICON_PREVIEW
    ? path.resolve(process.env.BLANC_DEV_DOCK_ICON_PREVIEW)
    : null;
  const developmentDarkPreviewPath = !app.isPackaged && process.env.BLANC_DEV_DOCK_ICON_DARK_PREVIEW
    ? path.resolve(process.env.BLANC_DEV_DOCK_ICON_DARK_PREVIEW)
    : null;
  applyDockIcon ??= createDockIconApplier({ app, nativeImage });
  applyDockIcon({
    appIcon,
    developmentPreviewPath,
    developmentDarkPreviewPath,
    darkAppearance: nativeTheme.shouldUseDarkColors,
    iconStyle: currentIconStyle(),
  }, { force });
}

// macOS 26's Icon & widget style (Default, Dark, Clear or Tinted). Only the
// bundle icon follows Clear and Tinted, so app-icon.js shows it in those
// styles. macOS sends apps no notice when the style changes, so Blanc looks
// again when it becomes active and every 10 s; reading the default is cheap,
// and the Dock is touched only when the style actually changed.
const ICON_STYLE_CHECK_MS = 10_000;
function currentIconStyle() {
  return process.platform === 'darwin'
    ? systemPreferences.getUserDefault('AppleIconAppearanceTheme', 'string')
    : null;
}
let lastIconStyle = null;
function watchIconStyle() {
  if (process.platform !== 'darwin' || !app.isPackaged) return;
  lastIconStyle = currentIconStyle();
  const refresh = () => {
    const style = currentIconStyle();
    if (style === lastIconStyle) return;
    lastIconStyle = style;
    applyAppIcon();
  };
  app.on('did-become-active', refresh);
  setInterval(refresh, ICON_STYLE_CHECK_MS).unref?.();
}

function developmentPreviewPath(environmentKey) {
  const rawPath = process.env[environmentKey];
  return !app.isPackaged && rawPath ? path.resolve(rawPath) : null;
}

const hasLiveWindow = () => !!rt().window && !rt().window.isDestroyed();

/** @type {Map<string, { id: string, view: WebContentsView, title: string, url: string, isLoading: boolean, canGoBack: boolean, canGoForward: boolean, favicon: string | null, bookmarked: boolean, blockedCount: number, private: boolean, pinned: boolean, muted: boolean, audible: boolean, pageBg: string | null, themeColor: string | null }>} */
const tabs = new Map();
// Dark websites (dark-websites-service.js). Stylesheet fetches use their own
// in-memory session so no cookies, cache or credentials are shared.
const darkWebsites = createDarkWebsitesService({
  ipcMain,
  nativeTheme,
  settings,
  getFetchSession: () => session.fromPartition('dark-websites-stylesheets'),
  forEachTabContents: (fn) => { for (const tab of tabs.values()) fn(liveContents(tab)); },
  // Ask the tab's own blocker, as if the page had requested the stylesheet,
  // so a blocked tracker stylesheet is not fetched for Dark Reader instead.
  // No tab or no provider yet fails closed.
  allowStylesheet: async (wc, url) => {
    const tab = tabs.get(tabIdByWebContentsId.get(wc.id));
    const provider = tab ? blockingProviders?.effectiveForTab(tab) : null;
    if (!provider) return false;
    const pageUrl = wc.getURL();
    const decision = await provider.decide('onBeforeRequest', {
      id: `dark-websites-${++darkWebsitesStylesheetSeq}`,
      url,
      method: 'GET',
      resourceType: 'stylesheet',
      webContentsId: wc.id,
      frame: wc.mainFrame,
      referrer: pageUrl,
      timestamp: Date.now(),
    });
    return !(decision?.cancel || decision?.redirectURL);
  },
});
let darkWebsitesStylesheetSeq = 0;

// Reader content has its own sandbox and never replaces a source tab's identity.
const readerMode = createReaderMode({
  ipcMain, t: mainI18n.t, tab: id => tabs.get(id),
  stringsScript: () => mainI18n.stringsScript(),
  owner: tab => windowRuntimes.runtimeForTab(tab.id),
  visible: tab => isVisiblePaneId(windowRuntimes.runtimeForTab(tab.id), tab.id),
  broadcast: tab => {
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (owner) withWindowRuntime(owner, () => scheduleBroadcastTabs());
  },
  changed: tab => {
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (!owner?.window || owner.window.isDestroyed()) return;
    withWindowRuntime(owner, () => {
      if (isVisiblePaneId(owner, tab.id)) {
        delete tab.splitRounded; delete tab.glanceRounded;
        setTabViewVisible(tab, true); attachTabViewToWindow(tab);
        resizeActiveView(); restackAboveTabViews(); presentationContents(tab)?.focus();
      }
      broadcastTabs();
    });
  },
  detach: (tab, view) => {
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (owner?.window && !owner.window.isDestroyed()) {
      const window = owner.window;
      const wc = liveViewContents(view);
      if (wc?.isFocused()) window.webContents.focus();
      const remove = () => {
        if (!window.isDestroyed() && window.contentView.children.includes(view)) window.contentView.removeChildView(view);
      };
      // Aura restores native focus during WebContents destruction. Keep the
      // hidden companion rooted until that stack returns, like ordinary tabs.
      if (process.platform !== 'darwin' && wc) wc.once('destroyed', () => setImmediate(remove));
      else remove();
    }
  },
  wire: (tab, wc, owner) => {
    tabIdByWebContentsId.set(wc.id, tab.id);
    wc.once('destroyed', () => tabIdByWebContentsId.delete(wc.id));
    installChromeShortcuts(wc, owner);
    watchCursorFor(wc, () => currentTabBounds(tab), fn => bindWindowRuntime(owner, fn));
  },
  focused: tab => {
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (owner) withWindowRuntime(owner, () => noteFocusedPane(owner, tab.id));
  },
  findResult: (tab, result) => {
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (owner && findTargetTabId(owner) === tab.id) owner.overlayView?.webContents.send('chrome:find-result', {
      activeMatchOrdinal: result.activeMatchOrdinal, matches: result.matches,
    });
  },
  openInGlance: (tab, url) => {
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (owner && webReaderLink(url)) return withWindowRuntime(owner, () => openLinkInGlance(tab, url));
  },
  openLink: (tab, url, disposition) => {
    if (!webReaderLink(url)) return;
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (!owner) return;
    withWindowRuntime(owner, () => {
      if (disposition === 'current-tab') {
        readerMode.exit(tab);
        liveContents(tab)?.loadURL(url).catch(() => {});
        return;
      }
      const id = createTab(url, { private: tab.private });
      if (disposition === 'new-window') moveTabToNewWindow(id);
      else if (disposition === 'foreground-tab') {
        if (foregroundOpenRole(owner, tab.id) === 'glance') void setGlanceTab(id).catch(() => {});
        else setActiveTab(id);
      }
    });
  },
  allowImage: async (tab, url) => {
    const wc = liveContents(tab);
    const provider = blockingProviders?.effectiveForTab(tab);
    if (!wc || !provider) return false;
    // Node's pinned-address transport cannot inherit Chromium proxy auth or
    // PAC routing. Omit the image instead of connecting around that policy.
    if (await wc.session.resolveProxy(url) !== 'DIRECT') return false;
    const decision = await provider.decide('onBeforeRequest', {
      id: `reader-image-${++readerImageSeq}`, url, method: 'GET', resourceType: 'image',
      webContentsId: wc.id, frame: wc.mainFrame, referrer: wc.getURL(), timestamp: Date.now(),
    });
    return !!decision && decision.cancel !== true && !decision.redirectURL;
  },
  resolveImageHost: async (tab, host) => {
    const wc = liveContents(tab);
    if (!wc) return [];
    const result = await wc.session.resolveHost(host);
    return (result?.endpoints ?? []).map(endpoint => ({ address: endpoint.address,
      family: require('node:net').isIP(endpoint.address) }));
  },
});
let readerImageSeq = 0;
function webReaderLink(url) { return require('./reader-model').webUrl(url) !== null; }
function presentationView(tab) { return readerMode.view(tab); }
function presentationContents(tab) { return liveViewContents(presentationView(tab)); }
async function toggleReaderMode(tab) {
  const ok = await readerMode.toggle(tab);
  if (!ok && tab && tabs.get(tab.id) === tab) {
    const owner = windowRuntimes.runtimeForTab(tab.id);
    if (owner?.window && !owner.window.isDestroyed()) dialog.showMessageBox(owner.window, {
      type: 'info', message: mainI18n.t('reader.unavailable'), buttons: [mainI18n.t('dialog.ok')],
    });
  }
  return ok;
}

/**
 * @typedef {object} SleepSnapshot
 * @property {import('electron').WebContentsView|null} view
 *   For a storage-bearing tab, its renderer-discarded view is retained until
 *   wake so Chromium's browser-process sessionStorage namespace survives. For
 *   an ordinary close teardown it is nulled by the 'destroyed' observer.
 * @property {Array<{url:string,title:string,pageState?:string}>} entries
 * @property {number} index
 * @property {boolean} droppedPageState
 */

/** MAIN-PROCESS ONLY. Never serialized or persisted: it can hold form values
 * and POST bodies, so it must never reach chrome renderers or crash reporting. */
const sleepSnapshots = new Map(); // Map<string /* tab.id */, SleepSnapshot>
// Delete on closeTab, a wake generation's final commit, and before quit. A
// macOS window close intentionally does NOT clear this Map: tabs survive dock
// reopen, and their recovery data must survive with them. Turning tabSleep off
// likewise changes policy only; it must not discard existing snapshots.

// wc.id of every parked (held) closed-tab view, process-wide. Consulted by
// the permission handlers via setHeldRequesterCheck — the tab record is gone
// by park time, so tabIdByWebContentsId cannot answer for a held page.
const heldWebContents = new Set();

// Evaluated in every frame of a tab. A programmatic password-manager fill fires
// no interaction events, so compare live controls with their defaults instead.
const DIRTY_PROBE_SOURCE = `(() => {
  try {
    const d = document;
    for (const el of d.querySelectorAll('input, textarea')) {
      if (el.type === 'checkbox' || el.type === 'radio') {
        if (el.checked !== el.defaultChecked) return { dirty: true };
      } else if (el.type === 'password') {
        if (el.value) return { dirty: true };
      } else if (el.value !== el.defaultValue) {
        return { dirty: true };
      }
    }
    for (const sel of d.querySelectorAll('select')) {
      for (const opt of sel.options) {
        if (opt.selected !== opt.defaultSelected) return { dirty: true };
      }
    }
    for (const el of d.querySelectorAll('[contenteditable]')) {
      if ((el.textContent || '').trim()) return { dirty: true };
    }
    if (d.designMode === 'on' && (d.body?.textContent || '').trim()) return { dirty: true };
    if (d.pictureInPictureElement) return { dirty: true };
    return {
      dirty: false,
      deepScrolled: window.scrollY > 3 * window.innerHeight,
      hasSessionStorage: !!window.sessionStorage?.length,
    };
  } catch {
    return { dirty: true };
  }
})()`;

/**
 * Is there work in this document a reload would destroy? Any frame that fails
 * to answer during the shared 250 ms budget is dirty by default.
 *
 * @returns {Promise<{dirty:boolean,hasSessionStorage:boolean}>}
 */
async function probeTabDirty(tab, wc) {
  // Our error page holds no recoverable work. It would otherwise fail safe on
  // its privileged frame and defeat the space-saving use case for dead tabs.
  if (typeof tab.url === 'string' && tab.url.startsWith('blanc://error')) {
    tab.deepScrolled = false;
    return { dirty: false, unsaved: false, hasSessionStorage: false };
  }

  let frames;
  try {
    frames = wc.mainFrame?.framesInSubtree ?? [];
  } catch {
    return { dirty: true, unsaved: true, hasSessionStorage: false };
  }
  if (frames.length === 0) return { dirty: true, unsaved: true, hasSessionStorage: false };

  // One budget for the complete frame tree, never 250 ms per iframe.
  const budget = new Promise((resolve) => setTimeout(() => resolve('timeout'), 250));
  const answers = await Promise.race([
    Promise.all(frames.map((frame) => {
      // The WebContents API reaches only its top frame; frame-level execution
      // makes cross-origin payment and SSO frames visible to the fail-safe rule.
      try { return frame.executeJavaScript(DIRTY_PROBE_SOURCE).catch(() => null); }
      catch { return Promise.resolve(null); }
    })),
    budget,
  ]);
  if (answers === 'timeout') return { dirty: true, unsaved: true, hasSessionStorage: false };

  let deepScrolled = false;
  let hasSessionStorage = false;
  for (const answer of answers) {
    if (!answer || typeof answer !== 'object') return { dirty: true, unsaved: true, hasSessionStorage: false };
    if (answer.dirty) return { dirty: true, unsaved: true, hasSessionStorage: false };
    if (answer.deepScrolled) deepScrolled = true;
    if (answer.hasSessionStorage) hasSessionStorage = true;
  }
  tab.deepScrolled = deepScrolled;
  // `unsaved` excludes deep scroll: a scroll position is not work the
  // Tab Archive (F52) must protect, only something Quiet Tabs can't restore.
  return { dirty: deepScrolled, unsaved: false, hasSessionStorage };
}

/** True while sleepTab has replaced a tab's listeners with its temporary
 * teardown pair. A concurrent user close cancels the sleep intent. */
let sleepTeardownInProgress = false;

/**
 * Release only the renderer process while retaining its WebContents. Chromium
 * keeps sessionStorage and navigation state in the browser process, so waking
 * this same contents is a reload without copying site data into Blanc.
 */
async function discardRendererKeepingStorage(tab, wc, owner, { broadcast, navEpoch }) {
  readerMode.forget(tab);
  const rendererIsExclusive = () => {
    try { return hasExclusiveRenderer(wc, webContents.getAllWebContents()); }
    catch { return false; }
  };
  if (!rendererIsExclusive()) return 'shared-renderer';
  if (await hasBeforeUnloadListener(wc)) return 'beforeunload';

  // The CDP inspection above is asynchronous. Repeat every mutable eligibility
  // check immediately before the irreversible renderer kill — including
  // capture, which a background tab can legitimately begin during the await,
  // and Glance, which can make the tab visible during it.
  if (!tabs.has(tab.id) || (tab.id === rt().activeTabId && !rt().resident) || tab.id === rt().glanceTabId
    || visibleSplitTabIds(rt()).includes(tab.id)
      || tab.navEpoch !== navEpoch || tab.isLoading
      || !tab.sleeping || !mayDiscardRenderer(tab) || liveContents(tab) !== wc
      // A mid-probe Move-Tab-to-New-Window re-homes the tab; the active/glance
      // checks above read the runtime that STARTED this sleep, so they would
      // miss a tab that is now the destination window's visible page.
      || windowRuntimes.runtimeForTab(tab.id) !== rt()
      || !rendererIsExclusive()) return 'changed-during-check';

  const wcId = wc.id;
  const quieted = await new Promise((resolve) => {
    let settled = false;
    let timer;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      wc.removeListener('render-process-gone', onGone);
      resolve(value);
    };
    const onGone = bindWindowRuntime(owner, () => finish(true));
    wc.once('render-process-gone', onGone);
    timer = setTimeout(() => finish(false), 5000);
    // On Linux this is a SIGKILL from the main process; the crash request
    // Electron sends there can leave a sandboxed renderer running (see
    // terminateRenderer).
    try { terminateRenderer(wc); } catch { finish(false); }
  });

  if (!quieted) return 'renderer-survived';
  if (!tabs.has(tab.id)) return 'tab-gone';
  tab.view = null;
  tab.asleep = true;
  tab.sleeping = false;
  tab.blockedCount = 0;
  tab.audible = false;
  tab.isLoading = false;
  tab.pageBg = null;
  tab.themeColor = null;
  // The discarded document's capture anchors die with its renderer — a woken
  // document must not inherit report eligibility without a fresh grant. The
  // normal render-process-gone clear deliberately skips sleeping tabs.
  if (tab.captureRecord) clearCaptureState({ kind: 'tab', tab, record: tab.captureRecord });
  tabIdByWebContentsId.delete(wcId);
  lastMainFrameMethod.delete(wcId);
  if (broadcast) broadcastTabs();
  return true;
}

/**
 * Discard one tab's renderer. This is best-effort only: it never throws or
 * wakes a tab, and any uncertain precondition leaves the tab awake.
 *
 * @returns {Promise<boolean>} true exactly when destruction was observed
 */
/** Quiets in flight, by tab id: a switch back to a set-aside space waits for
 * one to settle before showing the tab (D22), since setActiveTab refuses a
 * tab mid-teardown. */
const sleepsInFlight = new Map();
function sleepTab(id, options) {
  return singleFlight(sleepsInFlight, id, () => quietTab(id, options));
}
const quietRefusals = new Map();
async function quietTab(id, { broadcast = true } = {}) {
  const refuse = (reason) => { quietRefusals.set(id, reason); return false; };
  const tab = tabs.get(id);
  const wc = liveContents(tab);
  if (!tab || !wc || tab.asleep || tab.sleeping || tab.waking) return refuse('not-live');
  // Quieting discards the renderer the hint was probed in.
  fillHintScheduler?.clearTab(tab);

  const epochAtProbe = tab.navEpoch;
  let snapshot;
  try {
    const nav = wc.navigationHistory;
    snapshot = trimSnapshot(nav.getAllEntries(), nav.getActiveIndex(), { private: !!tab.private });
  } catch {
    return refuse('no-history');
  }
  if (!snapshot) return refuse('no-snapshot');

  let probe = { dirty: true, hasSessionStorage: false };
  try { probe = await probeTabDirty(tab, wc); } catch {}
  if (probe.dirty) return refuse('dirty');

  // The probe has an async frame budget; validate synchronously immediately
  // before teardown so it can never discard a tab the user just activated —
  // one that began CAPTURING after candidate selection, or one that became
  // the visible Glance reference while an earlier candidate's probe awaited.
  if (!tabs.has(id) || (id === rt().activeTabId && !rt().resident) || id === rt().glanceTabId
    || visibleSplitTabIds(rt()).includes(id)
      || tab.navEpoch !== epochAtProbe
      || tab.isLoading || tab.sleeping || !mayDiscardRenderer(tab) || !liveContents(tab)
      // Same moved-tab blind spot as the sessionStorage path: the runtime
      // that started this sleep no longer owns a tab moved mid-probe.
      || windowRuntimes.runtimeForTab(id) !== rt()) return refuse('changed-during-probe');

  if (snapshot.droppedPageState) {
    console.debug(`[quiet-tabs] ${id}: page state dropped (oversized or private)`);
  }
  if (sleepSnapshots.size >= MAX_SLEEP_SNAPSHOTS) {
    console.debug('[quiet-tabs] snapshot ceiling reached; refusing to quiet further tabs');
    return refuse('snapshot-ceiling');
  }

  // Keep the old view only until Chromium confirms destruction. Merely dropping
  // the JS reference does not reclaim its renderer.
  sleepSnapshots.set(id, {
    view: tab.view,
    entries: snapshot.entries,
    index: snapshot.index,
    droppedPageState: snapshot.droppedPageState,
  });
  tab.sleeping = true;
  const owner = windowRuntimes.runtimeForTab(id) ?? primaryRuntime;

  // Closing a WebContents destroys its sessionStorage namespace. Real sites
  // use that storage routinely, so retain the contents and kill only its
  // exclusive renderer. A beforeunload listener or any uncertainty refuses
  // this path instead of bypassing a page's unload protection.
  if (probe.hasSessionStorage) {
    const quieted = await discardRendererKeepingStorage(tab, wc, owner, {
      broadcast,
      navEpoch: epochAtProbe,
    });
    if (quieted === true) { quietRefusals.delete(id); return true; }
    tab.sleeping = false;
    sleepSnapshots.delete(id);
    return refuse(`storage:${quieted}`);
  }

  readerMode.forget(tab);
  sleepTeardownInProgress = true;
  const wcId = wc.id;
  // Remove Blanc's stale-document listeners, but preserve Electron's own.
  // Electron can deliver queued visibility work after close() destroys the
  // native object; blanket listener removal turns that into the uncaught
  // BrowserWindow.visibilityChanged "Object has been destroyed" exception.
  unwireTabView(wc);

  let aborted = false;
  let teardownTimeout;
  let destroyedHandler;
  let preventUnloadHandler;
  const outcome = await new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };

    destroyedHandler = bindWindowRuntime(owner, () => {
      tab.view = null;
      tab.asleep = true;
      tab.sleeping = false;
      tab.blockedCount = 0;
      tab.audible = false;
      tab.isLoading = false;
      tab.pageBg = null;
      tab.themeColor = null;
      // unwireTabView() above removed the normal render-process-gone capture
      // clear; the discarded document's anchors must not survive into
      // whatever a wake later loads.
      if (tab.captureRecord) clearCaptureState({ kind: 'tab', tab, record: tab.captureRecord });
      const record = sleepSnapshots.get(id);
      if (record) record.view = null;
      tabIdByWebContentsId.delete(wcId);
      lastMainFrameMethod.delete(wcId);
      finish('quiet');
    });
    wc.once('destroyed', destroyedHandler);

    // Polarity matters: this fires when the page objects to unload. Calling
    // preventDefault here would override that objection and destroy the tab.
    preventUnloadHandler = () => {
      aborted = true;
      finish('aborted');
    };
    wc.once('will-prevent-unload', preventUnloadHandler);

    wc.close({ waitForBeforeUnload: true });
    // A wedged renderer must not remain permanently `sleeping`.
    teardownTimeout = setTimeout(() => finish('unresponsive'), 5000);
  });
  clearTimeout(teardownTimeout);

  if (outcome === 'quiet') {
    sleepTeardownInProgress = false;
    quietRefusals.delete(id);
    if (broadcast) broadcastTabs();
    return true;
  }

  // An unload objection or timeout leaves the WebContents alive. Remove the
  // temporary teardown observers before reinstalling the ordinary tab set.
  if (!wc.isDestroyed()) {
    wc.removeListener('destroyed', destroyedHandler);
    wc.removeListener('will-prevent-unload', preventUnloadHandler);
  }

  // Restore the ordinary listener set after the temporary teardown pair. A
  // user close during this interval sets the global flag false and wins.
  tab.sleeping = false;
  sleepSnapshots.delete(id);
  const stillThere = sleepTeardownInProgress && tabs.has(id) && liveContents(tab);
  sleepTeardownInProgress = false;
  if (stillThere) {
    wireTabView(tab, tab.view, {
      owner: windowRuntimes.runtimeForTab(id) ?? primaryRuntime,
      adopted: false,
    });
  }
  console.debug(`[quiet-tabs] ${id}: teardown ${outcome} — left awake${aborted ? ' (beforeunload)' : ''}`);
  return refuse(`teardown:${outcome}`);
}

/** Downgrade a held entry to its snapshot: destroy the view (unless the
 *  renderer already died), clear the registry, cancel the hold timer. Safe
 *  to call twice and from the firewall's own destroyed handler. */
function downgradeHeldEntry(entry) {
  clearTimeout(entry.holdTimer);
  entry.holdTimer = null;
  if (entry.wcId != null) heldWebContents.delete(entry.wcId);
  entry.wcId = null;
  const view = entry.view;
  entry.view = null;
  entry.heldAt = null;
  const wc = view?.webContents;
  if (wc && !wc.isDestroyed()) {
    // The held firewall is Blanc-owned and recorded exactly. Preserve every
    // Electron-owned listener through close() so queued visibility teardown
    // cannot call BrowserWindow.visibilityChanged on a destroyed object.
    removeHeldFirewall(entry, wc);
    wc.close();
  } else {
    entry.firewallListeners = null;
  }
  // NO rt()/broadcast here: the before-quit sweep calls this while iterating
  // every runtime OUTSIDE any bindWindowRuntime scope (acceptance mode makes
  // that throw; production would resolve the wrong window). Callers that
  // clear a held marker the panel is showing broadcast themselves, bound.
}

/** Held-state firewall (spec §3.4): a parked page keeps executing for the
 *  grace window with no tab record, so it must never be left bare. Every
 *  Electron callback is bound to the owning window runtime — a crash or
 *  expiry in a background window must never resolve through the focused
 *  fallback and mutate the wrong window (the downloads.js/capture rule). */
function installHeldFirewall(entry, wc, owner) {
  // Method-installed, NOT an EventEmitter listener — listener removal never
  // clears the one wireTabView set. Without this a held page could
  // window.open into a boundToTab closure over a deleted record.
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  // Every firewall listener is recorded on the entry so the adoption unpark
  // can remove EXACTLY this set (removeHeldFirewall) — never a name-based
  // strip, which took out Electron's own listeners in both directions
  // (window-open pipeline SIGSEGV; visibilityChanged destroyed-object throw).
  entry.firewallListeners = [];
  const guard = (event, handler, { once = false } = {}) => {
    if (once) wc.once(event, handler);
    else wc.on(event, handler);
    entry.firewallListeners.push([event, handler]);
  };
  // Hidden parked guests cannot deliver an accelerator to the active window.
  // This denies commands without retaining the removed active tab handlers.
  guard('before-input-event', (event, input) => {
    if (matchBrowserShortcut(input)) event.preventDefault();
  });
  // Frozen at close: main-frame navigation is refused outright. Subframes
  // are left alone so the page survives restore intact (§3.4).
  guard('will-navigate', (event) => { if (event.isMainFrame) event.preventDefault(); });
  guard('will-redirect', (event) => { if (event.isMainFrame) event.preventDefault(); });
  // A video can BEGIN during the hold; the restored tab must not be
  // quietable mid-playback. Writes to the entry, never a tab record.
  guard('media-started-playing', () => { entry.seed.usedMedia = true; });
  // A crashed renderer does not destroy its WebContents; without these the
  // restore path would re-attach a sad-tab instead of using the snapshot.
  const downgrade = bindWindowRuntime(owner, () => {
    downgradeHeldEntry(entry);
    // The renderer's reopen state just changed; downgradeHeldEntry itself
    // must stay callable from unbound teardown, so the bound caller broadcasts.
    if (hasLiveWindow()) scheduleBroadcastTabs();
  });
  guard('render-process-gone', downgrade);
  guard('destroyed', downgrade, { once: true });
}

/** Adoption unpark: remove exactly the firewall's recorded listeners. The
 *  deny setWindowOpenHandler needs no removal — wireTabView re-installs the
 *  tab handler over it. */
function removeHeldFirewall(entry, wc) {
  for (const [event, handler] of entry.firewallListeners ?? []) {
    wc.removeListener(event, handler);
  }
  entry.firewallListeners = null;
}

/** Park a closing tab's live view into its closed entry (Tier 0). Returns
 *  false on any uncertainty; the caller then destroys normally (Tier 1).
 *  Called only from closeTab, where rt() is the verified owner. */
function parkTabView(tab, entry) {
  const wc = liveContents(tab);
  if (!wc) return false;
  // Final synchronous guard, same shape as sleepTab's: capture state can
  // change between eligibility selection and this call (§5.1a).
  if (!mayParkTabView(tab)) return false;
  const owner = rt();
  const view = tab.view;
  // Registry FIRST, then strip, then firewall: no instant exists in which a
  // request resolves against neither the tab record nor the firewall (§3.4).
  heldWebContents.add(wc.id);
  unwireTabView(wc); // exact removal of wireTabView's set; Electron's stay
  installHeldFirewall(entry, wc, owner);
  view.setVisible(false);
  wc.setAudioMuted(true);
  entry.view = view;
  entry.wcId = wc.id;
  entry.heldAt = Date.now();
  // The timer fires, but the pure policy decides: runtime expiry goes
  // through expireHolds so the tested function is the production truth —
  // and an entry already downgraded early (newer hold, crash) is simply
  // not due when the sweep runs.
  entry.holdTimer = setTimeout(bindWindowRuntime(owner, () => {
    entry.holdTimer = null;
    const due = new Set(expireHolds(owner.closedEntries ?? [], { now: Date.now() }));
    let downgraded = false;
    for (const candidate of owner.closedEntries ?? []) {
      if (due.has(candidate.id)) {
        downgradeHeldEntry(candidate);
        downgraded = true;
      }
    }
    // Bound caller broadcasts (see downgradeHeldEntry's no-rt() contract).
    if (downgraded && hasLiveWindow()) scheduleBroadcastTabs();
  }), CLOSED_GRACE_MS);
  tabIdByWebContentsId.delete(wc.id);
  lastMainFrameMethod.delete(wc.id);
  return true;
}

/** `/sleep`: quiet every eligible background tab now. It bypasses only the
 * idle threshold; the ordinary safety predicate and teardown revalidation
 * remain authoritative. */
// Help → Invite a Friend… and /invite: a prefilled email in the person's own
// mail app (invite-friend.js), or the invite on the clipboard without one.
// On Linux, shell.openExternal resolves even when no app takes the link, so
// xdg-open's own exit status decides (xdg-open.js).
function inviteFriendNow() {
  return inviteFriend({
    t: mainI18n.t,
    openExternal: (url) => (process.platform === 'linux' ? xdgOpen(url) : shell.openExternal(url)),
    writeClipboard: (text) => clipboard.writeText(text),
  });
}

// The last Blanc for Intel Macs says so once per version, once startup has
// settled, and never over a new profile's setup. A check by hand says it again
// when there is a Blanc 2 this Mac can't run.
const thisComputer = () => ({
  platform: process.platform, arch: process.arch, translated: app.runningUnderARM64Translation === true, flavor: FLAVOR,
});
const inFrontWindow = (work) => withWindowRuntime(focusedRuntime ?? primaryRuntime, work);
function askOnFrontWindow(options) {
  const win = (focusedRuntime ?? primaryRuntime)?.window;
  return win && !win.isDestroyed() ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
}
function tellIntelMac() {
  return showIntelNotice({
    t: mainI18n.t,
    showDialog: askOnFrontWindow,
    openFavorites: () => inFrontWindow(() => openInternalPage('blanc://bookmarks/')),
  });
}
function scheduleIntelNotice() {
  if (!app.isPackaged || !settings.isFirstRunComplete() || !isIntelMac(thisComputer())) return;
  const store = new JsonStore('intel-notice', { version: '' });
  if (!shouldShowIntelNotice({ ...thisComputer(), seen: store.data.version === app.getVersion() })) return;
  setTimeout(() => {
    if (isQuitting || !hasLiveWindow()) return;
    store.update((data) => { data.version = app.getVersion(); });
    tellIntelMac().catch(() => {});
  }, REMINDER_DELAY_MS).unref?.();
}

// Blanc 2 (blanc-2-move.js) on Linux, where it is a package beside this file.
let blanc2Store = null;
const ensureBlanc2Store = () => (blanc2Store ??= new JsonStore('blanc-2-move', { place: null, declinedAt: 0, failed: null, installedAskedAt: 0 }));
const blanc2Installed = () => blanc2Linux.isInstalled(fs.existsSync);
function linuxPackageFamily() {
  for (const file of ['/etc/os-release', '/usr/lib/os-release']) {
    try { return blanc2Linux.packageFamily(fs.readFileSync(file, 'utf8')); } catch { /* the next one */ }
  }
  return null;
}
// This Blanc closes first, so Blanc 2 finds everything saved.
const openBlanc2 = createAppRestarter({
  app, webContents, onCancelled: endCancelledRestart,
  relaunch: () => {
    spawn(blanc2Linux.LAUNCHER, [], { detached: true, stdio: 'ignore', env: cleanRelaunchEnvironment(process.env) })
      .on('error', () => {}).unref();
  },
});
const tellBlanc2Installed = () => blanc2Linux.showInstalled({
  t: mainI18n.t, showDialog: askOnFrontWindow, appImage: process.env.APPIMAGE, openBlanc2,
});
async function instructBlanc2({ asked, ...words }) {
  // At launch scheduleBlanc2InstalledNotice says it, whoever's turn it is.
  if (blanc2Installed()) return asked ? tellBlanc2Installed() : undefined;
  return blanc2Linux.showInstructions({
    ...words,
    family: linuxPackageFamily(),
    t: mainI18n.t,
    showDialog: askOnFrontWindow,
    copy: (text) => clipboard.writeText(text),
    openDownload: () => inFrontWindow(() => setActiveTab(createTab('https://blanc.day/download'), { focusContent: true })),
  });
}
function scheduleBlanc2InstalledNotice() {
  if (process.platform !== 'linux' || !app.isPackaged || isPlayer()) return;
  setTimeout(() => {
    const store = ensureBlanc2Store();
    if (isQuitting || !hasLiveWindow() || !blanc2Linux.installedNoticeDue({
      platform: process.platform, appImage: process.env.APPIMAGE, installed: blanc2Installed(), askedAt: store.data.installedAskedAt, now: Date.now(),
    })) return;
    store.update((data) => { data.installedAskedAt = Date.now(); });
    tellBlanc2Installed().catch(() => {});
  }, REMINDER_DELAY_MS).unref?.();
}

// The menu has no palette to show /invite's notice in, so a copied invite
// gets the same words in a native dialog on the focused window.
function inviteFriendFromMenu() {
  inviteFriendNow().then((result) => {
    if (result !== 'copied') return;
    const win = (focusedRuntime ?? primaryRuntime)?.window;
    const t = mainI18n.t;
    const options = { type: 'info', message: t('slash.invite.copied'), buttons: [t('dialog.ok')], noLink: true };
    return win && !win.isDestroyed() ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
  }).catch(() => {});
}

async function sleepBackgroundTabsNow() {
  if (isQuitting || sessionPersistenceSuspended || startupNavigationGateActive || !net.isOnline()) {
    return [];
  }
  const runtime = rt();
  const list = runtime.tabOrder.map((tid) => tabs.get(tid)).filter(Boolean);
  const permissionPendingTabIds = new Set(
    [...runtime.permissionPrompts.values()].map((pending) => pending?.tabId).filter(Boolean)
  );
  const ids = sleepCandidates(list, {
    now: Date.now(),
    thresholdMs: null,
    activeTabId: runtime.activeTabId,
    ignoreThreshold: true,
    snapshotCount: sleepSnapshots.size,
    permissionPendingTabIds,
    popupChildCounts,
    visibleTabIds: new Set([runtime.glanceTabId, ...visibleSplitTabIds(runtime)].filter(Boolean)),
  });
  const quieted = [];
  for (const id of ids) {
    if (await sleepTab(id, { broadcast: false })) quieted.push(id);
  }
  if (quieted.length) broadcastTabs();
  return quieted;
}

/** Wakes deferred because the startup gate would otherwise cancel restore() and
 * replay a plain URL load, losing the retained history snapshot. */
const pendingWakes = new Set();

function commitWake(tab, generation) {
  if (tab.wakeGeneration !== generation) return false;
  tab.asleep = false;
  tab.waking = false;
  tab.lastActiveAt = Date.now();
  sleepSnapshots.delete(tab.id);
  broadcastTabs();
  return true;
}

async function failWake(tab, generation, { failedUrl = tab.url } = {}) {
  if (tab.wakeGeneration !== generation) return false;
  const wc = liveContents(tab);
  // An inert tab never gets an error page offering to load its page: it
  // stays as it is (document-policy.js).
  if (wc && !tab.inert) {
    const q = new URLSearchParams({
      url: failedUrl ?? '', code: 'wake-failed',
      desc: mainI18n.t('error.reloadFailed'), title: tab.title ?? '',
    });
    const destination = `blanc://error/?${q}`;
    await wc.loadURL(destination).catch(() => {});
  }
  if (tab.wakeGeneration !== generation) return false;
  tab.asleep = false;
  tab.waking = false;
  tab.lastActiveAt = Date.now();
  sleepSnapshots.delete(tab.id);
  broadcastTabs();
  return false;
}

/** Turn a void reload/history action into the same main-frame completion
 * promise loadURL/restore provide. Listeners are installed before action(). */
function waitForRetainedNavigation(wc, action) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const cleanup = () => {
      wc.removeListener('did-finish-load', onFinish);
      wc.removeListener('did-fail-load', onFail);
      wc.removeListener('destroyed', onDestroyed);
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };
    const onFinish = () => finish(resolve);
    const onFail = (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === -3) return;
      finish(reject, new Error(`${errorDescription || 'Navigation failed'}: ${validatedURL || ''}`));
    };
    const onDestroyed = () => finish(reject, new Error('WebContents destroyed during wake'));
    wc.once('did-finish-load', onFinish);
    wc.on('did-fail-load', onFail);
    wc.once('destroyed', onDestroyed);
    try { action(); } catch (error) { finish(reject, error); }
  });
}

/**
 * Rebuild a quiet tab inside a wake generation. The synchronous prefix makes
 * a new view visible to same-turn activation callers before this promise is
 * awaited; restore() or the direct navigation below is then its first load.
 */
async function wakeTab(id, { navigateTo = null, atIndex = null } = {}) {
  const tab = tabs.get(id);
  if (!tab) return false;
  if (!tab.asleep) return true;
  if(tab.sharedPendingNav){navigateTo??=tab.sharedPendingNav;delete tab.sharedPendingNav;}
  // A page-opened tab is never rebuilt with its own page (document-policy.js):
  // its view only ever shows Blanc's explanation page, whatever was asked.
  if (tab.inheritsDocumentPolicy && !tab.inert) tab.inert = true;
  // A plain wake while one is under way joins it (below) rather than
  // starting the explanation page's load over.
  const joinsWake = tab.waking && !!liveContents(tab) && navigateTo === null && atIndex === null;
  if (tab.inert && !joinsWake) {
    navigateTo = documentPolicy.inertPageUrl(persistableUrl(tab.url), tab.title);
    atIndex = null;
  }
  if (startupNavigationGateActive) {
    pendingWakes.add(id);
    return false;
  }

  const owner = windowRuntimes.runtimeForTab(id) ?? primaryRuntime;
  const stored = sleepSnapshots.get(id);
  // An inert local-file record never replays history or moves within it: it
  // only reloads its placeholder (a retained view keeps its renderer handoff).
  const inert = isInertRecord(tab);
  if (inert) atIndex = null;
  const snapshot = inert && stored ? { ...stored, entries: [] } : stored;
  let wc;
  let generation;
  let retained = false;

  // An activation often immediately follows another wake-triggering action
  // (notably openInternalPage). Coalesce a plain wake onto its live view;
  // an explicit navigation/back-forward supersedes the pending first load in
  // that same view. Starting another WebContentsView here would leak the
  // first renderer while its stale generation quietly resolves.
  const wakingContents = tab.waking ? liveContents(tab) : null;
  if (wakingContents) {
    if (navigateTo === null && atIndex === null) return true;
    wc = wakingContents;
    generation = ++tab.wakeGeneration;
  } else {
    const retainedView = snapshot?.view;
    const retainedContents = retainedView?.webContents;
    retained = !!retainedContents && !retainedContents.isDestroyed();
    const view = retained ? retainedView : createTabView(tab);
    // A retained view reloads into a new renderer; createTabView primes its own.
    if (retained) primeTabLoadingBackground(view, tab);
    tab.view = view;
    if (!retained) wireTabView(tab, view, { owner, adopted: false });
    rootManagedExtensionView(tab);
    wc = view.webContents;
    watchUblockPopupOutsideContents(tab);
    tabIdByWebContentsId.set(wc.id, id);
    wc.setAudioMuted(effectiveTabMuted(tab));
    wc.setWebRTCIPHandlingPolicy(webrtcPolicyFor(settings.getSettings().webrtcPolicy));
    tab.waking = true;
    generation = ++tab.wakeGeneration;
  }

  let first;
  if (navigateTo) {
    // A direct navigation and restore() are mutually exclusive; this consumes
    // the recovery snapshot without restoring it first.
    sleepSnapshots.delete(id);
    first = wc.loadURL(navigateTo);
  } else if (retained) {
    if (atIndex === null) {
      first = waitForRetainedNavigation(wc, () => wc.reload());
    } else {
      const index = Math.max(0, Math.min(snapshot.entries.length - 1, atIndex));
      first = waitForRetainedNavigation(wc, () => wc.navigationHistory.goToIndex(index));
    }
  } else if (snapshot?.entries.length) {
    const index = atIndex === null
      ? snapshot.index
      : Math.max(0, Math.min(snapshot.entries.length - 1, atIndex));
    first = wc.navigationHistory.restore({ entries: snapshot.entries, index });
  } else {
    first = wc.loadURL(tab.url);
  }

  try {
    await first;
    return commitWake(tab, generation);
  } catch {
    if (tab.wakeGeneration !== generation) return false;
    // Exactly one fallback, only after restore rejects. A rejected plain load
    // gets its error page, not an unbounded retry loop.
    const canFallBack = !navigateTo && !!snapshot?.entries.length;
    if (!canFallBack) {
      return failWake(tab, generation, { failedUrl: navigateTo ?? tab.url });
    }
    const live = liveContents(tab);
    if (!live) return failWake(tab, generation);
    try {
      await live.loadURL(tab.url);
      return commitWake(tab, generation);
    } catch {
      return failWake(tab, generation);
    }
  }
}

// ─── Quiet Tabs sweep (spec §4.3) ────────────────────────────────────────
const SLEEP_SWEEP_INTERVAL_MS = 30_000;

/** Acceptance-only threshold override, in ms (or null to follow settings). */
let sleepThresholdOverrideMs = null;
/** Wall-clock time of the previous sweep, for the clock-jump check. */
let lastSleepSweepAt = 0;

/** The idle threshold now in force, in ms, or null for "never auto-quiet". */
function currentSleepThresholdMs() {
  if (sleepThresholdOverrideMs !== null) return sleepThresholdOverrideMs;
  const key = settings.getSettings().tabSleep;
  // Deliberately not `?? DEFAULT`: 'off' maps to null, and `??` would turn
  // the user's explicit Off into the default delay. Presence is the test.
  return Object.hasOwn(TAB_SLEEP_DELAY_MS, key)
    ? TAB_SLEEP_DELAY_MS[key]
    : TAB_SLEEP_DELAY_MS['1h']; // the setting ships in a later phase
}

/** Ids of tabs with a permission prompt still open in this runtime. */
function permissionPendingTabIds() {
  const ids = new Set();
  for (const pending of rt().permissionPrompts.values()) {
    if (pending?.tabId) ids.add(pending.tabId);
  }
  return ids;
}

/** Re-stamp every background tab as "active just now" (clock-jump / resume). */
function restampBackgroundTabs() {
  const now = Date.now();
  for (const tab of tabs.values()) {
    if (tab.id === rt().activeTabId || tab.asleep) continue;
    tab.lastActiveAt = now;
  }
}

/**
 * One sequential pass of the idle sweep. Its result lets the acceptance
 * harness drive this real path rather than a reimplementation.
 *
 * @param {object} [opts]
 * @param {boolean} [opts.ignoreThreshold=false] `/sleep`: skip only the wait
 * @returns {Promise<{quieted: string[], skippedReason: string|null}>}
 */
async function runSleepSweep({ ignoreThreshold = false } = {}) {
  const skip = (reason) => ({ quieted: [], skippedReason: reason });
  if (isQuitting) return skip('quitting');
  if (sessionPersistenceSuspended) return skip('persistence-suspended');
  if (startupNavigationGateActive) return skip('startup-gate');
  // Wake is a network re-fetch; do not discard work we cannot bring back.
  if (!net.isOnline()) return skip('offline');

  const now = Date.now();
  // Wall-clock lastActiveAt would make every tab look idle after a suspended
  // laptop wakes. Re-stamp instead of probing a burst of just-resumed pages.
  if (lastSleepSweepAt && now - lastSleepSweepAt > 2 * SLEEP_SWEEP_INTERVAL_MS) {
    lastSleepSweepAt = now;
    restampBackgroundTabs();
    return skip('clock-jump');
  }
  lastSleepSweepAt = now;

  const tabList = rt().tabOrder.map((id) => tabs.get(id)).filter(Boolean);
  const candidates = sleepCandidates(tabList, {
    now,
    thresholdMs: currentSleepThresholdMs(),
    activeTabId: rt().activeTabId,
    ignoreThreshold,
    snapshotCount: sleepSnapshots.size,
    maxSnapshots: MAX_SLEEP_SNAPSHOTS,
    permissionPendingTabIds: permissionPendingTabIds(),
    popupChildCounts,
    visibleTabIds: new Set([rt().glanceTabId, ...visibleSplitTabIds(rt())].filter(Boolean)),
  });

  const quieted = [];
  for (const id of candidates) {
    // Sequential, not Promise.all: sleepTab re-validates the active tab, and
    // a concurrent burst of dirty probes is precisely what resume avoids.
    if (await sleepTab(id)) quieted.push(id);
  }
  // sleepTab broadcasts every actual transition; an empty sweep stays silent.
  return { quieted, skippedReason: null };
}
// ---- Tab Archive (F52) ------------------------------------------------------
// Idle loose tabs close into the profile's Archive. Pure policy lives in
// tab-archive.js; the store in archive.js. See
// docs/superpowers/specs/2026-10-19-tab-archive-design.md.

/** Set only by the acceptance hook, whose synthetic first-run status stands
 *  for a fresh profile while the test profile has completed first run. */
let firstRunPendingForTest = false;
function firstRunPending() {
  return !settings.isFirstRunComplete() || firstRunPendingForTest;
}

/** Nothing is archived before this wall-clock time: launch, resume and a
 *  change to the setting each push it ARCHIVE_GRACE_MS ahead (spec §2.4). */
let archiveGraceUntil = 0;
let lastArchiveSweepAt = 0;
/** Window runtimes with an archive sweep running. */
const archiveSweepsInFlight = new Set();
/** Acceptance-only seam (BLANC_TEST): called after each candidate's probe. */
let archiveProbeObserverForTest = null;

function resetArchiveGrace(now = Date.now()) {
  archiveGraceUntil = now + ARCHIVE_GRACE_MS;
}

function currentArchiveThresholdMs() {
  const key = settings.getSettings().tabArchive;
  return Object.hasOwn(TAB_ARCHIVE_DELAY_MS, key) ? TAB_ARCHIVE_DELAY_MS[key] : null;
}

/** True when a live tab holds work a close would lose. Quiet tabs passed the
 *  same probe when they went quiet. Any probe failure protects the tab. */
async function tabHoldsUnsavedWork(tab) {
  const wc = liveContents(tab);
  if (!wc) return false;
  try {
    if ((await probeTabDirty(tab, wc)).unsaved) return true;
    return await hasBeforeUnloadListener(wc);
  } catch {
    return true;
  }
}

/**
 * One archive pass over the bound window runtime.
 * @returns {Promise<{archived: string[], closed: string[], skippedReason: string|null}>}
 */
async function runArchiveSweep() {
  const runtime = rt();
  // A set-aside Space keeps its tabs in a hidden resident runtime. Spec §8:
  // nothing is archived from a Space that isn't open.
  if (runtime.resident) return { archived: [], closed: [], skippedReason: 'set-aside' };
  // One sweep per window at a time: an overlapping tick could otherwise pick
  // the same candidate twice.
  if (archiveSweepsInFlight.has(runtime)) return { archived: [], closed: [], skippedReason: 'busy' };
  archiveSweepsInFlight.add(runtime);
  try {
    return await archiveSweepPass(runtime);
  } finally {
    archiveSweepsInFlight.delete(runtime);
  }
}

async function archiveSweepPass(runtime) {
  const skip = (reason) => ({ archived: [], closed: [], skippedReason: reason });
  if (isQuitting) return skip('quitting');
  if (sessionPersistenceSuspended) return skip('persistence-suspended');
  if (startupNavigationGateActive) return skip('startup-gate');
  const thresholdMs = currentArchiveThresholdMs();
  if (thresholdMs === null) return skip('off');

  const now = Date.now();
  // A gap in sweeps means the machine slept: give the person a moment with
  // their tabs before anything is tidied away.
  if (lastArchiveSweepAt && now - lastArchiveSweepAt > 2 * SLEEP_SWEEP_INTERVAL_MS) resetArchiveGrace(now);
  lastArchiveSweepAt = now;
  if (now < archiveGraceUntil) return skip('grace');

  // Read fresh every time: the person keeps using the window while probes run.
  const policy = (perSweepLimit) => ({
    now,
    thresholdMs,
    activeTabId: runtime.activeTabId,
    visibleTabIds: new Set([runtime.glanceTabId, ...visibleSplitTabIds(runtime)].filter(Boolean)),
    permissionPendingTabIds: permissionPendingTabIds(),
    popupChildCounts,
    graceUntil: archiveGraceUntil,
    perSweepLimit,
  });
  const candidates = archiveCandidates(
    runtime.tabOrder.map((id) => tabs.get(id)).filter(Boolean), policy(undefined),
  );

  const spaceName = namedWorkspaces.get(runtime.workspaceId)?.name ?? null;
  const archived = [];
  const closed = [];
  for (const { id } of candidates) {
    const probed = tabs.get(id);
    if (!probed || await tabHoldsUnsavedWork(probed)) continue;
    if (archiveProbeObserverForTest) await archiveProbeObserverForTest(id);
    // Spec §2.5, "in one step": after the probe's await, re-run the whole
    // eligibility check on this one tab, then save and close it at once.
    // The person may have switched to it, pinned, grouped or moved it.
    const tab = tabs.get(id);
    if (!tab || windowRuntimes.runtimeForTab(id) !== runtime) continue;
    const [still] = archiveCandidates([tab], policy(1));
    if (!still) continue;
    if (!still.closeOnly) {
      const entry = buildArchiveEntry(tab, { now, spaceName });
      if (!entry) continue;
      archive.addEntries([entry], now);
      archived.push(id);
    }
    closeTab(id, { record: false, selectReplacement: false });
    closed.push(id);
  }
  // Spec D6: only a sweep that added Archive entries records the one-time
  // notice; closing an idle blank New Tab alone announces nothing.
  if (archived.length) archive.noteArchived(archived.length);
  return { archived, closed, skippedReason: null };
}

/** Restore one archived tab into the bound window as a new ungrouped tab at
 *  the end, selected. False when the entry is already gone, so a second
 *  restore of the same id opens nothing. */
function restoreArchivedEntry(entryId) {
  // The restored tab is always a normal tab, even from a window whose active
  // tab is private; the Quick Switcher alone hides the Archive there.
  const entry = archive.takeEntry(String(entryId ?? ''));
  if (!entry) return false;
  // Archived tabs were never pinned, so there is no home to carry.
  const id = createTab(entry.url, {
    customTitle: entry.customTitle ?? null,
    pinnedHomeUrl: null,
    // Shown until the page loads; an inert tab never loads it.
    title: entry.title ?? null,
    favicon: entry.favicon ?? null,
    inheritsDocumentPolicy: documentPolicy.restoredEntryMarker(entry),
  });
  if (!id) return false;
  setActiveTab(id, { focusContent: true, focusAddress: false });
  return true;
}

/** webContents.id -> tab.id. Maintained rather than searched: the ad blocker's
 *  per-request counter resolves a tab tens of times per second, and a linear
 *  walk of `tabs` dereferencing view.webContents there is both the hot path and
 *  a crash once a tab can exist without a view. */
const tabIdByWebContentsId = new Map();
// An inert tab's view shows only Blanc's own page (document-policy.js). Its
// will-navigate guard turns a click into a new tab; this cancels every other
// main-frame request it would make (main-process loads, history, reloads,
// redirect hops) before it leaves the browser, in every session.
function inertRequestVeto(details) {
  if (details.resourceType !== 'mainFrame' || !Number.isInteger(details.webContentsId)) return false;
  const tab = tabs.get(tabIdByWebContentsId.get(details.webContentsId));
  return !!tab?.inert && !documentPolicy.inertViewMayShow(details.url);
}
blockingCoordinator.setVeto(inertRequestVeto);

/** Stop allowing (certificate spec §4.5): forget the active tab's origin in
 *  its session, drop pooled connections, and reload so the warning returns.
 *  Other entries and tabs keep their marks until their documents change. */
function forgetActiveCertificateException() {
  const tab = tabs.get(rt().activeTabId);
  const wc = liveContents(tab);
  const origin = tab?.documentCertificateException?.origin;
  if (!wc || !origin) return false;
  const forgotten = certificateExceptions.forget(wc.session, origin);
  Promise.resolve(wc.session.closeAllConnections?.())
    .catch(() => {})
    .then(() => { if (!wc.isDestroyed()) wc.reload(); });
  return forgotten;
}

/** The warning page's Continue (certificate spec §4.4). Takes only the
 *  sender: the URL, error and certificate come from the tab's own main-held
 *  failure record, and eligibility is checked again here. */
function continueUnsafeForSender(wc) {
  const tabId = tabIdByWebContentsId.get(wc?.id);
  const tab = tabId ? tabs.get(tabId) : null;
  const failure = tab?.certificateError;
  if (!tab || liveContents(tab) !== wc || !failure) return { ok: false, error: 'no-certificate-error' };
  const input = { url: failure.url, error: failure.error, certificate: failure.certificate };
  const verifiedThisRun = certificateObserver.wasVerifiedThisRun(wc.session, failure.url);
  if (!certificateExceptions.isEligible({ ...input, verifiedThisRun })) return { ok: false, error: 'not-eligible' };
  certificateExceptions.allow(wc.session, { ...input, now: Date.now() });
  queueTabNavigation(wc, {
    isCurrent: () => tabs.get(tabId) === tab && liveContents(tab) === wc,
    run: (contents) => contents.loadURL(failure.url),
  });
  return { ok: true };
}
/** The failed uBO provider behind this error page's tab, or null: only while
 * blocking is on, for the tab's own live page, never a private tab. */
function failedBlockerForErrorPage(wc) {
  const tab = tabs.get(tabIdByWebContentsId.get(wc?.id));
  if (!tab || tab.private || liveContents(tab) !== wc) return null;
  const status = blockingProviders?.status(tab.profileId);
  if (status?.active !== 'ublock-origin' || status.phase !== 'failed' || status.enabled === false) return null;
  const provider = blockingProviders.forTab(tab);
  return provider ? { tab, provider } : null;
}
/** The error page's Restart uBlock Origin: Settings' Retry for this tab's
 * profile, then the page's own address again (Reload's rule, tab-navigation.js).
 * A reload uBO queues for an outage token coalesces with this one. */
async function restartBlockingForErrorPage(wc) {
  const failed = failedBlockerForErrorPage(wc);
  if (!failed) return false;
  try {
    await failed.provider.retry();
  } catch {
    return false;
  }
  if (failed.provider.status().phase !== 'ready') return false;
  // Re-check after the restart, and again when the load runs: the tab may have
  // been closed (and parked), slept or navigated meanwhile.
  const retryTarget = () => {
    if (wc.isDestroyed()) return null;
    const tab = tabs.get(tabIdByWebContentsId.get(wc.id));
    return tab === failed.tab && !tab.private && !tab.sleeping && !heldWebContents.has(wc.id) && liveContents(tab) === wc
      ? errorPageRetryTarget(wc.getURL()) : null;
  };
  const target = retryTarget();
  if (!target) return false;
  queueTabNavigation(wc, { isCurrent: () => retryTarget() === target, run: (contents) => contents.loadURL(target) });
  return true;
}
/** webContents id -> the HTTP method of its last main-frame request. The only
 * place a method is observable is onBeforeSendHeaders, and it is needed at
 * did-navigate time. Deliberately not on the tab record: that record is an
 * explicit serialization allowlist, while this is main-process bookkeeping. */
const lastMainFrameMethod = new Map();
/** openerTabId -> live popup BrowserWindow count. A `new-window` popup never
 * enters tabs, yet discarding its opener severs the OAuth/SSO callback. */
const popupChildCounts = new Map();

/** Drop every index entry pointing at `tabId`. Deletion is BY VALUE because a
 *  closing tab's view.webContents already reads back undefined, so the key it
 *  was stored under is no longer recoverable from the record. One pass over at
 *  most one entry per open tab, once per close — not the per-request cost this
 *  index exists to remove. */
function forgetTabWebContentsIds(tabId) {
  for (const [wcId, id] of tabIdByWebContentsId) {
    if (id === tabId) tabIdByWebContentsId.delete(wcId);
  }
}

// Display order of tab ids (rt().tabOrder) — the single source of truth
// for the strip. Selected tab id: rt().activeTabId.
// Named tab groups in display order (rt().groups) — pill clusters follow
// this order, ungrouped tabs trail. Groups have no color by design (Island
// Tab Groups handoff): identity is a lowercase mono name. Empty groups are
// pruned. Shape: { id: string, name: string, collapsed: boolean }[]
const searchSuggestionService = createSearchSuggestionService();
// One live provider request per trusted chrome surface. A newer query aborts
// the older one even before the renderer's generation guard discards it.
const searchSuggestionRequests = new WeakMap();
// Deterministic, network-free hooks for the Electron acceptance run. They are
// reachable only through test-hook.js under acceptanceTestMode; production
// builds always use the active tab's session.
let testSearchSuggestionFixture = null;
let testSearchSuggestionRequests = [];
let testSearchNavigationCapture = false;
let testSearchSubmission = null;
let testCursorPoint = null;
let testCursorSamplingUnavailable = false;

function setTestSearchSuggestionFixture(suggestions) {
  if (!acceptanceTestMode) return;
  testSearchSuggestionFixture = Array.isArray(suggestions)
    ? suggestions.filter((value) => typeof value === 'string')
    : [];
  testSearchSuggestionRequests = [];
}

function clearTestSearchSuggestionFixture() {
  testSearchSuggestionFixture = null;
  testSearchSuggestionRequests = [];
}

function setTestSearchNavigationCapture(enabled) {
  if (!acceptanceTestMode) return;
  testSearchNavigationCapture = !!enabled;
  testSearchSubmission = null;
}

// Outstanding permission prompts awaiting the user's Allow/Block, keyed by
// prompt id → { resolve, tabId }, live on runtime.permissionPrompts. Flushed
// if the owning window dies mid-prompt so Chromium's request never hangs.
function flushPermissionPrompts(runtime) {
  for (const { resolve } of runtime.permissionPrompts.values()) resolve(null); // null = never answered
  runtime.permissionPrompts.clear();
}

// A tab's pending prompts die with it. Resolving null denies WITHOUT
// persisting (the same sentinel flushPermissionPrompts uses at window
// close), so an Allow clicked after the close can no longer grant or save
// a decision for the vanished requester.
function cancelPermissionPromptsForTab(tabId) {
  const runtime = rt();
  let cancelled = false;
  for (const [promptId, pending] of runtime.permissionPrompts) {
    if (pending?.tabId !== tabId) continue;
    runtime.permissionPrompts.delete(promptId);
    pending.resolve(null);
    cancelled = true;
  }
  if (cancelled && runtime.permissionPrompts.size === 0) detachPermissionView();
}

// Height (in CSS px) of the sampled safe-area gutter the resting Island floats
// in. The renderer measures its own layout and reports it here, so this is just
// a sane default before the first report arrives — keep it in step with the
// `--strip-h` token (styles.css) so the initial web-view offset doesn't jump.
// Device-local presentation preference. Settings owns validation and
// persistence; this live copy makes every child-view bounds calculation use
// one coherent value throughout a layout transition.
const initialPresentationSettings = settings.getSettings();
// Ctrl+Tab by most recent use (tab-switcher.js). Offered only where the
// Control release is proven to reach Blanc; elsewhere Ctrl+Tab goes by position.
const RECENT_TAB_ORDER_AVAILABLE = tabSwitcherModule.recentOrderAvailable(process.platform);
let tabSwitchOrder = tabSwitcherModule.normalizeTabSwitchOrder(initialPresentationSettings.tabSwitchOrder);
const recentTabOrder = () => RECENT_TAB_ORDER_AVAILABLE && tabSwitchOrder === 'recent';
let tabLayout = normalizeTabLayout(initialPresentationSettings.tabLayout);
let islandHoverOpen = initialPresentationSettings.islandHoverOpen === true;
let islandAutoHide = initialPresentationSettings.islandAutoHide === true;
let islandAutoHideStyle = islandAutoHideModule.normalizeAutoHideStyle(initialPresentationSettings.islandAutoHideStyle);
let onePasswordConfigurationKey = JSON.stringify([
  initialPresentationSettings.onePasswordEnabled,
  initialPresentationSettings.onePasswordAccount,
]);
let verticalTabsTextSize = initialPresentationSettings.verticalTabsTextSize;
let islandSize = initialPresentationSettings.islandSize;
let islandTabIcons = initialPresentationSettings.islandTabIcons === true;
// This is the saved preference, not necessarily the current rendered width.
// calculateChromeLayout temporarily caps it when the window is too narrow to
// preserve the 392px website pane.
let verticalTabsPreferredWidth = normalizeVerticalTabsWidth(
  initialPresentationSettings.verticalTabsWidth
);

// The island's expanded states (command bar, ⌘L palette, find capsule)
// render in a separate always-on-top WebContentsView so they float OVER
// the web content instead of growing the strip and shifting content down.
// It is attached to the window's contentView only while something is showing.
// overlayView, overlayMode, overlayPrefill, shieldAnchorRight,
// shieldPopoverHost, and shieldTrigger now live on the runtime record
// (see window-runtime-registry.js for their per-field doc comments).
/** Native address-bar context menu up: suppress the overlay's blur
 * dismissal — the popup's close callback owns what happens next.
 * A generation ticket, not a boolean: if a second popup ever supersedes the
 * first (two right-clicks racing the handler's await), the stale popup's
 * close callback must not disarm the guard under the live one. 0 = no menu. */

function currentChromeLayout(content = rt().window.getContentBounds()) {
  const { width, height } = content;
  return calculateChromeLayout({
    width,
    height,
    chromeHeight: stripCovered() ? islandAutoHideModule.coveredStripHeight(process.platform) : rt().chromeHeight,
    islandHeight: islandStripHidden() ? 0 : rt().chromeHeight,
    tabLayout,
    verticalTabsWidth: verticalTabsPreferredWidth,
    platform: chromePlatform(),
  });
}

/* ---- Island proximity ---------------------------------------------------
 * The resting pill reacts to the cursor approaching it. The measuring happens
 * here rather than in the chrome renderer because the cursor is usually over
 * the page — a different WebContentsView — and the chrome document never sees
 * those moves. Both views report their input events to main, so main is the
 * only place that can watch the whole window.
 *
 * What crosses the IPC boundary is one number, only when it changes, and at
 * most once a frame. Beyond the range main sends a single zero and then says
 * nothing at all. */

/** Map a point from a child view's coordinates into the window's. */
function toWindowPoint(point, offset) {
  return { x: point.x + (offset?.x ?? 0), y: point.y + (offset?.y ?? 0) };
}

function sendIslandProximity(runtime, next) {
  runtime.islandProximity = next;
  runtime.islandProximitySentAt = Date.now();
  if (runtime.window && !runtime.window.isDestroyed()) {
    stripSurfaces(runtime).send('chrome:island-proximity', next);
  }
}

/** Drop a value parked by the frame-budget throttle below. */
function cancelPendingIslandProximity(runtime) {
  if (!runtime.islandProximityTimer) return;
  clearTimeout(runtime.islandProximityTimer);
  runtime.islandProximityTimer = null;
  runtime.islandProximityPending = null;
}

function updateIslandProximity(point) {
  const runtime = rt();
  if (!runtime?.window || runtime.window.isDestroyed()) return;
  const rect = runtime.islandRect;
  if (!rect) return;

  // Asleep whenever the pill isn't the thing you're looking at: another app has
  // focus, or the island is already expanded and the pill is hidden behind it.
  const awake = runtime.window.isFocused() && !runtime.overlayMode;
  const k = awake ? islandProximity.closeness(point, rect) : 0;

  // Three decimals is finer than the effect can render, and makes "unchanged"
  // the common case while you move around away from the pill.
  const next = { k: Number(k.toFixed(3)) };
  const prev = runtime.islandProximity;
  if (next.k === prev.k) return;

  const since = Date.now() - runtime.islandProximitySentAt;
  if (since >= 16) {
    cancelPendingIslandProximity(runtime);
    sendIslandProximity(runtime, next);
    return;
  }
  // Inside the frame budget. Park the value and let a trailing timer deliver
  // it — but park the NEWEST one: during a fast sweep the moves arrive far
  // quicker than a frame, and holding the first would animate to a position
  // the cursor has already left.
  runtime.islandProximityPending = next;
  if (runtime.islandProximityTimer) return;
  runtime.islandProximityTimer = setTimeout(bindWindowRuntime(runtime, () => {
    runtime.islandProximityTimer = null;
    const pending = runtime.islandProximityPending;
    runtime.islandProximityPending = null;
    if (pending) sendIslandProximity(runtime, pending);
  }), 16 - since);
}

function islandHoverRecord(runtime) {
  if (!runtime.islandHover) runtime.islandHover = { state: initialHoverState(), timer: null, point: null };
  return runtime.islandHover;
}

function islandHoverEligible(runtime) {
  if (!islandHoverOpen) return false;
  return runtime.islandHoverCapable === true && !islandStripHidden(runtime) &&
    runtime.window && !runtime.window.isDestroyed() && runtime.window.isFocused() &&
    !runtime.overlayMode && !runtime.utilitySheetUrl && !runtime.glanceTabId &&
    !runtime.permissionViewAttached && !!runtime.islandHoverRect && !overlayDragActive(runtime);
}

function clearIslandHoverTimer(runtime) {
  const hover = islandHoverRecord(runtime);
  if (hover.timer) clearTimeout(hover.timer);
  hover.timer = null;
}

function applyIslandHoverStep(runtime, event) {
  const hover = islandHoverRecord(runtime);
  const next = hoverStep(hover.state, event);
  hover.state = next.state;
  if (next.effect === 'cancel') clearIslandHoverTimer(runtime);
  if (next.effect === 'start') {
    clearIslandHoverTimer(runtime);
    hover.timer = setTimeout(bindWindowRuntime(runtime, () => {
      hover.timer = null;
      if (!islandHoverEligible(runtime) || !pointInRect(hover.point, runtime.islandHoverRect)) {
        applyIslandHoverStep(runtime, { type: 'ineligible' });
        return;
      }
      const fired = hoverStep(hover.state, { type: 'fired' });
      hover.state = fired.state;
      // Marked so the overlay closes it again once the pointer leaves it
      // (hover-panel-leave.js): an open panel stops the strip dragging.
      if (fired.effect === 'open') showOverlay('panel', { purpose: { hoverOpened: true } });
    }), HOVER_OPEN_DWELL_MS);
  }
  return next;
}

function updateIslandHover(runtime, point, { buttonsDown = false, sampled = false } = {}) {
  const hover = islandHoverRecord(runtime);
  hover.point = point;
  // An auto-hidden pill cannot be hovered: the pointer is over the page. Were
  // that counted as entering, the entry would disarm hover-open before the
  // rest band reveals the Island under a resting pointer.
  return applyIslandHoverStep(runtime, {
    type: 'move', inside: !islandStripHidden(runtime) && pointInRect(point, runtime.islandHoverRect),
    eligible: islandHoverEligible(runtime), buttonsDown, sampled,
  });
}

function suppressIslandHover(runtime = rt()) {
  if (runtime) applyIslandHoverStep(runtime, { type: 'ineligible' });
}

/**
 * Watch one view's mouse moves. `offset` maps its coordinates into the window's
 * (a function when the offset can move, as it does with vertical tabs). `bind`
 * puts the whole listener inside its window's runtime — updateIslandProximity
 * reads rt(), so binding only the offset would throw on the first move.
 */
function watchCursorFor(wc, offset, bind) {
  wc.on('input-event', bind((_event, input) => {
    if (!input || input.type !== 'mouseMove') return;
    if (!hasLiveWindow()) return;
    const point = toWindowPoint(input, typeof offset === 'function' ? offset() : offset);
    rt().lastPointer = point;
    updateIslandProximity(point);
    updateIslandHover(rt(), point, {
      buttonsDown: input.modifiers?.some((modifier) => /buttondown$/i.test(modifier)) === true,
    });
    revealIslandAtPoint(rt(), point);
  }));
}

const INTRO_TIP_MAX_WIDTH = 300;
const INTRO_TIP_MAX_HEIGHT = 64;

/* ---- Auto-hide Island ---------------------------------------------------
 * With the setting on, the page fills the window and the strip waits beneath
 * it. The cursor moves watched above reveal it at the window's top edge; once
 * revealed, a slow check samples the cursor and hides it again after the
 * pointer has left the strip. Only revealing needs move events — the cursor can
 * leave the window, or rest over an overlay, without sending any. Policy is in
 * island-autohide.js. */

function islandAutoHidePinned(runtime = rt()) {
  return islandAutoHideModule.islandPinned({
    overlayMode: runtime.overlayMode,
    // Acceptance only: a drawing check holds a window's Island up without a
    // focused window or a pointer to keep it there.
    popupOpen: ublockPopups.has(runtime.id) || (acceptanceTestMode && runtime.testHoldIsland === true),
    introducing: !!runtime.islandAutoHideIntroTimer,
    peeking: !!runtime.islandDownloadPeek,
  });
}

function islandStripHidden(runtime = rt()) {
  return islandAutoHideModule.stripHidden({
    autoHide: islandAutoHide,
    revealed: runtime.islandRevealed,
    pinned: islandAutoHidePinned(runtime),
  });
}

/** Whether the revealed Island floats over the page instead of pushing it
 * down. The floating Glance card draws nothing in the strip, so a Glance
 * changes nothing here. */
function islandFloating() {
  return islandAutoHideModule.floatingLayout({
    autoHide: islandAutoHide,
    style: islandAutoHideStyle,
  });
}

/** Whether the page covers the strip: it is hidden, or the Island floats. */
function stripCovered(runtime = rt()) {
  return islandStripHidden(runtime) || islandFloating(runtime);
}

/** Whether Chromium is drawing through the native Wayland platform. */
function linuxWaylandOzone() {
  const ozone = app.commandLine.getSwitchValue('ozone-platform');
  return ozone === 'wayland'
    || (!ozone && (process.env.XDG_SESSION_TYPE === 'wayland' || !!process.env.WAYLAND_DISPLAY));
}

/** Native Wayland gives Electron no global pointer position:
 * screen.getCursorScreenPoint() reads 0,0 wherever the pointer is (measured on
 * GNOME with Electron 44), which held an auto-hidden Island up for good. */
function cursorSamplingUnavailable() {
  if (acceptanceTestMode && testCursorSamplingUnavailable) return true;
  return process.platform === 'linux' && linuxWaylandOzone();
}

/** What a reveal or hide decision needs of the window, read once: its
 * content bounds, the page pane's left edge (the vertical rail owns the
 * column before it), how far above it the pointer may be, and whether the
 * Island floats (only the top edge reveals it, and it leaves at once). */
function revealGeometry(runtime) {
  const content = runtime.window.getContentBounds();
  const display = screen.getDisplayMatching(content);
  return {
    content,
    left: withWindowRuntime(runtime, () => currentChromeLayout(content).pageBounds.x),
    width: content.width,
    height: content.height,
    reachAbove: islandAutoHideModule.reachAboveWindow({
      contentTop: content.y,
      workAreaTop: display.workArea.y,
      displayTop: display.bounds.y,
    }),
    floating: islandFloating(runtime),
  };
}

/** Window content coordinates of the cursor right now (or the test's). Where
 * the cursor cannot be read, the last move a Blanc view saw stands in; a
 * pointer outside the window then counts from where it left. */
function sampledWindowCursor(runtime, geometry = null) {
  const testPoint = acceptanceTestMode && testCursorPoint;
  if (!testPoint && cursorSamplingUnavailable()) return runtime.lastPointer ?? null;
  const cursor = testPoint || screen.getCursorScreenPoint();
  const content = geometry?.content ?? runtime.window.getContentBounds();
  return { x: cursor.x - content.x, y: cursor.y - content.y };
}

function islandHeldAt(runtime, point, geometry = revealGeometry(runtime)) {
  return islandAutoHideModule.pointHoldsIsland(point, {
    revealed: runtime.islandRevealed,
    chromeHeight: runtime.chromeHeight,
    width: geometry.width,
    height: geometry.height,
    reachAbove: geometry.reachAbove,
    left: geometry.left,
    floating: geometry.floating,
  });
}

function stopIslandRevealWatch(runtime) {
  if (runtime.islandRevealWatchTimer) clearTimeout(runtime.islandRevealWatchTimer);
  runtime.islandRevealWatchTimer = null;
  runtime.islandRevealDwell = null;
}

/** While the strip is hidden in the focused window, sample the cursor so the
 * top edge (or just above it) reveals the Island even when no view sees the
 * pointer move. Stops on blur, close, reveal or turning the setting off. */
function watchIslandReveal(runtime) {
  if (runtime.islandRevealWatchTimer || !islandAutoHide) return;
  if (!runtime.window || runtime.window.isDestroyed() || !runtime.window.isFocused()) return;
  runtime.islandRevealWatchTimer = setTimeout(bindWindowRuntime(runtime, () => {
    runtime.islandRevealWatchTimer = null;
    if (!islandAutoHide || !runtime.window || runtime.window.isDestroyed() || !runtime.window.isFocused()) return;
    if (!runtime.islandRevealed) {
      // The top edge reveals at once; resting just below it, after a dwell.
      const geometry = revealGeometry(runtime);
      const point = sampledWindowCursor(runtime, geometry);
      const dwell = islandAutoHideModule.revealDwellStep(runtime.islandRevealDwell, point, Date.now(), geometry);
      runtime.islandRevealDwell = dwell.dwell;
      if (islandHeldAt(runtime, point, geometry) || dwell.reveal) {
        revealIsland(runtime);
        return;
      }
      watchIslandReveal(runtime);
    }
  }), islandAutoHideModule.REVEAL_WATCH_MS);
}

function clearIslandAutoHideTimer(runtime) {
  if (runtime.islandAutoHideTimer) clearTimeout(runtime.islandAutoHideTimer);
  runtime.islandAutoHideTimer = null;
}

function pageTopFor(runtime) {
  return withWindowRuntime(runtime, () => currentChromeLayout().pageBounds.y);
}

function stopIslandSlide(runtime) {
  if (runtime.islandSlide?.timer) clearTimeout(runtime.islandSlide.timer);
  runtime.islandSlide = null;
}

function prefersReducedMotion() {
  try {
    return systemPreferences.getAnimationSettings?.().prefersReducedMotion === true;
  } catch {
    return false;
  }
}

/** The first reveal after the strip has sat under the page for a while
 * showed the page jump to its final place in one step, while a reveal soon
 * after a hide slid (measured under xvfb). Asking the strip for two animation
 * frames before the clock starts turned that jump into a short slide; it costs
 * one or two frames, and never more than the cap below. */
const STRIP_WARM_MAX_MS = 120;

function warmStrip(runtime) {
  const contents = runtime.window?.webContents;
  if (!contents || contents.isDestroyed()) return Promise.resolve();
  const drawn = contents.executeJavaScript(
    'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))'
  ).catch(() => false);
  return Promise.race([drawn, new Promise((resolve) => setTimeout(resolve, STRIP_WARM_MAX_MS))]);
}

/** Slide the page views from one strip height to another. Each frame only
 * moves them (resizeActiveView applies slidingBounds); the frame after the
 * last one lays them out at their final size. A reveal first wakes the strip
 * (the page holds still meanwhile). Reduce Motion skips it all. */
function slideIsland(runtime, fromTop, toTop) {
  stopIslandSlide(runtime);
  if (fromTop === toTop || prefersReducedMotion()) {
    withWindowRuntime(runtime, () => resizeActiveView());
    return;
  }
  const revealing = toTop > fromTop;
  const slide = {
    from: fromTop,
    to: toTop,
    top: fromTop,
    start: Date.now(),
    duration: revealing ? islandAutoHideModule.SLIDE_IN_MS : islandAutoHideModule.SLIDE_OUT_MS,
    timer: null,
  };
  runtime.islandSlide = slide;
  const frame = bindWindowRuntime(runtime, () => {
    if (runtime.islandSlide !== slide) return;
    slide.timer = null;
    if (!runtime.window || runtime.window.isDestroyed()) {
      runtime.islandSlide = null;
      return;
    }
    const progress = (Date.now() - slide.start) / slide.duration;
    if (progress >= 1) {
      runtime.islandSlide = null;
      resizeActiveView();
      return;
    }
    slide.top = slide.from + (slide.to - slide.from) * islandAutoHideModule.easeOutCubic(progress);
    resizeActiveView();
    slide.timer = setTimeout(frame, 16);
  });
  if (!revealing) {
    frame();
    return;
  }
  // Hold the page where it is (any relayout meanwhile keeps it there) until
  // the strip has drawn, then start the clock.
  withWindowRuntime(runtime, () => resizeActiveView());
  warmStrip(runtime).then(() => {
    if (runtime.islandSlide !== slide) return;
    slide.start = Date.now();
    frame();
  });
}

/** Move the strip in or out. Always re-lays: a pin set just before (the
 * intro tip) changes the layout without anyone having applied it yet. A slide
 * already under way continues from where the page is now. */
function setIslandRevealed(runtime, revealed) {
  if (runtime.islandRevealed === revealed) return;
  if (!runtime.window || runtime.window.isDestroyed()) {
    runtime.islandRevealed = revealed;
    return;
  }
  const fromTop = runtime.islandSlide ? runtime.islandSlide.top : pageTopFor(runtime);
  runtime.islandRevealed = revealed;
  slideIsland(runtime, fromTop, pageTopFor(runtime));
  if (revealed) stopIslandRevealWatch(runtime);
  else watchIslandReveal(runtime);
}

function scheduleIslandAutoHideCheck(runtime) {
  if (runtime.islandAutoHideTimer) return;
  runtime.islandAutoHideTimer = setTimeout(bindWindowRuntime(runtime, () => {
    runtime.islandAutoHideTimer = null;
    if (!islandAutoHide || !runtime.islandRevealed) return;
    if (!runtime.window || runtime.window.isDestroyed()) return;
    const geometry = revealGeometry(runtime);
    if (islandAutoHidePinned(runtime) || islandHeldAt(runtime, sampledWindowCursor(runtime, geometry), geometry)) {
      scheduleIslandAutoHideCheck(runtime);
      return;
    }
    setIslandRevealed(runtime, false);
  }), islandAutoHideModule.hideCheckDelay(islandFloating(runtime)));
}

/** Reveal for a surface drawn from the Island (⌘L, find, popovers). */
function revealIsland(runtime = rt()) {
  if (!islandAutoHide) return;
  setIslandRevealed(runtime, true);
  scheduleIslandAutoHideCheck(runtime);
}

function revealIslandAtPoint(runtime, point) {
  if (!islandAutoHide || runtime.islandRevealed) return;
  // Only the top edge reveals from a move (the rest band is the watch's), so
  // a move anywhere below it costs no native call: this runs on every move.
  if (!point || !(point.y <= islandAutoHideModule.REVEAL_EDGE_PX)) return;
  if (!runtime.window || runtime.window.isDestroyed() || !runtime.window.isFocused()) return;
  if (!islandHeldAt(runtime, point)) return;
  revealIsland(runtime);
}

/** macOS's standard traffic-light placement: Safari and Finder put the close
 * button's frame 18pt from the window's top-left corner on macOS 26 and 27,
 * and Electron's position is one point outside that frame. `hiddenInset`
 * alone draws them at 11pt, and showing them again with
 * setWindowButtonVisibility drops even that, so syncWindowButtons sets it on
 * the window's first layout and after each show. Passing it to the window as
 * `trafficLightPosition` instead stops the auto-hidden strip revealing from
 * the top edge in the vertical layout (acceptance F1-18). */
const MAC_WINDOW_BUTTON_POSITION = Object.freeze({ x: 19, y: 19 });

/** macOS draws its traffic lights over the top-left of the window; while the
 * strip is hidden they would sit on the page (over YouTube's menu button),
 * so they come and go with the Island in both styles. The vertical rail owns
 * that corner in its own right, so they stay there. */
function syncWindowButtons(runtime = rt()) {
  if (process.platform !== 'darwin' || !runtime.window || runtime.window.isDestroyed()) return;
  const visible = tabLayout === 'vertical' || !islandStripHidden(runtime);
  if (runtime.windowButtonsVisible === visible) return;
  runtime.windowButtonsVisible = visible;
  runtime.window.setWindowButtonVisibility(visible);
  if (visible) runtime.window.setWindowButtonPosition(MAC_WINDOW_BUTTON_POSITION);
}

/** The strip is the window's own page, and its drag region hit-tests above
 * every child view. Hidden under the page it would still drag the window from
 * the page's top band, and on Wayland keep the page from seeing the pointer
 * there, so the strip drops it while hidden. */
function syncStripHidden(runtime = rt()) {
  if (!runtime.chromeReady || !runtime.window || runtime.window.isDestroyed()) return;
  const hidden = stripCovered(runtime);
  if (runtime.stripHiddenSent === hidden) return;
  runtime.stripHiddenSent = hidden;
  runtime.window.webContents.send('chrome:strip-hidden', hidden);
}

/* ---- Floating Island views ----------------------------------------------
 * Auto-hide's float style draws the revealed Island in small transparent
 * views above the page instead of moving the page down. Each runs the strip
 * document (CHROME_FLOAT_URL) and shows one element of it: the pill, and on
 * Windows and Linux the window controls and the main-menu button. The strip
 * beneath stays the geometry authority; its island-rect report places them.
 * A float view stays window-owned for its whole life and hides with
 * setVisible(false): Electron 44 on Linux stops drawing a view that is removed
 * and added back (tab-view-lifecycle.js). Policy is in island-autohide.js. */

/** Bottom to top. */
const FLOAT_ROLES = Object.freeze(['controls', 'menu', 'pill']);

function liveFloatRecord(runtime, role) {
  const record = runtime?.islandFloat?.[role];
  return record && !record.view.webContents.isDestroyed() ? record : null;
}

function floatRoleOf(runtime, webContents) {
  if (!runtime?.islandFloat || !webContents) return null;
  return FLOAT_ROLES.find((role) => liveFloatRecord(runtime, role)?.view.webContents === webContents) ?? null;
}

/** The documents that draw the strip: the window's own and any floating
 * Island views, which render from the same broadcasts. */
function stripSurfaces(runtime) {
  return {
    send(channel, ...args) {
      const window = runtime?.window;
      if (!window || window.isDestroyed()) return;
      window.webContents.send(channel, ...args);
      for (const role of FLOAT_ROLES) liveFloatRecord(runtime, role)?.view.webContents.send(channel, ...args);
      liveGlanceCardView(runtime)?.webContents.send(channel, ...args);
    },
  };
}

/** Keep everything that must sit above the float views above them, after a
 * float view has been added on top. */
function restackAboveIslandFloat(runtime) {
  withWindowRuntime(runtime, () => {
    restackFillStatusView();
    if (rt().overlayMode && rt().overlayView) rt().window.contentView.addChildView(rt().overlayView);
    restackPermissionView();
    if (rt().tooltipViewAttached && liveViewContents(rt().tooltipView)) rt().window.contentView.addChildView(rt().tooltipView);
    const popup = ublockPopups.get(runtime.id);
    if (popup?.view && !popup.view.webContents.isDestroyed()) rt().window.contentView.addChildView(popup.view);
  });
}

function ensureIslandFloatView(runtime, role) {
  const existing = liveFloatRecord(runtime, role);
  if (existing) return existing;
  const view = new WebContentsView({
    webPreferences: {
      partition: CHROME_PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...stripWebPreferences(),
    },
  });
  const contents = view.webContents;
  const contentsId = contents.id;
  // payload: the last FloatFrame sent, replayed once the document loads.
  const record = { view, role, shown: false, hideTimer: null, payload: null, frameKey: null };
  runtime.islandFloat = { ...(runtime.islandFloat ?? {}), [role]: record };
  windowRuntimes.registerChromeSurface(runtime, contentsId);
  contents.once('destroyed', bindWindowRuntime(runtime, () => {
    windowRuntimes.unregisterChromeSurface(contentsId);
    if (record.hideTimer) clearTimeout(record.hideTimer);
    if (runtime.islandFloat?.[role] === record) delete runtime.islandFloat[role];
    setImmediate(() => {
      const window = runtime.window;
      if (window && !window.isDestroyed() && window.contentView.children.includes(view)) window.contentView.removeChildView(view);
    });
  }));
  contents.on('render-process-gone', bindWindowRuntime(runtime, (_event, details) => {
    diagnostics.recordRendererCrash('chrome', details);
  }));
  view.setBackgroundColor('#00000000');
  view.setVisible(false);
  lockPrivilegedNavigation(contents, CHROME_FLOAT_URL);
  installChromeShortcuts(contents, runtime);
  watchCursorFor(contents, () => {
    const bounds = view.getBounds();
    return { x: bounds.x, y: bounds.y };
  }, (fn) => bindWindowRuntime(runtime, fn));
  contents.once('did-finish-load', bindWindowRuntime(runtime, () => {
    if (record.payload) contents.send('chrome:float-frame', record.payload);
    if (record.shown) contents.send('chrome:float-shown', true);
    // Downloads and the pill's proximity only ever arrive as broadcasts, and
    // proximity goes quiet once the pointer settles; the renderer pulls the rest.
    contents.send('chrome:downloads', downloadsActivity());
    contents.send('chrome:island-proximity', { k: runtime.islandProximity?.k ?? 0 });
  }));
  if (role === 'pill') {
    // The pill's right-click menu, as on the strip, placed at the pointer.
    attachChromeMenu(contents, {
      t: mainI18n.t,
      getWindow: bindWindowRuntime(runtime, () => rt().window),
      suppressIslandHover: bindWindowRuntime(runtime, () => suppressIslandHover(runtime)),
      resolveActiveTab: bindWindowRuntime(runtime, () => tabContextData(tabs.get(rt().activeTabId), runtime)),
      resolveTab: () => null,
      actions: menuContextActions(runtime),
      getOffset: () => {
        const bounds = view.getBounds();
        return { x: bounds.x, y: bounds.y };
      },
    });
  }
  contents.loadURL(CHROME_FLOAT_URL).catch(() => {});
  runtime.window.contentView.addChildView(view);
  restackAboveIslandFloat(runtime);
  return record;
}

function destroyIslandFloatViews(runtime) {
  if (!runtime.islandFloat) return;
  const window = runtime.window;
  for (const role of FLOAT_ROLES) {
    const record = runtime.islandFloat[role];
    if (!record) continue;
    if (record.hideTimer) clearTimeout(record.hideTimer);
    if (window && !window.isDestroyed() && window.contentView.children.includes(record.view)) {
      window.contentView.removeChildView(record.view);
    }
    if (!record.view.webContents.isDestroyed()) record.view.webContents.close();
  }
  runtime.islandFloat = null;
}

/* ---- Floating Glance card ------------------------------------------------
 * The Glance page floats over the main page in a card (spec
 * docs/superpowers/specs/2026-10-20-floating-glance-design.md). The card's
 * chrome (border, shadow, the 8 px resize ring and the header) is the strip
 * document again on CHROME_GLANCE_URL, in its own view just below the Glance
 * page's view. Like the float views it stays window-owned for its whole life
 * and hides with setVisible(false), the Linux redraw rule. A view takes every
 * click inside its bounds, so it is never visible without an open Glance.
 * Geometry is glance-card.js. */

function liveGlanceCardView(runtime = rt()) {
  const view = runtime?.glanceCardView;
  return view && !view.webContents.isDestroyed() ? view : null;
}

/** How long a window's first Glance waits for its card to draw before it
 * shows anyway. */
const GLANCE_CARD_DRAW_MAX_MS = 300;

function ensureGlanceCardView(runtime = rt()) {
  const existing = liveGlanceCardView(runtime);
  if (existing) return existing;
  const view = new WebContentsView({
    webPreferences: {
      partition: CHROME_PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...stripWebPreferences(),
    },
  });
  const contents = view.webContents;
  const contentsId = contents.id;
  runtime.glanceCardView = view;
  windowRuntimes.registerChromeSurface(runtime, contentsId);
  contents.once('destroyed', bindWindowRuntime(runtime, () => {
    windowRuntimes.unregisterChromeSurface(contentsId);
    if (runtime.glanceCardView === view) runtime.glanceCardView = null;
    setImmediate(() => {
      const window = runtime.window;
      if (window && !window.isDestroyed() && window.contentView.children.includes(view)) window.contentView.removeChildView(view);
    });
  }));
  contents.on('render-process-gone', bindWindowRuntime(runtime, (_event, details) => {
    diagnostics.recordRendererCrash('chrome', details);
  }));
  view.setBackgroundColor('#00000000');
  view.setVisible(false);
  lockPrivilegedNavigation(contents, CHROME_GLANCE_URL);
  installChromeShortcuts(contents, runtime);
  // Escape closes the Glance from the card's chrome (its header and
  // controls) only. Inside the Glance page, Escape stays the site's: closing
  // its dialogs and menus, leaving fullscreen (owner, October 20).
  contents.on('before-input-event', bindWindowRuntime(runtime, (event, input) => {
    if (input.type !== 'keyDown' || input.key !== 'Escape') return;
    if (input.alt || input.control || input.meta || input.shift) return;
    event.preventDefault();
    closeGlance();
  }));
  // Until the card's document has drawn, its view would show as a clear
  // hole with the Glance page floating chromeless inside it: the card and the
  // page are held back (resizeActiveView) and show together once it has.
  runtime.glanceCardDrawn = false;
  contents.once('did-finish-load', bindWindowRuntime(runtime, () => {
    contents.send('tabs:updated', currentTabsPayload());
    contents.send('chrome:glance-layout', currentGlanceLayoutPayload());
    const drawn = contents.executeJavaScript(
      'new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))'
    ).catch(() => false);
    Promise.race([drawn, new Promise((resolve) => setTimeout(resolve, GLANCE_CARD_DRAW_MAX_MS))]).then(bindWindowRuntime(runtime, () => {
      if (runtime.glanceCardView !== view || contents.isDestroyed()) return;
      runtime.glanceCardDrawn = true;
      if (activeGlanceTab() && hasLiveWindow()) resizeActiveView();
    }));
  }));
  // The header's right-click: the Glance tab's menu, at the pointer.
  attachChromeMenu(contents, {
    t: mainI18n.t,
    getWindow: bindWindowRuntime(runtime, () => rt().window),
    suppressIslandHover: bindWindowRuntime(runtime, () => suppressIslandHover(runtime)),
    resolveActiveTab: bindWindowRuntime(runtime, () => tabContextData(tabs.get(rt().activeTabId), runtime)),
    resolveTab: bindWindowRuntime(runtime, (rawId) => {
      const id = tabs.has(rawId) ? rawId : (tabs.has(Number(rawId)) ? Number(rawId) : null);
      return id == null ? null : tabRowContextData(tabs.get(id), runtime);
    }),
    actions: menuContextActions(runtime),
    getOffset: () => {
      const bounds = view.getBounds();
      return { x: bounds.x, y: bounds.y };
    },
  });
  contents.loadURL(CHROME_GLANCE_URL).catch(() => {});
  runtime.window.contentView.addChildView(view);
  return view;
}

function destroyGlanceCardView(runtime) {
  const view = runtime.glanceCardView;
  if (!view) return;
  const window = runtime.window;
  if (window && !window.isDestroyed() && window.contentView.children.includes(view)) window.contentView.removeChildView(view);
  if (!view.webContents.isDestroyed()) view.webContents.close();
  runtime.glanceCardView = null;
}

/** With a Glance open: the card just above the main page, the Glance page
 * just above the card. Runs before the sheet and the Island surfaces are
 * raised over both. */
function restackGlanceCard() {
  const glanceTab = activeGlanceTab();
  const cardView = liveGlanceCardView();
  if (!glanceTab?.view || !cardView || !hasLiveWindow()) return;
  rt().window.contentView.addChildView(cardView);
  rt().window.contentView.addChildView(presentationView(glanceTab));
}

/** The Glance page's view gets rounded corners inside the card's frame; it
 * goes back to square when it leaves the card. */
function roundGlancePage(tab, rounded) {
  if (!liveContents(tab) || !!tab.glanceRounded === rounded) return;
  presentationView(tab).setBorderRadius(rounded ? GLANCE_PAGE_RADIUS : 0);
  tab.glanceRounded = rounded;
}

/** Re-raise the float views above a tab view or the utility sheet that was
 * just (re)attached, which addChildView put on top. */
function restackIslandFloatViews(runtime = rt()) {
  const window = runtime.window;
  if (!runtime.islandFloat || !window || window.isDestroyed()) return;
  for (const role of FLOAT_ROLES) {
    const record = liveFloatRecord(runtime, role);
    if (record) window.contentView.addChildView(record.view);
  }
  if (runtime.tooltipViewAttached && liveViewContents(runtime.tooltipView)) window.contentView.addChildView(runtime.tooltipView);
}

function floatElementRect(runtime, role) {
  if (role === 'pill') return runtime.islandRect;
  return role === 'controls' ? runtime.windowControlsRect : runtime.menuButtonRect;
}

/** Slide a float view's element in, or out and then hide the view. */
function setIslandFloatShown(runtime, record, shown) {
  if (record.shown === shown) return;
  record.shown = shown;
  if (record.hideTimer) clearTimeout(record.hideTimer);
  record.hideTimer = null;
  const contents = record.view.webContents;
  if (shown) {
    record.view.setVisible(true);
    contents.send('chrome:float-shown', true);
    return;
  }
  contents.send('chrome:float-shown', false);
  const delay = prefersReducedMotion() ? 0 : islandAutoHideModule.SLIDE_OUT_MS + 32;
  record.hideTimer = setTimeout(bindWindowRuntime(runtime, () => {
    record.hideTimer = null;
    if (!record.shown && !contents.isDestroyed()) record.view.setVisible(false);
  }), delay);
}

/** Bring the window's float views in line with the setting, the layout and
 * the Island's place. Runs at the end of every layout and on island-rect. */
function syncIslandFloat(runtime = rt()) {
  const window = runtime.window;
  if (!window || window.isDestroyed()) return;
  const platform = chromePlatform();
  const wanted = islandAutoHideModule.floatViewsWanted({ autoHide: islandAutoHide, style: islandAutoHideStyle, platform });
  if (!wanted.pill) {
    destroyIslandFloatViews(runtime);
    return;
  }
  const shown = islandAutoHideModule.floatViewsShown({
    floating: islandFloating(runtime),
    islandVisible: !islandStripHidden(runtime),
    platform,
  });
  const content = window.getContentBounds();
  for (const role of FLOAT_ROLES) {
    if (!wanted[role]) continue;
    const record = ensureIslandFloatView(runtime, role);
    const pill = role === 'pill';
    const bounds = islandAutoHideModule.floatViewBounds(floatElementRect(runtime, role), {
      windowWidth: content.width,
      windowHeight: content.height,
      // The pill's shadow is drawn inside its zoom, so it grows with the
      // Island size (#1292).
      side: pill ? scaleForIslandSize(islandAutoHideModule.FLOAT_SIDE_PX, islandSize) : islandAutoHideModule.FLOAT_CHROME_PAD_PX,
      bottom: pill ? scaleForIslandSize(islandAutoHideModule.FLOAT_BOTTOM_PX, islandSize) : islandAutoHideModule.FLOAT_CHROME_PAD_PX,
    });
    if (bounds) {
      const frame = { role, x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height, stageWidth: content.width };
      const key = JSON.stringify(frame);
      if (key !== record.frameKey) {
        record.frameKey = key;
        record.payload = frame;
        record.view.setBounds(bounds);
        record.view.webContents.send('chrome:float-frame', frame);
      }
    }
    setIslandFloatShown(runtime, record, shown[role] === true && !!bounds);
  }
  keepIslandFloatOnTop(runtime);
}

/**
 * Whatever attached it, no page view or split corner tab may sit above the
 * floating Island: restack when one does. Cheap when the order is right.
 */
function keepIslandFloatOnTop(runtime = rt()) {
  const window = runtime.window;
  if (!runtime.islandFloat || !window || window.isDestroyed()) return;
  const children = window.contentView.children;
  const floats = FLOAT_ROLES.map((role) => liveFloatRecord(runtime, role)?.view).filter(Boolean)
    .map((view) => children.indexOf(view)).filter((index) => index >= 0);
  if (!floats.length) return;
  const lowestFloat = Math.min(...floats);
  const pages = [...tabs.values()].filter((tab) => liveContents(tab)).map((tab) => presentationView(tab));
  const corners = [...runtime.splitCornerViews.values()].map((entry) => entry.view);
  if ([...pages, ...corners].some((view) => children.indexOf(view) > lowestFloat)) {
    withWindowRuntime(runtime, () => restackAboveTabViews());
  }
}

/** The document holding the visible pill: a floating one when it shows. */
function islandSurfaceContents(runtime = rt()) {
  const pill = liveFloatRecord(runtime, 'pill');
  return pill?.shown ? pill.view.webContents : runtime.window.webContents;
}

function endIslandAutoHideIntro(runtime) {
  if (!runtime.islandAutoHideIntroTimer) return;
  clearTimeout(runtime.islandAutoHideIntroTimer);
  runtime.islandAutoHideIntroTimer = null;
  if (runtime.islandAutoHideIntroGeneration === runtime.tooltipGeneration) hidePillTooltip(runtime);
}

function endIslandDownloadPeek(runtime) {
  if (!runtime.islandDownloadPeek) return;
  clearTimeout(runtime.islandDownloadPeek.timer);
  runtime.islandDownloadPeek = null;
}

/** A download that starts in a window whose Island is auto-hidden shows the
 * Island for a moment, so its downloads button is seen filling; one that
 * finishes meanwhile keeps it up for the check. The peek pins the Island like
 * the intro tip; when it ends, the usual hide check lets it go once the
 * pointer isn't holding it. Policy: downloadPeekStep in island-autohide.js.
 * Returns the window's runtime on 'started', which downloads.js hands back
 * with 'completed' (the requesting tab may be closed by then). */
function peekIslandForDownload(event, requester, startedIn = null) {
  const runtime = startedIn ?? (requester && !requester.isDestroyed() ? runtimeForPageWebContents(requester) : null);
  if (!islandAutoHide || !runtime) return runtime;
  const window = runtime.window;
  if (!window || window.isDestroyed() || !window.isVisible() || window.isMinimized()) return runtime;
  const current = runtime.islandDownloadPeek;
  const next = islandAutoHideModule.downloadPeekStep(current, event, {
    autoHide: islandAutoHide,
    // Showing for any reason (pointer, ⌘L, a popover, the intro tip).
    revealed: withWindowRuntime(runtime, () => !islandStripHidden(runtime)),
    now: Date.now(),
  });
  if (!next || (current && next.until === current.until)) return runtime;
  if (current) clearTimeout(current.timer);
  runtime.islandDownloadPeek = {
    ...next,
    timer: setTimeout(() => { runtime.islandDownloadPeek = null; }, Math.max(0, next.until - Date.now())),
  };
  if (!current) withWindowRuntime(runtime, () => revealIsland(runtime));
  return runtime;
}

/** Turning the setting on would otherwise make the Island vanish with no
 * word on how to get it back. In the window where it was turned on, keep the
 * strip up for a few seconds with a tip under the pill. The tip reuses the
 * pill's tooltip view; it wraps, so that view measures it here rather than
 * the strip (which only measures single-line tips). */
async function showIslandAutoHideIntro(runtime) {
  const window = runtime.window;
  if (!window || window.isDestroyed()) return;
  endIslandAutoHideIntro(runtime);
  withWindowRuntime(runtime, () => revealIsland(runtime));
  runtime.islandAutoHideIntroTimer = setTimeout(bindWindowRuntime(runtime, () => {
    endIslandAutoHideIntro(runtime);
  }), islandAutoHideModule.INTRO_MS);
  if (runtime.overlayMode) return;
  const generation = ++runtime.tooltipGeneration;
  runtime.islandAutoHideIntroGeneration = generation;
  const view = withWindowRuntime(runtime, () => ensureTooltipView());
  const contents = view.webContents;
  if (contents.isLoading()) await new Promise((resolve) => contents.once('did-stop-loading', resolve));
  if (generation !== runtime.tooltipGeneration || contents.isDestroyed() || window.isDestroyed()) return;
  // Laid out just below the window's visible area at its largest size, then
  // moved under the pill at its measured size.
  const { width, height } = window.getContentBounds();
  view.setBounds({ x: 0, y: height, width: INTRO_TIP_MAX_WIDTH, height: INTRO_TIP_MAX_HEIGHT });
  showOverlayView(window, view);
  runtime.tooltipViewAttached = true;
  const text = mainI18n.t('island.autoHide.intro', {
    shortcut: process.platform === 'darwin' ? '⌘L' : 'Ctrl+L',
  });
  // JSON.stringify makes the text a plain string literal; it is never markup.
  const size = await contents.executeJavaScript(`(() => {
    const tip = document.getElementById('tip');
    tip.classList.add('intro');
    tip.textContent = ${JSON.stringify(text)};
    delete document.documentElement.dataset.theme;
    const box = tip.getBoundingClientRect();
    return { width: box.width, height: box.height };
  })()`);
  if (generation !== runtime.tooltipGeneration || window.isDestroyed() || runtime.tooltipView !== view) return;
  const anchor = runtime.islandRect ?? { x: width / 2, y: 0, width: 0, height: runtime.chromeHeight };
  view.setBounds(tooltipBounds({
    anchor,
    width: Math.min(INTRO_TIP_MAX_WIDTH, Math.ceil(size?.width) || INTRO_TIP_MAX_WIDTH),
    height: Math.min(INTRO_TIP_MAX_HEIGHT, Math.ceil(size?.height) || INTRO_TIP_MAX_HEIGHT),
  }, { windowWidth: width, windowHeight: height }));
}

function applyIslandAutoHide(next) {
  if (next === islandAutoHide) return;
  islandAutoHide = next;
  const target = focusedRuntime;
  for (const runtime of windowRuntimes.all()) {
    clearIslandAutoHideTimer(runtime);
    endIslandAutoHideIntro(runtime);
    endIslandDownloadPeek(runtime);
    stopIslandRevealWatch(runtime);
    stopIslandSlide(runtime);
    // The window showing the intro keeps its strip up from the start, so its
    // page never jumps up only to slide straight back down.
    runtime.islandRevealed = islandAutoHide && runtime === target;
    if (runtime.window && !runtime.window.isDestroyed()) withWindowRuntime(runtime, () => resizeActiveView());
    if (!runtime.islandRevealed) watchIslandReveal(runtime);
  }
  if (islandAutoHide && target?.window && !target.window.isDestroyed()) {
    showIslandAutoHideIntro(target).catch(() => endIslandAutoHideIntro(target));
  }
  scheduleMenuRebuild();
}

/** Float the revealed Island over the page, or push the page down. */
function applyTabSwitchOrder(next) {
  const order = tabSwitcherModule.normalizeTabSwitchOrder(next);
  if (order === tabSwitchOrder) return;
  tabSwitchOrder = order;
  for (const runtime of windowRuntimes.all()) tabSwitcher.cancel(runtime);
  // The Ctrl+Tab menu items are display-only in most-recent order.
  scheduleMenuRebuild();
}

function applyIslandAutoHideStyle(next) {
  const style = islandAutoHideModule.normalizeAutoHideStyle(next);
  if (style === islandAutoHideStyle) return;
  islandAutoHideStyle = style;
  for (const runtime of windowRuntimes.all()) {
    if (runtime.window && !runtime.window.isDestroyed()) withWindowRuntime(runtime, () => resizeActiveView());
  }
  scheduleMenuRebuild();
}

function setIslandAutoHideStyle(style) {
  return settings.setSettings({ islandAutoHideStyle: style }).islandAutoHideStyle;
}

function setIslandAutoHide(on) {
  return settings.setSettings({ islandAutoHide: on === true }).islandAutoHide;
}

function toggleIslandAutoHide() {
  return setIslandAutoHide(!islandAutoHide);
}

function verticalTabsMetrics(layout = currentChromeLayout()) {
  return {
    verticalTabsWidth: layout.verticalTabsWidth,
    verticalTabsPreferredWidth: layout.verticalTabsPreferredWidth,
    verticalTabsMinWidth: layout.verticalTabsMinWidth,
    verticalTabsMaxWidth: layout.verticalTabsMaxWidth,
    verticalTabsDefaultWidth: layout.verticalTabsDefaultWidth,
  };
}

function activeGlanceTab() {
  const id = rt().glanceTabId;
  if (!id || id === rt().activeTabId) return null;
  const tab = tabs.get(id);
  return tab && windowRuntimes.runtimeForTab(id) === rt() ? tab : null;
}

/** The floating Glance card's page area: the window's content area below
 * the Island's resting band, whatever the Auto-hide state (glance-card.js). */
function glancePageArea(layout = currentChromeLayout()) {
  const { height } = rt().window.getContentBounds();
  const top = Math.max(0, rt().chromeHeight || 0);
  return { x: layout.pageBounds.x, y: top, width: layout.pageBounds.width, height: Math.max(0, height - top) };
}

/** Moves, resizes and resets of the card, with its debounced save
 * (glance-card-controller.js). One remembered frame per device. */
const glanceCards = createGlanceCardController({
  isOpen: () => !!activeGlanceTab() && hasLiveWindow(),
  generation: () => rt().glanceCardGeneration ?? 0,
  pageArea: () => glancePageArea(),
  readFrame: () => settings.getSettings().glanceFrame,
  writeFrame: (fractions) => settings.setGlanceFrame(fractions),
  relayout: () => resizeActiveView(),
});

/** The card's frame: the remembered one (device-local, or a change not yet
 * saved), else the first-open one. */
function glanceCardFrame() {
  return glanceCards.frame();
}

/** The card's views' bounds while a Glance is open, else null. */
function glanceCardGeometry() {
  if (!activeGlanceTab() || !hasLiveWindow()) return null;
  return cardGeometry(glanceCards.frame(), glancePageArea());
}

function currentGlanceLayoutPayload(card = glanceCardGeometry()) {
  return glanceLayoutPayload(card, focusedPane(rt()), rt().glanceCardGeneration ?? 0);
}

// ---- Split View (F53) ----------------------------------------------------
// A split is { id, tabIds, layout, focusedIndex } in runtime.splits; each
// member tab carries splitId. The focused pane is always the runtime's active
// tab, so the Island and every "current tab" command already follow it.
// Pure rules: split-model.js and split-layout.js.

/** The split showing in this window: the active tab's, unless set aside. */
function visibleSplitOf(runtime = rt()) {
  if (!runtime || runtime.resident) return null;
  return splitForTab(runtime.splits, runtime.activeTabId);
}

/** Tab ids of the visible split, or none. */
function visibleSplitTabIds(runtime = rt()) {
  return visibleSplitOf(runtime)?.tabIds ?? [];
}

/** What renderers see of a window's splits. */
function projectSplits(runtime) {
  return (runtime.splits ?? []).map(({ id, tabIds, layout, focusedIndex }) => ({
    id, tabIds: [...tabIds], layout: structuredClone(layout), focusedIndex,
  }));
}

/** Drop splits that lost members (a closed or moved tab) and free the
 *  survivors of any split left with fewer than two tabs. */
function pruneSplits(runtime) {
  if (!runtime.splits?.length) return;
  const kept = [];
  for (const split of runtime.splits) {
    const tabIds = split.tabIds.filter((id) => tabs.has(id) && windowRuntimes.runtimeForTab(id) === runtime);
    // A member that left the window (Move Group to New Window) is no longer
    // in this split: never leave it pointing at one that isn't there.
    for (const id of split.tabIds) {
      const tab = tabs.get(id);
      if (tab && !tabIds.includes(id) && tab.splitId === split.id) tab.splitId = null;
    }
    if (tabIds.length >= 2) {
      kept.push(tabIds.length === split.tabIds.length
        ? split
        : { ...split, tabIds, focusedIndex: Math.min(split.focusedIndex, tabIds.length - 1) });
    } else {
      for (const id of tabIds) {
        const tab = tabs.get(id);
        if (tab) tab.splitId = null;
      }
    }
  }
  runtime.splits = kept;
}

/** The drawn geometry of the visible split, or null. */
function splitGeometry(layout = currentChromeLayout()) {
  const split = visibleSplitOf();
  if (!split) return null;
  const focusedIndex = Math.max(0, split.tabIds.indexOf(rt().activeTabId));
  return {
    split,
    focusedIndex,
    ...computeSplitLayout(layout.pageBounds, split.layout, split.tabIds.length, {
      paneMinWidth: rt().splitPaneMinWidth,
      focusedIndex,
    }),
  };
}

/** The chrome:split-layout payload (split-layout.js), with each pane's tab. */
function currentSplitLayoutPayload(geometry) {
  if (!geometry) return null;
  return splitLayoutPayload(geometry.split.id, geometry, geometry.split.tabIds.map((tabId) => {
    const tab = tabs.get(tabId);
    return {
      tabId,
      title: displayTitle(tab) || '',
      favicon: tab?.favicon ?? null,
      private: !!tab?.private,
      canGoBack: !!tab?.canGoBack,
      loading: !!tab?.isLoading,
    };
  }), geometry.focusedIndex);
}

// --- Split View corner tabs (split-tab.html, spec D9) ----------------------
// Each visible pane gets a small view on its card's bottom-right corner,
// floating over the page as Chromium draws split panes. No preload and no
// script: main writes the site, sizes the view to it and reads its clicks
// from input events, then hands keyboard focus back to the pane.

/** At most this wide, so a long host never covers much of a pane. */
const SPLIT_CORNER_MAX_WIDTH = 240;

function ensureSplitCornerView(runtime, tabId) {
  const existing = runtime.splitCornerViews.get(tabId);
  if (existing && !existing.view.webContents.isDestroyed()) return existing;
  const view = new WebContentsView({
    webPreferences: {
      partition: CHROME_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const entry = { view, tabId, key: null, width: 0, frame: null, generation: 0, pressed: null };
  runtime.splitCornerViews.set(tabId, entry);
  view.setBackgroundColor('#00000000');
  view.webContents.on('input-event', bindWindowRuntime(runtime, (_e, input) => onSplitCornerInput(entry, input)));
  view.webContents.on('context-menu', bindWindowRuntime(runtime, (_e, params) => {
    const at = view.getBounds();
    openSplitPaneMenu(tabId, { x: at.x + params.x, y: at.y + params.y });
  }));
  view.webContents.once('destroyed', bindWindowRuntime(runtime, () => {
    if (runtime.splitCornerViews.get(tabId) === entry) runtime.splitCornerViews.delete(tabId);
    // On Linux a hidden view stays window-owned (hideOverlayView); drop the
    // dead one once its native destruction has returned.
    setImmediate(() => {
      const window = runtime.window;
      if (window && !window.isDestroyed() && window.contentView.children.includes(view)) {
        window.contentView.removeChildView(view);
      }
    });
  }));
  lockPrivilegedNavigation(view.webContents, CHROME_SPLIT_TAB_URL);
  view.webContents.loadURL(CHROME_SPLIT_TAB_URL).catch(() => {});
  return entry;
}

/** A press and its release on the same part act: the × removes the tab from
 *  the split, the rest of the tab focuses its pane. */
function onSplitCornerInput(entry, input) {
  if ((input?.type !== 'mouseDown' && input?.type !== 'mouseUp') || input.button !== 'left') return;
  const at = entry.view.getBounds();
  const part = cornerTabHit({ width: at.width, height: at.height }, { x: input.x, y: input.y });
  if (input.type === 'mouseDown') {
    entry.pressed = part;
    return;
  }
  const pressed = entry.pressed;
  entry.pressed = null;
  if (!part || part !== pressed) return;
  if (part === 'close') {
    removeTabFromSplit(entry.tabId);
  } else if (rt().activeTabId !== entry.tabId) {
    setActiveTab(entry.tabId);
  }
  presentationContents(tabs.get(rt().activeTabId))?.focus();
}

function splitCornerModel(tab, focused) {
  const site = cornerTabSite(tab.url, displayTitle(tab)) || mainI18n.t('tab.untitledShort');
  const favicon = typeof tab.favicon === 'string' && tab.favicon.startsWith('data:image/png;base64,') ? tab.favicon : null;
  return {
    focused: !!focused,
    private: !!tab.private,
    site,
    favicon,
    label: mainI18n.t('split.cornerLabel', { site }),
    closeLabel: mainI18n.t('tabMenu.removeFromSplit'),
  };
}

/** Write a corner tab's contents and measure the view width they need. */
async function paintSplitCorner(runtime, entry, model) {
  const generation = ++entry.generation;
  const contents = entry.view.webContents;
  if (contents.isLoading()) await new Promise((resolve) => contents.once('did-stop-loading', resolve));
  if (generation !== entry.generation || contents.isDestroyed()) return;
  // JSON.stringify makes the model plain data; every string lands as text.
  const width = await contents.executeJavaScript(`(async (m) => {
    document.body.classList.toggle('focused', m.focused);
    if (m.private) document.documentElement.dataset.theme = 'private';
    else delete document.documentElement.dataset.theme;
    const icon = document.getElementById('icon');
    const globe = document.getElementById('globe');
    const site = document.getElementById('site');
    const tab = document.getElementById('tab');
    icon.hidden = !m.favicon;
    if (m.favicon) icon.src = m.favicon; else icon.removeAttribute('src');
    if (m.favicon) globe.setAttribute('hidden', ''); else globe.removeAttribute('hidden');
    site.textContent = m.site;
    tab.setAttribute('aria-label', m.label);
    document.getElementById('close').setAttribute('aria-label', m.closeLabel);
    // Measure in the face it draws with, not a fallback still standing in.
    await document.fonts.ready;
    // The view may still be too narrow for the tab, so measure the tab at
    // its natural width, then let it fill the resized view again.
    document.body.classList.add('measuring');
    const natural = tab.getBoundingClientRect().width;
    document.body.classList.remove('measuring');
    return Math.ceil(natural + tab.offsetLeft);
  })(${JSON.stringify(model)})`).catch(() => 0);
  if (generation !== entry.generation || contents.isDestroyed()) return;
  entry.width = Math.min(SPLIT_CORNER_MAX_WIDTH, Number(width) || 0);
  withWindowRuntime(runtime, () => placeSplitCorner(runtime, entry));
}

/** Put a painted corner tab on its card, just above its pane's page view
 *  (and so under the overlay, prompts and sheets), or hide it. */
function placeSplitCorner(runtime, entry) {
  const window = runtime.window;
  if (!window || window.isDestroyed() || entry.view.webContents.isDestroyed()) return;
  const pane = tabs.get(entry.tabId);
  const bounds = entry.width ? cornerTabBounds(entry.frame, entry.width) : null;
  const children = window.contentView.children;
  const below = liveContents(pane) ? children.indexOf(presentationView(pane)) : -1;
  if (!bounds || below < 0) {
    if (children.includes(entry.view)) hideOverlayView(window, entry.view);
    return;
  }
  entry.view.setBounds(bounds);
  const at = children.indexOf(entry.view);
  if (at < below) window.contentView.addChildView(entry.view, at < 0 ? below + 1 : below);
  if (process.platform === 'linux') entry.view.setVisible(true);
}

/**
 * Match the corner tab views to the visible split: one per shown pane, on its
 * card. A pane that stops showing keeps its view hidden while its tab is still
 * in a split; a tab that left every split loses its view.
 */
function syncSplitCornerTabs(geometry, place = (bounds) => bounds, runtime = rt()) {
  if (!runtime.window || runtime.window.isDestroyed()) return;
  const wanted = new Map();
  geometry?.split.tabIds.forEach((id, index) => {
    const frame = geometry.panes[index]?.frame;
    if (frame) wanted.set(id, { frame: place(frame), focused: index === geometry.focusedIndex });
  });
  for (const [tabId, entry] of [...runtime.splitCornerViews]) {
    if (wanted.has(tabId)) continue;
    entry.frame = null;
    placeSplitCorner(runtime, entry);
    if (!tabs.get(tabId)?.splitId) {
      runtime.splitCornerViews.delete(tabId);
      liveViewContents(entry.view)?.close();
    }
  }
  for (const [tabId, want] of wanted) {
    const tab = tabs.get(tabId);
    if (!tab) continue;
    const entry = ensureSplitCornerView(runtime, tabId);
    entry.frame = want.frame;
    const model = splitCornerModel(tab, want.focused);
    const key = JSON.stringify(model);
    if (key !== entry.key) {
      entry.key = key;
      paintSplitCorner(runtime, entry, model);
    }
    placeSplitCorner(runtime, entry);
  }
}

/** Split panes' page views get the card's corners; a tab leaving a split
 *  gets its square corners back. */
function roundSplitPane(tab, rounded) {
  if (!liveContents(tab) || !!tab.splitRounded === rounded) return;
  presentationView(tab).setBorderRadius(rounded ? PANE_RADIUS - PANE_BORDER : 0);
  tab.splitRounded = rounded;
}

/**
 * Make a split led by `initiatorId` (spec §3.1): every other tab takes the
 * initiator's group (or leaves its own), the split's tabs sit together where
 * the initiator was, and Glance closes. Returns the split, or null.
 * `announced`: the caller announces the split itself, so a Glance it ends
 * closes quietly rather than saying so first.
 */
function createSplitFromTabs(initiatorId, otherIds, { layout = null, announced = false } = {}) {
  const runtime = rt();
  const initiator = tabs.get(initiatorId);
  const others = otherIds.map((id) => tabs.get(id));
  const all = [initiator, ...others];
  if (all.some((tab) => !tab || tab.splitId || windowRuntimes.runtimeForTab(tab.id) !== runtime)) return null;
  if (all.length < 2 || new Set(all.map((tab) => tab.id)).size !== all.length) return null;
  const { split, groupId } = createSplit({ initiator, others, layout });
  if (runtime.glanceTabId) closeGlance({ focusContent: false, announce: !announced });
  const pinned = splitPinned(all);
  for (const tab of all) {
    tab.groupId = groupId;
    tab.splitId = split.id;
    if (pinned) markPinned(tab);
  }
  runtime.splits = [...(runtime.splits ?? []), split];
  pruneEmptyGroups();
  syncTabLayout(runtime);
  if (all.some((tab) => tab.id === runtime.activeTabId)) showActiveSplit(runtime);
  broadcastTabs();
  // The View menu's Pin item now names the split (Pin Split / Unpin Split).
  scheduleMenuRebuild();
  persistSession();
  return split;
}

/** Attach and lay out every pane of the visible split. */
function showActiveSplit(runtime = rt()) {
  const split = visibleSplitOf(runtime);
  if (!split || !hasLiveWindow()) return;
  for (const id of split.tabIds) {
    const tab = tabs.get(id);
    if (!tab) continue;
    if (tab.asleep) wakeTab(id).catch(() => {});
    if (!liveContents(tab)) continue;
    setTabViewVisible(tab, true);
    attachTabViewToWindow(tab);
  }
  // The panes just attached must not cover the floating Island or the sheet.
  restackAboveTabViews();
  resizeActiveView();
}

/** session.json / Spaces columns for a window's splits (none written when
 *  no split keeps two saved tabs). */
function savedWindowSplits(runtime, entries) {
  const { splits, splitIds } = captureSplits(runtime.splits ?? [], entries.map((item) => item.id));
  return splits.length ? { splits, splitIds } : {};
}

/** Rebuild a restored window's splits from its saved columns; `restoredIds`
 *  is parallel to `splitIds` (null where a tab wasn't created). */
function applyRestoredSplits(runtime, saved, restoredIds) {
  const rebuilt = restoreSplits(saved?.splits, saved?.splitIds, restoredIds);
  for (const split of rebuilt) {
    const members = split.tabIds.map((id) => tabs.get(id)).filter(Boolean);
    for (const tab of members) tab.splitId = split.id;
    // A split is pinned as a whole: a saved or hand-edited entry whose panes
    // disagree comes back pinned.
    if (splitPinned(members)) members.forEach(markPinned);
  }
  runtime.splits = [...(runtime.splits ?? []), ...rebuilt];
  syncTabLayout(runtime);
}

/** A split's tabs share one group (spec §3.4): after one member changed
 *  group by some path other than setTabGroup, the others follow it. */
function alignSplitGroup(tabId) {
  const tab = tabs.get(tabId);
  const split = tab ? splitForTab(rt().splits, tabId) : null;
  if (!split) return;
  for (const id of split.tabIds) {
    const member = tabs.get(id);
    if (member && member !== tab) member.groupId = tab.groupId ?? null;
  }
  pruneEmptyGroups();
  syncTabLayout(rt());
}

/** "Moves {title} into/out of {group}" for each tab the group rule moves
 *  (spec §3.1), worked out before the split is made. */
function splitGroupMoveNotes(initiatorId, otherIds) {
  const to = tabs.get(initiatorId)?.groupId ?? null;
  const nameOf = (id) => rt().groups.find((g) => g.id === id)?.name ?? '';
  return otherIds.map((id) => tabs.get(id)).filter(Boolean).flatMap((other) => {
    const from = other.groupId ?? null;
    const title = displayTitle(other) || mainI18n.t('tab.untitledShort');
    if (to && from !== to) return [mainI18n.t('split.groupMoveInto', { title, group: nameOf(to) })];
    if (!to && from) return [mainI18n.t('split.groupMoveOutOf', { title, group: nameOf(from) })];
    return [];
  });
}

/** Say something to screen readers through the strip's live region. */
function announceSplit(message) {
  if (hasLiveWindow()) stripSurfaces(rt()).send('chrome:glance-status', message);
}

/** Keep as split (D1): the open Glance becomes a two-pane split led by the
 *  main page, at the current proportions. */
function keepGlanceAsSplit() {
  const runtime = rt();
  const mainId = runtime.activeTabId;
  const referenceId = activeGlanceTab()?.id ?? null;
  if (!mainId || !referenceId) return null;
  // A fresh 50/50 split, main page first: a floating card has no ratio.
  const ratio = 0.5;
  const notes = splitGroupMoveNotes(mainId, [referenceId]);
  const split = createSplitFromTabs(mainId, [referenceId], { layout: { kind: 'columns', widths: [ratio, 1 - ratio] }, announced: true });
  if (split) announceSplitMade(split, notes);
  return split;
}

/** Split with ▸ (D1): the right-clicked tab leads; the chosen tab joins. */
function splitTabWith(tabId, otherId) {
  const notes = splitGroupMoveNotes(tabId, [otherId]);
  const split = createSplitFromTabs(tabId, [otherId], { announced: true });
  if (!split) return null;
  setActiveTab(tabId);
  announceSplitMade(split, notes);
  return split;
}

function announceSplitMade(split, notes = []) {
  const [first, second] = split.tabIds.map((id) => displayTitle(tabs.get(id)) || mainI18n.t('tab.untitledShort'));
  announceSplit([mainI18n.t('split.made', { first, second }), ...notes].join('. '));
}

/** Remove from Split (D8): the tab lands directly below the split; a split
 *  left with one tab dissolves in place. */
function removeTabFromSplit(tabId) {
  const runtime = windowRuntimes.runtimeForTab(tabId) ?? rt();
  const tab = tabs.get(tabId);
  const split = splitForTab(runtime.splits, tabId);
  if (!tab || !split) return false;
  const { split: rest, dissolved } = splitWithout(split, tabId);
  runtime.tabOrder = placeAfterSplit(runtime.tabOrder, split.tabIds, tabId);
  tab.splitId = null;
  for (const id of dissolved) {
    const survivor = tabs.get(id);
    if (survivor) survivor.splitId = null;
  }
  runtime.splits = runtime.splits.flatMap((s) => (s.id !== split.id ? [s] : rest ? [rest] : []));
  withWindowRuntime(runtime, () => {
    // The removed tab, if it was showing, steps out of view: the rest of the
    // split (or the survivor, full-window) takes the window.
    // A Glance floating over the split stays over what remains of it.
    if (runtime.activeTabId === tabId) {
      const next = rest ? rest.tabIds[rest.focusedIndex] : dissolved[0];
      if (next) setActiveTab(next, { keepGlance: true });
    } else if ((visibleSplitOf(runtime) || dissolved.includes(runtime.activeTabId))
      && tabId !== runtime.glanceTabId) {
      // Never the Glance page: it can come from a split that isn't showing.
      if (liveContents(tab)) detachTabView(tab, { retainManagedRoot: true });
      resizeActiveView();
    }
    if (!rest && dissolved.length) {
      announceSplit(mainI18n.t('split.dissolved', { title: displayTitle(tabs.get(dissolved[0])) || mainI18n.t('tab.untitledShort') }));
    }
    broadcastTabs();
    scheduleMenuRebuild();
    persistSession();
  });
  return true;
}

/** Close Split: every tab closes, recorded as ONE Recently closed entry that
 *  reopens the split whole (spec §3.5). */
function closeSplit(splitId) {
  const runtime = rt();
  const split = (runtime.splits ?? []).find((s) => s.id === splitId);
  if (!split) return;
  const ids = split.tabIds.filter((id) => tabs.has(id));
  const entry = buildSplitEntry({
    layout: split.layout,
    focusedIndex: split.focusedIndex,
    // A pinned split in the Pinned shelf is no item (shelf pins lead): 0.
    index: Math.max(0, itemsOf(tabLayoutList(runtime)).findIndex((item) => ids.includes(item.id) || item.id === tabs.get(ids[0])?.groupId)),
    groupId: tabs.get(ids[0])?.groupId ?? null,
  }, ids.map(closedMemberRecord), Date.now());
  const wasShowing = ids.includes(runtime.activeTabId);
  const anchorIndex = runtime.tabOrder.indexOf(ids[0]);
  runtime.splits = runtime.splits.filter((s) => s.id !== splitId);
  for (const id of ids) closeTab(id, { record: false, selectReplacement: false });
  if (entry.tabs.length > 1) pushClosedEntry(entry);
  else if (entry.tabs.length === 1) pushClosedEntry(buildBatchEntry(entry.tabs, Date.now()));
  if (wasShowing || !runtime.activeTabId) {
    const mruId = previousSurvivor(runtime.activationHistory,
      (tid) => tabs.has(tid) && windowRuntimes.runtimeForTab(tid) === runtime);
    if (mruId) setActiveTab(mruId);
    else if (runtime.tabOrder.length > 0) setActiveTab(runtime.tabOrder[Math.min(Math.max(anchorIndex, 0), runtime.tabOrder.length - 1)]);
    else if (hasLiveWindow()) openReplacementTab();
  }
  broadcastTabs();
  scheduleMenuRebuild();
}

/** Reopen a Close Split entry: the tabs come back quiet, in order, as one
 *  split with its layout, at its place, in its group if that still exists. */
function reopenSplitEntry(entry) {
  const runtime = rt();
  const groupId = entry.split.groupId && runtime.groups.some((g) => g.id === entry.split.groupId)
    ? entry.split.groupId
    : null;
  const ids = entry.tabs.map((member) => {
    const id = createTab(member.url, {
      groupId, pinned: member.pinned, muted: member.muted,
      asleep: true, title: member.title, favicon: member.favicon, customTitle: member.customTitle,
      pinnedHomeUrl: member.pinnedHomeUrl,
      allowLocalFile: member.localFile === true,
      inheritsDocumentPolicy: member.inheritsDocumentPolicy === true,
    });
    // An inert local-file record never replays history (inert-local-file.js).
    if (id && member.snapshot && !isInertRecord(tabs.get(id))) {
      sleepSnapshots.set(id, {
        view: null,
        entries: member.snapshot.entries,
        index: member.snapshot.index,
        droppedPageState: member.snapshot.droppedPageState,
      });
    }
    return id;
  }).filter(Boolean);
  if (ids.length === 0) return;
  if (ids.length >= 2) {
    const [lead, ...others] = ids;
    createSplitFromTabs(lead, others, { layout: entry.split.layout });
    const split = splitForTab(runtime.splits, lead);
    if (split) split.focusedIndex = Math.min(entry.split.focusedIndex, ids.length - 1);
  }
  if (!groupId) {
    const items = itemsOf(tabLayoutList(runtime)).map((item) => item.id).filter((id) => !ids.includes(id));
    items.splice(Math.min(Math.max(entry.split.index, 0), items.length), 0, ...ids);
    runtime.tabOrder = layoutItems(items, tabLayoutList(runtime));
  }
  syncTabLayout(runtime);
  setActiveTab(ids[Math.min(entry.split.focusedIndex, ids.length - 1)]);
  broadcastTabs();
  scheduleMenuRebuild();
}

/** Split with ▸ choices for a tab's menu: this window's other eligible tabs
 *  with their groups; the menu model sorts them by group (spec §3.1). */
function splitCandidatesFor(tab, owner) {
  if (!tab || tab.splitId) return [];
  return owner.tabOrder
    .map((id) => tabs.get(id))
    .filter((other) => other && other.id !== tab.id && splitEligible(other))
    .map((other) => ({
      id: other.id,
      title: displayTitle(other) || mainI18n.t('tab.untitledShort'),
      groupId: other.groupId ?? null,
    }));
}

function currentTabBounds(tab) {
  const layout = currentChromeLayout();
  const split = splitGeometry(layout);
  if (split) {
    const index = split.split.tabIds.indexOf(tab?.id);
    return index >= 0 ? split.panes[index].content : layout.pageBounds;
  }
  const card = glanceCardGeometry(layout);
  if (card && tab?.id === rt().glanceTabId) return card.page;
  return layout.pageBounds;
}

function overlayBounds() {
  const layout = currentChromeLayout();
  const card = glanceCardGeometry(layout);
  if (rt().overlayMode === 'display-share') {
    const { width, height } = rt().window.getContentBounds();
    return { x: 0, y: 0, width, height };
  }
  if (rt().overlayMode === 'find') {
    const split = splitGeometry(layout);
    const splitPane = split?.panes[split.split.tabIds.indexOf(findTargetTabId(rt()))]?.content;
    const glancePane = card && findTargetTabId(rt()) === rt().glanceTabId ? card.page : null;
    if (!glancePane && !splitPane) return layout.findBounds;
    const pane = splitPane ?? glancePane;
    const width = Math.min(560, pane.width);
    return {
      x: pane.x + Math.round((pane.width - width) / 2),
      y: pane.y,
      width,
      height: Math.min(160, pane.height),
    };
  }
  if (rt().overlayMode === 'palette' || rt().overlayMode === 'panel') {
    return rt().overlayMode === 'palette' ? layout.paletteBounds : layout.panelBounds;
  }
  if (rt().overlayMode === 'glance') {
    const windowHeight = rt().window.getContentBounds().height;
    // Change hangs from the card's header, over the card.
    if (card && rt().overlayPurpose === 'change') {
      return {
        x: card.header.x,
        y: card.header.y,
        width: card.header.width,
        height: Math.min(Math.max(0, windowHeight - card.header.y), 520),
      };
    }
    return {
      x: layout.pageBounds.x,
      y: 0,
      width: layout.pageBounds.width,
      height: Math.min(windowHeight, 520),
    };
  }
  if (rt().overlayMode === 'shield') {
    return calculateShieldBounds({
      windowWidth: rt().window.getContentBounds().width,
      stripHeight: rt().chromeHeight,
      windowHeight: rt().window.getContentBounds().height,
      anchorRight: rt().shieldAnchorRight,
      anchorCenter: rt().shieldAnchorCenter,
      anchorBottom: rt().shieldAnchorBottom,
    });
  }
  if (rt().overlayMode === 'capture') {
    return calculateCaptureBounds({
      windowWidth: rt().window.getContentBounds().width,
      stripHeight: rt().chromeHeight,
      anchorRight: rt().captureAnchorRight,
      rowCount: captureRowCount(),
    });
  }
  // The side list's group menu: a transparent layer over the whole window,
  // so the menu can sit beside the header and a click anywhere else closes it.
  if (rt().overlayMode === 'group-menu') {
    const { width, height } = rt().window.getContentBounds();
    return { x: 0, y: 0, width, height };
  }
  if (rt().overlayMode === 'switcher') {
    // Hangs just under the Island; the view's top margin is the card's shadow.
    const island = rt().islandRect;
    const below = island ? island.y + island.height : rt().chromeHeight;
    return tabSwitcherModule.switcherBounds({
      pageX: layout.pageBounds.x,
      pageWidth: layout.pageBounds.width,
      windowHeight: rt().window.getContentBounds().height,
      top: below + 8 - tabSwitcherModule.SWITCHER_SHADOW,
    });
  }
  if (rt().overlayMode === 'spaces') {
    return calculateSpacesBounds({
      windowWidth: rt().window.getContentBounds().width,
      windowHeight: rt().window.getContentBounds().height,
      stripHeight: rt().chromeHeight,
      anchorLimit: spacesAnchorLimit(),
      anchorLeft: rt().spacesAnchorLeft,
      anchorBottom: rt().spacesAnchorBottom,
    });
  }
  return layout.panelBounds;
}

function setShieldAnchor(anchor) {
  const width = rt().window?.getContentBounds().width ?? 0;
  const valid = Number.isFinite(anchor?.center) && anchor.center >= 0 && anchor.center <= width
    && Number.isFinite(anchor?.bottom) && anchor.bottom >= 0 && anchor.bottom <= rt().chromeHeight;
  rt().shieldAnchorRight = Number.isFinite(anchor?.right) ? anchor.right : null;
  rt().shieldAnchorCenter = valid ? anchor.center : null;
  rt().shieldAnchorBottom = valid ? anchor.bottom : null;
}

/** How low the Spaces menu's anchor may be: the strip's bottom, or with
 * vertical tabs the window's, since the mark then sits in the rail's header,
 * which on macOS runs below the strip (styles.css body.mac .vertical-tabs-toolbar). */
function spacesAnchorLimit() {
  return tabLayout === 'vertical' ? (rt().window?.getContentBounds().height ?? 0) : rt().chromeHeight;
}

function setSpacesAnchor(anchor) {
  const width = rt().window?.getContentBounds().width ?? 0;
  const valid = Number.isFinite(anchor?.left) && anchor.left >= 0 && anchor.left <= width
    && Number.isFinite(anchor?.bottom) && anchor.bottom >= 0 && anchor.bottom <= spacesAnchorLimit();
  rt().spacesAnchorLeft = valid ? anchor.left : null;
  rt().spacesAnchorBottom = valid ? anchor.bottom : null;
}

function syncShieldAnchor() {
  if (rt().overlayMode !== 'shield' || !rt().overlayView) return;
  const bounds = overlayBounds();
  rt().overlayView.setBounds(bounds);
  rt().overlayView.webContents.send('overlay:shield-anchor', {
    x: Math.max(32, Math.min(bounds.width - 32, (rt().shieldAnchorCenter ?? bounds.x + bounds.width / 2) - bounds.x)),
    connected: rt().shieldAnchorCenter !== null,
  });
}

// --- Floating permission prompt (bottom-center, own view) ------------------
// The strip document only paints the top band — everything below chromeHeight
// is covered by the active tab's WebContentsView — and a prompt beside the
// island competes with it. So prompts render in their own small transparent
// view, attached bottom-center only while owner.permissionPrompts is
// non-empty, and always stacked above whatever else is on screen.

function permissionViewBounds() {
  const { width, height } = rt().window.getContentBounds();
  const w = Math.min(560, Math.max(0, width - 24));
  const h = 84; // two-line prompt + its 12px bottom margin, drawn by permission.html
  return { x: Math.round((width - w) / 2), y: Math.max(0, height - h), width: w, height: h };
}

function ensurePermissionView() {
  if (rt().permissionView && !rt().permissionView.webContents.isDestroyed()) return rt().permissionView;
  const owner = rt();
  rt().permissionView = new WebContentsView({
    webPreferences: {
      partition: CHROME_PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const view = rt().permissionView;
  const wcId = view.webContents.id;
  windowRuntimes.registerChromeSurface(owner, wcId);
  view.webContents.once('destroyed', bindWindowRuntime(owner, () => {
    windowRuntimes.unregisterChromeSurface(wcId);
    if (rt().permissionView === view) {
      rt().permissionView = null;
      rt().permissionViewAttached = false;
    }
    // On Linux a hidden prompt stays window-owned (hideOverlayView); drop the
    // dead view once its native destruction has returned.
    setImmediate(() => {
      const window = owner.window;
      if (window && !window.isDestroyed() && window.contentView.children.includes(view)) {
        window.contentView.removeChildView(view);
      }
    });
  }));
  view.setBackgroundColor('#00000000');
  // Electron focuses a brand-new view when it is first attached, which would
  // take the keyboard from the page on the first prompt. Hand it straight
  // back; once the prompt has loaded, a click into it keeps focus there. The
  // page is asked for among what is on screen: a hidden tab can still report
  // focus on macOS (focused-contents.js). The hand-back waits a turn: on
  // Windows and Linux a focus() made inside this focus event is overridden as
  // Chromium finishes moving focus to the new view.
  const focusedBefore = onScreenFocusedContents(rt().window, webContents.getFocusedWebContents());
  const handBackFocus = () => setImmediate(() => {
    if (focusedBefore && !focusedBefore.isDestroyed()) focusedBefore.focus();
  });
  view.webContents.once('focus', handBackFocus);
  view.webContents.once('did-finish-load', () => view.webContents.removeListener('focus', handBackFocus));
  lockPrivilegedNavigation(view.webContents, CHROME_PERMISSION_URL);
  installChromeShortcuts(view.webContents);
  view.webContents.loadURL(CHROME_PERMISSION_URL);
  // Prompts sent before the document's first load finished would be lost —
  // replay everything still pending (the renderer dedupes by id).
  view.webContents.once('did-finish-load', bindWindowRuntime(owner, () => {
    for (const pending of rt().permissionPrompts.values()) {
      if (pending.payload) view.webContents.send('permissions:prompt', pending.payload);
    }
  }));
  return view;
}

/** Keep the prompt above the tab view, overlay, and utility sheet — call
 * after any of them (re)attach. addChildView on an existing child re-stacks
 * it topmost. */
function restackPermissionView() {
  if (rt().permissionViewAttached && rt().permissionView && hasLiveWindow()) {
    rt().window.contentView.addChildView(rt().permissionView);
  }
}

function attachPermissionView() {
  if (!hasLiveWindow()) return;
  const view = ensurePermissionView();
  view.setBounds(permissionViewBounds());
  // Never detached between prompts on Linux: Electron 44 / Wayland stops a
  // re-attached renderer drawing, so a later prompt showed the previous
  // question while Allow/Block answered the new one (see #594).
  view.setVisible(true);
  showOverlayView(rt().window, view);
  rt().permissionViewAttached = true;
  cancelAddressBarFocusReclaim();
  // Deliberately not focused: the site chooses when this appears, and a
  // keystroke meant for the page must never answer (and persist) a prompt.
}

function detachPermissionView() {
  if (!rt().permissionViewAttached) return;
  rt().permissionViewAttached = false;
  if (hasLiveWindow() && rt().permissionView) {
    hideOverlayView(rt().window, rt().permissionView);
  }
}

// --- 1Password fill capsule view (fill-status.html) ---------------------
// Same lifecycle family as the permission view above, with one deliberate
// difference: a dedicated narrow preload (fill-status-preload.js) instead of
// the rich browserAPI bridge, and explicit readiness wiring — loadURL
// rejection and did-fail-load are real failure inputs to the surface's
// first-visible-presentation boundary, which the permission precedent never
// needed (spec §1, plan Task 6).

function fillStatusViewBounds() {
  const { width, height } = rt().window.getContentBounds();
  // A message about the Glance page sits at the bottom of the card.
  const card = rt().fillStatusTabId === rt().glanceTabId ? glanceCardGeometry()?.page : null;
  if (card) {
    const w = Math.min(560, Math.max(0, card.width - 24));
    const h = Math.min(88, card.height);
    return { x: card.x + Math.round((card.width - w) / 2), y: card.y + card.height - h, width: w, height: h };
  }
  const w = Math.min(560, Math.max(0, width - 24));
  // Title row + up-to-two-line body + padding + the 12px bottom margin the
  // document draws. The capsule bottom-anchors inside this band, so keep it
  // as tight as the two-line case allows — the view intercepts clicks over
  // the page for its whole bounds (same rule as the find capsule).
  const h = 88;
  return { x: Math.round((width - w) / 2), y: Math.max(0, height - h), width: w, height: h };
}

function ensureFillStatusView() {
  if (rt().fillStatusView && !rt().fillStatusView.webContents.isDestroyed()) return rt().fillStatusView;
  const owner = rt();
  owner.fillStatusViewLoaded = false;
  owner.fillStatusView = new WebContentsView({
    webPreferences: {
      partition: CHROME_PARTITION,
      preload: path.join(__dirname, 'fill-status-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const view = owner.fillStatusView;
  // Capture the id up front, like ensurePermissionView's wcId: it may be
  // unreadable by the time a destroy callback runs, and every signal must
  // carry THIS view's identity so a recreated view's late failure can't
  // touch its replacement's message (surface behavior 5c).
  const wcId = view.webContents.id;
  windowRuntimes.registerChromeSurface(owner, wcId);
  view.webContents.once('destroyed', bindWindowRuntime(owner, () => {
    windowRuntimes.unregisterChromeSurface(wcId);
    if (rt().fillStatusView === view) {
      rt().fillStatusView = null;
      rt().fillStatusViewAttached = false;
      rt().fillStatusViewLoaded = false;
    }
    fillStatusSurface?.viewGone(owner.id, wcId);
    // On Linux a hidden capsule stays window-owned (hideOverlayView); drop
    // the dead view once its native destruction has returned.
    setImmediate(() => {
      const window = owner.window;
      if (window && !window.isDestroyed() && window.contentView.children.includes(view)) {
        window.contentView.removeChildView(view);
      }
    });
  }));
  view.webContents.on('render-process-gone', bindWindowRuntime(owner, () => {
    rt().fillStatusViewLoaded = false;
    fillStatusSurface?.viewGone(owner.id, wcId);
  }));
  view.setBackgroundColor('#00000000');
  lockPrivilegedNavigation(view.webContents, CHROME_FILL_STATUS_URL);
  view.webContents.loadURL(CHROME_FILL_STATUS_URL)
    .catch(bindWindowRuntime(owner, () => fillStatusSurface?.loadFailed(owner.id, wcId)));
  view.webContents.on('did-fail-load', bindWindowRuntime(owner, (_e, _code, _desc, _url, isMainFrame) => {
    if (isMainFrame) fillStatusSurface?.loadFailed(owner.id, wcId);
  }));
  // `on`, not `once`: a crashed-and-reloaded document must re-signal
  // readiness so a queued show can still replay.
  view.webContents.on('did-finish-load', bindWindowRuntime(owner, () => {
    rt().fillStatusViewLoaded = true;
    fillStatusSurface?.rendererReady(owner.id, wcId);
  }));
  return view;
}

/** Keep the capsule above the tab view; permission prompts stay above it
 * (call restackPermissionView after this wherever both apply). */
function restackFillStatusView() {
  if (rt().fillStatusViewAttached && rt().fillStatusView && hasLiveWindow()) {
    rt().window.contentView.addChildView(rt().fillStatusView);
  }
}

function attachFillStatusView(tabId = null) {
  if (!hasLiveWindow()) return;
  rt().fillStatusTabId = tabId;
  const view = ensureFillStatusView();
  view.setBounds(fillStatusViewBounds());
  // Never detached between messages on Linux: Electron 44 stops a
  // re-attached renderer drawing, so every capsule after the first was
  // invisible while the fill kept running (#692, same bug as #594).
  showOverlayView(rt().window, view);
  rt().fillStatusViewAttached = true;
  restackPermissionView();
}

function detachFillStatusView() {
  if (!rt().fillStatusViewAttached) return;
  rt().fillStatusViewAttached = false;
  if (hasLiveWindow() && rt().fillStatusView) {
    hideOverlayView(rt().window, rt().fillStatusView);
  }
}

// --- Resting pill tooltip view (tooltip.html) ----------------------------
// The 68px strip can't draw a tooltip under the pill: the page view covers
// everything past it. So the strip measures the tip and asks main to float
// this view, sized exactly to it, under the button. No preload and no script:
// main writes the text, and the view is never focused.

function ensureTooltipView() {
  if (rt().tooltipView && !rt().tooltipView.webContents.isDestroyed()) return rt().tooltipView;
  const owner = rt();
  const view = new WebContentsView({
    webPreferences: {
      partition: CHROME_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  owner.tooltipView = view;
  view.webContents.once('destroyed', bindWindowRuntime(owner, () => {
    if (rt().tooltipView === view) {
      rt().tooltipView = null;
      rt().tooltipViewAttached = false;
    }
    // On Linux a hidden view stays window-owned (hideOverlayView); drop the
    // dead one once its native destruction has returned.
    setImmediate(() => {
      const window = owner.window;
      if (window && !window.isDestroyed() && window.contentView.children.includes(view)) {
        window.contentView.removeChildView(view);
      }
    });
  }));
  view.setBackgroundColor('#00000000');
  lockPrivilegedNavigation(view.webContents, CHROME_TOOLTIP_URL);
  view.webContents.loadURL(CHROME_TOOLTIP_URL).catch(() => {});
  return view;
}

async function showPillTooltip(request) {
  if (!hasLiveWindow() || rt().overlayMode) return;
  const owner = rt();
  const generation = ++owner.tooltipGeneration;
  const contents = ensureTooltipView().webContents;
  if (contents.isLoading()) await new Promise((resolve) => contents.once('did-stop-loading', resolve));
  if (generation !== owner.tooltipGeneration || contents.isDestroyed()) return;
  // JSON.stringify makes the text a plain string literal; it is never markup.
  await contents.executeJavaScript(`(() => {
    document.getElementById('tip').classList.remove('intro');
    document.getElementById('tip').textContent = ${JSON.stringify(request.text)};
    if (${request.privateTheme}) document.documentElement.dataset.theme = 'private';
    else delete document.documentElement.dataset.theme;
  })()`);
  const window = owner.window;
  if (generation !== owner.tooltipGeneration || !window || window.isDestroyed()) return;
  const view = owner.tooltipView;
  if (!view || view.webContents !== contents) return;
  const { width, height } = window.getContentBounds();
  view.setBounds(tooltipBounds(request, { windowWidth: width, windowHeight: height }));
  showOverlayView(window, view);
  owner.tooltipViewAttached = true;
}

function hidePillTooltip(runtime = rt()) {
  runtime.tooltipGeneration += 1;
  if (!runtime.tooltipViewAttached) return;
  runtime.tooltipViewAttached = false;
  const window = runtime.window;
  if (window && !window.isDestroyed() && runtime.tooltipView) hideOverlayView(window, runtime.tooltipView);
}

function createOverlay() {
  const owner = rt();
  // A menu open when the previous window died may never have fired its close
  // callback — never let a leaked ticket disarm the new overlay's blur guard.
  rt().addressMenuTicket = 0;
  rt().overlayView = new WebContentsView({
    webPreferences: {
      partition: CHROME_PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  windowRuntimes.registerChromeSurface(owner, rt().overlayView.webContents.id);
  // If the overlay's webContents dies on its own (renderer crash,
  // render-process-gone) rather than through the window's 'closed' handler,
  // make sure it never lingers in the surface index or as a dangling
  // reference. Locals capture the view + id at creation time since bare
  // overlayView no longer exists after the Task 7 sweep.
  const overlay = rt().overlayView; // just assigned above
  const overlayWcId = overlay.webContents.id;
  overlay.webContents.on('render-process-gone', bindWindowRuntime(owner, (_event, details) => {
    diagnostics.recordRendererCrash('overlay', details);
    resetOverlayDragState(owner);
  }));
  overlay.webContents.once('destroyed', bindWindowRuntime(owner, () => {
    resetOverlayDragState(owner);
    windowRuntimes.unregisterChromeSurface(overlayWcId);
    if (rt().overlayView === overlay) rt().overlayView = null;
  }));
  // Fully transparent: the panel floats over live web content, so only what
  // overlay.html actually paints may be opaque.
  rt().overlayView.setBackgroundColor('#00000000');
  lockPrivilegedNavigation(rt().overlayView.webContents, CHROME_OVERLAY_URL);
  installChromeShortcuts(rt().overlayView.webContents);
  rt().overlayView.webContents.loadURL(CHROME_OVERLAY_URL);

  // A show requested before the overlay document finished its first load
  // would be lost — leaving an invisible view blocking clicks. Replay it.
  rt().overlayView.webContents.once('did-finish-load', bindWindowRuntime(owner, () => {
    if (rt().overlayMode) {
      rt().overlayView.webContents.send('overlay:show', {
        mode: rt().overlayMode,
        prefill: rt().overlayPrefill,
        purpose: rt().overlayPurpose,
        searchPriorityResults: settings.getSettings().searchPriorityResults === true,
        panelSideClearance: currentChromeLayout().panelSideClearance,
      });
      syncShieldAnchor();
      rt().overlayView.webContents.focus();
    }
  }));

  // Dismiss on Escape at the main-process level so it works no matter
  // which element inside the overlay holds focus. When the footer workspace
  // popover (or one of its editors) is open, forward Esc to the overlay so
  // it can cancel/close the popover first — the island stays up.
  rt().overlayView.webContents.on('before-input-event', bindWindowRuntime(owner, (event, input) => {
    // An island drag owns Escape: let it reach the overlay to cancel the drag.
    if (overlayDragActive(rt())) return;
    if (rt().overlayMode && input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      if (['panel', 'palette'].includes(rt().overlayMode) && !rt().workspaceSwitcherOpen && clearTabSelection()) return;
      if ((rt().workspaceSwitcherOpen || rt().overlayMode === 'shield' || rt().overlayMode === 'group-menu')
        && rt().overlayView && !rt().overlayView.webContents.isDestroyed()) {
        rt().overlayView.webContents.send('overlay:escape');
        return;
      }
      hideOverlay({ reason: 'escape' });
    }
  }));

  // Losing focus (page click, cmd-tab, devtools) with the command bar open
  // would leave a stale panel floating over the page. Find mode survives
  // blur deliberately — users click around the page between matches.
  rt().overlayView.webContents.on('blur', bindWindowRuntime(owner, () => {
    // Native view removal emits blur while Chromium still holds its child
    // iteration lock. Detaching here can CHECK-crash the whole browser.
    if (isQuitting || owner.closing) return;
    const generation = owner.surfaceGeneration;
    setImmediate(bindWindowRuntime(owner, () => {
      if (isQuitting || owner.closing || !hasLiveWindow() || owner.surfaceGeneration !== generation) return;
      // A native address-bar context menu takes OS focus; that blur is not a
      // dismissal — the popup's close callback owns what happens next.
      if (rt().addressMenuTicket) return;
      // Pointer capture during an island drag can move OS focus; not a dismissal.
      if (overlayDragActive(rt())) return;
      // Playwright's Electron main-process evaluate calls steal focus from the
      // guest view while the acceptance harness inspects it. Keep the real blur
      // policy in production; tests dismiss explicitly between edit sessions.
      if (acceptanceTestMode) return;
      if (!rt().overlayMode || rt().overlayMode === 'find' || rt().overlayMode === 'display-share') return;
      // A freshly attached blank tab's view can momentarily grab focus while
      // its address-focus reclaim is still pending — that's not a dismissal;
      // the reclaim will re-assert overlay focus on the next tick.
      if (rt().activeTabId && rt().tabsWantingAddressBarFocus.has(rt().activeTabId)) return;
      hideOverlay({ refocusContent: false });
    }));
  }));

  // The address menu and the tab-row menu share the overlay webContents and the
  // SAME blur-guard ticket (they are mutually exclusive by target — editable
  // input vs. row). One deps object so the subtle release policy (stale-ticket
  // check, GTK async-focus 80ms sample, dismiss-without-stealing-focus) has a
  // single definition; drift between two copies would corrupt the shared guard.
  const overlayMenuGuardDeps = {
    isOverlayLive: bindWindowRuntime(owner, () =>
      hasLiveWindow()
      && rt().overlayView && !rt().overlayView.webContents.isDestroyed()
      && (rt().overlayMode === 'panel' || rt().overlayMode === 'palette')),
    getWindow: bindWindowRuntime(owner, () => rt().window),
    getOverlayBounds: bindWindowRuntime(owner, () => overlayBounds()),
    acquireMenuGuard: bindWindowRuntime(owner, () => { rt().addressMenuTicket = ++rt().addressMenuSeq; return rt().addressMenuTicket; }),
    releaseMenuGuard: bindWindowRuntime(owner, (ticket) => {
      // A stale popup (superseded by a newer one) must not disarm the guard
      // or run close policy under the live menu.
      if (ticket !== rt().addressMenuTicket) return;
      rt().addressMenuTicket = 0;
      if (!hasLiveWindow()) return;
      if (rt().window.isFocused()) return refocusOverlayAfterMenu();
      // Never steal focus back from another app: if the window lost focus
      // while the guard was suppressing blur dismissal, perform the dismissal
      // the guard swallowed — without touching focus. But sample focus AFTER
      // a beat: GTK can return focus to the window asynchronously once the
      // popup closes, and reading it synchronously would misread an ordinary
      // item selection as an app switch (dismissing the island and swallowing
      // the very edit the item performed).
      setTimeout(bindWindowRuntime(owner, () => {
        if (rt().addressMenuTicket || !hasLiveWindow()) return;
        if (!rt().window.isFocused()) return hideOverlay({ refocusContent: false });
        refocusOverlayAfterMenu();
      }), 80);
    }),
  };

  attachAddressMenu(rt().overlayView.webContents, {
    ...overlayMenuGuardDeps,
    t: mainI18n.t,
    actions: {
      pasteAndGo: bindWindowRuntime(owner, (text) => { if (rt().activeTabId) pasteAndGo(rt().activeTabId, text); }),
    },
  });

  // Tab-row context menu, same webContents; shares the guard above.
  attachRowMenu(rt().overlayView.webContents, {
    ...overlayMenuGuardDeps,
    suppressIslandHover: bindWindowRuntime(owner, () => suppressIslandHover(owner)),
    t: mainI18n.t,
    resolveTab: bindWindowRuntime(owner, (rawId) => {
      const id = tabs.has(rawId) ? rawId : (tabs.has(Number(rawId)) ? Number(rawId) : null);
      return id == null ? null : tabRowContextData(tabs.get(id), owner);
    }),
    actions: menuContextActions(owner),
  });

  // Workspace-row context menu (Rename/Delete) — a separate module from the
  // tab-row menu above (see workspace-context-menu-model.js's header), same
  // webContents and shared guard, mutually exclusive by which id the
  // renderer recorded on the last right-click.
  attachWorkspaceRowMenu(rt().overlayView.webContents, {
    ...overlayMenuGuardDeps,
    t: mainI18n.t,
    resolveWorkspace: bindWindowRuntime(owner, (rawId) =>
      (typeof rawId === 'string' && rawId ? namedWorkspaces.get(rawId) : null)),
    actions: workspaceMenuContextActions(owner),
  });
  // Group headers in the panel: same webContents, guard and recording scheme.
  // Device headers in the Other devices drawer: Rename Device….
  attachDeviceHeaderMenu(rt().overlayView.webContents, {
    isLive: overlayMenuGuardDeps.isOverlayLive,
    getWindow: overlayMenuGuardDeps.getWindow,
    getOffset: overlayMenuGuardDeps.getOverlayBounds,
    acquireMenuGuard: overlayMenuGuardDeps.acquireMenuGuard,
    releaseMenuGuard: overlayMenuGuardDeps.releaseMenuGuard,
    t: mainI18n.t,
    resolveDevice: (rawId) => knownRemoteDevices().find((device) => device.deviceId === rawId) ?? null,
    actions: { rename: bindWindowRuntime(owner, (id) => beginRenameDevice(id)) },
  });
}

/** The popup took focus from the overlay; hand it back if a panel/palette is
 * still up (the overlay mode already cleared — e.g. Paste and Go closed it —
 * nothing to do). */
function refocusOverlayAfterMenu() {
  if (rt().overlayMode === 'panel' || rt().overlayMode === 'palette') {
    rt().overlayView?.webContents.focus();
  }
}

function showOverlay(mode, { prefill, purpose } = {}) {
  if (!hasLiveWindow() || !rt().overlayView) return;
  if (!playerSurface.allowsOverlayMode(mode)) return;
  if (acceptanceTestMode) rt().testOverlayShowCount = (rt().testOverlayShowCount ?? 0) + 1;
  // Every overlay is drawn from the Island, so the strip comes back first:
  // the bounds computed below (find, the popovers) sit under it.
  revealIsland();
  hidePillTooltip();
  suppressIslandHover();
  closeUblockPopup(rt().id);
  if (rt().overlayMode === 'display-share'
      && (mode !== 'display-share' || purpose?.requestId !== rt().overlayPurpose?.requestId)) {
    hideOverlay({ refocusContent: false, reason: 'cancel' });
  }
  if (mode !== 'panel' && mode !== 'palette') cancelAddressBarFocusReclaim();
  bumpSurfaceGeneration();
  // One floating layer at a time: summoning the island dismisses the sheet
  // (the overlay takes focus itself — no tab refocus in between). The Ctrl+Tab
  // card is the exception: it draws over the sheet and takes no focus, since
  // the Control release must keep arriving where the keys are (spec §3.3).
  if (mode !== 'switcher') hideUtilitySheet({ refocusContent: false });
  else if (rt().overlayMode !== 'switcher') switcherCardShows += 1;
  // Opening the panel is a freshness signal: pull other devices' tabs
  // (throttled to 1/min inside refreshSession — tab-sync spec §6).
  if (mode === 'panel' || mode === 'palette') {
    sync.refreshSession();
    // Proximity sleeps while the island is expanded: now, not on the cursor's
    // next move, and with no parked value left to swell the pill under the
    // panel. The strip snaps its own pill to rest on the same island-state.
    cancelPendingIslandProximity(rt());
    if (rt().islandProximity.k !== 0) sendIslandProximity(rt(), { k: 0 });
  }
  // Another surface replacing the side list's group menu: that header forgets
  // its open state, as it does when the menu closes (hideOverlay).
  if (rt().overlayMode === 'group-menu' && mode !== 'group-menu' && typeof rt().overlayPurpose?.groupId === 'string') {
    stripSurfaces(rt()).send('chrome:island-state', {
      mode: null, trigger: `group-menu:${rt().overlayPurpose.groupId}`, restoreTrigger: null,
    });
  }
  rt().overlayMode = mode;
  rt().overlayPrefill = prefill ?? null;
  rt().overlayPurpose = purpose ?? null;
  // (Re-)adding moves the overlay to the top of the child-view stack.
  // Stack order: tab < fill capsule < overlay < permission prompt.
  restackFillStatusView();
  showOverlayView(rt().window, rt().overlayView);
  restackPermissionView();
  if (rt().overlayExitTimer) {
    clearTimeout(rt().overlayExitTimer);
    rt().overlayExitTimer = null;
  }
  const bounds = overlayBounds();
  rt().overlayView.setBounds(bounds);
  // A detached overlay renderer can trail the chrome by one broadcast under
  // sustained tab churn. Glance eligibility must be correct in the first
  // painted frame, not eventually after the picker is already interactive.
  // Refresh only that mode here; this is a projection send, not a persistence
  // or Tab Sync change notification.
  if (mode === 'glance') {
    rt().overlayView.webContents.send('tabs:updated', currentTabsPayload());
  }
  rt().overlayView.webContents.send('overlay:show', {
    mode,
    prefill,
    purpose,
    // Read on every show: the setting changes only in the Settings sheet,
    // which the overlay never shares the screen with.
    searchPriorityResults: settings.getSettings().searchPriorityResults === true,
    // The margin the centered panel keeps from each side of this view, wide
    // enough on macOS to leave the window buttons their corner.
    panelSideClearance: currentChromeLayout().panelSideClearance,
    // Where the resting pill is, in the overlay's OWN coordinates, so the
    // panel can start life at the pill's size and grow out of it. The two live
    // in different views, so this hand-off is the only way the overlay can
    // know. Null until the chrome renderer has reported a box — the panel then
    // just appears, which is what it did before this existed.
    pillRect: rt().islandRect && {
      x: rt().islandRect.x - bounds.x,
      y: rt().islandRect.y - bounds.y,
      width: rt().islandRect.width,
      height: rt().islandRect.height,
    },
  });
  syncShieldAnchor();
  if (mode !== 'switcher') rt().overlayView.webContents.focus();
  stripSurfaces(rt()).send('chrome:island-state', { mode, trigger: mode === 'shield' ? rt().shieldTrigger : null });
}

// The one place a typed character opens the island. The start page, the
// pill's own keydown, and the "/" chip all funnel here so there is never a
// validated path beside an unvalidated one. showOverlay's prefill is already
// consumed by applyMode in overlay.js; the "New Group…" menu item is the
// existing precedent, passing '/group '.
function openIslandTyping(char) {
  if (!isValidPrefillChar(char)) return;
  cancelAddressBarFocusReclaim();
  showOverlay('panel', { prefill: char });
}

/** How long the panel takes to retract, and the Spaces menu to fade back
 * into its mark. Keep in step with styles.css. */
const OVERLAY_RETRACT_MS = 200;

function hideOverlay({ refocusContent = true, reason = null } = {}) {
  resetOverlayDragState(rt());
  cancelAddressBarFocusReclaim();
  if (!rt().overlayMode) return;
  bumpSurfaceGeneration();
  bumpGlanceRequestEpoch();
  const closingMode = rt().overlayMode;
  const closingPurpose = rt().overlayPurpose;
  if (closingPurpose?.newSpaceLinkTitle != null) rt().newSpaceLink = null;
  const closingTrigger = rt().shieldTrigger;
  rt().overlayMode = null;
  rt().overlayPurpose = null;
  if (closingMode === 'panel' || closingMode === 'palette') revealAddressBarTab();
  if (closingMode === 'display-share' && reason !== 'display-share-resolved') {
    displayCapturePicker?.cancel(closingPurpose?.requestId);
  }
  rt().workspaceSwitcherOpen = false;
  rt().shieldAnchorRight = null;
  rt().shieldAnchorCenter = null;
  rt().shieldAnchorBottom = null;
  rt().captureAnchorRight = null;
  rt().spacesAnchorLeft = null;
  rt().spacesAnchorBottom = null;
  rt().shieldPopoverHost = null;
  rt().shieldTrigger = null;
  // A dismissed command bar means the user is done addressing — stop any
  // pending blank-tab focus reclaim so a page click can't reopen it.
  if (rt().activeTabId) rt().tabsWantingAddressBarFocus.delete(rt().activeTabId);
  if (hasLiveWindow() && rt().overlayView) {
    // Tell the overlay to close BEFORE detaching it — the panel retracts into
    // the pill, and a view that has already been removed has nothing left to
    // draw. Only the pixels linger: focus and island state hand over below at
    // once, so the user is never waiting on the animation.
    // A panel closing because the pointer left it (hover-panel-leave.js)
    // goes at once: a retract would keep the overlay view over the strip for
    // OVERLAY_RETRACT_MS and swallow the press the pointer was heading for.
    const retracts = (closingMode === 'panel' || closingMode === 'palette') && reason !== 'hover-leave';
    rt().overlayView.webContents.send('overlay:hide', { retract: retracts });
    if (rt().overlayExitTimer) {
      clearTimeout(rt().overlayExitTimer);
      rt().overlayExitTimer = null;
    }
    if (retracts || closingMode === 'spaces' || closingMode === 'glance') {
      rt().overlayExitTimer = setTimeout(bindWindowRuntime(rt(), () => {
        rt().overlayExitTimer = null;
        // Re-check: a new overlay may have opened while this was retracting,
        // in which case the view is legitimately on screen again.
        if (!rt().overlayMode && hasLiveWindow() && rt().overlayView) {
          hideOverlayView(rt().window, rt().overlayView);
        }
      }), OVERLAY_RETRACT_MS);
    } else {
      hideOverlayView(rt().window, rt().overlayView);
    }
    // Escape from the shield popover hands focus back to the control that
    // opened it, not to page content — keyboard users should land where they
    // started. The chrome webContents must take focus BEFORE the strip's DOM
    // focus() runs: the overlay held it until removeChildView above, and a
    // focus call inside an unfocused document paints no visible ring.
    const cancelled = reason === 'escape' || reason === 'cancel';
    const restoreTrigger = cancelled
      ? (
          closingMode === 'shield' ? closingTrigger
            : closingMode === 'capture' ? 'capture'
              : closingMode === 'spaces' ? 'spaces'
              : closingMode === 'group-menu' ? 'group-menu'
              // The Change control only exists while Glance is still open —
              // if the reference tab closed under the picker, fall through to
              // the ordinary content refocus instead of a hidden button.
              : closingMode === 'glance' && closingPurpose === 'change' && activeGlanceTab() ? 'glance-change'
                : null
        )
      : null;
    // The Change control lives on the Glance card, in its own document.
    if (restoreTrigger === 'glance-change') liveGlanceCardView()?.webContents.focus();
    else if (restoreTrigger) islandSurfaceContents().focus();
    // The side list's group menu names its group so that header can forget
    // its open state (and take focus back after Escape).
    const closedTrigger = closingMode === 'group-menu' && typeof closingPurpose?.groupId === 'string'
      ? `group-menu:${closingPurpose.groupId}` : null;
    stripSurfaces(rt()).send('chrome:island-state', { mode: null, trigger: closedTrigger, restoreTrigger });
    if (refocusContent && !restoreTrigger) presentationContents(tabs.get(rt().activeTabId))?.focus();
    if (retracts) {
      // Wake proximity from where the cursor is now. Moves over the expanded
      // overlay are never watched, so waiting for the next one would leave the
      // pill flat under a resting cursor until the mouse twitched.
      const point = sampledWindowCursor(rt());
      if (point) {
        updateIslandProximity(point);
        updateIslandHover(rt(), point, { sampled: true });
      }
    }
  }
}

// --- Utility sheet (design: 2026-07-22-utility-sheet-design.md) ---
// The five utility pages render here, never as tabs. One lazy transparent
// view; the page draws its own scrim + card (body.sheet in pages.css).
// utilitySheetView, utilitySheetUrl now live on the runtime record (see
// window-runtime-registry.js for their per-field doc comments).

function liveUtilitySheet(runtime = rt()) {
  const view = runtime.utilitySheetView;
  const wc = liveViewContents(view);
  return wc ? { view, wc } : null;
}

function broadcastStartPageUtilitySheetVisibility(runtime, visible) {
  for (const id of runtime.tabOrder) {
    const tab = tabs.get(id);
    if (!tab?.url?.startsWith('blanc://newtab')) continue;
    liveContents(tab)?.send('pages:start:utility-sheet-visibility', visible === true);
  }
}

// Electron can fault natively when loadURL is called again on this cached
// WebContents while its prior utility-page navigation is still settling. The
// acceptance runner made that race repeatable by opening/hiding several sheets
// faster than their documents committed; a user can do the same from menus or
// shortcuts. Keep one promise chain per native view and let only its newest
// requested destination run.
const utilitySheetNavigations = new WeakMap();

// The sheet is attached, visible and focused before its document commits, and
// its background is transparent. A load that never settles would leave an
// invisible layer over the page that swallows every click (#548), so a
// destination that has not finished loading by this deadline is discarded.
const UTILITY_SHEET_LOAD_DEADLINE_MS = 8000;

function utilitySheetNavigationState(view) {
  let state = utilitySheetNavigations.get(view);
  if (!state) {
    state = { generation: 0, settledGeneration: 0, runningGeneration: 0, tail: Promise.resolve(), deadline: null };
    utilitySheetNavigations.set(view, state);
  }
  return state;
}

function cancelUtilitySheetNavigation(view) {
  const state = view ? utilitySheetNavigations.get(view) : null;
  if (!state) return;
  state.generation += 1;
  state.settledGeneration = state.generation;
  clearTimeout(state.deadline);
}

function scheduleUtilitySheetNavigation(runtime, sheet, url) {
  const state = utilitySheetNavigationState(sheet.view);
  const generation = ++state.generation;
  clearTimeout(state.deadline);
  state.deadline = setTimeout(() => {
    if (
      state.generation === generation &&
      runtime.utilitySheetView === sheet.view &&
      runtime.utilitySheetUrl === url
    ) discardFailedUtilitySheet(runtime, sheet);
  }, UTILITY_SHEET_LOAD_DEADLINE_MS);
  const navigate = async () => {
    if (
      state.generation !== generation ||
      runtime.utilitySheetView !== sheet.view ||
      runtime.utilitySheetUrl !== url ||
      liveViewContents(sheet.view) !== sheet.wc
    ) return;
    state.runningGeneration = generation;
    try {
      await sheet.wc.loadURL(url);
    } catch {
      if (state.generation === generation && runtime.utilitySheetView === sheet.view) {
        discardFailedUtilitySheet(runtime, sheet);
      }
    }
  };
  state.tail = state.tail.then(navigate, navigate).finally(() => {
    if (state.generation === generation) {
      state.settledGeneration = generation;
      clearTimeout(state.deadline);
    }
  });
  return state.tail;
}

function utilitySheetNavigationReady(runtime, sheet) {
  if (!sheet || !runtime.utilitySheetUrl) return false;
  const state = utilitySheetNavigations.get(sheet.view);
  return !!state &&
    state.settledGeneration === state.generation &&
    !sheet.wc.isLoadingMainFrame() &&
    sameUtilityPage(sheet.wc.getURL(), runtime.utilitySheetUrl);
}

function discardFailedUtilitySheet(runtime, sheet) {
  cancelUtilitySheetNavigation(sheet.view);
  if (runtime.utilitySheetView !== sheet.view) return;
  bindWindowRuntime(runtime, () => hideUtilitySheet())();
  runtime.utilitySheetView = null;
  runtime.utilitySheetUrl = null;
  retireUtilitySheetView(runtime, sheet.view);
  if (!sheet.wc.isDestroyed()) sheet.wc.close();
}

// On Linux a closed sheet stays window-owned (hideOverlayView), so a sheet
// view that is being thrown away must also leave the view tree — after its
// native destruction has returned, never against a detached Aura hierarchy.
function retireUtilitySheetView(runtime, view) {
  const window = runtime.window;
  const remove = () => setImmediate(() => {
    if (window && !window.isDestroyed() && !liveViewContents(view) &&
        window.contentView.children.includes(view)) window.contentView.removeChildView(view);
  });
  const wc = liveViewContents(view);
  if (wc) wc.once('destroyed', remove);
  else remove();
}

function createUtilitySheet() {
  const runtime = rt();
  const view = new WebContentsView({ webPreferences: TAB_WEB_PREFERENCES });
  view.setBackgroundColor('#00000000');
  const wc = liveViewContents(view);
  if (!wc) return null;
  runtime.utilitySheetView = view;
  installChromeShortcuts(wc);
  // Esc dismisses no matter what inside the page holds focus (mirrors the
  // island overlay's handler). When a Settings picker (or similar) has armed
  // escape interest, forward Esc into the sheet first so the picker can close
  // without dismissing the whole sheet — same layering as workspaceSwitcherOpen.
  wc.on('before-input-event', bindWindowRuntime(runtime, (event, input) => {
    if (runtime.utilitySheetView !== view) return;
    if (runtime.utilitySheetUrl && input.type === 'keyDown' && input.key === 'Escape') {
      event.preventDefault();
      if (runtime.utilitySheetEscapeArmed && !wc.isDestroyed()) {
        wc.send('pages:surface:escape');
        return;
      }
      hideUtilitySheet();
    }
  }));
  // A crashed sheet renderer is dismissed and destroyed; the next open
  // lazily recreates it. Close the dead webContents — dropping the
  // reference alone leaks the crashed guest. Default refocus: nothing else
  // will hand focus back after a crash.
  wc.on('render-process-gone', bindWindowRuntime(runtime, (_event, details) => {
    diagnostics.recordRendererCrash('utility-sheet', details);
    if (runtime.utilitySheetView !== view) return;
    hideUtilitySheet();
    retireUtilitySheetView(runtime, view);
    if (!wc.isDestroyed()) wc.close();
    if (runtime.utilitySheetView === view) {
      runtime.utilitySheetView = null;
      runtime.utilitySheetUrl = null;
    }
  }));
  // A clean close does not emit render-process-gone. Never leave the cached
  // JS reference pointing at a WebContentsView whose `.webContents` now reads
  // back undefined; the next utility-page open would otherwise pass a dead
  // native object into loadURL/addChildView.
  wc.once('destroyed', bindWindowRuntime(runtime, () => {
    if (runtime.utilitySheetView !== view) return;
    hideUtilitySheet();
    cancelUtilitySheetNavigation(view);
    if (hasLiveWindow()) runtime.window.contentView.removeChildView(view);
    runtime.utilitySheetView = null;
    runtime.utilitySheetUrl = null;
  }));
  // Default-deny (design §4): utility→utility stays in-sheet; http(s)
  // opens a real tab (createTab's dismissal covers the sheet); approved
  // handoff protocols go to the OS; everything else — and every
  // window.open — dies.
  wc.on('will-navigate', bindWindowRuntime(runtime, (event, targetUrl) => {
    if (runtime.utilitySheetView !== view) return event.preventDefault();
    if (isUtilityUrl(targetUrl)) {
      if (!sameUtilityPage(runtime.utilitySheetUrl, targetUrl)) discardUtilityImportState(runtime);
      runtime.utilitySheetUrl = targetUrl; // keep the toggle honest across in-sheet nav
      runtime.utilitySheetEscapeArmed = false; // document is about to be replaced
      return;
    }
    event.preventDefault();
    if (/^https?:\/\//i.test(targetUrl)) {
      const id = createTab(targetUrl);
      if (id) setActiveTab(id);
    } else if (isFavoritesPageUrl(targetUrl)) {
      // The sheet's Favorites link: Favorites is a page in a tab now.
      hideUtilitySheet();
      openInternalPage(FAVORITES_PAGE_URL);
    } else {
      handOffToOs(targetUrl);
    }
  }));
  wc.on('did-fail-load', bindWindowRuntime(runtime, (_event, code, _description, url, isMainFrame) => {
    const state = utilitySheetNavigations.get(view);
    if (isMainFrame && code !== -3 && runtime.utilitySheetView === view &&
        sameUtilityPage(runtime.utilitySheetUrl, url) && state?.runningGeneration === state?.generation) {
      discardFailedUtilitySheet(runtime, { view, wc });
    }
  }));
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  return { view, wc };
}

/** Page identity, not URL spelling: each utility page is one document per
 * blanc:// host, and accepted spellings differ (typed "blanc://settings"
 * vs the menu's "blanc://settings/"). */
function sameUtilityPage(a, b) {
  try { return new URL(a).host === new URL(b).host; } catch { return false; }
}

function showUtilityPage(url) {
  if (!hasLiveWindow()) return;
  const runtime = rt();
  let sheet = liveUtilitySheet(runtime);
  // Toggle: a direct re-invocation (menu/accelerator) of the shown page
  // closes it. Overlay-hosted entry points can never hit this — summoning
  // the overlay already dismissed the sheet.
  if (runtime.utilitySheetUrl && sheet && sameUtilityPage(runtime.utilitySheetUrl, url)) {
    if (utilitySheetNavigationReady(runtime, sheet) && sheet.view.getVisible()) return hideUtilitySheet();
    // Repeated invocation while loading is one request, not a toggle or a
    // second loadURL racing the first document's commit.
    cancelAddressBarFocusReclaim(runtime);
    focusUtilitySheet(runtime, sheet);
    return;
  }
  if (runtime.utilitySheetUrl) discardUtilityImportState(runtime);
  // One floating layer at a time, in both directions.
  hideOverlay({ refocusContent: false });
  if (!sheet) {
    // A WebContentsView keeps its JS wrapper after close(), but its
    // `.webContents` becomes undefined. Clear both halves of the cached state
    // before constructing the replacement so stale callbacks cannot win.
    runtime.utilitySheetView = null;
    runtime.utilitySheetUrl = null;
    sheet = createUtilitySheet();
  }
  if (!sheet) return;
  cancelAddressBarFocusReclaim(runtime);
  bumpSurfaceGeneration(runtime);
  runtime.utilitySheetUrl = url;
  runtime.utilitySheetEscapeArmed = false;
  scheduleUtilitySheetNavigation(runtime, sheet, url);
  // Mirror tabs: a detached view's document still reports visibilityState
  // 'visible' and never background-throttles — toggle real visibility.
  // On Linux the sheet is never detached between opens (#594): Electron 44 /
  // Wayland leaves a re-attached renderer hidden while it still takes focus
  // and clicks — the same failure overlay-view-lifecycle.js guards against.
  sheet.view.setVisible(true);
  showOverlayView(runtime.window, sheet.view);
  // The floating Island stays above the sheet, as the strip's Island does.
  restackIslandFloatViews(runtime);
  // A pending permission prompt must stay above the sheet — a buried prompt
  // has no visible Allow/Block until the sheet happens to be dismissed.
  bindWindowRuntime(runtime, restackPermissionView)();
  resizeActiveView();
  focusUtilitySheet(runtime, sheet);
  broadcastStartPageUtilitySheetVisibility(runtime, true);
  if (pairingSheet?.runtime === runtime) updatePairingWatch();
}

function focusUtilitySheet(runtime, sheet) {
  const prompt = runtime.permissionViewAttached ? liveViewContents(runtime.permissionView) : null;
  (prompt ?? sheet.wc).focus();
}

function discardUtilityImportState(runtime, { discardTabHandoff = true } = {}) {
  if (sameUtilityPage(runtime.utilitySheetUrl, 'blanc://tab-import/')) {
    forgetTabImportForRuntime(runtime.id, 'cancel');
    // F45: closing Bring Your Tabs also drops a parsed Arc sidebar.
    arcImport.discard();
  }
  if (
    discardTabHandoff &&
    sameUtilityPage(runtime.utilitySheetUrl, 'blanc://tab-handoff/') &&
    pendingTabHandoff?.runtimeId === runtime.id
  ) {
    pendingTabHandoff = null;
  }
}

function hideUtilitySheet({ refocusContent = true, discardTabHandoff = true } = {}) {
  const runtime = rt();
  if (!runtime.utilitySheetUrl) return;
  discardUtilityImportState(runtime, { discardTabHandoff });
  bumpSurfaceGeneration(runtime);
  runtime.utilitySheetUrl = null;
  runtime.utilitySheetEscapeArmed = false;
  runtime.syncPairSheetPending = false;
  cancelUtilitySheetNavigation(runtime.utilitySheetView);
  const sheet = liveUtilitySheet(runtime);
  if (hasLiveWindow() && sheet) {
    hideOverlayView(runtime.window, sheet.view);
    sheet.view.setVisible(false);
  }
  if (refocusContent) presentationContents(tabs.get(runtime.activeTabId))?.focus();
  broadcastStartPageUtilitySheetVisibility(runtime, false);
  // A hidden Settings sheet no longer shows its pairing code (design 2026-10-28 §6.2).
  if (pairingSheet?.runtime === runtime) updatePairingWatch();
}

let onePasswordFillController = null;
// The capsule surface controller (Task 6 wires it); declared here because
// bumpSurfaceGeneration below must reference it before it exists.
let fillStatusSurface = null;

/** The single mutator for runtime.surfaceGeneration — every working-surface
 * transition (overlay, utility sheet, Glance, permission arrival, real tab
 * switch) funnels through here so the 1Password fill flow's invalidation
 * and the capsule's dismissal can never disagree. Never inline the
 * increment at a call site. */
function bumpSurfaceGeneration(runtime = rt()) {
  runtime.surfaceGeneration += 1;
  fillStatusSurface?.invalidatePending(runtime.id);
}

/** The surface a Glance choice was made from went away (see
 * window-runtime-registry.js glanceRequestEpoch). */
function bumpGlanceRequestEpoch() {
  rt().glanceRequestEpoch = (rt().glanceRequestEpoch ?? 0) + 1;
}

/** A visible pane's page took keyboard focus (tab-view.js). Only the strip's
 * focus cue needs to hear about it; nothing is re-laid out. */
function noteFocusedPane(owner, tabId) {
  if (!owner || !isVisiblePaneId(owner, tabId)) return;
  // Split View: the focused pane IS the active tab. Attaching a view can
  // fire a transient focus, so act only if it still holds focus a tick later.
  if (tabId !== owner.activeTabId && visibleSplitTabIds(owner).includes(tabId)) {
    setImmediate(() => withWindowRuntime(owner, () => {
      const tab = tabs.get(tabId);
      if (!visibleSplitTabIds(owner).includes(tabId) || owner.activeTabId === tabId) return;
      if (presentationContents(tab)?.isFocused?.() !== true) return;
      setActiveTab(tabId, { focusContent: false });
    }));
    return;
  }
  if (owner.focusedPaneTabId === tabId) return;
  owner.focusedPaneTabId = tabId;
  if (owner.glanceTabId == null) return;
  withWindowRuntime(owner, () => {
    if (!hasLiveWindow()) return;
    stripSurfaces(rt()).send('chrome:glance-layout', currentGlanceLayoutPayload());
  });
}

/** A pane blurred, or the window was activated (Linux then restores focus
 * to the last focused view without a webContents 'focus' event): record
 * whichever visible pane really holds focus now. With neither (a chrome
 * surface took focus) the record stays as it was. */
function syncFocusedPane(owner) {
  if (!owner) return;
  const id = livePaneId(owner, (tabId) => presentationContents(tabs.get(tabId)));
  if (id != null) noteFocusedPane(owner, id);
}

/** Glance closed, the roles swapped, the main page changed, or the reference
 * left: commands without a sending pane go to the main page again (spec:
 * Commands follow focus). A pane that then takes or keeps focus is recorded
 * by its focus event, by the sync after Glance attaches, or by the window's
 * activation. */
function resetFocusedPane() {
  rt().focusedPaneTabId = rt().activeTabId ?? null;
}

// --- Ambient fill hint (spec §5) ---------------------------------------
// Structure-only probe on the ACTIVE tab; the scheduler owns epochs, the
// identity token, and the single recheck (fill-hint.js, unit-tested).
// Probe callbacks resolve outside any ALS binding, so the hint write
// rebinds the tab's own runtime before broadcasting — same rule as the
// capture broadcasts.
const HINT_PROBE_SCRIPT = ONE_PASSWORD_AVAILABLE ? buildHintProbeScript() : null;
const fillHintScheduler = !ONE_PASSWORD_AVAILABLE ? null : createFillHintScheduler({
  runProbe: (tab) => liveContents(tab).executeJavaScriptInIsolatedWorld(
    FILL_WORLD_ID, [{ code: HINT_PROBE_SCRIPT }]
  ),
  isEligible: (tab) => {
    const wc = liveContents(tab);
    if (!wc || wc.isDestroyed() || tab.asleep) return false;
    const { onePasswordEnabled, onePasswordAccount } = settings.getSettings();
    if (!onePasswordEnabled || !String(onePasswordAccount ?? '').trim()) return false;
    const url = wc.getURL();
    if (!parseOnePasswordWebUrl(url) || isUtilityUrl(url)) return false;
    const runtime = windowRuntimes.runtimeForTab(tab.id);
    return isVisiblePaneId(runtime, tab.id); // both panes; private eligible, quiet excluded above
  },
  tabEpoch: (tab) => tab.navEpoch,
  contentsToken: (tab) => liveContents(tab)?.id ?? null,
  onHint: (tab, hinted) => {
    if ((tab.fillHint === true) === hinted) return;
    tab.fillHint = hinted;
    const runtime = windowRuntimes.runtimeForTab(tab.id);
    if (runtime) withWindowRuntime(runtime, () => broadcastTabs());
  },
  setTimeout,
  clearTimeout,
});

function captureOnePasswordTarget(runtime) {
  if (!runtime || !runtime.window || runtime.window.isDestroyed()) return null;

  // A featureful window.open stays a real BrowserWindow for OAuth/SSO. When
  // that popup owns focus, it is the page the user asked to fill. Falling
  // through to runtime.activeTabId would focus the opener underneath it;
  // sites such as Google may dismiss their login popup on that focus loss.
  const focusedWindow = BrowserWindow.getFocusedWindow();
  const focusedContents = focusedWindow?.webContents;
  if (
    focusedWindow !== runtime.window &&
    focusedWindow && !focusedWindow.isDestroyed() &&
    focusedContents && !focusedContents.isDestroyed() &&
    windowRuntimes.runtimeForAuxiliaryContent(focusedContents.id) === runtime
  ) {
    return {
      kind: 'popup',
      runtime,
      runtimeId: runtime.id,
      webContentsId: focusedContents.id,
      url: focusedContents.getURL(),
      webContents: focusedContents,
      window: focusedWindow,
      pickerPoint: { x: 16, y: 16 },
    };
  }

  // With Glance open the fill targets the focused pane (spec: Commands
  // follow focus); menu, shortcut and chip all arrive without a sender.
  const tab = browserCommandTab(runtime);
  const wc = liveContents(tab);
  if (!tab || !wc || wc.isDestroyed()) return null;
  const island = runtime.islandRect;
  // Fallback anchor when the field cannot be located: the reference's own
  // top edge rather than the Island, which sits over the other pane.
  const paneBounds = tab.id === runtime.glanceTabId ? tab.view.getBounds() : null;
  return {
    kind: 'tab',
    runtime,
    runtimeId: runtime.id,
    tabId: tab.id,
    navEpoch: tab.navEpoch,
    url: wc.getURL(),
    webContents: wc,
    window: runtime.window,
    pickerPoint: paneBounds
      ? { x: paneBounds.x + Math.round(paneBounds.width / 2), y: paneBounds.y }
      : island
        ? { x: island.x + Math.round(island.width / 2), y: island.y + island.height }
        : { x: 16, y: runtime.chromeHeight },
  };
}

function isOnePasswordTargetCurrent(target) {
  if (!target?.runtime || target.runtime.id !== target.runtimeId) return false;
  if (!target.window || target.window.isDestroyed()) return false;
  if (target.surfaceGeneration !== undefined
      && target.surfaceGeneration !== target.runtime.surfaceGeneration) return false;
  if (target.kind === 'popup') {
    const wc = target.webContents;
    return !!wc && !wc.isDestroyed()
      && wc.id === target.webContentsId
      && windowRuntimes.runtimeForAuxiliaryContent(wc.id) === target.runtime
      && BrowserWindow.fromWebContents(wc) === target.window
      && wc.getURL() === target.url;
  }
  if (!isVisiblePaneId(target.runtime, target.tabId)) return false;
  const tab = tabs.get(target.tabId);
  if (!tab || tab.navEpoch !== target.navEpoch) return false;
  const wc = liveContents(tab);
  return wc === target.webContents && !wc.isDestroyed() && wc.getURL() === target.url;
}

/** True when the ONLY reason the target is stale is a surface transition —
 * the user opened ⌘L/a sheet/Glance, switched tabs (even away and back), or
 * a permission prompt arrived. Such aborts are silent: the user chose to
 * leave (spec: Flow-level invalidation). */
function onePasswordSurfaceChanged(target) {
  if (!target?.runtime || target.surfaceGeneration === undefined) return false;
  return target.surfaceGeneration !== target.runtime.surfaceGeneration;
}

function prepareOnePasswordTarget(target) {
  return withWindowRuntime(target.runtime, () => {
    hideOverlay({ refocusContent: false });
    hideUtilitySheet({ refocusContent: false });
    // A notice left by an earlier attempt is stale now (#740). This
    // dismisses without bumping the surface generation.
    fillStatusSurface?.invalidatePending(target.runtime.id);
    // Capture AFTER the controller-owned cleanup above: a palette-started
    // fill closes the overlay as part of starting, which must not
    // self-invalidate (spec: Flow-level invalidation).
    target.surfaceGeneration = target.runtime.surfaceGeneration;
  });
}

/** Native-dialog fallback for the capsule surface: the only main-side
 * consumer of the fill copy table, built in the active interface language.
 * Decision kinds keep Cancel as default/cancel id (today's `defaultId: 1`
 * safety); notices are a single OK. */
async function showFillFallbackDialog(target, kind) {
  if (!target?.window || target.window.isDestroyed?.()) return 'cancel';
  const entry = fillCopy(mainI18n.t)[kind];
  const def = FILL_KINDS[kind];
  if (!entry || !def) return 'cancel';
  const decision = def.mode === FILL_MODES.DECISION;
  const { response } = await dialog.showMessageBox(target.window, {
    type: decision ? 'question' : 'warning',
    title: entry.title,
    message: entry.title,
    detail: entry.body,
    buttons: decision ? [entry.primaryLabel, entry.cancelLabel] : [mainI18n.t('dialog.ok')],
    defaultId: decision ? 1 : 0,
    cancelId: decision ? 1 : 0,
    noLink: true,
  });
  return decision && response === 0 ? 'primary' : 'cancel';
}

/** CSS field rect → window anchor, read against the tab's CURRENT view
 * bounds and zoom (vertical tabs, Glance, and non-100% zoom all move the
 * mapping). Null when the tab/view no longer matches the captured target —
 * the controller then falls back to the island pill anchor. */
function onePasswordToWindowPoint(target, rect) {
  if (target.kind === 'popup') {
    if (!isOnePasswordTargetCurrent(target)) return null;
    const { width, height } = target.window.getContentBounds();
    return pickerAnchorPoint({
      rect,
      viewBounds: { x: 0, y: 0, width, height },
      zoomFactor: target.webContents.getZoomFactor(),
    });
  }
  const tab = tabs.get(target.tabId);
  const view = tab?.view;
  const wc = liveContents(tab);
  if (!view || !wc || wc !== target.webContents || wc.isDestroyed()) return null;
  return pickerAnchorPoint({ rect, viewBounds: view.getBounds(), zoomFactor: wc.getZoomFactor() });
}

function getFillStatusSurface() {
  if (!ONE_PASSWORD_AVAILABLE) return null;
  if (!fillStatusSurface) {
    fillStatusSurface = createFillStatusSurface({
      ensureView: (target) => withWindowRuntime(target.runtime, () => {
        const view = ensureFillStatusView();
        return view
          ? {
            webContents: view.webContents,
            id: view.webContents.id,
            loaded: rt().fillStatusViewLoaded === true,
          }
          : null;
      }),
      attach: (target) => withWindowRuntime(target.runtime, () => attachFillStatusView(target.tabId)),
      hide: (target) => withWindowRuntime(target.runtime, () => detachFillStatusView()),
      showFallbackDialog: showFillFallbackDialog,
      restoreFocus: (target) => {
        // Reason-aware: the surface only calls this on plain dismissals,
        // and a stale target (page changed, surface replaced) no-ops.
        if (isOnePasswordTargetCurrent(target)) target.webContents.focus();
      },
      setTimeout,
      clearTimeout,
    });
  }
  return fillStatusSurface;
}

function getOnePasswordFillController() {
  if (!ONE_PASSWORD_AVAILABLE) return null;
  if (!onePasswordFillController) {
    const surface = getFillStatusSurface();
    onePasswordFillController = createCredentialFillController({
      broker: onePasswordBroker,
      Menu,
      getSettings: settings.getSettings,
      captureTarget: captureOnePasswordTarget,
      isTargetCurrent: isOnePasswordTargetCurrent,
      surfaceChanged: onePasswordSurfaceChanged,
      prepareTarget: prepareOnePasswordTarget,
      openSettings: () => openSettingsSection('onepassword'),
      notify: (target, kind) => surface.notice(target, kind),
      confirm: (target, kind) => surface.decision(target, kind),
      toWindowPoint: onePasswordToWindowPoint,
      deviceSupported: () => ONE_PASSWORD_DEVICE_SUPPORTED,
    });
  }
  return onePasswordFillController;
}

function fillLoginFromOnePassword() {
  const controller = getOnePasswordFillController();
  return controller ? controller.fill(rt()) : Promise.resolve(false);
}

function normalizeAddressInput(input) {
  const trimmed = input.trim();
  const scheme = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):\/\//)?.[1]?.toLowerCase();
  if (scheme) {
    // Script-executing schemes must never be navigable from the address bar.
    if (scheme === 'http' || scheme === 'https' || scheme === 'blanc') return trimmed;
    return settings.searchUrlFor(trimmed);
  }
  if (/^localhost(:\d+)?(\/|$)/.test(trimmed)) return `http://${trimmed}`;
  if (/^(\d{1,3}\.){3}\d{1,3}(:\d+)?(\/|$)/.test(trimmed)) return `http://${trimmed}`; // bare IPv4
  // A search operator such as site:example.com puts a colon where the host
  // would be; only a numeric port may follow one there, as the ⌘L panel's
  // looksLikeAddress() already assumes. Text with user:pass@ keeps its old
  // path rather than being sent to the search engine.
  const host = trimmed.split(/[/?#]/, 1)[0];
  if (!host.includes('@') && /:(?!\d+$)/.test(host)) return settings.searchUrlFor(trimmed);
  const looksLikeDomain = /^[^\s]+\.[a-zA-Z]{2,}(\/[^\s]*)?$/.test(trimmed);
  if (looksLikeDomain) return `https://${trimmed}`;
  return settings.searchUrlFor(trimmed);
}

/** The full typed-address routing pipeline — shared by the tabs:navigate IPC
 * handler and the address-bar menu's Paste and Go, so the two can't drift. */
function navigateTabToAddress(id, rawText, { shared = false } = {}) {
  const tab = tabs.get(id);
  if (!tab) return;
  if(!shared&&tab.sharedTabId)sharedRuntimeSync.supersede(windowRuntimes.runtimeForTab(id)??rt(),tab.sharedTabId,'nav');
  // Checked against the raw address-bar text, before normalizeAddressInput
  // — a bare mailto:/tel: URI has no "://" and would otherwise fall
  // through its domain-guessing heuristic into an unreachable https:// URL.
  if (handOffToOs(rawText, { trusted: true })) return;
  // A known bang wins over every address rule (the overlay checks the same
  // way, before looksLikeAddress); an unknown code or bangs off leaves the
  // text to normalizeAddressInput untouched.
  const bang = bangResolver.resolveTyped(rawText, { private: tab.private });
  if (bang && testSearchNavigationCapture) {
    testSearchSubmission = { engine: 'bang', code: bang.code, query: bang.query, url: bang.url };
    return;
  }
  const target = bang ? bang.url : normalizeAddressInput(rawText);
  if (testSearchNavigationCapture) {
    // The acceptance suite runs offline: record where Enter would have gone.
    testSearchSubmission = { engine: 'address', query: rawText, url: target };
    return;
  }
  // A typed utility address opens the sheet, never navigates the tab.
  if (isUtilityUrl(target)) return openInternalPage(target);
  // An inert tab stays as it is (document-policy.js): a typed address opens
  // in a new ordinary tab instead, as it would after copying the link.
  if (tab.inert) {
    setActiveTab(createTab(target, { private: tab.private }), { focusContent: true });
    return;
  }
  rt().tabsWantingAddressBarFocus.delete(id);
  // An address from the address bar (a bare domain, an https:// address or a
  // bang) drops back to HTTP once if HTTPS fails to connect or fails TLS
  // (typed-https-fallback.js; the fork's typed_https_fallback.h agrees). A
  // Shared Space tab following another device's navigation never does: nobody
  // typed that address here.
  tab.typedHttpsFallback = shared ? null : typedHttpsFallback(bang ? bang.url : rawText, target);
  // A quiet tab navigates in one step: restore() and a navigation are mutually
  // exclusive, so this spends the snapshot and loads the target directly.
  if (tab.asleep) {
    wakeTab(id, { navigateTo: target }).catch(() => {});
    return;
  }
  // Rapid re-navigation (Enter twice, Paste and Go twice) aborts the in-flight
  // load — loadURL rejects with ERR_ABORTED; that's routine, not an error.
  const wc = liveContents(tab);
  const owner = windowRuntimes.runtimeForTab(id);
  return queueTabNavigation(wc, {
    isCurrent: () => tabs.get(id) === tab && liveContents(tab) === wc && windowRuntimes.runtimeForTab(id) === owner,
    run: contents => contents.loadURL(target),
  });
}

/** Paste and Go = navigate + dismiss the island, exactly like pressing Enter.
 * The menu action and the F19-3 acceptance binding both use THIS wrapper, so
 * the scenario's "closes the island" half asserts the real code path. */
function pasteAndGo(id, rawText) {
  navigateTabToAddress(id, rawText);
  hideOverlay();
}

/** Is this URL's site on the ad-block exception list? Read live so a change
 *  from either Settings or a slash command shows up on the next broadcast. */
function isHostnameExcepted(url) {
  const hostname = blockableHostname(url);
  return !!hostname && settings.getSettings().adblockExceptions.includes(hostname);
}

function serializeTabs() {
  // Settings → General → Match site colors. Off keeps the strip on the
  // theme background by projecting no site color at all.
  const { adblockEnabled, islandSiteColors } = settings.getSettings();
  // Keep this projection self-contained: unit tests lift it without the rest
  // of Electron. The full byte/dimension validator already ran at every tab,
  // session, bookmark, and sync ingress; this final guard ensures only PNG
  // data—not a page-controlled URL—can ever cross into privileged chrome.
  const rendererFavicon = (value) =>
    typeof value === 'string' && value.startsWith('data:image/png;base64,')
      ? value
      : null;
  return rt().tabOrder
    .map((id) => tabs.get(id))
    .filter(Boolean)
    .map((tab) => {
      // This broadcast reaches both chrome renderers roughly ten times a
      // second. Keep it a projection: new main-process fields must never
      // cross this boundary merely because they were added to a tab record.
      const rest = {
        id: tab.id,
        syncNotSynced:tab.sharedUnsynced===true,
        // F46: the label to draw — the person's name when renamed, else the
        // page's title. pageTitle carries the page's own title only while the
        // tab is renamed (tooltips, Quick Switcher). Inline on purpose: tests
        // lift this function without tab-name.js.
        title: tab.customTitle || tab.title,
        pageTitle: tab.customTitle ? tab.title : null,
        url: tab.url,
        isLoading: tab.isLoading,
        canGoBack: tab.readerActive === true || tab.canGoBack,
        canGoForward: tab.canGoForward,
        favicon: rendererFavicon(tab.favicon),
        bookmarked: tab.bookmarked,
        blockedCount: tab.blockedCount,
        private: tab.private,
        pinned: tab.pinned,
        // shownMuted() in tab-audio.js, spelled out: this projection stays
        // self-contained for the tests that lift it.
        muted: !!(tab.muted || (tab.siteMuted && !tab.siteUnmuted)),
        // isCurrentlyAudible() describes a playing stream even when Electron
        // has muted its output. Chrome should report sound only when it can
        // actually reach the speakers.
        audible: tab.audible && !(tab.muted || tab.backgroundAutoplayMuted || (tab.siteMuted && !tab.siteUnmuted)),
        groupId: tab.groupId,
        splitId: tab.splitId ?? null,
        pageBg: islandSiteColors ? tab.pageBg : null,
        themeColor: islandSiteColors ? tab.themeColor : null,
        // The sole Quiet Tabs field chrome may see. Operational sleep state
        // and snapshots remain main-process-only.
        asleep: tab.asleep,
        // Capture projection only — the record (anchors, frame counts) is
        // main-process-only, like every capture-state internal (spec §8).
        capture: tab.capture ?? { audio: false, video: false },
        // Ambient login-form hint — display state only, never persisted
        // or synced (spec §5).
        fillHint: tab.fillHint === true,
        readerAvailable: tab.readerAvailable === true,
        readerActive: tab.readerActive === true,
      };
      // Whether ads are allow-listed here. Derived rather than stored: the
      // exception list is edited from Settings and the slash commands alike,
      // and without this the chrome shows NOTHING on an excepted site (the
      // shield hides at a 0 count), so "/allow-ads" left no visible trace and
      // "/block-ads" appeared to do nothing when it lifted the exception.
      const excepted = isHostnameExcepted(rest.url);
      // Chip state is fully derived here (shield-model.js) so the strip and
      // overlay only ever render what the broadcast says.
      const shield = shieldChipState({
        url: rest.url,
        blockedCount: rest.blockedCount,
        excepted,
        adblockEnabled,
        provider: !tab.private && blockingProviders?.active === 'ublock-origin' ? 'ublock-origin' : 'blanc',
        readiness: !tab.private ? blockingProviders?.status(tab.profileId).phase : 'ready',
        t: mainI18n.t,
      });
      // Derived exactly once, here. A quiet tab has no view, but it reached
      // quiet only after committing, so its stored URL is honest in that one
      // state. Do not broaden committedUrlOf's null default: it prevents an
      // ahead-of-navigation URL from making a false security claim.
      const committedUrl = rest.asleep ? rest.url : committedUrlOf(tab.view);
      const connection = connectionFor({
        url: committedUrl,
        isLoading: rest.isLoading,
      });
      const targetUrl = tab.certificateError?.url ?? committedUrl ?? '';
      let certificateRecord = null;
      try {
        const wc = liveContents(tab);
        if (wc) certificateRecord = certificateObserver.get(wc.session, targetUrl);
      } catch { /* a view can disappear while projecting; fail neutral */ }
      const siteInfo = buildSiteInfo(targetUrl, {
        certificateRecord,
        certificateError: tab.certificateError,
        certificateException: tab.documentCertificateException,
        blockedCount: rest.blockedCount,
        t: mainI18n.t,
      });
      if (rest.private && rest.favicon) {
        // A page-favicon URL belongs to the tab's browsing session. Sending a
        // private tab's remote URL into persistent chrome would make the chrome
        // session fetch it again merely to paint the pill/overlay/rail, escaping
        // the non-persistent private-session boundary. Private rows deliberately
        // use the renderer's neutral fallback instead.
        return { ...rest, favicon: null, excepted, shield, connection, siteInfo };
      }
      return { ...rest, excepted, shield, connection, siteInfo };
    });
}

// Open tabs persist across launches (restored in app.whenReady).
// `groupIds` is parallel to `urls` (null = ungrouped); `groups` holds the
// group records those ids point at.
let sessionStore = null;
const ensureSessionStore = () => (sessionStore ??= new JsonStore('session', {}));
// Set by the restore path when session.json is a newer format than this
// build understands (loadWorkspace's readOnly) — persistSession must never
// rewrite a file it can't fully round-trip.
let sessionReadOnly = false;

// Rolling ads-blocked counter for the start page's margin note, plus the
// per-day buckets its tally layout charts. Weeks start Monday 00:00 local;
// the count resets lazily on the first touch (read or increment) after a
// week boundary. The arithmetic lives in adblock-stats.js, unit-tested.
let adblockStatsStore = null;
const ensureAdblockStats = () => {
  if (!adblockStatsStore) {
    adblockStatsStore = new JsonStore('adblock-stats', { weekStart: 0, blocked: 0, days: [0, 0, 0, 0, 0, 0, 0] });
    // A profile written by a build without buckets loads as {weekStart, blocked}.
    adblockStats.normalizeWeekStats(adblockStatsStore.data);
  }
  return adblockStatsStore;
};

function adblockWeekStats() {
  const s = ensureAdblockStats();
  if (s.data.weekStart !== adblockStats.currentWeekStart()) {
    s.update((d) => adblockStats.rollWeekStats(d));
  }
  return s;
}

let isQuitting = false;
// Set once the last Windows/Linux window's close has saved the session with
// that window's tabs. Its pages are torn down before window-all-closed starts
// the quit, and a session write in between would save the window without the
// pages it lost. A new main window clears it: Blanc did not quit after all.
let sessionHeldForQuit = false;
let sessionPersistenceSuspended = false;
function endCancelledRestart() {
  isQuitting = false;
  for (const runtime of windowRuntimes.all()) {
    if (runtime.window && !runtime.window.isDestroyed()) { runtime.closing = false; runtime.window.show(); }
  }
}
const restartApp = createAppRestarter({ app, webContents, beforeRelaunch: drmSupport.beforeRelaunch, onCancelled: endCancelledRestart });
app.on('will-quit', () => {
  for (const snapshot of [...sleepSnapshots.values()]) {
    const wc = snapshot.view?.webContents;
    if (wc && !wc.isDestroyed()) wc.close();
  }
  sleepSnapshots.clear(); // retained views, POST bodies, and form values
  for (const runtime of windowRuntimes.all()) {
    for (const entry of runtime.closedEntries ?? []) {
      if (entry.view) downgradeHeldEntry(entry);
      clearTimeout(entry.expiryTimer);
      entry.expiryTimer = null;
    }
  }
  blockingProviders?.stop();
  onePasswordBroker?.stop();
});
// The start of every quit: the final Space captures, and the flag every
// session writer checks. Runs again harmlessly when an update restart's own
// before-quit follows.
function beginQuit() {
  // Shared targets were persisted before materialization. Leave them for
  // restoration rather than starting or waiting on page loads during quit.
  glanceCards.flush(); // a card moved inside the save debounce keeps its place
  forEachWindowRuntime((runtime) => {
    if (!runtime.closing && !runtime.workspaceTransition && runtime.workspaceId) {
      const existing = namedWorkspaces.get(runtime.workspaceId);
      if (existing) namedWorkspaces.saveCapture(existing.id, workspaceCapture(runtime, { previousActiveIndex: existing.activeIndex }));
    }
    namedWorkspaces.flushPending();
  });
  isQuitting = true;
  for (const runtime of windowRuntimes.all()) {
    forgetTabImportForRuntime(runtime.id, 'cancel');
  }
}
app.on('before-quit', beginQuit);

/** Builds one window's persistable session entry — the exact shape
 * persistSession() writes into session.json's windows[] array. Pulled out
 * of persistSession so the Named Workspace capture path can reuse this same
 * proven shape (private-tab exclusion, active-index rule, id/profileId)
 * instead of re-deriving it and risking drift between the two callers. */
function captureWindowEntry(runtime, { previousActiveIndex = 0 } = {}) {
  // Private tabs leave no trail, error pages persist their real destination,
  // and url-less adopted children drop out in lockstep with their metadata.
  syncTabLayout(runtime);
  const entries = persistableEntries(runtime.tabOrder.map((id) => tabs.get(id)));
  const persistedGroups = runtime.groups.filter(group=>entries.some(item=>item.groupId===group.id)||(runtime.sharedGroupPersistence&&runtime.sharedGroupIds?.includes(group.id)));
  // The band's place counts only items that are written, so a private tab or
  // a group held only by private tabs never shifts it on the next launch.
  // closedIndex counts groups and ungrouped tabs; closedSlot, the rollback
  // copy, counts groups only.
  const persistedIds = new Set(entries.map((item) => item.id));
  const above = itemsOf(tabLayoutList(runtime)).slice(0, runtime.closedSlot)
    .filter((item) => (item.groupId ? persistedGroups.some((group) => group.id === item.id) : persistedIds.has(item.id)));
  const closedIndex = above.length;
  const closedSlot = above.filter((item) => item.groupId).length;
  const entry = {
    id: runtime.id,
    profileId: runtime.profileId,
    // Named Workspaces single-window binding (Task 6): a POINTER, never the
    // tab set — the workspace's own tabs already live in workspaces.json,
    // autosaved separately (see autosaveWorkspaceBindings). null for a
    // scratch window. This is what lets releaseStartup re-bind the window to
    // the same workspace on the next launch instead of silently reverting to
    // scratch and leaving workspaces.json's copy stale the moment anything
    // is edited post-relaunch.
    workspaceId: runtime.workspaceId ?? null,
    urls: entries.map((item) => item.url),
    groupIds: entries.map((item) => item.groupId),
    pinned: entries.map((item) => item.pinned),
    meta: entries.map((item) => sessionTabMeta(tabs.get(item.id))),
    ...(entries.some(item=>tabs.get(item.id)?.sharedTabId)?{tabIds:entries.map(item=>tabs.get(item.id)?.sharedTabId??null)}:{}),
    ...(entries.some((item) => tabs.get(item.id)?.localFile === true) ? {
      localFiles: entries.map((item) => tabs.get(item.id)?.localFile === true),
    } : {}),
    groups: persistedGroups,
    ...savedWindowSplits(runtime, entries),
    // Every tab's document-policy mark, under a stamp (document-policy.js).
    ...documentPolicy.stampedColumn(entries.map((item) => tabs.get(item.id))),
    ...(closedSlot > 0 ? { closedSlot } : {}),
    sectionOrder: true,
    ...(closedIndex > 0 ? { closedIndex } : {}),
    activeIndex: previousActiveIndex,
  };
  // A private or provisional active tab preserves this window's last good
  // persisted selection rather than shifting focus on the next launch.
  const activeIndex = entries.findIndex((item) => item.id === runtime.activeTabId);
  if (activeIndex >= 0) entry.activeIndex = activeIndex;
  return entry;
}

function persistSession() {
  // Teardown closes tabs one by one; saving then would erode the session
  // file down to whatever closed last before the process exits.
  if (isQuitting || sessionHeldForQuit || sessionPersistenceSuspended || tabs.size === 0) return;
  if (sessionReadOnly) return; // a newer format owns this file — never rewrite it
  ensureSessionStore().update((d) => {
    const previous = loadWorkspace(d);
    const previousById = new Map(previous.windows.map((entry) => [entry.id, entry]));
    const windows = windowRuntimes.all().filter(savesSessionEntry).map((runtime) => captureWindowEntry(runtime, {
      previousActiveIndex: previousById.get(runtime.id)?.activeIndex ?? 0,
    }));
    const activeWindowId = windowRuntimes.all().includes(focusedRuntime)
      ? focusedRuntime.id
      : windows[0]?.id ?? PRIMARY_WINDOW_ID;
    Object.assign(d, buildSaveShape(windows, d, { activeWindowId }));
  });
  // Named Workspaces autosave rides this exact call site: same guards above
  // (never during teardown/suspension/quit), same 250ms JsonStore debounce,
  // no new timer. Kept out of this function's own body — not folded in as a
  // loop here — so test/unit/session-meta.test.js's vm-sandboxed lift of
  // persistSession's literal source (it cannot require() this Electron-only
  // file) never needs to know the profile-scoped workspaces store exists;
  // that test stubs this one call as a no-op.
  autosaveWorkspaceBindings();
}

function removePersistedProfileWorkspaces(profileId) {
  if (isQuitting || sessionPersistenceSuspended || sessionReadOnly) return false;
  const store = ensureSessionStore();
  const removed = removeProfileWorkspaces(store.data, profileId);
  if (removed.readOnly) {
    sessionReadOnly = true;
    return false;
  }
  return store.updateAndFlush((data) => {
    Object.assign(data, buildSaveShape(removed.windows, data, {
      activeWindowId: removed.activeWindowId,
    }));
  });
}

/** Clearing history must not leave the same page titles sitting in
 * session.json's meta column — history.clearHistory() only rewrites
 * history.json. The next session write re-derives metadata for open tabs. */
function clearSessionMeta() {
  if (sessionReadOnly) return;
  ensureSessionStore().update((d) => {
    if (Array.isArray(d.windows)) {
      for (const windowEntry of d.windows) {
        if (!windowEntry || typeof windowEntry !== 'object') continue;
        // F46: page titles go with history; names the person typed stay.
        const kept = metaAfterHistoryClear(windowEntry.meta);
        if (kept) windowEntry.meta = kept;
        else delete windowEntry.meta;
      }
    }
    delete d.meta;
  });
}

// --- Capture indicator (spec §3) ------------------------------------------
const CAPTURE_STOP_TIMEOUT_MS = 1500;

function resolveCaptureSurface(surfaceId) {
  if (typeof surfaceId === 'string' && surfaceId.startsWith('popup:')) {
    const wcId = Number(surfaceId.slice(6));
    if (windowRuntimes.runtimeForAuxiliaryContent(wcId) !== rt()) return null;
    const popup = popupCaptures.get(wcId);
    return popup && !popup.wc.isDestroyed()
      ? { kind: 'popup', record: popup.record, wc: popup.wc } : null;
  }
  const tab = tabs.get(surfaceId);
  if (tab && windowRuntimes.runtimeForTab(tab.id) !== rt()) return null;
  const wc = liveContents(tab);
  // Read-only here too: a surface without a record has nothing to stop.
  return tab && wc && tab.captureRecord
    ? { kind: 'tab', tab, record: tab.captureRecord, wc } : null;
}

function stopCaptureSurface(surfaceId) {
  const surface = resolveCaptureSurface(surfaceId);
  if (!surface) return;
  // Token the timeout on the record's generation: if this capture clears
  // and a NEW call starts inside the window (grant bumps generation), the
  // stale timer must not reload the new call out from under the user.
  const generation = surface.record.generation;
  for (const frame of surface.wc.mainFrame.framesInSubtree) {
    try { frame.send('capture:stop'); } catch {}
  }
  // The chip stays lit until truth clears it: a confirmed stop arrives as
  // ordinary zero snapshots; an uninstrumented surface gets reloaded and
  // clears on the reload's main-frame commit (spec §5).
  setTimeout(() => {
    if (surface.record.generation !== generation) return;
    const p = captureProjection(surface.record);
    if ((p.audio || p.video) && !surface.wc.isDestroyed()) surface.wc.reload();
  }, CAPTURE_STOP_TIMEOUT_MS);
}

function focusCaptureSurface(surfaceId) {
  const surface = resolveCaptureSurface(surfaceId);
  if (!surface) return;
  if (surface.kind === 'tab') setActiveTab(surface.tab.id);
  else BrowserWindow.fromWebContents(surface.wc)?.focus();
}
// Auxiliary popups are capture surfaces too (spec §3.3). PROCESS-WIDE and
// deliberately not runtime-owned: detachWindow wipes auxiliaryOwner on macOS
// window close, but an outlivesOpener popup keeps capturing across it.
const popupCaptures = new Map(); // wcId -> { record, wc }

// READ-ONLY resolution: never creates a record. Only the grant observer
// (ensureCaptureSurfaceForSender) may create one — grant-only off→on means
// an unsolicited report must find nothing to write into.
function captureSurfaceForSender(wc) {
  const tab = tabs.get(tabIdByWebContentsId.get(wc.id));
  if (tab) {
    return tab.captureRecord
      ? { kind: 'tab', tab, record: tab.captureRecord, wc: liveContents(tab) }
      : null;
  }
  const popup = popupCaptures.get(wc.id);
  return popup ? { kind: 'popup', record: popup.record, wc: popup.wc } : null;
}

function ensureCaptureSurfaceForSender(wc) {
  const tab = tabs.get(tabIdByWebContentsId.get(wc.id));
  if (tab) {
    if (!tab.captureRecord) tab.captureRecord = createCaptureRecord();
    return { kind: 'tab', tab, record: tab.captureRecord, wc: liveContents(tab) };
  }
  const popup = popupCaptures.get(wc.id);
  return popup ? { kind: 'popup', record: popup.record, wc: popup.wc } : null;
}

// Capture events arrive over native boundaries main.js doesn't bind — a bare
// ipcMain.on (never chromeOn: web content must not gain chrome-IPC trust),
// the permission request handler, and popup WebContents events — so every
// broadcast here must rebind the runtime itself (same rule downloads.js
// documents for its session callbacks).
function scheduleCaptureBroadcast(surface) {
  const owner = surface?.kind === 'tab'
    ? windowRuntimes.runtimeForTab(surface.tab.id)
    : windowRuntimes.runtimeForAuxiliaryContent(surface?.wc?.id);
  if (!owner) return;
  bindWindowRuntime(owner, () => {
    scheduleBroadcastTabs();
    if (rt().overlayMode !== 'capture') return;
    // The open popover tracks live truth: an emptied list closes it, a
    // changed row count resizes the card in place.
    if (captureRowCount() === 0) hideOverlay({ refocusContent: false });
    else if (rt().overlayView) rt().overlayView.setBounds(overlayBounds());
  })();
}

function refreshCaptureProjection(surface) {
  const p = captureProjection(surface.record);
  if (surface.kind === 'tab') {
    surface.tab.capture = p;
    surface.tab.capturing = p.audio || p.video;
  }
  scheduleCaptureBroadcast(surface);
}

function clearCaptureState(surface) {
  clearCaptureRecord(surface.record);
  refreshCaptureProjection(surface);
}

const captureHostOf = (url) => { try { return new URL(url).host; } catch { return ''; } };

/** Rows for every capturing surface + the window-wide chip union. Derived
 * fresh each broadcast so a closed tab or dead popup drops out by itself. */
function captureBroadcastState(serialized) {
  const rows = [];
  for (const row of serialized) {
    if (row.capture?.audio || row.capture?.video) {
      rows.push({
        surfaceId: row.id, host: captureHostOf(row.url), kind: 'tab',
        audio: !!row.capture.audio, video: !!row.capture.video,
      });
    }
  }
  for (const [wcId, popup] of popupCaptures) {
    if (windowRuntimes.runtimeForAuxiliaryContent(wcId) !== rt()) continue;
    if (popup.wc.isDestroyed()) continue;
    const p = captureProjection(popup.record);
    if (!p.audio && !p.video) continue;
    rows.push({
      surfaceId: `popup:${wcId}`, host: captureHostOf(popup.wc.getURL()), kind: 'popup',
      audio: p.audio, video: p.video,
    });
  }
  return {
    captureChip: {
      audio: rows.some((row) => row.audio),
      video: rows.some((row) => row.video),
    },
    capturePopover: { rows },
  };
}

/** Row count without a full serialize — sizes the popover card. */
function captureRowCount() {
  let count = 0;
  for (const tabId of rt().tabOrder) {
    const tab = tabs.get(tabId);
    if (tab.capture?.audio || tab.capture?.video) count += 1;
  }
  for (const [wcId, popup] of popupCaptures) {
    if (windowRuntimes.runtimeForAuxiliaryContent(wcId) !== rt()) continue;
    if (popup.wc.isDestroyed()) continue;
    const p = captureProjection(popup.record);
    if (p.audio || p.video) count += 1;
  }
  if (displayCaptureRegistry) {
    count += projectDisplayShares(displayCaptureRegistry.listShares(), {
      tabIds: rt().tabOrder,
    }).length;
  }
  return count;
}

/** The active tab's popover model, or null when it has no blockable host. */
function activeShieldPopover(serialized = serializeTabs()) {
  const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
  if (!tab) return null;
  const status = blockingProviders?.status(tab.profileId);
  const controls = shieldProviderModel(status, tab.private, mainI18n.t);
  const model = shieldPopoverModel({
    t: mainI18n.t,
    provider: controls.active, readiness: tab.private ? 'ready' : status?.phase,
    url: tab.url,
    blockedCount: tab.blockedCount,
    excepted: isHostnameExcepted(tab.url),
    adblockEnabled: settings.getSettings().adblockEnabled,
    // Read back out of the serialized payload rather than derived again, so
    // the popover and the active tab row cannot disagree within a broadcast.
    connection: activeConnection(serialized, rt().activeTabId),
  });
  return model ? { ...model, controls, darkSite: darkWebsites.siteState(tab), route: siteRouteSwitch(tab) } : null;
}

/** Where a rule made from this window points: its profile, and its Space
 * when the window shows one that still exists. */
function linkRouteHere(runtime) {
  const spaceId = runtime.workspaceId
    && linkRouteLiveness.isLiveSpace(runtime.profileId, runtime.workspaceId) ? runtime.workspaceId : null;
  return { profileId: runtime.profileId, spaceId };
}

/** The shield popover's "Open links to this site in this profile" switch
 * (F60 §3.6): offered with two or more profiles, never in a private tab
 * (the rule would write its host to settings.json). `elsewhere` names where
 * links to this site go now, when a rule sends them somewhere else. */
function siteRouteSwitch(tab) {
  const liveProfiles = localProfiles.listLocalProfiles().filter((profile) => linkRouteLiveness.isLiveProfile(profile.id));
  return siteRouteSwitchModel({
    routes: settings.getSettings().linkRoutes,
    url: tab.url,
    here: linkRouteHere(rt()),
    privateTab: !!tab.private,
    liveProfileCount: liveProfiles.length,
    nameFor: linkRouteDestinationName,
  });
}

/** The shield switch ('toggle'), /route ('on') and /route off ('off'): the
 * domain rule for the active tab's host. Main confirms in the pill. */
function routeActiveSite(mode) {
  const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
  const notice = (kind) => stripSurfaces(rt()).send('chrome:pill-notice', kind);
  if (!tab || tab.private || !['toggle', 'on', 'off'].includes(mode)) {
    notice('route-unavailable');
    return { ok: false, error: 'unavailable' };
  }
  const routes = settings.getSettings().linkRoutes;
  const here = linkRouteHere(rt());
  const state = siteLinkRouteState(routes, tab.url, here);
  if (!state) {
    notice('route-unavailable');
    return { ok: false, error: 'no-host' };
  }
  const turnOn = mode === 'on' || (mode === 'toggle' && !state.on);
  const result = turnOn
    ? setSiteLinkRoute(routes, tab.url, here, () => `r${crypto.randomUUID().replaceAll('-', '').slice(0, 24)}`)
    : removeSiteLinkRoute(routes, tab.url);
  if (!result.ok) {
    notice(result.error === 'too-many' ? 'route-limit' : 'route-unavailable');
    return { ok: false, error: result.error, host: result.host ?? null };
  }
  const saved = settings.setLinkRoutes(result.routes);
  if (!saved.ok) {
    notice('route-unavailable');
    return { ok: false, error: 'invalid', host: result.host };
  }
  notice(turnOn ? 'route-on' : 'route-off');
  broadcastTabs();
  return { ok: true, host: result.host, on: turnOn };
}

function clearTabSelection() {
  const had = rt().selectedTabIds?.length > 0;
  Object.assign(rt(), emptySelection());
  rt().selectionRevision = (rt().selectionRevision ?? 0) + 1;
  if (had) broadcastTabs();
  return had;
}
function selectTabRows(id, mode) {
  if (rt().resident || rt().closing || rt().workspaceTransition) return null;
  const result = selectTabs(rt(), tabLayoutList(rt()), rt().groups, rt().activeTabId, id, mode);
  const { focusId, ...selection } = result;
  Object.assign(rt(), selection);
  rt().selectionRevision = (rt().selectionRevision ?? 0) + 1;
  broadcastTabs();
  return focusId;
}

function sharedClosedBand(runtime) {
  const local=projectEntries(runtime.closedEntries??[]).map((row,index)=>({...row,closedAt:runtime.closedEntries[index].closedAt}));
  if(!isSharedSpacesOffered()||runtime.profileId!==DEFAULT_PROFILE_ID||!sync.sharedStatus().enabled)return local;
  const ctx=sync.sharedContext(),entries=runtime.closedEntries??[],seen=new Set(entries.flatMap(row=>[row,...(row.tabs??[])].map(item=>item.syncedId??item.sharedTabId)).filter(Boolean));
  const inbox=syncedClosed.inbox(ctx);
  for(let i=0;i<local.length;i++)if(entries[i].sharedFrom)local[i].fromName=inbox.find(row=>row.id===entries[i].sharedTabId)?.fromName??entries[i].sharedFrom;
  const unique=new Map(),state=sharedSpaceState.snapshot(ctx);
  for(const row of inbox){const previous=unique.get(row.id),origin=state.blobs[row.spaceId]?.blob.tabs[row.id]?.deleted?.by;if(!previous||row.fromId===origin||(previous.fromId!==origin&&row.closedAt<previous.closedAt))unique.set(row.id,row);}
  const remote=[...unique.values()].filter(row=>!seen.has(row.id)).map(row=>({id:'shared:'+row.id,title:row.title,fromName:row.fromName,favicon:null,tabCount:1,closedAt:row.closedAt}));
  return [...remote,...local].sort((a,b)=>(a.closedAt??0)-(b.closedAt??0)).map(({closedAt:_time,...row})=>row);
}
function reopenSharedClosedEntry(id) {
  if(!isSharedSpacesOffered()||rt().profileId!==DEFAULT_PROFILE_ID||!String(id).startsWith('shared:'))return false;
  const row=syncedClosed.hide(sync.sharedContext(),String(id).slice(7));if(!row)return false;
  const tabId=createTab(row.url,{title:row.title});if(tabId)setActiveTab(tabId);return true;
}
function clearSharedClosedEntries() {
  if(isSharedSpacesOffered()&&rt().profileId===DEFAULT_PROFILE_ID&&sync.sharedStatus().enabled)syncedClosed.clear(sync.sharedContext());
  return clearClosedEntries();
}
function currentTabsPayload() {
  const widthMetrics = verticalTabsMetrics();
  // Serialize once and hand the same list to the popover, so connection is
  // derived a single time per broadcast.
  const runtime = rt();
  const shared=sharedSpaceRuntimeContext(runtime);
  const unsynced=new Set(shared&&isSharedSpacesOffered()&&sharedSpaceState.isEnabled(shared.ctx)?sync.spaceStatus(shared.spaceId).unsyncedTabIds:[]);
  for(const id of runtime.tabOrder){const tab=tabs.get(id);if(tab)tab.sharedUnsynced=unsynced.has(tab.sharedTabId);}
  const serialized = serializeTabs();
  syncTabLayout(runtime);
  Object.assign(runtime, pruneSelection(runtime, tabLayoutList(runtime)));
  return {
    tabs: serialized,
    selectedTabIds: [...(runtime.selectedTabIds ?? [])],
    canStartGroup: !!newGroupTarget(runtime),
    activeTabId: runtime.activeTabId,
    glanceTabId: activeGlanceTab()?.id ?? null,
    groups: runtime.groups,
    splits: projectSplits(runtime),
    closedSlot: runtime.closedSlot,
    // Closed entries cross only as the five-field projection (spec §4.1);
    // snapshots, seeds, slot metadata, and view references stay in main.
    closed: sharedClosedBand(runtime),
    tabLayout,
    verticalTabsTextSize,
    islandTabIcons,
    islandSize,
    miniWindow: rt().mini === true,
    miniWindowCanMove: !!miniWindowMoveCandidates(rt()),
    // Blanc Player's Island: its site and the line under it.
    player: playerPayload(rt()),
    adblockEnabled: settings.getSettings().adblockEnabled,
    shieldPopover: activeShieldPopover(serialized),
    ...captureBroadcastState(serialized),
    displayShares: projectDisplayShares(displayCaptureRegistry?.listShares() ?? [], {
      tabIds: runtime.tabOrder,
    }),
    ...widthMetrics,
  };
}

function broadcastTabs() {
  blockingProviders?.refresh();
  for (const [id, popup] of ublockPopups) {
    if (popup.runtime.activeTabId !== popup.tabId || popup.runtime.window?.isDestroyed()) closeUblockPopup(id);
  }
  if (tabStateBroadcastSuppressionDepth > 0) return;
  if (acceptanceTestMode) acceptanceTabStateBroadcastCount += 1;
  persistSession();
  // The Dock menu's active-tab line reflects the frontmost window, which may
  // not be rt() — refresh unconditionally, before the rt()-liveness return.
  refreshDockMenu();
  // Existing Tab Sync consent covers Personal's primary workspace only.
  if (rt().id === PRIMARY_WINDOW_ID && rt().profileId === DEFAULT_PROFILE_ID) {
    tabsync.noteTabsChanged();
  }
  if (!rt().window || rt().window.isDestroyed()) return;
  const runtime = rt();
  const payload = currentTabsPayload();
  stripSurfaces(rt()).send('tabs:updated', payload);
  runtime.overlayView?.webContents.send('tabs:updated', payload);
  // A tab switch, a split, a Glance or a site-colors change can start or end
  // the Start Page's wallpaper behind the band.
  syncStartBackdrop(runtime);
  // A pane's site or favicon may have changed; the corner tabs repaint only
  // when their contents differ (syncSplitCornerTabs compares).
  if (runtime.splitCornerViews.size || visibleSplitOf(runtime)) syncSplitCornerTabs(splitGeometry());
}

function broadcastDownloadsActivity() {
  forEachWindowRuntime(() => {
    stripSurfaces(rt()).send('chrome:downloads', downloadsActivity());
  }, { liveOnly: true });
}

// The blocked-request counter can tick many times a second during a page
// load; coalesce those into at most ~10 broadcasts/s.
function scheduleBroadcastTabs() {
  if (rt().tabsBroadcastTimer) return;
  rt().tabsBroadcastTimer = setTimeout(() => {
    rt().tabsBroadcastTimer = null;
    broadcastTabs();
  }, 100);
}

function resizeActiveView() {
  if (!rt().window || rt().window.isDestroyed()) return;
  const layout = currentChromeLayout();
  const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
  const glanceTab = activeGlanceTab();
  const card = glanceTab ? glanceCardGeometry(layout) : null;
  const cardView = liveGlanceCardView();
  // Mid-slide (auto-hide), page panes move toward their final bounds.
  const slide = rt().islandSlide;
  const place = (bounds) => slide
    ? islandAutoHideModule.slidingBounds(bounds, { stripTop: layout.pageBounds.y, animatedTop: slide.top })
    : bounds;
  const split = splitGeometry(layout);
  if (split) {
    split.split.tabIds.forEach((id, index) => {
      const pane = tabs.get(id);
      const content = split.panes[index]?.content;
      if (!liveContents(pane) || !content) return;
      roundSplitPane(pane, true);
      presentationView(pane).setBounds(place(content));
    });
  } else {
    roundSplitPane(tab, false);
    // The main page keeps the whole page area.
    if (liveContents(tab)) presentationView(tab).setBounds(place(layout.pageBounds));
  }
  // The floating Glance card: its chrome view and the Glance page inside it
  // float over the main page, or over every pane of a split (#1441).
  const cardDrawn = rt().glanceCardDrawn === true;
  // The card is fixed to the window: a pushed Island sliding in moves the
  // pages beneath it, never the card or the page inside it.
  if (liveContents(glanceTab) && card) {
    presentationView(glanceTab).setBounds(card.page);
    roundGlancePage(glanceTab, true);
    if (presentationView(glanceTab).getVisible?.() !== cardDrawn) setTabViewVisible(glanceTab, cardDrawn);
  }
  if (cardView) {
    if (card) cardView.setBounds(card.chrome);
    cardView.setVisible(!!card && cardDrawn);
  }
  syncSplitCornerTabs(split, place);
  keepIslandFloatOnTop();
  if (rt().overlayMode && rt().overlayView) rt().overlayView.setBounds(overlayBounds());
  syncShieldAnchor();
  if (rt().permissionViewAttached && rt().permissionView) {
    rt().permissionView.setBounds(permissionViewBounds());
  }
  if (rt().fillStatusViewAttached && rt().fillStatusView) {
    rt().fillStatusView.setBounds(fillStatusViewBounds());
  }
  const sheet = rt().utilitySheetUrl ? liveUtilitySheet() : null;
  if (sheet) sheet.view.setBounds(place(layout.utilityBounds));
  // The BrowserWindow renderer and native child views must move in the same
  // frame. A dedicated geometry event avoids turning every pointermove or
  // window resize into a tab/session-sync broadcast.
  stripSurfaces(rt()).send('chrome:vertical-tabs-width', verticalTabsMetrics(layout));
  stripSurfaces(rt()).send('chrome:glance-layout', currentGlanceLayoutPayload(card));
  stripSurfaces(rt()).send('chrome:split-layout', currentSplitLayoutPayload(split));
  syncWindowButtons();
  syncStripHidden();
  syncIslandFloat();
}

function applyVerticalTabsWidth(nextWidth) {
  const next = normalizeVerticalTabsWidth(nextWidth);
  if (next === verticalTabsPreferredWidth) return false;
  verticalTabsPreferredWidth = next;
  forEachWindowRuntime(() => resizeActiveView(), { liveOnly: true });
  return true;
}

function previewVerticalTabsWidth(nextWidth) {
  applyVerticalTabsWidth(nextWidth);
  return hasLiveWindow()
    ? verticalTabsMetrics()
    : { verticalTabsPreferredWidth };
}

function setVerticalTabsWidth(nextWidth) {
  const next = normalizeVerticalTabsWidth(nextWidth);
  // Pointer previews already moved the live geometry; this write commits the
  // preference once at drag end instead of churning settings.json per pixel.
  if (settings.getSettings().verticalTabsWidth === next) {
    applyVerticalTabsWidth(next);
    return next;
  }
  return settings.setSettings({ verticalTabsWidth: next }).verticalTabsWidth;
}

function applyTabLayout(nextLayout) {
  const next = normalizeTabLayout(nextLayout);
  if (next === tabLayout) return false;
  tabLayout = next;

  forEachWindowRuntime(() => {
    // A floating overlay is tied to the old pane center. Dismiss it in the
    // same main-process turn, then rebound the attached page/sheet without
    // navigating either document. The Settings sheet stays open so its own
    // layout choice does not eject the user mid-interaction.
    hideOverlay({ refocusContent: false });
    resizeActiveView();
    if (!rt().utilitySheetUrl) presentationContents(tabs.get(rt().activeTabId))?.focus();
    broadcastTabs();
  }, { liveOnly: true });
  scheduleMenuRebuild();
  return true;
}

function setTabLayout(nextLayout) {
  if (nextLayout !== 'island' && nextLayout !== 'vertical') return tabLayout;
  if (nextLayout === tabLayout) return tabLayout;
  // onSettingsChanged synchronously calls applyTabLayout after the validated
  // write, keeping menu, geometry, and renderer payload in one transition.
  return normalizeTabLayout(settings.setSettings({ tabLayout: nextLayout }).tabLayout);
}

function toggleTabLayout() {
  return setTabLayout(tabLayout === 'vertical' ? 'island' : 'vertical');
}

function installVerticalTabsShortcut(webContents, owner = rt()) {
  webContents.on('before-input-event', bindWindowRuntime(owner, (event, input) => {
    if (input.isAutoRepeat || !inputMatchesAccelerator(input, menuAccelerator('toggle-vertical-tabs'))) return;
    // Handle this before page dispatch so the shortcut is reliable no matter
    // which WebContentsView owns focus. preventDefault also suppresses the
    // duplicate native-menu accelerator dispatch for this same key event.
    event.preventDefault();
    toggleTabLayout();
  }));
}

// ⇧⌘B on macOS (⌥⌘B is Favorites), Ctrl+Alt+B on Windows and Linux: same
// before-dispatch handling as the vertical tabs shortcut. On Windows and Linux
// Ctrl+Alt is AltGr, and AltGr+B types a character on some layouts
// (Hungarian: {), so only the letter counts there (inputMatchesAccelerator).
function installIslandAutoHideShortcut(webContents, owner = rt()) {
  webContents.on('before-input-event', bindWindowRuntime(owner, (event, input) => {
    if (!inputMatchesAccelerator(input, menuAccelerator('toggle-island-autohide'))) return;
    event.preventDefault();
    if (input.isAutoRepeat) return;
    toggleIslandAutoHide();
  }));
}

// Windows/Linux only: macOS keeps its native menu key equivalent.
function installOnePasswordShortcut(webContents, owner = rt()) {
  if (!ONE_PASSWORD_AVAILABLE) return;
  webContents.on('before-input-event', bindWindowRuntime(owner, (event, input) => {
    if (!matchesOnePasswordShortcut(input)) return;
    // Handled before page dispatch whichever surface has focus; this also
    // suppresses the duplicate native-menu accelerator for the same event.
    event.preventDefault();
    if (input.isAutoRepeat) return;
    fillLoginFromOnePassword();
  }));
}

function installGlanceShortcut(webContents, owner = rt()) {
  webContents.on('before-input-event', bindWindowRuntime(owner, (event, input) => {
    if (input.isAutoRepeat || !inputMatchesAccelerator(input, menuAccelerator('toggle-glance'))) return;
    // Browser-level shortcut: handle it whichever page or trusted surface has
    // focus, then suppress the duplicate native-menu accelerator dispatch.
    event.preventDefault();
    toggleGlance();
  }));
}

/** The page a browser command acts on: the pane the key came from, else the
 * focused pane, else the main page (glance-focus.js). Never a quiet tab. */
function browserCommandTab(runtime, sender = null) {
  const contentsOf = (tabId) =>
    windowRuntimes.runtimeForTab(tabId) === runtime ? presentationContents(tabs.get(tabId)) : null;
  const tab = tabs.get(commandTargetTab(runtime, sender, contentsOf));
  return tab && windowRuntimes.runtimeForTab(tab.id) === runtime &&
    !tab.sleeping && liveContents(tab) ? tab : null;
}

function reloadBrowserCommandTab(runtime, bypassCache = false, sender = null) {
  const tab = browserCommandTab(runtime, sender);
  readerMode.exit(tab);
  const wc = liveContents(tab);
  return queueTabNavigation(wc, {
    isCurrent: () => !!tab && isVisiblePaneId(runtime, tab.id) && liveContents(tab) === wc,
    run: contents => reloadContents(contents, bypassCache),
  });
}

/** ⇧⌘C and Edit → Copy Link: the pane's address to the clipboard, with a
 * moment's "Link copied" in the pill, since the clipboard itself shows
 * nothing. Same eligibility as the tab menu's Copy Link (web and file pages;
 * nothing for a blank or internal page). */
function copyBrowserCommandLink(runtime, sender = null) {
  const tab = browserCommandTab(runtime, sender);
  if (!tab || !isCopyable(tab)) return false;
  clipboard.writeText(tab.url);
  stripSurfaces(runtime).send('chrome:pill-notice', 'link-copied');
  return true;
}

/** ⌥⇧⌘C and Edit → Copy Clean Link: as Copy Link, minus tracking parameters
 * (clean-link.js). An address with nothing to strip is copied as it is. */
function copyCleanBrowserCommandLink(runtime) {
  const tab = browserCommandTab(runtime);
  if (!tab || !isCopyable(tab)) return false;
  clipboard.writeText(cleanLinkForCopy(tab.url));
  stripSurfaces(runtime).send('chrome:pill-notice', 'clean-link-copied');
  return true;
}

// Most-recent Ctrl+Tab: a Tab moves the pick, the Control release lands on it.
// Nothing changes before the release, so focus stays put and quiet tabs sleep.
const tabSwitcher = tabSwitcherModule.createTabSwitcher({
  orderFor: (runtime) => tabSwitcherModule.switcherOrder({
    activeTabId: runtime.activeTabId,
    history: runtime.activationHistory ?? [],
    tabOrder: runtime.tabOrder,
    splitOf: (id) => tabs.get(id)?.splitId ?? null,
  }),
  land: (runtime, id) => bindWindowRuntime(runtime, () => {
    // Landing in a collapsed group unfolds it, as ⌘1–9 does.
    const group = rt().groups.find((g) => g.id === tabs.get(id)?.groupId);
    if (group?.collapsed) group.collapsed = false;
    setActiveTab(id);
  })(),
  isLive: (runtime, id) => tabs.has(id) && windowRuntimes.runtimeForTab(id) === runtime,
  onChange: (runtime) => bindWindowRuntime(runtime, updateSwitcherCard)(),
});

/** The card waits this long for Ctrl to still be held, so a tap never
 * flashes it; a second Tab shows it at once (spec §3.3). */
const SWITCHER_CARD_DELAY_MS = 150;
/** Times the card has opened (test hook: a tap must never show it). */
let switcherCardShows = 0;

function switcherCardPurpose(session) {
  return { switcher: { tabIds: [...session.order], pick: session.pick } };
}

/** Shows, updates or hides the card for the current runtime's switch. It is
 * drawn only over a bare page: with another Island surface open (the ⌘L
 * panel, Find, a popover) the switch works blind and lands as usual. */
function updateSwitcherCard() {
  const runtime = rt();
  const session = tabSwitcher.session(runtime);
  if (!session) {
    if (runtime.switcherCardTimer) clearTimeout(runtime.switcherCardTimer);
    runtime.switcherCardTimer = null;
    if (runtime.overlayMode === 'switcher') hideOverlay({ refocusContent: false });
    return;
  }
  if (runtime.overlayMode === 'switcher') {
    runtime.overlayPurpose = switcherCardPurpose(session);
    runtime.overlayView?.webContents.send('overlay:show', {
      mode: 'switcher', prefill: null, purpose: runtime.overlayPurpose,
      searchPriorityResults: settings.getSettings().searchPriorityResults === true,
    });
    return;
  }
  if (runtime.overlayMode) return;
  if (session.steps >= 2) {
    if (runtime.switcherCardTimer) clearTimeout(runtime.switcherCardTimer);
    runtime.switcherCardTimer = null;
    showOverlay('switcher', { purpose: switcherCardPurpose(session) });
    return;
  }
  if (runtime.switcherCardTimer) return;
  runtime.switcherCardTimer = setTimeout(bindWindowRuntime(runtime, () => {
    rt().switcherCardTimer = null;
    const current = tabSwitcher.session(rt());
    if (current && !rt().overlayMode && hasLiveWindow()) showOverlay('switcher', { purpose: switcherCardPurpose(current) });
  }), SWITCHER_CARD_DELAY_MS);
}

/** Ctrl+W while switching closes the picked tab, not the current one, and
 * the pick moves one step older (D4). */
function closeSwitcherPick(runtime) {
  const id = tabSwitcher.pick(runtime);
  if (id == null || id === runtime.activeTabId || !tabs.has(id)) return;
  closeTab(id);
  tabSwitcher.removed(runtime, id);
}

function stepTabSwitch(runtime, direction, sender) {
  if (!recentTabOrder()) return cycleTab(direction);
  const stepped = tabSwitcher.step(runtime, direction);
  // A menu click has no key to release: it is a whole tap.
  if (!sender) tabSwitcher.release(runtime);
  return stepped;
}

// macOS: Ctrl+Tab is a native menu key equivalent there, and
// registerAccelerator is Windows/Linux only, so one key press can reach Blanc
// twice. Chromium offers a Control key equivalent to the page first, so a
// surface's before-input-event comes first and the menu's accelerator click
// follows only if the page left the key unhandled, however long that takes.
// Each surface press therefore leaves one pending accelerator click to drop.
// An accelerator click with none pending came from a surface without these
// listeners (DevTools, a native dialog), where no Control release would
// arrive, so it is a whole tap. Pending clicks expire, so a press the menu
// never saw can't swallow a later one.
const MAC_TAB_SWITCH_ACCELERATOR_MS = 1000;
function stepMacTabSwitchKey(runtime, id, sender) {
  const direction = id === 'next-tab' ? 1 : -1;
  const now = performance.now();
  if (sender) {
    runtime.macTabSwitchPending = [...(runtime.macTabSwitchPending ?? []), now];
  } else {
    const pending = (runtime.macTabSwitchPending ?? []).filter(at => now - at < MAC_TAB_SWITCH_ACCELERATOR_MS);
    runtime.macTabSwitchPending = pending.slice(1);
    if (pending.length) return;
  }
  const handled = stepTabSwitch(runtime, direction, sender) === true;
  observeBrowserCommand({ id, runtimeId: runtime.id, webContentsId: sender?.id ?? null, handled });
}

/** macOS in most-recent order: Ctrl+Tab and Ctrl+Shift+Tab step the switch
 * from whichever surface has focus. The press is not consumed, for the same
 * reason as on Windows and Linux: a consumed press loses the Control release. */
function installMacTabSwitchKeys(webContents, getRuntime) {
  webContents.on('before-input-event', (_event, input) => {
    if (!recentTabOrder()) return;
    const id = matchBrowserShortcut(input, 'darwin');
    if (id !== 'next-tab' && id !== 'previous-tab') return;
    const runtime = getRuntime();
    if (!runtime || webContents.isDestroyed() || !ownsBrowserShortcutSurface(runtime, webContents)) return;
    bindWindowRuntime(runtime, () => stepMacTabSwitchKey(runtime, id, webContents))();
  });
}

const executeAnyBrowserCommand = createBrowserCommandExecutor({
  'new-window': runtime => openNewWindow({ profileId: runtime.profileId }),
  'new-tab': () => openOrReuseNewTab(),
  'new-private-tab': () => openOrReuseNewTab({ private: true }),
  'close-tab': (runtime, sender) => {
    // A Player window has one page: ⌘W / Ctrl+W closes the window.
    if (isPlayer()) return runtime.window?.close();
    if (tabSwitcher.isSwitching(runtime)) return closeSwitcherPick(runtime);
    const tab = browserCommandTab(runtime, sender);
    if (tab) closeTab(tab.id);
  },
  'reopen-tab': reopenClosedTab,
  'next-tab': (runtime, sender) => stepTabSwitch(runtime, 1, sender),
  'previous-tab': (runtime, sender) => stepTabSwitch(runtime, -1, sender),
  'next-tab-in-order': () => cycleTab(1),
  'previous-tab-in-order': () => cycleTab(-1),
  'copy-link': copyBrowserCommandLink,
  address: toggleIsland,
  find: (runtime, sender) => openFindBar(browserCommandTab(runtime, sender)?.id),
  reload: (runtime, sender) => reloadBrowserCommandTab(runtime, false, sender),
  'hard-reload': (runtime, sender) => reloadBrowserCommandTab(runtime, true, sender),
  back: (runtime, sender) => {
    const tab = browserCommandTab(runtime, sender);
    if (readerMode.exit(tab)) return;
    const nav = liveContents(tab)?.navigationHistory;
    if (nav?.canGoBack()) nav.goBack();
  },
  forward: (runtime, sender) => {
    const tab = browserCommandTab(runtime, sender);
    readerMode.exit(tab);
    const nav = liveContents(tab)?.navigationHistory;
    if (nav?.canGoForward()) nav.goForward();
  },
  history: () => openInternalPage('blanc://history/'),
  downloads: () => openInternalPage('blanc://downloads/'),
  // Blanc Player has its own short Settings, in a window of its own.
  settings: () => (isPlayer() ? openPlayerSettings() : openInternalPage('blanc://settings/')),
});
// Blanc Player runs only the commands its allowlist keeps; the rest do
// nothing there, from the keyboard or the menu.
const executeBrowserCommand = (id, ...args) => playerSurface.allowsCommand(id) && executeAnyBrowserCommand(id, ...args);

// Test-only, bounded, credential-free command delivery diagnostics.
const browserCommandDeliveries = [];
function observeBrowserCommand(delivery) {
  if (!acceptanceTestMode) return;
  browserCommandDeliveries.push(delivery);
  if (browserCommandDeliveries.length > 200) browserCommandDeliveries.shift();
}

function ownsBrowserShortcutSurface(runtime, wc) {
  if (!runtime.window || runtime.window.isDestroyed() || runtime.closing || runtime.resident) return false;
  if (wc === runtime.window.webContents) return true;
  if (floatRoleOf(runtime, wc)) return true;
  if (wc === liveViewContents(runtime.overlayView)) return !!runtime.overlayMode;
  if (wc === liveViewContents(runtime.utilitySheetView)) return !!runtime.utilitySheetUrl;
  if (wc === liveViewContents(runtime.permissionView)) return !!runtime.permissionViewAttached;
  const tabId = tabIdByWebContentsId.get(wc.id);
  const tab = tabs.get(tabId);
  return !!tab && windowRuntimes.runtimeForTab(tabId) === runtime &&
    presentationContents(tab) === wc && !tab.sleeping &&
    (runtime.activeTabId === tabId || runtime.glanceTabId === tabId || visibleSplitTabIds(runtime).includes(tabId));
}

/** Ends a most-recent Ctrl+Tab switch: the Control release lands on the pick;
 * Esc, any other key and a click cancel it. Every surface of the window
 * listens, because the release arrives wherever focus is. */
function installTabSwitchRelease(webContents, getRuntime) {
  webContents.on('before-input-event', (event, input) => {
    const runtime = getRuntime();
    if (!runtime || !tabSwitcher.isSwitching(runtime)) return;
    if (input.type === 'keyUp' && input.key === 'Control') {
      tabSwitcher.release(runtime);
      return;
    }
    if (input.type !== 'keyDown' || ['Tab', 'Control', 'Shift'].includes(input.key)) return;
    // Ctrl+W closes the pick and keeps the switch going (the close-tab command).
    if (matchBrowserShortcut(input) === 'close-tab') return;
    tabSwitcher.cancel(runtime);
    if (input.key === 'Escape') event.preventDefault();
  });
  webContents.on('before-mouse-event', (_event, mouse) => {
    if (mouse.type !== 'mouseDown') return;
    const runtime = getRuntime();
    if (!runtime) return;
    // A press on the card is a choice (chrome:switcher-pick), not a cancel.
    if (runtime.overlayMode === 'switcher' && webContents === runtime.overlayView?.webContents) return;
    tabSwitcher.cancel(runtime);
  });
}

function installChromeShortcuts(webContents, owner = rt()) {
  const getRuntime = () => typeof owner === 'function' ? owner() : owner;
  installBrowserShortcuts({
    webContents,
    getRuntime,
    ownsSurface: ownsBrowserShortcutSurface,
    execute: (id, runtime, sender) => bindWindowRuntime(runtime, () => executeBrowserCommand(id, runtime, sender))(),
    observe: observeBrowserCommand,
    // A consumed Ctrl+Tab press takes the Control release with it (spec §3.4).
    consumes: (id) => !(recentTabOrder() && (id === 'next-tab' || id === 'previous-tab')),
    // Likewise Ctrl+W while switching: the Tab menu's accelerator closes the
    // pick (the close-tab command), and the release still lands (D4).
    defers: (id, runtime) => id === 'close-tab' && tabSwitcher.isSwitching(runtime),
    // Player's dropped keys (⌘T, ⌘L, ⌘1…) aren't consumed: they reach the page.
    allows: (id) => playerSurface.allowsCommand(id),
  });
  // Only where most-recent order can run; elsewhere no surface carries these.
  if (RECENT_TAB_ORDER_AVAILABLE) installTabSwitchRelease(webContents, getRuntime);
  if (RECENT_TAB_ORDER_AVAILABLE && process.platform === 'darwin') installMacTabSwitchKeys(webContents, getRuntime);
  if (playerSurface.allowsMenuAccelerator('toggle-vertical-tabs')) installVerticalTabsShortcut(webContents, owner);
  if (playerSurface.allowsMenuAccelerator('toggle-island-autohide')) installIslandAutoHideShortcut(webContents, owner);
  if (playerSurface.allowsMenuAccelerator('toggle-glance')) installGlanceShortcut(webContents, owner);
  installOnePasswordShortcut(webContents, owner);
  // Escape dismisses a visible fill capsule no matter which surface holds
  // focus (the capsule's own document also handles Escape when focused).
  // Guarded by this window's attach flag, so other windows' messages and
  // ordinary Escape uses are untouched.
  if (ONE_PASSWORD_AVAILABLE) {
    webContents.on('before-input-event', bindWindowRuntime(owner, (event, input) => {
      if (input.type !== 'keyDown' || input.key !== 'Escape') return;
      if (!rt().fillStatusViewAttached) return;
      event.preventDefault();
      fillStatusSurface?.invalidatePending(rt().id);
    }));
  }
  installPlatformMainMenuShortcut({
    webContents,
    Menu,
    getWindow: bindWindowRuntime(owner, () => rt().window),
  });
}

/** Convert a page-controlled favicon source into inert fixed-size PNG pixels
 * before it can cross into privileged chrome or persistent stores. */
async function setTabFavicon(tab, source) {
  const candidate = typeof source === 'string' ? source : null;
  const previousSource = tab.faviconSource ?? null;
  const epoch = (tab.faviconEpoch ?? 0) + 1;
  tab.faviconEpoch = epoch;
  tab.faviconSource = candidate;
  if (!candidate) {
    const changed = tab.favicon !== null;
    tab.favicon = null;
    if (changed) scheduleBroadcastTabs();
    if (tab.bookmarked) bookmarks.updateFavicon(tab.url, null);
    return true;
  }
  const urlAtStart = tab.url;
  const sanitized = await sanitizeFavicon(candidate, undefined, {
    allowNetwork: !tab.private,
    browsingSession: liveContents(tab)?.session,
    pageUrl: tab.url,
  });
  if (
    !tabs.has(tab.id) ||
    tab.faviconEpoch !== epoch ||
    tab.faviconSource !== candidate ||
    (tab.url !== urlAtStart && shouldClearFaviconOnNavigate(urlAtStart, tab.url))
  ) return false;
  const next = resolvedFavicon(tab.favicon, candidate, sanitized);
  if (!sanitized) tab.faviconSource = previousSource;
  const changed = tab.favicon !== next;
  tab.favicon = next;
  // Write decision lives in mayWriteFavoriteFavicon: not gated on
  // tab.bookmarked (redirect heal), but private tabs never write Favorites.
  // updateFavicon no-ops when nothing matches.
  if (mayWriteFavoriteFavicon(tab, sanitized)) bookmarks.updateFavicon(tab.url, sanitized);
  // The Billboard can reuse real site artwork without making a request of its
  // own. Keep one bounded, profile-local icon only after a successful normal
  // visit has already produced a sanitized PNG.
  if (sanitized && !tab.private && tab.historyEligible) {
    history.cacheSiteIcon(tab.url, sanitized);
  }
  if (changed) scheduleBroadcastTabs();
  if (sanitized) sync.captureTabIcon(tab).catch(() => {});
  return true;
}

/** Most common color in a captured image, as #rrggbb (bitmap is BGRA).
 * The top rows of a page are usually a solid header/background color, so
 * the mode is robust where an average would go muddy. */
function dominantColor(image) {
  const { width, height } = image.getSize();
  if (!width || !height) return null;
  const bitmap = image.toBitmap();
  const counts = new Map();
  for (let i = 0; i + 3 < bitmap.length; i += 16) { // every 4th pixel is plenty
    const rgb = (bitmap[i + 2] << 16) | (bitmap[i + 1] << 8) | bitmap[i];
    counts.set(rgb, (counts.get(rgb) ?? 0) + 1);
  }
  let best = null;
  let bestCount = 0;
  for (const [rgb, count] of counts) {
    if (count > bestCount) {
      best = rgb;
      bestCount = count;
    }
  }
  return best === null ? null : `#${best.toString(16).padStart(6, '0')}`;
}

/** Sample the top two pixel rows of a tab's rendered page — the edge that
 * visually abuts the chrome strip. Fails harmlessly for hidden views;
 * setActiveTab resamples on activation. */
function activePageTintTarget(runtime) {
  const window = runtime.window;
  if (runtime.closing || !window || window.isDestroyed() || !window.isVisible() || window.isMinimized()) return null;
  if (!settings.getSettings().islandSiteColors) return null;
  const tab = tabs.get(runtime.activeTabId);
  const wc = liveContents(tab);
  if (!shouldSamplePageTint(tab) || !wc || wc.isLoading() || tab.view?.getVisible() !== true) return null;
  return tab;
}

async function samplePageTint(tab, { shouldApply = () => true } = {}) {
  const owner = tab && windowRuntimes.runtimeForTab(tab.id);
  const wc = liveContents(tab);
  if (!owner || activePageTintTarget(owner) !== tab || !wc) return false;
  const url = tab.url;
  const epoch = tab.navEpoch;
  const { width } = tab.view?.getBounds() ?? {};
  if (!width) return false;
  try {
    const image = await wc.capturePage({ x: 0, y: 0, width, height: 2 });
    const color = dominantColor(image);
    // A slow GPU capture must not overwrite a newer document, a quiet/closed
    // view, a different active tab, or another native window's presentation.
    if (!shouldApply() || activePageTintTarget(owner) !== tab || liveContents(tab) !== wc
      || tab.url !== url || tab.navEpoch !== epoch) return false;
    if (color && color !== tab.pageBg) {
      tab.pageBg = color;
      // A capture already in flight when Match site colors was turned off
      // still records the sample, but must not repaint the strip.
      if (!settings.getSettings().islandSiteColors) return false;
      // Color-only updates avoid rebuilding tabs and menus during a fade.
      stripSurfaces(owner).send('chrome:page-tint', { id: tab.id, color });
      return true;
    }
  } catch { /* A native view can disappear during capture. */ }
  return false;
}

// The Start Page's wallpaper behind the Island's top band (start-backdrop.js;
// owner, 2026-11-18: the band only, never the vertical tabs rail). Each Start
// Page reports its wallpaper layers; main keeps the latest checked spec per
// tab, decides the band for the window's active tab, and sends the strip only
// what it may draw. The sampled top-edge color stays underneath it.
const startBackdrops = new Map();

function startBackdropBand(runtime, tab) {
  return backdropBand({
    isActive: runtime.activeTabId === tab.id && String(liveContents(tab)?.getURL?.() ?? tab.url ?? '').startsWith('blanc://newtab/'),
    isPrivate: tab.private === true,
    splitVisible: visibleSplitTabIds(runtime).length > 0,
    glanceOpen: Boolean(runtime.glanceTabId),
    autoHide: islandAutoHide,
    fullScreen: runtime.window?.isFullScreen?.() === true,
    siteColors: settings.getSettings().islandSiteColors === true,
    pageTop: pageTopFor(runtime),
  });
}

/** Paints (or clears) the active Start Page's wallpaper in this window's band
 * and tells that page how far above it the band reaches. */
function syncStartBackdrop(runtime) {
  if (!runtime?.window || runtime.window.isDestroyed()) return;
  // Closed tabs' specs go with the next broadcast (a close broadcasts).
  for (const id of startBackdrops.keys()) if (!tabs.has(id)) startBackdrops.delete(id);
  const tab = tabs.get(runtime.activeTabId);
  const entry = tab ? startBackdrops.get(tab.id) : null;
  // Most broadcasts are about a website tab: nothing to paint or clear.
  if (!entry && runtime.startBackdropSent === 'none') return;
  const band = entry ? startBackdropBand(runtime, tab) : 0;
  const key = band ? `${tab.id}|${band}|${entry.key}` : 'none';
  if (runtime.startBackdropSent === key) return;
  const previous = runtime.startBackdropTabId;
  runtime.startBackdropSent = key;
  runtime.startBackdropTabId = band ? tab.id : null;
  stripSurfaces(runtime).send('chrome:page-backdrop', backdropPayload(tab?.id, entry?.spec, band));
  if (entry) liveContents(tab)?.send('pages:start:backdrop-band', band / entry.spec.zoom);
  if (previous && previous !== tab?.id) liveContents(tabs.get(previous))?.send('pages:start:backdrop-band', 0);
}

function reportStartBackdrop(wc, raw) {
  for (const id of startBackdrops.keys()) if (!tabs.has(id)) startBackdrops.delete(id);
  const tab = tabs.get(tabIdByWebContentsId.get(wc.id));
  const runtime = tab && windowRuntimes.runtimeForTab(tab.id);
  if (!tab || !runtime) return { band: 0 };
  // A private Start Page keeps its private theme color in the band.
  // The page's zoom is main's to know; the strip lays the layers out at it.
  const zoom = Math.min(5, Math.max(0.25, liveContents(tab)?.getZoomFactor?.() || 1));
  const wallpaperUrl = wallpaper.imageUrl();
  // The strip reads the images from its own scheme (chrome-protocol.js).
  const spec = tab.private ? null : stripImages(
    normalizeBackdrop({ ...(raw && typeof raw === 'object' ? raw : {}), zoom }, { wallpaperUrl }),
    { wallpaperUrl, wallpaperHash: wallpaper.current()?.hash ?? null },
  );
  if (spec) startBackdrops.set(tab.id, { spec, key: JSON.stringify(spec) });
  else startBackdrops.delete(tab.id);
  syncStartBackdrop(runtime);
  // The page lays its wallpaper out in its own CSS pixels.
  return { band: spec ? startBackdropBand(runtime, tab) / spec.zoom : 0 };
}

function scheduleSampleTint(tab) {
  const owner = tab && windowRuntimes.runtimeForTab(tab.id);
  if (!owner || owner.activeTabId !== tab.id) return;
  if (!owner.pageTintController) {
    owner.pageTintController = createPageTintController({
      getTarget: () => activePageTintTarget(owner),
      sample: (target, shouldApply) => samplePageTint(target, { shouldApply }),
    });
  }
  owner.pageTintController.request();
}

// --- Tab groups (Island Tab Groups design) ---

/** One window's tabs as tab-sections.js reads them, in tab order. */
function tabLayoutList(runtime) {
  return runtime.tabOrder
    .map((id) => tabs.get(id))
    .filter(Boolean)
    .map((tab) => ({ id: tab.id, groupId: tab.groupId ?? null, pinned: !!tab.pinned, splitId: tab.splitId ?? null }));
}

/** Pill/panel cluster order: groups and runs of ungrouped tabs, in tab order
 * (spec 2026-10-17). Pinned members stay inside their named group and lead
 * that group's rows; only ungrouped pins use the standalone pinned shelf.
 * Cmd/Ctrl+1–9 jump by this. A run's `key` is 'run:' + its first tab id. */
function clusterList() {
  const byId = new Map(rt().groups.map((group) => [group.id, group]));
  return sectionsOf(tabLayoutList(rt()))
    .map(({ key, groupId, tabIds }) => ({ key, group: groupId ? byId.get(groupId) ?? null : null, tabIds }))
    .filter(({ group, key }) => group || key.startsWith('run:'));
}

/** clusterList() plus a leading pseudo-cluster for ungrouped pinned tabs,
 * each slot tagged with a stable key — the one definition of "cluster order"
 * shared by Cmd/Ctrl+1–9 and the ⌥⌘ arrow navigation. */
function clusterSlots() {
  const slots = clusterList().map(({ key, group, tabIds }) => ({ key, group, tabIds }));
  const pinnedIds = rt().tabOrder.filter((id) => tabs.get(id)?.pinned && !tabs.get(id)?.groupId);
  if (pinnedIds.length) slots.unshift({ key: 'pinned', group: null, tabIds: pinnedIds });
  return slots;
}

// Cluster key → most recently active tab id there (rt().lastActiveByCluster),
// so ⌥⌘↑/↓ lands back where you were in each group. In-memory only — a
// remembered tab that closed or moved simply fails the lookup and the
// first tab wins.

function clusterKeyForTab(tab) {
  if (tab.groupId) return tab.groupId;
  if (tab.pinned) return 'pinned';
  return sectionsOf(tabLayoutList(rt())).find((section) => section.tabIds.includes(tab.id))?.key ?? 'loose';
}

/** A group exists only while it holds tabs — closing or moving out the
 * last one dissolves it (same convention as Chrome's tab groups). */
function pruneEmptyGroups() {
  if (!rt().groups.length) return;
  const used = new Set();
  for (const tab of tabs.values()) if (tab.groupId) used.add(tab.groupId);
  rt().groups = rt().groups.filter((g) => used.has(g.id));
}

function setTabGroup(tabId, groupId) {
  const tab = tabs.get(tabId);
  if (!tab) return;
  // A split's tabs share one group: moving one moves the split (spec §3.4).
  const split = splitForTab(rt().splits, tabId);
  if (split && !arguments[2]?.splitMember) {
    for (const id of split.tabIds) setTabGroup(id, groupId, { splitMember: true });
    return;
  }
  // A requested group that no longer exists (a picker click racing the
  // group's dissolution) is a no-op — it must not ungroup the tab instead.
  if (groupId && !rt().groups.some((g) => g.id === groupId)) return;
  const from = tab.groupId ?? null;
  const to = groupId || null;
  if (from !== to) {
    // Joining lands at the end of the group; leaving lands directly below the
    // group left (spec 2026-10-17 §5.3).
    rt().tabOrder = placeInGroup(rt().tabOrder, tabLayoutList(rt()), tabId, to ?? from);
  }
  tab.groupId = to;
  pruneEmptyGroups();
  broadcastTabs();
  scheduleMenuRebuild();
}

/** "/group work" — move a tab into the named group, creating it on first
 * use. Names are lowercase mono labels, per the design. */
/** Names keep the case typed and match without regard to it (spec
 * 2026-10-16 §9.1). `adoptCase` (the /group command) re-cases a matching
 * group to the capitals just typed — typing all lowercase has none, so a
 * habitual `/group work` never lowers "Work"; reopening a closed tab never
 * re-cases. */
function groupTabByName(tabId, rawName, { adoptCase = false } = {}) {
  const tab = tabs.get(tabId);
  const name = normalizeGroupName(rawName);
  if (!tab || !name) return;
  let group = rt().groups.find((g) => sameGroupName(g.name, name));
  if (group && adoptCase && name !== name.toLowerCase()) group.name = name;
  const from = tab.groupId ?? null;
  if (!group) {
    group = { id: crypto.randomUUID(), name, collapsed: false, color: null };
    rt().groups.push(group);
    // A new group appears where its tab was; a tab leaving another group
    // first moves directly below that group (spec 2026-10-17 §3.3).
    if (from) rt().tabOrder = placeInGroup(rt().tabOrder, tabLayoutList(rt()), tabId, from);
  } else if (from !== group.id) {
    rt().tabOrder = placeInGroup(rt().tabOrder, tabLayoutList(rt()), tabId, group.id);
  }
  tab.groupId = group.id;
  pruneEmptyGroups();
  alignSplitGroup(tabId);
  broadcastTabs();
  scheduleMenuRebuild();
}

/** Rename a group (spec 2026-10-16 §9.3): the case typed, trimmed and capped.
 * An empty or unchanged name changes nothing; a name another group in this
 * window already has (in any case) is refused rather than merging them. */
function renameGroup(groupId, rawName) {
  const runtime = rt();
  const group = runtime.groups.find((g) => g.id === groupId);
  if (!group) return { ok: false, error: 'unknown' };
  const name = normalizeGroupName(rawName);
  if (!name || name === group.name) return { ok: true };
  if (runtime.groups.some((g) => g !== group && sameGroupName(g.name, name))) return { ok: false, error: 'duplicate' };
  group.name = name;
  broadcastTabs();
  scheduleMenuRebuild();
  return { ok: true };
}

/** Give a group one of the Spaces preset colors, or none with null (spec
 * 2026-10-17-tab-group-colors-design.md). Anything but a preset is refused
 * and changes nothing. */
function setGroupColor(groupId, color) {
  const group = rt().groups.find((g) => g.id === groupId);
  if (!group) return { ok: false };
  const next = sanitizeGroupColor(color);
  if (color != null && next === null) return { ok: false };
  group.color = next;
  broadcastTabs();
  scheduleMenuRebuild();
  return { ok: true };
}

/** Ungroup a whole group from its header: every member becomes an ungrouped
 * tab and the empty group goes away. */
function ungroupGroup(groupId) {
  const runtime = rt();
  if (!runtime.groups.some((g) => g.id === groupId)) return;
  for (const id of runtime.tabOrder) {
    const tab = tabs.get(id);
    if (tab?.groupId === groupId) tab.groupId = null;
  }
  pruneEmptyGroups();
  broadcastTabs();
  scheduleMenuRebuild();
}

// The devices the drawer, the Quick Switcher and start pages list, and the
// only ones the drawer can rename. Acceptance runs have no sync account; the
// test hook stands its injected devices in for sync's.
let remoteDevicesSource = null;
function knownRemoteDevices() {
  return remoteDevicesSource ? remoteDevicesSource() : sync.listRemoteDevices();
}

// Send to device (M7b addendum). Acceptance runs stand an injected source in
// for sync's: { targets(), inbox(), hide(id), send({url, title, to}) }.
let sendsSource = null;
let pushSentItemsHook = null; // set once the surfaces exist; re-pushes the inbox
const sendsBackend = () => sendsSource ?? {
  targets: () => sync.listSendTargets(),
  inbox: () => sync.listSentToThisDevice(),
  hide: (id) => sync.hideSentItem(id),
  send: (request) => sync.sendTab(request),
};
const knownSendTargets = () => sendsBackend().targets();
const knownSentItems = () => sendsBackend().inbox();

/** A tab whose page may be sent: an ordinary http(s) page. Private tabs never
 * send (§2.6), and an inert page-opened tab only holds its address. */
function canSendTab(tab) {
  return !!tab && !tab.private && !tab.inert && /^https?:\/\//i.test(tab.url ?? '');
}

async function sendTabToDevice(tabId, deviceId) {
  const tab = tabs.get(tabId);
  if (!canSendTab(tab) || typeof deviceId !== 'string') return { status: 'invalid' };
  if (!knownSendTargets().some((target) => target.id === deviceId)) return { status: 'invalid' };
  const result = await sendsBackend().send({ url: tab.url, title: tab.title ?? '', to: deviceId });
  return { status: SEND_STATUSES.has(result?.status) ? result.status : 'failed' };
}
const SEND_STATUSES = new Set(['sent', 'unavailable', 'failed', 'invalid']);

/** Open a page another device sent here, in a new ordinary tab, and hide it
 * on this device. */
function openSentItem(id) {
  const item = sendsBackend().hide(id);
  if (!item || !/^https?:\/\//i.test(item.url)) return false;
  const tabId = createTab(item.url);
  if (tabId == null) return false;
  setActiveTab(tabId, { focusContent: true, focusAddress: false });
  return true;
}

const dismissSentItem = (id) => !!sendsBackend().hide(id);

/** "Rename Device…": the panel's address field takes the device's shown name,
 * all of it selected (the overlay's name prompt). */
function beginRenameDevice(deviceId) {
  const device = knownRemoteDevices().find((d) => d.deviceId === deviceId);
  if (!device) return;
  showOverlay('panel', { prefill: device.name, purpose: { renameDeviceId: deviceId } });
}

/** "Rename Group…": the panel's address field takes the group's name, all of
 * it selected (the overlay's name prompt). */
function beginRenameGroup(groupId) {
  const group = rt().groups.find((g) => g.id === groupId);
  if (!group) return;
  showOverlay('panel', { prefill: group.name, purpose: { renameGroupId: groupId } });
}

/** F46: give a tab the person's own name, or with an empty name hand it back
 * its page title. The rules (cleaning, the untouched-prefill check) live in
 * tab-name.js; this applies the verdict. A tab of another window or one that
 * closed while the panel was open is left alone. */
function renameTab(tabId, rawName) {
  const tab = tabs.get(tabId);
  if (!tab || tab.runtimeId !== rt().id) return;
  const next = resolveTabRename(tab, rawName);
  if (next === undefined) return;
  tab.customTitle = next;
  broadcastTabs();
  scheduleMenuRebuild();
}

function toggleGroupCollapsed(groupId) {
  const group = rt().groups.find((g) => g.id === groupId);
  if (!group) return;
  group.collapsed = !group.collapsed;
  broadcastTabs();
}

/** Jump to a group: activate its first tab and unfold it. */
function focusGroup(groupId) {
  const group = rt().groups.find((g) => g.id === groupId);
  if (!group) return;
  group.collapsed = false;
  const first = clusterList().find(({ group: g }) => g?.id === groupId)?.tabIds[0];
  // setActiveTab broadcasts, but no-ops when the tab is already active —
  // the unfold still has to reach the renderers.
  if (first && first !== rt().activeTabId) setActiveTab(first);
  else broadcastTabs();
}

/** Member record for a group entry: identity + field-copied snapshot. The
 *  sleep record's retained view is NOT taken — closeTab destroys it. */
function closedMemberRecord(id) {
  const tab = tabs.get(id);
  const sleepRecord = sleepSnapshots.get(id);
  let snapshot = null;
  if (sleepRecord) {
    snapshot = { entries: sleepRecord.entries, index: sleepRecord.index, droppedPageState: sleepRecord.droppedPageState };
  } else {
    try {
      const nav = liveContents(tab)?.navigationHistory;
      if (nav) snapshot = trimSnapshot(nav.getAllEntries(), nav.getActiveIndex(), { private: !!tab.private });
    } catch {}
  }
  snapshot = sanitizeSnapshot(snapshot, { restorableCommit: tab.restorableCommit === true });
  return {
    url: tab.url, title: recordTitle(tab, tab.title), favicon: tab.favicon ?? null,
    ...(tab.sharedTabId?{sharedTabId:tab.sharedTabId}:{}),
    customTitle: tab.customTitle ?? null,
    pinnedHomeUrl: tab.pinnedHomeUrl ?? null,
    localFile: tab.localFile === true,
    inheritsDocumentPolicy: tab.inheritsDocumentPolicy === true,
    pinned: !!tab.pinned, muted: !!tab.muted, private: !!tab.private, snapshot,
    // Batch entries (Close Other Tabs) span groups; each member re-resolves
    // this against the surviving groups at restore time. Group entries carry
    // their group at the entry level and ignore this field.
    groupId: tab.groupId ?? null,
  };
}

function closeGroup(groupId) {
  const runtime = rt();
  const group = runtime.groups.find((g) => g.id === groupId);
  const ids = runtime.tabOrder.filter((id) => tabs.get(id)?.groupId === groupId);
  if (!group || ids.length === 0) return;
  // Capture EVERYTHING first: pruneEmptyGroups destroys the record mid-loop
  // otherwise, and quiet members must be snapshotted, never woken (§2.2).
  const entry = buildGroupEntry({
    // The group's place among the window's top-level items (groups and
    // ungrouped tabs), so it reopens where it was (spec 2026-10-17).
    id: group.id, name: group.name, collapsed: group.collapsed, color: group.color ?? null,
    index: itemsOf(tabLayoutList(runtime)).findIndex((item) => item.id === group.id),
    activeMemberIndex: Math.max(0, ids.indexOf(runtime.activeTabId)),
  }, ids.map(closedMemberRecord), Date.now());
  const anchorIndex = runtime.tabOrder.indexOf(ids[0]);
  for (const id of ids) closeTab(id, { record: false, selectReplacement: false });
  if (entry.tabs.length > 0) pushClosedEntry(entry); // an all-private group records nothing
  // One replacement selection at the end, not one per member. If the group
  // took the main page but not the reference, the reference is the only page
  // still on screen: promote it (closeTab's own rule) rather than a neighbour.
  if (!runtime.activeTabId) {
    const referenceId = runtime.glanceTabId && tabs.has(runtime.glanceTabId) ? runtime.glanceTabId : null;
    if (referenceId) {
      endGlance(runtime);
      setActiveTab(referenceId);
    } else if (runtime.tabOrder.length > 0) {
      setActiveTab(runtime.tabOrder[Math.min(Math.max(anchorIndex, 0), runtime.tabOrder.length - 1)]);
    } else if (hasLiveWindow()) {
      openReplacementTab();
    }
  }
  broadcastTabs();
  scheduleMenuRebuild();
}

// ---------------------------------------------------------------------------
// Named Workspaces: capture, apply, switch, single-window binding, autosave.
// Save-as binds the existing live tab set without a switch. The controller
// resolves no-op/focus before guarding activation, then checkpoints, stages,
// commits and transfers ordinary live sessions. Only new persisted-only
// targets pass through applyWorkspaceToWindow. Private/scratch disposal
// requires a main-issued, one-use decision for the current affected pages.
// ---------------------------------------------------------------------------

function applySharedSpaceRow(runtime, row) {
  return withWindowRuntime(runtime, () => {
    if(row.kind==='groups') {
      let group=runtime.groups.find(item=>item.id===row.id);
      if(row.op==='create-group') {
        if(!group){group={id:row.id};runtime.groups.push(group);}
        Object.assign(group,{name:row.record.name.v,color:row.record.color.v,collapsed:row.record.collapsed.v});
      } else if(row.op==='delete-group') {
        runtime.groups=runtime.groups.filter(item=>item.id!==row.id);
        for(const id of runtime.tabOrder)if(tabs.get(id)?.groupId===row.id)tabs.get(id).groupId=null;
      } else if(group&&row.field!=='pos')group[row.field]=row.value.v;
      return true;
    }
    let tab=runtime.tabOrder.map(id=>tabs.get(id)).find(item=>item?.sharedTabId===row.id);
    if(row.op==='create') {
      if(!tab) {
        const id=createTab(row.record.nav.v.url,{asleep:true,groupId:row.record.groupId.v,pinned:row.record.pinned.v,pinnedHomeUrl:row.record.pinned.v?row.record.nav.v.url:null,customTitle:row.record.name.v,title:row.record.nav.v.title});
        tab=tabs.get(id);tab.sharedTabId=row.id;
        return true;
      }
      tab.customTitle=row.record.name.v;tab.groupId=row.record.groupId.v;
      if(row.record.pinned.v)markPinned(tab);else{tab.pinned=false;tab.pinnedHomeUrl=null;}
      if(persistableUrl(tab.url)!==row.record.nav.v.url)return applySharedSpaceRow(runtime,{op:'nav',kind:'tabs',id:row.id,field:'nav',value:row.record.nav});
      return true;
    }
    if(!tab)return true;
    if(row.op==='close'){tab.sharedRemoteClose=true;closeTab(tab.id,{record:true,selectReplacement:false});return true;}
    if(row.field==='nav') {
      if(tab.asleep) {
        tab.url=row.value.v.url;tab.title=row.value.v.title;tab.sharedPendingNav=row.value.v.url;
        return true;
      }
      // A background page with unsaved input waits, as the active tab does:
      // returning false keeps the row pending for a later pass. The probe is
      // Quiet Tabs' own and fails safe (an unanswered frame counts as unsaved).
      const wc=liveContents(tab);
      return Promise.resolve(wc?probeTabDirty(tab,wc):{unsaved:false}).then(probe=>{
        if(probe.unsaved||!tabs.has(tab.id))return false;
        tab.sharedRemoteNavigation=row.value.v.url;
        return Promise.resolve(navigateTabToAddress(tab.id,row.value.v.url,{shared:true})).then(result=>{
          if(tab.sharedRemoteNavigation===row.value.v.url)delete tab.sharedRemoteNavigation;
          return result!==false;
        });
      });
    }
    if(row.field==='name')tab.customTitle=row.value.v;
    if(row.field==='groupId')tab.groupId=row.value.v;
    if(row.field==='pinned') {
      if(row.value.v)markPinned(tab);else{tab.pinned=false;tab.pinnedHomeUrl=null;}
    }
    return true;
  });
}

const syncedClosed=require('./synced-closed');
const { createSharingService } = require('./shared-spaces-service');
const { isRecoveryPlaceholder } = require('./shared-spaces-sharing');
// Offered in packaged builds from 1.45 (Shared Spaces PR E), so a 1.44.x
// hotfix cut from main still hides it; development builds always offer it.
// Callers still limit it to the Personal profile.
// Connect your iPhone (design 2026-10-28 §9): the QR, the iPhone wording and
// the Finish setup task wait for Blanc for iPhone. Unpackaged builds always
// show them; packaged builds from IPHONE_PAIRING_FROM ('major.minor'), set in
// the prep PR of the release that ships with the iPhone app. null = not yet.
const IPHONE_PAIRING_FROM = '1.45';
function isIphonePairingOffered() {
  if (!app.isPackaged) return true;
  if (!IPHONE_PAIRING_FROM) return false;
  const [major, minor] = app.getVersion().split('.').map(Number);
  const [fromMajor, fromMinor] = IPHONE_PAIRING_FROM.split('.').map(Number);
  return major > fromMajor || (major === fromMajor && minor >= fromMinor);
}
function isSharedSpacesOffered() { const [major,minor]=app.getVersion().split('.').map(Number); return !app.isPackaged||major>1||(major===1&&minor>=45); }
function sharedSidecarSpace(tab,runtime) {
  if(!isSharedSpacesOffered()||runtime.profileId!==DEFAULT_PROFILE_ID)return null;
  const workspace=namedWorkspaces.get(runtime.workspaceId),ctx=sync.sharedContext();
  if(!workspace?.sharedId||!sharedSpaceState.isEnabled(ctx)||sharedSpaceState.isDormant(workspace.sharedId,ctx))return null;
  const record=sharedSpaceState.rebind(ctx.accountId).data.blobs[workspace.sharedId]?.lastPublishable?.tabs[tab.sharedTabId];
  return require('./shared-spaces-surfaces').publishedOccurrence(tab,record)?workspace.sharedId:null;
}
function sharedSpaceRuntimeContext(runtime) {
  if(!isSharedSpacesOffered()||runtime.profileId!==DEFAULT_PROFILE_ID||!runtime.workspaceId)return null;
  const workspace=namedWorkspaces.get(runtime.workspaceId);
  if(!workspace?.sharedId||!sync.status().enabled)return null;
  const ctx=sync.sharedContext(),store=sharedSpaceState.rebind(ctx.accountId),entry=store.data.blobs[workspace.sharedId];
  if(!entry?.blob)return null;
  runtime.sharedGroupPersistence=true;
  runtime.sharedGroupIds=Object.keys(entry.blob.groups).filter(id=>!entry.blob.groups[id].deleted.v);
  const state=Object.values(store.data.windows).find(item=>item?.spaceId===workspace.sharedId);
  const protectedIds=runtime.resident?[]:[runtime.activeTabId,...visibleSplitTabIds(runtime)].map(id=>tabs.get(id)?.sharedTabId).filter(Boolean);
  return {spaceId:workspace.sharedId,accountId:ctx.accountId,deviceId:ctx.deviceId,blob:entry.blob,window:state,protectedIds,ctx,store,workspace};
}
// A shared window's groups carry their shared ids, as its tabs carry
// sharedTabId: layout and every remote row find a group by that id. A capture
// binds a group made after sharing to a fresh one, and the window adopts it.
function adoptSharedGroupIds(runtime,bindings) {
  let changed=false;
  for(const group of runtime.groups) {
    const shared=bindings[group.id];if(!shared||shared===group.id)continue;
    const oldId=group.id;group.id=shared;changed=true;
    for(const id of runtime.tabOrder){const tab=tabs.get(id);if(tab?.groupId===oldId)tab.groupId=shared;}
  }
  return changed;
}
// Shared Space passes stop while Blanc quits, while the last Windows/Linux
// window is held for its quit, and on a window that is closing (F57-15): that
// is teardown, and its windows are saved already. A primary closed to the
// Dock still takes changes, as its tabs stay saved for reopen.
function sharedSpaceWorkHalted(runtime) {
  return isQuitting||sessionHeldForQuit||(runtime.closing&&!runtime.dockClosed);
}
const sharedRuntimeSync=createRuntimeSync({
  // Every step of a pass reads here first, so a pass already queued when the
  // work halts stops at its next step instead of applying rows and saving.
  read:runtime=>sharedSpaceWorkHalted(runtime)?null:sharedSpaceRuntimeContext(runtime),
  capture:runtime=>withWindowRuntime(runtime,()=>workspaceCapture(runtime)),
  checkpoint:runtime=>withWindowRuntime(runtime,()=>{
    if(!namedWorkspaces.saveCapture(runtime.workspaceId,workspaceCapture(runtime)).ok)return false;
    return flushWorkspaceSession().ok;
  }),
  saveWindow:(runtime,state)=>{
    const context=sharedSpaceRuntimeContext(runtime);if(!context)return false;
    context.store.update(data=>{
      for(const [key,value] of Object.entries(data.windows))if(value?.spaceId===state.spaceId)delete data.windows[key];
      data.windows[`${runtime.id}:${state.spaceId}`]=state;
    });
    return state.accepted?.length?context.store.flush():true;
  },
  writeLocal:(runtime,blob,edits,diff)=>{
    const context=sharedSpaceRuntimeContext(runtime);if(!context)return;
    const entries=persistableEntries(runtime.tabOrder.map(id=>tabs.get(id)));
    for(let i=0;i<entries.length;i++){const tab=tabs.get(entries[i].id);if(tab)tab.sharedTabId=diff.tabIds[i];}
    // The chrome must name the group by its new id before anyone acts on it.
    if(adoptSharedGroupIds(runtime,diff.groupBindings))withWindowRuntime(runtime,()=>scheduleBroadcastTabs());
    sharedSpaceState.noteLocalSpace(context.spaceId,blob,edits,context.ctx);
  },
  applyRow:applySharedSpaceRow,
  layout:(runtime,blob)=>withWindowRuntime(runtime,()=>{
    if(!blob)return;
    const order=sharedSpaceModel.orderOf(blob.tabs).filter(id=>blob.tabs[id].deleted.v!==true),rank=new Map(order.map((id,index)=>[id,index]));
    runtime.tabOrder=runtime.tabOrder.map((id,index)=>({id,index,rank:rank.get(tabs.get(id)?.sharedTabId)??Infinity})).sort((a,b)=>a.rank-b.rank||a.index-b.index).map(item=>item.id);
    for(const id of runtime.tabOrder){const tab=tabs.get(id),record=blob.tabs[tab?.sharedTabId];if(record&&!record.deleted.v)tab.groupId=sharedSpaceModel.effectiveGroup(blob,record);}
    const groups=sharedSpaceModel.orderOf(blob.groups),groupRank=new Map(groups.map((id,index)=>[id,index]));
    runtime.groups.sort((a,b)=>(groupRank.get(a.id)??Infinity)-(groupRank.get(b.id)??Infinity));
    syncTabLayout(runtime);
    if(!tabs.has(runtime.activeTabId)) {
      const selected=runtime.tabOrder[0]??createTab(NEW_TAB_URL,{asleep:true});
      selectSharedLayoutFallback(runtime,selected);
    }
  }),
});
function selectSharedLayoutFallback(runtime,selected) {
  // Cold restoration must materialize the entire accepted set before any
  // page wakes. A close of the saved selection can otherwise wake its
  // replacement in the middle of the pass, making a later nav await loadURL.
  if(runtime.resident||runtime.closing||runtime.sharedColdRestore)runtime.activeTabId=selected;
  else setActiveTab(selected,{focusContent:false});
}
function wakeRestoredTarget(runtime,target) {
  if(!hasLiveWindow()){runtime.activeTabId=target;return;}
  // activeTabId is only a quiet, record-level selection during cold replay.
  // Clear it so setActiveTab performs the real attach/show/focus path instead
  // of returning early after merely creating the renderer in wakeTab.
  if(runtime.activeTabId===target)runtime.activeTabId=null;
  setActiveTab(target,{focusContent:true});
}
function captureSharedSpaceEdits(runtime) {
  // Teardown is not an edit (Gate D B1). A quit, a closing window or a
  // released set-aside Space destroys each loaded page, whose 'destroyed'
  // handler runs closeTab; capturing then would publish every one as a close.
  // The window's tabs are already saved and the next capture starts from them.
  if(isQuitting||runtime.closing)return;
  const context=sharedSpaceRuntimeContext(runtime);
  if(!context?.window)return;
  sharedRuntimeSync.local(runtime);
}
function closeSharedSpaceWindow(runtime, event, closeNormally) {
  // Do not force the async apply queue here: even a previously started load
  // can remain pending indefinitely. The durable accepted set survives the
  // ordinary close checkpoint and is replayed when the Space is restored.
  return closeNormally(event);
}

function hasDeferredSharedChanges(runtime) {
  return !!sharedSpaceRuntimeContext(runtime)?.window?.accepted?.length;
}
function applySharedSpaceChanges(runtime, options={}) {
  if(sharedSpaceWorkHalted(runtime))return Promise.resolve(false);
  const context=sharedSpaceRuntimeContext(runtime);
  if(!context||runtime.workspaceTransition||sharedSpaceState.isDormant(context.spaceId,context.ctx)||(!options.force&&!sharedSpaceState.isEnabled(context.ctx)))return Promise.resolve(false);
  if(context.store.data.index.spaces[context.spaceId]?.deleted?.v===true) {
    const removed=namedWorkspaces.remove(context.workspace.id);
    if(!removed.ok)return Promise.resolve(false);
    runtime.workspaceId=null;
    if(runtime.resident)disposeResident(runtime);
    broadcastWorkspacesUpdated();return Promise.resolve(true);
  }
  return sharedRuntimeSync.apply(runtime,options).then(result=>{
    if(result&&windowRuntimes.all().includes(runtime))withWindowRuntime(runtime,()=>{scheduleBroadcastTabs();});
    return result;
  });
}
const sharedSharing=createSharingService({
  sync,spaces:sharedSpaceState,workspaces:namedWorkspaces,offered:()=>isSharedSpacesOffered()&&require('./local-profile-context').isDefaultLocalProfile(),
  devices:()=>sync.pairingDevices(),
  ids:()=>require('node:crypto').randomUUID().replace(/-/g,''),
  captureLocal:()=>{
    for(const runtime of windowRuntimes.all())if(runtime.profileId===DEFAULT_PROFILE_ID&&runtime.workspaceId)withWindowRuntime(runtime,()=>{
      captureSharedSpaceEdits(runtime);
      namedWorkspaces.saveCapture(runtime.workspaceId,workspaceCapture(runtime));
    });
    return namedWorkspaces.flushPending();
  },
  isOpen:id=>windowRuntimes.all().some(runtime=>runtime.profileId===DEFAULT_PROFILE_ID&&runtime.workspaceId===id),
  bind:item=>{
    if(!item.blob)return;
    const runtime=windowRuntimes.all().find(runtime=>runtime.profileId===DEFAULT_PROFILE_ID&&runtime.workspaceId===item.workspaceId);
    if(!runtime)return;
    runtime.sharedGroupPersistence=true;
    runtime.sharedGroupIds=Object.keys(item.blob.groups).filter(id=>!item.blob.groups[id].deleted.v);
    const ids=item.tabIds;
    const entries=persistableEntries(runtime.tabOrder.map(id=>tabs.get(id)));
    for(let i=0;i<entries.length;i++)tabs.get(entries[i].id).sharedTabId=ids[i];
    adoptSharedGroupIds(runtime,item.groupBindings);
    // The window already displays this exact snapshot: seed its receipt
    // without replaying creates into the existing native views.
    const ctx=sync.sharedContext(),store=sharedSpaceState.rebind(ctx.accountId);
    store.update(data=>{data.windows[`${runtime.id}:${item.spaceId}`]={spaceId:item.spaceId,displayed:item.blob,accepted:[],groupBindings:{}};});
    if(!flushWorkspaceSession().ok||!store.flush())throw new Error('save-failed');
    withWindowRuntime(runtime,()=>captureSharedSpaceEdits(runtime));
  },
  recoveryName:name=>mainI18n.t('sharedSpaces.recoveryName',{name}),
  recoverNative:(sid,recovery,records)=>{
    for(const source of [...windowRuntimes.all()]) {
      if(source.profileId!==DEFAULT_PROFILE_ID||namedWorkspaces.get(source.workspaceId)?.sharedId!==sid)continue;
      const moving=source.tabOrder.filter(id=>records.tabs?.[tabs.get(id)?.sharedTabId]);if(!moving.length&&!source.sharedRecoveryPending)continue;
      let target=windowRuntimes.all().find(runtime=>runtime.profileId===DEFAULT_PROFILE_ID&&runtime.workspaceId===recovery.id);
      if(!target){target=makeResidentRuntime(DEFAULT_PROFILE_ID);target.workspaceId=recovery.id;withWindowRuntime(target,()=>applyWorkspaceToWindow(target,recovery));}
      source.sharedRecoveryPending=true;
      const wasTransition=source.workspaceTransition,wasSuspended=sessionPersistenceSuspended;
      source.workspaceTransition=true;sessionPersistenceSuspended=true;
      try {
        for(const id of moving) {
          const tab=tabs.get(id),groupId=tab.groupId;
          // A previously opened recovery copy may contain edits or page state:
          // retain it, and preserve the incoming native page as an extra local
          // tab without the retired shared identity.
          const duplicate=target.tabOrder.find(other=>tabs.get(other)?.sharedTabId===tab.sharedTabId);
          const replace=duplicate&&isRecoveryPlaceholder(tabs.get(duplicate),records.tabs[tab.sharedTabId],sleepSnapshots.has(duplicate));
          // After a crash the source may itself be only a restored copy of
          // the old record. It has no new work to preserve beside an edited
          // recovery tab; leave the recovery tab untouched and retire this
          // redundant source instead of manufacturing another local copy.
          if(duplicate&&!replace&&isRecoveryPlaceholder(tab,records.tabs[tab.sharedTabId],sleepSnapshots.has(id))) {
            withWindowRuntime(source,()=>closeTab(id,{record:false,selectReplacement:false}));
            continue;
          }
          if(replace)withWindowRuntime(target,()=>closeTab(duplicate,{record:false,selectReplacement:false}));
          detachTabForMove(source,id);
          if(duplicate&&!replace)delete tab.sharedTabId;
          rehomeTab(tab,target);target.tabOrder.push(id);tab.groupId=groupId;
        }
        if(!source.tabOrder.length)withWindowRuntime(source,()=>{const id=createTab(NEW_TAB_URL,{asleep:true});source.activeTabId=id;});
        withWindowRuntime(target,()=>{if(!target.tabOrder.includes(target.activeTabId))target.activeTabId=target.tabOrder[0];});
      } finally {source.workspaceTransition=wasTransition;sessionPersistenceSuspended=wasSuspended;}
      if(!namedWorkspaces.saveCapture(recovery.id,workspaceCapture(target)).ok||
        !namedWorkspaces.saveCapture(source.workspaceId,workspaceCapture(source)).ok||
        !namedWorkspaces.flushPending().ok||!flushWorkspaceSession().ok)throw new Error('save-failed');
      source.sharedRecoveryPending=false;
    }
  },
  changed:()=>broadcastWorkspacesUpdated(),
});
sync.onPairingShown(()=>withLocalProfile(DEFAULT_PROFILE_ID,()=>sharedSharing.armPairing()));
// Pairing sheet (design 2026-10-28 §6.2–§6.3). The window showing a live code
// asks to be left out of screen capture (best effort: some capture paths
// ignore it), and the desktop watches for the device that takes the code
// only while that sheet is visible in a focused window.
// Both follow the sheet actually showing a live code, not the code alone: a
// code stays live for ten minutes after Settings closes.
// The page reports whether its sheet shows a live code; main knows whether
// that Settings sheet is on screen at all (a hidden sheet's page isn't told).
let pairingSheet = null; // { runtime, sender }: the page's last "showing" report
let pairingCodeLive = false;
let pairingProtectedWindow = null;
function updatePairingWatch() {
  const runtime = pairingSheet?.runtime;
  const shown = !!runtime?.utilitySheetUrl && sameUtilityPage(runtime.utilitySheetUrl, 'blanc://settings/');
  const win = shown ? runtime.window : null;
  const target = pairingCodeLive && win && !win.isDestroyed() ? win : null;
  if (pairingProtectedWindow && pairingProtectedWindow !== target && !pairingProtectedWindow.isDestroyed()) {
    pairingProtectedWindow.setContentProtection(false);
  }
  if (target && pairingProtectedWindow !== target) target.setContentProtection(true);
  pairingProtectedWindow = target;
  sync.setPairingWatch(!!target && target.isFocused());
}
sync.onPairingCodeLive((live) => {
  pairingCodeLive = live;
  updatePairingWatch();
});
sync.onPairingJoined(({ name, platform }) => {
  for (const runtime of windowRuntimes.all()) {
    if (sameUtilityPage(runtime.utilitySheetUrl, 'blanc://settings/')) liveUtilitySheet(runtime)?.wc.send('pages:settings:sync-pair-joined', { name, platform });
  }
});
app.on('browser-window-focus', updatePairingWatch);
app.on('browser-window-blur', updatePairingWatch);
sync.setSharedVisibilityProvider(()=>isSharedSpacesOffered()?namedWorkspaces.list().filter(workspace=>workspace.sharedId&&workspace.sharedLink==='active').map(workspace=>workspace.sharedId):[]);
sync.onAccountChanged(()=>withLocalProfile(DEFAULT_PROFILE_ID,()=>{
  namedWorkspaces.clearSharedLinks();
  for(const runtime of windowRuntimes.all())if(runtime.profileId===DEFAULT_PROFILE_ID)for(const id of runtime.tabOrder){const tab=tabs.get(id);if(tab)delete tab.sharedTabId;}
}));
syncedClosed.onChanged(()=>{forEachWindowRuntime(runtime=>{if(runtime.profileId===DEFAULT_PROFILE_ID)scheduleBroadcastTabs();});});
sharedSpaceState.onRemoteChanged(()=>{
  withLocalProfile(DEFAULT_PROFILE_ID,()=>{sharedSharing.reconcile().catch(error=>console.warn('[shared-spaces] reconcile:',error.message));});
  for(const runtime of windowRuntimes.all())withWindowRuntime(runtime,()=>{
    applySharedSpaceChanges(runtime).catch(error=>console.warn('[shared-spaces] apply:',error.message));
  });
});

/** captureWindowEntry's `groups` field is main.js's own runtime.groups array
 * (filtered), so its elements are the SAME live objects toggleGroupCollapsed
 * (etc.) mutates in place. workspaces.js/workspaces-model.js only shallow-
 * copy the ARRAY on their way into the store (captureColumns' `asArray`), not
 * each group object — so handing a raw captureWindowEntry() result to
 * namedWorkspaces.create/saveCapture would let a later in-place group edit on
 * this SAME runtime silently corrupt the store's retained in-memory copy
 * behind its update()/debounced-save tracking. Named Workspaces persists a
 * point-in-time snapshot, so every capture reaching the store gets its own
 * independent group copies — captureWindowEntry itself must not change
 * (Task 5A behavior lock), so the fix lives here at the one seam that feeds
 * the workspaces store instead. */
function workspaceCapture(runtime, { previousActiveIndex = 0 } = {}) {
  const entry = captureWindowEntry(runtime, { previousActiveIndex });
  const tabIds=persistableEntries(runtime.tabOrder.map(id=>tabs.get(id))).map(item=>{
    const id=tabs.get(item.id)?.sharedTabId;
    return typeof id==='string'&&/^[0-9a-f]{32}$/.test(id)?id:null;
  });
  return {
    ...entry,
    groups: entry.groups.map(groupRecord),
    ...(tabIds.some(Boolean)?{tabIds}:{}),
  };
}

/** Autosave only the affected, stable workspace; empty ordinary sets are valid. */
function autosaveWorkspaceBindings() {
  // Tab broadcasts already run in the affected runtime's scope. Do not
  // recapture unrelated windows on every favicon/loading/counter update.
  const runtime = rt();
  if (!runtime.workspaceId || runtime.closing || runtime.workspaceTransition) return;
  const workspace = namedWorkspaces.get(runtime.workspaceId);
  if(workspace?.sharedId)captureSharedSpaceEdits(runtime);
  if (workspace) namedWorkspaces.queueCapture(runtime.workspaceId,
    workspaceCapture(runtime, { previousActiveIndex: workspace.activeIndex }));
}

function checkpointWorkspaceSession(runtime, { excludeRuntime = null } = {}) {
  if (sessionReadOnly) return { ok: false, error: 'future-format' };
  if (runtime.workspaceId) {
    const old = namedWorkspaces.get(runtime.workspaceId);
    if (!old) return { ok: false, error: namedWorkspaces.status() === 'future-format' ? 'future-format' : 'not-found' };
    const saved = namedWorkspaces.saveCapture(old.id, workspaceCapture(runtime, { previousActiveIndex: old.activeIndex }));
    if (!saved.ok) return saved;
  }
  return flushWorkspaceSession({ excludeRuntime });
}

function flushWorkspaceSession({ excludeRuntime = null } = {}) {
  if (sessionReadOnly) return { ok: false, error: 'future-format' };
  // A quit, or the last Windows/Linux window held for one, has already saved
  // every window. Each is marked closing by now, so a write here would save
  // one empty entry over them, and persistSession, which refuses during a
  // quit, could never repair it (F57-15).
  if (isQuitting || sessionHeldForQuit) return { ok: false, error: 'busy' };
  const saved = ensureSessionStore().updateAndFlush((data) => {
    const previous = new Map(loadWorkspace(data).windows.map((entry) => [entry.id, entry]));
    // A closing window is leaving the session, except the macOS primary
    // closed to the Dock: it keeps its tabs for reopen, and persistSession
    // keeps saving it, so another window's save must not drop it.
    const windows = windowRuntimes.all().filter((r) => r !== excludeRuntime && (!r.closing || r.dockClosed) && savesSessionEntry(r))
      .map((r) => captureWindowEntry(r, { previousActiveIndex: previous.get(r.id)?.activeIndex ?? 0 }));
    Object.assign(data, buildSaveShape(windows, data, { activeWindowId: focusedRuntime?.id ?? PRIMARY_WINDOW_ID }));
  });
  return saved ? { ok: true } : { ok: false, error: 'storage-failed' };
}

function workspaceOwner(runtime, id) {
  return windowRuntimes.all().find((r) => r.profileId === runtime.profileId && r.workspaceId === id) ?? null;
}

/** A tab with no title is named by its site in the switch refusal. */
function hostLabel(url) {
  try { return new URL(url).host || String(url ?? ''); } catch { return String(url ?? ''); }
}

function workspaceProtection(runtime) {
  if (runtime.closing || runtime.workspaceTransition || runtime.permissionPrompts.size || runtime.authenticationPrompts) return { blocked: true, reason: 'permission-or-transition' };
  const members = runtime.tabOrder.map((id) => tabs.get(id)).filter(Boolean);
  const pages = blockingPages(members, {
    popupCount: (id) => popupChildCounts.get(id) ?? 0,
    mainFrameLoading: (tab) => liveContents(tab)?.isLoadingMainFrame() === true,
    openerConnected: (tab) => !!liveContents(tab) && !!liveContents(tabs.get(tab.openerTabId)),
    label: (tab) => displayTitle(tab) || hostLabel(tab.url),
  });
  if (pages.length) return { blocked: true, reason: 'active-page', pages };
  return scratchGuardResult(runtime) ?? { tabCount: 0, privateCount: 0 };
}

/** A fresh set-aside runtime for `profileId`: a space kept in memory with no
 * window. Shared by a switch (stageWorkspace) and Move to Space. */
function makeResidentRuntime(profileId) {
  const resident = windowRuntimes.createRuntime({ id: createWindowRuntimeId(), profileId });
  resident.resident = true;
  resident.residentSince = Date.now(); // makeRoomForSpaces quiets the oldest first
  return resident;
}

/** After a switch or a move, keep the spaces set aside within budget (D22),
 * out of sight. It never delays or blocks the operation that scheduled it. */
function scheduleMakeRoomForSpaces(profileId, after) {
  setImmediate(() => {
    makeRoomForSpaces(profileId).catch((error) => {
      lastRoomPass = { outcome: 'failed', at: Date.now() };
      console.debug(`[spaces] making room after ${after} failed`, error);
    });
  });
}

function stageWorkspace(runtime, workspace) {
  Object.assign(runtime, emptySelection());
  runtime.selectionRevision = (runtime.selectionRevision ?? 0) + 1;
  const priorSuspended = sessionPersistenceSuspended;
  sessionPersistenceSuspended = true;
  runtime.workspaceTransition = true;
  const makeResident = () => makeResidentRuntime(runtime.profileId);
  let incoming = workspaceOwner(runtime, workspace.id);
  const isNew = !incoming;
  let outgoing;
  let transferred = false;
  let finalized = false;
  const move = (from, to) => transferSession(from, to, { tabs, registry: windowRuntimes });
  const finishScope = () => { runtime.workspaceTransition = false; sessionPersistenceSuspended = priorSuspended; };
  const activate = () => {
    const id = runtime.activeTabId;
    runtime.activeTabId = null;
    const pending = id && tabs.get(id)?.sleeping ? sleepsInFlight.get(id) : null;
    if (pending) {
      // Coming back to a set-aside space whose tab make-room is quieting:
      // show it once that settles (setActiveTab wakes a quiet tab).
      const show = bindWindowRuntime(runtime, () => {
        if (!runtime.activeTabId && windowRuntimes.runtimeForTab(id) === runtime) setActiveTab(id, { focusContent: true });
      });
      pending.then(show, show);
    } else if (id) setActiveTab(id, { focusContent: true });
    broadcastTabs();
  };
  const dispose = disposeResident;
  try {
    if (!incoming) {
      incoming = makeResident();
      withWindowRuntime(incoming, () => applyWorkspaceToWindow(incoming, workspace));
      incoming.workspaceId = workspace.id;
    }
    if (!incoming.tabOrder.length) {
      withWindowRuntime(incoming, () => { incoming.activeTabId = createTab(NEW_TAB_URL, { asleep: true }); });
    }
    outgoing = makeResident();
    hideOverlay({ refocusContent: false });
    hideUtilitySheet({ refocusContent: false });
    closeGlance({ focusContent: false });
    fillStatusSurface?.invalidatePending(runtime.id);
    clearTimeout(runtime.tabsBroadcastTimer); runtime.tabsBroadcastTimer = null;
    runtime.tabsWantingAddressBarFocus.clear();
    for (const id of runtime.tabOrder) {
      const tab = tabs.get(id);
      if (tab?.view) {
        detachTabView(tab);
      }
      if (tab && id === runtime.activeTabId) {
        tab.lastActiveAt = Date.now();
        tab.lastViewedAt = tab.lastActiveAt;
      }
    }
    move(runtime, outgoing);
    move(incoming, runtime);
    // Tab Archive (F52, spec §2.3): tabs entering from a Space start their
    // idle clock now. A set-aside Space's tabs kept their old stamps.
    const viewedAt = Date.now();
    for (const id of runtime.tabOrder) {
      const tab = tabs.get(id);
      if (tab) tab.lastViewedAt = viewedAt;
    }
    transferred = true;
  } catch (error) {
    if (outgoing?.tabOrder.length && !runtime.tabOrder.length) move(outgoing, runtime);
    if (outgoing) windowRuntimes.discardRuntime(outgoing);
    if (isNew && incoming) dispose(incoming);
    finishScope(); activate();
    throw error;
  }
  return {
    // session.json is the commit record: it contains the complete safe target
    // capture AND pointer in one atomic write. Before this write a crash
    // restores the outgoing checkpoint; after it the validated target. Live
    // outgoing views stay intact until it succeeds. No second journal needed.
    commit: flushWorkspaceSession,
    rollback() {
      if (finalized) return;
      finalized = true;
      if (transferred) { move(runtime, incoming); move(outgoing, runtime); }
      windowRuntimes.discardRuntime(outgoing);
      if (isNew) dispose(incoming);
      finishScope(); activate();
    },
    finish() {
      if (finalized) return;
      finalized = true;
      windowRuntimes.discardRuntime(incoming);
      // Private tabs are never retained in an inactive session. The controller
      // has already consumed a decision for precisely these outgoing pages.
      withWindowRuntime(outgoing, () => {
        for (const id of [...outgoing.tabOrder]) {
          if (!outgoing.workspaceId || tabs.get(id)?.private) closeTab(id, { record: false, selectReplacement: false });
        }
      });
      if (!outgoing.activeTabId) {
        const savedIndex = namedWorkspaces.get(outgoing.workspaceId)?.activeIndex ?? 0;
        const ordinary = persistableEntries(outgoing.tabOrder.map((id) => tabs.get(id)));
        outgoing.activeTabId = ordinary[savedIndex]?.id ?? ordinary[0]?.id ?? outgoing.tabOrder[0] ?? null;
      }
      if (!outgoing.workspaceId) windowRuntimes.discardRuntime(outgoing);
      finishScope(); activate();
      applySharedSpaceChanges(outgoing,{force:true}).catch(error=>console.warn('[shared-spaces] leave:',error.message));
      applySharedSpaceChanges(runtime,{force:true}).catch(error=>console.warn('[shared-spaces] enter:',error.message));
      // The switch is done; now, out of sight, keep the spaces set aside
      // within budget (D22).
      scheduleMakeRoomForSpaces(runtime.profileId, 'a switch');
    },
  };
}

/** Close a set-aside space's tabs and drop its runtime. */
function disposeResident(resident) {
  withWindowRuntime(resident, () => {
    resident.closing = true;
    for (const id of [...resident.tabOrder]) closeTab(id, { record: false, selectReplacement: false });
  });
  windowRuntimes.discardRuntime(resident);
}

/** At most this many spaces stay set aside, whatever Quiet Tabs is doing. */
const MAX_SET_ASIDE = 6;
/** How the last make-room pass ended (the test hook reads it). */
let lastRoomPass = null;

/** Work in a set-aside space that releasing it would lose: a live camera or
 * microphone, sound or media, a shared screen, a pending prompt or popup, or a
 * page with unsaved typing or an unload warning. */
function residentHasLiveProtection(resident) {
  if(hasDeferredSharedChanges(resident))return true;
  const pending = permissionPendingTabIds();
  return resident.tabOrder.some((id) => {
    const tab = tabs.get(id);
    return !!tab && (tab.capturing || tab.audible || tab.usedMedia || tab.displayShareBlocking || pending.has(id) || popupChildCounts.get(id));
  });
}
async function residentHasProtectedWork(resident) {
  if (residentHasLiveProtection(resident)) return true;
  for (const id of resident.tabOrder) {
    const tab = tabs.get(id);
    const wc = liveContents(tab);
    if (!wc) continue;
    try { if ((await probeTabDirty(tab, wc)).dirty || await hasBeforeUnloadListener(wc)) return true; } catch { return true; }
  }
  return false;
}

/** Save a set-aside space's tabs, then close it; it reopens from them. */
function releaseResident(resident) {
  const workspace = namedWorkspaces.get(resident.workspaceId);
  if (workspace) {
    const saved = namedWorkspaces.saveCapture(workspace.id, workspaceCapture(resident, { previousActiveIndex: workspace.activeIndex }));
    if (!saved?.ok) return false;
  }
  disposeResident(resident);
  return true;
}

/** After a switch, keep the spaces set aside within budget, out of sight
 * (spec D22). First the hard cap: at most MAX_SET_ASIDE stay set aside; the
 * oldest beyond it are saved and released (never one with protected work).
 * Then, unless Quiet Tabs is off, Quiet Tabs quiets tabs (roomPlan) so that at
 * most two set-aside spaces keep loaded tabs and at most 16 stay loaded,
 * choosing only tabs its own policy would quiet (sleepCandidates: not
 * audible, pinned, capturing, mid-prompt, an opener family, or not safely
 * restorable). Nothing is released or quieted offline or while quitting. */
async function makeRoomForSpaces(profileId) {
  const done = (outcome, counts = {}) => { lastRoomPass = { outcome, ...counts, at: Date.now() }; };
  if (isQuitting) return done('quitting');
  if (!net.isOnline()) return done('offline');
  const residents = () => windowRuntimes.all().filter((r) => r.profileId === profileId && r.resident && !r.closing);

  // Each space beyond the cap is probed and rechecked right before it goes
  // (releaseOverCap), never cleared on answers gathered earlier.
  const stillSetAside = (r) => r.resident && !r.closing && r.profileId === profileId && windowRuntimes.all().includes(r);
  const released = await releaseOverCap(residents, {
    maxSetAside: MAX_SET_ASIDE,
    probe: residentHasProtectedWork,
    recheck: (r) => stillSetAside(r) && !residentHasLiveProtection(r),
    release: releaseResident,
    stop: () => isQuitting,
  });
  if (isQuitting) return done('quitting', { released });
  if (currentSleepThresholdMs() === null) return done('quiet-tabs-off', { released });

  const list = residents();
  const pending = permissionPendingTabIds();
  const quietable = new Set(list.flatMap((r) => sleepCandidates(r.tabOrder.map((id) => tabs.get(id)).filter(Boolean), {
    now: Date.now(),
    thresholdMs: currentSleepThresholdMs(),
    activeTabId: null, // a set-aside space's active tab is not on screen
    ignoreThreshold: true,
    snapshotCount: sleepSnapshots.size,
    maxSnapshots: MAX_SLEEP_SNAPSHOTS,
    permissionPendingTabIds: pending,
    popupChildCounts,
  })));
  const plan = roomPlan(list, {
    isLive: (id) => !!liveContents(tabs.get(id)) && !tabs.get(id)?.private,
    canQuiet: (id) => quietable.has(id),
    lastActiveAt: (id) => tabs.get(id)?.lastActiveAt ?? 0,
  });
  let quieted = 0;
  const refused = [];
  for (const id of plan) {
    if (isQuitting) return done('quitting', { released, quieted });
    const owner = windowRuntimes.runtimeForTab(id);
    if (!owner?.resident || owner.closing) { refused.push({ id, reason: 'not-set-aside' }); continue; } // switched back to meanwhile
    if (await withWindowRuntime(owner, () => sleepTab(id, { broadcast: false }))) quieted += 1;
    else refused.push({ id, reason: quietRefusals.get(id) ?? 'joined-in-flight' });
  }
  return done('done', { released, quieted, planned: plan.length, candidates: quietable.size, loaded: list.map((r) => r.tabOrder.filter((id) => liveContents(tabs.get(id))).length), refused });
}

const workspaceController = createWorkspaceController({
  randomId: () => crypto.randomUUID(),
  get: (_runtime, id) => namedWorkspaces.get(id),
  readError: () => ['future-format', 'repair-failed', 'read-failed'].includes(namedWorkspaces.status()) ? namedWorkspaces.status() : null,
  owner(runtime, id) { const holder = workspaceOwner(runtime, id); runtime.workspaceIncoming = holder; return holder; },
  protection: workspaceProtection,
  fingerprint: (r) => JSON.stringify([r.workspaceId, r.surfaceGeneration, r.tabOrder.map((id) => {
    const t = tabs.get(id); return [id, t?.url, t?.private, t?.capturing, t?.isLoading, t?.wakeGeneration];
  })]),
  checkpoint: checkpointWorkspaceSession,
  stage: stageWorkspace,
  validateCreate: (name) => namedWorkspaces.validateCreate(name),
  create: (_r, name, options = {}) => namedWorkspaces.create({
    name,
    capture: { urls: [], groups: [], groupIds: [], pinned: [], meta: [], activeIndex: 0 },
    color: options.color,
    symbol: options.symbol,
  }),
  focus(target) {
    if (!target.window || target.window.isDestroyed()) createMainWindow(target);
    if (target.window.isMinimized()) target.window.restore();
    target.window.focus();
    return { ok: true, action: 'focus', windowId: String(target.id) };
  },
  openElsewhere(runtime, workspace) {
    const target = windowRuntimes.createRuntime({ id: createWindowRuntimeId(), profileId: runtime.profileId });
    createMainWindow(target);
    return withWindowRuntime(target, () => {
      const transition = stageWorkspace(target, workspace);
      const result = transition.commit();
      if (result.ok) transition.finish(); else {
        transition.rollback();
        // This window exists only as staging for the failed operation. Its
        // rollback already restored the prior (empty) runtime, so skip the
        // user-close checkpoint; a persistent disk failure would otherwise
        // strand a blank window while reporting that the workspace stayed put.
        target.closing = true;
        target.window?.close();
      }
      return result.ok ? { ok: true, action: 'focus', windowId: String(target.id) } : result;
    });
  },
});

// F45 Arc Spaces import: one Blanc space per selected Arc Space, in a single
// durable write. Runs in the Bring Your Tabs sheet's window runtime, so the
// active profile is the sheet's profile.

// Acceptance runs (unpackaged, BLANC_TEST=1) point Arc discovery at the
// synthetic browser home with a chosen platform layout, stand in for the
// native file dialog, and count reads. Production uses the real OS home and
// platform, the real dialog, and never consults these.
let arcTestPlatform = 'darwin';
let arcTestChosenFile = null;
// Acceptance-only stand-in for the wallpaper file picker (F49).
let wallpaperTestChosenFile = null;
let arcSidebarReadCount = 0;
function arcDiscoveryOptions() {
  const home = acceptanceTestMode ? process.env.BLANC_TEST_BROWSER_HOME : undefined;
  return home ? { platform: arcTestPlatform, homeDir: home, env: { LOCALAPPDATA: home } } : {};
}

const arcImport = createArcImportService({
  readDetected() {
    arcSidebarReadCount += 1;
    return readDetectedArcSidebar(arcDiscoveryOptions());
  },
  async chooseAndRead() {
    if (acceptanceTestMode && arcTestChosenFile) {
      arcSidebarReadCount += 1;
      return readArcSidebarFile(arcTestChosenFile);
    }
    const picked = await dialog.showOpenDialog(hasLiveWindow() ? rt().window : undefined, {
      title: mainI18n.t('arcImport.chooseFile.title'),
      filters: [{ name: mainI18n.t('arcImport.chooseFile.filter'), extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (picked.canceled || !picked.filePaths.length) return { cancelled: true };
    arcSidebarReadCount += 1;
    return readArcSidebarFile(picked.filePaths[0]);
  },
  spaceRoom() {
    const saved = namedWorkspaces.list();
    return { remainingSlots: Math.max(0, MAX_WORKSPACES - saved.length), existingNames: saved.map((w) => w.name) };
  },
  createSpaces(entries) {
    const result = namedWorkspaces.createMany(entries);
    if (result.ok) { broadcastWorkspacesUpdated(); noteSpaceCreated(); }
    return result;
  },
  importFavorites(entries) {
    const result = bookmarks.importBookmarks(entries);
    refreshBookmarkFlags();
    return result;
  },
  untitledName: (n) => mainI18n.t('arcImport.untitledSpace', { n }),
});

function applyArcImport(sessionId, request) {
  return arcImport.apply(sessionId, request).then((result) => {
    if (result.ok) settings.setSettings({ tabImportCompleted: true });
    return result;
  });
}

/** Count the private/scratch pages that activation would explicitly close.
 * Named ordinary pages remain resident. Use the live list: persisted columns
 * exclude private pages and therefore cannot describe this decision. */
function scratchGuardResult(runtime) {
  return scratchSwitchGuardResult({
    bound: !!runtime.workspaceId,
    tabs: runtime.tabOrder.map((id) => tabs.get(id)),
    blankNewTabUrl: NEW_TAB_URL,
  });
}

/** Create/save-as: capture this window's LIVE tab set into a brand new Named
 * Workspace and bind the window to it. No tab teardown, and this must NEVER
 * call applyWorkspaceToWindow — the window's tabs already ARE the set being
 * saved, so re-applying them would close and recreate every tab (destroying
 * any private tab in the window) just to arrive back where it started. */
function saveCurrentWindowAsWorkspace(runtime, name, identity = {}) {
  // A mini window (#1138) holds no Space; "Open in Blanc" first.
  if (runtime.mini) return { ok: false, error: 'busy' };
  return withWindowRuntime(runtime, () => {
    // No prior NAMED selection exists yet for this window, so a private or
    // provisional active tab falls back to the first persistable tab — the
    // captureWindowEntry default (previousActiveIndex 0), exactly like
    // persistSession treats a window never yet written to session.json.
    const result = namedWorkspaces.create({ name, capture: workspaceCapture(runtime), color: identity.color, symbol: identity.symbol });
    if (result.ok) {
      const previousWorkspaceId = runtime.workspaceId;
      runtime.workspaceId = result.workspace.id;
      // Write the binding pointer to session.json NOW. Binding alone only
      // changes memory: persistSession runs off tab activity, so saving a
      // workspace and quitting without touching a tab left session.json
      // holding workspaceId: null. The window then came back scratch, edits
      // went only to session.json, and reopening the workspace applied its
      // stale snapshot over the newer work — the exact loss Task 6 exists to
      // prevent. The swap path already persists for the same reason.
      const committed = flushWorkspaceSession();
      if (!committed.ok) {
        runtime.workspaceId = previousWorkspaceId;
        return {
          ok: false,
          error: 'saved-not-opened',
          cause: committed.error,
          workspaceId: result.workspace.id,
        };
      }
      persistSession();
    }
    return result;
  });
}

/** Open through the single testable controller; the renderer cannot bypass its guards. */
function switchWindowToWorkspace(runtime, workspaceId, options = {}) {
  if (runtime.mini) return { ok: false, error: 'busy' };
  return withWindowRuntime(runtime, () => workspaceController.open(runtime, workspaceId, options));
}

function createBlankWorkspaceAndSwitch(runtime, name, options = {}) {
  if (runtime.mini) return { ok: false, error: 'busy' };
  return withWindowRuntime(runtime, () => { runtime.workspaceIncoming = null; return workspaceController.create(runtime, name, options); });
}

/** Materialize safe persisted columns in a newly staged resident runtime. Normal switching transfers existing views instead. The caller suspends persistence until the complete target is committed. */
function applyWorkspaceToWindow(runtime, workspace) {
  withWindowRuntime(runtime, () => {
    // 1. Dismiss floating chrome before touching tabs — the same guard other
    // main-process navigations use.
    hideOverlay({ refocusContent: false });
    hideUtilitySheet({ refocusContent: false });
    // 2. Glance is window-local and never persisted; it must not survive
    // into the incoming set.
    closeGlance({ focusContent: false });

    // Materialization is only for a newly staged, empty runtime. Refuse a
    // programming error instead of ever tearing down a live workspace here.
    if (runtime.tabOrder.length) throw new Error('Workspace staging requires an empty runtime');

    // 5. Groups must exist on the runtime BEFORE any createTab call below —
    // createTab silently drops groupId otherwise (its own body:
    // `groupId && rt().groups.some((g) => g.id === groupId) ? groupId :
    // null`). Reconstructed as fresh, validated objects — the same
    // discipline session restore and reopenGroupEntry already apply when
    // reading a group record back from storage — so the runtime never
    // aliases the workspace record's own group objects; without this, a
    // later toggleGroupCollapsed on this window would silently corrupt
    // workspaces.json's in-memory copy behind saveCapture's back (the
    // mirror image of workspaceCapture's fix above, on the read side).
    runtime.groups = (Array.isArray(workspace.groups) ? workspace.groups : [])
      .filter((group) => group && typeof group.id === 'string' && typeof group.name === 'string')
      .map(groupRecord);
    runtime.closedSlot = clampClosedSlot(workspace.closedSlot, runtime.groups.length);
    runtime.closedSlotIds = runtime.groups.map((group) => group.id);

    // 6. Drop utility/forbidden URLs and keep the parallel columns zipped —
    // exactly what releaseStartup does before creating anything.
    const cleaned = filterRestoredSession({
      urls: workspace.urls,
      groupIds: workspace.groupIds,
      pinned: workspace.pinned,
      meta: workspace.meta,
      tabIds: workspace.tabIds,
      localFiles: workspace.localFiles,
      splitIds: workspace.splitIds,
      documentPolicy: workspace.documentPolicy,
      inheritsDocumentPolicy: workspace.inheritsDocumentPolicy,
      activeIndex: workspace.activeIndex,
    }, (url, _index, localFile) => isUtilityUrl(url)
      || (isForbiddenTopLevelUrl(url) && !(localFile && restorableLocalHtmlUrl(url))));

    // 7. Tabs are born quiet; only the selected one wakes (setActiveTab's
    // synchronous wakeTab prefix), so a switch is cheap regardless of how
    // many tabs the workspace holds.
    const restoredIds = cleaned.urls.map((url, index) => createTab(url, {
      groupId: cleaned.groupIds?.[index] ?? null,
      pinned: !!cleaned.pinned?.[index],
      asleep: true,
      title: cleaned.meta?.[index]?.title ?? '',
      favicon: cleaned.meta?.[index]?.favicon ?? null,
      customTitle: cleaned.meta?.[index]?.customTitle ?? null,
      pinnedHomeUrl: cleaned.meta?.[index]?.pinnedHomeUrl ?? null,
      allowLocalFile: cleaned.localFiles?.[index] === true,
      managedExtension: restorableUblockTool(url),
      inheritsDocumentPolicy: documentPolicy.restoredMarker(cleaned, index),
    }));
    if(cleaned.tabIds)restoredIds.forEach((id,index)=>{if(tabs.get(id))tabs.get(id).sharedTabId=cleaned.tabIds[index]??null;});
    pruneEmptyGroups();
    applySavedLayout(runtime, workspace, restoredIds);
    runtime.splits = [];
    applyRestoredSplits(runtime, { splits: workspace.splits, splitIds: cleaned.splitIds }, restoredIds);
    const target = restoreTargetId(restoredIds, cleaned.activeIndex);
    // 8. A workspace with nothing left after filtering (or saved empty) must
    // never leave the window tabless. NEW_TAB_URL, not newTabUrl() — the
    // checklist's floor is the blank internal newtab, not the user's
    // configured home page.
    const selected = target ?? createTab(NEW_TAB_URL, { asleep: true });
    if (runtime.resident) runtime.activeTabId = selected;
    else setActiveTab(selected, { focusContent: true });
    if(workspace.sharedId)applySharedSpaceChanges(runtime,{force:true}).catch(error=>console.warn('[shared-spaces] restore:',error.message));
  });
}

// Which windows each delete unbound, so Undo can put them back (spec §7). Keyed
// by profile and workspace; memory only, cleared by the Undo itself.
const removedWorkspaceBindings = new Map();

/** Remove the saved record durably before unbinding matching windows in this profile. Resident pages become a visible ordinary window so deletion cannot destroy hidden drafts. */
function removeNamedWorkspace(id) {
  // Deleting the saved record must not destroy a hidden draft. Reveal its
  // resident pages first; successful deletion then leaves an ordinary window.
  const holder = workspaceOwner(rt(), id);
  if (holder?.resident) {
    const shown = switchWindowToWorkspace(rt(), id, { newWindow: true });
    if (!shown.ok) return shown;
  }
  const removedWorkspace=namedWorkspaces.get(id);
  const result = namedWorkspaces.remove(id);
  if (result.ok) {
    sharedSharing.metadata(removedWorkspace,{deleted:true});
    const unbound = [];
    for (const runtime of windowRuntimes.all()) {
      if (runtime.profileId === rt().profileId && runtime.workspaceId === id) {
        runtime.workspaceId = null;
        unbound.push(runtime.id);
      }
    }
    removedWorkspaceBindings.set(`${rt().profileId}:${id}`, unbound);
    flushWorkspaceSession();
  }
  return result;
}

/** Undo of a delete: restore the record, then rebind the window the delete
 * unbound when it can still take it. Same commit path as save-as: bind,
 * durably flush the session pointer (rolling back on failure), then persist so
 * the window's live tabs autosave into the space again. */
function undoRemoveNamedWorkspace(id) {
  const key = `${rt().profileId}:${id}`;
  const result = namedWorkspaces.restore(id);
  if (!result.ok) return result;
  if(!sharedSharing.restored(id))return {ok:false,error:'storage-failed'};
  const runtimeIds = removedWorkspaceBindings.get(key) ?? [];
  removedWorkspaceBindings.delete(key);
  const peers = windowRuntimes.all().filter((r) => r.profileId === rt().profileId);
  const target = undoRebindTarget(runtimeIds, peers, id);
  if (target) {
    withWindowRuntime(target, () => {
      target.workspaceId = id;
      if (!flushWorkspaceSession().ok) { target.workspaceId = null; return; }
      persistSession();
    });
  }
  return result;
}

/** Pin a tab that isn't yet, homing it on its current page. */
function markPinned(tab) {
  if (tab.pinned) return;
  tab.pinned = true;
  tab.pinnedHomeUrl = pinnedHomeFor(tab.url, { localFile: tab.localFile === true });
}

function toggleTabPinned(id) {
  const tab = tabs.get(id);
  if (!tab) return false;
  const runtime = windowRuntimes.runtimeForTab(id) ?? rt();
  // A split is pinned or not as a whole (D7): pinning or unpinning one pane
  // does the same to every pane, and each keeps its own pinned home.
  const memberIds = splitForTab(runtime.splits, id)?.tabIds ?? [id];
  const members = memberIds.map((tabId) => tabs.get(tabId)).filter(Boolean);
  const pinned = !tab.pinned;
  for (const member of members) {
    if (pinned) markPinned(member);
    else {
      member.pinned = false;
      member.pinnedHomeUrl = null;
    }
  }
  // Ungrouped pins sit first in the tab order; an unpinned one goes to the
  // bottom with the other new ungrouped tabs, not above every group.
  if (!pinned && !tab.groupId) {
    const moved = members.map((member) => member.id);
    runtime.tabOrder = [...runtime.tabOrder.filter((tabId) => !moved.includes(tabId)), ...moved];
  }
  broadcastTabs();
  scheduleMenuRebuild();
  return pinned;
}

function toggleTabMuted(id) {
  const tab = tabs.get(id);
  if (!tab) return false;
  // Unmuting a tab on a muted site overrides the site for this tab only
  // (tab menu additions spec §4); muting it again is the person's own mute.
  if (shownMuted(tab)) {
    tab.muted = false;
    if (tab.siteMuted) tab.siteUnmuted = true;
  } else {
    tab.muted = true;
  }
  // An explicit user choice supersedes the temporary background-autoplay
  // guard. This keeps the visible mute control truthful in both directions.
  tab.backgroundAutoplayMuted = false;
  liveContents(tab)?.setAudioMuted(effectiveTabMuted(tab));
  broadcastTabs();
  scheduleMenuRebuild();
  return shownMuted(tab);
}

function duplicateTab(id) {
  const source = tabs.get(id);
  // A copy would be a fresh WebContents, which can't carry the opener's
  // sandbox a page-opened tab may have (document-policy.js).
  if (!source || source.inheritsDocumentPolicy) return;
  const insertAt = rt().tabOrder.indexOf(id) + 1;
  // A quiet source duplicates straight from its retained snapshot; waking it
  // just to read history defeats the feature and creates a needless reload.
  const snapshot = source.asleep ? sleepSnapshots.get(id) : null;
  const history = snapshot ? null : liveContents(source)?.navigationHistory;
  const entries = snapshot ? snapshot.entries : (history?.getAllEntries() ?? []);
  const activeIndex = snapshot ? snapshot.index : (history?.getActiveIndex() ?? 0);
  const newId = createTab(source.url, {
    allowLocalFile: source.localFile === true,
    managedExtension: /^chrome-extension:/i.test(source.url) && !source.private && restorableUblockTool(source.url, source.profileId),
    private: source.private,
    groupId: source.groupId,
    pinned: source.pinned,
    pinnedHomeUrl: source.pinnedHomeUrl,
    muted: source.muted,
    // Only worth restoring if there's more than just the current page.
    restoreHistory: entries.length > 1 ? { entries, index: activeIndex } : null,
  });
  reorderTab(newId, insertAt);
  return newId;
}

// --- Quiet Tabs hooks (phase 2 fills these in) --------------------------
// The tab-view dependency contract is fixed now, so later phases can extend
// these hooks without changing the construction/wiring seam again.
/**
 * Quiet Tabs: refresh every eligibility signal that a main-frame commit
 * invalidates (spec §4.2). Called from tab-view.js's did-navigate handler.
 */
function onMainFrameCommit(tab, { url, httpResponseCode }) {
  if(tab.sharedTabId&&tab.sharedRemoteNavigation!==url)sharedRuntimeSync.supersede(windowRuntimes.runtimeForTab(tab.id)??rt(),tab.sharedTabId,'nav');
  // Leaving the file (or, on a DRM build, its inert placeholder) ends the grant.
  if (!keepsLocalFile(tab, url)) {
    tab.localFile = false;
    tab.localFileUrl = null;
    tab.inertLocalFileUrl = null;
    tab.inertLocalFileTitle = null;
  } else if (tab.localFile && isSupportedLocalHtmlUrl(url)) {
    // Official builds: the grant now names the document actually showing.
    tab.localFileUrl = new URL(url).href;
  }
  refreshSiteMute(tab, url);
  // "This document has played media" is cleared ONLY here — clearing on pause
  // would unprotect exactly the paused video this rule exists to protect.
  tab.usedMedia = false;
  tab.deepScrolled = false;
  // A real navigation destroys the document and its tracks; capture truth
  // starts over (spec §3.2). Same-document navs don't come through here.
  if (tab.captureRecord) clearCaptureState({ kind: 'tab', tab, record: tab.captureRecord });
  const wc = liveContents(tab);
  const isHttp = /^https?:/i.test(url ?? '');
  // Non-http(s) commits never reach onBeforeSendHeaders, so they are GETs by
  // construction. An HTTP(S) commit without an observed method fails safe.
  const method = wc ? lastMainFrameMethod.get(wc.id) : undefined;
  const effectiveMethod = method ?? (isHttp ? null : 'GET');
  tab.restorableCommit = effectiveMethod === 'GET' && (httpResponseCode ?? 200) < 400;
  try {
    tab.httpEntryCount = wc
      ? wc.navigationHistory.getAllEntries().filter((entry) => /^https?:/i.test(entry?.url ?? '')).length
      : 0;
  } catch {
    tab.httpEntryCount = 0;
  }
}
/** Suppress history and normal failure handling for every hop while a wake
 * generation is open. */
function noteWakeSuppressed(tab) {
  return !!tab?.waking;
}
/** Count an unmanaged popup against its opener until its webContents dies. */
function noteUblockCreatedTarget(sourceContentsId, targetContentsId, url) {
  const source = tabs.get(tabIdByWebContentsId.get(sourceContentsId)) ?? ublockAuxiliaryTabs.get(sourceContentsId);
  const provider = blockingProviders?.forTab(source);
  if (!provider || provider.status().phase !== 'ready') return;
  const sourceTab = provider.registry.idForTab(provider.registry.fromContents(sourceContentsId));
  const targetTab = provider.registry.idForTab(provider.registry.fromContents(targetContentsId));
  if (!sourceTab || !targetTab) return;
  provider.emit('webNavigation.onCreatedNavigationTarget', {
    sourceTabId: sourceTab, sourceFrameId: -1, tabId: targetTab,
    url, timeStamp: Date.now(),
  });
}
function notePopupChild(openerTabId, childWindow, sourceContentsId, targetUrl) {
  if (!openerTabId || !childWindow) return;
  const owner = windowRuntimes.runtimeForTab(openerTabId) ?? rt();
  const opener = tabs.get(openerTabId);
  const child = childWindow.webContents;
  if (opener && !opener.private && child.session === profileSessionRegistry?.normal(owner.profileId)) {
    const record = { id: `ubo-auxiliary-${child.id}`, profileId: owner.profileId, private: false,
      runtimeId: `ubo-auxiliary-${childWindow.id}`, auxiliary: childWindow, blockedCount: 0 };
    ublockAuxiliaryTabs.set(child.id, record);
    child.once('destroyed', () => { ublockAuxiliaryTabs.delete(child.id); blockingProviders?.refresh(); });
    blockingProviders?.refresh();
    noteUblockCreatedTarget(sourceContentsId ?? liveContents(opener)?.id, child.id, targetUrl || child.getURL());
  }
  popupChildCounts.set(openerTabId, (popupChildCounts.get(openerTabId) ?? 0) + 1);
  childWindow.webContents.once('destroyed', bindWindowRuntime(owner, () => {
    const next = (popupChildCounts.get(openerTabId) ?? 1) - 1;
    if (next <= 0) popupChildCounts.delete(openerTabId);
    else popupChildCounts.set(openerTabId, next);
  }));
}

// tab-view.js owns every per-tab WebContentsView listener and setup call.
const tabZoom = createTabZoom({
  tabs,
  liveContents,
  defaultPercent: () => settings.getSettings().pageZoom,
  siteZoom,
  withLocalProfile,
  activeProfileId: activeLocalProfileId,
  readPreferences: (profileId) => fs.readFileSync(
    path.join(profileSessionRegistry.normal(profileId).getStoragePath(), 'Preferences'), 'utf8'),
  internalHosts: [...KNOWN_PAGES],
});

// Function declarations below are hoisted; every const this reads is already
// initialized before this module-scope call.
initTabView({
  t: mainI18n.t,
  tabZoom,
  readerAction: tab => ({ active: readerMode.active(tab), click: () => toggleReaderMode(tab) }),
  readerInvalidated: tab => readerMode.invalidate(tab),
  readerLoaded: tab => readerMode.probe(tab),
  readerForgotten: tab => readerMode.forget(tab),
  readerCrashed: tab => readerMode.invalidate(tab),
  claimOutage: (tab, wc, url) => (tab.private ? null : blockingProviders?.forTab(tab)?.claimOutage?.(wc.id, url) ?? null),
  noteMainFrameCommitted: (tab, wc, url) => { if (!tab.private) blockingProviders?.forTab(tab)?.noteMainFrameCommitted?.(wc.id, url); },
  noteWebPageLoaded: (url) => dayOneSignals.notePageLoaded(url),
  allowManagedExtensionNavigation: (tab, wc, url, source, event) => {
    const provider = blockingProviders?.forTab(tab);
    if (!provider?.extensionId || tab.private) return false;
    const prefix = `chrome-extension://${provider.extensionId}/`;
    if (wc.session !== profileSessionRegistry.normal(tab.profileId)) return false;
    if (wc.getURL().startsWith(prefix) && url.startsWith(prefix) && source.startsWith(prefix)) return true;
    if (event?.isMainFrame && restorableUblockTool(tab.url, tab.profileId) && ublockTool(url, provider.extensionId)) return true;
    // Upstream's picker and DOM inspector are native web-accessible tool frames.
    // Chrome still enforces its per-launch WAR secret and manifest allowlist.
    return event?.isMainFrame === false && provider.status().phase === 'ready'
      && settings.getSettings().adblockEnabled
      && ['epicker-ui.html', 'dom-inspector.html'].some(name => url.startsWith(`${prefix}web_accessible_resources/${name}?`));
  },
  extensionContextItems: (tab, params) => {
    const provider = blockingProviders?.forTab(tab);
    if (!provider || provider.status().phase !== 'ready') return [];
    if (provider.registry.idForTab(tab) === undefined) return [];
    const projected = provider.registry.project(tab);
    const contents = liveContents(tab); const generation = tab.navEpoch; const menuFrame = params.frame || contents?.mainFrame;
    return [...provider.menus.values()].filter(item => require('./ublock-host-policy').contextMenuMatches(item, params)).map(item => ({
      id: item.id, label: String(item.title || '').slice(0, 200),
      click: () => {
        if (!contents || liveContents(tab) !== contents || tab.navEpoch !== generation || heldWebContents.has(contents.id)
          || !menuFrame || menuFrame.isDestroyed() || menuFrame.detached || !contents.mainFrame.framesInSubtree.includes(menuFrame)) return;
        provider.emit('contextMenus.onClicked', {
          menuItemId: item.id, pageUrl: params.pageURL, frameUrl: params.frameURL,
          frameId: params.frame?.parent ? params.frame.frameTreeNodeId : 0,
          linkUrl: params.linkURL, srcUrl: params.srcURL, selectionText: params.selectionText,
          mediaType: params.mediaType,
        }, projected);
      },
    }));
  },
  tabs,
  windowRuntimes,
  bindWindowRuntime,
  tabIdByWebContentsId,
  // Optional (not in tab-view's required list): a visible pane's main-frame
  // and same-document navigations dismiss a fill message about that pane.
  dismissFillStatusForNavigation: (owner, tabId) => fillStatusSurface?.invalidatePending(owner.id, tabId),
  // Optional: the page context menu's Open Link in Glance (runs bound to the
  // opener's window runtime, so createTab and setGlanceTab act there).
  openLinkInGlance, linkSpaceMenuItems, routeInAppLink,
  // Optional: Blanc Player's link rule (clicked links to other sites go to Blanc).
  playerLinkRule,
  // Optional: Blanc Player's page context menu (Open Link in Blanc).
  playerContextMenu: isPlayer() ? { openInBlanc: (url) => { void bringBlancForward(url); }, inspect: !app.isPackaged } : null,
  // Optional ambient-hint triggers (fill-hint.js owns all revalidation).
  onFillHintLoad: (tab) => fillHintScheduler?.notePageLoad(tab),
  onFillHintInPageNavigation: (tab) => fillHintScheduler?.noteInPageNavigation(tab),
  onFillHintNavigationStart: (tab) => fillHintScheduler?.clearTab(tab),
  broadcastTabs,
  scheduleBroadcastTabs,
  scheduleSampleTint,
  scheduleMenuRebuild,
  createTab,
  setActiveTab,
  closeTab,
  noteFocusedPane,
  syncFocusedPane,
  setGlanceTab,
  isFindTarget: (owner, tabId) => findTargetTabId(owner) === tabId,
  dispatchMouseGesture(owner, tab, action) {
    if (!owner || owner.closing || !isVisiblePaneId(owner, tab.id) || liveContents(tab) == null) return;
    const wc = liveContents(tab);
    switch (action) {
      case 'back': if (wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack(); break;
      case 'forward': if (wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward(); break;
      case 'reload': reloadOrRetry(wc); break;
      case 'newTab': {
        const url = tab.private ? PRIVATE_NEW_TAB_URL : newTabUrl();
        setActiveTab(createTab(url, { private: tab.private }), { focusContent: false, focusAddress: true });
        break;
      }
      case 'closeTab': closeTab(tab.id); break;
      case 'reopenTab': reopenClosedTab(); break;
      case 'previousTab': cycleTab(-1); break;
      case 'nextTab': cycleTab(1); break;
      case 'island': showOverlay('panel'); break;
      default: break;
    }
  },
  openInternalPage,
  currentChromeLayout,
  currentTabBounds,
  hideOverlay,
  hasLiveWindow,
  reclaimAddressBarFocus,
  shouldReclaimAddressBarFocus,
  installChromeShortcuts,
  watchCursorFor,
  isUtilityUrl,
  handOffToOs,
  setTabFavicon,
  registerPopupCaptureSurface(wc) {
    popupCaptures.set(wc.id, { record: createCaptureRecord(), wc });
    const drop = () => { popupCaptures.delete(wc.id); scheduleCaptureBroadcast(null); };
    const wipe = () => {
      const popup = popupCaptures.get(wc.id);
      if (popup) { clearCaptureRecord(popup.record); scheduleCaptureBroadcast(null); }
    };
    wc.once('destroyed', drop);
    wc.on('render-process-gone', wipe);
    wc.on('did-navigate', wipe);
  },
  clearTabCaptureState(tab) {
    if (tab.captureRecord) clearCaptureState({ kind: 'tab', tab, record: tab.captureRecord });
  },
  recordRendererCrash: (surface, details) => diagnostics.recordRendererCrash(surface, details),
  sanitizeCertificate,
  certificateErrorQuery,
  certificateExceptions,
  certificateObserver,
  isStartupGateActive: (tab) => startupNavigationGateActive || profileNavigationGates.active(tab),
  startupQueuedNavigations,
  navigationTrace,
  gateRefusals,
  onMainFrameCommit,
  noteWakeSuppressed,
  notePopupChild,
});

function createTab(url = newTabUrl(), { private: isPrivate = false, groupId = null, view = null, pinned = false, muted = false, restoreHistory = null, openerTabId = null, openedInBackground = false, asleep = false, title = null, favicon = null, customTitle = null, pinnedHomeUrl = null, lastViewedAt = null, adoptView = null, allowLocalFile = false, inheritsDocumentPolicy = false, httpReferrer = null, managedExtension = false } = {}) {
  if (/^chrome-extension:/i.test(url) && (isPrivate || !managedExtension)) return null;
  // Official builds load a granted local HTML file; a DRM build keeps a
  // granted local-file record as an inert placeholder (src/main/inert-local-file.js).
  const localPlan = localFileTabPlan(url, { drm: drmSupport.enabled, allowLocalFile });
  url = localPlan.url;
  const admittedLocalFile = localPlan.admitted;
  // An inert record never replays navigation history: nothing may load the file.
  if (localPlan.inertLocalFileUrl) restoreHistory = null;
  if (isForbiddenTopLevelUrl(url) && !admittedLocalFile) url = NEW_TAB_URL;
  if (isUtilityUrl(url)) {
    // Utility pages never become tabs regardless of caller (external
    // open-url handoff, future call sites). Session restore filters
    // first and never trips this. Callers tolerate null: setActiveTab
    // no-ops on unknown ids.
    showUtilityPage(url);
    return null;
  }
  // Creating any real tab dismisses the sheet (design §5) — including
  // BACKGROUND creation (cmd-click arrives as disposition 'background-tab'
  // and never calls setActiveTab, so setActiveTab's dismissal alone has a
  // hole). DEFAULT refocus: background creation activates nothing, so the
  // current active tab must take focus back or it strands in the detached
  // sheet; when foreground creation follows with setActiveTab, that call
  // immediately re-focuses the new tab — the transient refocus is harmless.
  // No-ops during session restore and window creation (sheet hidden).
  if (!isTabCreationBatched()) hideUtilitySheet();
  const id = crypto.randomUUID();
  const owner = currentRuntime();
  // An adopted view (window.open child, see the window-open handler) arrives
  // already constructed by Chromium with the opener relationship wired up;
  // everything else gets a fresh one.
  const adopted = !!view;
  // A Tier 0 reopen hands back the view parked at close: a live document that
  // predates this record. It is `adopting`, never `adopted` — there is no
  // opener relationship, so none of the window.open family rules apply.
  const adopting = !adopted && !!adoptView;
  if (adopting) view = adoptView;
  const suppliedPinnedHome = pinnedHomeFor(pinnedHomeUrl, {
    localFile: typeof pinnedHomeUrl === 'string' && pinnedHomeUrl.startsWith('file:'),
  });
  const pinnedHome = pinned
    ? (suppliedPinnedHome ?? pinnedHomeFor(url, { localFile: localPlan.localFile }))
    : null;
  // A page-opened tab keeps its mark for life (document-policy.js). Only the
  // live view Electron built for it, or the same view parked at close, may
  // show its page; any other construction would drop the opener's sandbox, so
  // the record is born inert instead.
  const marked = inheritsDocumentPolicy === true;
  const inert = marked && !adopted && !adopting;
  // Session restore builds every tab quiet: no view, renderer process, or
  // navigation — only the record the chrome draws. An adopted child is
  // already live and can never be born quiet. An inert tab stays quiet until
  // it is shown, and then loads only Blanc's explanation page (wakeTab).
  const bornQuiet = (asleep || inert) && !adopted && !adopting;
  if (!bornQuiet) view ??= createTabView({
    private: isPrivate,
    profileId: owner.profileId,
  });

  const tab = {
    id,
    runtimeId: owner.id,
    profileId: owner.profileId,
    view: bornQuiet ? null : view,
    title: typeof title === 'string' && title ? title : mainI18n.t('tab.untitled'),
    // F46: the person's own name for this tab, or null for the page title.
    // `title` stays the page's own; restore paths hand in file contents, so
    // the name is normalized here too.
    customTitle: normalizeTabName(customTitle),
    pinnedHomeUrl: pinnedHome,
    url,
    // Main-process grant, never copied from an IPC option. Cleared when the
    // document leaves this local file; only an OS handoff can originate it.
    localFile: localPlan.localFile,
    // The file the grant names (main-only), so Blanc's own placeholder for that
    // same file keeps the grant across commits (inert-local-file.js).
    localFileUrl: localPlan.localFileUrl,
    // DRM builds: the saved file URL this tab keeps as a record while it shows
    // the inert placeholder. Null otherwise.
    inertLocalFileUrl: localPlan.inertLocalFileUrl,
    inertLocalFileTitle: localPlan.inertLocalFileUrl && typeof title === 'string' ? title : null,
    // Main-owned tool lifetime survives its temporary error URL during uBO reload.
    managedExtension: managedExtension === true && !isPrivate,
    // Never from tabs:create IPC. Sticky: no navigation or move clears it.
    inheritsDocumentPolicy: marked,
    // Never shows its own page again; see wakeTab.
    inert,
    isLoading: false,
    canGoBack: false,
    canGoForward: false,
    favicon: validFavicon(favicon),
    faviconSource: validFavicon(favicon),
    faviconEpoch: 0,
    bookmarked: false,
    blockedCount: 0,
    private: isPrivate,
    pinned,
    muted,
    backgroundAutoplayMuted: false,
    audible: false,
    groupId: groupId && rt().groups.some((g) => g.id === groupId) ? groupId : null,
    // Strip tint ("faux header"): the page's top-edge color, so the chrome
    // strip can paint itself as a continuation of the site's own header.
    pageBg: null, // sampled from rendered pixels — authoritative
    themeColor: null, // the page's <meta name="theme-color"> — fallback
    // Set by did-navigate from the response code; gates BOTH addVisit
    // there and updateTitle below, so a URL recorded during an earlier
    // valid visit can't have its title silently rewritten to reflect a
    // later dead reload (page-title-updated has no response code of its
    // own to check). Starts true — the split-second before a tab's first
    // real navigation shouldn't behave differently from before this flag
    // existed.
    historyEligible: true,
    // Monotonic main-frame navigation generation used to reject stale async
    // quiet-tab probes and snapshot work after a page swap.
    navEpoch: 0,
    // In-memory only: bounded details for the rejected top-level TLS load.
    certificateError: null,
    // In-memory only (certificate spec §4.5): the request allowed past a
    // local certificate warning, the committed document it produced, and the
    // per-history-entry marks that let Back/Forward keep the warning.
    pendingCertificateException: null,
    documentCertificateException: null,
    certificateEntryMarks: emptyEntryMarks(),
    // --- Quiet Tabs (spec §3). None of these are serialized except `asleep`;
    // serializeTabs is an explicit allowlist precisely so they cannot leak. ---
    asleep: bornQuiet,        // renderer discarded; tab.view is null
    sleeping: false,          // teardown in progress
    waking: false,            // a wake generation is open
    wakeGeneration: 0,        // monotonic, never reset
    lastActiveAt: null,       // ms epoch; null until first stamp
    // Tab Archive (F52): wall-clock time the tab was last seen. Saved in
    // session meta and never re-stamped by a clock jump, unlike lastActiveAt.
    lastViewedAt: Number.isFinite(lastViewedAt) ? lastViewedAt : Date.now(),
    // Split View (F53): the split this tab belongs to, or null.
    splitId: null,
    adopted,                  // an adopted window.open child is never quietable
    openerTabId,              // family-awareness for sleepCandidates
    // A Cmd/Ctrl+click or middle-click child: page-opened, yet never holds a
    // space switch (space-switch-guard.js). Never serialized or persisted.
    openedInBackground,
    usedMedia: false,         // 'media-started-playing'; cleared ONLY on main-frame nav
    // --- Capture indicator (spec §3). Projection + record; never serialized
    // beyond the explicit `capture` allowlist entry, never persisted. ---
    capture: { audio: false, video: false },
    capturing: false,         // projection mirror for the pure sleep policy
    captureRecord: null,      // created by the grant observer only
    // Fail-safe false: a tab with no committed main frame is not quietable.
    // Deliberately NOT historyEligible, which is false for every private tab.
    restorableCommit: false,
    deepScrolled: false,      // probe result: scrollY > 3 * innerHeight
    httpEntryCount: 0,        // http(s) entries in navigationHistory
  };
  tabs.set(id, tab);
  refreshSiteMute(tab, url); // a muted site's new tab starts muted (Mute Site)
  // A background-created tab (cmd-click, session restore, window.open child)
  // never passes through setActiveTab, so it would otherwise never be stamped.
  // A foreground creation overwrites this the moment it is deactivated.
  tab.lastActiveAt = Date.now();
  rt().tabOrder.push(id);
  windowRuntimes.attachTab(owner, id);

  // A quiet-born tab has no webContents until wakeTab builds one. Everything
  // below this point dereferences the view, so return before wiring/navigation.
  if (bornQuiet) {
    if (!isTabCreationBatched()) scheduleMenuRebuild();
    return id;
  }

  const wc = view.webContents;
  tabIdByWebContentsId.set(wc.id, id);
  blockingProviders?.refresh();
  // Adoption: the caller (reopenEntry) already removed the held firewall's
  // recorded listeners; wireTabView below re-installs the tab set.
  wireTabView(tab, view, { owner, adopted });
  rootManagedExtensionView(tab);
  watchUblockPopupOutsideContents(tab);
  if (openerTabId) noteUblockCreatedTarget(liveContents(tabs.get(openerTabId))?.id, wc.id, url);

  if (adopting) {
    // The document predates this record (§3.3): re-attach chrome's listener
    // set, wake the audio path (wireTabView only ever mutes), and resync
    // what the island paints. Favicon stays the park-time value — Electron
    // has favicon events but no getter.
    wc.setAudioMuted(effectiveTabMuted(tab));
    view.setVisible(true);
    tab.url = wc.getURL() || tab.url;
    // The default or this site's zoom may have changed while it was parked.
    tabZoom.refresh(tab, wc);
    // An inert local-file record keeps its saved title, not the placeholder's.
    tab.title = recordTitle(tab, wc.getTitle() || tab.title);
    // Every other re-derivation of this flag hangs off a navigation event, and
    // an adoption performs none — leaving the heart drawn empty on a favorited
    // page, where a click would delete the favorite instead of adding it.
    tab.bookmarked = bookmarks.isBookmarked(tab.url);
    tab.canGoBack = wc.navigationHistory.canGoBack();
    tab.canGoForward = wc.navigationHistory.canGoForward();
  }
  // Load failures surface via the did-fail-load handler above; the
  // rejected promise here is the same event and must not crash main.
  // Adopted window.open children are loaded by Chromium itself as part of
  // the window-open dance — a competing loadURL here would cancel it. An
  // adopting Tier 0 reopen already has its document; navigating would throw
  // away exactly the live state the hold existed to keep.
  if (!adopted && !adopting) {
    // navigationHistory.restore() performs its own navigation and must be
    // the tab's first — used by duplicateTab below instead of a plain
    // loadURL when the source tab has real back/forward history to clone.
    if (restoreHistory) wc.navigationHistory.restore(restoreHistory).catch(() => {});
    else queueTabNavigation(wc, {
      startImmediately: true,
      isCurrent: () => tabs.get(id) === tab && liveContents(tab) === wc,
      run: contents => contents.loadURL(url, httpReferrer ? { httpReferrer } : {}),
    });
  }
  if (!isTabCreationBatched()) scheduleMenuRebuild();
  return id;
}

// Play the Sunrise when Blanc opens (#1179): the launch window starts with the
// process, so a Start Page opened long after launch never plays it. Only a
// page's first data request may take it (launchSunriseAsked), so a later
// refresh of the same page can't spend it without playing.
const launchSunrise = createLaunchSunrise({ startedAt: Date.now() });
const launchSunriseAsked = new Set();

// Electron can leave a detached document reporting visible. Send a narrow
// start-page signal alongside the native view change so its clock can stop.
function startPageViewVisible(tab) {
  if (!tab || !liveContents(tab)) return false;
  const owner = windowRuntimes.runtimeForTab(tab.id);
  return !!owner?.window && !owner.window.isDestroyed()
    && owner.window.isVisible() && !owner.window.isMinimized()
    && (owner.activeTabId === tab.id || owner.glanceTabId === tab.id || visibleSplitTabIds(owner).includes(tab.id))
    && tab.view?.getVisible() === true;
}

function sendWindowStartPageVisibility(runtime) {
  for (const tab of tabs.values()) {
    if (tab.runtimeId === runtime.id && tab.url?.startsWith('blanc://newtab')) {
      liveContents(tab)?.send('pages:start:visibility', startPageViewVisible(tab));
    }
  }
}

function setTabViewVisible(tab, visible) {
  const shown = presentationView(tab);
  tab.view.setVisible(visible && shown === tab.view);
  if (shown !== tab.view) shown.setVisible(visible);
  if (visible) readerMode.probe(tab);
  if (tab.url?.startsWith('blanc://newtab')) {
    liveContents(tab)?.send('pages:start:visibility', startPageViewVisible(tab));
  }
}

// Attach or re-raise a tab view in the current window (tab-view-lifecycle.js).
/**
 * After a tab view is attached, raise what must stay above every page, in
 * order: the utility sheet, the floating Island views, the fill capsule, the
 * overlay and the permission prompt.
 */
function restackAboveTabViews() {
  restackGlanceCard();
  const sheet = rt().utilitySheetUrl ? liveUtilitySheet() : null;
  if (sheet) rt().window.contentView.addChildView(sheet.view);
  restackIslandFloatViews(); // above the pages and the sheet
  restackFillStatusView(); // below the overlay and permission prompt
  if (rt().overlayMode && rt().overlayView) rt().window.contentView.addChildView(rt().overlayView);
  restackPermissionView();
}

function attachTabViewToWindow(tab) {
  if (readerMode.active(tab)) attachTabView(rt().window, tab.view, { createView: () => new View() });
  attachTabView(rt().window, presentationView(tab), { createView: () => new View() });
}

// Native Aura focus restoration can run after a tool navigation, including a
// uBO restore that reloads its background and dashboard. Keep those hidden
// guests rooted on Windows/Linux for their whole lifetime, not just close().
// This does not retain renderers beyond normal Quiet Tabs/closed-tab policy.
const managedExtensionRoots = new WeakMap();
function rootManagedExtensionView(tab) {
  const wc = liveContents(tab);
  const owner = rt();
  if (process.platform === 'darwin' || isQuitting || owner.closing || !hasLiveWindow()
      || !wc || !tab.managedExtension || tab.private || tabs.get(tab.id) !== tab
      || windowRuntimes.runtimeForTab(tab.id) !== owner) return false;
  const view = tab.view;
  let root = managedExtensionRoots.get(view);
  if (!root) {
    root = { window: owner.window };
    managedExtensionRoots.set(view, root);
    // Independent of tab listeners: quiet/held teardown deliberately unwires
    // those before destroying the contents. Remove after the native stack ends.
    wc.once('destroyed', () => setImmediate(() => {
      const window = root.window;
      if (!window.isDestroyed() && !liveViewContents(view)
          && window.contentView.children.includes(view)) window.contentView.removeChildView(view);
      managedExtensionRoots.delete(view);
    }));
  } else root.window = owner.window;
  if (owner.activeTabId !== tab.id && owner.glanceTabId !== tab.id) setTabViewVisible(tab, false);
  if (!owner.window.contentView.children.includes(view)) owner.window.contentView.addChildView(view);
  return true;
}

// Release native focus while the guest still belongs to the live window.
// Avoid restoring focus against a detached Aura hierarchy during native
// WebContents destruction (Windows/Linux).
function detachTabView(tab, { retainManagedRoot = false } = {}) {
  const wc = liveContents(tab);
  if (!wc || tabs.get(tab.id) !== tab || windowRuntimes.runtimeForTab(tab.id) !== rt() ||
      !hasLiveWindow()) return false;
  if (wc.isFocused()) rt().window.webContents.focus();
  setTabViewVisible(tab, false);
  if (retainManagedRoot && rootManagedExtensionView(tab)) return true;
  // Linux keeps the hidden view window-owned (tab-view-lifecycle.js).
  const shown = presentationView(tab);
  if (shown !== tab.view) releaseTabView(rt().window, shown);
  releaseTabView(rt().window, tab.view);
  return true;
}

// Aura restores focus while destroying WebContents. Keep its hidden native
// hierarchy rooted until that destruction finishes, including a background
// guest that was previously detached. The destroyed callback removes only
// this retired view from the same still-live window.
function prepareTabViewForClose(tab) {
  const wc = liveContents(tab);
  const owner = rt();
  const view = tab?.view;
  if (!view || tabs.get(tab.id) !== tab || windowRuntimes.runtimeForTab(tab.id) !== owner || !hasLiveWindow()) return false;
  const window = owner.window;
  const removeRetiredView = () => {
    if (owner.window !== window || window.isDestroyed() || liveViewContents(view) ||
        !window.contentView.children.includes(view)) return;
    window.contentView.removeChildView(view);
  };
  // External destruction can reach closeTab from inside a native destructor.
  // Leave its empty view rooted until that stack has returned as well.
  if (!wc) { setImmediate(removeRetiredView); return true; }
  if (process.platform === 'darwin' || isQuitting || owner.closing || !hasLiveWindow()) return detachTabView(tab);
  unwireTabView(wc);
  wc.setWindowOpenHandler(() => ({ action: 'deny' }));
  wc.on('before-input-event', (event, input) => {
    if (matchBrowserShortcut(input)) event.preventDefault();
  });
  if (wc.isFocused()) window.webContents.focus();
  setTabViewVisible(tab, false);
  if (!window.contentView.children.includes(view)) window.contentView.addChildView(view);
  wc.once('destroyed', () => setImmediate(removeRetiredView));
  return true;
}

// The blank tab that takes over when a window's last tab closes. Like
// Cmd/Ctrl+T, it opens with the address field focused, so the keyboard isn't
// left on an empty page.
function openReplacementTab() {
  setActiveTab(createTab(), { focusContent: false, focusAddress: true });
}

function setActiveTab(id, {
  focusContent = true,
  focusAddress = false,
  dismissUtilitySheet = true,
  keepSpacesEditor = false,
  keepGlance = false,
} = {}) {
  const next = tabs.get(id);
  if (!next || next.sleeping || windowRuntimes.runtimeForTab(id) !== rt()) return;
  // The wake's synchronous prefix creates its view before returning. This is
  // deliberately before every guard below, including the no-window path.
  if (next.asleep) wakeTab(id).catch(() => {});
  // A script-closed adopted tab prunes itself via its 'destroyed' handler,
  // but a deferred activation (the window-open setImmediate) can race the
  // event — never attach or focus a dead webContents.
  if (!liveContents(next)) return;

  // A tab whose media first started while hidden stays silent until the user
  // actually reveals it. This guard is separate from the persistent user mute.
  if (revealTabAudio(next)) liveContents(next)?.setAudioMuted(effectiveTabMuted(next));

  // Re-selecting the active tab is a no-op.
  if (id === rt().activeTabId) return;
  // A real tab switch is a surface transition: without this, switching away
  // and back during a broker await would restore every current-state
  // predicate and let the fill proceed on a tab the user left.
  bumpSurfaceGeneration();
  bumpGlanceRequestEpoch();
  const nextSplit = rt().resident ? null : splitForTab(rt().splits, id);
  const shownBefore = new Set(visibleSplitTabIds(rt()));

  // Tab switches dismiss the sheet; the switched-to tab takes focus via
  // the existing flow below.
  if (dismissUtilitySheet) hideUtilitySheet({ refocusContent: false });

  rt().lastActiveByCluster.set(clusterKeyForTab(next), id);
  rt().activationHistory = recordActivation(rt().activationHistory, id);

  // No window to attach to (quitting, or macOS with all windows closed):
  // just track the selection so window recreation attaches the right tab.
  // The menu bar persists on macOS even with no windows open, so it still
  // needs to reflect the new activeTabId.
  if (!hasLiveWindow()) {
    rt().activeTabId = id;
    scheduleMenuRebuild();
    return;
  }

  // Find state is per-tab; a stale capsule over a different page misleads.
  // The shield popover describes one tab's site — same rule. The Spaces menu
  // describes this window, but a switch away from it is a fresh context too.
  if (['find', 'shield', 'capture', 'spaces', 'group-menu'].includes(rt().overlayMode)
    && !(keepSpacesEditor && rt().overlayMode === 'spaces')) {
    hideOverlay({ refocusContent: false });
  }

  const prevId = rt().activeTabId;
  if (prevId !== id) rt().pageTintController?.pause();
  const prev = prevId ? tabs.get(prevId) : null;
  // A Glance belongs to the page it was opened over: switching to any other
  // tab ends it, and choosing the Glance tab itself (an Island dot, ⌘1–9, the
  // ⌘L list) opens that page as the tab, like Open as tab. Interacting inside
  // the Glance page never reaches here: its focus handler doesn't activate.
  // Over a split (#1441) it floats over every pane, so focus moving between
  // the panes of the split it was opened over keeps it, as does the split's
  // own survivor taking over when a pane closes or leaves (keepGlance).
  const withinShownSplit = shownBefore.has(prevId) && shownBefore.has(id);
  if (rt().glanceTabId && !((keepGlance || withinShownSplit) && id !== rt().glanceTabId)) {
    closeGlance({ focusContent: false });
  }
  if (prev) {
    // Quiet Tabs: the tab is leaving the foreground — this is the ONLY moment
    // that defines "idle since" (spec §4.3). Stamp before a potential detach
    // error so the tab cannot be left eligible without an idle timestamp.
    prev.lastActiveAt = Date.now();
    prev.lastViewedAt = prev.lastActiveAt;
  }
  cancelAddressBarFocusReclaim();
  // A split's panes stay attached while focus moves inside it (F53). Leaving
  // a split hides every pane the next tab doesn't share.
  const keepShown = new Set(nextSplit?.tabIds ?? []);
  if (liveContents(prev) && prev.id !== rt().glanceTabId && !keepShown.has(prev.id)) {
    // Explicit hiding also stops a detached document's foreground timers.
    detachTabView(prev, { retainManagedRoot: true });
  }
  for (const paneId of shownBefore) {
    const pane = tabs.get(paneId);
    if (paneId === prev?.id || paneId === id || keepShown.has(paneId) || !liveContents(pane)) continue;
    pane.lastActiveAt = Date.now();
    pane.lastViewedAt = pane.lastActiveAt;
    detachTabView(pane, { retainManagedRoot: true });
  }
  if (nextSplit) nextSplit.focusedIndex = nextSplit.tabIds.indexOf(id);

  rt().activeTabId = id;
  if(next.sharedTabId||prev?.sharedTabId)applySharedSpaceChanges(rt()).catch(error=>console.warn('[shared-spaces] switch:',error.message));
  resetFocusedPane();
  fillHintScheduler?.noteActivated(next);
  if (prevId && prevId !== id) rt().tabsWantingAddressBarFocus.delete(prevId);
  const shouldFocusAddress = focusAddress && !focusContent;
  if (shouldFocusAddress) {
    rt().tabsWantingAddressBarFocus.add(id);
  } else {
    rt().tabsWantingAddressBarFocus.delete(id);
    setTabViewVisible(next, true);
  }
  if (shouldFocusAddress) setTabViewVisible(next, false);
  attachTabViewToWindow(next);
  rootManagedExtensionView(next);
  const glanceTab = activeGlanceTab();
  if (glanceTab?.view) {
    setTabViewVisible(glanceTab, true);
    attachTabViewToWindow(glanceTab);
  }
  for (const paneId of nextSplit?.tabIds ?? []) {
    const pane = tabs.get(paneId);
    if (!pane || paneId === id) continue;
    if (pane.asleep) wakeTab(paneId).catch(() => {});
    if (!liveContents(pane)) continue;
    setTabViewVisible(pane, true);
    attachTabViewToWindow(pane);
  }
  // The freshly attached tab view must not stack above an open overlay —
  // nor above the sheet (defensive: §5 means they shouldn't coexist here,
  // but a race must never paint a tab over either floating layer).
  restackAboveTabViews();
  resizeActiveView();
  // Focusing the tab's WebContentsView gives it OS keyboard focus. For a
  // blank new tab we instead want the chrome's address bar, and OS focus
  // can be claimed asynchronously by the attached child view, so blank-tab
  // activation keeps reclaiming focus until the user navigates or switches.
  if (focusContent) presentationContents(next)?.focus();
  // Background tabs can't be pixel-sampled; catch up when they surface.
  scheduleSampleTint(next);
  broadcastTabs();
  scheduleMenuRebuild();
  if (shouldFocusAddress) {
    const view = next.view;
    const generation = rt().addressFocusGeneration;
    reclaimAddressBarFocus(id);
    setImmediate(() => {
      if (generation !== rt().addressFocusGeneration || next.view !== view ||
          rt().activeTabId !== id || tabs.get(id) !== next || windowRuntimes.runtimeForTab(id) !== rt() ||
          !hasLiveWindow() || rt().closing || !liveContents(next)) return;
      setTabViewVisible(next, true);
      reclaimAddressBarFocus(id);
    });
  }
}

/** Glance from the tab menu or the ⌘L row's button. Any other tab floats
 * over the visible split (#1441); a pane of a two-pane split instead leaves
 * the split and floats over the remaining tab. With no split showing it is
 * setGlanceTab. */
async function openTabMenuGlance(id) {
  const runtime = rt();
  const split = visibleSplitOf(runtime);
  if (split?.tabIds.includes(id)) {
    const tab = tabs.get(id);
    // Validate before changing the split. A larger split would still be
    // showing with this pane in it, so its panes can't go to Glance.
    if (split.tabIds.length !== 2
      || !tab || tab.sleeping || tab.asleep || !liveContents(tab)
      || windowRuntimes.runtimeForTab(id) !== runtime) return false;
    // Removing the active pane must hand the window to its survivor. Do not
    // dissolve the split while that handoff would be refused by setActiveTab
    // (notably during Quiet Tabs teardown or before a wake has live contents).
    const survivor = tabs.get(split.tabIds.find((tabId) => tabId !== id));
    if (!hasLiveWindow() || !survivor || survivor.sleeping || survivor.asleep
      || !liveContents(survivor) || windowRuntimes.runtimeForTab(survivor.id) !== runtime) return false;
    if (!removeTabFromSplit(id)) return false;
  }
  return setGlanceTab(id);
}

async function setGlanceTab(id) {
  let tab = tabs.get(id);
  // A tab mid-sleep-teardown (`sleeping`) still reads back live contents, but
  // its renderer is already being discarded — attaching it would paint a dead
  // pane. Refuse; the picker reports the failure and a retry finds it asleep
  // and takes the wake path. Glance floats over the main page or over the
  // whole visible split (#1441), so it never shows a page already on screen.
  if (
    !hasLiveWindow() || !tab || id === rt().activeTabId || tab.sleeping ||
    visibleSplitTabIds().includes(id) || windowRuntimes.runtimeForTab(id) !== rt()
  ) return false;

  const requestEpoch = rt().glanceRequestEpoch ?? 0;
  if (tab.asleep && !(await wakeTab(id))) return false;
  if ((rt().glanceRequestEpoch ?? 0) !== requestEpoch) {
    // The person dismissed the surface they chose from, switched tabs, or
    // closed Glance while the tab was waking: a late attach would pop a pane
    // open under their next action. Say so only if the tab did not end up in
    // Glance meanwhile (a second, current choice may have attached it while
    // this first wake was still loading).
    if (hasLiveWindow() && rt().glanceTabId !== id) {
      stripSurfaces(rt()).send('chrome:glance-status', mainI18n.t('glance.status.cancelled'));
    }
    return false;
  }
  // Wake is asynchronous. Re-resolve every ownership/liveness condition so a
  // tab closed, moved, or superseded while loading can never be attached.
  tab = tabs.get(id);
  if (
    !hasLiveWindow() || !tab || id === rt().activeTabId || tab.sleeping ||
    visibleSplitTabIds().includes(id) || windowRuntimes.runtimeForTab(id) !== rt()
  ) return false;
  if (!liveContents(tab) || !tab.view) return false;

  // A reference pane is revealed: lift the hidden-start guard the way
  // setActiveTab does, so media the user started while this tab was hidden
  // becomes audible now that it is on screen.
  if (revealTabAudio(tab)) liveContents(tab)?.setAudioMuted(effectiveTabMuted(tab));

  hideUtilitySheet({ refocusContent: false });
  const previous = activeGlanceTab();
  if (previous?.view && previous.id !== id) {
    detachTabView(previous, { retainManagedRoot: true });
    previous.lastActiveAt = Date.now();
    previous.lastViewedAt = previous.lastActiveAt;
  }
  if (previous && findTargetTabId(rt()) === previous.id) hideOverlay({ refocusContent: false });

  bumpSurfaceGeneration();
  rt().glanceTabId = id;
  rt().glanceCardGeneration = (rt().glanceCardGeneration ?? 0) + 1;
  ensureGlanceCardView(rt());
  if (previous) roundGlancePage(previous, false);
  if (previous && rt().focusedPaneTabId === previous.id) resetFocusedPane();
  // Held back until the card has drawn (a window's first Glance).
  setTabViewVisible(tab, rt().glanceCardDrawn === true);
  attachTabViewToWindow(tab);
  // On Linux an inactive tab view stays attached and can already hold focus,
  // so it arrives focused with no focus event: record what holds focus now.
  syncFocusedPane(rt());
  fillHintScheduler?.noteActivated(tab);
  // Floating trusted surfaces must stay above both page panes.
  restackAboveTabViews();
  resizeActiveView();
  broadcastTabs();
  scheduleMenuRebuild();
  stripSurfaces(rt()).send('chrome:glance-status', mainI18n.t('glance.status.opened', { title: displayTitle(tab) || mainI18n.t('tab.untitledShort') }));
  return true;
}

/** Every way a Glance ends comes through here, closeGlance and the paths
 * that close or move one of its two pages alike: a save of where the card was
 * left is written now (a quit inside the debounce would lose it), messages
 * still in flight from the card are refused, and its view goes at once,
 * because a view takes every click inside it. */
function endGlance(runtime = rt()) {
  glanceCards.flush();
  runtime.glanceTabId = null;
  runtime.glanceCardGeneration = (runtime.glanceCardGeneration ?? 0) + 1;
  liveGlanceCardView(runtime)?.setVisible(false);
}

/** announce: false when the caller says what happened instead (Open as
 * tab, Keep as split), so a screen reader hears one message, not a close
 * first. */
function closeGlance({ focusContent = true, announce = true } = {}) {
  const tab = activeGlanceTab();
  if (!rt().glanceTabId) return false;
  if (findTargetTabId(rt()) === rt().glanceTabId) hideOverlay({ refocusContent: false });
  bumpSurfaceGeneration();
  bumpGlanceRequestEpoch();
  endGlance();
  roundGlancePage(tab, false);
  resetFocusedPane();
  // ⌘⇧G or View → Close Glance while the Change picker is up: the picker is
  // about a pane that no longer exists, so it goes with it. glanceTabId is
  // already null, so the restore trigger falls through to page content and
  // never aims at the vanished Change control.
  if (rt().overlayMode === 'glance') hideOverlay({ refocusContent: false, reason: 'cancel' });
  if (tab?.view && hasLiveWindow()) {
    detachTabView(tab, { retainManagedRoot: true });
    tab.lastActiveAt = Date.now();
    tab.lastViewedAt = tab.lastActiveAt;
  }
  resizeActiveView();
  broadcastTabs();
  scheduleMenuRebuild();
  if (announce && hasLiveWindow()) stripSurfaces(rt()).send('chrome:glance-status', mainI18n.t('glance.status.closed'));
  if (focusContent) presentationContents(tabs.get(rt().activeTabId))?.focus();
  return true;
}

/** Open as tab: the Glance ends and its page becomes the current tab, full
 * window; the page it floated over stays open as an ordinary tab. */
function openGlanceAsTab() {
  const glance = activeGlanceTab();
  const id = glance?.id;
  if (!id) return false;
  const title = displayTitle(glance) || mainI18n.t('tab.untitledShort');
  closeGlance({ focusContent: false, announce: false });
  setActiveTab(id, { focusContent: true });
  const opened = rt().activeTabId === id;
  if (opened && hasLiveWindow()) {
    stripSurfaces(rt()).send('chrome:glance-status', mainI18n.t('glance.status.openedAsTab', { title }));
  }
  return opened;
}

/** Open Link in Glance, from the page context menu: the link becomes the
 * reference, in the opener's profile, private flag and group. Same guards
 * as Open Link in New Tab. */
function openLinkInGlance(opener, url) {
  return openLinkInGlanceWith(opener, url, { handOffToOs, isForbiddenTopLevelUrl, createTab, setGlanceTab });
}

function openGlancePicker(query = '') {
  if (!hasLiveWindow()) return false;
  rt().window.focus();
  // With a Glance open, the Change picker hangs from the card header's Change
  // control. With a single tab the picker still opens, to say what to do.
  const purpose = activeGlanceTab() ? 'change' : 'open';
  // /glance <text>: the picker opens already filtered to the text.
  showOverlay('glance', { purpose, prefill: query || undefined });
  return true;
}

function toggleGlance() {
  return activeGlanceTab() ? closeGlance() : openGlancePicker();
}

/** A split divider moved (drag or keyboard): save the new layout; the
 *  session write is debounced so a drag is one save. */
function resizeSplitAt(splitId, index, axis, point) {
  const split = visibleSplitOf();
  if (!split || split.id !== splitId || !point) return null;
  const layout = currentChromeLayout();
  const next = layoutForDivider(layout.pageBounds, split.layout, split.tabIds.length,
    { index: Number(index), axis }, { x: Number(point.x), y: Number(point.y) }, { paneMinWidth: rt().splitPaneMinWidth });
  if (!next) return null;
  split.layout = next;
  resizeActiveView();
  scheduleSplitPersist();
  return next;
}

function resetSplitLayout(splitId) {
  const split = visibleSplitOf();
  if (!split || split.id !== splitId) return false;
  split.layout = defaultSplitLayout(split.tabIds.length);
  resizeActiveView();
  scheduleSplitPersist();
  return true;
}

let splitPersistTimer = null;
function scheduleSplitPersist() {
  clearTimeout(splitPersistTimer);
  splitPersistTimer = setTimeout(() => { splitPersistTimer = null; persistSession(); }, 250);
}

/** The pane header's menu button: the tab's own menu, at the button. */
function openSplitPaneMenu(tabId, point) {
  const tab = tabs.get(tabId);
  if (!tab || !hasLiveWindow() || !visibleSplitTabIds().includes(tabId)) return;
  const ctx = tabContextData(tab, rt());
  if (!ctx) return;
  const template = buildTabContextMenu({ ...ctx, surface: 'row', t: mainI18n.t });
  const menu = Menu.buildFromTemplate(tabMenuTemplate(template, { tab: ctx.tab, actions: menuContextActions(rt()) }));
  try {
    menu.popup({ window: rt().window, x: Math.round(Number(point?.x) || 0), y: Math.round(Number(point?.y) || 0) });
  } catch { /* window died mid-popup */ }
}

/** Forget the card's remembered frame: the next layout uses the first-open
 * frame. */
function resetGlanceCardFrame() {
  glanceCards.flush();
  settings.setGlanceFrame(null);
  if (activeGlanceTab()) resizeActiveView();
  return activeGlanceTab() ? glanceCardFrame() : null;
}

function activateTabFromRail(id) {
  const tab = tabs.get(id);
  if (!tab) return false;
  // Rail rows target background tabs, so they are the common direct path to a
  // quiet tab. wakeTab's synchronous prefix makes liveContents safe below.
  if (tab.asleep) wakeTab(id).catch(() => {});
  const wc = liveContents(tab);
  if (!wc) return false;
  rt().railActivationSerial += 1;

  // One guarded main-process action owns the complete interaction so a
  // renderer cannot leave an old sheet/panel stacked over the selected tab.
  hideOverlay({ refocusContent: false });
  hideUtilitySheet({ refocusContent: false });

  if (id !== rt().activeTabId) {
    setActiveTab(id, { focusContent: true });
  } else {
    // setActiveTab deliberately no-ops for an already-active tab; the rail
    // contract still requires that click/keyboard activation focus content.
    rt().tabsWantingAddressBarFocus.delete(id);
    setTabViewVisible(tab, true);
    resizeActiveView();
    wc.focus();
  }
  return true;
}

// One list per window runtime, newest last. At most one entry holds a live
// view; a newer hold downgrades the incumbent rather than being refused
// (§2.1), and eviction destroys any view it pushes out (§5.4).
function pushClosedEntry(entry) {
  const owner = rt();
  const list = rt().closedEntries ??= [];
  if (entry.view) {
    for (const existing of list) if (existing.view) downgradeHeldEntry(existing);
  }
  list.push(entry);
  if(isSharedSpacesOffered()&&owner.profileId===DEFAULT_PROFILE_ID&&sync.sharedStatus().enabled) {
    const context=sharedSpaceRuntimeContext(owner),ctx=sync.sharedContext();
    for(const item of entry.kind==='tab'?[entry]:(entry.tabs??[])) {
      if(item.private||item.inheritsDocumentPolicy||documentPolicy.restoredEntryMarker(item)||!/^https?:/.test(item.url))continue;
      const deleted=context?.blob.tabs[item.sharedTabId]?.deleted;
      item.syncedId=item.syncedId??item.sharedTabId??require('node:crypto').randomUUID();
      item.sharedRemote=item.sharedRemoteClose===true&&deleted?.v===true&&deleted.by!==context?.deviceId;
      item.sharedFrom=item.sharedRemote?(require('./tabsync').getDeviceEntries(ctx)[deleted.by]?.name??syncedClosed.rebind(ctx.accountId).data.devices[deleted.by]?.name??deleted.by):null;
      syncedClosed.addOwnItem(ctx,{id:item.syncedId,url:item.url,title:item.title,closedAt:entry.closedAt,spaceId:context?.spaceId??null});
    }
  }
  entry.expiryTimer = setTimeout(bindWindowRuntime(owner, () => {
    const due = new Set(expireEntries(owner.closedEntries ?? [], { now: Date.now() }));
    if (due.has(entry.id)) forgetClosedEntry(entry.id);
  }), CLOSED_ENTRY_TTL_MS);
  while (list.length > MAX_CLOSED_ENTRIES) {
    const evicted = list.shift();
    disposeClosedEntry(evicted);
  }
  scheduleMenuRebuild();
}

/** Drop every resource owned by one undo entry. Forgetting during the live
 * grace window destroys the parked page rather than leaving it hidden. */
function disposeClosedEntry(entry) {
  if (!entry) return;
  clearTimeout(entry.expiryTimer);
  entry.expiryTimer = null;
  clearTimeout(entry.holdTimer);
  if (entry.view) downgradeHeldEntry(entry);
  else entry.holdTimer = null;
}

/** Remove one entry without reopening it. Renderer ids are proposals; main
 * re-resolves them against the focused window's own list. */
function forgetClosedEntry(entryId, { broadcast = true } = {}) {
  if(String(entryId).startsWith('shared:')) {const row=syncedClosed.hide(sync.sharedContext(),String(entryId).slice(7));if(row&&broadcast)broadcastTabs();return !!row;}
  const list = rt().closedEntries ?? [];
  const at = list.findIndex((entry) => entry.id === String(entryId));
  if (at === -1) return false;
  const [entry] = list.splice(at, 1);
  for(const item of [entry,...(entry.tabs??[])])if(item.syncedId||item.sharedTabId)syncedClosed.hide(sync.sharedContext(),item.syncedId??item.sharedTabId);
  disposeClosedEntry(entry);
  if (hasLiveWindow()) {
    scheduleMenuRebuild();
    if (broadcast) broadcastTabs();
  }
  return true;
}

function clearClosedEntries() {
  const list = rt().closedEntries ?? [];
  if (!list.length) return false;
  for (const entry of list) disposeClosedEntry(entry);
  list.length = 0;
  if (hasLiveWindow()) {
    scheduleMenuRebuild();
    broadcastTabs();
  }
  return true;
}

/** Restore a group whole: record at its recorded cluster index, members
 *  born quiet with their snapshots parked in sleepSnapshots (the session-
 *  restore pattern), only the active member woken (§2.4). It sits ABOVE the
 *  close/reopen pair on purpose: close-tab-shutdown.test.js lifts closeTab by
 *  slicing to the next `function reopenClosedTab()`, so nothing may be
 *  inserted between those two. */
function reopenGroupEntry(entry) {
  const runtime = rt();
  let group = runtime.groups.find((g) => sameGroupName(g.name, entry.group.name));
  if (!group) {
    group = groupRecord(entry.group);
    runtime.groups.splice(Math.min(entry.group.index, runtime.groups.length), 0, group);
  }
  const ids = entry.tabs.map((member) => {
    const id = createTab(member.url, {
      groupId: group.id, pinned: member.pinned, muted: member.muted,
      asleep: true, title: member.title, favicon: member.favicon, customTitle: member.customTitle,
      pinnedHomeUrl: member.pinnedHomeUrl,
      allowLocalFile: member.localFile === true,
      inheritsDocumentPolicy: member.inheritsDocumentPolicy === true,
    });
    // An inert local-file record never replays history (inert-local-file.js).
    if (id && member.snapshot && !isInertRecord(tabs.get(id))) {
      sleepSnapshots.set(id, {
        view: null,
        entries: member.snapshot.entries,
        index: member.snapshot.index,
        droppedPageState: member.snapshot.droppedPageState,
      });
    }
    return id;
  }).filter(Boolean);
  if (ids.length === 0) return;
  const items = itemsOf(tabLayoutList(runtime)).map((item) => item.id).filter((id) => id !== group.id);
  items.splice(Math.min(Math.max(entry.group.index, 0), items.length), 0, group.id);
  runtime.tabOrder = layoutItems(items, tabLayoutList(runtime));
  setActiveTab(ids[Math.min(entry.activeMemberIndex, ids.length - 1)]);
  broadcastTabs();
  scheduleMenuRebuild();
}

/** Restore a Close-Other-Tabs batch: members born quiet with their snapshots
 *  parked (the reopenGroupEntry pattern), each rejoining its recorded group
 *  only if that group still exists — no group is created. Placed ABOVE the
 *  close/reopen pair for the same source-slicing reason as reopenGroupEntry. */
function reopenBatchEntry(entry) {
  const ids = entry.tabs.map((member) => {
    const groupId = member.groupId && rt().groups.some((g) => g.id === member.groupId)
      ? member.groupId
      : null;
    const id = createTab(member.url, {
      groupId, pinned: member.pinned, muted: member.muted,
      asleep: true, title: member.title, favicon: member.favicon, customTitle: member.customTitle,
      pinnedHomeUrl: member.pinnedHomeUrl,
      allowLocalFile: member.localFile === true,
      inheritsDocumentPolicy: member.inheritsDocumentPolicy === true,
    });
    // An inert local-file record never replays history (inert-local-file.js).
    if (id && member.snapshot && !isInertRecord(tabs.get(id))) {
      sleepSnapshots.set(id, {
        view: null,
        entries: member.snapshot.entries,
        index: member.snapshot.index,
        droppedPageState: member.snapshot.droppedPageState,
      });
    }
    return id;
  });
  if (entry.splits) applyRestoredSplits(rt(), entry, ids);
  if (!ids.some(Boolean)) return;
  setActiveTab(ids.find(Boolean));
  broadcastTabs();
  scheduleMenuRebuild();
}

function closeTab(id) {
  const { record = true, selectReplacement = true } = arguments[1] ?? {};
  // First statement: any later early return must not strand recovery data.
  const sleepRecord = sleepSnapshots.get(id) ?? null;
  const retainedView = sleepRecord?.view ?? null;
  sleepSnapshots.delete(id);
  // A user close during a sleep teardown wins: do not rewire a tab going away.
  sleepTeardownInProgress = false;
  const tab = tabs.get(id);
  if (tab) fillHintScheduler?.clearTab(tab);
  if (!tab || windowRuntimes.runtimeForTab(id) !== rt()) return;
  readerMode.forget(tab);
  const wasActive = id === rt().activeTabId;
  const wasGlance = id === rt().glanceTabId;
  // Split View: closing a pane hands the window to the split's other pane.
  const splitSurvivors = (splitForTab(rt().splits, id)?.tabIds ?? []).filter((other) => other !== id);
  const wasSplitPane = visibleSplitTabIds(rt()).includes(id);
  // A find capsule searching this tab goes with it. Its focus counts as the
  // tab's: ⌘W pressed in the find bar on the reference hands focus to the
  // main page, like ⌘W pressed in the reference itself.
  const findBoundHere = findTargetTabId(rt()) === id;
  const findHeldFocus = findBoundHere && liveViewContents(rt().overlayView)?.isFocused() === true;
  if (findBoundHere) hideOverlay({ refocusContent: false });
  // Read before the view is prepared for close: detaching drops focus onto
  // the chrome strip, and the main page should take it instead.
  const referenceHeldFocus = wasGlance && (findHeldFocus || liveContents(tab)?.isFocused() === true);
  // Invalidate pending blank-tab focus before parking or native teardown.
  if (wasActive && !isQuitting && !rt().closing) cancelAddressBarFocusReclaim(rt(), { reveal: false });
  forgetTabWebContentsIds(id);

  // Capture the prompt condition BEFORE cancelling — cancellation erases the
  // evidence the tier check reads (§5.1b).
  const promptPending = permissionPendingTabIds().has(id);
  cancelPermissionPromptsForTab(id);

  const closedIndex = rt().tabOrder.indexOf(id);
  let parked = false;
  if (record && !isQuitting && !rt().closing) {
    // Snapshot: field-copy from the sleep record (its view is NOT ours to
    // take — the storage-bearing quiet path leaves a live view there, §2.1),
    // else shape one from the live navigation history.
    let snapshot = null;
    if (sleepRecord) {
      snapshot = { entries: sleepRecord.entries, index: sleepRecord.index, droppedPageState: sleepRecord.droppedPageState };
    } else {
      try {
        const nav = liveContents(tab)?.navigationHistory;
        if (nav) snapshot = trimSnapshot(nav.getAllEntries(), nav.getActiveIndex(), { private: !!tab.private });
      } catch {}
    }
    snapshot = sanitizeSnapshot(snapshot, { restorableCommit: tab.restorableCommit === true });

    const openerAlive = !!(tab.openerTabId && tabs.has(tab.openerTabId));
    let hasManagedChild = false;
    for (const other of tabs.values()) {
      if (other.openerTabId === id) { hasManagedChild = true; break; }
    }
    // Private tabs, blank newtabs, and unusable URLs refuse here — the single
    // recording gate, deliberately not duplicated at any call site.
    const tier = holdEligibility(tab, {
      hasSnapshot: !!snapshot,
      promptPending,
      openerAlive,
      hasManagedChild,
      popupChildCount: popupChildCounts.get(id) ?? 0,
    });
    if (tier !== 'refuse') {
      const groupName = rt().groups.find((g) => g.id === tab.groupId)?.name ?? null;
      const entry = buildTabEntry(tab, snapshot, { index: closedIndex, groupName }, Date.now());
      if (tier === 'hold') parked = parkTabView(tab, entry);
      pushClosedEntry(entry);
    }
  }

  if (tab.view) {
    if (!parked) prepareTabViewForClose(tab);
    else if (wasActive || wasGlance || wasSplitPane) detachTabView(tab);
  }
  if (wasGlance) { endGlance(); resetFocusedPane(); }

  rt().tabsWantingAddressBarFocus.delete(id);
  tabs.delete(id);
  if (tab.private && ![...tabs.values()].some(other => other.private && other.profileId === tab.profileId)) readerMode.forgetPrivate(tab.profileId);
  if(tab.sharedTabId)captureSharedSpaceEdits(rt());
  popupChildCounts.delete(id);
  windowRuntimes.detachTab(id);
  rt().tabOrder = rt().tabOrder.filter((tid) => tid !== id);
  rt().activationHistory = (rt().activationHistory ?? []).filter((tid) => tid !== id);
  pruneEmptyGroups();
  const wc = tab.view?.webContents ?? retainedView?.webContents;
  if (wc) lastMainFrameMethod.delete(wc.id);
  // A parked view is detached from the model but deliberately still alive:
  // parking replaces destruction, never the removeChildView above.
  if (wc && !wc.isDestroyed() && !parked) wc.close();

  if (wasActive) {
    // Electron destroys the active view during app shutdown. Do not select a
    // surviving quiet tab here: setActiveTab would wake it and construct a
    // fresh WebContentsView while the native window is being torn down.
    if (isQuitting || rt().closing) {
      rt().activeTabId = null;
      return;
    }
    // A caller sequencing several closes (group close) owns the selection
    // itself; picking a neighbour per close would flash through the members.
    if (!selectReplacement) { rt().activeTabId = null; return; }
    const survivingGlanceId = rt().glanceTabId && tabs.has(rt().glanceTabId)
      ? rt().glanceTabId
      : null;
    const splitSurvivor = splitSurvivors.find((other) => tabs.has(other));
    if (splitSurvivor) {
      // The split's other pane takes the window. A Glance floating over the
      // split (#1441) stays, over what remains of it.
      rt().activeTabId = null;
      pruneSplits(rt());
      setActiveTab(splitSurvivor, { keepGlance: true });
      if (!splitForTab(rt().splits, splitSurvivor) && hasLiveWindow()) {
        announceSplit(mainI18n.t('split.dissolved', { title: displayTitle(tabs.get(splitSurvivor)) || mainI18n.t('tab.untitledShort') }));
      }
      return;
    }
    if (survivingGlanceId) {
      // Closing the main page leaves the visible reference as the sole page.
      // Promote it and collapse Glance rather than silently choosing a third
      // background tab for the newly-empty primary pane.
      endGlance();
      rt().activeTabId = null;
      setActiveTab(survivingGlanceId);
      if (hasLiveWindow()) {
        const promoted = tabs.get(survivingGlanceId);
        stripSurfaces(rt()).send('chrome:glance-status', mainI18n.t('glance.status.mainClosed', {
          title: displayTitle(promoted) || mainI18n.t('tab.untitledShort'),
        }));
      }
      return;
    }
    // Return to the previously active tab (activation history, most recent
    // surviving first); the right-neighbor rule is the fallback once history
    // is exhausted — e.g. right after session restore, where only the
    // selected tab was ever activated.
    const mruId = previousSurvivor(rt().activationHistory,
      (tid) => tabs.has(tid) && windowRuntimes.runtimeForTab(tid) === rt());
    if (mruId) {
      setActiveTab(mruId);
    } else if (rt().tabOrder.length > 0) {
      // Prefer the tab that was to the right of the closed one.
      setActiveTab(rt().tabOrder[Math.min(closedIndex, rt().tabOrder.length - 1)]);
    } else if (hasLiveWindow()) {
      rt().activeTabId = null;
      // A mini window (#1138) is put away with its last tab, rather than
      // left holding a fresh blank one.
      if (rt().mini) rt().window.close();
      else openReplacementTab();
    } else {
      // Quitting or window already gone — don't spawn replacement tabs.
      rt().activeTabId = null;
    }
    if (hasLiveWindow()) return; // setActiveTab already broadcasts and schedules a menu rebuild
  }
  // Closing the underlying reference is also a layout transition. The normal
  // broadcast updates the header state, but only an explicit resize gives the
  // surviving main WebContentsView its full page bounds in the same turn.
  if (splitSurvivors.length && hasLiveWindow()) {
    pruneSplits(rt());
    resizeActiveView();
  }
  if (wasGlance && hasLiveWindow()) {
    resizeActiveView();
    // The reference held keyboard focus: hand it to the main page rather than
    // leaving it on the strip where the detached view dropped it.
    if (referenceHeldFocus) presentationContents(tabs.get(rt().activeTabId))?.focus();
    stripSurfaces(rt()).send('chrome:glance-status', mainI18n.t('glance.status.tabClosed'));
  }
  broadcastTabs();
  scheduleMenuRebuild();
}

function reopenClosedTab() {
  const entry = rt().closedEntries?.pop();
  if (entry) reopenEntry(entry);
}

/** Restore one consumed entry. Tier 0 adopts the parked view; a dead or
 *  unattachable view falls through to the snapshot (§3.2). */
/** Explicit-quiet eligibility for one tab: the sweep's full sleepCandidates
 * policy (pinned, audible, opener families, permission-pending, glance, …)
 * minus only the idle threshold, evaluated in the tab's own window runtime.
 * The menu's enabled bit and sleepTabNow share this single predicate so the
 * item can never render enabled for a tab the action would refuse. */
function explicitSleepEligible(tab, owner) {
  if (!tab || !owner) return false;
  return withWindowRuntime(owner, () => {
    const tabList = rt().tabOrder.map((id) => tabs.get(id)).filter(Boolean);
    return sleepCandidates(tabList, {
      activeTabId: rt().activeTabId,
      ignoreThreshold: true,
      snapshotCount: sleepSnapshots.size,
      maxSnapshots: MAX_SLEEP_SNAPSHOTS,
      permissionPendingTabIds: permissionPendingTabIds(),
      popupChildCounts,
      visibleTabIds: new Set([rt().glanceTabId, ...visibleSplitTabIds(rt())].filter(Boolean)),
    }).includes(tab.id);
  });
}

/** "Quiet This Tab Now" (internal sleep vocabulary per the Quiet Tabs naming
 * rule). sleepTab's own async revalidation remains the backstop. */
function sleepTabNow(id) {
  const tab = tabs.get(id);
  if (!tab || !explicitSleepEligible(tab, windowRuntimes.runtimeForTab(id))) return;
  sleepTab(id);
}

/** "Close Other Tabs" — closeGroup's batch discipline: capture everything
 * first, select the kept tab ONCE up front (so no close ever needs a
 * per-member replacement, which would cascade activation — and wake — through
 * doomed tabs; closeTab's own comment forbids that caller pattern), close
 * with record/selectReplacement off, then record ONE batch entry so a single
 * ⌘⇧T undoes the whole action instead of flooding the 25-entry history. */
/** Close Tabs Above / Below (tab menu additions spec §3): every unpinned
 * tab before or after `keepId` in the window's order, as one Recently closed
 * entry, keeping the selection on `keepId`. */
function closeTabsBeside(keepId, direction) {
  if (!tabs.has(keepId) || windowRuntimes.runtimeForTab(keepId) !== rt()) return;
  if (direction !== 'above' && direction !== 'below') return;
  const doomed = closableBeside({ tabOrder: [...rt().tabOrder], tabsById: tabs, keepId, direction });
  if (!doomed.length) return;
  const entry = buildBatchEntry(doomed.map(closedMemberRecord), Date.now());
  if (rt().activeTabId !== keepId) setActiveTab(keepId, { focusContent: false });
  for (const id of doomed) closeTab(id, { record: false, selectReplacement: false });
  if (entry.tabs.length > 0) pushClosedEntry(entry);
  broadcastTabs();
  scheduleMenuRebuild();
}

// #1505: a plain new-tab request (⌘T, ⌘⇧N, the Island's New Tab buttons,
// /new, /private) switches to an unused New Tab page already in this window,
// which is also the current Space, instead of stacking another. Only Blanc's
// own page counts, so a custom home page always opens fresh; New Tab in
// Group, New Tab Below and the floor tabs never come here. A plain new tab
// opens ungrouped (see CLAUDE.md → Tab groups).
function openOrReuseNewTab({ private: isPrivate = false, focusAddress = true } = {}) {
  const runtime = rt();
  const url = isPrivate ? PRIVATE_NEW_TAB_URL : newTabUrl();
  const reuse = settings.getSettings().reuseNewTab && (isPrivate || url === NEW_TAB_URL);
  const id = (reuse && findReusableNewTab({
    tabOrder: runtime.tabOrder,
    tabs,
    activeTabId: runtime.activeTabId,
    glanceTabId: runtime.glanceTabId,
    private: isPrivate,
    isUsed: newTabPageUsed,
  })) || createTab(url, { private: isPrivate });
  // Re-selecting the active tab is a no-op in setActiveTab, so the address
  // field is summoned directly when ⌘T lands on the tab already showing.
  if (id && id === runtime.activeTabId) {
    if (focusAddress) focusAddressBar();
    return id;
  }
  setActiveTab(id, { focusContent: !focusAddress, focusAddress });
  return id;
}

// Whether a tab showing the New Tab page has been used: it has history in
// either direction (it went somewhere, even if it came back), or a
// navigation away from the page is under way. A quiet tab has no contents,
// so its snapshot answers instead.
function newTabPageUsed(tab) {
  const contents = liveContents(tab);
  if (!contents) return (sleepSnapshots.get(tab.id)?.entries?.length ?? 0) > 1;
  const current = contents.getURL();
  return contents.navigationHistory.length() > 1 || (!!current && current !== tab.url);
}

/** New Tab Below (tab menu additions spec §2): a new tab directly under
 * `tabId`, inside its group if it has one. Under a pin it opens as the first
 * tab after the pins (the group's for a grouped pin). A private tab makes a
 * private tab, never grouped. */
function newTabBelow(tabId) {
  const runtime = rt();
  const source = tabs.get(tabId);
  if (!source || !runtime.tabOrder.includes(tabId)) return null;
  const isPrivate = !!source.private;
  const groupId = isPrivate ? null : (source.groupId ?? null);
  const id = createTab(isPrivate ? PRIVATE_NEW_TAB_URL : newTabUrl(), { private: isPrivate, groupId });
  if (!id) return null;
  const order = runtime.tabOrder.filter((tid) => tid !== id);
  const isShelfPin = (tid) => !!tabs.get(tid)?.pinned && !tabs.get(tid)?.groupId;
  let at;
  if (!source.pinned) {
    at = order.indexOf(tabId) + 1;
  } else if (groupId) {
    const firstUnpinned = order.findIndex((tid) => tabs.get(tid)?.groupId === groupId && !tabs.get(tid)?.pinned);
    at = firstUnpinned !== -1 ? firstUnpinned : order.findLastIndex((tid) => tabs.get(tid)?.groupId === groupId) + 1;
  } else {
    at = order.findLastIndex(isShelfPin) + 1;
  }
  order.splice(at, 0, id);
  runtime.tabOrder = order;
  setActiveTab(id, { focusContent: false, focusAddress: true });
  broadcastTabs();
  return id;
}

/** Mute Site / Unmute Site: toggles the tab's exact host for its profile
 * (private tabs apart) until Blanc quits, on every matching tab. */
function toggleSiteMute(tabId) {
  const tab = tabs.get(tabId);
  const host = hostOf(tab?.url);
  if (!tab || !host) return false;
  const key = siteMuteKey(tab);
  const muted = siteMutes.toggle(key, host);
  for (const other of tabs.values()) {
    if (siteMuteKey(other) !== key || hostOf(other.url) !== host) continue;
    other.siteMuted = muted;
    other.siteUnmuted = false;
    other.siteMuteHost = host;
    liveContents(other)?.setAudioMuted(effectiveTabMuted(other));
  }
  broadcastTabs();
  scheduleMenuRebuild();
  return muted;
}

/** After a navigation: a tab on a muted host is muted; moving to another
 * host drops a one-tab unmute. */
function refreshSiteMute(tab, url = tab.url) {
  // Compare what the page hears, not just the flag: a one-tab unmute that
  // ends on another muted site changes the audio while siteMuted stays true.
  const before = effectiveTabMuted(tab);
  const host = hostOf(url);
  if (host !== (tab.siteMuteHost ?? null)) {
    tab.siteUnmuted = false;
    tab.siteMuteHost = host;
  }
  tab.siteMuted = siteMutes.has(siteMuteKey(tab), host);
  if (effectiveTabMuted(tab) !== before) liveContents(tab)?.setAudioMuted(effectiveTabMuted(tab));
}

function closeOtherTabsInWindow(keepId) {
  if (!tabs.has(keepId) || windowRuntimes.runtimeForTab(keepId) !== rt()) return;
  const doomed = closableTabIds({ tabOrder: [...rt().tabOrder], tabsById: tabs, keepId });
  if (!doomed.length) return;
  const entry = buildBatchEntry(doomed.map(closedMemberRecord), Date.now());
  if (rt().activeTabId !== keepId) setActiveTab(keepId, { focusContent: false });
  for (const id of doomed) closeTab(id, { record: false, selectReplacement: false });
  if (entry.tabs.length > 0) pushClosedEntry(entry); // an all-private rest records nothing
  broadcastTabs();
  scheduleMenuRebuild();
}

/** "New Group…" handoff: open the command panel prefilled with /group, bound
 * to the right-clicked tab. The target rides the overlay:show purpose payload
 * so it is delivered atomically with the prefill AND replayed by the
 * did-finish-load path — a separate message would be lost on a slow first
 * load or crashed-overlay recreate, silently grouping the active tab. */
function beginNewGroup(tabId) {
  showOverlay('panel', { prefill: '/group ', purpose: { beginGroupTabId: tabId } });
}

/** Whether every tab in `ids` can leave `owner` together, for a group, a
 * Space or a window: the one gate the tab menu (canPlace), the batch actions
 * and the rail's New group share. canMoveTabToSpace also refuses while the
 * window closes or switches Space, or a tab is going quiet or waking. */
function batchCanPlace(owner, ids) {
  return ids.every(id => canMoveTabToSpace(tabs.get(id), owner, true));
}

/** What New group acts on in `runtime`: every selected tab when several are
 * (only if batchCanPlace allows, as the menu's batch Move to Group requires),
 * else the active tab; null while the window is closing or switching Space. */
function newGroupTarget(runtime) {
  if (runtime.closing || runtime.workspaceTransition) return null;
  const ids = runtime.selectedTabIds ?? [];
  if (ids.length > 1) return batchCanPlace(runtime, ids) ? { ids: [...ids] } : null;
  return tabs.has(runtime.activeTabId) ? { id: runtime.activeTabId } : null;
}

/** "Rename Tab…" handoff (F46): the command panel prefilled with /rename and
 * the tab's current label, bound to the right-clicked tab. Same atomic
 * purpose-payload reasoning as beginNewGroup: the target must survive the
 * overlay's did-finish-load replay or Enter would rename the active tab. */
function beginRenameTab(tabId) {
  const tab = tabs.get(tabId);
  if (!tab) return;
  showOverlay('panel', { prefill: `/rename ${displayTitle(tab)}`, purpose: { renameTabId: tabId } });
}

function reopenEntry(entry) {
  clearTimeout(entry.expiryTimer);
  entry.expiryTimer = null;
  clearTimeout(entry.holdTimer);
  if (entry.kind === 'group') return reopenGroupEntry(entry);
  if (entry.kind === 'batch') return reopenBatchEntry(entry);
  if (entry.kind === 'split') return reopenSplitEntry(entry);
  const resolvedGroupId = entry.groupId && rt().groups.some((g) => g.id === entry.groupId)
    ? entry.groupId
    : null;
  const common = {
    pinned: entry.pinned, muted: entry.muted, groupId: resolvedGroupId, customTitle: entry.customTitle,
    pinnedHomeUrl: entry.pinnedHomeUrl,
    inheritsDocumentPolicy: entry.inheritsDocumentPolicy === true,
    managedExtension: restorableUblockTool(entry.url),
  };

  if (entry.view && entry.view.webContents && !entry.view.webContents.isDestroyed()) {
    const wcId = entry.wcId;
    // Unpark BEFORE adoption: remove exactly the firewall's recorded
    // listeners; wireTabView then re-installs the tab set (and its own
    // setWindowOpenHandler over the deny).
    removeHeldFirewall(entry, entry.view.webContents);
    const id = createTab(entry.url, {
      ...common, adoptView: entry.view, title: entry.title, favicon: entry.favicon,
      allowLocalFile: entry.localFile === true,
    });
    if (id) {
      heldWebContents.delete(wcId);
      const tab = tabs.get(id);
      Object.assign(tab, entry.seed); // usedMedia, historyEligible, restorableCommit, httpEntryCount, deepScrolled, navEpoch, documentCertificateException, certificateEntryMarks
      finishReopen(id, entry);
      return;
    }
  }
  downgradeHeldEntry(entry);
  const id = createTab(entry.url, {
    ...common,
    // What an inert tab shows (document-policy.js); a loading page replaces it.
    ...(common.inheritsDocumentPolicy ? { title: entry.title, favicon: entry.favicon } : {}),
    allowLocalFile: entry.localFile === true,
    // A local-file record carries its saved title back (on a DRM build the
    // placeholder never supplies one); other tabs take their page's title.
    ...(entry.localFile === true && entry.title && entry.title !== entry.url ? { title: entry.title } : {}),
    restoreHistory: entry.snapshot
      ? { entries: entry.snapshot.entries, index: entry.snapshot.index }
      : null,
  });
  if (id) finishReopen(id, entry);
}

/** Slot splice + group-by-name fallback + activation, shared by all tiers. */
function finishReopen(id, entry) {
  const order = rt().tabOrder;
  const from = order.indexOf(id);
  if (from !== -1) {
    order.splice(from, 1);
    order.splice(Math.min(entry.index, order.length), 0, id);
  }
  // A tab back beside a member of its group keeps that slot; one that came
  // back outside its group's block rejoins at the group's end, so it never
  // drags the group to where it landed.
  const groupId = tabs.get(id)?.groupId;
  const at = rt().tabOrder.indexOf(id);
  const besideMember = [rt().tabOrder[at - 1], rt().tabOrder[at + 1]]
    .some((neighbour) => neighbour && tabs.get(neighbour)?.groupId === groupId);
  if (groupId && !besideMember) rt().tabOrder = placeInGroup(rt().tabOrder, tabLayoutList(rt()), id, groupId);
  if (!tabs.get(id)?.groupId && entry.groupName) groupTabByName(id, entry.groupName);
  setActiveTab(id);
  broadcastTabs();
  scheduleMenuRebuild();
}

function reorderTab(id, toIndex) {
  if (windowRuntimes.runtimeForTab(id) !== rt()) return;
  const from = rt().tabOrder.indexOf(id);
  if (from === -1) return;
  const clamped = Math.max(0, Math.min(rt().tabOrder.length - 1, toIndex));
  rt().tabOrder.splice(from, 1);
  rt().tabOrder.splice(clamped, 0, id);
  broadcastTabs();
  scheduleMenuRebuild();
}

function moveTabTo(id, target) {
  if (windowRuntimes.runtimeForTab(id) !== rt()) return false;
  const beforeId = target?.beforeId;
  if (typeof beforeId === 'string' && windowRuntimes.runtimeForTab(beforeId) !== rt()) return false;
  // Renderer input is only a proposal. Main re-resolves every id against its
  // live model; a stale/cross-window/pin-crossing target is rejected.
  const runtime = rt();
  syncTabLayout(runtime);
  // An ungrouped place directly above or below the Recently closed band
  // resolves to the same tab order, so the band side travels separately:
  // beforeId 'recently-closed' means directly above the band, and the first
  // item below the band means directly below it (spec 2026-10-17 §6).
  const items = itemsOf(tabLayoutList(runtime)).map((item) => item.id);
  const others = items.filter((itemId) => itemId !== id);
  const ownAt = items.indexOf(id);
  const firstBelow = others[runtime.closedSlot - (ownAt !== -1 && ownAt < runtime.closedSlot ? 1 : 0)] ?? null;
  const itemOf = (tabId) => tabs.get(tabId)?.groupId ?? tabId;
  // Only an unpinned tab going ungrouped can sit beside the band.
  const toLoose = target?.groupId === null && !tabs.get(id)?.pinned;
  let bandSide = null;
  let resolved = target;
  if (toLoose && target.beforeId === CLOSED_SECTION_ID) {
    // The first item below the band is a loose tab or a group (its first tab).
    const lead = firstBelow === null || tabs.has(firstBelow) ? firstBelow
      : sectionsOf(tabLayoutList(runtime)).find((section) => section.groupId === firstBelow)?.tabIds[0] ?? null;
    resolved = { ...target, beforeId: lead };
    bandSide = 'after';
  } else if (toLoose && typeof target.beforeId === 'string' && firstBelow !== null
    && itemOf(target.beforeId) === firstBelow) {
    bandSide = 'before';
  } else if (toLoose && target.beforeId === null && firstBelow === null) {
    // The end of the list, below a band that sits last.
    bandSide = 'before';
  }
  const result = resolveTabMove(runtime.tabOrder, tabs, runtime.groups, id, resolved);
  if (!result) return false;
  const tab = tabs.get(id);
  const groupChanged = (tab.groupId ?? null) !== result.groupId;
  const orderChanged = result.order.some((tabId, index) => runtime.tabOrder[index] !== tabId);
  if (!groupChanged && !orderChanged && !bandSide) return true;
  runtime.tabOrder = result.order;
  if (groupChanged) {
    // Same effect as Move to Group (setTabGroup): a group whose last tab
    // left dissolves; the target keeps its collapsed state.
    tab.groupId = result.groupId;
    pruneEmptyGroups();
    alignSplitGroup(id);
  }
  const after = itemsOf(tabLayoutList(runtime)).map((item) => item.id);
  const movedAt = after.indexOf(id);
  runtime.closedSlot = bandSide && movedAt !== -1
    ? movedAt + (bandSide === 'after' ? 1 : 0)
    : reconcileClosedSlot(items, runtime.closedSlot, after, id);
  runtime.closedSlotIds = after;
  broadcastTabs();
  scheduleMenuRebuild();
  return true;
}

/** Group names were saved lowercase until they kept their case; give every
 * saved one a capital first letter once per device, windows and rollback
 * mirror alike (spec 2026-10-16 §9.2). Spaces recase themselves on load. */
function recaseSavedGroupNamesOnce() {
  if (!settings.groupNamesRecaseDue()) return;
  const store = ensureSessionStore();
  const { data, changed } = recaseSessionData(store.data);
  if (changed) {
    store.updateAndFlush((current) => {
      for (const key of Object.keys(current)) delete current[key];
      Object.assign(current, data);
    });
  }
  settings.markGroupNamesRecased();
}

/** Keep one order for this window (spec 2026-10-17): the tab order becomes
 * groups and runs of ungrouped tabs exactly as drawn, `groups` follows it,
 * and the ⌘L panel's Recently closed band stays where the user left it
 * (spec 2026-10-16 §4.4). The band's slot is an item index: the number of
 * groups and ungrouped tabs above it. Tabs and groups change in many places;
 * this one reconciliation runs before every payload and capture instead of
 * each of them adjusting the order. */
function syncTabLayout(runtime) {
  pruneSplits(runtime);
  const list = tabLayoutList(runtime);
  const live = new Set(list.map((tab) => tab.id));
  const order = normalizeSplitOrder(
    [...normalizeOrder(list), ...runtime.tabOrder.filter((id) => !live.has(id))],
    runtime.splits,
  );
  if (order.some((id, index) => runtime.tabOrder[index] !== id)) runtime.tabOrder = order;
  const rank = new Map(sectionsOf(list).filter((s) => s.groupId).map((s, index) => [s.groupId, index]));
  const ranked = (group) => rank.get(group.id) ?? rank.size;
  if (runtime.groups.some((group, index) => index > 0 && ranked(runtime.groups[index - 1]) > ranked(group))) {
    runtime.groups = runtime.groups
      .map((group, index) => ({ group, index }))
      .sort((a, b) => ranked(a.group) - ranked(b.group) || a.index - b.index)
      .map(({ group }) => group);
  }
  const ids = itemsOf(list).map((item) => item.id);
  const known = runtime.closedSlotIds ?? [];
  if (ids.length !== known.length || ids.some((id, index) => id !== known[index])) {
    runtime.closedSlot = reconcileClosedSlot(known, runtime.closedSlot, ids);
    runtime.closedSlotIds = ids;
  }
  runtime.closedSlot = clampClosedSlot(runtime.closedSlot, ids.length);
}

/** Lay out a window just restored from a saved entry (session or Space).
 * An entry saved by a build before sections (no `sectionOrder`) is drawn as
 * that build drew it: groups in saved order, then ungrouped tabs, with the
 * band's slot counting groups. Otherwise the saved order already is the
 * drawn order and `closedIndex` counts the restored items above the band;
 * any other tab in the window (the startup tab) is new to it and the band
 * keeps its place relative to the restored items (spec 2026-10-17 §4). */
function applySavedLayout(runtime, saved, restoredIds) {
  const groupIds = runtime.groups.map((group) => group.id);
  if (saved?.sectionOrder !== true) {
    const savedOrder = (Array.isArray(saved?.groups) ? saved.groups : []).map((group) => group?.id);
    const live = new Set(tabLayoutList(runtime).map((tab) => tab.id));
    runtime.tabOrder = [
      ...legacyOrder(tabLayoutList(runtime), savedOrder),
      ...runtime.tabOrder.filter((id) => !live.has(id)),
    ];
    // Laid out as groups then ungrouped tabs, the old slot (groups above the
    // band) already is the item index; record the items so nothing reconciles.
    const known = savedOrder.filter((id) => groupIds.includes(id));
    runtime.closedSlot = clampClosedSlot(saved?.closedSlot ?? 0, known.length);
    runtime.closedSlotIds = itemsOf(tabLayoutList(runtime)).map((item) => item.id);
  } else {
    const restored = new Set(restoredIds);
    const ids = itemsOf(tabLayoutList(runtime).filter((tab) => restored.has(tab.id))).map((item) => item.id);
    runtime.closedSlot = clampClosedSlot(saved.closedIndex ?? 0, ids.length);
    runtime.closedSlotIds = ids;
  }
  syncTabLayout(runtime);
}

function reorderGroupBefore(id, beforeId) {
  // rt().groups is per-window, so another window's group id simply fails.
  // beforeId is a top-level item: a group, an ungrouped tab (the group lands
  // directly above it), the Recently closed band, or null for the end. The
  // band itself moves through moveClosedSection.
  const runtime = rt();
  if (id === CLOSED_SECTION_ID || !runtime.groups.some((group) => group.id === id)) return false;
  syncTabLayout(runtime);
  const items = itemsOf(tabLayoutList(runtime)).map((item) => item.id);
  const next = reorderItems(items, runtime.closedSlot, id, beforeId);
  if (!next) return false;
  const order = layoutItems(next.order, tabLayoutList(runtime));
  if (next.slot !== runtime.closedSlot || order.some((tabId, index) => runtime.tabOrder[index] !== tabId)) {
    runtime.tabOrder = order;
    runtime.closedSlot = next.slot;
    runtime.closedSlotIds = next.order;
    syncTabLayout(runtime);
    broadcastTabs();
    scheduleMenuRebuild();
  }
  return true;
}

/** Move the Recently closed band before a top-level item (a group or an
 * ungrouped tab), or to the end with null. The tab order never changes. */
function moveClosedSection(beforeId) {
  const runtime = rt();
  if (beforeId === CLOSED_SECTION_ID) return false;
  syncTabLayout(runtime);
  const items = itemsOf(tabLayoutList(runtime)).map((item) => item.id);
  const next = reorderItems(items, runtime.closedSlot, CLOSED_SECTION_ID, beforeId);
  if (!next) return false;
  if (next.slot !== runtime.closedSlot) {
    runtime.closedSlot = next.slot;
    broadcastTabs();
  }
  return true;
}

/** Cmd/Ctrl+1–9. With groups: n jumps to the nth cluster — a group's
 * first tab, unfolding it (Island Tab Groups design). Without groups the
 * browser convention stands: 1–8 jump to that tab, 9 to the last. */
function selectTabAtIndex(index) {
  // clusterSlots() surfaces ungrouped pins as a leading slot. Grouped pins
  // remain reachable through their group's own slot.
  const slots = clusterSlots();
  if (rt().groups.length && slots.length) {
    const slot = slots[index];
    if (!slot) return;
    if (slot.group) focusGroup(slot.group.id);
    else setActiveTab(slot.tabIds[0]);
    return;
  }
  // A split counts once, at its first tab (F53).
  const numbered = numberedTabIds(tabLayoutList(rt()));
  const id = index >= 8 ? numbered[numbered.length - 1] : numbered[index];
  if (id) setActiveTab(id);
}

function cycleTab(direction) {
  if (!rt().activeTabId || rt().tabOrder.length < 2) return;
  const i = rt().tabOrder.indexOf(rt().activeTabId);
  setActiveTab(rt().tabOrder[(i + direction + rt().tabOrder.length) % rt().tabOrder.length]);
}

function lastActiveTabId(runtime = rt()) {
  if (!runtime?.activeTabId) return null;
  return previousActiveSurvivor(
    runtime.activationHistory,
    runtime.activeTabId,
    (id) => tabs.has(id) && windowRuntimes.runtimeForTab(id) === runtime
  );
}

/** ⌥⌘Z: alternate between the two most recently active live tabs. */
function switchToLastActiveTab() {
  const id = lastActiveTabId();
  if (!id) return false;
  setActiveTab(id);
  return true;
}

/** ⌥⌘←/→: previous/next tab within the active tab's cluster, wrapping.
 * With no groups and no pins everything is one loose cluster, so this
 * degrades to plain tab cycling (same result as Ctrl+Tab). */
function cycleTabInCluster(direction) {
  if (!rt().activeTabId) return;
  const slot = clusterSlots().find((s) => s.tabIds.includes(rt().activeTabId));
  if (!slot) return cycleTab(direction);
  if (slot.tabIds.length < 2) return;
  const i = slot.tabIds.indexOf(rt().activeTabId);
  setActiveTab(slot.tabIds[(i + direction + slot.tabIds.length) % slot.tabIds.length]);
}

/** ⌥⌘↑/↓: previous/next cluster in ⌘1–9 order (ungrouped pinned
 * shelf → groups → loose), wrapping. Lands on the cluster's last-active
 * tab and unfolds a collapsed group, consistent with focusGroup(). */
function cycleCluster(direction) {
  if (!rt().activeTabId) return;
  const slots = clusterSlots();
  if (slots.length < 2) return;
  const from = slots.findIndex((s) => s.tabIds.includes(rt().activeTabId));
  if (from === -1) return;
  const target = slots[(from + direction + slots.length) % slots.length];
  if (target.group) target.group.collapsed = false;
  const remembered = rt().lastActiveByCluster.get(target.key);
  setActiveTab(target.tabIds.includes(remembered) ? remembered : target.tabIds[0]);
}

const FAVORITES_PAGE_URL = 'blanc://bookmarks/';
/** Exactly Blanc's Favorites page (blanc://bookmarks/, any path or query). */
function isFavoritesPageUrl(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'blanc:' && u.host === 'bookmarks';
  } catch {
    return false;
  }
}

/** Focus an existing tab already on this internal page, or open one. */
function openInternalPage(url) {
  if (!playerSurface.allowsPage(url)) return false;
  if (isUtilityUrl(url)) return showUtilityPage(url);
  const existing = rt().tabOrder.find((id) => tabs.get(id)?.url?.startsWith(url));
  const tab = existing ? tabs.get(existing) : null;
  if (tab) {
    setActiveTab(existing);
    // Hold the tab from the lookup rather than fetching it again. Re-fetching
    // was safe only because setActiveTab happens not to mutate `tabs` — the
    // same unstated assumption that crashed the menu rebuild.
    // The selected internal page is being navigated anyway. Give a quiet tab
    // the target as its first load rather than restore-then-reload.
    if (tab.asleep) wakeTab(existing, { navigateTo: url }).catch(() => {});
    // Favorites hears every change (pages:bookmarks:changed), so reopening
    // it keeps a search or an open dialog; other pages reload for fresh data.
    else if (!isFavoritesPageUrl(url)) liveContents(tab)?.reload();
  } else {
    setActiveTab(createTab(url));
  }
}

// The ONLY place a Settings section name becomes a URL fragment. Allowlisted,
// never interpolated from renderer text (blanc://settings/ is privileged).
// Used by the chrome's tabs:open-page and by the start page's moving-in checklist.
const SETTINGS_SECTION_FRAGMENTS = Object.freeze({
  blocking: '#group-privacy',
  patron: '#group-patron',
  sync: '#group-sync',
  onepassword: '#onePasswordSettings',
});
function openSettingsSection(section) {
  // Finish setup's Connect your iPhone: Sync, with the pairing sheet open.
  if (section === 'sync-pair') {
    openSettingsSection('sync');
    // Set after the open: the page asks for it once it has loaded, and a
    // hidden Settings sheet drops it (hideUtilitySheet).
    if (isIphonePairingOffered()) rt().syncPairSheetPending = true;
    return;
  }
  const fragment = Object.prototype.hasOwnProperty.call(SETTINGS_SECTION_FRAGMENTS, section)
    ? SETTINGS_SECTION_FRAGMENTS[section]
    : '';
  openInternalPage(`blanc://settings/${fragment}`);
}

function toggleBookmarkForActiveTab() {
  if (rt().activeTabId) toggleBookmarkForTab(rt().activeTabId);
}

/** Favoriting samples tab.favicon at click time. When it hasn't resolved yet —
 * or an earlier attempt failed on a page that has since settled — the favorite
 * keeps a null icon indefinitely, because the only other writer is a LATER
 * favicon event, and a settled page never emits one. So: wait out any in-flight
 * attempt, then make exactly one fresh attempt from the page's declared links.
 * setTabFavicon's own heal writes the result through; nothing here touches the
 * store directly. Fire-and-forget — a favorite is saved either way. */
function healFaviconForTab(tab) {
  const wc = liveContents(tab);
  if (!wc) return;
  Promise.resolve(tab.faviconPending).catch(() => {}).then(() => {
    if (!tabs.has(tab.id) || tab.private) return null;
    if (tab.favicon) {
      bookmarks.updateFavicon(tab.url, tab.favicon);
      return null;
    }
    return updateFaviconAfterDomReady(tab, wc, { setTabFavicon });
  }).catch(() => {});
}

/** Per-tab favorite toggle for the context menu; same guards as the active-tab
 * version (private tabs never populate synced Favorites). */
function toggleBookmarkForTab(id) {
  const tab = tabs.get(id);
  if (!tab || tab.private || !/^https?:\/\//.test(tab.url)) return;
  tab.bookmarked = bookmarks.toggleBookmark(tab.url, tab.title, tab.favicon);
  broadcastTabs();
  scheduleMenuRebuild();
  if (tab.bookmarked && !tab.favicon) healFaviconForTab(tab);
}

/** The tab menu's Pin to Start Page, with the page's name as the tab shows
 * it. The same guards as Favorites: never a private tab, only web pages. */
function toggleStartPagePinForTab(id) {
  const tab = tabs.get(id);
  if (!tab || tab.private || !/^https?:\/\//.test(tab.url)) return;
  if (startPagePins.isPinned(tab.url)) startPagePins.unpin(tab.url);
  else startPagePins.pin({ url: tab.url, title: tab.customTitle || tab.title });
}

/** Start Page pins as the pages draw them, each with an icon already held
 * locally: its Favorite's, else its site's from history. Never fetched. Pins
 * are stored in URL's standard form; an imported Favorite may not be, so it is
 * matched in that form too. Also says how many pins fit, so pages don't
 * hard-code it. */
function listStartPagePins() {
  const favoriteIcons = new Map();
  for (const b of bookmarks.listBookmarks()) {
    const url = startPagePins.sanitizePin({ url: b.url })?.url;
    if (url && !favoriteIcons.has(url)) favoriteIcons.set(url, b.favicon);
  }
  return {
    max: startPagePins.MAX_PINS,
    pins: startPagePins.listPins().map((pin) => ({
      ...pin,
      favicon: favoriteIcons.get(pin.url) ?? history.siteIcon(topSiteKey(pin.url)) ?? null,
    })),
  };
}

function startPageSenderIsPrivate(wc) {
  return !!tabs.get(tabIdByWebContentsId.get(wc.id))?.private;
}

/** Every open Start Page and Favorites page re-reads its pins. The notice
 * carries nothing, so a page only ever sees its own profile's list. */
function notifyStartPagePinsChanged() {
  for (const tab of tabs.values()) {
    if (!tab.url?.startsWith('blanc://newtab') && !isFavoritesPageUrl(tab.url)) continue;
    liveContents(tab)?.send('pages:pins:changed');
  }
}
startPagePins.onChanged(() => notifyStartPagePinsChanged());

/** Every open Favorites page redraws after a change made anywhere else: the
 * heart, /save, the menu, another window's Favorites page, or Sync. The
 * notice carries nothing; the page reads its own profile's tree. */
function notifyFavoritesPagesChanged() {
  for (const tab of tabs.values()) {
    if (isFavoritesPageUrl(tab.url)) liveContents(tab)?.send('pages:bookmarks:changed');
  }
}
bookmarks.onChanged(() => notifyFavoritesPagesChanged());
bookmarks.onMerged(() => notifyFavoritesPagesChanged());
favoritesLayout.onMerged(() => notifyFavoritesPagesChanged());

/** The `/save [folder]` command: add-only favorite of the active tab, into an
 * optional folder. Same guards as toggleBookmarkForActiveTab; re-derives
 * bookmarked from the store so add / move / rejected-folder all report right. */
function saveActiveTabAsFavorite(folder) {
  const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
  if (!tab || tab.private || !/^https?:\/\//.test(tab.url)) return;
  bookmarks.saveFavorite(tab.url, tab.title, tab.favicon, folder);
  tab.bookmarked = bookmarks.isBookmarked(tab.url);
  broadcastTabs();
  scheduleMenuRebuild();
  if (tab.bookmarked && !tab.favicon) healFaviconForTab(tab);
}

/** "Add All Open Tabs to Favorites" — mirrors toggleBookmarkForActiveTab's
 * own URL guard. Skips private tabs (favorites never populate from private
 * browsing) and anything already favorited (idempotent). */
function addAllTabsToFavorites() {
  for (const id of rt().tabOrder) {
    const tab = tabs.get(id);
    if (!tab || tab.private) continue;
    if (!/^https?:\/\//.test(tab.url)) continue;
    if (bookmarks.isBookmarked(tab.url)) continue;
    tab.bookmarked = bookmarks.toggleBookmark(tab.url, tab.title, tab.favicon);
    if (tab.bookmarked && !tab.favicon) healFaviconForTab(tab);
  }
  broadcastTabs();
  scheduleMenuRebuild();
}

/** Bookmark state can change from the bookmarks page; re-derive per tab. */
function refreshBookmarkFlags() {
  forEachWindowRuntime((runtime) => {
    for (const id of runtime.tabOrder) {
      const tab = tabs.get(id);
      if (tab) tab.bookmarked = bookmarks.isBookmarked(tab.url);
    }
    broadcastTabs();
  });
  scheduleMenuRebuild();
}

/** Zoom acts on what the user is looking at: the sheet when open, else the
 * focused page pane (glance-focus.js). Menu clicks carry no sender. */
function zoomTargetWebContents() {
  if (rt().utilitySheetUrl) return liveUtilitySheet()?.wc ?? null;
  return presentationContents(browserCommandTab(rt()));
}

/** The tab the zoom target belongs to; null for the sheet and Reader, whose
 * zoom stays on that one view. */
function zoomTargetTab(wc) {
  const tab = browserCommandTab(rt());
  return !rt().utilitySheetUrl && tab && liveContents(tab) === wc ? tab : null;
}

function zoomActiveTab(direction) {
  const wc = zoomTargetWebContents();
  if (!wc) return;
  const tab = zoomTargetTab(wc);
  if (tab) tabZoom.step(tab, wc, direction);
  else tabZoom.stepDirect(wc, direction);
}

function resetZoomForActiveTab() {
  const wc = zoomTargetWebContents();
  if (!wc) return;
  const tab = zoomTargetTab(wc);
  if (tab) tabZoom.reset(tab, wc);
  else wc.setZoomLevel(0);
}

/** The tab an open find capsule searches; null when none is open. */
function findTargetTabId(runtime) {
  if (runtime?.overlayMode !== 'find') return null;
  return runtime.overlayPurpose?.findTabId ?? runtime.activeTabId ?? null;
}

/** ⌘F binds the capsule to the pane it was pressed in; the Island's /find
 * and the strip stay on the main page. */
function openFindBar(tabId = rt().activeTabId) {
  if (!rt().window || rt().window.isDestroyed()) return;
  const findTabId = isVisiblePaneId(rt(), tabId) ? tabId : rt().activeTabId;
  // Open on the other pane: close it first, so the overlay clears the first
  // page's highlights and the new pane starts a fresh search.
  const open = findTargetTabId(rt());
  if (open != null && open !== findTabId) hideOverlay({ refocusContent: false });
  showOverlay('find', { purpose: { findTabId } });
}

/** ⌘L opens the expanded island and closes it again. Both expanded states share
 * the pill's anchor, so it doesn't matter which one is up — either way the
 * island is open and the shortcut should put it away. The find capsule is a
 * different surface: summoning search over it replaces it rather than
 * dismissing it, which is what pressing ⌘L there means.
 *
 * Dismissal is the overlay's call, not ours: it owns the address input, and a
 * half-typed query must never be thrown away by the same shortcut that opened
 * it (every mainstream browser re-selects the field instead). Main can't see
 * whether anything was typed, so it hands the decision over. */
function toggleIsland() {
  if (!hasLiveWindow()) return;
  cancelAddressBarFocusReclaim();
  rt().window.focus();
  if (rt().overlayMode === 'panel' || rt().overlayMode === 'palette') {
    rt().overlayView?.webContents.focus();
    rt().overlayView?.webContents.send('overlay:toggle');
    return;
  }
  showOverlay('palette');
}

function focusAddressBar() {
  if (!rt().window || rt().window.isDestroyed()) return;
  // setActiveTab() may just have handed OS-level keyboard focus to the
  // tab's WebContentsView; showOverlay reclaims it for the overlay's
  // webContents so the address input actually receives keystrokes.
  rt().window.focus();
  // Reasserts must not downgrade an already-summoned palette to a panel —
  // nor promote a non-island mode (find, shield) into staying up.
  if (rt().overlayMode === 'panel' || rt().overlayMode === 'palette') {
    // Native child focus can settle late. Reclaim the existing surface without
    // replaying overlay:show, which would reset DOM focus/selection mid-input.
    liveViewContents(rt().overlayView)?.focus();
    return;
  }
  showOverlay('panel');
}

function cancelAddressBarFocusReclaim(runtime = rt(), { reveal = true } = {}) {
  runtime.addressFocusGeneration += 1;
  // Cancelling a blank tab's deferred focus must also release the temporary
  // hide used while attaching it; otherwise closing Settings reveals a blank
  // native pane even though the tab's document is still alive.
  const tab = tabs.get(runtime.activeTabId);
  if (reveal && runtime.tabsWantingAddressBarFocus.has(tab?.id)) revealAddressBarTab(runtime);
  runtime.tabsWantingAddressBarFocus.clear();
}

function revealAddressBarTab(runtime = rt()) {
  const tab = tabs.get(runtime.activeTabId);
  if (tab && windowRuntimes.runtimeForTab(tab.id) === runtime && liveContents(tab) &&
      tab.view?.getVisible() === false) setTabViewVisible(tab, true);
}

function shouldReclaimAddressBarFocus(id) {
  return hasLiveWindow() && !rt().closing && windowRuntimes.runtimeForTab(id) === rt() &&
    rt().activeTabId === id && rt().tabsWantingAddressBarFocus.has(id) &&
    !rt().utilitySheetUrl && !rt().permissionViewAttached && !!liveContents(tabs.get(id));
}

function reclaimAddressBarFocus(id, { consume = false } = {}) {
  if (!shouldReclaimAddressBarFocus(id)) return;
  const generation = rt().addressFocusGeneration;
  const wc = liveContents(tabs.get(id));
  // WebContentsView focus can settle after Electron emits focus/navigation
  // callbacks, so reassert once on the next main-process turn as well.
  focusAddressBar();
  setImmediate(() => {
    if (generation !== rt().addressFocusGeneration || liveContents(tabs.get(id)) !== wc ||
        !shouldReclaimAddressBarFocus(id)) return;
    focusAddressBar();
    if (consume) rt().tabsWantingAddressBarFocus.delete(id);
  });
}

function refocusAddressBarIfWanted() {
  if (rt().activeTabId && shouldReclaimAddressBarFocus(rt().activeTabId)) {
    reclaimAddressBarFocus(rt().activeTabId);
  }
}

// The predicate itself lives in ipc-trust.js (pure, unit-tested); this
// wrapper only supplies the live trusted surfaces.
function isTrustedChromeSender(event) {
  return isTrustedSender(event, [
    hasLiveWindow() ? { webContents: rt().window.webContents, url: CHROME_INDEX_URL } : null,
    rt().overlayView && !rt().overlayView.webContents.isDestroyed()
      ? { webContents: rt().overlayView.webContents, url: CHROME_OVERLAY_URL }
      : null,
    rt().permissionView && !rt().permissionView.webContents.isDestroyed()
      ? { webContents: rt().permissionView.webContents, url: CHROME_PERMISSION_URL }
      : null,
    ...FLOAT_ROLES.map((role) => liveFloatRecord(rt(), role))
      .filter(Boolean)
      .map((record) => ({ webContents: record.view.webContents, url: CHROME_FLOAT_URL })),
    liveGlanceCardView(rt()) ? { webContents: liveGlanceCardView(rt()).webContents, url: CHROME_GLANCE_URL } : null,
    rt().fillStatusView && !rt().fillStatusView.webContents.isDestroyed()
      ? { webContents: rt().fillStatusView.webContents, url: CHROME_FILL_STATUS_URL }
      : null,
  ]);
}

function chromeHandle(channel, handler) {
  ipcMain.handle(channel, (event, ...args) => {
    if (!playerSurface.allowsChannel(channel)) throw new Error(`${channel}: not in Blanc Player`);
    const runtime = windowRuntimes.runtimeForChromeWebContentsId(event.sender.id);
    if (!runtime) {
      // Unregistered surface: either untrusted, or a window mid-close. Never
      // fall back to "whichever window is focused".
      if (!app.isPackaged) console.warn(`[ipc] ${channel}: sender has no runtime`);
      throw new Error(`${channel}: denied for unregistered sender`);
    }
    return withWindowRuntime(runtime, () => {
      if (!isTrustedChromeSender(event)) throw new Error(`${channel}: denied for untrusted sender`);
      return handler(event, ...args);
    });
  });
}

function chromeOn(channel, handler) {
  ipcMain.on(channel, (event, ...args) => {
    if (!playerSurface.allowsChannel(channel)) return;
    const runtime = windowRuntimes.runtimeForChromeWebContentsId(event.sender.id);
    if (!runtime) {
      if (!app.isPackaged) console.warn(`[ipc] ${channel}: sender has no runtime`);
      return;
    }
    withWindowRuntime(runtime, () => {
      if (!isTrustedChromeSender(event)) {
        console.warn(`[ipc] ${channel}: denied for untrusted sender`);
        return;
      }
      handler(event, ...args);
    });
  });
}

/** "Make your first space" is done once a space exists in Personal. */
function noteSpaceCreated(profileId = rt().profileId) {
  if (profileId === DEFAULT_PROFILE_ID && !settings.getSettings().spaceMigrationCompleted) {
    settings.setSettings({ spaceMigrationCompleted: true });
  }
}

// Dev-only comparison of how strongly a space tints the chrome (spec §11).
// Packaged builds always draw the mark alone.
const spaceTint = !app.isPackaged && ['island', 'frame'].includes(process.env.BLANC_SPACE_TINT) ? process.env.BLANC_SPACE_TINT : 'mark';

// Workspace IPC contains presentation metadata only. Ownership is derived
// within the requesting profile; page snapshots, URLs and views stay in main.
function workspacesProjection() {
  // Every other live profile's Spaces, limited to the fields the module
  // allows to cross profiles (spec 2026-11-19-spaces-across-profiles §5.2).
  const otherProfiles = otherProfileSpaces({
    profiles: localProfiles.listLocalProfiles(),
    currentProfileId: rt().profileId,
    isLive: linkRouteLiveness.isLiveProfile,
    readProfile: (id) => withLocalProfile(id, () => ({
      status: namedWorkspaces.status(), spaces: namedWorkspaces.list(),
      shownIds: new Set(windowRuntimes.all()
        .filter((runtime) => runtime.profileId === id && isLiveBrowserRuntime(runtime) && runtime.workspaceId)
        .map((runtime) => runtime.workspaceId)),
    })),
  });
  const shared=isSharedSpacesOffered()&&rt().profileId===DEFAULT_PROFILE_ID?sync.sharedStatus():null;
  return {
    status: namedWorkspaces.status(),
    // Recently Deleted shows each space as it was, so its tile keeps its colour and symbol.
    deleted: namedWorkspaces.deleted().map((d) => ({ id: d.workspace.id, name: d.workspace.name, deletedAt: d.deletedAt, color: d.workspace.color, symbol: d.workspace.symbol })),
    items: namedWorkspaces.list().map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
      active: workspace.id === rt().workspaceId,
      openElsewhere: !!workspaceOwner(rt(), workspace.id) && !workspaceOwner(rt(), workspace.id).resident && workspace.id !== rt().workspaceId,
      resident: workspaceOwner(rt(), workspace.id)?.resident === true,
      revision: workspace.revision,
      tabCount: workspace.urls.length,
      color: workspace.color,
      symbol: workspace.symbol,
      ...(shared?.enabled&&workspace.sharedId&&workspace.sharedLink!=='dormant'?{sharedSync:{...sync.spaceStatus(workspace.sharedId),state:require('./shared-spaces-surfaces').markState(shared,sync.spaceStatus(workspace.sharedId))}}:{}),
    })),
    recoveryNotice:shared&&namedWorkspaces.list().some(workspace=>workspace.recoveredFrom)&&!sharedSpaceState.snapshot(sync.sharedContext()).recoveryNoticeSeen,
    sharedSync:shared?.enabled?{count:shared.spaces,limit:shared.spaceLimit,canAdd:shared.canAdd,busy:shared.consecutiveRateLimits>=2,slowed:shared.backoff}:undefined,
    // "This window · N tabs" in the new-space editor: what save-as would keep.
    windowTabCount: rt().tabOrder.filter((tabId) => tabs.get(tabId) && !tabs.get(tabId).private).length,
    tint: spaceTint,
    // Only with two or more live profiles; undefined keeps one profile's
    // payload exactly as before.
    otherProfiles: otherProfiles.length ? otherProfiles : undefined,
    profileName: otherProfiles.length ? localProfiles.getLocalProfile(rt().profileId)?.name ?? '' : undefined,
  };
}

/** Freshness: push the current projection to every OPEN window's chrome
 * surfaces after a mutation, so a pull-once ⌘L list can never keep showing a
 * stale "active" row after a switch happened from elsewhere. Recomputed
 * separately INSIDE each runtime's own scope (forEachWindowRuntime rebinds
 * both the window runtime and the local-profile context per iteration) —
 * a workspace list, and which row is active, is per-profile and per-window,
 * so one shared payload would show the wrong profile's full records or
 * mislabel which row is bound. Other profiles' Spaces do cross into each
 * window (spec 2026-11-19-spaces-across-profiles §5.2), but only as
 * `otherProfiles`, limited by spaces-across-profiles.js to each Space's id,
 * name, colour, symbol, tab count and whether a window shows it: never its
 * pages, titles or sync state. Sent to both the chrome
 * window and the overlay — the two surfaces this preload is exposed to that
 * can plausibly render the list — mirroring how chrome:island-proximity
 * targets the window's webContents and chrome:remote-tabs-updated targets
 * the overlay's. */
// Set once the Start Page hooks exist: a Space created, switched or recolored
// repaints any Start Page following its Space's color.
let onSpacesChangedForStartPage = () => {};
// A Space saved while Spaces sync is on joins the library by itself, a
// moment after the change settles (sharedSharing.autoShare).
let sharedAutoShareTimer = null;
function scheduleSharedAutoShare() {
  clearTimeout(sharedAutoShareTimer);
  sharedAutoShareTimer = setTimeout(() => {
    sharedAutoShareTimer = null;
    if (isSharedSpacesOffered()) withLocalProfile(DEFAULT_PROFILE_ID, () => sharedSharing.autoShare())
      .catch((error) => console.warn('[shared-spaces] auto-share:', error.message));
  }, 1500);
}
function broadcastWorkspacesUpdated() {
  scheduleSharedAutoShare();
  onSpacesChangedForStartPage();
  forEachWindowRuntime((runtime) => {
    const payload = workspacesProjection();
    stripSurfaces(runtime).send('chrome:workspaces-updated', payload);
    if (runtime.overlayView && !runtime.overlayView.webContents.isDestroyed()) {
      runtime.overlayView.webContents.send('chrome:workspaces-updated', payload);
    }
  }, { liveOnly: true });
}

// One ask covers the rows on screen; more is not a real list.
const MAX_BANG_ICON_HOSTS = 40;

/** Icons this profile already holds from the person's own visits, by site
 * key: the history site-icon cache, then Favorites, then live normal tabs
 * (the start page's top-sites merge, in the same order). Built once per ask;
 * no request is ever made for these. Returns host → icon or null. */
function visitIconLookup() {
  const byKey = new Map(history.siteIconsByKey());
  for (const favorite of bookmarks.listBookmarks()) {
    const key = favorite.favicon ? topSiteKey(favorite.url) : null;
    if (key && !byKey.has(key)) byKey.set(key, favorite.favicon);
  }
  const profileId = rt().profileId;
  for (const tab of tabs.values()) {
    if (tab.profileId !== profileId || tab.private || !tab.favicon) continue;
    const key = topSiteKey(tab.url);
    if (key && !byKey.has(key)) byKey.set(key, tab.favicon);
  }
  return (host) => {
    const key = topSiteKey(`https://${host}/`);
    return (key && byKey.get(key)) || null;
  };
}

/** chrome:bang-icons: the icons already on the device for the bang rows on
 * screen, then a request to Blanc's icon server for the rest where the rules
 * allow. Whether the window's tab is private is decided here, never by the
 * overlay; a private tab reads what is held and writes nothing. */
function bangIconsFor(hosts) {
  if (!Array.isArray(hosts)) return [];
  const wanted = [...new Set(
    hosts
      .filter((host) => typeof host === 'string' && host.length > 0 && host.length <= 253)
      .map((host) => host.toLowerCase()),
  )].slice(0, MAX_BANG_ICON_HOSTS);
  const privateActive = tabs.get(rt().activeTabId)?.private === true;
  const current = settings.getSettings();
  // The person's own bangs use icons from their visits only (spec).
  const customHosts = bangIconsPolicy.customHostSet(current.customBangs, Bangs);
  const heldVisitIcon = visitIconLookup();
  const answers = [];
  const fromStore = [];
  const toAsk = [];
  for (const host of wanted) {
    const visit = heldVisitIcon(host);
    if (visit) {
      answers.push({ host, icon: visit });
      continue;
    }
    const held = customHosts.has(host) ? null : bangIcons.held(host);
    if (held) {
      answers.push({ host, icon: held.icon });
      fromStore.push(host);
    }
    toAsk.push(host);
  }
  for (const answer of answers) bangIconHostsShown.add(answer.host);
  if (!privateActive) bangIcons.touch(fromStore);
  bangIcons.request(toAsk, {
    enabled: current.bangsEnabled !== false,
    setupComplete: settings.isFirstRunComplete(),
    privateActive,
    customHosts,
  });
  return answers;
}

/** Which bangs were used goes with the history, and the bang icons with it
 * (taken together they hint at which bangs someone looked at). */
function clearRecentBangsAndIcons() {
  settings.clearRecentBangs();
  bangIcons.clear();
  for (const host of bangIconHostsShown) broadcastBangIcon(host, null);
  bangIconHostsShown.clear();
}

/** The bang settings changed (switch, the person's own bangs, recents): every
 * live window's strip and overlay redraw their hint row and picker. */
function broadcastBangsChanged() {
  forEachWindowRuntime((runtime) => {
    const payload = bangsState();
    stripSurfaces(runtime).send('bangs:changed', payload);
    if (runtime.overlayView && !runtime.overlayView.webContents.isDestroyed()) {
      runtime.overlayView.webContents.send('bangs:changed', payload);
    }
  }, { liveOnly: true });
}

/** A row's right-click choice runs in the Spaces menu that is already open. */
function sendWorkspaceAction(kind, workspaceId) {
  const wc = rt().overlayView?.webContents;
  if (wc && !wc.isDestroyed()) wc.send('overlay:workspace-action', { kind, id: workspaceId });
}
function workspaceMenuContextActions(owner) {
  const b = (fn) => bindWindowRuntime(owner, fn);
  return {
    edit: b((id) => sendWorkspaceAction('edit', id)),
    remove: b((id) => sendWorkspaceAction('delete', id)),
  };
}

// The two ad-block slash commands live here rather than inline in their IPC
// handlers so the acceptance harness can drive the REAL implementation through
// test-hook.js. A mirrored copy in the hook would leave the shipping handler
// untested — reverting it to a bare global toggle (the bug users hit) kept the
// whole suite green until these were extracted.

/**
 * The site the user is acting on. The tab model's url is main's own source of
 * truth — it is what the pill shows as the domain, and it is set synchronously
 * rather than lagging until the navigation commits the way webContents.getURL()
 * does. Both agree once a page has settled; using the model means the exception
 * these commands write is for the site the user was actually looking at, even
 * if they fire mid-load.
 */
function activeSiteHostname(tab) {
  if (!tab) return null;
  const fromModel = blockableHostname(tab.url);
  if (fromModel) return fromModel;
  try {
    return blockableHostname(tab.view.webContents.getURL());
  } catch {
    return null;
  }
}

/**
 * Reload a tab AFTER the settings write's fan-out, never inside it.
 *
 * settings.setSettings() runs onSettingsChanged synchronously: it re-wires the
 * session's ad-block handlers, reapplies theme/icon/layout, and walks every
 * tab's webContents for the WebRTC policy. Calling reload() on a webContents in
 * that same turn kills the main process outright — EXC_BREAKPOINT on
 * CrBrowserMain, reproducible on roughly a third of attempts. Neither half does
 * it alone: settings writes with no reload survive, and reloading the same view
 * with no settings write survives; only the two in one turn crash. Deferring by
 * a turn lets the fan-out settle first, and costs nothing the user can see —
 * both callers already reload asynchronously from the renderer's point of view.
 */
function reloadTabAfterSettingsFanout(tab) {
  if (liveContents(tab) && lastMainFrameMethod.get(liveContents(tab).id) === 'POST') return;
  if (!tab?.view) return;
  setImmediate(() => {
    // Re-read webContents inside the deferred turn: closing the tab in that
    // window runs closeTab's wc.close(), after which view.webContents is
    // undefined — dereferencing it here threw an uncaught TypeError that
    // killed the main process. closeTab (see its own `if (wc && ...)` guard)
    // already treats this as nullable; this path did not.
    const wc = liveContents(tab);
    if (wc && lastMainFrameMethod.get(wc.id) !== 'POST') wc.reload();
  });
}

/**
 * "/block-ads" — see resolveBlockAdsCommand: on a site "/allow-ads" excepted
 * this re-blocks that site, everywhere else it toggles blocking globally.
 * Either way the active tab reloads, since neither change reaches requests
 * already made or markup already rendered — without it the command looks inert
 * until the user reloads by hand.
 */
async function runBlockAdsCommand() {
  const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
  const current = settings.getSettings();
  const provider = blockingProviders?.forTab(tab);
  if (provider) {
    if (provider.status().phase !== 'ready') {
      settings.setSettings({ adblockEnabled: !current.adblockEnabled });
      broadcastTabs(); return { provider: 'ublock-origin' };
    }
    const id = provider.registry.idForTab(tab);
    const state = await provider.siteState(id);
    if (!state.enabled) {
      settings.setSettings({ adblockEnabled: true });
      await provider.setSite(id, tab.url, true);
    } else settings.setSettings({ adblockEnabled: !current.adblockEnabled });
    reloadTabAfterSettingsFanout(tab); broadcastTabs();
    return { provider: 'ublock-origin' };
  }
  const result = resolveBlockAdsCommand({
    hostname: activeSiteHostname(tab),
    exceptions: current.adblockExceptions,
    enabled: current.adblockEnabled,
  });
  settings.setSettings(
    result.action === 'unexcept'
      ? { adblockEnabled: result.enabled, adblockExceptions: result.exceptions }
      : { adblockEnabled: result.enabled }
  );
  reloadTabAfterSettingsFanout(tab);
  // Shield chip/popover state changed — don't wait for the reload's own
  // broadcast to reflect it.
  broadcastTabs();
  return result;
}

/**
 * "/allow-ads" — allow ads on the active tab's site, then reload it so the
 * exception actually takes effect on what's shown. The hostname is normalized
 * the same way the request path matches it, so the exception this writes is the
 * one isExcepted will find (and internal pages, which have no ads to allow, are
 * skipped rather than filed by scheme).
 */
async function runAllowAdsCommand() {
  const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
  if (!tab) return null;
  const provider = blockingProviders?.forTab(tab);
  // Recovery also works from the internal error document shown on a failed
  // navigation, without storing an exception for that document.
  if ((provider || (!tab.private && blockingProviders?.active === 'ublock-origin'))
    && (!provider || provider.status().phase !== 'ready')) {
    openSettingsSection('blocking');
    return { error: 'blocking-not-ready' };
  }
  // Check the model URL before contacting uBO: internal pages must never
  // become trusted-site entries, even while a previous page is unloading.
  const hostname = blockableHostname(tab.url);
  if (!hostname) return null;
  if (provider) {
    try {
      const id = provider.registry.idForTab(tab);
      await provider.setSite(id, tab.url, false);
    } catch {
      openSettingsSection('blocking');
      return { error: 'blocking-site-change-failed' };
    }
    reloadTabAfterSettingsFanout(tab); broadcastTabs(); return hostname;
  }
  const { adblockExceptions } = settings.getSettings();
  settings.setSettings({ adblockExceptions: [...adblockExceptions, hostname] });
  reloadTabAfterSettingsFanout(tab);
  // Shield chip/popover state changed — don't wait for the reload's own
  // broadcast to reflect it.
  broadcastTabs();
  return hostname;
}

function registerIpcHandlers() {
  darkWebsites.install();
  chromeHandle('tabs:create', (_e, url, opts) => {
    const isPrivate = !!opts?.private;
    // A blank "New Tab" (no explicit url) is normally a launchpad — keep OS
    // focus on the chrome so the address bar can take it. The island
    // footer's New-tab/Private buttons opt out with focusAddress:false: they
    // close the panel and land the user directly on the tab rather than
    // re-summoning the launchpad.
    if (!url) return openOrReuseNewTab({ private: isPrivate, focusAddress: opts?.focusAddress ?? true });
    // A url means the caller has somewhere specific to go, so focus the page
    // content. Like a plain new tab it opens ungrouped (see CLAUDE.md → Tab
    // groups); only explicit grouping moves a tab into a group.
    const id = createTab(url, { private: isPrivate });
    const focusAddress = opts?.focusAddress ?? false;
    setActiveTab(id, { focusContent: !focusAddress, focusAddress });
    return id;
  });
  chromeHandle('tabs:close', (_e, id) => closeTab(id));
  chromeHandle('tabs:reopen-closed', () => reopenClosedTab());
  chromeHandle('tabs:reopen-entry', (_e, entryId) => {
    if(reopenSharedClosedEntry(entryId))return;
    // Renderer input is a proposal: main re-resolves the id against its own
    // list; a stale or forged id is a no-op (the moveTabTo rule).
    const list = rt().closedEntries ?? [];
    const at = list.findIndex((entry) => entry.id === String(entryId));
    if (at === -1) return;
    const [entry] = list.splice(at, 1);
    reopenEntry(entry);
  });
  chromeHandle('tabs:forget-closed-entry', (_e, entryId) => forgetClosedEntry(entryId));
  chromeHandle('tabs:clear-closed', () => clearSharedClosedEntries());
  chromeHandle('tabs:group-many-by-name', (_e, ids, name) => groupTabsByName(ids, name));
  chromeHandle('tabs:select', (_e, id, mode) => selectTabRows(id, mode));
  chromeHandle('tabs:switch', (_e, id) => { clearTabSelection(); return setActiveTab(id); });
  chromeHandle('tabs:activate-from-rail', (_e, id) => { clearTabSelection(); return activateTabFromRail(id); });
  // The ⌘L row's Glance button: same split rule as the tab menu (#1441).
  chromeHandle('tabs:set-glance', (_e, id) => openTabMenuGlance(id));
  chromeHandle('tabs:open-glance-picker', (_e, query) => openGlancePicker(typeof query === 'string' ? query.slice(0, 200) : ''));
  chromeHandle('tabs:close-glance', () => closeGlance());
  chromeHandle('tabs:open-glance-as-tab', () => openGlanceAsTab());
  chromeHandle('tabs:reader-toggle', (_e, id) => windowRuntimes.runtimeForTab(id) === rt() ? toggleReaderMode(tabs.get(id)) : false);
  chromeHandle('tabs:navigate', (_e, id, url) => navigateTabToAddress(id, url));
  // Search completions are query text, not navigation targets: a suggestion
  // such as "example.com" must search for that text instead of being
  // reclassified as a bare domain by normalizeAddressInput().
  chromeHandle('tabs:search', (_e, id, query, _requestedEngine) => {
    const tab = tabs.get(id);
    if (!tab || typeof query !== 'string' || !query.trim()) return;
    // The renderer may still be showing completions returned by the previous
    // default after Settings or Profile Sync changes it. Treat its provider id
    // as display metadata only: submission always honors the current default.
    const engine = settings.currentSearchEngine();
    // A search row's text can carry a bang too (the panel shows the hint row
    // only for the typed text; a provider suggestion never contains one).
    const bang = bangResolver.resolveTyped(query, { private: tab.private });
    const target = bang ? bang.url : engine.url(query.trim());
    rt().tabsWantingAddressBarFocus.delete(id);
    if (testSearchNavigationCapture) {
      testSearchSubmission = bang
        ? { engine: 'bang', code: bang.code, query: bang.query, url: bang.url }
        : { engine: engine.id, query: query.trim(), url: target };
      return target;
    }
    // An inert tab stays as it is; the search opens beside it.
    if (tab.inert) {
      setActiveTab(createTab(target, { private: tab.private }), { focusContent: true });
      return target;
    }
    if (tab.asleep) return wakeTab(id, { navigateTo: target });
    return liveContents(tab)?.loadURL(target);
  });
  // These commands accept arbitrary ids, so each must account for a quiet
  // tab rather than assuming a WebContentsView exists.
  chromeHandle('tabs:back', (_e, id) => {
    const tab = tabs.get(id);
    if (!tab) return;
    if (readerMode.exit(tab)) return;
    if (tab.asleep) {
      const snapshot = sleepSnapshots.get(id);
      return wakeTab(id, { atIndex: snapshot ? snapshot.index - 1 : null });
    }
    return liveContents(tab)?.navigationHistory.goBack();
  });
  chromeHandle('tabs:forward', (_e, id) => {
    const tab = tabs.get(id);
    if (!tab) return;
    readerMode.exit(tab);
    if (tab.asleep) {
      const snapshot = sleepSnapshots.get(id);
      return wakeTab(id, { atIndex: snapshot ? snapshot.index + 1 : null });
    }
    return liveContents(tab)?.navigationHistory.goForward();
  });
  chromeHandle('tabs:reload', (_e, id) => {
    const tab = tabs.get(id);
    if (!tab) return;
    readerMode.exit(tab);
    if (tab.asleep) return wakeTab(id);
    const wc = liveContents(tab);
    if (wc) reloadOrRetry(wc);
  });
  chromeHandle('tabs:stop', (_e, id) => liveContents(tabs.get(id))?.stop());
  chromeHandle('tabs:move', (_e, id, target) => moveTabTo(id, target));
  chromeHandle('groups:reorder', (_e, id, beforeGroupId) => reorderGroupBefore(id, beforeGroupId));
  chromeHandle('groups:move-closed', (_e, beforeGroupId) => moveClosedSection(beforeGroupId));
  chromeHandle('groups:rename', (_e, id, name) => renameGroup(id, name));
  chromeHandle('groups:set-color', (_e, id, color) => setGroupColor(id, color));
  chromeHandle('groups:new-tab', (_e, id) => newTabInGroup(id) !== null);
  chromeHandle('groups:move-to-new-window', (_e, id) => moveGroupToNewWindow(id));
  chromeHandle('groups:space-menu', (_e, id, point) => openGroupSpaceMenu(id, point));
  chromeHandle('groups:ungroup', (_e, id) => ungroupGroup(id));
  chromeOn('overlay:drag-state', (event, active) => {
    acceptOverlayDragState(rt(), event.sender, active);
  });
  chromeHandle('tabs:set-group', (_e, id, groupId) => setTabGroup(id, groupId ?? null));
  chromeHandle('tabs:group-by-name', (_e, id, name) => groupTabByName(id, name, { adoptCase: true }));
  chromeHandle('tabs:toggle-group-collapsed', (_e, groupId) => toggleGroupCollapsed(groupId));
  chromeHandle('tabs:focus-group', (_e, groupId) => focusGroup(groupId));
  chromeHandle('tabs:close-group', (_e, groupId) => closeGroup(groupId));
  chromeHandle('tabs:toggle-bookmark', () => toggleBookmarkForActiveTab());
  chromeHandle('tabs:save-favorite', (_e, folder) => saveActiveTabAsFavorite(folder));
  chromeHandle('tabs:toggle-pinned', (_e, id) => toggleTabPinned(id));
  chromeHandle('tabs:toggle-muted', (_e, id) => toggleTabMuted(id));
  chromeHandle('tabs:duplicate', (_e, id) => duplicateTab(id));
  chromeHandle('tabs:rename', (_e, id, name) => { renameTab(id, name ?? null); });
  chromeHandle('tabs:open-page', (_e, name, section) => {
    if (name === 'settings') return openSettingsSection(section);
    // F52: /archive opens History on its Archived view.
    if (name === 'history' && section === 'archived') {
      openInternalPage('blanc://history/?view=archived');
      return;
    }
    if (['bookmarks', 'history', 'downloads', 'tab-import'].includes(name)) {
      openInternalPage(`blanc://${name}/`);
    }
  });
  // Split View (F53): the Glance header's Keep as split, and the pane headers'
  // Remove from Split and Close Split. Ids are proposals; main re-resolves them.
  chromeHandle('chrome:split-keep-glance', () => !!keepGlanceAsSplit());
  chromeHandle('chrome:split-remove', (_e, tabId) => (typeof tabId === 'string' ? removeTabFromSplit(tabId) : false));
  chromeHandle('chrome:split-close', (_e, tabId) => {
    const split = typeof tabId === 'string' ? splitForTab(rt().splits, tabId) : null;
    if (!split) return false;
    closeSplit(split.id);
    return true;
  });
  chromeHandle('tabs:get-all', () => (syncTabLayout(rt()),
    Object.assign(rt(), pruneSelection(rt(), tabLayoutList(rt()))), {
    tabs: serializeTabs(),
    selectedTabIds: [...(rt().selectedTabIds ?? [])],
    canStartGroup: !!newGroupTarget(rt()),
    activeTabId: rt().activeTabId,
    glanceTabId: activeGlanceTab()?.id ?? null,
    groups: rt().groups,
    splits: projectSplits(rt()),
    closedSlot: rt().closedSlot,
    closed: sharedClosedBand(rt()),
    tabLayout,
    verticalTabsTextSize,
    islandTabIcons,
    islandSize,
    miniWindow: rt().mini === true,
    miniWindowCanMove: !!miniWindowMoveCandidates(rt()),
    // Blanc Player's Island: its site and the line under it.
    player: playerPayload(rt()),
    ...verticalTabsMetrics(),
  }));
  chromeHandle('tabs:find', (_e, id, query, options) => {
    const tab = tabs.get(id);
    if (!tab) return;
    if (tab.asleep) return wakeTab(id); // find on the rebuilt page, never throw
    return presentationContents(tab)?.findInPage(query, options);
  });
  chromeHandle('tabs:find-stop', (_e, id) => presentationContents(tabs.get(id))?.stopFindInPage('clearSelection'));

  // The resting pill's tooltips (renderer.js). Only the strip may ask.
  chromeOn('chrome:tooltip-show', (event, raw) => {
    // A floating Island view reports window coordinates too (renderer.js
    // measures against the strip stage). The Glance card's document measures
    // against its own view, so its anchor moves by the view's origin.
    const cardView = liveGlanceCardView();
    const offset = cardView && event.sender === cardView.webContents ? cardView.getBounds() : null;
    if (event.sender !== rt().window?.webContents && !floatRoleOf(rt(), event.sender) && !offset) return;
    const anchor = raw?.anchor;
    if (offset && anchor && typeof anchor === 'object') raw = { ...raw, anchor: { ...anchor, x: Number(anchor.x) + offset.x, y: Number(anchor.y) + offset.y } };
    const request = tooltipRequest(raw);
    if (!request) {
      hidePillTooltip();
      return;
    }
    showPillTooltip(request).catch(() => hidePillTooltip());
  });
  chromeOn('chrome:tooltip-hide', (event) => {
    if (event.sender === rt().window?.webContents || floatRoleOf(rt(), event.sender)
      || event.sender === liveGlanceCardView()?.webContents) hidePillTooltip();
  });

  chromeOn('chrome:island-rect', (event, rect) => {
    // The strip beneath is the one geometry authority; float views copy it.
    if (floatRoleOf(rt(), event.sender)) return;
    const ok = rect && ['x', 'y', 'width', 'height'].every((f) => Number.isFinite(rect[f]));
    rt().islandRect = ok && rect.width > 0 ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
    rt().islandHoverCapable = rect?.hoverCapable === true;
    // Hover-open listens only over the favicon and domain, so reaching for
    // the pill's buttons, dots and chips never opens the panel over them.
    const hover = rect?.hoverRect;
    rt().islandHoverRect = rt().islandRect && hover
      && ['x', 'y', 'width', 'height'].every((f) => Number.isFinite(hover[f])) && hover.width > 0
      ? { x: hover.x, y: hover.y, width: hover.width, height: hover.height }
      : null;
    if (!rt().islandHoverCapable || !rt().islandHoverRect) suppressIslandHover();
    const popup = ublockPopups.get(rt().id);
    if (popup && event.sender === rt().window?.webContents && rect?.shieldAnchor?.trigger === 'shield') {
      popup.anchor = rect.shieldAnchor; layoutUblockPopup(popup);
    }
    if (event.sender === rt().window?.webContents && rt().overlayMode === 'shield'
        && rect?.shieldAnchor?.trigger === rt().shieldTrigger) {
      setShieldAnchor(rect.shieldAnchor);
      syncShieldAnchor();
    }
    if (event.sender === rt().window?.webContents && rt().overlayMode === 'spaces' && rect?.spacesAnchor) {
      setSpacesAnchor(rect.spacesAnchor);
      rt().overlayView?.setBounds(overlayBounds());
    }
    if (event.sender === rt().window?.webContents) {
      // Windows and Linux: where the strip draws its own window controls and
      // main-menu button, for the floating Island's copies of them.
      const box = (value) => value && ['x', 'y', 'width', 'height'].every((f) => Number.isFinite(value[f])) && value.width > 0
        ? { x: value.x, y: value.y, width: value.width, height: value.height } : null;
      rt().windowControlsRect = box(rect?.windowControlsRect);
      rt().menuButtonRect = box(rect?.menuButtonRect);
      syncIslandFloat();
    }
  });

  chromeOn('chrome:layout', (event, { height }) => {
    if (floatRoleOf(rt(), event.sender)) return;
    if (typeof height === 'number' && height > 0) {
      rt().chromeHeight = height;
      resizeActiveView();
    }
  });

  chromeOn('chrome:open-island', () => showOverlay('panel'));
  chromeOn('chrome:workspace-switcher', (_e, open) => {
    rt().workspaceSwitcherOpen = !!open;
  });
  // The "/" chip. No payload — the prefill is fixed, so nothing crosses IPC
  // that needs validating; it goes through the helper anyway so there is one
  // path that opens the panel with a prefill.
  chromeOn('chrome:open-island-commands', () => openIslandTyping('/'));
  // The vertical tabs rail's New group button: the tab menu's New Group…,
  // with the same gates (newGroupTarget), for the selection or the active tab.
  chromeOn('chrome:new-group', () => {
    const runtime = rt();
    const before = runtime.selectedTabIds ?? [];
    Object.assign(runtime, pruneSelection(runtime, tabLayoutList(runtime)));
    // A selection that changed under the click (a tab closed, or joined or
    // left a split) is shown first, so the button never acts on tabs the rail
    // doesn't show selected or on fewer than it promised.
    if (before.length > 1 && JSON.stringify(before) !== JSON.stringify(runtime.selectedTabIds ?? [])) {
      broadcastTabs();
      return;
    }
    const target = newGroupTarget(runtime);
    if (target?.ids) {
      runTabsAction('batch-group-new', {}, target.ids)
        .catch(error => console.warn('[tabs] new group failed:', error?.message ?? error));
    } else if (target) beginNewGroup(target.id);
  });
  // The pill's own keydown, when the pill holds keyboard focus.
  chromeOn('chrome:open-island-typing', (_e, char) => openIslandTyping(char));
  chromeOn('chrome:open-find', () => openFindBar());
  chromeOn('chrome:open-shield', (_e, anchor) => {
    const trigger = anchor?.trigger === 'insecure' ? 'insecure' : 'shield';
    closeUblockPopup(rt().id);
    if (rt().overlayMode === 'shield') {
      // Same control re-clicked toggles shut. A DIFFERENT control re-anchors —
      // closing there would read as the second button being broken.
      if (trigger === rt().shieldTrigger) return hideOverlay({ refocusContent: false });
      setShieldAnchor(anchor);
      rt().shieldTrigger = trigger;
      // The bounds must move NOW: updating stored state alone would pass a
      // state assertion while leaving the card visually where it was.
      syncShieldAnchor();
      stripSurfaces(rt()).send('chrome:island-state', { mode: 'shield', trigger });
      return;
    }
    const popover = activeShieldPopover();
    if (!popover) return; // no blockable host — nothing to show
    rt().shieldPopoverHost = popover.host;
    setShieldAnchor(anchor);
    rt().shieldTrigger = trigger;
    broadcastTabs(); // fresh state.shieldPopover before the overlay renders
    showOverlay('shield');
  });
  // The Island's space mark opens the Spaces menu on its own, tight around it.
  // Escape, blur, a click outside, a tab switch or a space switch close it;
  // focus returns to the mark.
  // The side list's group menu (tab group colors spec §6), beside the header
  // that opened it. The renderer's group id and header box are re-checked.
  chromeOn('chrome:open-group-menu', (_e, groupId, anchor) => {
    if (!rt().groups.some((group) => group.id === groupId)) return;
    const { width, height } = rt().window?.getContentBounds() ?? { width: 0, height: 0 };
    const inside = (value, max) => Number.isFinite(value) && value >= 0 && value <= max;
    if (!anchor || !inside(anchor.right, width) || !inside(anchor.top, height) || !inside(anchor.bottom, height)) return;
    showOverlay('group-menu', { purpose: { groupId, anchor: { right: anchor.right, top: anchor.top, bottom: anchor.bottom } } });
  });
  chromeOn('chrome:open-spaces', (_e, anchor) => {
    if (rt().overlayMode === 'spaces') return hideOverlay({ refocusContent: false }); // re-click toggles shut
    // A press that began on the open menu has already closed it (the overlay's
    // blur); its click must not open it again.
    if (anchor?.closing === true) return;
    setSpacesAnchor(anchor);
    showOverlay('spaces');
  });
  chromeHandle('chrome:blocking-provider', async (_event, provider, restart = false) => {
    const tab = tabs.get(rt().activeTabId);
    const status = blockingProviders?.status(rt().profileId);
    if (isQuitting || typeof restart !== 'boolean' || rt().overlayMode !== 'shield' || !tab || tab.private || !status) return false;
    if (provider !== 'blanc' && provider !== 'ublock-origin') return false;
    if (provider === 'ublock-origin' && !status.supported) return false;
    const previous = settings.getSettings().adblockProvider;
    settings.setSettings({ adblockProvider: provider });
    if (!settings.flushSettings()) {
      settings.setSettings({ adblockProvider: previous });
      broadcastTabs();
      return false;
    }
    broadcastTabs();
    if (restart && provider !== status.active) return restartApp();
    return true;
  });
  chromeHandle('chrome:blocking-popup', async () => {
    const tab = tabs.get(rt().activeTabId);
    if (rt().overlayMode !== 'shield' || !tab || tab.private) return false;
    const provider = blockingProviders?.forTab(tab);
    if (provider?.status().phase !== 'ready') return false;
    const anchor = { right: rt().shieldAnchorRight, center: rt().shieldAnchorCenter, bottom: rt().shieldAnchorBottom };
    hideOverlay({ refocusContent: false });
    await openUblockPopup(anchor);
    return true;
  });
  // Shield's Restart uBlock Origin: Settings' Retry, for the active tab's
  // profile, only from the open shield popover and only after uBO failed.
  chromeHandle('chrome:blocking-retry', async () => {
    const tab = tabs.get(rt().activeTabId);
    if (rt().overlayMode !== 'shield' || !tab || tab.private) return false;
    const provider = blockingProviders?.forTab(tab);
    if (provider?.status().phase !== 'failed') return false;
    try {
      await provider.retry();
    } catch {
      return false;
    }
    return provider.status().phase === 'ready';
  });
  chromeOn('chrome:open-capture', (_e, anchor) => {
    if (rt().overlayMode === 'capture') return hideOverlay({ refocusContent: false }); // re-click toggles
    if (captureRowCount() === 0) return; // chip should be hidden; nothing to show
    rt().captureAnchorRight = Number.isFinite(anchor?.right) ? anchor.right : null;
    broadcastTabs(); // fresh state.capturePopover before the overlay renders
    showOverlay('capture');
  });
  chromeOn('chrome:capture-stop', (_e, surfaceId) => stopCaptureSurface(surfaceId));
  // A click on a Ctrl+Tab card entry: only the overlay showing the card, and
  // only an id the card offered (tab-switcher.js `choose`).
  chromeOn('chrome:switcher-pick', (event, rawId) => {
    if (rt().overlayMode !== 'switcher' || event.sender !== rt().overlayView?.webContents) return;
    const id = tabs.has(rawId) ? rawId : null;
    if (id != null) tabSwitcher.choose(rt(), id);
  });
  // /copy and /copy clean: the current tab's address, as ⌘⇧C and Copy Clean Link.
  chromeOn('chrome:copy-link', (_e, clean) => {
    if (clean === true) copyCleanBrowserCommandLink(rt());
    else copyBrowserCommandLink(rt());
  });
  chromeOn('chrome:capture-focus', (_e, surfaceId) => {
    hideOverlay({ refocusContent: false });
    focusCaptureSurface(surfaceId);
  });
  chromeHandle('chrome:open-main-menu', (event, point) => {
    // The rich preload is shared with the overlay, but the visible platform
    // menu button exists only in the strip document. Keep this entry point as
    // narrow as the UI that owns it.
    // The floating Island's copy of the button sits in its own small view
    // and reports window coordinates, like the strip.
    const role = floatRoleOf(rt(), event.sender);
    if (event.sender !== rt().window?.webContents && role !== 'menu') return false;
    if (testPlatform) {
      testMainMenuRequests.push({ from: role ?? 'strip', point: point ? { x: point.x, y: point.y } : null });
      return true;
    }
    return popupPlatformMainMenu({ Menu, window: rt().window, point });
  });
  chromeHandle('chrome:set-tab-layout', (_e, layout) => setTabLayout(layout));
  chromeOn('chrome:preview-vertical-tabs-width', (_e, width) =>
    previewVerticalTabsWidth(width));
  chromeHandle('chrome:set-vertical-tabs-width', (_e, width) =>
    setVerticalTabsWidth(width));
  chromeOn('chrome:resize-split', (_e, splitId, index, axis, point) => resizeSplitAt(splitId, index, axis === 'y' ? 'y' : 'x', point));
  chromeHandle('chrome:reset-split', (_e, splitId) => resetSplitLayout(splitId));
  // The floating Glance card (glance-card-controller.js refuses a stale
  // generation and anything while no Glance is open).
  chromeHandle('chrome:glance-card-move', (_e, input) => glanceCards.move(input));
  chromeHandle('chrome:glance-card-resize', (_e, input) => glanceCards.resize(input));
  chromeHandle('chrome:glance-card-reset', (_e, input) => glanceCards.reset(input));
  chromeOn('overlay:close', (_e, reason) => hideOverlay({ reason }));
  // The overlay has drawn the expanding panel exactly over the resting pill.
  // Only now may the strip hide the pill: the two are separate views painting
  // on their own schedules, and hiding it any earlier left nothing on screen
  // until the overlay caught up. The palette keeps its pill, so panel only.
  chromeOn('overlay:panel-drawn', (event) => {
    if (event.sender !== rt().overlayView?.webContents) return;
    if (rt().overlayMode !== 'panel') return;
    stripSurfaces(rt()).send('chrome:island-covered');
  });
  chromeOn('chrome:downloads-ack', () => {
    acknowledgeDownloads();
    broadcastDownloadsActivity();
  });

  // Data + actions behind the island's slash commands and Quick Switcher.
  chromeHandle('chrome:history-list', (_e, opts) => history.listHistory(opts ?? {}));
  // F52: a private tab never sees the Archive; restore re-resolves the id
  // against the sender's own profile store, so a stale id opens nothing.
  chromeHandle('chrome:archive-list', () => (
    tabs.get(rt().activeTabId)?.private ? [] : archive.listArchive({ now: Date.now() })
  ));
  chromeHandle('chrome:archive-restore', (_e, id) => restoreArchivedEntry(typeof id === 'string' ? id : ''));
  // Spec D6: the one-time first-archive notice. A private tab never sees it;
  // View Archive and Dismiss both finish it for good.
  chromeHandle('chrome:archive-notice', () => (
    tabs.get(rt().activeTabId)?.private ? null : archive.pendingNotice()
  ));
  chromeHandle('chrome:archive-notice-done', (_e, action) => {
    const finished = archive.finishNotice();
    if (action === 'view') openInternalPage('blanc://history/?view=archived');
    return finished;
  });
  chromeHandle('chrome:favorites-list', () => bookmarks.listBookmarks());
  chromeHandle('chrome:remote-tabs-list', () => knownRemoteDevices());
  chromeHandle('chrome:send-targets', () => knownSendTargets());
  chromeHandle('chrome:send-tab', (_e, tabId, deviceId) => sendTabToDevice(tabId, deviceId));
  chromeHandle('chrome:sent-list', () => knownSentItems());
  chromeHandle('chrome:sent-open', (_e, id) => openSentItem(id));
  chromeHandle('chrome:sent-dismiss', (_e, id) => dismissSentItem(id));
  chromeHandle('chrome:rename-device', (_e, id, name) => sync.renameRemoteDevice(id, name, knownRemoteDevices()));
  if (ONE_PASSWORD_AVAILABLE) {
    chromeHandle('chrome:onepassword-fill', () => fillLoginFromOnePassword());
  }

  // Named Workspaces. Per the locked spec, Patron only ever ADDS: list/open/
  // rename/remove stay fully usable on a lapsed Patron (it's the user's own
  // data), so save-as and create-blank are the ONLY handlers that re-check
  // entitlement. Open and create accept only a main-issued decision token
  // or the non-destructive new-window alternative. chromeHandle makes rt() and
  // namedWorkspaces' ambient local-profile context resolve to the REQUESTING
  // window/profile rather than whichever window last ran — a raw
  // ipcMain.handle would silently read/write the wrong profile's
  // workspaces.json.
  chromeOn('chrome:workspaces-cancel', () => workspaceController.cancel(rt()));
  chromeHandle('chrome:workspaces-list', () => workspacesProjection());
  chromeHandle('chrome:workspaces-create-with-link', (_e, name, identity) => createSpaceWithLink(name, identity));
  chromeHandle('chrome:workspaces-create-with-tabs', (_e, name, identity, ids) => createSpaceWithTabs(name, identity, ids));
  chromeHandle('chrome:workspaces-create-with-tab', (_e, name, identity, id) => createSpaceWithTab(name, identity, id));
  chromeHandle('chrome:workspaces-save-as', (_e, name, identity) => {
    const result = saveCurrentWindowAsWorkspace(rt(), name, {
      color: typeof identity?.color === 'string' ? identity.color : undefined,
      symbol: typeof identity?.symbol === 'string' ? identity.symbol : undefined,
    });
    if (!result.ok) {
      // The workspace file and session file are separate atomic stores. If the
      // first commit landed, return the saved row with an honest partial-success
      // error instead of inviting an impossible same-name retry.
      if (result.workspaceId) {
        broadcastWorkspacesUpdated();
        return { ...result, ...workspacesProjection() };
      }
      return result;
    }
    broadcastWorkspacesUpdated();
    noteSpaceCreated();
    // Only the new id crosses the wire, never result.workspace itself.
    return { ok: true, workspaceId: result.workspace.id, ...workspacesProjection() };
  });
  chromeHandle('chrome:workspaces-open', (_e, id, opts) => {
    // A mini window (#1138) holds no Space. Its Spaces menu's move mode
    // (`move`) files its tabs into one of its profile's (#1734); a Space
    // picked by name (the Quick Switcher, /space) is gone to, any profile's,
    // and nothing moves (#1734 part 2).
    if (rt().mini) {
      if (opts?.move === true) return otherProfileTarget(opts) ? { ok: false, error: 'busy' } : { ...moveMiniWindowToSpace(rt(), id, null, { showError: false }), ...workspacesProjection() };
      const mini = rt();
      const { result: went } = openSpaceInProfile({ profileId: otherProfileTarget(opts) ?? mini.profileId, spaceId: id });
      if (went.ok) { hideOverlay({ refocusContent: false }); closeMiniWindowIfUntouched(mini); }
      return went.ok ? { ...went, ...workspacesProjection() } : went;
    }
    // Another profile's Space opens in a window of that profile; this window
    // and its tabs are never touched (spec 2026-11-19 D1).
    const otherProfile = otherProfileTarget(opts);
    if (otherProfile) {
      const { result: opened } = openSpaceInProfile({ profileId: otherProfile, spaceId: id });
      settleElsewhere(opened);
      return opened.ok ? { ...opened, ...workspacesProjection() } : opened;
    }
    const result = switchWindowToWorkspace(rt(), id, { decision: typeof opts?.decision === 'string' ? opts.decision : null, newWindow: opts?.newWindow === true });
    // {ok:false, error:'not-found'}, the scratch guard's
    // {ok:false, error:'unsaved-scratch', tabCount}, or the honest
    // {ok:false, action:'focus', windowId} report when the bound window
    // couldn't be recreated — none of these carry a workspace record.
    if (!result.ok) return result;
    settleElsewhere(result);
    broadcastWorkspacesUpdated();
    return { ...result, ...workspacesProjection() };
  });
  chromeHandle('chrome:workspaces-create-blank', (_e, name, opts) => {
    // New Space… from a mini window makes the Space with its tabs (#1734).
    if (rt().mini) {
      if (opts?.move !== true || otherProfileTarget(opts)) return { ok: false, error: 'busy' };
      return { ...moveMiniWindowToSpace(rt(), null, { name,
        color: typeof opts?.color === 'string' ? opts.color : undefined,
        symbol: typeof opts?.symbol === 'string' ? opts.symbol : undefined }, { showError: false }), ...workspacesProjection() };
    }
    const otherProfile = otherProfileTarget(opts);
    if (otherProfile) {
      const made = createSpaceInProfile(otherProfile, name, {
        color: typeof opts?.color === 'string' ? opts.color : undefined,
        symbol: typeof opts?.symbol === 'string' ? opts.symbol : undefined,
      });
      settleElsewhere(made);
      return made.ok || made.workspaceId ? { ...made, ...workspacesProjection() } : made;
    }
    const result = createBlankWorkspaceAndSwitch(rt(), name, {
      decision: typeof opts?.decision === 'string' ? opts.decision : null,
      newWindow: opts?.newWindow === true,
      color: typeof opts?.color === 'string' ? opts.color : undefined,
      symbol: typeof opts?.symbol === 'string' ? opts.symbol : undefined,
    });
    if (!result.ok) {
      if (result.workspaceId) {
        broadcastWorkspacesUpdated();
        return { ...result, ...workspacesProjection() };
      }
      return result;
    }
    settleElsewhere(result);
    broadcastWorkspacesUpdated();
    noteSpaceCreated();
    return { ...result, ...workspacesProjection() };
  });
  chromeHandle('chrome:workspaces-remove', (_e, id) => {
    const result = removeNamedWorkspace(id);
    if (!result.ok) return result; // {ok:false, error:'not-found'}
    broadcastWorkspacesUpdated();
    return { ok: true, ...workspacesProjection() };
  });
  chromeHandle('chrome:workspaces-update', (_e, id, patch) => {
    if(patch?.ackRecovery===true&&isSharedSpacesOffered()&&rt().profileId===DEFAULT_PROFILE_ID){const store=sharedSpaceState.rebind(sync.sharedContext().accountId);store.update(data=>{data.recoveryNoticeSeen=true;});if(!store.flush())return {ok:false,error:'storage-failed'};broadcastWorkspacesUpdated();return {ok:true,...workspacesProjection()};}
    const result = namedWorkspaces.update(id, {
      ...(typeof patch?.name === 'string' ? { name: patch.name } : {}),
      ...(typeof patch?.color === 'string' ? { color: patch.color } : {}),
      ...(typeof patch?.symbol === 'string' ? { symbol: patch.symbol } : {}),
    });
    if (!result.ok) return result; // not-found | invalid-name | duplicate-name | invalid-color | invalid-symbol
    if(!sharedSharing.metadata(result.workspace??namedWorkspaces.get(id),patch??{}))return {ok:false,error:'storage-failed'};
    broadcastWorkspacesUpdated();
    return { ok: true, ...workspacesProjection() };
  });
  chromeHandle('chrome:workspaces-undo-remove', (_e, id) => {
    const result = undoRemoveNamedWorkspace(id);
    if (!result.ok) return result;
    broadcastWorkspacesUpdated();
    return { ok: true, ...workspacesProjection() };
  });

  for (const [channel, operation] of [
    ['chrome:workspaces-restore', (id) => {const result=namedWorkspaces.restore(id);return result.ok&&!sharedSharing.restored(id)?{ok:false,error:'storage-failed'}:result;}],
    ['chrome:workspaces-forget', (id) => namedWorkspaces.forget(id)],
    // The model refuses a negative or non-integer index (invalid-index).
    ['chrome:workspaces-move-to', (id, index) => namedWorkspaces.moveTo(id, index)],
  ]) {
    chromeHandle(channel, (_event, ...args) => {
      const result = operation(...args);
      if (!result.ok) return result;
      if(channel==='chrome:workspaces-move-to'&&!sharedSharing.reorder())return {ok:false,error:'storage-failed'};
      broadcastWorkspacesUpdated();
      return { ok: true, ...workspacesProjection() };
    });
  }
  namedWorkspaces.setStatusObserver(() => broadcastWorkspacesUpdated());

  chromeHandle('chrome:search-suggestions', async (event, query) => {
    const currentSettings = settings.getSettings();
    const engine = settings.currentSearchEngine();
    const response = { engine: engine.id, label: engine.label, suggestions: [] };

    searchSuggestionRequests.get(event.sender)?.abort();

    // The opt-out and private tabs are hard stops at the trusted main-process
    // boundary. Path/URL/credential-shaped input is independently rejected by
    // searchSuggestionService before its fetch implementation can run. Exact-
    // query search still works; only live provider suggestions pause.
    const tab = rt().activeTabId ? tabs.get(rt().activeTabId) : null;
    // Bang-shaped text (known or not, bangs on or off) never reaches the
    // suggestion service: the words beside a bang are meant for one site.
    if (
      !settings.isFirstRunComplete() ||
      !currentSettings.searchSuggestions ||
      !tab ||
      tab.private ||
      bangResolver.hasBangToken(query)
    ) return response;

    const controller = new AbortController();
    searchSuggestionRequests.set(event.sender, controller);

    try {
      response.suggestions = await searchSuggestionService.get({
        engine: engine.id,
        query,
        locale: app.getLocale(),
        fetchImpl: testSearchSuggestionFixture
          ? async (url, options) => {
            testSearchSuggestionRequests.push({
              engine: engine.id,
              query: typeof query === 'string' ? query.trim() : '',
              url,
              credentials: options?.credentials ?? null,
            });
            return {
              ok: true,
              headers: { get: () => null },
              text: async () => JSON.stringify([query, testSearchSuggestionFixture]),
            };
          }
          : tab.view.webContents.session.fetch.bind(tab.view.webContents.session),
        signal: controller.signal,
      });
      // A sync merge can change the default engine while this request is in
      // flight. Never label old-provider completions as if they belong to the
      // newly selected engine; the next keystroke will fetch the fresh set.
      const latestSettings = settings.getSettings();
      const latestEngine = settings.currentSearchEngine();
      if (
        !settings.isFirstRunComplete() ||
        !latestSettings.searchSuggestions ||
        latestEngine.id !== engine.id
      ) {
        return { engine: latestEngine.id, label: latestEngine.label, suggestions: [] };
      }
      return response;
    } finally {
      if (searchSuggestionRequests.get(event.sender) === controller) {
        searchSuggestionRequests.delete(event.sender);
      }
    }
  });
  chromeHandle('chrome:history-clear', () => {
    history.clearHistory();
    // Archived tabs are browsing history too (F52).
    archive.clearArchive();
    clearSessionMeta();
    // Which bangs were used goes with the history (the History page's own
    // clear does the same through onHistoryCleared).
    clearRecentBangsAndIcons();
  });
  chromeHandle('chrome:bangs', () => bangsState());
  chromeHandle('chrome:bang-icons', (_event, hosts) => bangIconsFor(hosts));
  chromeHandle('chrome:adblock-toggle', () => runBlockAdsCommand());
  chromeHandle('chrome:adblock-exempt-active', () => runAllowAdsCommand());
  chromeHandle('chrome:dark-site-active', () => {
    const result = darkWebsites.runDarkSiteCommand(rt().activeTabId ? tabs.get(rt().activeTabId) : null);
    // A private tab's choice changes no setting, so refresh the shield
    // popover's Dark website switch here.
    if (result) broadcastTabs();
    return result;
  });
  chromeHandle('chrome:route-active', (_event, mode) => routeActiveSite(mode));
  chromeHandle('chrome:site-info-forget-certificate-exception', () => forgetActiveCertificateException());
  chromeHandle('chrome:sleep-background-tabs', () => sleepBackgroundTabsNow());
  // Mini Window (#1138): the Island's Open in Blanc keeps this window.
  chromeHandle('chrome:mini-keep', () => keepMiniWindow(rt()));
  // Blanc Player's Island (player-surface.js lists these for Player only).
  chromeOn('chrome:player-notice-action', () => { if (isPlayer()) rt().playerNotice?.run?.(); });
  // Switch to tabs elsewhere (#1734 part 2): never while a private tab is
  // in front, as the Archive (F52).
  chromeHandle('chrome:mini-switch-tabs', () => {
    const runtime = rt();
    if (!runtime.mini || tabs.get(runtime.activeTabId)?.private) return [];
    return miniSwitch.miniSwitchRows(miniSwitchInputs(runtime));
  });
  chromeHandle('chrome:mini-switch-go', (_e, key) => goToMiniSwitchTab(rt(), key));
  chromeHandle('chrome:invite-friend', () => inviteFriendNow());
  chromeHandle('chrome:cycle-theme', (_event, requestedTheme) => {
    const order = ['system', 'light', 'dark'];
    const current = settings.getSettings().theme;
    const requested = typeof requestedTheme === 'string'
      ? requestedTheme.trim().toLowerCase()
      : '';
    // Bare /theme keeps the original cycle behavior. An explicit argument is
    // authoritative; invalid arguments are a no-op instead of unexpectedly
    // advancing to some other appearance.
    const next = requested
      ? (order.includes(requested) ? requested : current)
      : order[(order.indexOf(current) + 1) % order.length];
    if (next !== current) settings.setSettings({ theme: next });
    return next;
  });

  chromeOn('window:minimize', () => rt().window?.minimize());
  chromeOn('window:maximize', () => (rt().window?.isMaximized() ? rt().window.unmaximize() : rt().window?.maximize()));
  chromeOn('window:close', () => rt().window?.close());
}

// The native menu's dynamic content (tab list, favorites list, Pin/Mute/
// Add-to-Favorites labels) must stay live, but must NOT rebuild at the
// high frequency page-load events (title/favicon/navigation) fire at —
// see the discrete mutation functions below, which call this explicitly.
// Debounced (not called on every invocation immediately) so several
// mutations in quick succession — e.g. closeGroup closing several tabs
// in a loop — still only rebuild once.
let menuRebuildTimer = null;
function scheduleMenuRebuild() {
  if (menuRebuildTimer) return;
  menuRebuildTimer = setTimeout(() => {
    menuRebuildTimer = null;
    buildMenu(focusedRuntime ?? primaryRuntime);
  }, 100);
}

/** Native-menu items for every open tab in cluster order (matching the pill
 * and panel switcher), with pins first within their own cluster. Clicking jumps to it.
 * Titles/domains reflect state as of the last menu rebuild, not the
 * current instant — see the Global Constraints note on this. */
function tabMenuItems(owner = rt()) {
  // Private tabs leave no trace anywhere else in the app (history, session,
  // favorites) — the native menu must not be the one place that leaks a
  // private tab's real title/domain.
  // Resolve to tabs here, once. The rebuild is debounced by 100ms, so
  // clusterSlots() can still name a tab that has since closed — and dropping
  // that id has to happen BEFORE anything reads the tab, or it takes the whole
  // main process down. It did: `tabs.get(id)?.private` let a missing tab
  // through (not private, therefore keep) and the next line dereferenced it.
  const openTabs = clusterSlots()
    .flatMap((slot) => slot.tabIds)
    .map((id) => [id, tabs.get(id)])
    .filter(([, tab]) => tab && !tab.private);
  return openTabs.map(([id, tab]) => {
    const group = tab.groupId ? rt().groups.find((g) => g.id === tab.groupId) : null;
    let domain = tab.url;
    try {
      domain = new URL(tab.url).hostname || tab.url;
    } catch {
      /* not a parseable URL (blank tab, blanc:// page) — show it as-is */
    }
    const label = `${displayTitle(tab) || mainI18n.t('tab.untitled')} — ${domain}${group ? ` (${group.name})` : ''}`;
    return {
      label: escapeMenuLabel(label.length > 120 ? `${label.slice(0, 119)}…` : label),
      type: 'checkbox',
      checked: id === rt().activeTabId,
      click: bindWindowRuntime(owner, () => setActiveTab(id)),
    };
  });
}

/** Double a literal '&' so native menus on Windows/Linux don't swallow it as
 * an Alt-mnemonic (macOS has no mnemonics). Apply to every menu label built
 * from user content — tab/favorite titles and folder names. */
const escapeMenuLabel = (label) => (process.platform === 'darwin' ? label : label.replace(/&/g, '&&'));

/** Native Favorites-menu items: folders as nested submenus and favorites
 * as items, in the order the Favorites manager shows (F63). */
function favoritesMenuItems(owner = rt()) {
  const cut = (text) => escapeMenuLabel(text.length > 120 ? `${text.slice(0, 119)}…` : text);
  const toItem = (entry) => {
    if (entry.kind === 'separator') return { type: 'separator' };
    if (entry.kind === 'folder') return { label: cut(entry.name), submenu: entry.children.map(toItem) };
    const { url, title } = entry.item;
    return { label: cut(title || url), click: bindWindowRuntime(owner, () => setActiveTab(createTab(url))) };
  };
  return bookmarks.getMenuModel().map(toItem);
}

// --- Keyboard shortcuts inventory (Help → Keyboard Shortcuts page) ---

/** 'Alt+CmdOrCtrl+Left' → '⌥⌘←' on macOS, 'Alt+Ctrl+Left' elsewhere —
 * same per-platform glyph convention the overlay uses. */
function formatAccelerator(accelerator) {
  const parts = String(accelerator).split('+');
  const key = parts.pop();
  const KEYS = { Left: '←', Right: '→', Up: '↑', Down: '↓', Plus: '+' };
  const label = KEYS[key] ?? key;
  if (process.platform !== 'darwin') {
    // Modifier words in the interface language (Ctrl is “Strg” in German).
    const ctrl = mainI18n.t('key.ctrl');
    const OTHER = { CmdOrCtrl: ctrl, CommandOrControl: ctrl, Control: ctrl, Ctrl: ctrl, Alt: mainI18n.t('key.alt'), Shift: mainI18n.t('key.shift') };
    return [...parts.map((m) => OTHER[m] ?? m), label].join('+');
  }
  const MAC = {
    CmdOrCtrl: '⌘', CommandOrControl: '⌘', Command: '⌘', Cmd: '⌘',
    Control: '⌃', Ctrl: '⌃', Alt: '⌥', Option: '⌥', Shift: '⇧',
  };
  const order = ['⌃', '⌥', '⇧', '⌘'];
  const mods = parts.map((m) => MAC[m] ?? m).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return [...mods, label].join('');
}

/** Rows for blanc://shortcuts/, read from the LIVE application menu so the
 * page can never drift from the real bindings, plus static extras for the
 * island's non-menu keys. Hidden items (silent aliases like ⌘=) are
 * skipped; the nine ⌘1–9 items collapse into one row. */
function listShortcuts() {
  const rows = [];
  let collapsedTabJumps = false;
  // Walk each top-level menu's whole tree, not just its first level, so an
  // accelerator nested inside a submenu (e.g. Help → Keyboard Shortcuts →
  // Show All Shortcuts…, ⌘/) is still catalogued.
  const collect = (items, category) => {
    for (const item of items ?? []) {
      if (item.submenu) { collect(item.submenu.items, category); continue; }
      if (!item.accelerator || item.visible === false) continue;
      if (/^CmdOrCtrl\+[1-9]$/.test(item.accelerator)) {
        if (!collapsedTabJumps) {
          collapsedTabJumps = true;
          rows.push({ category, label: mainI18n.t('menu.tabOrGroupRange'), keys: `${formatAccelerator('CmdOrCtrl+1')}–9` });
        }
        continue;
      }
      const definition = item.id?.startsWith('browser-')
        ? browserCommandDefinition(item.id.slice('browser-'.length)) : null;
      const bindings = definition ? [definition.primary, ...definition.aliases] : [item.accelerator];
      rows.push({ category, label: menuLabelText(item.label), keys: bindings.map(formatAccelerator).join(' / ') });
    }
  };
  for (const top of Menu.getApplicationMenu()?.items ?? []) {
    collect(top.submenu?.items, menuLabelText(top.label));
  }
  const modifier = process.platform === 'darwin' ? '⌘' : `${mainI18n.t('key.ctrl')}+`;
  const island = mainI18n.t('shortcuts.island');
  rows.push(
    { category: island, label: mainI18n.t('shortcuts.dismiss'), keys: mainI18n.t('key.escape') },
    { category: island, label: mainI18n.t('shortcuts.submit'), keys: mainI18n.t('key.return') },
    { category: island, label: mainI18n.t('shortcuts.backgroundLink'), keys: mainI18n.t('key.click', { modifier }) },
  );
  return rows;
}

// The Help menu's slash-command reference: each command's reference spelling
// and its catalog key, in the registry's order (copy:check verifies both
// against copy/slash-commands.json).
const SLASH_COMMANDS = [
  ['/favorites', 'slash.favorites.hint'],
  ['/bring-tabs', 'slash.bringTabs.hint'],
  ['/save [folder]', 'slash.save.doc'],
  ['/history', 'slash.history.hint'],
  ['/archive', 'slash.archive.hint'],
  ['/downloads', 'slash.downloads.hint'],
  ['/settings', 'slash.settings.hint'],
  ['/sync', 'slash.sync.hint'],
  ['/clear', 'slash.clear.hint'],
  ['/new', 'slash.new.hint'],
  ['/private', 'slash.private.hint'],
  ['/close', 'slash.close.hint'],
  ['/reopen', 'slash.reopen.hint'],
  ['/pin', 'slash.pin.hint'],
  ['/mute', 'slash.mute.hint'],
  ['/sleep', 'slash.sleep.hint'],
  ['/rename [name]', 'slash.rename.doc'],
  ['/group <name>', 'slash.group.doc'],
  ['/ungroup', 'slash.ungroup.hint'],
  ['/close-group', 'slash.closeGroup.hint'],
  ['/send <device>', 'slash.send.doc'],
  ['/copy [clean]', 'slash.copy.doc'],
  ['/reader', 'slash.reader.hint'],
  ['/find', 'slash.find.hint'],
  ['/block-ads', 'slash.blockAds.hint'],
  ['/allow-ads', 'slash.allowAds.hint'],
  ['/dark-site', 'slash.darkSite.hint'],
  ['/route [off]', 'slash.route.doc'],
  ['/1password', 'slash.1password.hint'],
  ['/theme [system|light|dark]', 'slash.theme.doc'],
  ['/patron', 'slash.patron.hint'],
  ['/space', 'slash.space.hint'],
  ['/glance <text>', 'slash.glance.doc'],
  ['/invite', 'slash.invite.hint'],
];

// A hand-picked subset of the full inventory (blanc://shortcuts/, via
// listShortcuts()) for a quick reference right in the Help menu — not
// exhaustive by design, "Show All Shortcuts…" links to the rest.
// This chord is deliberately macOS-only: Ctrl+Alt is AltGr on international
// Windows/Linux layouts, where Ctrl+Alt+Z may be ordinary text input.
const LAST_ACTIVE_TAB_ACCELERATOR = menuAccelerator('switch-last-active-tab');
// macOS-only for the same reason: Ctrl+Alt+Shift+C is AltGr+Shift+C on
// international layouts, which types a character (Ć on Polish keyboards).
const COPY_CLEAN_LINK_ACCELERATOR = menuAccelerator('copy-clean-link');
const ONE_PASSWORD_ACCELERATOR = onePasswordAccelerator();
// [catalog key, accelerator]; labels are translated when the menu is built.
const COMMON_KEYSTROKES = [
  ['menu.newWindow', 'CmdOrCtrl+N'],
  ['menu.newTab', 'CmdOrCtrl+T'],
  ['menu.newPrivateTab', 'CmdOrCtrl+Shift+N'],
  ['menu.closeTab', 'CmdOrCtrl+W'],
  ['menu.reopenClosedTab', 'CmdOrCtrl+Shift+T'],
  ['menu.searchCommands', 'CmdOrCtrl+L'],
  ['menu.findInPage', 'CmdOrCtrl+F'],
  ['tabMenu.copyLink', 'CmdOrCtrl+Shift+C'],
  ...(COPY_CLEAN_LINK_ACCELERATOR
    ? [['menu.copyCleanLink', COPY_CLEAN_LINK_ACCELERATOR]]
    : []),
  ...(ONE_PASSWORD_ACCELERATOR
    ? [['menu.fillOnePassword', ONE_PASSWORD_ACCELERATOR]]
    : []),
  ['menu.toggleVerticalTabs', menuAccelerator('toggle-vertical-tabs')],
  ['menu.toggleGlance', menuAccelerator('toggle-glance')],
  ...(LAST_ACTIVE_TAB_ACCELERATOR
    ? [['menu.switchLastTab', LAST_ACTIVE_TAB_ACCELERATOR]]
    : []),
  ['menu.nextTab', 'Ctrl+Tab'],
  ['menu.previousTab', 'Ctrl+Shift+Tab'],
  ['menu.nextTabInGroup', 'Alt+CmdOrCtrl+Right'],
  ['menu.previousTabInGroup', 'Alt+CmdOrCtrl+Left'],
  ['menu.nextGroup', 'Alt+CmdOrCtrl+Down'],
  ['menu.previousGroup', 'Alt+CmdOrCtrl+Up'],
];

function buildMenu(runtime = focusedRuntime ?? primaryRuntime) {
  return withWindowRuntime(runtime, () => buildMenuForRuntime(runtime));
}

function buildMenuForRuntime(runtime) {
  const isMac = process.platform === 'darwin';
  // On Windows/Linux native menus a lone "&" marks the next char as an Alt
  // mnemonic and is swallowed; a literal ampersand must be doubled. macOS
  // has no mnemonics, so leave labels untouched there.
  const mn = escapeMenuLabel; // literal '&' → '&&' on Win/Linux; see helper
  const t = mainI18n.t;
  const favItems = favoritesMenuItems(runtime); // computed once; drives the separator below
  const profileItems = localProfiles.listLocalProfiles()
    .filter((profile) => !profileDeletions.hasPendingProfileDeletion(profile.id))
    .map((profile) => ({
    label: profile.name,
    type: 'checkbox',
    checked: profile.id === runtime.profileId,
    click: () => openExistingProfileWindow(profile.id),
  }));
  // Every native click: handler is wrapped here — Electron invokes menu
  // clicks from outside any JS causality chain our own bound roots created,
  // so each one must re-establish the runtime context at invocation time
  // (same reasoning as the tab-webContents listeners above).
  const bound = (fn) => bindWindowRuntime(runtime, fn);
  const command = (id) => {
    const definition = browserCommandDefinition(id);
    return {
      id: `browser-${id}`,
      label: mn(t(definition.labelKey)),
      accelerator: definition.primary,
      // In most-recent order the press must reach the page unconsumed, so the
      // menu shows Ctrl+Tab without registering it (or every Tab steps twice).
      ...(recentTabOrder() && (id === 'next-tab' || id === 'previous-tab') ? { registerAccelerator: false } : {}),
      click: (_item, window, event) => {
        const target = window
          ? windowRuntimes.all().find(candidate => candidate.window === window)
          : focusedRuntime ?? runtime;
        if (!target) return;
        bindWindowRuntime(target, () => {
          if (isMac && event?.triggeredByAccelerator && recentTabOrder() && (id === 'next-tab' || id === 'previous-tab')) {
            stepMacTabSwitchKey(target, id, null);
            return;
          }
          const handled = executeBrowserCommand(id, target);
          observeBrowserCommand({ id, runtimeId: target.id, webContentsId: null, handled });
        })();
      },
    };
  };
  const appMenu = isMac
    ? [{
        label: app.name,
        submenu: [
          { label: t('menu.app.about', { app: app.name }), click: bound(() => showAboutPanel({ app, t })) },
          { label: t('menu.checkForUpdates'), click: bound(checkForUpdatesManually) },
          { type: 'separator' },
          { role: 'services', label: t('menu.app.services') },
          { type: 'separator' },
          { role: 'hide', label: t('menu.app.hide', { app: app.name }) },
          { role: 'hideOthers', label: t('menu.app.hideOthers') },
          { role: 'unhide', label: t('menu.app.unhide') },
          { type: 'separator' },
          { role: 'quit', label: t('menu.app.quit', { app: app.name }) },
        ],
      }]
    : [];
  const template = [
    ...appMenu,
    {
      label: t('menu.file'),
      submenu: [
        command('new-window'),
        // Mini Window (#1138): a small window that isn't saved; "Open in
        // Blanc" (shown in one) keeps it as an ordinary window.
        { label: t('menu.newMiniWindow'), click: bound(() => openMiniWindow()) },
        ...(runtime.mini ? [
          { label: t('mini.openInBlanc'), click: bound(() => keepMiniWindow(runtime)) },
          { label: t('mini.moveToSpace.menu'), submenu: miniWindowSpaceMenu(runtime) },
        ] : []),
        { label: t('menu.newProfileWindow'), click: bound(() => openNewProfileWindow()) },
        command('new-tab'),
        command('new-private-tab'),
        command('close-tab'),
        {
          ...command('reopen-tab'),
          enabled: (runtime.closedEntries?.length ?? 0) > 0,
        },
        { id: 'print', label: t('menu.print'), accelerator: menuAccelerator('print'), click: bound(() => presentationContents(browserCommandTab(rt()))?.print()) },
        { type: 'separator' },
        command('downloads'),
        command('settings'),
        { type: 'separator' },
        ...(isMac ? [] : [{ label: t('menu.checkForUpdates'), click: bound(checkForUpdatesManually) }, { type: 'separator' }]),
        // Electron's own labels for these roles: Close Window; Exit on Windows, Quit on Linux.
        isMac ? { role: 'close', label: t('menu.closeWindow'), accelerator: menuAccelerator('close-window') }
          : { role: 'quit', label: t(process.platform === 'win32' ? 'menu.exit' : 'menu.quit') },
      ],
    },
    {
      label: t('menu.profiles'),
      submenu: [
        { label: t('menu.newProfileWindow'), click: bound(() => openNewProfileWindow()) },
        { label: t('menu.manageProfiles'), click: bound(() => openInternalPage('blanc://settings/#group-profiles')) },
        { type: 'separator' },
        ...profileItems,
      ],
    },
    // Required for copy/paste/undo to work in inputs. Spelled out (the same
    // items Electron's editMenu role builds on each platform) so every label
    // can be translated; each item keeps its native role.
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') },
        { role: 'redo', label: t('menu.redo') },
        { type: 'separator' },
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        command('copy-link'),
        {
          id: 'copy-clean-link',
          label: mn(t('menu.copyCleanLink')),
          ...(COPY_CLEAN_LINK_ACCELERATOR
            ? { accelerator: COPY_CLEAN_LINK_ACCELERATOR }
            : {}),
          click: (_item, window) => {
            const target = window
              ? windowRuntimes.all().find(candidate => candidate.window === window)
              : focusedRuntime ?? runtime;
            if (target) bindWindowRuntime(target, () => copyCleanBrowserCommandLink(target))();
          },
        },
        { role: 'paste', label: t('menu.paste') },
        ...(isMac ? [
          { role: 'pasteAndMatchStyle', label: t('menu.pasteAndMatchStyle') },
          { role: 'delete', label: t('menu.delete') },
          { role: 'selectAll', label: t('menu.selectAll') },
          { type: 'separator' },
          {
            label: t('menu.substitutions'),
            submenu: [
              { role: 'showSubstitutions', label: t('menu.showSubstitutions') },
              { type: 'separator' },
              { role: 'toggleSmartQuotes', label: t('menu.smartQuotes') },
              { role: 'toggleSmartDashes', label: t('menu.smartDashes') },
              { role: 'toggleTextReplacement', label: t('menu.textReplacement') },
            ],
          },
          {
            label: t('menu.speech'),
            submenu: [
              { role: 'startSpeaking', label: t('menu.startSpeaking') },
              { role: 'stopSpeaking', label: t('menu.stopSpeaking') },
            ],
          },
        ] : [
          { role: 'delete', label: t('menu.delete') },
          { type: 'separator' },
          { role: 'selectAll', label: t('menu.selectAll') },
        ]),
      ],
    },
    {
      label: t('menu.view'),
      submenu: [
        command('address'),
        command('find'),
        { label: t('reader.title'), click: bound(() => toggleReaderMode(browserCommandTab(rt()))) },
        ...(ONE_PASSWORD_AVAILABLE ? [{
          label: t('menu.fillOnePassword'),
          accelerator: menuAccelerator('fill-onepassword'),
          click: bound(fillLoginFromOnePassword),
        }] : []),
        command('back'),
        command('forward'),
        command('reload'),
        command('hard-reload'),
        { id: 'zoom-in', label: t('menu.zoomIn'), accelerator: menuAccelerator('zoom-in'), click: bound(() => zoomActiveTab(1)) },
        // Plus requires Shift on most keyboards; Cmd/Ctrl+= is the common alternate, bound silently to the same action.
        { label: t('menu.zoomIn'), accelerator: menuAccelerator('zoom-in-alternate'), visible: false, click: bound(() => zoomActiveTab(1)) },
        { id: 'zoom-out', label: t('menu.zoomOut'), accelerator: menuAccelerator('zoom-out'), click: bound(() => zoomActiveTab(-1)) },
        { id: 'zoom-reset', label: t('menu.actualSize'), accelerator: menuAccelerator('zoom-reset'), click: bound(resetZoomForActiveTab) },
        { type: 'separator' },
        {
          id: 'toggle-vertical-tabs',
          label: t('menu.toggleVerticalTabs'),
          accelerator: menuAccelerator('toggle-vertical-tabs'),
          click: bound(toggleTabLayout),
        },
        {
          label: t('menu.tabLayout'),
          submenu: [
            {
              label: t('menu.layoutIsland'),
              type: 'radio',
              checked: tabLayout === 'island',
              click: bound(() => setTabLayout('island')),
            },
            {
              label: t('menu.layoutVertical'),
              type: 'radio',
              checked: tabLayout === 'vertical',
              click: bound(() => setTabLayout('vertical')),
            },
          ],
        },
        {
          id: 'toggle-island-autohide',
          label: t('menu.autoHideIsland'),
          type: 'checkbox',
          checked: islandAutoHide,
          accelerator: menuAccelerator('toggle-island-autohide'),
          click: bound(toggleIslandAutoHide),
        },
        {
          id: 'toggle-glance',
          label: t(activeGlanceTab() ? 'menu.closeGlance' : 'menu.openGlance'),
          accelerator: menuAccelerator('toggle-glance'),
          click: bound(toggleGlance),
        },
        { type: 'separator' },
        { role: 'toggleDevTools', label: t('menu.toggleDevTools') },
      ],
    },
    {
      label: t('menu.tabs'),
      submenu: [
        {
          id: 'switch-last-active-tab',
          label: t('menu.switchLastTab'),
          ...(LAST_ACTIVE_TAB_ACCELERATOR
            ? { accelerator: LAST_ACTIVE_TAB_ACCELERATOR }
            : {}),
          enabled: !!lastActiveTabId(runtime),
          click: bound(switchToLastActiveTab),
        },
        { type: 'separator' },
        command('next-tab'),
        command('previous-tab'),
        command('next-tab-in-order'),
        command('previous-tab-in-order'),
        { label: t('menu.nextTabInGroup'), accelerator: menuAccelerator('next-tab-in-group'), click: bound(() => cycleTabInCluster(1)) },
        { label: t('menu.previousTabInGroup'), accelerator: menuAccelerator('previous-tab-in-group'), click: bound(() => cycleTabInCluster(-1)) },
        { label: t('menu.nextGroup'), accelerator: menuAccelerator('next-group'), click: bound(() => cycleCluster(1)) },
        { label: t('menu.previousGroup'), accelerator: menuAccelerator('previous-group'), click: bound(() => cycleCluster(-1)) },
        { type: 'separator' },
        { label: t('tabMenu.duplicate'), enabled: !!rt().activeTabId && !tabs.get(rt().activeTabId)?.inheritsDocumentPolicy, click: bound(() => rt().activeTabId && duplicateTab(rt().activeTabId)) },
        { label: t(pinLabelKey(tabs.get(rt().activeTabId))), enabled: !!rt().activeTabId, click: bound(() => rt().activeTabId && toggleTabPinned(rt().activeTabId)) },
        { label: t(tabs.get(rt().activeTabId)?.muted ? 'tabMenu.unmute' : 'tabMenu.mute'), enabled: !!rt().activeTabId, click: bound(() => rt().activeTabId && toggleTabMuted(rt().activeTabId)) },
        { type: 'separator' },
        {
          label: t('tabMenu.newGroup'),
          enabled: !!rt().activeTabId,
          click: bound(() => { if (hasLiveWindow()) { rt().window.focus(); showOverlay('palette', { prefill: '/group ' }); } }),
        },
        {
          label: t('menu.ungroupTab'),
          enabled: !!tabs.get(rt().activeTabId)?.groupId,
          click: bound(() => rt().activeTabId && setTabGroup(rt().activeTabId, null)),
        },
        {
          label: t('menu.closeGroup'),
          enabled: !!tabs.get(rt().activeTabId)?.groupId,
          click: bound(() => {
            const groupId = tabs.get(rt().activeTabId)?.groupId;
            if (groupId) closeGroup(groupId);
          }),
        },
        { type: 'separator' },
        // "Tab or Group": with groups these jump to the nth pill cluster.
        ...Array.from({ length: 9 }, (_, i) => ({
          label: i === 8 ? t('menu.lastTabOrGroup') : t('menu.tabOrGroup', { number: i + 1 }),
          accelerator: menuAccelerator(`tab-${i + 1}`),
          click: bound(() => selectTabAtIndex(i)),
        })),
        { type: 'separator' },
        ...tabMenuItems(runtime),
      ],
    },
    {
      label: t('menu.favorites'),
      submenu: [
        {
          label: t(tabs.get(rt().activeTabId)?.bookmarked ? 'tabMenu.removeFavorite' : 'menu.addFavorite'),
          accelerator: menuAccelerator('favorites-add'),
          // Same guard as toggleBookmarkForActiveTab itself — blanc://
          // pages and blank tabs can't be favorited, so don't offer to.
          enabled: /^https?:\/\//.test(tabs.get(rt().activeTabId)?.url ?? ''),
          click: bound(toggleBookmarkForActiveTab),
        },
        {
          label: t('menu.addAllTabsFavorites'),
          enabled: rt().tabOrder.some((id) => {
            const tab = tabs.get(id);
            return tab && !tab.private && /^https?:\/\//.test(tab.url) && !bookmarks.isBookmarked(tab.url);
          }),
          click: bound(addAllTabsToFavorites),
        },
        { type: 'separator' },
        ...favItems,
        // Only divide the favorites list from Show Favorites when there ARE
        // favorites — otherwise the two separators would collapse into one gap.
        ...(favItems.length ? [{ type: 'separator' }] : []),
        { id: 'favorites-show', label: t('menu.showFavorites'), accelerator: menuAccelerator('favorites-show'), click: bound(() => openInternalPage('blanc://bookmarks/')) },
        command('history'),
      ],
    },
    {
      label: t('menu.help'),
      ...(isMac ? { role: 'help' } : {}),
      submenu: [
        {
          label: t('menu.slashCommands'),
          // Plain reference rows, not disabled — legible at a glance, and a
          // stray click just closes the menu since none of them has a handler.
          submenu: SLASH_COMMANDS
            .filter(([cmd]) => ONE_PASSWORD_AVAILABLE || cmd !== '/1password')
            .map(([cmd, key]) => ({ label: mn(`${cmd} — ${t(key)}`) })),
        },
        {
          label: t('menu.keyboardShortcuts'),
          submenu: [
            ...COMMON_KEYSTROKES.map(([key, accelerator]) => ({ label: mn(`${t(key)} — ${formatAccelerator(accelerator)}`) })),
            { label: `${t('menu.tabOrGroupRange')} — ${formatAccelerator('CmdOrCtrl+1')}–9` },
            { type: 'separator' },
            { label: t('menu.showAllShortcuts'), accelerator: menuAccelerator('show-shortcuts'), click: bound(() => openInternalPage('blanc://shortcuts/')) },
          ],
        },
        { type: 'separator' },
        { label: t('menu.inviteFriend'), click: () => { inviteFriendFromMenu(); } },
        ...(isMac ? [] : [
          { type: 'separator' },
          { label: t('menu.app.about', { app: app.name }), click: bound(() => showAboutPanel({ app, t })) },
        ]),
      ],
    },
  ];
  if (isPlayer()) {
    const editMenu = template.find((menu) => menu.label === t('menu.edit'));
    Menu.setApplicationMenu(Menu.buildFromTemplate(playerMenuTemplate({ isMac, t, bound, command, editMenu, runtime })));
    return;
  }
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Blanc Player's menus (spec 2026-11-30-blanc-player-reduced-role): the app
 * or File menu, Edit, View, Window and Help, with only what a video window
 * keeps. Its keys come from the same tables as Blanc's (player-surface.js). */
function playerMenuTemplate({ isMac, t, bound, command, editMenu, runtime }) {
  const about = { label: t('menu.app.about', { app: app.name }), click: bound(() => showAboutPanel({ app, t })) };
  // Allow or block ads on the page's site (no shield chip in Player): the
  // same paths as /allow-ads and /block-ads.
  const current = settings.getSettings();
  const adsHost = runtime?.player && current.adblockEnabled ? blockableHostname(tabs.get(runtime.activeTabId)?.url) : null;
  const adsAllowed = !!adsHost && (current.adblockExceptions ?? []).includes(adsHost);
  const adsItem = adsHost ? [{
    id: 'player-ads',
    label: t(adsAllowed ? 'player.menu.blockAds' : 'player.menu.allowAds', { site: adsHost }),
    click: bound(async () => { await (adsAllowed ? runBlockAdsCommand() : runAllowAdsCommand()); buildMenu(runtime); }),
  }] : [];
  // Close Window and Settings… work from any Player window: a site window, or
  // its Settings, recent-sites and pop-up windows, which have no runtime.
  const closeWindow = {
    ...command('close-tab'),
    label: t('menu.closeWindow'),
    click: (_item, window) => {
      const target = window ?? BrowserWindow.getFocusedWindow();
      const owner = windowRuntimes.all().find((candidate) => candidate.window === target);
      if (owner) bindWindowRuntime(owner, () => executeBrowserCommand('close-tab', owner))();
      else if (target && !target.isDestroyed()) target.close();
    },
  };
  const openSettings = { ...command('settings'), click: () => openPlayerSettings() };
  return [
    ...(isMac ? [{
      label: app.name,
      submenu: [
        about,
        { label: t('menu.checkForUpdates'), click: bound(checkForUpdatesManually) },
        { type: 'separator' },
        openSettings,
        { type: 'separator' },
        { role: 'services', label: t('menu.app.services') },
        { type: 'separator' },
        { role: 'hide', label: t('menu.app.hide', { app: app.name }) },
        { role: 'hideOthers', label: t('menu.app.hideOthers') },
        { role: 'unhide', label: t('menu.app.unhide') },
        { type: 'separator' },
        { role: 'quit', label: t('menu.app.quit', { app: app.name }) },
      ],
    }] : [{
      label: t('menu.file'),
      submenu: [
        openSettings,
        { label: t('menu.checkForUpdates'), click: bound(checkForUpdatesManually) },
        { type: 'separator' },
        closeWindow,
        { role: 'quit', label: t('menu.app.quit', { app: app.name }) },
      ],
    }]),
    ...(editMenu ? [editMenu] : []),
    {
      label: t('menu.view'),
      submenu: [
        command('find'),
        ...(ONE_PASSWORD_AVAILABLE ? [{
          label: t('menu.fillOnePassword'),
          accelerator: menuAccelerator('fill-onepassword'),
          click: bound(fillLoginFromOnePassword),
        }] : []),
        { type: 'separator' },
        command('back'),
        command('forward'),
        command('reload'),
        command('hard-reload'),
        { type: 'separator' },
        { id: 'zoom-reset', label: t('menu.actualSize'), accelerator: menuAccelerator('zoom-reset'), click: bound(resetZoomForActiveTab) },
        { id: 'zoom-in', label: t('menu.zoomIn'), accelerator: menuAccelerator('zoom-in'), click: bound(() => zoomActiveTab(1)) },
        { label: t('menu.zoomIn'), accelerator: menuAccelerator('zoom-in-alternate'), visible: false, click: bound(() => zoomActiveTab(1)) },
        { id: 'zoom-out', label: t('menu.zoomOut'), accelerator: menuAccelerator('zoom-out'), click: bound(() => zoomActiveTab(-1)) },
        { type: 'separator' },
        { role: 'togglefullscreen', label: t('player.menu.fullScreen') },
        ...(adsItem.length ? [{ type: 'separator' }, ...adsItem] : []),
        ...(app.isPackaged ? [] : [{ type: 'separator' }, { role: 'toggleDevTools', label: t('menu.toggleDevTools') }]),
      ],
    },
    {
      label: t('player.menu.window'),
      submenu: [
        { role: 'minimize', label: t('window.minimize') },
        ...(isMac ? [{ role: 'zoom', label: t('player.menu.zoomWindow') }, { type: 'separator' }, closeWindow] : []),
        { type: 'separator' },
        { label: t('player.menu.recentSites'), click: () => openPlayerHome() },
      ],
    },
    { label: t('menu.help'), submenu: [about] },
  ];
}

/** The tab fields + window facts the shared context-menu model reads. `owner`
 * is the window runtime the menu belongs to. Null if the tab isn't in it. */
function tabContextData(tab, owner) {
  if (!tab || tab.runtimeId !== owner.id) return null;
  const visibleSplit = visibleSplitOf(owner);
  const home = tab.pinnedHomeUrl;
  const candidate = pinnedHomeFor(tab.url, { localFile: tab.localFile === true });
  const startPin = withLocalProfile(tab.profileId ?? DEFAULT_PROFILE_ID, () => startPagePins.pinState(tab.url));
  return {
    tab: {
      id: tab.id, url: tab.url, title: tab.title, customTitle: tab.customTitle ?? null,
      pinned: !!tab.pinned, muted: shownMuted(tab), private: !!tab.private,
      asleep: !!tab.asleep, bookmarked: !!tab.bookmarked,
      groupId: tab.groupId ?? null, capturing: !!tab.capturing,
      splitId: tab.splitId ?? null,
      startPinned: startPin.pinned,
      startPinsFull: startPin.full,
      pinnedHome: {
        // A file grant belongs only to the live tab while it is on that file.
        // Returning from a website must not invent a fresh local-file grant.
        canReturn: !!tab.pinned && !!home && !home.startsWith('file:')
          && persistableUrl(tab.url) !== home,
        canSet: !!tab.pinned && candidate !== null && candidate !== home,
      },
    },
    groups: owner.groups.map((g) => ({ id: g.id, name: g.name })),
    activeTabId: owner.activeTabId,
    glanceTabId: owner.glanceTabId ?? null,
    // Any other tab floats over a visible split (#1441); a pane of a
    // two-pane split leaves it for Glance (openTabMenuGlance).
    canGlance: !visibleSplit?.tabIds.includes(tab.id) || visibleSplit.tabIds.length === 2,
    canCloseOthers: closableTabIds({ tabOrder: owner.tabOrder, tabsById: tabs, keepId: tab.id }).length > 0,
    canMoveToNewWindow: owner.tabOrder.length > 1,
    // A page-opened tab can't be copied into a fresh view (document-policy.js).
    canDuplicate: tab.inheritsDocumentPolicy !== true,
    canQuiet: explicitSleepEligible(tab, owner),
    canCloseAbove: closableBeside({ tabOrder: owner.tabOrder, tabsById: tabs, keepId: tab.id, direction: 'above' }).length > 0,
    canCloseBelow: closableBeside({ tabOrder: owner.tabOrder, tabsById: tabs, keepId: tab.id, direction: 'below' }).length > 0,
    // null: not a web page, so no site to mute.
    siteMuted: hostOf(tab.url) ? siteMutes.has(siteMuteKey(tab), hostOf(tab.url)) : null,
    splitCandidates: splitCandidatesFor(tab, owner),
    sendTargets: sendTargetsFor(tab),
    // Move to Space ▸ (the model hides it for a private tab).
    spaces: spaceMoveTargets(owner),
    canMoveToSpace: canMoveTabToSpace(tab, owner),
    canCreateSpace: namedWorkspaces.list().length < MAX_WORKSPACES,
  };
}

/** Send to Device ▸'s devices for `tab`: null hides the item (sync is off,
 * or the tab can't be sent), [] shows it disabled. */
function sendTargetsFor(tab) {
  if (!canSendTab(tab) || (!sendsSource && !sync.status().enabled)) return null;
  return knownSendTargets().map(({ id, name }) => ({ id, name }));
}

function batchMembers(ids) {
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length) return null;
  const members = ids.map(id => tabs.get(id));
  if (members.some(tab => !tab || windowRuntimes.runtimeForTab(tab.id) !== rt())) return null;
  const whole = selectionState(ids, null, tabLayoutList(rt())).selectedTabIds;
  return whole.length === ids.length ? members : null;
}

async function runTabsAction(action, args = {}, ids = rt().selectedTabIds) {
  const source = rt();
  const members = batchMembers(ids);
  if (!members || source.closing || source.workspaceTransition) return false;
  ids = source.tabOrder.filter(id => ids.includes(id));
  const stable = members.every(tab => !tab.sleeping && !tab.waking);
  const place = batchCanPlace(source, ids);
  const revision = source.selectionRevision ?? 0;
  const finish = (remaining = []) => {
    // Quiet/wake can await a page. Do not overwrite a newer user selection.
    if ((source.selectionRevision ?? 0) === revision) {
      Object.assign(source, selectionState(remaining, null, tabLayoutList(source)));
      source.selectionRevision = revision + 1;
    }
    broadcastTabs(); scheduleMenuRebuild();
  };
  if (action === 'batch-space-new') {
    if (!place || namedWorkspaces.list().length >= MAX_WORKSPACES) return false;
    showOverlay('spaces', { purpose: { newSpaceTabIds: ids } }); return true;
  }
  if (action === 'batch-space-move') {
    if (!place) return false;
    const result = moveTabsToSpace(ids, args.workspaceId);
    finish(result.ok ? [] : ids.filter(id => windowRuntimes.runtimeForTab(id) === source));
    if (!result.ok) showOverlay('spaces', { purpose: { spaceMoveError: {
      name: namedWorkspaces.get(args.workspaceId)?.name ?? '', error: result.error, movedCount: result.movedCount ?? 0,
    } } });
    return result;
  }
  if (action === 'batch-new-window') {
    if (!place) return false;
    const ok = moveTabsToNewWindow(ids);
    finish(ok ? [] : ids);
    if (!ok) announceSplit(mainI18n.t('tabsSelection.failed'));
    return ok;
  }
  if (action === 'batch-group-new') {
    if (!place) return false;
    showOverlay('panel', { prefill: '/group ', purpose: { beginGroupTabIds: ids } }); return true;
  }
  if (action === 'batch-copy') {
    const links = members.filter(isCopyable).map(tab => tab.url);
    if (!links.length) return false;
    clipboard.writeText(links.join('\n'));
    finish(); return true;
  }
  if (action === 'batch-reload' || action === 'batch-quiet') {
    const result = await runPerTab(ids, async id => {
      const tab = tabs.get(id);
      if (!tab || windowRuntimes.runtimeForTab(id) !== source) return false;
      if (action === 'batch-quiet') {
        if (!explicitSleepEligible(tab, source)) return false;
        await sleepTab(id); return tabs.get(id)?.asleep === true;
      }
      if (tab.asleep) return await wakeTab(id);
      const wc = liveContents(tab); if (!wc) return false;
      reloadOrRetry(wc); return true;
    });
    finish(result.remaining);
    announceSplit(mainI18n.t(action === 'batch-quiet' ? 'tabsSelection.quieted' : 'tabsSelection.reloaded', { count: result.done.length, total: ids.length }));
    return result.remaining.length === 0;
  }
  if (!stable) return false;
  if (action === 'batch-close') {
    const records = new Map(ids.map(id => [id, { ...closedMemberRecord(id), id }]));
    const splitRecords = structuredClone(source.splits);
    let survivor = source.tabOrder.find(id => !ids.includes(id));
    if (!survivor) survivor = createTab(newTabUrl());
    if (ids.includes(source.activeTabId)) setActiveTab(survivor, { focusContent: false });
    tabStateBroadcastSuppressionDepth++;
    try { for (const id of ids) closeTab(id, { record: false, selectReplacement: false }); }
    finally { tabStateBroadcastSuppressionDepth--; }
    const closed = ids.filter(id => !tabs.has(id));
    const entry = buildBatchEntry(closed.map(id => records.get(id)), Date.now(), splitRecords);
    if (entry.tabs.length) pushClosedEntry(entry);
    finish(ids.filter(id => tabs.has(id))); return closed.length === ids.length;
  }
  const kind = { 'batch-pin': 'pin', 'batch-mute': 'mute', 'batch-group-move': 'group', 'batch-group-none': 'group' }[action];
  if (!kind || (kind === 'group' && !place)) return false;
  const groupId = action === 'batch-group-none' ? null : args.groupId;
  if (kind === 'group' && groupId && !source.groups.some(group => group.id === groupId)) return false;
  let plan;
  try { plan = planTabEdits(source.tabOrder.map(id => tabs.get(id)).filter(Boolean), ids, kind, {
    groupId, muted: shownMuted, pinnedHome: tab => pinnedHomeFor(tab.url, { localFile: tab.localFile === true }),
  });
  } catch { announceSplit(mainI18n.t('tabsSelection.failed')); return false; }
  if (!plan) return false;
  for (const { id, patch } of plan.patches) Object.assign(tabs.get(id), patch);
  source.tabOrder = plan.order;
  if (kind === 'mute') for (const tab of members) { try { liveContents(tab)?.setAudioMuted(effectiveTabMuted(tab)); } catch {} }
  pruneEmptyGroups(); finish(); return true;
}

function groupTabsByName(ids, rawName) {
  const members = batchMembers(ids), name = normalizeGroupName(rawName);
  if (!members || !name || !members.every(tab => canMoveTabToSpace(tab, rt(), true))) return false;
  let group = rt().groups.find(g => sameGroupName(g.name, name));
  if (!group) { group = { id: crypto.randomUUID(), name, collapsed: false, color: null }; rt().groups.push(group); }
  return runTabsAction('batch-group-move', { groupId: group.id }, ids);
}

function moveTabsToNewWindow(ids) {
  const source = rt();
  const origin = { order: [...source.tabOrder], groups: structuredClone(source.groups), splits: structuredClone(source.splits), active: source.activeTabId,
    fields: new Map(ids.map(id => [id, { groupId: tabs.get(id).groupId, splitId: tabs.get(id).splitId }])) };
  const before = new Set(windowRuntimes.all());
  let floor = null, ok = false;
  tabStateBroadcastSuppressionDepth++;
  const suspended = sessionPersistenceSuspended; sessionPersistenceSuspended = true;
  try {
    const survivor = source.tabOrder.find(id => !ids.includes(id)) ?? (floor = createTab(newTabUrl()));
    if (ids.includes(source.activeTabId)) setActiveTab(survivor, { focusContent: false });
    for (const id of ids) detachTabForMove(source, id);
    source.splits = origin.splits.filter(split => !split.tabIds.some(id => ids.includes(id)));
    if (takeSpaceMoveFault('transfer')) throw new Error('injected: new window failed');
    const movedGroups = origin.groups.filter(g => ids.some(id => origin.fields.get(id).groupId === g.id));
    const groupIds = new Map(movedGroups.map(group => [group.id,
      source.tabOrder.some(id => tabs.get(id)?.groupId === group.id) ? crypto.randomUUID() : group.id]));
    const movedFields = new Map([...origin.fields].map(([id, fields]) => [id,
      { ...fields, groupId: groupIds.get(fields.groupId) ?? null }]));
    openNewWindow({ profileId: source.profileId, adoptTabIds: ids, activeTabId: origin.active,
      groups: movedGroups.map(group => ({ ...group, id: groupIds.get(group.id) })),
      splits: origin.splits.filter(split => split.tabIds.every(id => ids.includes(id))),
      tabFields: movedFields });
    source.groups = source.groups.filter(group => source.tabOrder.some(id => tabs.get(id)?.groupId === group.id));
    ok = true;
  } catch {
    for (const id of ids) { rehomeTab(tabs.get(id), source); Object.assign(tabs.get(id), origin.fields.get(id)); }
    source.tabOrder = [...origin.order, ...(floor ? [floor] : [])]; source.groups = origin.groups; source.splits = origin.splits;
    for (const runtime of windowRuntimes.all()) if (!before.has(runtime)) {
      runtime.tabOrder = []; runtime.window?.destroy(); windowRuntimes.discardRuntime(runtime);
    }
    if (floor) closeTab(floor, { record: false, selectReplacement: false });
    source.activeTabId = null; setActiveTab(origin.active, { focusContent: false });
  } finally { tabStateBroadcastSuppressionDepth--; sessionPersistenceSuspended = suspended; }
  broadcastTabs(); return ok;
}

function tabRowContextData(tab, owner) {
  const context = tabContextData(tab, owner);
  if (!context) return null;
  Object.assign(owner, pruneSelection(owner, tabLayoutList(owner)));
  if (!owner.selectedTabIds.includes(tab.id)) {
    Object.assign(owner, selectionState([tab.id], tab.id, tabLayoutList(owner)));
    owner.selectionRevision = (owner.selectionRevision ?? 0) + 1;
    broadcastTabs();
  }
  const ids = [...owner.selectedTabIds];
  if (ids.length < 2) return context;
  const members = ids.map(id => tabs.get(id));
  const stable = !owner.closing && !owner.workspaceTransition && !ids.some(id => tabs.get(id)?.sleeping || tabs.get(id)?.waking);
  return { ...context, batch: { ids, members: members.map(tab => ({ ...tabContextData(tab, owner).tab,
    canQuiet: explicitSleepEligible(tab, owner), canReload: !!tab.asleep || !!liveContents(tab) })),
    groups: context.groups, spaces: context.spaces, canPlace: batchCanPlace(owner, ids),
    canMutate: stable, canCreateSpace: context.canCreateSpace } };
}

/** The result of a send from the tab menu: read out always, and a native
 * notice when the page didn't go. */
function reportSendResult(owner, deviceId, status, targets) {
  const name = targets.find((target) => target.id === deviceId)?.name ?? '';
  const message = {
    sent: mainI18n.t('sends.sent', { device: name }),
    unavailable: mainI18n.t('sends.unavailable'),
    invalid: mainI18n.t('sends.failed'),
    failed: mainI18n.t('sends.failed'),
  }[status] ?? mainI18n.t('sends.failed');
  if (owner.window && !owner.window.isDestroyed()) stripSurfaces(owner).send('chrome:glance-status', message);
  if (status !== 'sent' && owner.window && !owner.window.isDestroyed()) {
    dialog.showMessageBox(owner.window, { type: 'info', message, buttons: [mainI18n.t('dialog.ok')] }).catch(() => {});
  }
}

/** The action closures the context-menu runner calls, bound to `owner`. */
function menuContextActions(owner) {
  const b = (fn) => bindWindowRuntime(owner, fn);
  return {
    batch: b((action, args, ids) => runTabsAction(action, args, ids)),
    copy: (text) => clipboard.writeText(text),
    // A quiet tab has no live renderer to reload — waking IS its reload
    // (same branch openInternalPage takes).
    reload: b((id) => {
      const tab = tabs.get(id);
      if (!tab) return;
      if (tab.asleep) { wakeTab(id).catch(() => {}); return; }
      const wc = liveContents(tab);
      if (wc) reloadOrRetry(wc);
    }),
    duplicate: b((id) => duplicateTab(id)),
    togglePin: b((id) => toggleTabPinned(id)),
    returnPinnedHome: b((id) => {
      const tab = tabs.get(id);
      if (!tab?.pinned || !tab.pinnedHomeUrl || tab.pinnedHomeUrl.startsWith('file:')) return false;
      navigateTabToAddress(id, tab.pinnedHomeUrl);
      return true;
    }),
    setPinnedHome: b((id) => {
      const tab = tabs.get(id);
      if (!tab?.pinned) return false;
      const candidate = pinnedHomeFor(tab.url, { localFile: tab.localFile === true });
      if (!candidate || candidate === tab.pinnedHomeUrl) return false;
      tab.pinnedHomeUrl = candidate;
      persistSession();
      return true;
    }),
    toggleMute: b((id) => toggleTabMuted(id)),
    toggleFavorite: b((id) => toggleBookmarkForTab(id)),
    toggleStartPagePin: b((id) => toggleStartPagePinForTab(id)),
    setGroup: b((id, gid) => setTabGroup(id, gid)),
    beginNewGroup: b((id) => beginNewGroup(id)),
    beginNewSpaceForTab: b((id) => beginNewSpaceForTab(id)),
    rename: b((id) => beginRenameTab(id)),
    resetTitle: b((id) => renameTab(id, null)),
    // A split pane first becomes an ordinary tab; dismiss the panel only once
    // Glance opens (a background quiet tab may need to wake first).
    glance: b(async (id) => { if (await openTabMenuGlance(id)) hideOverlay(); }),
    closeGlance: b(() => closeGlance()),
    splitWith: b((id, otherId) => { if (splitTabWith(id, otherId)) hideOverlay(); }),
    sendToDevice: b(async (id, deviceId) => {
      const targets = knownSendTargets();
      const { status } = await sendTabToDevice(id, deviceId);
      reportSendResult(owner, deviceId, status, targets);
    }),
    removeFromSplit: b((id) => removeTabFromSplit(id)),
    closeSplit: b((id) => { const split = splitForTab(rt().splits, id); if (split) closeSplit(split.id); }),
    quiet: b((id) => sleepTabNow(id)),
    newTab: b(() => openOrReuseNewTab()),
    newPrivateTab: b(() => openOrReuseNewTab({ private: true })),
    closeOthers: b((id) => closeOtherTabsInWindow(id)),
    closeBeside: b((id, direction) => closeTabsBeside(id, direction)),
    newTabBelow: b((id) => newTabBelow(id)),
    toggleSiteMute: b((id) => toggleSiteMute(id)),
    moveToNewWindow: b((id) => moveTabToNewWindow(id)),
    moveToSpace: b((id, workspaceId) => {
      const result = moveTabToSpace(id, workspaceId);
      if (!result.ok) showOverlay('spaces', { purpose: { spaceMoveError: {
        name: namedWorkspaces.get(workspaceId)?.name ?? '', error: result.error,
      } } });
      return result;
    }),
    reopenClosed: b(() => reopenClosedTab()),
    close: b((id) => closeTab(id)),
  };
}

// ---- Blanc Player windows (spec 2026-11-30-blanc-player-reduced-role) ----
// One window per site. A handoff for a site that has a window loads there and
// brings it forward; the first handoff claims the hidden startup window; any
// other site opens a new window, placed where that site was last left.
let playerWindowStore = null;
const ensurePlayerWindowStore = () => (playerWindowStore ??= new JsonStore('player-windows', {}));
const playerPendingUrls = [];

function playerWindowBounds(site) {
  const pointer = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  return playerWindows.playerBoundsFor(site, ensurePlayerWindowStore().data,
    screen.getAllDisplays().map((display) => display.workArea), pointer);
}

function playerWindowTitle(runtime) {
  return runtime.player ? `${runtime.player.site} — ${app.name}` : app.name;
}

function watchPlayerWindowBounds(runtime) {
  const window = runtime.window;
  if (!window || window.isDestroyed() || runtime.playerBoundsWatched === window) return;
  runtime.playerBoundsWatched = window;
  const save = () => {
    if (window.isDestroyed() || window.isMinimized() || window.isFullScreen() || !runtime.player) return;
    const site = runtime.player.site;
    ensurePlayerWindowStore().update((data) => {
      data[site] = window.getNormalBounds();
      Object.assign(data, playerWindows.normalizeSavedBounds(data));
    });
  };
  window.on('moved', save);
  window.on('resized', save);
  // The Island has nothing to type into: keys always go to the page (Space
  // pauses the video). React to the Island's own document taking focus (as
  // showing the window does), never to the window's focus event, which fires
  // around a minimize too: focusing the page then brought the window back.
  window.webContents.on('focus', () => setImmediate(() => {
    if (window.isDestroyed() || window.isMinimized() || !window.webContents.isFocused()) return;
    liveContents(tabs.get(runtime.activeTabId))?.focus();
  }));
}

function dormantPlayerRuntime() {
  const runtime = primaryRuntime;
  return isPlayer() && !runtime.player && !runtime.closing && runtime.window && !runtime.window.isDestroyed()
    ? runtime : null;
}

// Blanc's own bring-to-front (window-activation.js): a handoff arrives while
// Blanc is in front, so Player usually has to take focus from the background.
function revealPlayerWindow(window) {
  if (!window || window.isDestroyed()) return;
  bringExternalWindowToFront(app, window);
}

function loadPlayerUrl(tabId, url) {
  const tab = tabs.get(tabId);
  const wc = liveContents(tab);
  if (!wc) return;
  const owner = windowRuntimes.runtimeForTab(tabId);
  return queueTabNavigation(wc, {
    isCurrent: () => tabs.get(tabId) === tab && liveContents(tab) === wc && windowRuntimes.runtimeForTab(tabId) === owner,
    run: (contents) => contents.loadURL(url),
  });
}

/** Open `url` in its site's Player window. Returns the runtime, or null for
 * an address that isn't http(s). */
function openPlayerSite(url) {
  const site = playerSites.siteOf(url);
  if (!site) return null;
  let runtime = playerWindows.playerRuntimeForSite(windowRuntimes.all(), site);
  let claimed = false;
  if (!runtime) {
    const dormant = dormantPlayerRuntime();
    if (dormant) {
      runtime = dormant;
      claimed = true;
      runtime.player = { site };
      runtime.window.setBounds(playerWindowBounds(site));
      runtime.window.setTitle(playerWindowTitle(runtime));
      watchPlayerWindowBounds(runtime);
    } else {
      runtime = windowRuntimes.createRuntime({ id: createWindowRuntimeId(), profileId: DEFAULT_PROFILE_ID });
      runtime.player = { site };
      createMainWindow(runtime);
    }
  }
  return withWindowRuntime(runtime, () => {
    const tabId = [runtime.activeTabId, ...runtime.tabOrder].find((id) => id != null && tabs.has(id));
    if (tabId == null) setActiveTab(createTab(url), { focusContent: true });
    else if (claimed) {
      // The startup window's own tab (Blanc's start page) goes, so Back in
      // the site's window never leads to a Blanc page.
      const startup = [...runtime.tabOrder];
      setActiveTab(createTab(url), { focusContent: true });
      for (const id of startup) if (tabs.has(id)) closeTab(id, { record: false });
    } else {
      if (runtime.activeTabId !== tabId) setActiveTab(tabId, { focusContent: true });
      loadPlayerUrl(tabId, url);
    }
    if (playerPendingUpdate && !runtime.playerNotice) {
      runtime.playerNotice = { kind: 'update', action: 'restart', run: () => playerPendingUpdate?.restart() };
    }
    revealPlayerWindow(runtime.window);
    watchPlayerSite(runtime, runtime.activeTabId);
    return runtime;
  });
}

// Blanc (or Blanc Beta), found per platform (blanc-app.js). The acceptance
// suite never launches another app: it sets the installed copies and reads
// what would have been opened.
let playerBlancAppsForTest = [];
const playerBlancRequests = [];

async function currentBlancApp() {
  if (acceptanceTestMode) return blancApp.pickBlancApp(playerBlancAppsForTest);
  return blancApp.pickBlancApp(await blancApp.findBlancApps({ probe: blancApp.systemProbe() }));
}

/** Bring Blanc forward, opening `url` there when given. Without Blanc, an
 * address opens in the system's default browser. */
async function bringBlancForward(url = null) {
  const target = await currentBlancApp();
  if (acceptanceTestMode) {
    playerBlancRequests.push({ kind: target?.kind ?? null, url });
    return !!(target || url);
  }
  if (target) return blancApp.launchBlancApp(target, url);
  if (url) { void shell.openExternal(url); return true; }
  return false;
}

/** Blanc Player's link rule for a navigation or new-window request in a site
 * window (player-sites.js). 'blanc' opens it in Blanc; 'same-window' loads a
 * same-site new-tab request in this window; 'allow' leaves it to the page. */
function playerLinkRule(tab, wc, targetUrl, disposition) {
  if (!isPlayer() || !tab || !wc) return 'allow';
  const runtime = windowRuntimes.runtimeForTab(tab.id);
  const windowSite = runtime?.player?.site;
  if (!windowSite) return 'allow';
  const activation = linkActivations.get(wc.id);
  const activated = !!activation && activation.url === String(targetUrl)
    && Date.now() - activation.at <= IN_APP_ROUTE_ACTIVATION_MS;
  const decision = playerSites.playerLinkDecision({
    windowSite, sourceUrl: wc.getURL(), targetUrl: String(targetUrl), activated, disposition,
  });
  if (activated && decision !== 'allow') linkActivations.delete(wc.id);
  if (decision === 'blanc') setImmediate(() => { bringBlancForward(String(targetUrl)).catch(() => {}); });
  if (decision === 'same-window') setImmediate(bindWindowRuntime(runtime, () => loadPlayerUrl(tab.id, String(targetUrl))));
  return decision;
}

// The line under a Player window's Island, for a finished download or a ready
// update (playerNotice). Never focused, so the page keeps the keyboard.
function playerPayload(runtime) {
  if (!isPlayer() || !runtime?.player) return null;
  const notice = runtime.playerNotice
    ? { kind: runtime.playerNotice.kind, action: runtime.playerNotice.action }
    : null;
  return { site: runtime.player.site, notice };
}

function broadcastPlayerWindow(runtime) {
  if (runtime?.window && !runtime.window.isDestroyed()) withWindowRuntime(runtime, broadcastTabs);
}

/** Show a line under `runtime`'s Island: { kind, action, run }. */
function playerNotice(runtime, notice) {
  if (!isPlayer() || !runtime?.player) return;
  runtime.playerNotice = notice;
  broadcastPlayerWindow(runtime);
}

function dismissPlayerNotice(runtime) {
  if (!runtime.playerNotice) return;
  runtime.playerNotice = null;
  broadcastPlayerWindow(runtime);
}

// ---- Blanc Player's recent sites (player-sites.json) and its own windows ----
let playerSitesStore = null;
const ensurePlayerSitesStore = () => (playerSitesStore ??= new JsonStore('player-sites', { sites: [] }));
let playerHomeBlancAvailable = false;
// Player's page windows that belong to no site window: { window, host }.
const playerPageWindows = new Map();

function playerPageWindowFor(wc) {
  if (!wc) return null;
  for (const entry of playerPageWindows.values()) {
    if (!entry.window.isDestroyed() && entry.window.webContents === wc) return entry;
  }
  return null;
}

/** Remember the site a Player window is showing (its host and title; never
 * the page's address). */
function notePlayerSite(runtime, { navigated = false } = {}) {
  // The View menu's Allow/Block Ads item names the page's site.
  if (navigated && runtime === focusedRuntime) buildMenu(runtime);
  const tab = tabs.get(runtime?.activeTabId);
  const url = liveContents(tab)?.getURL();
  const site = playerSites.siteOf(url);
  if (!site || site !== runtime.player?.site) return;
  let parsed = null;
  try { parsed = new URL(url); } catch { return; }
  ensurePlayerSitesStore().update((data) => {
    // The site's name, never the page title itself (which can name what's
    // playing); a title without the name keeps the one already known.
    const row = playerRecentSites.normalizeSites(data.sites).find((item) => item.site === site);
    const known = row?.title;
    const derived = playerRecentSites.siteNameFromTitle(tab.title, site);
    data.sites = playerRecentSites.recordSite(data.sites, {
      site, host: parsed.host, scheme: parsed.protocol.slice(0, -1),
      title: derived === site && known ? known : derived,
      // Opening a page makes a site the newest; a title that changes in the
      // background (the next song) doesn't.
      at: navigated || !row ? Date.now() : row.at,
    });
  });
}

function watchPlayerSite(runtime, tabId) {
  const wc = liveContents(tabs.get(tabId));
  if (!wc || runtime.playerWatchedContents === wc) return;
  runtime.playerWatchedContents = wc;
  wc.on('did-navigate', () => setImmediate(() => notePlayerSite(runtime, { navigated: true })));
  wc.on('page-title-updated', () => setImmediate(() => notePlayerSite(runtime)));
}

function openRecentPlayerSite(site) {
  const row = playerRecentSites.normalizeSites(ensurePlayerSitesStore().data.sites).find((item) => item.site === site);
  if (!row) return false;
  openPlayerSite(`${row.scheme}://${row.host}/`);
  playerPageWindows.get('player-home')?.window.close();
  return true;
}

/** A Player window that belongs to no site: the recent-sites window, or
 * Settings. One of each; opening it again brings it forward. */
function openPlayerPageWindow(host, { width, height, resizable }) {
  const existing = playerPageWindows.get(host);
  if (existing && !existing.window.isDestroyed()) {
    revealPlayerWindow(existing.window);
    return existing.window;
  }
  const window = new BrowserWindow({
    width, height, resizable,
    minWidth: Math.min(width, 380),
    minHeight: Math.min(height, 360),
    show: false,
    title: app.name,
    // Match the Blanc canvas before the Player page paints.
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#151411' : '#FCFCFB',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    autoHideMenuBar: true,
    webPreferences: {
      session: profileSessionRegistry.forProfile(DEFAULT_PROFILE_ID).normal,
      preload: path.join(__dirname, 'tab-preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  playerPageWindows.set(host, { window, host });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  window.once('ready-to-show', () => revealPlayerWindow(window));
  window.on('closed', () => {
    if (playerPageWindows.get(host)?.window === window) playerPageWindows.delete(host);
  });
  void window.loadURL(`blanc://${host}/`);
  return window;
}

/** Player's open windows: site windows (minimized ones too), pop-ups and its
 * page windows, never the unclaimed hidden startup window. */
function currentPlayerWindows() {
  return playerWindows.playerOpenWindows(BrowserWindow.getAllWindows(), dormantPlayerRuntime()?.window ?? null);
}

// Player quits with its last visible window (the hidden startup window keeps
// window-all-closed from firing). The acceptance suite arms this only in the
// scenario that checks it, so its own resets never quit the app under test.
let playerQuitArmed = !acceptanceTestMode;
function quitPlayerIfNoWindows() {
  if (!isPlayer() || isQuitting || !playerQuitArmed) return;
  setImmediate(() => {
    if (!isQuitting && !currentPlayerWindows().length) app.quit();
  });
}
if (isPlayer()) {
  app.on('browser-window-created', (_event, window) => window.on('closed', quitPlayerIfNoWindows));
}

function openPlayerSettings() {
  if (!isPlayer()) return null;
  return openPlayerPageWindow('player-settings', { width: 640, height: 680, resizable: true });
}

/** Clear one site's cookies and storage in Player's session (signs out of
 * it). Its row in the recent sites stays. */
async function clearPlayerSiteData(site) {
  if (!isPlayer() || !playerSites.siteOf(`https://${site}/`)) return false;
  const target = profileSessionRegistry.forProfile(DEFAULT_PROFILE_ID).normal;
  const row = playerRecentSites.normalizeSites(ensurePlayerSitesStore().data.sites).find((item) => item.site === site);
  const origins = new Set([`https://${site}`, `https://www.${site}`, `http://${site}`, `http://www.${site}`]);
  if (row) origins.add(`${row.scheme}://${row.host}`);
  for (const origin of origins) await target.clearStorageData({ origin }).catch(() => {});
  const cookies = await target.cookies.get({}).catch(() => []);
  for (const cookie of cookies) {
    const domain = String(cookie.domain ?? '').replace(/^\./, '');
    if (domain !== site && !domain.endsWith(`.${site}`)) continue;
    const url = `${cookie.secure ? 'https' : 'http'}://${domain}${cookie.path ?? '/'}`;
    await target.cookies.remove(url, cookie.name).catch(() => {});
  }
  return true;
}

function openPlayerHome() {
  if (!isPlayer()) return null;
  void currentBlancApp().then((target) => { playerHomeBlancAvailable = !!target; }).catch(() => {});
  return openPlayerPageWindow('player-home', { width: 420, height: 520, resizable: false });
}

/** "Saved to Downloads" with Show, under the Island of the window whose page
 * asked for the download, for a few seconds. */
function playerDownloadFinished(event, requester) {
  if (event !== 'completed') return null;
  const tabId = requester && !requester.isDestroyed?.() ? tabIdByWebContentsId.get(requester.id) : null;
  const runtime = (tabId ? windowRuntimes.runtimeForTab(tabId) : null)
    ?? windowRuntimes.all().find((candidate) => candidate.player && candidate === focusedRuntime)
    ?? windowRuntimes.all().find((candidate) => candidate.player && candidate.window && !candidate.window.isDestroyed());
  if (!runtime?.player) return null;
  const notice = {
    kind: 'download',
    action: 'show',
    run: () => {
      const latest = listDownloads().find((record) => record.state === 'completed');
      if (latest) showDownloadInFolder(latest.id);
      dismissPlayerNotice(runtime);
    },
  };
  playerNotice(runtime, notice);
  setTimeout(() => { if (runtime.playerNotice === notice) dismissPlayerNotice(runtime); }, 6000);
  return null;
}

/** A downloaded update in Blanc Player: Restart to Update under the front
 * site window's Island (and every new one) until it restarts. */
let playerPendingUpdate = null;
let playerRestartRequests = 0; // acceptance only
function playerUpdateReady(update) {
  playerPendingUpdate = update;
  for (const runtime of windowRuntimes.all()) {
    if (runtime.player) playerNotice(runtime, { kind: 'update', action: 'restart', run: () => playerPendingUpdate?.restart() });
  }
}

function openPlayerUrls(urls) {
  for (const url of webUrlsFromArgv(urls ?? [])) {
    if (externalUrlsFlushable) openPlayerSite(url);
    else playerPendingUrls.push(url);
  }
}

function flushPlayerUrls() {
  for (const url of playerPendingUrls.splice(0)) openPlayerSite(url);
}

function createMainWindow(runtime = primaryRuntime, options = {}) {
  return withWindowRuntime(runtime, () => createMainWindowForRuntime(runtime, options));
}

function profileWindowTitle(profile) {
  return profile?.id === DEFAULT_PROFILE_ID
    ? 'Blanc'
    : `${profile?.name ?? mainI18n.t('profile.unnamed')} — Blanc`;
}

// `inactive`: shown without taking focus (a background routed link, #1199).
function createMainWindowForRuntime(runtime, { ensureStartTab = false, inactive = false } = {}) {
  if (runtime.window && !runtime.window.isDestroyed()) return runtime;
  runtime.closing = false;
  runtime.dockClosed = false;
  runtime.chromeReady = false;
  // The strip reports its height only once it has drawn at the saved Island
  // size (#1292), so pages start there rather than jumping down.
  runtime.chromeHeight = stripHeightFor(islandSize);
  sessionHeldForQuit = false;
  installProfileSessionPolicies(runtime.profileId);
  const localProfile = localProfiles.getLocalProfile(runtime.profileId);
  // Packaged Windows builds inherit the multi-resolution icon embedded in
  // Blanc.exe. Unpackaged development needs the same icon supplied explicitly
  // because its executable is Electron.exe.
  const windowIcon = windowsDevelopmentIconPath({ app });
  const newWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 640,
    minHeight: 480,
    // Electron owns the cross-platform edge cases here: normal bounds,
    // maximized/fullscreen state, changed displays, and off-screen recovery.
    // runtime.id is stable across session restore and unique among live
    // windows, which is exactly the native persistence API's naming contract.
    // A mini window (#1138) isn't saved, so it keeps no placement either: it
    // opens small on the display under the pointer.
    ...(runtime.player ? playerWindowBounds(runtime.player.site)
      : runtime.mini ? miniWindowPlacement() : windowStatePersistenceOptions(runtime.id)),
    title: isPlayer() ? playerWindowTitle(runtime) : profileWindowTitle(localProfile),
    // Blanc Player's startup window stays hidden until a handoff claims it
    // for a site (openPlayerSite).
    show: !inactive && !(isPlayer() && !runtime.player),
    backgroundColor: chromeBackgroundColor(),
    frame: false,
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    ...(windowIcon ? { icon: windowIcon } : {}),
    webPreferences: {
      partition: CHROME_PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      ...stripWebPreferences(),
    },
  });
  if (inactive) newWindow.showInactive();
  windowRuntimes.attachWindow(runtime, { window: newWindow });
  windowRuntimes.registerChromeSurface(runtime, newWindow.webContents.id);
  // The chrome document's static <title> is just its document label. Keep the
  // native window title bound to profile identity across loads and reloads.
  newWindow.on('page-title-updated', bindWindowRuntime(runtime, (event) => {
    event.preventDefault();
    newWindow.setTitle(isPlayer() ? playerWindowTitle(runtime)
      : profileWindowTitle(localProfiles.getLocalProfile(runtime.profileId)));
  }));
  if (runtime.player) watchPlayerWindowBounds(runtime);
  // The strip's own 68px band. Its document IS the window, so no offset.
  watchCursorFor(newWindow.webContents, { x: 0, y: 0 },
    (fn) => bindWindowRuntime(runtime, fn));

  lockPrivilegedNavigation(rt().window.webContents, CHROME_INDEX_URL);
  installChromeShortcuts(rt().window.webContents);
  rt().window.webContents.on('render-process-gone', bindWindowRuntime(runtime, (_event, details) => {
    diagnostics.recordRendererCrash('chrome', details);
  }));
  // Group headers on the vertical tabs rail (chrome document coordinates).
  attachChromeMenu(rt().window.webContents, {
    t: mainI18n.t,
    getWindow: bindWindowRuntime(runtime, () => rt().window),
    suppressIslandHover: bindWindowRuntime(runtime, () => suppressIslandHover(runtime)),
    resolveActiveTab: bindWindowRuntime(runtime, () =>
      tabContextData(tabs.get(rt().activeTabId), runtime)),
    // Vertical-rail rows: same string→number id coercion as the overlay rows.
    resolveTab: bindWindowRuntime(runtime, (rawId) => {
      const id = tabs.has(rawId) ? rawId : (tabs.has(Number(rawId)) ? Number(rawId) : null);
      return id == null ? null : tabRowContextData(tabs.get(id), runtime);
    }),
    actions: menuContextActions(runtime),
  });
  rt().window.loadURL(CHROME_INDEX_URL);
  createOverlay();
  rt().window.on('resize', bindWindowRuntime(runtime, () => {
    hidePillTooltip(runtime);
    resizeActiveView();
    scheduleSampleTint(tabs.get(runtime.activeTabId));
  }));
  for (const event of ['hide', 'show', 'minimize', 'restore']) {
    rt().window.on(event, bindWindowRuntime(runtime, () => {
      sendWindowStartPageVisibility(runtime);
      if (event === 'hide' || event === 'minimize') runtime.pageTintController?.pause();
      else scheduleSampleTint(tabs.get(runtime.activeTabId));
    }));
  }
  rt().window.on('focus', bindWindowRuntime(runtime, () => {
    clearMiniWindowIdle(runtime);
    focusedRuntime = runtime;
    if (!runtime.islandRevealed) watchIslandReveal(runtime);
    runtimeFocusSerials.set(runtime, ++runtimeFocusSerial);
    setFocusedLocalProfile(runtime.profileId);
    buildMenu(runtime);
    refreshDockMenu(); // frontmost window changed → new active-tab line
    refocusAddressBarIfWanted();
    // Activation can hand a pane focus without that pane's 'focus' event.
    setImmediate(() => syncFocusedPane(runtime));
  }));
  rt().window.on('blur', bindWindowRuntime(runtime, () => {
    stopIslandRevealWatch(runtime);
    armMiniWindowIdle(runtime);
    tabSwitcher.cancel(runtime);
    suppressIslandHover(runtime);
    hidePillTooltip(runtime);
  }));
  const dockReopenLifecycle = createDockReopenLifecycle({
    platform: process.platform,
    runtime,
    // Blanc Player has no Dock reopen: its first window keeps no page alive.
    primaryRuntime: isPlayer() ? null : primaryRuntime,
    window: newWindow,
    tabs,
    liveContents,
    getIsQuitting: () => isQuitting,
    ensureStartTab,
    createStartTab: () => createTab(newTabUrl()),
    // Chrome can finish after a new window has already opened a utility
    // sheet (notably the tab-handoff review). This is a same-tab native-view
    // reattachment, not a user switch, so it must not dismiss that sheet.
    activateTab: (id) => setActiveTab(id, { dismissUtilitySheet: false }),
    flushExternalUrls,
    // Read at close time, like the rest of this hook. A window that is
    // already committed to closing does not keep Blanc open.
    sessionCloseEffect: () => windowCloseSessionEffect({
      platform: process.platform,
      isPrimaryWindow: runtime === primaryRuntime,
      isMiniWindow: runtime.mini === true,
      // A closed Blanc Player window goes with its page, never kept playing.
      isPlayerWindow: isPlayer(),
      // Mini windows don't count (#1138): closing the last ordinary Windows or
      // Linux window still quits Blanc, closing them too.
      otherOpenWindows: windowRuntimes.all().filter((candidate) => candidate !== runtime && !candidate.mini
        && candidate.window && !candidate.window.isDestroyed() && !candidate.closing).length,
    }),
    // A normal close destroys its pages. Commit the final named capture and
    // the session before Electron can tear those views down: a window that is
    // not the last leaves the session, while the last Windows/Linux window,
    // whose close quits Blanc, is saved with its tabs and then held for the
    // quit. Primary macOS close retains its runtime for Dock reopen; forced
    // closes mark runtime.closing before reaching this hook.
    // A future session file is intentionally read-only and cannot be made
    // writable by retrying. Preserve that file, but do not trap every scratch
    // window from a newer Blanc version on screen.
    beforeWindowClose: (effect) => {
      if (sessionReadOnly || effect === 'dock' || effect === 'mini') return { ok: true };
      if (effect === 'quit') {
        const result = checkpointWorkspaceSession(runtime);
        if (result.ok) sessionHeldForQuit = true;
        return result;
      }
      return checkpointWorkspaceSession(runtime, { excludeRuntime: runtime });
    },
    onCloseBlocked: () => {
      broadcastWorkspacesUpdated();
      dialog.showMessageBoxSync(runtime.window, {
        type: 'error',
        buttons: [mainI18n.t('dialog.ok')],
        message: mainI18n.t('window.closeFailed.message'),
        detail: mainI18n.t('window.closeFailed.detail'),
      });
    },
  });
  rt().window.on('close', bindWindowRuntime(runtime, event=>closeSharedSpaceWindow(runtime,event,dockReopenLifecycle.onWindowClose)));
  rt().window.on('closed', bindWindowRuntime(runtime, () => {
    clearIslandHoverTimer(runtime);
    clearIslandAutoHideTimer(runtime);
    clearMiniWindowIdle(runtime);
    endIslandAutoHideIntro(runtime);
    endIslandDownloadPeek(runtime);
    stopIslandRevealWatch(runtime);
    stopIslandSlide(runtime);
    runtime.islandRevealed = false;
    runtime.windowButtonsVisible = null;
    runtime.stripHiddenSent = null;
    runtime.lastPointer = null;
    destroyIslandFloatViews(runtime);
    destroyGlanceCardView(runtime);
    // The macOS primary runtime survives close for Dock reopen; the drag flag
    // must not outlive the window it was set in.
    resetOverlayDragState(runtime);
    runtime.pageTintController?.dispose();
    runtime.pageTintController = null;
    // macOS retains detached start pages for Dock reopen. Notify them after
    // the window is gone; native detachment alone may leave document visible.
    sendWindowStartPageVisibility(runtime);
    workspaceController.cancel(runtime);
    forgetTabImportForRuntime(runtime.id, 'runtime-destroyed');
    // Destroy the views the window owned — detachWindow only forgets them.
    liveViewContents(runtime.overlayView)?.close();
    liveViewContents(runtime.utilitySheetView)?.close();
    liveViewContents(runtime.permissionView)?.close();
    // A pending fill decision must not survive its window invisibly and
    // keep activeFlow occupied — release it (covers the native-fallback
    // case too, where no view exists), then destroy the capsule view.
    fillStatusSurface?.invalidatePending(runtime.id);
    liveViewContents(runtime.fillStatusView)?.close();
    liveViewContents(runtime.tooltipView)?.close();
    for (const entry of runtime.splitCornerViews.values()) liveViewContents(entry.view)?.close();
    runtime.splitCornerViews.clear();
    if (pendingTabHandoff?.runtimeId === runtime.id) pendingTabHandoff = null;
    flushPermissionPrompts(runtime);
    const clearPersistedWindowState = shouldClearPersistedWindowState({
      platform: process.platform,
      isQuitting,
      isPrimaryWindow: runtime === primaryRuntime,
      closeEffect: dockReopenLifecycle.closeSessionEffect(),
      isPlayerWindow: isPlayer(),
    });
    // A closed Player window no longer shows its site: a later handoff opens
    // a fresh window for it.
    if (isPlayer()) runtime.player = null;
    // The last ordinary Windows or Linux window quits Blanc: mini windows go
    // with it (they are never saved), so window-all-closed still quits.
    if (dockReopenLifecycle.closeSessionEffect() === 'quit') closeMiniWindows();
    // Local HTML previews go too, or one would keep Blanc running with no
    // browser window to come back to (#1630).
    if (dockReopenLifecycle.closeSessionEffect() === 'quit') drmSupport.closeLocalFiles?.();
    if (clearPersistedWindowState) {
      runtime.closing = true;
      // The close event durably checkpointed before native teardown.
      runtime.workspaceId = null;
      for (const tabId of [...runtime.tabOrder]) closeTab(tabId, { record: false });
      for (const entry of runtime.closedEntries ?? []) disposeClosedEntry(entry);
      runtime.closedEntries = [];
      // A Windows/Linux primary closes like any other window, but its empty
      // runtime stays registered: much of main.js falls back to primaryRuntime.
      // With no window and no tabs it is no longer saved (savesSessionEntry).
      if (runtime === primaryRuntime) windowRuntimes.detachWindow(runtime);
      else windowRuntimes.discardRuntime(runtime);
      // This window was intentionally removed from Blanc's saved session.
      // Do not accumulate native placement entries for one-off windows; a
      // normal app quit takes the other branch and retains every live window.
      BrowserWindow.clearPersistedState(windowStateName(runtime.id));
      if (!sessionReadOnly) persistSession();
    } else {
      // The primary window's workspaceId deliberately survives detachWindow,
      // same as its tabs/groups below: dock-reopen recreates the window over
      // the SAME workspace, not a scratch one. See window-runtime-registry.js.
      // The last Windows/Linux window also lands here: its close quits Blanc,
      // and like Quit it keeps its saved tabs and native placement.
      for (const entry of runtime.closedEntries ?? []) {
        if (entry.view) downgradeHeldEntry(entry);
      }
      windowRuntimes.detachWindow(runtime);
    }
    const next = windowRuntimes.all().find((candidate) =>
      candidate.window && !candidate.window.isDestroyed() && !candidate.closing) ?? primaryRuntime;
    focusedRuntime = next;
    setFocusedLocalProfile(next.profileId);
    refreshDockMenu(); // frontmost window changed (or all closed)
    if (windowRuntimes.all().some((candidate) =>
      candidate.window && !candidate.window.isDestroyed())) {
      buildMenu(next);
    }
    // The detached favicon rasterizer view isn't a BrowserWindow, so it would
    // otherwise linger past the last window (blocking `window-all-closed` quit
    // on Windows/Linux). Recreated lazily on the next non-PNG capture.
    const liveRuntimeWindows = windowRuntimes.all().filter((candidate) =>
      candidate.window && !candidate.window.isDestroyed()).length;
    if (liveRuntimeWindows === 0) iconRaster.dispose();
    // The display-capture helper IS a hidden BrowserWindow, and Electron
    // withholds `window-all-closed` while any BrowserWindow exists. Left
    // alone it kept Blanc alive in Task Manager after the last visible
    // window closed, and a relaunch deferred to that stuck instance (#368).
    // macOS keeps it: dock reopen reuses the broker's helper.
    if (releaseHiddenWindowsOnLastClose({ platform: process.platform, liveRuntimeWindows })
      && displayCaptureHelperWindow && !displayCaptureHelperWindow.isDestroyed()) {
      displayCaptureHelperWindow.close();
    }
  }));

  // Tabs survive window close (macOS dock-reopen recreates the window);
  // re-attach the active tab's view or the new window sits over nothing.
  // First launch has no activeTabId yet — app.whenReady handles that one.
  rt().window.webContents.once('did-finish-load', bindWindowRuntime(
    runtime,
    () => {
      runtime.chromeReady = true;
      dockReopenLifecycle.onChromeReady();
      syncStripHidden(runtime);
    }
  ));
  // A strip that loads again (renderer recovery) starts without the band's
  // wallpaper: send it whatever the active Start Page has.
  rt().window.webContents.on('did-finish-load', bindWindowRuntime(runtime, () => {
    runtime.startBackdropSent = null;
    syncStartBackdrop(runtime);
  }));
  return runtime;
}

function createWindowRuntimeId() {
  return `window_${crypto.randomUUID().replace(/-/g, '')}`;
}

/** The frontmost window's active tab, as the Dock menu's top line. Mirrors the
 * app menu's private-leak rule (tabMenuItems): a private active tab shows a
 * generic label and no favicon, never its real title/URL. macOS-only. */
function dockActiveTabDescriptor() {
  if (process.platform !== 'darwin') return null;
  // No line while every window is closed (macOS dock-close): a Dock-icon
  // click already reopens the last workspace, and a tab line over an empty
  // app reads as a phantom window.
  if (!focusedRuntime?.window || focusedRuntime.window.isDestroyed()) return null;
  const id = focusedRuntime.activeTabId;
  const tab = id != null ? tabs.get(id) : null;
  if (!tab) return null;
  if (tab.private) return { label: mainI18n.t('tab.privateLabel'), iconDataUrl: null };
  const raw = displayTitle(tab) || mainI18n.t(tab.isLoading ? 'tab.loading' : 'tab.untitled');
  const label = raw.length > 75 ? `${raw.slice(0, 74)}…` : raw;
  const favicon = typeof tab.favicon === 'string' && tab.favicon.startsWith('data:image/')
    ? tab.favicon : null;
  return { label, iconDataUrl: favicon };
}

/** Push the current frontmost active tab onto the Dock menu. Cheap: the handle
 * rebuilds only when the visible line changes, so this is safe to call on every
 * tab broadcast and focus change. No-op until app-ready and off macOS. */
function refreshDockMenu() {
  dockMenuHandle?.update(dockActiveTabDescriptor());
}

/** Dock "active tab" line click: raise the frontmost window, recreating one on
 * macOS if every window is closed (as a Dock-icon click would). */
function focusDockActiveWindow() {
  const win = focusedRuntime?.window;
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  if (BrowserWindow.getAllWindows().length === 0) {
    createMainWindow(primaryRuntime, { ensureStartTab: true });
  }
  focusedRuntime = primaryRuntime;
  setFocusedLocalProfile(primaryRuntime.profileId);
}

/** Import into the review window, or an explicitly requested scratch window,
 * through the same transactional quiet-tab batch
 * seam used by Bring Your Tabs. The relay supplies no groups, pins, or
 * favicons; source order remains authoritative and its active row wakes. */
function openTabHandoffWindow({
  profileId: requestedProfileId, handoffTabs, reviewRuntime,
  destination = 'current-window',
} = {}) {
  if (!['current-window', 'new-window'].includes(destination)) {
    return { ok: false, error: 'invalid-destination' };
  }
  if (!Array.isArray(handoffTabs) || !handoffTabs.length
    || handoffTabs.length > MAX_TAB_IMPORT_TABS) {
    return { ok: false, error: 'invalid-handoff' };
  }
  const profileId = localProfiles.getLocalProfile(requestedProfileId)?.id;
  if (!profileId || profileDeletions.hasPendingProfileDeletion(profileId)) {
    return { ok: false, error: 'profile-unavailable' };
  }
  if (!reviewRuntime?.window || reviewRuntime.window.isDestroyed()
    || reviewRuntime.profileId !== profileId) {
    return { ok: false, error: 'unavailable' };
  }
  const createdWindow = destination === 'new-window';
  const runtime = createdWindow ? windowRuntimes.createRuntime({
    id: createWindowRuntimeId(),
    profileId,
  }) : reviewRuntime;
  if (createdWindow) createMainWindow(runtime);

  const result = withWindowRuntime(runtime, () => {
    const tabSpecs = handoffTabs.map((tab, index) => ({
      candidateId: `handoff-${index}`,
      url: tab.url,
      title: tab.title,
      favicon: null,
      groupName: null,
      pinned: false,
    }));
    const priorPersistenceSuspended = sessionPersistenceSuspended;
    const priorTabOrder = [...runtime.tabOrder];
    const priorActiveTabId = runtime.activeTabId;
    const priorActivationHistory = [...runtime.activationHistory];
    const priorLastActiveByCluster = new Map(runtime.lastActiveByCluster);
    let batch;
    let activeTabId = null;
    sessionPersistenceSuspended = true;
    tabStateBroadcastSuppressionDepth += 1;
    try {
      batch = createQuietTabsBatch(runtime, tabSpecs, { insertAt: priorTabOrder.length });
      if (batch.error) throw new Error(batch.error);
      const activeIndex = handoffTabs.findIndex((tab) => tab.active === true);
      activeTabId = batch.tabIds[activeIndex >= 0 ? activeIndex : 0] ?? null;
      if (!activeTabId) throw new Error('invalid-handoff');
      setActiveTab(activeTabId, { focusContent: true, dismissUtilitySheet: false });
      if (rt().activeTabId !== activeTabId || !liveContents(tabs.get(activeTabId))) {
        throw new Error('activation-failed');
      }
    } catch {
      // The selected import may already own a live view. Close through the
      // normal disposal path without creating undo entries or replacement tabs.
      for (const id of batch?.tabIds ?? []) {
        closeTab(id, { record: false, selectReplacement: false });
      }
      runtime.tabOrder = priorTabOrder;
      if (priorActiveTabId && tabs.has(priorActiveTabId)) {
        // Force reattachment even if activation threw after detaching the old view.
        runtime.activeTabId = null;
        setActiveTab(priorActiveTabId, { focusContent: false, dismissUtilitySheet: false });
      }
      runtime.activationHistory = priorActivationHistory;
      runtime.lastActiveByCluster = priorLastActiveByCluster;
      liveUtilitySheet(reviewRuntime)?.wc.focus();
      return { ok: false, error: batch?.error ?? 'activation-failed', retryable: true };
    } finally {
      tabStateBroadcastSuppressionDepth -= 1;
      sessionPersistenceSuspended = priorPersistenceSuspended;
    }

    focusedRuntime = runtime;
    setFocusedLocalProfile(runtime.profileId);
    runtime.window.show();
    runtime.window.focus();
    // The batch itself emitted no state or persistence churn. This is the
    // single completed-window publication and session write.
    broadcastTabs();
    buildMenu(runtime);
    return { ok: true, runtimeId: runtime.id, tabIds: batch.tabIds };
  });

  if (!result?.ok && createdWindow && runtime.window && !runtime.window.isDestroyed()) {
    runtime.window.destroy();
  }
  return result ?? { ok: false, error: 'unavailable' };
}

function openNewWindow(options = {}) {
  const requestedProfileId = options?.profileId
    ?? focusedRuntime?.profileId
    ?? DEFAULT_PROFILE_ID;
  const profileId = localProfiles.getLocalProfile(requestedProfileId)?.id
    ?? DEFAULT_PROFILE_ID;
  if (profileDeletions.hasPendingProfileDeletion(profileId)) {
    throw new Error('This local profile is being deleted');
  }
  const runtime = windowRuntimes.createRuntime({
    id: createWindowRuntimeId(),
    profileId,
  });
  if (options.mini === true) runtime.mini = true;
  createMainWindow(runtime);
  return withWindowRuntime(runtime, () => {
    let tabId = null;
    const adoptIds = (options.adoptTabIds ?? (options.adoptTabId != null ? [options.adoptTabId] : []))
      .filter((id) => tabs.has(id));
    if (adoptIds.length) {
      // Adopt existing tabs (Move Tab / Move Group to New Window) instead of
      // seeding a fresh one — the caller has already detached them from
      // their old window, in order.
      runtime.tabOrder = [...adoptIds];
      // A moved group arrives whole: the same record (name, color, fold).
      if (options.group) runtime.groups = [groupRecord(options.group)];
      if (options.groups) runtime.groups = options.groups.map(groupRecord);
      if (options.splits) runtime.splits = structuredClone(options.splits);
      for (const id of adoptIds) {
        const tab = tabs.get(id);
        if (options.group) tab.groupId = options.group.id;
        if (options.tabFields?.has(id)) Object.assign(tab, options.tabFields.get(id));
        rehomeTab(tab, runtime);
      }
      tabId = adoptIds.includes(options.activeTabId) ? options.activeTabId : adoptIds[0];
      setActiveTab(tabId); // attaches (and wakes a discarded quiet tab) here
    } else {
      tabId = options.private
        ? createTab(PRIVATE_NEW_TAB_URL, { private: true })
        : createTab(newTabUrl());
      if (tabId) setActiveTab(tabId, { focusContent: false, focusAddress: true });
    }
    focusedRuntime = runtime;
    setFocusedLocalProfile(runtime.profileId);
    runtime.window.show();
    runtime.window.focus();
    broadcastTabs();
    buildMenu(runtime);
    return runtime.id;
  });
}

// ---- Mini Window (#1138, F61; mini-window.js) ------------------------------
// A small ordinary Blanc window with `runtime.mini` set: never saved
// (savesSessionEntry), never a link's destination (externalWindowRuntime,
// isLiveBrowserRuntime, tabHandoffRuntime), holds no Space, and closes by
// itself after an hour unfocused. "Open in Blanc" clears the flag, making it an
// ordinary window that is saved from then on.

/** Size and place of a new mini window: on the display under the pointer. */
function miniWindowPlacement() {
  let workArea = null;
  try { workArea = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea; } catch { /* headless */ }
  return miniWindow.miniWindowBounds(workArea);
}

/** The profile a mini window opens in: the last ordinary window's. */
function miniWindowProfileId() {
  // A primary closed to the Dock (macOS) still names the profile.
  const candidates = windowRuntimes.all().filter((runtime) => !runtime.mini && !runtime.resident && (!runtime.closing || runtime.dockClosed));
  const recent = [focusedRuntime, ...candidates.sort((a, b) =>
    (runtimeFocusSerials.get(b) ?? 0) - (runtimeFocusSerials.get(a) ?? 0))]
    .find((runtime) => runtime && !runtime.mini && candidates.includes(runtime));
  const profileId = recent?.profileId ?? DEFAULT_PROFILE_ID;
  return localProfiles.getLocalProfile(profileId) && !profileDeletions.hasPendingProfileDeletion(profileId)
    ? profileId : DEFAULT_PROFILE_ID;
}

/** Where a link from another app goes when no rule claims it: a mini window
 * with the setting on (#1734 part 3), else the ordinary fallback. A new mini
 * window is made only at the routed step (with a placement), never when the
 * link is first queued, so a link a rule claims leaves none behind. */
function externalFallbackRuntime(preferred, placement) {
  // Local HTML files never go to a mini window (they're not web links).
  if (placement?.localFile) return resolveExternalRuntime(preferred);
  if (settings.getSettings().miniWindowForLinks) {
    // A re-queued link keeps the mini window it started with.
    if (preferred?.mini && !preferred.closing && windowRuntimes.all().includes(preferred)) return preferred;
    return miniLinkRuntime({ create: !!placement }) ?? resolveExternalRuntime(preferred);
  }
  return resolveExternalRuntime(preferred);
}

/** The mini window a link joins, or (with `create`) a new mini runtime whose
 * window the handoff opens without a start tab. */
function miniLinkRuntime({ create = false } = {}) {
  const profileId = miniWindowProfileId();
  const open = miniWindow.miniWindowForLink(windowRuntimes.all(), profileId, (r) => runtimeFocusSerials.get(r) ?? 0);
  if (open || !create) return open;
  const runtime = windowRuntimes.createRuntime({ id: createWindowRuntimeId(), profileId });
  runtime.mini = true;
  runtime.miniForLink = true;
  return runtime;
}

/** Open a mini window: a blank page with the Island's search focused. */
function openMiniWindow() {
  try {
    return openNewWindow({ profileId: miniWindowProfileId(), mini: true });
  } catch {
    return null;
  }
}

function clearMiniWindowIdle(runtime) {
  if (runtime.miniIdleTimer) clearTimeout(runtime.miniIdleTimer);
  runtime.miniIdleTimer = null;
}

/** Start (or restart) the hour after which an unused mini window closes. */
function armMiniWindowIdle(runtime, delay = miniWindow.MINI_WINDOW_IDLE_MS) {
  clearMiniWindowIdle(runtime);
  if (!runtime.mini || runtime.closing || !runtime.window || runtime.window.isDestroyed()) return;
  runtime.miniIdleTimer = setTimeout(bindWindowRuntime(runtime, () => {
    runtime.miniIdleTimer = null;
    expireMiniWindow(runtime);
  }), delay);
  runtime.miniIdleTimer.unref?.();
}

/** Close an unused mini window, unless a page in it is in use or holds work
 * a close would lose; then it waits another hour. Its pages stay in History. */
async function expireMiniWindow(runtime, { ignoreFocus = false } = {}) {
  const live = () => runtime.mini && !runtime.closing && runtime.window && !runtime.window.isDestroyed()
    && windowRuntimes.all().includes(runtime);
  const focused = () => !ignoreFocus && runtime.window.isFocused();
  if (!live()) return 'gone';
  if (focused()) return 'focused';
  const pages = runtime.tabOrder.map((id) => tabs.get(id));
  const inUse = !miniWindow.miniWindowMayExpire(pages.map((tab) => tab && { ...tab, popupChildren: popupChildCounts.get(tab.id) ?? 0 }));
  let unsaved = false;
  if (!inUse) {
    for (const tab of pages) {
      const wc = liveContents(tab);
      if (wc && (await probeTabDirty(tab, wc)).unsaved) { unsaved = true; break; }
    }
  }
  if (!live()) return 'gone';
  if (focused()) return 'focused';
  if (inUse || unsaved) { armMiniWindowIdle(runtime); return inUse ? 'in-use' : 'unsaved'; }
  runtime.window.close();
  return 'closed';
}

/** Close every mini window (the last ordinary window on Windows or Linux
 * quits Blanc). */
function closeMiniWindows() {
  for (const runtime of windowRuntimes.all()) {
    if (runtime.mini && runtime.window && !runtime.window.isDestroyed()) runtime.window.close();
  }
}

/** "Open in Blanc": keep this mini window as an ordinary Blanc window, the
 * size of a new one, on the same display. Saved with the session from now
 * on, and no longer closes by itself. */
function keepMiniWindow(runtime = rt()) {
  if (!runtime?.mini || runtime.closing || !runtime.window || runtime.window.isDestroyed()) return false;
  runtime.mini = false;
  clearMiniWindowIdle(runtime);
  let workArea = null;
  try { workArea = screen.getDisplayMatching(runtime.window.getBounds()).workArea; } catch { /* headless */ }
  runtime.window.setBounds(miniWindow.ordinaryWindowBounds(workArea));
  withWindowRuntime(runtime, () => {
    broadcastTabs(); // persists the session, now with this window
    buildMenu(runtime);
  });
  return true;
}

/** Move to Space (#1734): the tabs a mini window would take into a Space
 * (all but an unused start page), or null when there is nothing to move.
 * The Spaces button and File menu offer the move whenever there is. */
function miniWindowMoveCandidates(runtime) {
  if (!runtime?.mini || runtime.closing || !runtime.window || runtime.window.isDestroyed()) return null;
  const ids = miniWindow.miniWindowMoveIds(runtime.tabOrder.map((id) => {
    const tab = tabs.get(id);
    return { id, blank: !!tab && tab.url === NEW_TAB_URL && !newTabPageUsed(tab) };
  }));
  return ids.length ? ids : null;
}

/** Move to Space from a mini window (#1734, spec 2026-11-25 D1): every tab
 * joins `workspaceId` (or a new Space, `creation`) through the write-first
 * Space move, then the mini window closes and the Space comes forward in its
 * profile. A refused or failed move leaves the window as it was and shows
 * why in its Spaces menu; a name the editor refused is shown by the editor. */
function moveMiniWindowToSpace(runtime, workspaceId, creation = null, { showError = true } = {}) {
  const candidates = miniWindowMoveCandidates(runtime);
  // All or nothing: one page that can't go to a Space now stops the move.
  const ids = candidates?.every((id) => canMoveTabToSpace(tabs.get(id), runtime, true)) ? candidates : null;
  const spaceName = () => creation?.name ?? namedWorkspaces.get(workspaceId)?.name ?? '';
  // From the Spaces menu (`showError` false) the menu renders the reply
  // itself; from the File menu the Spaces menu opens to say why.
  const fail = (result) => {
    if (showError) withWindowRuntime(runtime, () => showOverlay('spaces', { purpose: { spaceMoveError: {
      name: spaceName(), error: result.error, movedCount: result.movedCount ?? 0,
    } } }));
    return result;
  };
  if (!ids) return fail({ ok: false, error: candidates ? 'unmovable' : 'busy', movedCount: 0 });
  if (workspaceId && !namedWorkspaces.get(workspaceId)) return fail({ ok: false, error: 'not-found', movedCount: 0 });
  const result = withWindowRuntime(runtime, () => moveTabsToSpace(ids, workspaceId, creation, { keepGroups: true }));
  if (!result.ok) return creation && !result.workspaceId && !result.movedCount ? result : fail(result);
  const spaceId = workspaceId ?? result.workspaceId;
  const { profileId } = runtime;
  runtime.window.close();
  openSpaceInProfile({ profileId, spaceId });
  return result;
}

/** Switch to tabs elsewhere (#1734 part 2, spec 2026-11-28): the inputs of
 * miniSwitchRows. Every live runtime of the mini window's profile (a held
 * Space's set-aside runtime included, named by its Space), and the Space
 * records no runtime holds. */
function miniSwitchInputs(runtime) {
  // A window closed to the Dock (macOS) keeps its tabs and comes back for one.
  const live = windowRuntimes.all().filter((r) => r.profileId === runtime.profileId && (!r.closing || r.dockClosed));
  const shown = new Set(live.map((r) => r.workspaceId).filter(Boolean));
  return {
    windows: live.map((r) => ({
      self: r === runtime, mini: r.mini === true, spaceId: r.workspaceId ?? null,
      place: r.workspaceId ? namedWorkspaces.get(r.workspaceId)?.name ?? null : null,
      tabs: r.tabOrder.map((id) => tabs.get(id)).filter(Boolean)
        .map((t) => ({ id: t.id, title: displayTitle(t) || '', url: t.url, favicon: t.favicon, private: !!t.private })),
    })),
    saved: namedWorkspaces.list().filter((w) => !shown.has(w.id))
      .map((w) => ({ id: w.id, name: w.name, urls: w.urls, meta: w.meta })),
  };
}

/** After going somewhere from a mini window, it closes if it is untouched:
 * nothing in it but an unused start page (part 1's test). */
function closeMiniWindowIfUntouched(runtime) {
  if (!runtime?.mini || miniWindowMoveCandidates(runtime)) return false;
  runtime.window.close();
  return true;
}

function focusMiniSwitchTarget(target) {
  if (!target?.window || target.window.isDestroyed()) return;
  if (target.window.isMinimized()) target.window.restore();
  target.window.show();
  target.window.focus();
}

/** A pick from a mini window's switcher: the key is resolved again here.
 * A tab in a window on screen brings that window forward with it selected;
 * one in a Space set aside (held, or saved only) opens the Space with it
 * selected. Nothing moves or is duplicated; a tab gone since the list was
 * built answers `gone`. */
function goToMiniSwitchTab(runtime, key) {
  const gone = { ok: false, error: 'gone' };
  const parsed = miniSwitch.parseMiniSwitchKey(key);
  if (!runtime?.mini || !parsed) return gone;
  const { profileId } = runtime;
  // A window on screen; a held Space's runtime, or a window closed to the
  // Dock (closing, its window gone), opens through the Spaces controller.
  const live = (r) => !!r && !r.resident && !r.closing && !!r.window && !r.window.isDestroyed();
  const open = (spaceId) => {
    const { result, runtime: shown } = openSpaceInProfile({ profileId, spaceId });
    return result.ok && shown ? shown : null;
  };
  let target = null, select = null;
  if (parsed.kind === 'tab') {
    const tab = tabs.get(parsed.tabId), owner = windowRuntimes.runtimeForTab(parsed.tabId);
    if (!tab || !owner) {
      // Gone since the list was built (closed, or its held Space let go):
      // its Space, if it had one, is still worth showing.
      // A Space still on screen only lost the tab: say so rather than show it.
      if (!parsed.spaceId || !namedWorkspaces.get(parsed.spaceId) || live(workspaceOwner(runtime, parsed.spaceId))) return gone;
      target = open(parsed.spaceId);
    } else {
      if (tab.private || owner === runtime || owner.mini || owner.profileId !== profileId) return gone;
      if (owner.dockClosed && !owner.workspaceId) { createMainWindow(owner, { ensureStartTab: false }); target = owner; }
      else if (!live(owner) && !owner.workspaceId) return gone;
      else target = live(owner) ? owner : open(owner.workspaceId);
      select = parsed.tabId;
    }
  } else {
    const record = namedWorkspaces.get(parsed.spaceId), url = record?.urls?.[parsed.index];
    if (!record || !url) return gone;
    const owner = workspaceOwner(runtime, parsed.spaceId);
    target = live(owner) ? owner : open(parsed.spaceId);
    // Restoring can drop or reorder rows: the tab with the address nearest
    // its saved place.
    if (target) select = miniSwitch.nearestTabByUrl(target.tabOrder.map((id) => ({ id, url: tabs.get(id)?.url })), url, parsed.index);
  }
  if (!target) return { ok: false, error: 'busy' };
  // The mini window's panel closes without taking focus back from the window
  // it sent you to (settleElsewhere's rule, F41-86).
  withWindowRuntime(runtime, () => hideOverlay({ refocusContent: false }));
  if (select && target.tabOrder.includes(select)) withWindowRuntime(target, () => setActiveTab(select));
  focusMiniSwitchTarget(target);
  closeMiniWindowIfUntouched(runtime);
  return { ok: true };
}

/** File → Move to Space ▸ in a mini window: the profile's Spaces, then New
 * Space…, which opens the Spaces menu's editor in move mode. */
function miniWindowSpaceMenu(runtime) {
  const movable = !!miniWindowMoveCandidates(runtime);
  const spaces = spaceMoveTargets(runtime);
  return [
    ...spaces.map((space) => ({ label: space.name, enabled: movable && space.enabled,
      click: () => withWindowRuntime(runtime, () => moveMiniWindowToSpace(runtime, space.id, null)) })),
    ...(spaces.length ? [{ type: 'separator' }] : []),
    { label: mainI18n.t('tabMenu.newSpace'), enabled: movable && spaces.length < MAX_WORKSPACES,
      click: () => withWindowRuntime(runtime, () => showOverlay('spaces', { purpose: { miniNewSpace: true } })) },
  ];
}

// The global shortcut (Settings → General → Mini window shortcut). Off by
// default; registered only while Blanc runs, and only the one chosen.
let miniWindowShortcutRegistered = null;
let miniWindowShortcutStatus = 'off';
let appliedMiniWindowShortcut = null;
function syncMiniWindowShortcut(choice = settings.getSettings().miniWindowShortcut) {
  // Blanc Player has no mini windows, so it never claims a global shortcut.
  if (isPlayer()) choice = 'off';
  appliedMiniWindowShortcut = choice;
  const accelerator = miniWindow.miniWindowAccelerator(choice, process.platform);
  if (accelerator === miniWindowShortcutRegistered && miniWindowShortcutStatus !== 'unavailable') return miniWindowShortcutStatus;
  if (miniWindowShortcutRegistered) {
    try { globalShortcut.unregister(miniWindowShortcutRegistered); } catch { /* already gone */ }
    miniWindowShortcutRegistered = null;
  }
  if (!accelerator) { miniWindowShortcutStatus = 'off'; return miniWindowShortcutStatus; }
  let registered = false;
  try {
    registered = globalShortcut.register(accelerator, bindWindowRuntime(primaryRuntime, () => openMiniWindow()));
  } catch { registered = false; }
  if (registered) miniWindowShortcutRegistered = accelerator;
  // Another app holds the chord, or the desktop refuses global shortcuts.
  miniWindowShortcutStatus = registered ? 'on' : 'unavailable';
  return miniWindowShortcutStatus;
}
app.on('will-quit', () => {
  if (!miniWindowShortcutRegistered) return;
  try { globalShortcut.unregister(miniWindowShortcutRegistered); } catch { /* already gone */ }
  miniWindowShortcutRegistered = null;
});

/** Make `runtime` the owner of a tab that has left another window. Re-homes
 * the per-tab listener set too: wireTabView binds its owner runtime once at
 * attach time, so without this every media/find/beforeunload/window.open
 * handler would keep acting on the OLD window. A retained-storage quiet tab
 * keeps a live, still-wired WebContents in its sleep snapshot (wakeTab's
 * retained branch deliberately skips rewiring), so that view needs the same
 * treatment as an awake one. */
function rehomeTab(tab, runtime) {
  tab.runtimeId = runtime.id;
  windowRuntimes.attachTab(runtime, tab.id);
  const wiredView = liveContents(tab) ? tab.view : (sleepSnapshots.get(tab.id)?.view ?? null);
  const wiredWc = wiredView?.webContents;
  if (wiredWc && !wiredWc.isDestroyed()) {
    unwireTabView(wiredWc);
    wireTabView(tab, wiredView, { owner: runtime, adopted: !!tab.adopted });
  }
}

/** Detach a tab from `source` before it moves to a new window: cancel its
 * permission prompts, hand off Glance and the selection, drop it from the
 * order and ungroup it (a group spanning two windows isn't modeled). Shared
 * by Move Tab and Move Group to New Window. */
function detachTabForMove(source, id, { keepSpacesEditor = false } = {}) {
  const tab = tabs.get(id);
  // Detach from the source window. A pending permission prompt belongs to
  // this window's runtime and would float over unrelated content (and its
  // per-tab cancel path could never find it again post-move) — cancel it,
  // same as closeTab; the page re-requests in the new window. If the tab
  // is the Glance pane, close that; if active with a reference beside it,
  // promote the reference (closeTab's rule); otherwise hand focus to the
  // MRU survivor with the right-neighbour as fallback. The view is hidden
  // at that point (active → survivor selection, Glance → closeGlance). On
  // Linux a view shown here before stays a child of this window until the
  // new one attaches it (tab-view-lifecycle.js).
  withWindowRuntime(source, () => {
    cancelPermissionPromptsForTab(id);
    if (rt().glanceTabId === id) closeGlance({ focusContent: false });
    if (rt().activeTabId === id) {
      // Moving the main page away with a reference beside it is the same
      // transition as closing the main page: the reference becomes the sole
      // page and Glance collapses. Clear glanceTabId FIRST so setActiveTab
      // takes its ordinary path — its promote branch would otherwise keep the
      // departing tab as the reference of a window it no longer belongs to.
      const referenceId = rt().glanceTabId && tabs.has(rt().glanceTabId) ? rt().glanceTabId : null;
      if (referenceId) endGlance();
      const mruId = referenceId ?? previousSurvivor(rt().activationHistory,
        (tid) => tid !== id && tabs.has(tid) && windowRuntimes.runtimeForTab(tid) === rt());
      const survivor = mruId ?? pickSurvivorTabId(source.tabOrder, id);
      if (survivor != null) setActiveTab(survivor, { focusContent: false, keepSpacesEditor });
    }
    source.tabOrder = source.tabOrder.filter((tid) => tid !== id);
    source.activationHistory = (source.activationHistory ?? []).filter((tid) => tid !== id);
    rt().tabsWantingAddressBarFocus.delete(id);
    tab.groupId = null; // ungroup BEFORE pruning, or the empty group survives
    pruneEmptyGroups();
    broadcastTabs(); // persists the session as part of the broadcast
  });
}

/** "Move Tab to New Window": detach the tab from its window and adopt it into
 * a fresh one via openNewWindow's adoptTabId mode (shared scaffold = shared
 * guards and bring-up sequencing). Ungrouped on move — a group spanning two
 * windows isn't a modeled concept (context-menus design §6). Pin and mute
 * state travel with the tab. */
function moveTabToNewWindow(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  if (tab.splitId) removeTabFromSplit(id);
  // Never mid-sleep-transition: teardown/wake own the view lifecycle, and
  // sleepTab's revalidation now also refuses a tab that changed runtimes.
  if (tab.sleeping || tab.waking) return;
  const source = windowRuntimes.runtimeForTab(id);
  if (!source || source.tabOrder.length <= 1) return; // sole tab — no-op
  // Checked BEFORE the source surgery: openNewWindow throws on a pending
  // profile deletion, which would otherwise strand a detached tab.
  if (profileDeletions.hasPendingProfileDeletion(source.profileId)) return;

  // 1. Detach from the source window (detachTabForMove).
  detachTabForMove(source, id);

  // 2. Shared window bring-up + adoption (runtimeId, attachTab, listener
  //    rewire, activation, focus, menu) all live in openNewWindow's adopt
  //    branch, keeping guards and sequencing in one place.
  openNewWindow({ profileId: source.profileId, adoptTabId: id });
}

/** Move to Space ▸ can take this tab out of `owner`: never a private tab
 * (a space never keeps one), the window's only tab, or a page a space's
 * record can't hold; and never a page using the camera or microphone, playing
 * sound, sharing its screen, holding a popup, or mid quiet transition, since
 * a space set aside keeps its pages out of sight with no window to stop them
 * (the same work residentHasLiveProtection guards). The target's own state
 * is per space (spaceMoveTargets). */
function canMoveTabToSpace(tab, owner, allowLast = false) {
  return !!tab && !tab.private && !tab.sleeping && !tab.waking && !tab.capturing
    && !tab.audible && !tab.displayShareBlocking && !!persistableUrl(tab.url)
    && !popupChildCounts.get(tab.id) && (allowLast || owner.tabOrder.length > 1)
    && !owner.resident && !owner.closing && !owner.workspaceTransition && !sessionReadOnly
    && !profileDeletions.hasPendingProfileDeletion(owner.profileId);
}

/** Whether a space can receive a tab now: not while the window or set-aside
 * runtime holding it is closing or mid switch. */
function spaceCanReceive(owner, workspaceId) {
  const holder = workspaceOwner(owner, workspaceId);
  return !holder || (!holder.closing && !holder.workspaceTransition);
}

/** The Move to Space ▸ rows for a tab in `owner`: every space of the profile,
 * the window's own marked, a busy one disabled. The menu and the action read
 * the same two predicates, so a row is never enabled for a move the action
 * would refuse. */
function spaceMoveTargets(owner) {
  return namedWorkspaces.list().map((w) => ({
    id: w.id, name: w.name, current: w.id === owner.workspaceId, enabled: spaceCanReceive(owner, w.id),
  }));
}

/** Move to Space ▸ (#1060): take one tab out of its window and into a space
 * of the same profile, where it lands last and ungrouped (a group spanning
 * two spaces isn't modeled, as with Move Tab to New Window). The window stays
 * where it is. The page itself moves, never a copy: a space shown in another
 * window or set aside receives the tab, and a space open nowhere is first set
 * aside from its saved tabs (born quiet, as a switch materializes them), then
 * kept within the set-aside budget like a switch.
 *
 * Persistence runs in space-move.js's order: the space's record is written
 * first, already holding the tab, and checked; only then does the tab move.
 * A failed write moves nothing. Returns { ok: true } only when the write and
 * the live transfer both succeed, otherwise { ok: false, error, moved }. */
function moveTabToSpace(id, workspaceId, creation = null) {
  const tab = tabs.get(id);
  const source = windowRuntimes.runtimeForTab(id);
  if (!tab || !source) return { ok: false, error: 'refused', moved: false };
  return withWindowRuntime(source, () => {
    let workspace = creation ? null : namedWorkspaces.get(workspaceId);
    let target = null;
    let materialized = false;
    let floorId = null;
    let origin = null;
    let settledInTarget = false;
    const result = runSpaceMove({
      check() {
        if (!canMoveTabToSpace(tab, source) || (!creation && source.workspaceId === workspaceId)) return { ok: false, error: 'refused' };
        if (creation) {
          const valid = namedWorkspaces.validateCreate(creation.name);
          if (!valid.ok) return valid;
        } else if (!workspace) return { ok: false, error: 'not-found' };
        if (!creation && !spaceCanReceive(source, workspaceId)) return { ok: false, error: 'busy' };
        // Enough to put the tab back whole if the transfer fails: its place,
        // its group's record (detaching prunes a group it emptied) and whether
        // it was the current tab.
        const group = source.groups.find((g) => g.id === tab.groupId) ?? null;
        origin = { index: source.tabOrder.indexOf(id), group: group ? groupRecord(group) : null, wasActive: source.activeTabId === id };
        target = creation ? null : workspaceOwner(source, workspaceId);
        return { ok: true };
      },
      prepare() {
        if (!target) {
          target = makeResidentRuntime(source.profileId);
          materialized = true;
          // Materializing creates every saved tab (quiet); as in stageWorkspace,
          // no session write runs until the move is committed.
          const priorSuspended = sessionPersistenceSuspended;
          sessionPersistenceSuspended = true;
          try {
            if (!creation) withWindowRuntime(target, () => applyWorkspaceToWindow(target, workspace));
          } finally {
            sessionPersistenceSuspended = priorSuspended;
          }
          target.workspaceId = workspace?.id ?? null;
          // A space saved empty comes back as one blank start page (the floor
          // applyWorkspaceToWindow lays); the moved tab replaces it.
          const [only] = target.tabOrder;
          if (target.tabOrder.length === 1 && tabs.get(only)?.url === NEW_TAB_URL) floorId = only;
        }
        const base = workspaceCapture(target, { previousActiveIndex: workspace?.activeIndex ?? 0 });
        const next = appendTabToCapture(floorId != null ? emptiedCapture(base) : base, {
          url: persistableUrl(tab.url),
          pinned: !!tab.pinned,
          meta: sessionTabMeta(tab),
          localFile: tab.localFile === true,
          inheritsDocumentPolicy: tab.inheritsDocumentPolicy === true,
        });
        // A set-aside space with no selection shows the moved tab when opened.
        if (floorId != null || (target.resident && !target.activeTabId)) next.activeIndex = next.urls.length - 1;
        return { ok: true, next };
      },
      discard() {
        if (materialized && target) disposeResident(target);
      },
      write(next) {
        const fault = takeSpaceMoveFault('write');
        if (fault) return { ok: false, error: fault };
        if (!creation) return namedWorkspaces.saveCapture(workspace.id, next);
        const saved = namedWorkspaces.create({ ...creation, capture: next });
        if (saved.ok) {
          workspace = saved.workspace;
          target.workspaceId = workspace.id;
        }
        return saved;
      },
      transfer() {
        if (tab.splitId) removeTabFromSplit(id);
        detachTabForMove(source, id, { keepSpacesEditor: !!creation });
        if (takeSpaceMoveFault('transfer')) throw new Error('injected: transfer failed after detaching');
        withWindowRuntime(target, () => {
          target.tabOrder = [...target.tabOrder, id];
          rehomeTab(tab, target);
          if (floorId != null) {
            closeTab(floorId, { record: false, selectReplacement: false });
            target.activeTabId = id;
          }
          if (target.resident && !target.activeTabId) target.activeTabId = id;
        });
      },
      reconcile() {
        // Whole in the space: it moved. Otherwise it belongs in its window,
        // never half in each and never in neither. (Runs in `source`'s scope.)
        if (target && windowRuntimes.runtimeForTab(id) === target && target.tabOrder.includes(id)) {
          source.tabOrder = source.tabOrder.filter((tid) => tid !== id);
          settledInTarget = true;
          withWindowRuntime(target, () => broadcastTabs());
          return true;
        }
        if (target) target.tabOrder = target.tabOrder.filter((tid) => tid !== id);
        if (!source.tabOrder.includes(id)) {
          const order = [...source.tabOrder];
          order.splice(Math.min(Math.max(origin.index, 0), order.length), 0, id);
          source.tabOrder = order;
        }
        if (windowRuntimes.runtimeForTab(id) !== source) rehomeTab(tab, source);
        // Back in its group; a group it was alone in comes back too.
        if (origin.group) {
          if (!source.groups.some((g) => g.id === origin.group.id)) source.groups = [...source.groups, groupRecord(origin.group)];
          tab.groupId = origin.group.id;
        }
        if (origin.wasActive) setActiveTab(id, { focusContent: false, keepSpacesEditor: !!creation });
        broadcastTabs();
        return false;
      },
      rewrite() {
        // The record from what the space really holds; then the housekeeping
        // finish() would have done, so a failed move leaves no space set aside
        // that the budget and the Spaces menu don't know about.
        const fault = takeSpaceMoveFault('rewrite');
        const saved = fault ? { ok: false, error: fault }
          : namedWorkspaces.saveCapture(workspace.id, workspaceCapture(target, { previousActiveIndex: workspace.activeIndex }));
        if (materialized && !settledInTarget) disposeResident(target);
        else if (target.resident) scheduleMakeRoomForSpaces(source.profileId, 'a failed move');
        broadcastWorkspacesUpdated();
        return saved;
      },
      finish() {
        withWindowRuntime(target, () => broadcastTabs());
        broadcastWorkspacesUpdated();
        if (target.resident) scheduleMakeRoomForSpaces(source.profileId, 'a move');
      },
    });
    if (creation && workspace) {
      noteSpaceCreated();
      return { ...result, ...(result.ok ? {} : { error: 'saved-not-moved' }), workspaceId: workspace.id };
    }
    return result;
  });
}

/** Several selected rows share one write-ahead capture. Splits transfer as
 * units; after an exception only complete units may remain in the target.
 * With `group` (Move Group to Space ▸, D8) the tabs arrive as that group,
 * with its name and colour, or join the target's group of the same name
 * (two groups never differ only by case); the window's selection is kept. */
function moveTabsToSpace(ids, workspaceId, creation = null, { group = null, keepGroups = false } = {}) {
  const source = rt(), members = batchMembers(ids);
  if (!members || !members.every(tab => canMoveTabToSpace(tab, source, true))) return { ok: false, error: 'busy', movedCount: 0 };
  ids = source.tabOrder.filter(id => ids.includes(id));
  const origin = { order: [...source.tabOrder], groups: structuredClone(source.groups), splits: structuredClone(source.splits), active: source.activeTabId,
    fields: new Map(ids.map(id => [id, { groupId: tabs.get(id).groupId, splitId: tabs.get(id).splitId }])) };
  const units = selectionRows(members);
  // `keepGroups` (a whole mini window moving, #1734): each moved tab keeps
  // its group, which lands as a fresh group or joins the target's group of
  // the same name, as Move Group to Space ▸ does for one group.
  const keptGroups = new Map();
  let workspace = creation ? null : namedWorkspaces.get(workspaceId);
  let target = null, materialized = false, targetFloor = null, sourceFloor = null;
  let movedCount = 0, reconciled = false, landing = null;
  const priorSelection = [...(source.selectedTabIds ?? [])];
  const suspended = sessionPersistenceSuspended;
  sessionPersistenceSuspended = true; tabStateBroadcastSuppressionDepth++;
  let result;
  try {
    result = runSpaceMove({
      check() {
        if (creation) return namedWorkspaces.validateCreate(creation.name);
        if (!workspace) return { ok: false, error: 'not-found' };
        return workspaceId !== source.workspaceId && spaceCanReceive(source, workspaceId) ? { ok: true } : { ok: false, error: 'busy' };
      },
      prepare() {
        target = creation ? null : workspaceOwner(source, workspaceId);
        if (!target) {
          target = makeResidentRuntime(source.profileId); materialized = true;
          if (!creation) withWindowRuntime(target, () => applyWorkspaceToWindow(target, workspace));
          target.workspaceId = workspace?.id ?? null;
          if (target.tabOrder.length === 1 && tabs.get(target.tabOrder[0])?.url === NEW_TAB_URL) targetFloor = target.tabOrder[0];
        }
        let next = workspaceCapture(target, { previousActiveIndex: workspace?.activeIndex ?? 0 });
        if (targetFloor) next = emptiedCapture(next);
        const before = next.urls.length;
        for (const id of ids) {
          const tab = tabs.get(id);
          next = appendTabToCapture(next, { url: persistableUrl(tab.url), pinned: tab.pinned, meta: sessionTabMeta(tab),
            localFile: tab.localFile === true, inheritsDocumentPolicy: tab.inheritsDocumentPolicy === true });
        }
        if (group) {
          const same = target.groups.find(g => sameGroupName(g.name, group.name));
          // A fresh id: group pruning looks at every tab, so a shared id would
          // keep the emptied source group alive behind the moved tabs.
          const id = same?.id ?? crypto.randomUUID();
          landing = { id, record: same ? null : { ...groupRecord(group), id } };
          next.groupIds = next.groupIds.map((gid, index) => index >= before ? id : gid);
          if (landing.record) next.groups = [...(next.groups ?? []), landing.record];
        }
        if (keepGroups) {
          keptGroups.clear();
          next.groupIds = [...next.groupIds];
          ids.forEach((id, k) => {
            const sourceGroup = origin.groups.find((g) => g.id === origin.fields.get(id).groupId);
            if (!sourceGroup) return;
            if (!keptGroups.has(sourceGroup.id)) {
              const same = target.groups.find((g) => sameGroupName(g.name, sourceGroup.name));
              const landed = same?.id ?? crypto.randomUUID();
              const record = same ? null : { ...groupRecord(sourceGroup), id: landed };
              keptGroups.set(sourceGroup.id, { id: landed, record });
              if (record) next.groups = [...(next.groups ?? []), record];
            }
            next.groupIds[before + k] = keptGroups.get(sourceGroup.id).id;
          });
        }
        const captured = captureSplits(origin.splits, ids);
        if (captured.splits.length) {
          next.splits = [...(next.splits ?? []), ...captured.splits];
          next.splitIds = [...(next.splitIds ?? Array(next.urls.length).fill(null)).slice(0, before), ...captured.splitIds];
        }
        return { ok: true, next };
      },
      discard() { if (materialized && target) disposeResident(target); },
      write(next) {
        const fault = takeSpaceMoveFault('write'); if (fault) return { ok: false, error: fault };
        if (!creation) return namedWorkspaces.saveCapture(workspaceId, next);
        const saved = namedWorkspaces.create({ ...creation, capture: next });
        if (saved.ok) { workspace = saved.workspace; target.workspaceId = workspace.id; }
        return saved;
      },
      transfer() {
        const survivor = source.tabOrder.find(id => !ids.includes(id)) ?? (sourceFloor = createTab(newTabUrl()));
        if (ids.includes(source.activeTabId)) setActiveTab(survivor, { focusContent: false, keepSpacesEditor: !!creation });
        for (const unit of units) {
          for (const id of unit) detachTabForMove(source, id, { keepSpacesEditor: !!creation });
          for (const id of unit) {
            target.tabOrder.push(id); rehomeTab(tabs.get(id), target);
            if (landing) {
              tabs.get(id).groupId = landing.id;
              if (!target.groups.some(g => g.id === landing.id)) target.groups.push({ ...landing.record });
            }
            const kept = keptGroups.get(origin.fields.get(id).groupId);
            if (kept) {
              tabs.get(id).groupId = kept.id;
              if (kept.record && !target.groups.some(g => g.id === kept.id)) target.groups.push({ ...kept.record });
            }
            if (takeSpaceMoveFault('transfer-pane')) throw new Error('injected: incomplete split transfer');
          }
          const split = origin.splits.find(split => split.tabIds.every(id => unit.includes(id)));
          if (split) {
            source.splits = source.splits.filter(item => item.id !== split.id);
            target.splits.push(structuredClone(split));
          }
          movedCount += unit.length;
          if (takeSpaceMoveFault('transfer')) throw new Error('injected: batch transfer after first row');
        }
        if (targetFloor) withWindowRuntime(target, () => closeTab(targetFloor, { record: false, selectReplacement: false }));
        if (!target.activeTabId) target.activeTabId = ids[0];
      },
      reconcile() {
        const moved = new Set();
        for (const unit of units) {
          if (unit.every(id => windowRuntimes.runtimeForTab(id) === target && target.tabOrder.includes(id))) unit.forEach(id => moved.add(id));
          else for (const id of unit) {
            target.tabOrder = target.tabOrder.filter(tid => tid !== id);
            rehomeTab(tabs.get(id), source); Object.assign(tabs.get(id), origin.fields.get(id));
          }
        }
        movedCount = moved.size;
        source.tabOrder = [...origin.order.filter(id => !moved.has(id)), ...source.tabOrder.filter(id => !origin.order.includes(id))];
        source.groups = origin.groups.filter(group => source.tabOrder.some(id => tabs.get(id)?.groupId === group.id));
        source.splits = origin.splits.filter(split => split.tabIds.every(id => !moved.has(id)));
        target.splits = target.splits.filter(split => split.tabIds.every(id => windowRuntimes.runtimeForTab(id) === target));
        target.groups = target.groups.filter(g => target.tabOrder.some(id => tabs.get(id)?.groupId === g.id));
        if (sourceFloor && ids.some(id => !moved.has(id))) {
          closeTab(sourceFloor, { record: false, selectReplacement: false }); sourceFloor = null;
        }
        if (!moved.has(origin.active)) { source.activeTabId = null; setActiveTab(origin.active, { focusContent: false, keepSpacesEditor: !!creation }); }
        else if (!source.activeTabId) setActiveTab(source.tabOrder[0], { focusContent: false, keepSpacesEditor: !!creation });
        if (moved.size && targetFloor) withWindowRuntime(target, () => closeTab(targetFloor, { record: false, selectReplacement: false }));
        if (!target.activeTabId || !target.tabOrder.includes(target.activeTabId)) target.activeTabId = target.tabOrder[0] ?? null;
        reconciled = true;
        return moved.size > 0;
      },
      rewrite() {
        const fault = takeSpaceMoveFault('rewrite');
        const saved = fault ? { ok: false, error: fault } : namedWorkspaces.saveCapture(workspace.id, workspaceCapture(target, { previousActiveIndex: workspace.activeIndex }));
        if (materialized && !movedCount) disposeResident(target);
        return saved;
      },
      finish() {},
    });
  } finally { sessionPersistenceSuspended = suspended; tabStateBroadcastSuppressionDepth--; }
  // If the exception came after the final row arrived and reconciliation
  // confirmed every tab, the requested move is complete.
  if (!result.ok && reconciled && movedCount === ids.length) result = { ok: true };
  const kept = group ? priorSelection : result.ok ? [] : ids;
  Object.assign(source, selectionState(kept.filter(id => windowRuntimes.runtimeForTab(id) === source), null, tabLayoutList(source)));
  source.selectionRevision = (source.selectionRevision ?? 0) + 1;
  broadcastTabs();
  if (target && (!materialized || movedCount)) {
    // A failed recovery write must keep its durable write-ahead copy. Merely
    // publishing the live rows must not immediately autosave over it.
    const prior = sessionPersistenceSuspended;
    if (!result.ok && result.recorded === false) sessionPersistenceSuspended = true;
    try { withWindowRuntime(target, () => broadcastTabs()); } finally { sessionPersistenceSuspended = prior; }
    if (target.resident) scheduleMakeRoomForSpaces(source.profileId, 'a batch move');
  }
  broadcastWorkspacesUpdated();
  if (creation && workspace) noteSpaceCreated();
  return { ...result, movedCount, ...(creation && workspace ? { workspaceId: workspace.id } : {}),
    ...(!result.ok && movedCount ? { error: 'moved-partly' } : {}) };
}

function createSpaceWithTabs(name, identity, ids) {
  // New Space… from the group menu: the editor was opened for exactly this
  // group's tabs, so they arrive as the group.
  const groupId = rt().overlayMode === 'spaces' ? rt().overlayPurpose?.newSpaceGroupId : null;
  const group = groupId ? rt().groups.find(g => g.id === groupId) : null;
  const members = group ? groupMemberIds(rt(), group.id) : [];
  const asGroup = group && Array.isArray(ids) && members.length === ids.length && members.every(id => ids.includes(id));
  const result = moveTabsToSpace(ids, null, { name, color: typeof identity?.color === 'string' ? identity.color : undefined,
    symbol: typeof identity?.symbol === 'string' ? identity.symbol : undefined }, { group: asGroup ? group : null });
  const error = result.workspaceId && !result.ok ? 'saved-not-moved' : ({ refused: 'busy', 'prepare-failed': 'activation-failed' }[result.error] ?? result.error);
  return { ok: result.ok, movedCount: result.movedCount ?? 0, ...(error ? { error } : {}), ...(result.workspaceId ? { workspaceId: result.workspaceId } : {}), ...workspacesProjection() };
}

/** Link menus retain their source runtime, but revalidate it on click. */
function linkSpaceSource(opener, url) {
  const source = windowRuntimes.runtimeForTab(opener?.id);
  return canOpenLinkInSpace(opener, url) && tabs.get(opener.id) === opener
    && source === rt() && !source.resident && !source.closing && !source.workspaceTransition
    && !sessionReadOnly && !profileDeletions.hasPendingProfileDeletion(source.profileId);
}

function linkSpaceMenuItems(opener, url, text) {
  if (!linkSpaceSource(opener, url)) return [];
  const source = rt();
  const spaces = namedWorkspaces.list();
  if (!spaces.length) return [];
  const submenu = spaces.filter(w => w.id !== source.workspaceId).map(w => ({
    id: `link-space:${w.id}`, label: w.name, enabled: spaceCanReceive(source, w.id),
    click: () => withWindowRuntime(source, () => openLinkInSpace(opener, url, w.id, text)),
  }));
  if (submenu.length) submenu.push({ type: 'separator' });
  submenu.push({ id: 'link-space-new', label: mainI18n.t('tabMenu.newSpace'), enabled: spaces.length < MAX_WORKSPACES,
    click: () => withWindowRuntime(source, () => {
      if (!linkSpaceSource(opener, url) || namedWorkspaces.list().length >= MAX_WORKSPACES) return false;
      // The URL stays in main. A renderer can submit identity, not substitute
      // another link (or replay a local-file grant) at the create boundary.
      source.newSpaceLink = { tabId: opener.id, url, title: linkTitle(url, text) };
      showOverlay('spaces', { purpose: { newSpaceLinkTitle: linkTitle(url, text) } });
      return true;
    }),
  });
  return [{ label: mainI18n.t('contextMenu.openLinkInSpace'), submenu }];
}

function openLinkInSpace(opener, url, workspaceId, text) {
  const source = rt();
  let target = null, previousOrder = null;
  const workspace = namedWorkspaces.get(workspaceId);
  const result = openLinkInSpaceWith(opener, url, workspaceId, {
    title: text,
    check() {
      if (!linkSpaceSource(opener, url) || source.workspaceId === workspaceId) return { ok: false, error: 'busy' };
      if (!workspace) return { ok: false, error: 'not-found' };
      if (!spaceCanReceive(source, workspaceId)) return { ok: false, error: 'busy' };
      target = workspaceOwner(source, workspaceId);
      previousOrder = target ? [...target.tabOrder] : null;
      return { ok: true, visible: !!target && !target.resident, resident: !!target?.resident };
    },
    capture: () => target ? workspaceCapture(target, { previousActiveIndex: workspace.activeIndex }) : workspace,
    write(next) {
      const fault = takeSpaceMoveFault('write');
      return fault ? { ok: false, error: fault } : namedWorkspaces.saveCapture(workspaceId, next);
    },
    create(link, title, asleep) {
      const id = withWindowRuntime(target, () => createTab(link, { title, asleep }));
      if (takeSpaceMoveFault('transfer')) throw new Error('injected: link creation failed after registration');
      return id;
    },
    rollback() {
      if (!target) return;
      withWindowRuntime(target, () => {
        for (const id of [...target.tabOrder]) {
          if (!previousOrder.includes(id)) closeTab(id, { record: false, selectReplacement: false });
        }
      });
    },
  });
  if (result.ok) {
    if (target) withWindowRuntime(target, () => broadcastTabs());
    announceSplit(mainI18n.t('ws.announce.openedIn', { space: workspace.name }));
  } else showOverlay('spaces', { purpose: { spaceLinkError: { name: workspace?.name ?? '', error: result.error } } });
  broadcastWorkspacesUpdated();
  return result;
}

function createSpaceWithLink(name, identity) {
  const source = rt();
  const link = source.newSpaceLink;
  const opener = tabs.get(link?.tabId);
  if (!link || source.overlayMode !== 'spaces' || source.overlayPurpose?.newSpaceLinkTitle == null
    || !linkSpaceSource(opener, link.url)) return { ok: false, error: 'not-found' };
  const fault = takeSpaceMoveFault('write');
  const result = fault ? { ok: false, error: fault } : namedWorkspaces.create({
    name, color: typeof identity?.color === 'string' ? identity.color : undefined,
    symbol: typeof identity?.symbol === 'string' ? identity.symbol : undefined,
    capture: appendTabToCapture({ urls: [], groupIds: [], pinned: [], meta: [], groups: [], activeIndex: 0 }, {
      url: link.url, pinned: false, meta: { title: link.title, favicon: null },
    }),
  });
  if (result.ok) {
    source.newSpaceLink = null;
    noteSpaceCreated();
    announceSplit(mainI18n.t('ws.announce.openedIn', { space: result.workspace.name }));
    broadcastWorkspacesUpdated();
  }
  return { ok: result.ok, ...(result.error ? { error: result.error } : {}),
    ...(result.workspace ? { workspaceId: result.workspace.id } : {}), ...workspacesProjection() };
}

/** The editor remembers the context-menu tab, not whichever tab is active later. */
function beginNewSpaceForTab(id) {
  const tab = tabs.get(id);
  if (!canMoveTabToSpace(tab, rt()) || windowRuntimes.runtimeForTab(id) !== rt()
    || namedWorkspaces.list().length >= MAX_WORKSPACES) return false;
  showOverlay('spaces', { purpose: { newSpaceTabId: id } });
  return true;
}

function createSpaceWithTab(name, identity, id) {
  if (windowRuntimes.runtimeForTab(id) !== rt()) return { ok: false, error: 'not-found' };
  const result = moveTabToSpace(id, null, {
    name, color: typeof identity?.color === 'string' ? identity.color : undefined,
    symbol: typeof identity?.symbol === 'string' ? identity.symbol : undefined,
  });
  // Internal move details stay in main; the bridge uses workspace errors.
  const error = { refused: 'busy', 'prepare-failed': 'activation-failed' }[result.error] ?? result.error;
  broadcastWorkspacesUpdated();
  return { ok: result.ok, ...(error ? { error } : {}),
    ...(result.workspaceId ? { workspaceId: result.workspaceId } : {}), ...workspacesProjection() };
}

// Acceptance-only faults for Move to Space (space-move.js's steps): each armed
// step fails once with its error. Never armed outside BLANC_TEST=1.
const spaceMoveFaults = new Map();
function armSpaceMoveFault(step, error = 'storage-failed') {
  if (!acceptanceTestMode) return false;
  if (!['write', 'transfer', 'transfer-pane', 'rewrite'].includes(step)) return false;
  spaceMoveFaults.set(step, String(error));
  return true;
}
function takeSpaceMoveFault(step) {
  if (!acceptanceTestMode || !spaceMoveFaults.has(step)) return null;
  const error = spaceMoveFaults.get(step);
  spaceMoveFaults.delete(step);
  return error;
}

/** "New Tab in Group" (group menu): a new tab at the end of the group,
 * selected with the address field focused. */
function newTabInGroup(groupId) {
  const runtime = rt();
  if (!runtime.groups.some((group) => group.id === groupId)) return null;
  const id = createTab(newTabUrl(), { groupId });
  if (!id) return null;
  runtime.tabOrder = placeInGroup(runtime.tabOrder, tabLayoutList(runtime), id, groupId);
  setActiveTab(id, { focusContent: false, focusAddress: true });
  broadcastTabs();
  return id;
}

/** "Move Group to New Window" (group menu): every member, in order, into a
 * fresh window with the same group record. Refused while a member is mid
 * sleep transition, when the group holds every tab in its window, or while
 * the profile is being deleted. */
function moveGroupToNewWindow(groupId) {
  const source = rt();
  const group = source.groups.find((g) => g.id === groupId);
  if (!group) return false;
  const ids = source.tabOrder.filter((id) => tabs.get(id)?.groupId === groupId);
  if (!ids.length || ids.length >= source.tabOrder.length) return false;
  if (ids.some((id) => tabs.get(id)?.sleeping || tabs.get(id)?.waking)) return false;
  if (profileDeletions.hasPendingProfileDeletion(source.profileId)) return false;
  const record = groupRecord(group);
  const activeTabId = ids.includes(source.activeTabId) ? source.activeTabId : null;
  // Select a tab that stays first, so detaching never selects (and wakes)
  // a member that is about to leave too.
  if (activeTabId) {
    withWindowRuntime(source, () => {
      if (rt().glanceTabId && ids.includes(rt().glanceTabId)) closeGlance({ focusContent: false });
      const stays = (tid) => !ids.includes(tid) && tabs.has(tid) && windowRuntimes.runtimeForTab(tid) === source;
      const survivor = previousSurvivor(source.activationHistory, stays)
        ?? source.tabOrder.find(stays);
      if (survivor) setActiveTab(survivor, { focusContent: false });
    });
  }
  for (const id of ids) detachTabForMove(source, id);
  openNewWindow({ profileId: source.profileId, adoptTabIds: ids, group: record, activeTabId });
  return true;
}

function groupMemberIds(runtime, groupId) {
  return runtime.tabOrder.filter((id) => tabs.get(id)?.groupId === groupId);
}

/** Move Group to Space ▸ (D8) can take this group: every member could go
 * through Move to Space ▸ on its own, and the group can be the window's
 * whole content (the window keeps a blank start page, as D7 allows). */
function canMoveGroupToSpace(source, groupId) {
  const ids = groupMemberIds(source, groupId);
  const members = ids.length ? batchMembers(ids) : null;
  return !!members && members.every((tab) => canMoveTabToSpace(tab, source, true)) ? ids : null;
}

/** Move Group to Space ▸ (D8): every member, in order, into `workspaceId`
 * as the same group (moveTabsToSpace's `group`), through the §3 write-first
 * orchestrator. A failure opens the Spaces menu with its reason, as Move to
 * Space ▸ does for tabs. */
function moveGroupToSpace(groupId, workspaceId) {
  const source = rt();
  const group = source.groups.find((g) => g.id === groupId);
  const ids = group ? canMoveGroupToSpace(source, groupId) : null;
  if (!ids || workspaceId === source.workspaceId) return { ok: false, error: 'busy', movedCount: 0 };
  const result = moveTabsToSpace(ids, workspaceId, null, { group });
  if (result.ok) {
    announceSplit(mainI18n.t('ws.announce.groupMovedTo', { space: namedWorkspaces.get(workspaceId)?.name ?? '' }));
  } else {
    showOverlay('spaces', { purpose: { spaceMoveError: {
      name: namedWorkspaces.get(workspaceId)?.name ?? '', error: result.error, movedCount: result.movedCount ?? 0,
    } } });
  }
  scheduleMenuRebuild();
  return result;
}

/** New Space… under Move Group to Space ▸: the Spaces editor, bound to this
 * group (createSpaceWithTabs reads the purpose back). */
function beginNewSpaceForGroup(groupId) {
  const group = rt().groups.find((g) => g.id === groupId);
  const ids = group ? canMoveGroupToSpace(rt(), groupId) : null;
  if (!ids || namedWorkspaces.list().length >= MAX_WORKSPACES) return false;
  showOverlay('spaces', { purpose: { newSpaceTabIds: ids, newSpaceGroupId: groupId, newSpaceGroupName: group.name } });
  return true;
}

/** The group menu's Move Group to Space ▸: a native menu of the profile's
 * spaces at `point` (overlay coordinates, from the group menu's button).
 * Space names are radio items, which the pseudo-locale sweep skips. */
function openGroupSpaceMenu(groupId, point) {
  const source = rt();
  if (!hasLiveWindow() || !source.groups.some((g) => g.id === groupId)) return false;
  const spaces = spaceMoveTargets(source);
  if (!spaces.length) return false;
  const movable = !!canMoveGroupToSpace(source, groupId);
  const template = [
    ...spaces.map((space) => ({
      label: space.name, type: 'radio', checked: space.current,
      enabled: movable && !space.current && space.enabled,
      click: () => withWindowRuntime(source, () => moveGroupToSpace(groupId, space.id)),
    })),
    { type: 'separator' },
    { id: 'group-space-new', label: mainI18n.t('tabMenu.newSpace'), enabled: movable && spaces.length < MAX_WORKSPACES,
      click: () => withWindowRuntime(source, () => beginNewSpaceForGroup(groupId)) },
  ];
  // The group menu has closed by now; its view keeps the bounds it had.
  const bounds = source.overlayView?.getBounds() ?? { x: 0, y: 0 };
  const menu = Menu.buildFromTemplate(template);
  try {
    menu.popup({ window: source.window, x: Math.round(bounds.x + (Number(point?.x) || 0)), y: Math.round(bounds.y + (Number(point?.y) || 0)) });
  } catch { return false; /* window died mid-popup */ }
  return true;
}

function openNewProfileWindow(name) {
  const profile = localProfiles.createLocalProfile(name, {
    defaultName: (number) => mainI18n.t('profile.defaultName', { number }),
  });
  const runtimeId = openNewWindow({ profileId: profile.id });
  scheduleMenuRebuild();
  return { profile, runtimeId };
}

// Profile errors carry a `code` (local-profiles.js, local-profile-model.js,
// profile-deletions.js); Settings shows its interface text. An error without a
// known code keeps its own message, a technical detail as before, or the
// fallback when it has none.
const PROFILE_ERROR_KEYS = {
  'registry-newer': 'profile.error.registryNewer',
  'profile-limit': 'profile.error.limit',
  'name-required': 'profile.error.nameRequired',
  'not-renamable': 'profile.error.notRenamable',
  'unknown-profile': 'profile.error.unknown',
  'default-protected': 'profile.error.defaultProtected',
  'not-deletable': 'profile.error.onlyNamedDeletable',
  'delete-start-disk': 'profile.error.deleteStartDisk',
  'deletion-persist': 'profile.error.deletionPersist',
  bookkeeping: 'profile.error.bookkeeping',
  'workspaces-remove': 'profile.error.workspacesRemove',
};

function profileErrorText(error, fallbackKey) {
  if (Object.hasOwn(PROFILE_ERROR_KEYS, error?.code ?? '')) {
    return mainI18n.t(PROFILE_ERROR_KEYS[error.code], {
      limit: error.limit,
      name: localProfiles.getLocalProfile(DEFAULT_PROFILE_ID)?.name,
    });
  }
  return error?.message || mainI18n.t(fallbackKey);
}

function profileDeletionFinishing(error) {
  return Object.hasOwn(PROFILE_ERROR_KEYS, error?.code ?? '') || error?.message
    ? mainI18n.t('profile.delete.finishing', { detail: profileErrorText(error) })
    : mainI18n.t('profile.delete.finishingRetry');
}

function createNamedLocalProfileWindow(name) {
  try {
    return { ok: true, ...openNewProfileWindow(name) };
  } catch (error) {
    return { ok: false, message: profileErrorText(error, 'profile.error.createFailed') };
  }
}

function openExistingProfileWindow(profileId) {
  if (profileDeletions.hasPendingProfileDeletion(profileId)) {
    return { ok: false, message: mainI18n.t('profile.error.beingDeleted') };
  }
  const profile = localProfiles.getLocalProfile(profileId);
  if (!profile) return { ok: false, message: mainI18n.t('profile.error.missing') };
  return { ok: true, runtimeId: openNewWindow({ profileId: profile.id }) };
}

function refreshProfilePresentation(profile) {
  forEachWindowRuntime((runtime) => {
    if (runtime.profileId !== profile.id || !runtime.window || runtime.window.isDestroyed()) return;
    runtime.window.setTitle(profileWindowTitle(profile));
  });
  scheduleMenuRebuild();
}

function renameNamedLocalProfile(profileId, name) {
  try {
    if (profileDeletions.hasPendingProfileDeletion(profileId)) {
      return { ok: false, message: mainI18n.t('profile.error.beingDeleted') };
    }
    const profile = localProfiles.renameLocalProfile(profileId, name);
    if (!profile) return { ok: false, message: mainI18n.t('profile.error.missing') };
    refreshProfilePresentation(profile);
    return { ok: true, profile };
  } catch (error) {
    return { ok: false, message: profileErrorText(error, 'profile.error.renameFailed') };
  }
}

function namedProfileDataDirectory(profileId) {
  if (profileId === DEFAULT_PROFILE_ID) throw Object.assign(new Error('Personal cannot be deleted'), { code: 'default-protected' });
  const root = path.resolve(app.getPath('userData'), 'profiles');
  const target = path.resolve(root, profileId);
  if (path.dirname(target) !== root) throw new Error('Invalid local profile data path');
  return target;
}

async function destroyProfileWindow(runtime) {
  if (runtime.resident) {
    withWindowRuntime(runtime, () => { runtime.closing = true; for (const id of [...runtime.tabOrder]) closeTab(id, { record: false, selectReplacement: false }); });
    windowRuntimes.discardRuntime(runtime);
    return;
  }
  const window = runtime.window;
  if (!window || window.isDestroyed()) return;
  // Electron's BrowserWindow visibility listener reads native state on every
  // hide event. Destroying a still-visible window can queue that event after
  // the native object is gone, where the listener throws "Object has been
  // destroyed". Settle visibility first, then perform the intentional forced
  // close that prevents a tab's beforeunload handler retaining deleted data.
  if (window.isVisible()) {
    await new Promise((resolve, reject) => {
      let timer;
      let settled = false;
      const hidden = () => {
        if (settled) return;
        settled = true; clearTimeout(timer); window.removeListener('hide', hidden); setImmediate(resolve);
      };
      window.once('hide', hidden);
      window.hide();
      // Official Electron can update native visibility without emitting hide
      // for a window already occluded by another application/window.
      // On macOS wait for the actual hide event: isVisible may flip before
      // Electron's deferred visibility listener has consumed that event.
      if (process.platform !== 'darwin' && !window.isVisible()) hidden();
      else if (!settled) timer = setTimeout(() => {
        window.removeListener('hide', hidden);
        reject(new Error('Profile window could not be hidden safely.'));
      }, 2000);
    });
  }
  if (window.isDestroyed()) return;
  // Profile deletion is already explicitly confirmed and owns crash-resumable
  // cleanup. Bypass the ordinary close checkpoint for data being erased.
  runtime.closing = true;
  await new Promise((resolve) => {
    window.once('closed', resolve);
    // Confirmation is the terminal commit point. beforeunload cannot retain a
    // window whose local cookie jar and product records are being erased.
    window.destroy();
  });
}

async function clearNamedProfileSessions(profileId) {
  const owned = profileSessionRegistry.forProfile(profileId);
  // OAuth children can outlive their opener and are absent from the normal
  // runtime list. Close every remaining native window on these exact sessions
  // before detaching filtering or erasing the deleted profile's cookie jar.
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && [owned.normal, owned.private].includes(window.webContents.session)) await destroyProfileWindow({ window });
  }
  profileNavigationGates.forget(profileId);
  certificateExceptions.clear(owned.normal);
  certificateExceptions.clear(owned.private);
  await blockingProviders?.dispose(profileId, owned);
  await Promise.all([owned.normal, owned.private].flatMap((browsingSession) => [
    browsingSession.clearStorageData(),
    browsingSession.clearCache(),
    browsingSession.clearAuthCache(),
  ]));
}

const deletingProfileIds = new Set();
let profileDeletionRecoveryTimer = null;

function scheduleProfileDeletionRecovery() {
  if (profileDeletionRecoveryTimer) return;
  profileDeletionRecoveryTimer = setTimeout(() => {
    profileDeletionRecoveryTimer = null;
    resumePendingProfileDeletions().catch((error) => {
      console.warn('[profiles] could not resume profile deletion:', error.message);
    });
  }, 1000);
}

async function completeNamedProfileDeletion(profileId, {
  closeWindows = false,
  ensureSurvivingWindow = false,
} = {}) {
  const errors = [];
  const profile = localProfiles.getLocalProfile(profileId);

  if (ensureSurvivingWindow) {
    const hasSurvivor = windowRuntimes.all().some((runtime) =>
      runtime.profileId !== profileId && runtime.window && !runtime.window.isDestroyed());
    if (!hasSurvivor) openNewWindow({ profileId: DEFAULT_PROFILE_ID });
  }

  if (closeWindows) {
    const ownedRuntimes = windowRuntimes.all()
      .filter((runtime) => runtime.profileId === profileId);
    try {
      await Promise.all(ownedRuntimes.map(destroyProfileWindow));
    } catch (error) {
      errors.push(error);
    }
    if (windowRuntimes.all().some((runtime) =>
      runtime.profileId === profileId && runtime.window && !runtime.window.isDestroyed())) {
      return {
        complete: false,
        message: mainI18n.t('profile.delete.waitingWindows'),
      };
    }
  }

  try {
    await clearNamedProfileSessions(profileId);
  } catch (error) {
    errors.push(error);
  }
  try {
    discardProfileDownloads(profileId);
    namedWorkspaces.disposeProfile(profileId);
    // Wait for in-flight routine saves to close their files first: an open
    // temp file would make the recursive delete fail on Windows.
    await discardProfileStoreEntries(profileId);
    fs.rmSync(namedProfileDataDirectory(profileId), { recursive: true, force: true });
  } catch (error) {
    errors.push(error);
  }

  if (!removePersistedProfileWorkspaces(profileId)) {
    errors.push(Object.assign(new Error('Couldn’t remove this profile’s saved spaces.'), { code: 'workspaces-remove' }));
  }
  try {
    if (profile) localProfiles.removeLocalProfile(profileId, { flush: true });
  } catch (error) {
    errors.push(error);
  }
  // Deleting a profile removes the link routing rules that point at it.
  const routes = settings.getSettings().linkRoutes;
  const keptRoutes = linkRoutesWithoutProfile(routes, profileId);
  if (keptRoutes.length !== routes.length) settings.setLinkRoutes(keptRoutes);
  profileSessionRegistry.remove(profileId);

  if (errors.length) {
    return {
      complete: false,
      message: profileDeletionFinishing(errors[0]),
    };
  }
  try {
    profileDeletions.clearProfileDeletion(profileId);
  } catch {
    return {
      complete: false,
      message: mainI18n.t('profile.delete.bookkeeping'),
    };
  }
  return { complete: true };
}

async function resumePendingProfileDeletions() {
  for (const profileId of profileDeletions.pendingProfileDeletions()) {
    const hasLiveWindow = windowRuntimes.all().some((runtime) =>
      runtime.profileId === profileId && runtime.window && !runtime.window.isDestroyed());
    const result = await completeNamedProfileDeletion(profileId, {
      closeWindows: hasLiveWindow,
      ensureSurvivingWindow: hasLiveWindow,
    });
    if (!result.complete) {
      console.warn(`[profiles] pending deletion for ${profileId}: ${result.message}`);
    }
  }
}

async function deleteNamedLocalProfile(profileId, confirmation) {
  const profile = localProfiles.getLocalProfile(profileId);
  if (!profile || profile.id === DEFAULT_PROFILE_ID) {
    return { ok: false, message: mainI18n.t('profile.error.onlyNamedDeletable') };
  }
  if (confirmation !== profile.name) {
    return { ok: false, message: mainI18n.t('profile.error.confirmName', { name: profile.name }) };
  }
  if (sessionReadOnly) {
    return { ok: false, message: mainI18n.t('profile.error.newerWorkspace') };
  }
  if (profileDeletions.hasPendingProfileDeletion(profile.id) || deletingProfileIds.has(profile.id)) {
    return { ok: true, pending: true, message: mainI18n.t('profile.delete.alreadyDeleting') };
  }

  try {
    profileDeletions.markProfileDeletion(profile.id);
  } catch (error) {
    return { ok: false, message: profileErrorText(error, 'profile.error.deleteStartFailed') };
  }

  deletingProfileIds.add(profile.id);
  try {
    const result = await completeNamedProfileDeletion(profile.id, {
      closeWindows: true,
      ensureSurvivingWindow: true,
    });
    scheduleMenuRebuild();
    if (result.complete) return { ok: true, profile };
    scheduleProfileDeletionRecovery();
    return { ok: true, pending: true, message: result.message };
  } catch (error) {
    scheduleProfileDeletionRecovery();
    return {
      ok: true,
      pending: true,
      message: profileDeletionFinishing(error),
    };
  } finally {
    deletingProfileIds.delete(profile.id);
  }
}

function windowRuntimeSnapshots() {
  return windowRuntimes.all().map((runtime) => ({
    id: runtime.id,
    profileId: runtime.profileId,
    profileName: localProfiles.getLocalProfile(runtime.profileId)?.name ?? 'Personal',
    title: runtime.window && !runtime.window.isDestroyed() ? runtime.window.getTitle() : null,
    tabOrder: [...runtime.tabOrder],
    activeTabId: runtime.activeTabId,
    glanceTabId: runtime.glanceTabId,
    // Count only: a closed entry can hold a live view and page state, neither
    // of which may be copied into a snapshot structure.
    closedEntryCount: (runtime.closedEntries ?? []).length,
    tabs: runtime.tabOrder.map((id) => {
      const tab = tabs.get(id);
      return tab ? { id, url: tab.url, private: !!tab.private, groupId: tab.groupId ?? null } : null;
    }).filter(Boolean),
    groups: runtime.groups.map(({ id, name, collapsed, color }) => ({ id, name, collapsed, color: color ?? null })),
    attached: !!runtime.window && !runtime.window.isDestroyed(),
    workspaceId: runtime.workspaceId ?? null,
    resident: !!runtime.resident,
    mini: runtime.mini === true,
  }));
}

function closeWindowRuntime(id) {
  const runtime = windowRuntimes.all().find((candidate) => candidate.id === id);
  if (!runtime || runtime === primaryRuntime || !runtime.window || runtime.window.isDestroyed()) return false;
  runtime.window.close();
  return true;
}

function runInWindowRuntime(id, work) {
  const runtime = windowRuntimes.all().find((candidate) => candidate.id === id);
  if (!runtime) return null;
  return withWindowRuntime(runtime, work);
}

function openTabInWindow(id, url, options = {}) {
  return runInWindowRuntime(id, () => {
    const tabId = createTab(url, options);
    if (tabId) setActiveTab(tabId);
    return tabId;
  });
}

function setGlanceTabInWindow(runtimeId, tabId) {
  return runInWindowRuntime(runtimeId, () => setGlanceTab(tabId));
}

function closeTabInWindow(runtimeId, tabId) {
  return runInWindowRuntime(runtimeId, () => {
    if (windowRuntimes.runtimeForTab(tabId) !== rt()) return false;
    closeTab(tabId);
    return true;
  });
}

function closeGlanceInWindow(runtimeId) {
  return runInWindowRuntime(runtimeId, () => closeGlance({ focusContent: false }));
}

function reopenClosedTabInWindow(runtimeId) {
  return runInWindowRuntime(runtimeId, () => {
    const before = rt().activeTabId;
    reopenClosedTab();
    return rt().activeTabId !== before ? rt().activeTabId : null;
  });
}

function profileTabSessionSnapshot(tabId) {
  const tab = tabs.get(tabId);
  const runtime = tab ? windowRuntimes.runtimeForTab(tab.id) : null;
  const wc = liveContents(tab);
  if (!tab || !runtime || !wc) return null;
  const owned = profileSessionRegistry.forProfile(runtime.profileId);
  const expected = tab.private ? owned.private : owned.normal;
  const personal = profileSessionRegistry.forProfile(DEFAULT_PROFILE_ID);
  return {
    profileId: runtime.profileId,
    private: !!tab.private,
    matchesProfileSession: wc.session === expected,
    persistent: wc.session.isPersistent(),
    isolatedFromPersonal: runtime.profileId === DEFAULT_PROFILE_ID
      ? true
      : wc.session !== (tab.private ? personal.private : personal.normal),
  };
}

function localProfileSnapshots() {
  return localProfiles.listLocalProfiles()
    .filter((profile) => !profileDeletions.hasPendingProfileDeletion(profile.id));
}

function profileBookmarkUrls(runtimeId) {
  return runInWindowRuntime(runtimeId, () =>
    bookmarks.listBookmarks().map((bookmark) => bookmark.url));
}

function saveProfileFavorite(runtimeId, url, title = url) {
  return runInWindowRuntime(runtimeId, () => {
    bookmarks.saveFavorite(String(url), String(title));
    return bookmarks.isBookmarked(String(url));
  });
}

// Re-apply the current WebRTC policy to every open tab (used when the setting changes).
function applyWebrtcPolicyToAllTabs() {
  const policy = webrtcPolicyFor(settings.getSettings().webrtcPolicy);
  for (const tab of tabs.values()) {
    liveContents(tab)?.setWebRTCIPHandlingPolicy(policy);
  }
}

// Broadcast the call-audio choice to every WebContents on a browsing session,
// including held views and auxiliary popups that are intentionally absent from
// the live tab map. Their session preload applies it in the page's main world.
function broadcastWebrtcAudioBufferToBrowsingContents() {
  const mode = settings.getSettings().webrtcAudioBuffer;
  return sendWebrtcAudioBufferMode({
    contents: webContents.getAllWebContents(),
    sessions: profileSessionRegistry?.all() ?? [],
    mode,
  });
}

// Last-applied encrypted-DNS values, so onSettingsChanged only reconfigures the
// resolver + clears its cache when DNS actually changes — the listener fires on
// every settings write, and clearing the cache mid-session isn't free.
let lastSecureDns = null;
let lastSecureDnsTemplate = null;
// Same idea for Match site colors: re-project strips only on a real change.
let lastIslandSiteColors = null;
let lastDarkWebsitesKey = null;
let lastBangsKey = null;
let displayCaptureRegistry = null;
let displayCaptureBroker = null;
let displayCaptureLazy = null;
let displayCapturePicker = null;
let displayCaptureHelperWindow = null; // hidden BrowserWindow, created on the first share request; released on the last visible close

app.whenReady().then(bindWindowRuntime(primaryRuntime, async () => {
  // A launch that lost the single-instance lock has already handed its URLs
  // to the running Blanc and is quitting. app.quit() doesn't stop this
  // handler, and it must not start Blanc on that instance's profile (#724).
  if (!ownsInstanceLock) return;
  mainI18n.init();
  // Remove a badge left by an older build and keep the app-global native badge
  // empty if a service worker writes it. Page scripts are neutralized before
  // they run by the frame-only preload installed below.
  startApplicationBadgeGuard(app);
  profileSessionRegistry = createProfileSessionRegistry({
    defaultSession: session.defaultSession,
    fromPartition: (partition) => session.fromPartition(partition),
  });
  configureProfileSessions(profileSessionRegistry);
  const personalSessions = profileSessionRegistry.forProfile(DEFAULT_PROFILE_ID);
  const ses = personalSessions.normal;
  const privateSes = personalSessions.private;
  const browsingSessions = profileSessionRegistry.all();
  blockingProviders = createBlockingProviders({
    // Blanc Player always uses Blanc Blocker (player-surface.js).
    settings: playerSurface.blockingSettingsFor(settings),
    hooks: {
      startupStatus: () => adblockStartupState,
      // uBO outages in the local crash ledger (Settings → Export diagnostics).
      recordBlockerEvent: (event) => diagnostics.recordBlockerEvent(event),
      // Blanc's text in uBO's popup and Dashboard follows the interface language.
      interfaceLanguage: () => mainI18n.state(),
      closePopup: (profileId) => {
        for (const [runtimeId, popup] of ublockPopups) if (popup.runtime.profileId === profileId) closeUblockPopup(runtimeId);
      },
      listTabs: () => [...tabs.values(), ...ublockAuxiliaryTabs.values()],
      listWindows: () => [...windowRuntimes.all(), ...[...ublockAuxiliaryTabs.values()].map(tab => ({
        id: tab.runtimeId, profileId: tab.profileId, window: tab.auxiliary,
        tabOrder: [tab.id], activeTabId: tab.id,
      }))],
      liveContents: tab => tab.auxiliary && !tab.auxiliary.isDestroyed() ? tab.auxiliary.webContents : liveContents(tab),
      isHeld: (wc) => heldWebContents.has(wc.id)
        || runtimeForPageWebContents(wc)?.resident === true,
      methodFor: (wc) => lastMainFrameMethod.get(wc.id),
      // Reload a page uBO's outage cancelled, revalidating right before the
      // load and again when the queued navigation actually runs (spec §3).
      reloadAfterOutage: ({ webContentsId, token }) => {
        const wc = webContents.fromId(webContentsId);
        const tab = wc && tabs.get(tabIdByWebContentsId.get(wc.id));
        const target = () => (tab && !wc.isDestroyed() && !tab.private && !tab.sleeping
          && !heldWebContents.has(wc.id) && liveContents(tab) === wc
          ? outageReloadTarget(wc.getURL(), token) : null);
        const url = target();
        if (!url) return;
        queueTabNavigation(wc, { isCurrent: () => target() === url, run: contents => contents.loadURL(url) });
      },
      createTab: async (runtime, url, options) => withWindowRuntime(runtime, () => {
        const id = createTab(url, { managedExtension: /^chrome-extension:/.test(url) });
        if (options.active !== false) setActiveTab(id);
        return tabs.get(id);
      }),
      updateTab: async (tab, options) => withWindowRuntime(windowRuntimes.runtimeForTab(tab.id), async () => {
        if (tab.auxiliary) {
          if (options.active) tab.auxiliary.focus();
          if (typeof options.url === 'string') tab.auxiliary.webContents.loadURL(options.url).catch(() => {});
          return;
        }
        if (typeof options.url === 'string' && tab.asleep) await wakeTab(tab.id, { navigateTo: options.url });
        else if (typeof options.url === 'string') liveContents(tab)?.loadURL(options.url).catch(() => {});
        if (options.active) setActiveTab(tab.id);
      }),
      closeTab: async (tab) => tab.auxiliary ? tab.auxiliary.close()
        : withWindowRuntime(windowRuntimes.runtimeForTab(tab.id), () => closeTab(tab.id)),
      moveTab: async (tab, options) => withWindowRuntime(windowRuntimes.runtimeForTab(tab.id), () => {
        if (tab.auxiliary) throw new Error('ubo-move-auxiliary-unavailable');
        const runtime = rt();
        if (options.windowId !== undefined && options.windowId !== runtime.window?.id) throw new Error('ubo-move-window-unavailable');
        const from = runtime.tabOrder.indexOf(tab.id);
        runtime.tabOrder.splice(from, 1);
        runtime.tabOrder.splice(Math.max(0, Math.min(options.index ?? from, runtime.tabOrder.length)), 0, tab.id);
        broadcastTabs();
      }),
      openTool: async (profileId, url) => {
        const provider = blockingProviders?.forTab({ private: false, profileId });
        const tool = ublockTool(url, provider?.extensionId);
        const owners = windowRuntimes.all().filter(runtime => runtime.profileId === profileId && runtime.window && !runtime.window.isDestroyed());
        const owner = owners.find(runtime => runtime.window.isFocused()) ?? owners.at(-1);
        if (!tool || !owner) return null;
        const opened = withWindowRuntime(owner, () => openUblockTool(tool, url));
        return opened ? [...tabs.values()].find(tab => !tab.private && tab.profileId === profileId && ublockTool(tab.url, provider.extensionId) === tool) : null;
      },
      createWindow: async (profileId) => {
        openNewWindow({ profileId });
        return windowRuntimes.all().filter(runtime => runtime.profileId === profileId).at(-1);
      },
    },
    onStateChange: () => {
      profileNavigationGates.reconcile();
      forEachWindowRuntime(() => {
        liveUtilitySheet(rt())?.wc.send('pages:blocking:status', blockingProviders?.status(rt().profileId));
        if (rt().window && !rt().window.isDestroyed()) broadcastTabs();
      }, { liveOnly: true });
    },
    onBlocked: (tab) => {
      if (!tab || tab.private) return;
      tab.blockedCount += 1;
      if (!tab.auxiliary) withWindowRuntime(windowRuntimes.runtimeForTab(tab.id), scheduleBroadcastTabs);
    },
  });
  for (const browsingSession of browsingSessions) {
    installRequestCoordinator(browsingSession);
    certificateObserver.observe(browsingSession);
  }
  const chromeSes = session.fromPartition(CHROME_PARTITION);
  const developmentBrandMarkPath = developmentPreviewPath('BLANC_DEV_BRAND_MARK_PREVIEW');
  const developmentDockIconPath = developmentPreviewPath('BLANC_DEV_DOCK_ICON_PREVIEW');
  const developmentDarkDockIconPath = developmentPreviewPath('BLANC_DEV_DOCK_ICON_DARK_PREVIEW');
  setupChromeProtocol({
    session: chromeSes, net, developmentBrandMarkPath, stringsScript: () => mainI18n.stringsScript(),
    // The band behind the Island draws the Start Page's photo (start-backdrop.js).
    wallpaper: { hash: () => wallpaper.current()?.hash ?? null, serve: () => wallpaper.serve() },
  });
  // Acceptance runs are isolated, unpackaged fixtures. Complete first-run
  // locally so existing suggestion/navigation scenarios exercise their
  // intended feature instead of the onboarding card; telemetry is disabled.
  if (acceptanceTestMode && !settings.isFirstRunComplete()) {
    settings.completeFirstRunPrivacyChoices({
      searchSuggestions: true,
      usagePing: false,
    });
  }
  // Mark the Sync migration task complete for profiles that already sync. Runs
  // here — before any window exists, before the settings fan-out listener,
  // and long before startProfileSync() registers sync.init()'s listener —
  // so the write can neither flash the checklist nor reschedule launch sync.
  if (sync.status().enabled && !settings.getSettings().syncMigrationCompleted) {
    settings.setSettings({ syncMigrationCompleted: true });
  }
  // Introduce "Make your first space" once, before any window exists, without
  // reopening a checklist that already retired (spec D16), and already done
  // for someone whose Personal profile has a space.
  const spaceTaskPatch = spaceTaskIntroduction(settings.getSettings(), {
    hasSpaces: withLocalProfile(DEFAULT_PROFILE_ID, () => namedWorkspaces.list().length > 0),
  });
  if (spaceTaskPatch) settings.setSettings(spaceTaskPatch);
  // Note an update once per launch, before any window exists, so the start
  // page's What's new pill is ready on the first paint. Packaged builds only:
  // they are the ones that update, and dev and test profiles keep their footer.
  const whatsNewPatch = app.isPackaged && whatsNewOnLaunch(settings.getSettings(), {
    version: app.getVersion(),
    now: Date.now(),
    firstRunComplete: settings.isFirstRunComplete(),
  });
  if (whatsNewPatch) settings.setSettings(whatsNewPatch);
  // Introduce "Make Blanc your default" the same way, then note whether
  // Blanc already is the default so the task starts done for those people.
  const defaultTaskPatch = defaultTaskIntroduction(settings.getSettings());
  if (defaultTaskPatch) settings.setSettings(defaultTaskPatch);
  noteDefaultBrowser();
  app.on('browser-window-focus', noteDefaultBrowserOnFocus);
  // And "Connect your iPhone", only where iPhone pairing is offered.
  const iphoneTaskPatch = isIphonePairingOffered() && iphoneTaskIntroduction(settings.getSettings(), { defaultAvailable: defaultBrowserSettable() });
  if (iphoneTaskPatch) settings.setSettings(iphoneTaskPatch);
  // Baseline for the settings fan-out's Match site colors re-projection.
  lastIslandSiteColors = settings.getSettings().islandSiteColors;
  lastDarkWebsitesKey = JSON.stringify([
    settings.getSettings().darkWebsites,
    settings.getSettings().darkWebsitesExceptions,
  ]);
  // Encrypted DNS (DoH). app.configureHostResolver is process-wide in Electron 43
  // (an App method) and must run after 'ready'. ONE call covers every session,
  // including the private-browsing session, so private tabs inherit it by
  // construction. Deliberately no enableBuiltInResolver — forcing it would move the
  // Off position off the system resolver on Win/Linux.
  {
    lastSecureDns = settings.getSettings().secureDns;
    lastSecureDnsTemplate = settings.getSettings().secureDnsTemplate;
    app.configureHostResolver(hostResolverOptionsFor(lastSecureDns, lastSecureDnsTemplate));
  }

  // Enables device-bound Touch ID passkeys in signed macOS builds. Existing
  // iCloud Passwords passkeys remain gated on Apple's browser entitlement.
  setupWebAuthn({
    app,
    session: browsingSessions,
    dialog,
    t: mainI18n.t,
    getParentWindow: () => {
      const runtime = focusedRuntime ?? primaryRuntime;
      return runtime.window && !runtime.window.isDestroyed() ? runtime.window : null;
    },
  });

  // Unlike a webPreferences preload, a session preload also reaches adopted
  // target=_blank children without replacing the Chromium-created opener
  // context. Google Identity Services can use either a popup or tab-style
  // child depending on the relying site, so the Chrome compatibility surface
  // must cover both paths.
  const installSessionPreloads = (targetSessions) => {
    const { scopedCapturePreload } = require('./scoped-session-preload');
    const capturePath = `src/main/${CAPTURE_RUNTIME.preload}`;
    const capturePreload = scopedCapturePreload({
      sourceRoot: app.getAppPath(), relativePath: capturePath,
      pin: require('./capture-runtime-lock.json').files[capturePath],
    });
    for (const browsingSession of targetSessions) {
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: path.join(__dirname, 'chrome-compat-preload.js'),
      });
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: path.join(__dirname, 'webrtc-audio-buffer-preload.js'),
      });
      // Generated by dark-reader/build.mjs; does nothing unless main says to
      // darken the page (dark-websites-service.js).
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: path.join(__dirname, 'dark-websites-preload.js'),
      });
      // Reports links the person activates in a tab's top-level page, for
      // link rules on links opened in a new tab (routeInAppLink).
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: path.join(__dirname, 'link-route-preload.js'),
      });
      // Two-finger swipe Back and Forward in a tab's top-level page (#1638).
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: path.join(__dirname, 'swipe-navigation-preload.js'),
      });
      // Truthful permissions.query for Local Network Access (top-level web
      // pages only); the request gate is what decides.
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: path.join(__dirname, 'local-network-preload.js'),
      });
      // Windows only: keeps a page's quiet (conditional) passkey request from
      // opening Windows' passkey dialog on every visit.
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: path.join(__dirname, 'passkey-preload.js'),
      });
      // Capture instrumentation relay (spec §4). Per the §4.1 spike, session
      // preloads only reach MAIN frames on our configuration — subframe grants
      // stay unconfirmable and fail toward stuck-on, never silently-off.
      browsingSession.registerPreloadScript({
        type: 'frame',
        filePath: capturePreload,
      });
      installBadgeApiPolicy(
        browsingSession,
        path.join(__dirname, 'badge-api-preload.js')
      );
    }
  };
  // The session preload needs the persisted target before page scripts run.
  // This synchronous reply is one enum read from the in-memory settings store;
  // no page API or browsing data crosses the isolated-world boundary.
  ipcMain.on(WEBRTC_AUDIO_BUFFER_GET_CHANNEL, (event) => {
    event.returnValue = settings.getSettings().webrtcAudioBuffer;
  });
  installSessionPreloads(browsingSessions);

  // Fallback: patch Sec-CH-UA HTTP headers for webContents where the CDP
  // debugger couldn't attach (e.g. already in use). The CDP override above
  // handles both HTTP and navigator.userAgentData; this catches leftovers.
  // Replaces the entire value to match Chrome's exact brand format, and
  // adds the header if absent (Electron may omit it on first request to
  // an origin before the server's Accept-CH response arrives). Electron
  // only allows ONE listener per webRequest event per session (same
  // constraint adblock.js documents for onBeforeRequest) — if a future
  // feature also needs onBeforeSendHeaders, compose inside this handler
  // rather than registering a second one.
  let installClientHintFallback = () => {};
  if (chromeMajor) {
    const chUa = `"Not;A=Brand";v="8", "Chromium";v="${chromeMajor}", "Google Chrome";v="${chromeMajor}"`;
    const chUaFull = `"Not;A=Brand";v="8.0.0.0", "Chromium";v="${chromeFull}", "Google Chrome";v="${chromeFull}"`;
    const setHeader = (headers, name, value, { add = false } = {}) => {
      const existing = Object.keys(headers).find((key) => key.toLowerCase() === name);
      if (existing || add) headers[existing || name] = value;
    };
    installClientHintFallback = (targetSessions) => {
      for (const browsingSession of targetSessions) {
        blockingCoordinator.setBeforeSendHeaders(browsingSession, (details) => {
        // Compose with the Client Hints handler rather than registering a
        // second listener: Electron allows one listener per webRequest event.
        // A POST result is not safely refetchable, so retain the method until
        // did-navigate can decide whether the commit is restorable.
        if (details.resourceType === 'mainFrame' && Number.isInteger(details.webContentsId)) {
          lastMainFrameMethod.set(details.webContentsId, details.method);
        }
        const h = details.requestHeaders;
        setHeader(h, 'sec-ch-ua', chUa, { add: true });
        // High-entropy hint: only rewrite it when Chromium already decided to
        // send it (i.e. the server negotiated it via Accept-CH), matching real
        // Chrome — don't force it onto every request like the low-entropy hints.
        setHeader(h, 'sec-ch-ua-full-version-list', chUaFull);
        setHeader(h, 'sec-ch-ua-platform', `"${chromeClientHintPlatform()}"`);
        setHeader(h, 'sec-ch-ua-platform-version', `"${chromeClientHintPlatformVersion()}"`);
        setHeader(h, 'sec-ch-ua-arch', `"${chromeClientHintArchitecture()}"`);
        setHeader(h, 'sec-ch-ua-bitness', `"${chromeClientHintBitness()}"`);
        setHeader(h, 'sec-ch-ua-model', '""');
        setHeader(h, 'sec-ch-ua-mobile', '?0');
        setHeader(h, 'sec-ch-ua-wow64', '?0');
        return { requestHeaders: h };
        });
      }
    };
    installClientHintFallback(browsingSessions);
  }

  applyTheme();
  lastNativeThemeAppearance = resolvedThemeAppearance();
  applyAppIcon();
  watchIconStyle();
  // Unpackaged Electron can restore Electron.app's bundle icon when the first
  // native window is realized. Reapply Blanc's selected flat icon afterward
  // so the development Dock tile matches Settings from the first launch.
  if (process.platform === 'darwin' && !app.isPackaged) {
    app.once('browser-window-created', () => applyAppIcon({ force: true }));
  }
  // Blanc Player's Dock menu holds only Recent Sites (playerDockMenu, set
  // where Player's windows are made); Blanc's new-window items aren't Player's.
  if (isPlayer() && process.platform === 'darwin') {
    app.dock?.setMenu(Menu.buildFromTemplate([{ label: mainI18n.t('player.menu.recentSites'), click: () => openPlayerHome() }]));
  }
  if (!isPlayer()) dockMenuHandle = installDockMenu({
    app, Menu, nativeImage,
    t: mainI18n.t,
    actions: {
      newWindow: () => openNewWindow(),
      newPrivateWindow: () => openNewWindow({ private: true }),
      newMiniWindow: () => openMiniWindow(),
      focusActiveWindow: () => focusDockActiveWindow(),
    },
  });
  refreshDockMenu();
  // Also follow a live OS appearance change while the preference is "system".
  nativeTheme.on('updated', bindWindowRuntime(primaryRuntime, handleNativeThemeUpdated));

  installPermissionPolicy(ses, {
    profileId: DEFAULT_PROFILE_ID,
    ...nativeMediaPermissionOptions,
  });
  installPermissionPolicy(privateSes, {
    persistDecisions: false,
    profileId: DEFAULT_PROFILE_ID,
    ...nativeMediaPermissionOptions,
  });
  let permissionPromptCounter = 0;
  ipcMain.on('page-tint:changed', (event, ...args) => {
    if (args.length) return;
    const tab = tabs.get(tabIdByWebContentsId.get(event.sender.id));
    const runtime = tab && windowRuntimes.runtimeForTab(tab.id);
    if (!isPageTintSignal(event, { tab, runtime, webContents: liveContents(tab) })) return;
    scheduleSampleTint(tab);
  });

  // Resolve the tab owning a requesting webContents through the maintained
  // index — never by walking `tabs` and dereferencing each view.
  function tabForWebContents(wc) {
    if (!wc) return null;
    return tabs.get(tabIdByWebContentsId.get(wc.id)) ?? null;
  }

  displayCaptureRegistry = createBrokerRegistry();
  displayCaptureRegistry.onChange(() => {
    for (const tab of tabs.values()) {
      tab.displayShareBlocking = displayCaptureRegistry.tabHasBlockingShare(tab.id) === true;
    }
    forEachWindowRuntime(() => {
      scheduleBroadcastTabs();
      if (rt().overlayMode !== 'capture') return;
      if (captureRowCount() === 0) hideOverlay({ refocusContent: false });
      else if (rt().overlayView) rt().overlayView.setBounds(overlayBounds());
    }, { liveOnly: true });
  });
  const displayCaptureAuthority = createHelperAuthority();
  // The helper window, its session and the broker are created on the first
  // display-capture request (display-capture-lazy.js), not at startup: the
  // hidden helper is a whole renderer process most sessions never use.
  const createDisplayCaptureHelper = () => {
    const helperSession = createHelperSession({
      sessionFactory: session,
      setupChromeProtocol,
      net,
    });
    helperSession.setPermissionRequestHandler((_wc, permission, callback) => {
      callback(permission === 'media' || permission === 'display-capture');
    });
    helperSession.setPermissionCheckHandler((_wc, permission) => (
      permission === 'media' || permission === 'display-capture'
    ));
    displayCaptureHelperWindow = attachHelperWindow({
      BrowserWindow,
      session: helperSession,
      preloadPath: path.join(__dirname, 'display-capture-helper-preload.js'),
      lockPrivilegedNavigation,
      authority: displayCaptureAuthority,
    });
    return {
      window: displayCaptureHelperWindow,
      webContents: displayCaptureHelperWindow.webContents,
      session: helperSession,
    };
  };
  const pickerOwner = (requestId) => {
    const row = displayCaptureRegistry.listShares().find((item) => item.requestId === requestId);
    return row ? windowRuntimes.runtimeForTab(row.tabId) : null;
  };
  const pickerSender = (event, owner) => {
    try {
      return !!owner && owner.overlayView?.webContents === event.sender
        && event.senderFrame === event.sender.mainFrame
        && event.sender.getURL() === CHROME_OVERLAY_URL;
    } catch { return false; }
  };
  displayCapturePicker = createDisplayCapturePicker({
    platform: process.platform, desktopCapturer, ownerForRequest: pickerOwner,
    portalSelection: process.platform === 'linux' && linuxWaylandOzone(),
    isOwnerSender: pickerSender,
    present: (owner, model) => withWindowRuntime(owner, () => {
      if (!hasLiveWindow() || !rt().overlayView) {
        displayCapturePicker.cancel(model.requestId);
        return;
      }
      showOverlay('display-share', { purpose: model });
    }),
    dismiss: (owner, requestId) => withWindowRuntime(owner, () => {
      if (rt().overlayMode === 'display-share' && rt().overlayPurpose?.requestId === requestId) {
        hideOverlay({ refocusContent: false, reason: 'display-share-resolved' });
      }
    }),
    onCancel: (requestId) => displayCaptureBroker?.cancelAcquisition(requestId),
    onChoose: (event, choice, source) => displayCaptureBroker?.resolvePicker(event, choice, source),
  });
  ipcMain.on('display-capture:picker-resolve', (event, payload) => {
    displayCapturePicker.resolve(event, payload).catch(() => {
      // Only a live, owned picker may be cancelled by this sender.
      if (pickerSender(event, pickerOwner(payload?.requestId))) {
        displayCapturePicker.cancel(payload.requestId);
      }
    });
  });
  displayCaptureLazy = createLazyDisplayCaptureBroker({
    ipcMain,
    createHelper: createDisplayCaptureHelper,
    isHelperSender: (event, helperWc) => event.sender === helperWc
      && displayCaptureAuthority.isAuthorizedHelperSender(helperWc, CHROME_DISPLAY_CAPTURE_HELPER_URL),
    installBroker: ({ ipcMain: brokerIpc, helperWc, helperSession }) => {
      displayCaptureBroker = installDisplayCaptureBroker({
        ipcMain: brokerIpc,
        registry: displayCaptureRegistry,
        evaluateAdmission,
        parseDisplayMediaOptions,
        filterSignaling,
        collectLocalAddresses,
        helperWc,
        helperSession,
        desktopCapturer,
        showPicker: (id, model) => displayCapturePicker.show(id, model),
        hidePicker: (id) => displayCapturePicker.hide(id),
        handlePickerIpc: false,
        authority: displayCaptureAuthority,
        isPackaged: app.isPackaged,
        stubPicker: false,
        isOverlaySender: (event, requestId) => pickerSender(event,
          requestId ? pickerOwner(requestId) : windowRuntimes.runtimeForChromeWebContentsId(event.sender.id)),
        readTrustedFacts: (event) => {
          const wc = event.sender;
          const tab = tabForWebContents(wc);
          const owner = tab ? windowRuntimes.runtimeForTab(tab.id) : null;
          const win = owner?.window;
          const frame = event.senderFrame || wc?.mainFrame;
          let frameVisible = null;
          try {
            frameVisible = typeof frame?.visibilityState === 'string'
              ? frame.visibilityState === 'visible'
              : null;
          } catch {
            frameVisible = null;
          }
          const tabAttached = isVisiblePane(owner, tab);
          return {
            documentFocused: win?.isFocused?.() === true && wc?.isFocused?.() === true,
            documentVisible: evaluateDocumentVisible({
              windowVisible: win?.isVisible?.() === true,
              windowMinimized: win?.isMinimized?.() === true,
              tabAttached,
              frameVisible: frameVisible === true,
            }),
            // Subframes remain unsupported until preload reach and policy are proven.
            frameAlive: !!tab && frame === wc?.mainFrame
              && frame?.isDestroyed?.() === false && frame.detached === false,
            tabId: tab?.id ?? null,
            webContentsId: wc?.id ?? null,
            frameId: frame?.frameTreeNodeId ?? frame?.routingId ?? null,
            origin: (() => {
              try { return new URL(frame.url).origin; } catch { return null; }
            })(),
            documentGeneration: frame ? `${frame.processId}:${frame.routingId}` : null,
            sources: [],
          };
        },
      });
      return displayCaptureBroker;
    },
  });
  // Resolve null when there's no window to ask through — the policy treats
  // null as "not answered" and denies for now WITHOUT persisting, so a
  // transient no-window moment can't permanently block a site.
  setPermissionPrompter(({ origin, permission, mediaTypes, requestingWebContents }) =>
    new Promise((resolve) => {
      const tab = tabForWebContents(requestingWebContents);
      // Managed tabs resolve first; a real window.open popup child (never a
      // managed tab — see did-create-window above) falls through to the
      // auxiliary-content map registered for permission prompting only.
      const owner = tab
        ? windowRuntimes.runtimeForTab(tab.id)
        : windowRuntimes.runtimeForAuxiliaryContent(requestingWebContents?.id);
      // An unresolvable requester is DENIED (null = not answered, never
      // persisted), never rerouted — under M2 a fallback could reach the
      // wrong window's chrome.
      if (!owner) return resolve(null);
      if (!owner.window || owner.window.isDestroyed()) return resolve(null);
      const promptId = ++permissionPromptCounter;
      const payload = { id: promptId, origin, permission, mediaTypes };
      // A quiet sweep excludes tabs with a prompt open: responding after the
      // renderer is gone would persist a decision for a page the user cannot see.
      // The payload is retained so a still-loading prompt view can replay it.
      owner.permissionPrompts.set(promptId, { resolve, tabId: tab?.id ?? null, payload });
      // A prompt arrival replaces the user's working surface for the fill
      // flow too — invalidate a mid-broker fill, not just a visible capsule.
      bumpSurfaceGeneration(owner);
      bindWindowRuntime(owner, () => {
        attachPermissionView();
        rt().permissionView.webContents.send('permissions:prompt', payload);
      })();
    })
  );
  setHeldRequesterCheck((wc) => !!wc && (heldWebContents.has(wc.id) || runtimeForPageWebContents(wc)?.resident === true));
  setCaptureGrantObserver(({ requestingWebContents, mediaTypes, requestingUrl, isMainFrame }) => {
    if (!requestingWebContents) return;
    const surface = ensureCaptureSurfaceForSender(requestingWebContents);
    if (!surface) return;
    let origin = null;
    try { origin = new URL(requestingUrl).origin; } catch { return; }
    applyGrant(surface.record, { scopes: mediaTypes, origin, isMainFrame });
    refreshCaptureProjection(surface);
  });

  // Live PermissionStatus (Permissions contract): when a media decision
  // changes, push each affected surface its OWN truthful state so retained
  // status objects update and fire `change`. No session filtering needed —
  // mediaQueryState reads the store belonging to each surface's session, so
  // an unaffected session just receives its unchanged state and the
  // main-world patch drops the no-op. Origin matching keeps the push to
  // surfaces already showing that origin; everything else re-queries fresh.
  setPermissionDecisionObserver(({ origin, mediaTypes }) => {
    const push = (wc) => {
      if (!wc || wc.isDestroyed()) return;
      const url = wc.getURL();
      let frameOrigin = null;
      try { frameOrigin = new URL(url).origin; } catch { return; }
      if (frameOrigin !== origin) return;
      for (const mediaType of mediaTypes) {
        const state = mediaQueryState(wc.session, url, mediaType);
        if (state) wc.send('capture:permission-changed', { mediaType, state });
      }
    };
    for (const tab of tabs.values()) push(liveContents(tab));
    for (const { wc } of popupCaptures.values()) push(wc);
  });

  // Reports/settlements REFINE DISPLAY STATE toward off (spec §9) — they are
  // not security truth; the macOS system indicator is the malicious-page
  // backstop. Sender identity comes from the event, never the payload.
  ipcMain.on('capture:report', (event, raw) => {
    const surface = captureSurfaceForSender(event.sender); // read-only: never creates
    // Grant-only off→on: a surface with no anchor — never granted, or cleared
    // by navigation — accepts no reports at all, so fabricated counts can't
    // light the chip.
    if (!surface || surface.record.anchors.length === 0) return;
    let payload;
    try { payload = JSON.parse(raw); } catch { return; }
    const frame = event.senderFrame;
    if (!frame) return;
    let origin = null;
    try { origin = new URL(frame.url).origin; } catch { return; }
    const isMainFrame = frame === event.sender.mainFrame;
    if (payload.type === 'settlement'
        && (payload.outcome === 'resolved' || payload.outcome === 'rejected')
        && Array.isArray(payload.scopes)) {
      applySettlement(surface.record, {
        origin, isMainFrame, outcome: payload.outcome, scopes: payload.scopes,
      });
    } else if (payload.type === 'snapshot') {
      applyFrameReport(surface.record, frame.frameToken ?? `${event.sender.id}:main`, {
        origin, isMainFrame,
        audioLive: payload.audioLive, videoLive: payload.videoLive,
      });
    } else return;
    refreshCaptureProjection(surface);
  });

  // Truthful Local Network Access state for local-network-preload.js, from
  // the stored decisions the request gate uses: the sender's own main-frame
  // origin only, and null (fall back to the real query) otherwise.
  ipcMain.handle('local-network:permission-query', (event, name) => {
    const frame = event.senderFrame;
    if (!frame || frame !== event.sender.mainFrame) return null;
    return localNetworkQueryState(event.sender.session, frame.url, name);
  });
  // Live statuses: push each tab showing that origin its current states.
  setLocalNetworkDecisionObserver(({ origin }) => {
    const push = (wc) => {
      if (!wc || wc.isDestroyed()) return;
      const url = wc.getURL();
      try { if (new URL(url).origin !== origin) return; } catch { return; }
      const states = {};
      for (const name of ['loopback-network', 'local-network', 'local-network-access']) {
        const state = localNetworkQueryState(wc.session, url, name);
        if (state) states[name] = state;
      }
      wc.send('local-network:permission-changed', states);
    };
    for (const tab of tabs.values()) push(liveContents(tab));
    for (const { wc } of popupCaptures.values()) push(wc);
  });

  // Truthful mic/camera state for the main-world permissions.query shim in
  // capture-preload.js. Read-only display truth: it consults the same stored
  // decisions the request handler uses and can never grant, prompt, or
  // change what Electron's strict check reports. The origin comes from the
  // SENDER frame — a page can only ever learn its own origin's state — and
  // only main frames are answered, matching where the shim runs (§4.1: the
  // session preload never reaches subframes). Null means "no answer"; the
  // shim then falls back to the real strict query.
  ipcMain.handle('capture:permission-query', (event, mediaType) => {
    if (mediaType !== 'audio' && mediaType !== 'video') return null;
    const frame = event.senderFrame;
    if (!frame || frame !== event.sender.mainFrame) return null;
    return mediaQueryState(event.sender.session, frame.url, mediaType);
  });

  if (ONE_PASSWORD_AVAILABLE) {
    // Capsule replies: chromeOn already proved the sender is one of this
    // runtime's registered chrome surfaces; the surface then enforces the
    // requestId echo and per-kind verb set.
    chromeOn('fill:reply', (event, payload) => {
      // chromeOn proved the sender is one of THIS runtime's trusted chrome
      // surfaces; require it to be this runtime's capsule view specifically,
      // and hand the surface the sender's exact identity so a reply can only
      // resolve a record owned by that same window and view.
      const view = rt().fillStatusView;
      const senderIsCapsule = view && !view.webContents.isDestroyed()
        && event.sender === view.webContents;
      fillStatusSurface?.handleReply(
        senderIsCapsule ? { runtimeId: rt().id, viewId: view.webContents.id } : null,
        payload,
      );
    });
  }

  chromeOn('permissions:respond', (_e, { id, allow }) => {
    const sender = rt(); // the sender's runtime, established by chromeOn
    const pending = sender.permissionPrompts.get(id);
    if (!pending) return; // wrong window's chrome, or a stale prompt — ignore
    sender.permissionPrompts.delete(id);
    pending.resolve(!!allow);
    // Last answer dismisses the floating prompt surface entirely.
    if (sender.permissionPrompts.size === 0) {
      detachPermissionView();
      const next = sender.overlayMode
        ? liveViewContents(sender.overlayView)
        : sender.utilitySheetUrl
          ? liveUtilitySheet(sender)?.wc
          : liveContents(tabs.get(sender.activeTabId));
      next?.focus();
    }
  });

  // downloads.js invokes this from its own session/DownloadItem listeners —
  // a native event boundary main.js doesn't control — so the callback must
  // rebind the runtime itself rather than rely on setupDownloads' call site.
  setDownloadRequesterCheck((wc) => runtimeForPageWebContents(wc)?.resident !== true);
  // Blanc Player has no Downloads page or button: a finished download shows a
  // short line under its window's Island instead (playerDownloadFinished).
  setDownloadActivityObserver((event, requester, context) => (isPlayer()
    ? playerDownloadFinished(event, requester) : peekIslandForDownload(event, requester, context)));
  // #1591: unless the person asked to choose, downloads save straight to the
  // download folder under a free name: the system's Downloads folder, or the
  // one chosen in Settings (#1780), where Save As also opens.
  setDownloadSavePolicy({
    askWhereToSave: () => settings.getSettings().askWhereToSave === true,
    folder: () => resolveDownloadFolder(settings.getSettings().downloadFolder, app.getPath('downloads')),
    dialogFolder: () => normalizeDownloadFolder(settings.getSettings().downloadFolder, app.getPath('downloads')),
  });
  setupDownloads(ses, broadcastDownloadsActivity, {
    private: false,
    profileId: DEFAULT_PROFILE_ID,
  });
  setupDownloads(privateSes, broadcastDownloadsActivity, {
    private: true,
    profileId: DEFAULT_PROFILE_ID,
  });
  const blockingRecovery = createBlockingRecovery({
    startup: () => adblockStartupController, providers: () => blockingProviders,
  });
  let adblockEngineReady = false;
  let releaseStartup = async () => {};
  let chooseSessionRecovery = async () => ({ ok: false, error: 'not-ready' });
  let sessionRecoveryState = {
    required: false,
    phase: 'none',
    tabCount: 0,
    windowCount: 0,
    error: null,
    decided: false, // true once startup knows whether to ask (acceptance reads it)
  };
  // The color of the Space a tab's window is in, or null. Only the hex
  // reaches the page, never the Space's name or id.
  const spaceColorForTab = (tab) => {
    if (!tab || tab.private) return null;
    const runtime = windowRuntimes.runtimeForTab(tab.id);
    if (!runtime?.workspaceId) return null;
    return withWindowRuntime(runtime, () => namedWorkspaces.get(runtime.workspaceId)?.color ?? null);
  };
  // F49: what a Start Page draws. A private tab never receives the custom
  // image or a color; `hasImage` lets the page offer Change/Remove.
  const wallpaperState = (isPrivate, spaceColor = null) => {
    const current = settings.getSettings();
    const hasImage = wallpaper.current() !== null;
    const source = effectiveSource({
      dynamic: current.newtabDynamicWallpaper,
      custom: current.newtabCustomWallpaper,
      color: current.newtabColorWallpaper,
      hasImage,
      isPrivate,
    });
    return {
      source,
      hasImage,
      // Also while Sunrise shows, for the Your image card's preview.
      image: hasImage && !isPrivate ? wallpaper.imageUrl() : null,
      wash: current.newtabWallpaperWash,
      style: current.newtabWallpaperStyle,
      // The Color wallpaper: the chosen preset and fill, whether a window in a
      // Space takes its color, and the finished paint (also while another
      // wallpaper shows, for the Color pane's preview).
      color: isPrivate ? null : {
        preset: current.newtabWallpaperColor,
        followSpace: current.newtabFollowSpaceColor,
        inSpace: spaceColor !== null,
        paint: colorWallpaper({
          preset: current.newtabWallpaperColor,
          fill: current.newtabWallpaperFill,
          followSpace: current.newtabFollowSpaceColor,
          spaceColor,
          surface: current.surfaceStyle,
        }),
        presets: SpaceIdentity.PRESETS.map(({ id, hex }) => ({ id, hex })),
      },
    };
  };
  const startPageStatus = () => {
    const current = settings.getSettings();
    return {
      startup: adblockStartupState,
      recovery: sessionRecoveryState,
      // Carried on every status push so a start page opened in one window
      // re-inks when the layout is changed from Settings or another window.
      layout: current.newtabLayout,
      // The Start Page's widgets (device-local), on every push so every open
      // Start Page follows a change made in another window at once.
      widgets: pageWidgets(settings.getNewtabWidgets()),
      privacy: {
        required: !settings.isFirstRunComplete(),
        searchSuggestions: current.searchSuggestions,
        usagePing: current.usagePing,
      },
      // Drives the start page's Patron callout. Broadcast on every
      // settings change (below), and setPatron() fires those listeners, so
      // an activation mid-session hides the callout without a reload.
      patronActive: settings.isPatronActive(),
      // A closed Patron pill stays away for 90 days on this device.
      patronCalloutSnoozedUntil: patronCalloutSnoozedUntil(current.patronCalloutDismissedAt, Date.now()),
      // The Blancmail card shows open or folded down to its pill; it can't
      // be closed. Only the acceptance hook (test-hook.js) leaves the key out,
      // so the card stays off scenarios that aren't about it.
      ...(!app.isPackaged && process.env.BLANC_TEST === '1' &&
        globalThis.__blancTestBlancmailPromoOff === true ? {} : {
        blancmailPromoMinimized: current.blancmailPromoMinimized === true,
      }),
      // The What's new pill after an update: { version, url } or null.
      whatsNew: whatsNewState(current, { version: app.getVersion(), now: Date.now() }),
      dynamicWallpaperEnabled: settings.isDynamicWallpaperEnabled(),
      wallpaper: wallpaperState(false),
      // The Billboard clock's Font & Color, finished in start-clock-style.js.
      clock: clockStyleFromSettings(current),
      // Start-page moving-in checklist. Shared across tabs; the send sites
      // apply the per-tab profile/private guard.
      migrationChecklist: migrationChecklistState({
        firstRunComplete: settings.isFirstRunComplete(),
        dismissed: current.migrationChecklistDismissed,
        syncComplete: current.syncMigrationCompleted,
        tabsComplete: current.tabImportCompleted,
        spaceComplete: current.spaceMigrationCompleted,
        defaultAvailable: defaultBrowserSettable(),
        defaultComplete: current.defaultBrowserMigrationCompleted,
        iphoneAvailable: isIphonePairingOffered(),
        iphoneComplete: current.iphoneMigrationCompleted,
      }),
    };
  };
  const broadcastStartPageStatus = () => {
    const status = startPageStatus();
    for (const runtime of windowRuntimes.all()) {
      if (sameUtilityPage(runtime.utilitySheetUrl, 'blanc://settings/')) {
        liveUtilitySheet(runtime)?.wc.send('pages:settings:appearance', {
          newtabDynamicWallpaper: settings.getSettings().newtabDynamicWallpaper,
          wallpaper: status.wallpaper,
        });
      }
    }
    for (const tab of tabs.values()) {
      if (!tab.url?.startsWith('blanc://newtab')) continue;
      liveContents(tab)?.send('pages:start:status', {
        ...status,
        wallpaper: tab.private ? wallpaperState(true) : wallpaperState(false, spaceColorForTab(tab)),
        migrationChecklist: migrationChecklistForTab(
          status.migrationChecklist,
          tab,
          DEFAULT_PROFILE_ID,
        ),
      });
    }
  };
  // A layout picked in Settings (or arriving from Profile Sync) must reach
  // every open start page, not just the one that made the change.
  settings.onSettingsChanged(() => broadcastStartPageStatus());
  let appliedPageZoom = settings.getSettings().pageZoom;
  settings.onSettingsChanged(({ pageZoom }) => {
    if (pageZoom === appliedPageZoom) return;
    appliedPageZoom = pageZoom;
    tabZoom.applyAll();
  });
  onSpacesChangedForStartPage = () => broadcastStartPageStatus();
  // pages.js's IPC surface derives runtime ownership from the sender before
  // any window-local hook runs. A background window's ledger/sheet can never
  // read or mutate the focused window's groups or overlay.
  const pagesRegistration = setupPages({
    pageZoom: { list: tabZoom.list, remove: tabZoom.remove, clear: tabZoom.clear },
    syncPairing: {
      offered: () => isIphonePairingOffered(),
      // Finish setup asked for the sheet; the page opens it once.
      takeOpenSheet: () => { const pending = !!rt().syncPairSheetPending; rt().syncPairSheetPending = false; return pending; },
      watch: (sender, visible) => {
        pairingSheet = visible ? { runtime: rt(), sender } : null;
        // The page can go before its last report does.
        if (visible) sender.once('destroyed', () => { if (pairingSheet?.sender === sender) { pairingSheet = null; updatePairingWatch(); } });
        updatePairingWatch();
        return true;
      },
    },
    sharedSpaces: { acknowledge:id=>sharedSharing.acknowledge(id), open:id=>{if(!isSharedSpacesOffered()||rt().profileId!==DEFAULT_PROFILE_ID)return {ok:false};return switchWindowToWorkspace(rt(),String(id));}, status:()=>{const openSheet=!!rt().sharedShowSheet;rt().sharedShowSheet=false;return {offered:isSharedSpacesOffered()&&rt().profileId===DEFAULT_PROFILE_ID,...sync.sharedStatus(),question:sharedSharing.question(),openSheet};}, preview:options=>sharedSharing.preview(options), apply:payload=>sharedSharing.apply(payload) },
    drm: require('./drm-controls').createDrmControls({ support: drmSupport, restart: restartApp }),
    stringsScript: () => mainI18n.stringsScript(),
    i18n: mainI18n,
    defaultBrowserChanged: () => {
      noteDefaultBrowser();
      dayOneSignals.checkDefault();
    },
    blocking: {
      status: () => blockingProviders.status(rt().profileId),
      retry: () => blockingRecovery.retry(),
      open: (tool) => openUblockTool(tool),
    },
    sessions: browsingSessions,
    developmentBrandMarkPath,
    developmentDockIconPath,
    developmentDarkDockIconPath,
    sessionsForCurrentRuntime: () => {
      const owned = profileSessionRegistry.forProfile(rt().profileId);
      return [owned.normal, owned.private];
    },
    runInPageRuntime: (event, work) => {
      // Blanc Player's own page windows (recent sites, Settings) belong to no
      // site window; they run in the primary runtime's context.
      const runtime = runtimeForPageWebContents(event.sender)
        ?? (playerPageWindowFor(event.sender) ? primaryRuntime : null);
      if (!runtime) throw new Error('pages IPC sender has no window runtime');
      return withWindowRuntime(runtime, work);
    },
    // setupPages derives the requesting window before invoking this hook,
    // using the same manual updater flow as the native menu.
    checkForUpdates: checkForUpdatesManually,
    blanc2Offered: isBlanc2Offered,
    lastIntelVersion: () => isIntelMac(thisComputer()),
    onDataChanged: refreshBookmarkFlags,
    restoreArchived: (id) => restoreArchivedEntry(id),
    // Start Page pins for the Start Page and the Favorites page. A private
    // start page reads them, as it reads Favorites, but never changes them.
    isPrivateSender: (wc) => startPageSenderIsPrivate(wc),
    startPins: {
      list: () => listStartPagePins(),
      pin: (wc, page) => (startPageSenderIsPrivate(wc)
        ? { ok: false, reason: 'private' }
        : startPagePins.pin(page)),
      unpin: (wc, url) => !startPageSenderIsPrivate(wc) && startPagePins.unpin(url),
      // A favorite edited on the Favorites page: its pin follows it.
      replace: (fromUrl, page) => startPagePins.replacePin(fromUrl, page),
    },
    onHistoryCleared: () => {
      clearSessionMeta();
      archive.clearArchive();
      clearRecentBangsAndIcons();
    },
    // Parent for the favorites-import file dialog (evaluated lazily at click).
    getMainWindow: () => (hasLiveWindow() ? rt().window : undefined),
    wallpaperTestFile: () => (acceptanceTestMode ? wallpaperTestChosenFile : null),
    // Utility sheet: only the sheet view itself may close the sheet — the
    // strict pages:surface:close guard verifies the sender against this.
    utilitySheet: {
      isSheetSender: (wc) => {
        const sheet = liveUtilitySheet();
        return !!sheet && wc === sheet.wc;
      },
      close: () => hideUtilitySheet(),
      setEscapeArmed: (armed) => {
        rt().utilitySheetEscapeArmed = !!armed;
      },
    },
    errorPage: {
      continueUnsafe: continueUnsafeForSender,
      blockingRestartable: (wc) => !!failedBlockerForErrorPage(wc),
      restartBlocking: restartBlockingForErrorPage,
    },
    playerSettings: { clearSiteData: (site) => clearPlayerSiteData(site) },
    playerHome: {
      list: () => ({
        sites: playerRecentSites.normalizeSites(ensurePlayerSitesStore().data.sites),
        blancAvailable: playerHomeBlancAvailable,
      }),
      open: (site) => openRecentPlayerSite(String(site)),
      remove: (site) => {
        ensurePlayerSitesStore().update((data) => { data.sites = playerRecentSites.removeSite(data.sites, String(site)); });
        return true;
      },
      openBlanc: () => { void bringBlancForward(); return true; },
    },
    pageSurfaces: {
      owns: (host, wc) => {
        const playerPage = playerPageWindowFor(wc);
        if (playerPage) return playerPage.host === host;
        const runtime = runtimeForPageWebContents(wc);
        if (!runtime) return false;
        return withWindowRuntime(runtime, () => {
          if (UTILITY_PAGES.has(host)) return liveUtilitySheet()?.wc === wc;
          if (host !== 'newtab' && host !== 'mahjong' && host !== 'error' && host !== 'bookmarks') return false;
          const tabId = tabIdByWebContentsId.get(wc.id);
          return !!tabId && windowRuntimes.runtimeForTab(tabId) === runtime;
        });
      },
    },
    tabHandoff: {
      get: () => pendingTabHandoffProjection(),
      accept: (destination) => acceptPendingTabHandoff(destination),
      cancel: () => cancelPendingTabHandoff(),
    },
    arcImport: {
      detect: () => detectArcSidebar(arcDiscoveryOptions()),
      read: (source) => arcImport.read(source),
      apply: applyArcImport,
      cancel: (sessionId) => arcImport.cancel(sessionId),
    },
    tabImport: {
      beginSourceRead: beginTabImportSourceRead,
      openSource: openTabImportSource,
      loadCandidates: loadTabImportCandidates,
      setSelection: setTabImportSelection,
      suggestSourceGroups: suggestTabImportSourceGroups,
      suggestEmbed: startTabImportEmbedding,
      submitEmbeddings: submitTabImportEmbeddings,
      apply: applyTabImport,
      cancel: cancelTabImport,
    },
    telemetry: {
      mahjongPlayed: (wc) =>
        maybeSendProductUsage(wc, () => sendMahjongPlay()),
    },
    // The start page's ledger sections read live tab-group state and the
    // rolling blocked counter, both owned here.
    startPage: {
      // Mirror persistSession's rule: private tabs — and groups only they
      // hold — never surface on a start page.
      groups: () => clusterList()
        .filter((c) => c.group)
        .map(({ group, tabIds }) => ({
          id: group.id,
          name: group.name,
          color: group.color ?? null,
          count: tabIds.filter((id) => !tabs.get(id)?.private).length,
        }))
        .filter((g) => g.count > 0),
      topSites: (wc, options = {}) => {
        const owner = tabs.get(tabIdByWebContentsId.get(wc.id));
        if (!owner || owner.private) return [];

        // Reuse only locally stored, already-sanitized bookmark PNGs. A top
        // site without one gets the existing letter tile; the start page must
        // never contact a website or a third-party favicon service to draw it.
        const faviconsBySite = new Map();
        for (const favorite of bookmarks.listBookmarks()) {
          const key = topSiteKey(favorite.url);
          if (key && favorite.favicon && !faviconsBySite.has(key)) {
            faviconsBySite.set(key, favorite.favicon);
          }
        }
        // Also reuse icons already held by live or quiet tabs in this local
        // profile. This gives an existing profile an immediate local backfill
        // while the bounded history cache fills naturally on later visits.
        for (const tab of tabs.values()) {
          if (tab.profileId !== owner.profileId || tab.private || !tab.favicon) continue;
          const key = topSiteKey(tab.url);
          if (key) faviconsBySite.set(key, tab.favicon);
        }
        return history.listTopSites(options).map(({ key, url, title, favicon }) => ({
          key,
          url,
          title,
          favicon: favicon ?? faviconsBySite.get(key) ?? null,
        }));
      },
      focusGroup,
      blockedThisWeek: () => adblockWeekStats().data.blocked,
      blockedByDay: () => [...adblockWeekStats().data.days],
      blockedBarHeights: () => adblockStats.barHeights(adblockWeekStats().data.days),
      remoteDevices: () => knownRemoteDevices(),
      sentItemsFor: (wc) => (tabs.get(tabIdByWebContentsId.get(wc.id))?.private ? [] : knownSentItems()),
      openSent: (id) => openSentItem(id),
      dismissSent: (id) => dismissSentItem(id),
      sharedQuestionFor:wc=>startPageSenderIsPrivate(wc)?null:sharedSharing.question(),
      sharedQuestionAnswer:(wc,id,on)=>{if(startPageSenderIsPrivate(wc))return false;const accepted=sharedSharing.acknowledge(id);if(accepted&&on){rt().sharedShowSheet=true;openSettingsSection('sync');}return accepted;},
      status: startPageStatus,
      visibleFor: (wc) => startPageViewVisible(tabs.get(tabIdByWebContentsId.get(wc.id))),
      launchSunriseFor: (wc) => {
        if (launchSunriseAsked.has(wc.id)) return false;
        launchSunriseAsked.add(wc.id);
        return launchSunrise.take(Date.now(), () => ({
          enabled: settings.getSettings().launchSunrise === true,
          private: startPageSenderIsPrivate(wc),
          visible: startPageViewVisible(tabs.get(tabIdByWebContentsId.get(wc.id))),
        }));
      },
      // The Settings sheet is no tab, so it gets the ordinary (non-private) state.
      wallpaperFor: (wc) => {
        const tab = tabs.get(tabIdByWebContentsId.get(wc.id));
        return wallpaperState(tab?.private === true, spaceColorForTab(tab));
      },
      wallpaperChanged: () => broadcastStartPageStatus(),
      backdrop: (wc, spec) => reportStartBackdrop(wc, spec),
      migrationChecklistFor: (wc) => migrationChecklistForTab(
        startPageStatus().migrationChecklist,
        tabs.get(tabIdByWebContentsId.get(wc.id)),
        DEFAULT_PROFILE_ID,
      ),
      utilitySheetVisibleFor: (wc) => {
        const tab = tabs.get(tabIdByWebContentsId.get(wc.id));
        return !!tab && tab.id === rt().activeTabId && !!rt().utilitySheetUrl;
      },
      dismissMigrationChecklist: () => {
        settings.setSettings({ migrationChecklistDismissed: true });
        return true;
      },
      openSpaces: () => {
        showOverlay('panel', { purpose: { openSpaces: true } });
        return true;
      },
      dismissPatronCallout: () => {
        settings.setSettings({ patronCalloutDismissedAt: Date.now() });
        return true;
      },
      setBlancmailPromoMinimized: (minimized) => {
        if (typeof minimized !== 'boolean') return false;
        settings.setSettings({ blancmailPromoMinimized: minimized });
        return true;
      },
      dismissWhatsNew: () => {
        settings.setSettings({ whatsNewVersion: '' });
        return true;
      },
      // Runs inside runInPageRuntime, so the sheet opens in the start page's own window.
      openSettingsSection: (section) => openSettingsSection(String(section ?? '')),
      openMahjong: (wc, background) => {
        const source = tabs.get(tabIdByWebContentsId.get(wc.id));
        if (!source || !liveContents(source)) return false;
        const url = source.private ? 'blanc://mahjong/?private=1' : 'blanc://mahjong/';
        const id = createTab(url, { private: source.private, groupId: source.groupId });
        if (!id) return false;
        if (!background) setActiveTab(id);
        return true;
      },
      openIsland: (char) => openIslandTyping(char),
      // Runs inside runInPageRuntime, so the tab lands in the sheet's own
      // window and createTab's dismissal closes the sheet under it.
      openWelcomeTour: () => {
        const id = createTab('blanc://newtab/?tour=1');
        if (id) setActiveTab(id);
      },
      // Only what the onboarding dialog can itself change — never the whole
      // settings object.
      onboardingState: () => {
        const current = settings.getSettings();
        return { adblockEnabled: current.adblockEnabled, theme: current.theme };
      },
      applySettings: (clean) => settings.setSettings(clean),
      // Spec D5: the walkthrough's Tab Archive offer may write only while
      // first run is still pending, so a replayed tour never changes it.
      offerTabArchive: (value) => {
        if (!firstRunPending()) return false;
        settings.setSettings({ tabArchive: value });
        return true;
      },
      retryAdblock: () => adblockStartupController?.retry() ?? startPageStatus().startup,
      continueWithoutAdblock: () =>
        adblockStartupController?.continueWithoutBlocking() ?? startPageStatus().startup,
      recoverSession: (choice) => chooseSessionRecovery(choice),
      completePrivacy: (choices) => {
        const result = settings.completeFirstRunPrivacyChoices(choices);
        if (result.completed) {
          maybeSendLaunchPing();
          broadcastStartPageStatus();
        }
        return { completed: result.completed, error: result.error ?? null };
      },
    },
    profiles: {
      list: () => ({
        currentId: rt().profileId,
        profiles: localProfiles.listLocalProfiles()
          .filter((profile) => !profileDeletions.hasPendingProfileDeletion(profile.id)),
      }),
      create: (...args) => afterProfileChange(createNamedLocalProfileWindow(...args)),
      open: openExistingProfileWindow,
      rename: (...args) => afterProfileChange(renameNamedLocalProfile(...args)),
      remove: (...args) => afterProfileChange(deleteNamedLocalProfile(...args)),
    },
    linkRoutes: { targets: linkRouteTargets },
    // listShortcuts() reads only the live Electron application menu — no
    // runtime-owned state — so this one hook is left unwrapped.
    shortcuts: {
      list: () => ({
        rows: listShortcuts(),
        onePasswordAvailable: ONE_PASSWORD_AVAILABLE,
      }),
    },
    onePasswordAvailable: () => ONE_PASSWORD_AVAILABLE,
    recentTabOrderAvailable: () => RECENT_TAB_ORDER_AVAILABLE,
    miniWindow: {
      status: () => ({
        choices: miniWindow.miniWindowShortcutChoices(process.platform),
        status: miniWindowShortcutStatus,
      }),
    },
    // Settings status card (Task 9): presence is a hint, Verify is truth.
    onePasswordAppDetected: () => findOnePasswordApp() !== null,
    onePasswordDeviceSupported: () => ONE_PASSWORD_DEVICE_SUPPORTED,
    onePasswordVerify: (probed) => onePasswordBroker.verifyAccount(probed),
    openOnePasswordApp: () => {
      openOnePasswordApp({ appPath: findOnePasswordApp(), shell, spawn });
    },
  });

  const configuredProfileSessions = new Set([DEFAULT_PROFILE_ID]);
  installProfileSessionPolicies = (profileId = DEFAULT_PROFILE_ID) => {
    const owned = profileSessionRegistry.forProfile(profileId);
    if (configuredProfileSessions.has(owned.profileId)) return owned;
    const targetSessions = [owned.normal, owned.private];
    for (const targetSession of targetSessions) {
      installRequestCoordinator(targetSession);
      certificateObserver.observe(targetSession);
    }
    pagesRegistration.addSessions(targetSessions);
    installSessionPreloads(targetSessions);
    installClientHintFallback(targetSessions);
    installPermissionPolicy(owned.normal, {
      profileId: owned.profileId,
      ...nativeMediaPermissionOptions,
    });
    installPermissionPolicy(owned.private, {
      persistDecisions: false,
      profileId: owned.profileId,
      ...nativeMediaPermissionOptions,
    });
    setupDownloads(owned.normal, broadcastDownloadsActivity, {
      private: false,
      profileId: owned.profileId,
    });
    setupDownloads(owned.private, broadcastDownloadsActivity, {
      private: true,
      profileId: owned.profileId,
    });
    setupWebAuthn({
      app,
      session: targetSessions,
      dialog,
      t: mainI18n.t,
      getParentWindow: () => {
        const runtime = windowRuntimes.all().find((candidate) =>
          candidate.profileId === owned.profileId &&
          candidate.window && !candidate.window.isDestroyed() && candidate.window.isFocused());
        return runtime?.window ?? null;
      },
    });
    if (adblockEngineReady) {
      if (blockingProviders.active === 'ublock-origin') profileNavigationGates.hold(owned.profileId, owned.normal);
      blockingProviders.attach(owned.profileId, owned).then(() => profileNavigationGates.reconcile(), () => {});
    }
    configuredProfileSessions.add(owned.profileId);
    return owned;
  };

  // The acceptance harness launches offline: skip the network ad-engine build
  // and install the test-only main-process surface instead. Gate is airtight — only an
  // UNPACKAGED dev run with BLANC_TEST exactly "1"; never a packaged build, and
  // BLANC_TEST=0/false stays off.
  if (acceptanceTestMode) {
    require('./test-hook').install({
      rearmLaunchSunrise: () => launchSunrise.rearm(Date.now()),
      // Mini Window (#1138). `expire` runs the hour's check now, as if the
      // window had been left unused that long.
      // Blanc Player's windows (spec 2026-11-30-blanc-player-reduced-role).
      playerTest: {
        windows: () => windowRuntimes.all()
          .filter((runtime) => runtime.window && !runtime.window.isDestroyed() && !runtime.closing)
          .map((runtime) => ({
            id: runtime.id,
            site: runtime.player?.site ?? null,
            url: liveContents(tabs.get(runtime.activeTabId))?.getURL() ?? null,
            tabCount: runtime.tabOrder.length,
            visible: runtime.window.isVisible(),
            minimized: runtime.window.isMinimized(),
            title: runtime.window.getTitle(),
            bounds: runtime.window.getBounds(),
          })),
        minimize: (id) => windowRuntimes.all().find((runtime) => String(runtime.id) === String(id))?.window?.minimize(),
        close: (id) => windowRuntimes.all().find((runtime) => String(runtime.id) === String(id))?.window?.close(),
        // The session file's modification time and size (or null): Player
        // never writes it, though the shared test profile may hold Blanc's.
        setBlancApps: (apps) => { playerBlancAppsForTest = Array.isArray(apps) ? apps : []; return true; },
        armQuit: () => { playerQuitArmed = true; return true; },
        home: () => {
          const entry = playerPageWindows.get('player-home');
          if (!entry || entry.window.isDestroyed()) return null;
          return { visible: entry.window.isVisible(), url: entry.window.webContents.getURL() };
        },
        homeScript: (script) => {
          const entry = playerPageWindows.get('player-home');
          return entry && !entry.window.isDestroyed() ? entry.window.webContents.executeJavaScript(String(script)) : null;
        },
        closeHome: () => { playerPageWindows.get('player-home')?.window.close(); return true; },
        openSettings: () => { openPlayerSettings(); return true; },
        menuItem: (id, { click = false } = {}) => {
          const item = Menu.getApplicationMenu()?.getMenuItemById(String(id));
          if (!item) return null;
          if (click) item.click();
          return { label: item.label };
        },
        adExceptions: () => [...(settings.getSettings().adblockExceptions ?? [])],
        canGoBack: (site) => {
          const runtime = playerWindows.playerRuntimeForSite(windowRuntimes.all(), site);
          return liveContents(tabs.get(runtime?.activeTabId))?.navigationHistory.canGoBack() ?? null;
        },
        // Every page still loaded in a tab, whether or not its window is open.
        livePages: () => [...tabs.values()].map((tab) => liveContents(tab)?.getURL()).filter((url) => url && /^https?:/.test(url)),
        // The lines under the Island, as a finished download or a downloaded
        // update would raise them.
        downloadFinished: (site) => {
          const runtime = playerWindows.playerRuntimeForSite(windowRuntimes.all(), site);
          return playerDownloadFinished('completed', liveContents(tabs.get(runtime?.activeTabId)) ?? null) ?? true;
        },
        updateReady: () => {
          playerRestartRequests = 0;
          playerUpdateReady({ version: '99.0.0', restart: () => { playerRestartRequests += 1; } });
          return true;
        },
        restartRequests: () => playerRestartRequests,
        settingsScript: (script) => {
          const entry = playerPageWindows.get('player-settings');
          return entry && !entry.window.isDestroyed() ? entry.window.webContents.executeJavaScript(String(script)) : null;
        },
        sheetShown: () => windowRuntimes.all().some((runtime) => !!runtime.utilitySheetUrl),
        recentSites: () => playerRecentSites.normalizeSites(ensurePlayerSitesStore().data.sites),
        resetRecentSites: () => { ensurePlayerSitesStore().updateAndFlush((data) => { data.sites = []; }); return true; },
        running: () => !isQuitting,
        menuAccelerators: () => {
          const out = [];
          const walk = (menu) => {
            for (const item of menu?.items ?? []) {
              if (item.accelerator) out.push({ id: item.id ?? null, accelerator: String(item.accelerator) });
              walk(item.submenu);
            }
          };
          walk(Menu.getApplicationMenu());
          return out;
        },
        // The Island in a site's window: what shows, and an optional click.
        island: async (site, { click = null } = {}) => {
          const runtime = playerWindows.playerRuntimeForSite(windowRuntimes.all(), site);
          const wc = runtime?.window?.webContents;
          if (!wc) return null;
          const state = await wc.executeJavaScript(`(() => {
            const shown = (id) => {
              const el = document.getElementById(id);
              return !!el && !el.hidden && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0;
            };
            const text = (id) => (shown(id) ? document.getElementById(id).textContent.replace(/\\s+/g, ' ').trim() : null);
            const target = ${JSON.stringify(click)};
            if (target) document.querySelector(target)?.click();
            return {
              flavor: document.documentElement.dataset.flavor ?? null,
              text: document.getElementById('islandPill').innerText.replace(/\\s+/g, ' ').trim(),
              navButtons: [...document.querySelectorAll('#pillNav .pill-btn')].filter((b) => b.getBoundingClientRect().width > 0).length,
              domain: text('pillDomain'),
              dots: shown('pillDots'), shield: shown('pillShield'), space: shown('pillSpace'),
              actions: shown('pillActions'), shortcuts: shown('pillShortcuts'),
              notice: text('playerNoticeText'),
              noticeAction: text('playerNoticeAction'),
              look: (() => {
                const pill = document.getElementById('islandPill');
                const style = getComputedStyle(pill);
                return {
                  lightMode: matchMedia('(prefers-color-scheme: light)').matches,
                  face: getComputedStyle(pill, '::after').backgroundColor,
                  ink: getComputedStyle(document.getElementById('pillDomain')).color,
                  corner: style.cornerTopLeftShape, radius: parseFloat(style.borderTopLeftRadius), height: pill.offsetHeight,
                };
              })(),
            };
          })()`);
          return { ...state, overlayMode: runtime.overlayMode ?? null, stripFocused: wc.isFocused() };
        },
        blancRequests: () => playerBlancRequests.splice(0),
        sessionFile: () => {
          try {
            const stat = fs.statSync(path.join(app.getPath('userData'), 'session.json'));
            return { mtimeMs: stat.mtimeMs, size: stat.size };
          } catch { return null; }
        },
      },
      miniWindowTest: {
        open: () => openMiniWindow(),
        keep: (id) => keepMiniWindow(windowRuntimes.all().find((runtime) => String(runtime.id) === String(id))),
        expire: async (id) => {
          const runtime = windowRuntimes.all().find((candidate) => String(candidate.id) === String(id));
          return runtime ? expireMiniWindow(runtime, { ignoreFocus: true }) : 'gone';
        },
        state: (id) => {
          const runtime = windowRuntimes.all().find((candidate) => String(candidate.id) === String(id));
          if (!runtime?.window || runtime.window.isDestroyed()) return null;
          return { mini: runtime.mini === true, bounds: runtime.window.getBounds(), idleArmed: !!runtime.miniIdleTimer };
        },
        shortcutStatus: () => miniWindowShortcutStatus,
        // The Island's Open in Blanc button in that window's own strip.
        chip: async (id, { click = false } = {}) => {
          const runtime = windowRuntimes.all().find((candidate) => String(candidate.id) === String(id));
          const wc = runtime?.window && !runtime.window.isDestroyed() ? runtime.window.webContents : null;
          if (!wc) return null;
          return wc.executeJavaScript(`(() => {
            const chip = document.getElementById('pillMiniOpen');
            const space = document.getElementById('pillSpace');
            const visible = !!chip && !chip.hidden && chip.getBoundingClientRect().width > 0;
            if (${click === true} && visible) chip.click();
            return {
              visible,
              clicked: ${click === true} && visible,
              miniAttribute: document.documentElement.hasAttribute('data-mini-window'),
              spaceMarkShown: !!space && getComputedStyle(space).display !== 'none',
            };
          })()`);
        },
        // Move to Space (#1734): the Island's Spaces button in that window's
        // strip, and a read or click in that window's own overlay.
        spaces: async (id, { click = false } = {}) => {
          const runtime = windowRuntimes.all().find((candidate) => String(candidate.id) === String(id));
          const wc = runtime?.window && !runtime.window.isDestroyed() ? runtime.window.webContents : null;
          if (!wc) return null;
          return wc.executeJavaScript(`(() => {
            const button = document.getElementById('pillMiniSpaces');
            const visible = !!button && !button.hidden && button.getBoundingClientRect().width > 0;
            const enabled = visible && !button.disabled;
            if (${click === true} && enabled) button.click();
            return { visible, enabled, clicked: ${click === true} && enabled };
          })()`);
        },
        overlay: async (id, script) => {
          const runtime = windowRuntimes.all().find((candidate) => String(candidate.id) === String(id));
          const wc = runtime?.overlayView?.webContents;
          return wc && !wc.isDestroyed() ? wc.executeJavaScript(String(script)) : null;
        },
        overlayMode: (id) => windowRuntimes.all().find((candidate) => String(candidate.id) === String(id))?.overlayMode ?? null,
      },
      // The window Blanc last asked to be left out of capture. Electron 44's
      // isContentProtected() keeps reporting true after setContentProtection(false)
      // on macOS 27 for apps launched by LaunchServices or Terminal, though
      // the window captures normally again.
      pairingProtectedWindow: () => pairingProtectedWindow,
      sharedSpacesTest:async(action,payload)=>{
        if(action==='enable')return sync.enable(payload);
        if(action==='pairingPeer'){sharedSharing.armPairing();require('./tabsync').mergeFromSync({devices:{'pseudo-peer':{name:'zzz-peer',platform:'linux',updatedAt:Date.now(),tabs:[],groups:[]}}},sync.sharedContext());return true;}
        if(action==='disable')return sync.disable({wipeRemote:false});
        if(action==='apply')return sharedSharing.apply(payload,{waitForUpload:true});
        if(action==='pull')return sync.syncNow(payload);
        if(action==='resetRequestWindow')return sync.resetRequestWindowForTest();
        if(action==='settleRequests')return sync.settleRequestsForTest();
        if(action==='foreground'){sync.setForeground(payload!==false);return true;}
        if(action==='check'){try{return await sync.checkVersions();}catch(error){return {threw:error.message};}}
        if(action==='cadence')return sync.cadenceForTest();
        if(action==='capture'){captureSharedSpaceEdits(rt());return true;}
        if(action==='state')return {shared:sharedSpaceState.snapshot(sync.sharedContext()),context:sync.sharedContext(),closed:sharedClosedBand(rt()),parked:(rt().closedEntries??[]).map(entry=>({id:entry.id,sharedTabId:entry.sharedTabId,held:!!entry.view})),workspaces:workspacesProjection()};
        return null;
      },
      prepareDisplayCaptureHelper: () => displayCaptureLazy.prepare(),
      i18nState: () => mainI18n.state(),
      t: mainI18n.t,
      continueUnsafeForSender,
      bangIcons,
      clearRecentBangsAndIcons,
      forgetActiveCertificateException,
      certificateExceptions,
      blockingStatus: () => blockingProviders.status(rt().profileId),
      blockingMapping: () => blockingProviders.forTab({ private: false, profileId: rt().profileId })?.registry.mapping() ?? [],
      blockingOpen: openUblockTool,
      blockingRetry: () => blockingProviders.retry(),
      blockingExhaustRecovery: () => blockingProviders.forTab({ private: false, profileId: rt().profileId })?.exhaustRecoveryForTest?.(),
      blockingStallAfterNextDecision: (ms, options) => blockingProviders.forTab({ private: false, profileId: rt().profileId })?.stallAfterNextDecisionForTest?.(ms, options),
      blockingDecisionDeadline: () => blockingProviders.forTab({ private: false, profileId: rt().profileId })?.decisionDeadlineMs?.() ?? null,
      blockingPopup: openUblockPopup,
      // Playwright calls globalThis.__blanc.* from OUTSIDE any ALS context
      // (electronApp.evaluate() reaches straight into the main process) —
      // test-hook.js wraps every installed method with this at install time.
      bindRoot: (fn) => bindWindowRuntime(primaryRuntime, fn),
      browserCommandState: () => ({
        deliveries: [...browserCommandDeliveries],
        focusedWebContentsId: webContents.getFocusedWebContents()?.id ?? null,
        activeTabId: rt().activeTabId,
        utility: rt().utilitySheetUrl,
        overlayMode: rt().overlayMode,
        activeViewVisible: liveContents(tabs.get(rt().activeTabId)) ? tabs.get(rt().activeTabId).view.getVisible() : false,
        addressFocusGeneration: rt().addressFocusGeneration,
        tabSwitchPick: tabSwitcher.pick(rt()),
        tabSwitchOrder: tabSwitcher.session(rt())?.order ?? null,
        switcherCardShows,
        overlayBounds: rt().overlayMode ? rt().overlayView?.getBounds() ?? null : null,
      }),
      navigateTabToAddress, liveContents, tabs, getTabOrder: () => rt().tabOrder, getGroups: () => rt().groups, getSplits: () => rt().splits ?? [], getActiveTabId: () => rt().activeTabId, getIslandRect: () => rt().islandRect, getIslandHoverRect: () => rt().islandHoverRect, clusterSlots,
      createTab, setActiveTab, closeTab, duplicateTab, toggleTabPinned, toggleTabMuted,
      goBack: (id) => {
        const tab = tabs.get(id);
        if (!tab) return false;
        if (tab.asleep) {
          const snapshot = sleepSnapshots.get(id);
          wakeTab(id, { atIndex: snapshot ? snapshot.index - 1 : null }).catch(() => {});
          return true;
        }
        const navigation = liveContents(tab)?.navigationHistory;
        if (!navigation?.canGoBack()) return false;
        navigation.goBack();
        return true;
      },
      pinnedHomeActions: () => menuContextActions(rt()),
      chooseSessionRecovery: (choice) => chooseSessionRecovery(choice),
      getSessionRecoveryState: () => ({ ...sessionRecoveryState }),
      setGlanceTab, closeGlance, openGlanceAsTab, resetGlanceCardFrame,
      getGlanceTabId: () => rt().glanceTabId,
      getFocusedPaneTabId: () => rt().focusedPaneTabId,
      getFindTargetTabId: () => findTargetTabId(rt()),
      getOverlayViewBounds: () => rt().overlayView?.getBounds() ?? null,
      // Whether the overlay view is really in the window (and shown, where
      // hiding keeps it attached): a detached view still reports bounds.
      getOverlayViewAttached: () => {
        const view = rt().overlayView;
        if (!view || !hasLiveWindow()) return false;
        return rt().window.contentView.children.includes(view) && (process.platform !== 'linux' || view.getVisible());
      },
      getGlanceCard: () => {
        const card = hasLiveWindow() ? glanceCardGeometry() : null;
        if (!card) return null;
        const cardView = liveGlanceCardView();
        const children = rt().window.contentView.children;
        const glanceView = activeGlanceTab()?.view ?? null;
        const mainView = tabs.get(rt().activeTabId)?.view ?? null;
        return {
          frame: glanceCardFrame(),
          pageArea: glancePageArea(),
          pageBounds: currentChromeLayout().pageBounds,
          mainViewBounds: mainView?.getBounds() ?? null,
          ...card,
          viewBounds: glanceView?.getBounds() ?? null,
          cardViewBounds: cardView?.getBounds() ?? null,
          cardViewVisible: cardView?.getVisible?.() ?? false,
          stackIndex: {
            main: children.indexOf(mainView), card: children.indexOf(cardView), glance: children.indexOf(glanceView),
            // A Glance over a split (#1441): every pane and corner tab.
            panes: visibleSplitTabIds().map((id) => children.indexOf(presentationView(tabs.get(id)))),
            corners: [...rt().splitCornerViews.values()].map((entry) => children.indexOf(entry.view)),
          },
        };
      },
      runLinkSpaceMenuItem: (tabId, url, text, itemId) => {
        const opener = tabs.get(tabId);
        if (!opener) return null;
        return withWindowRuntime(windowRuntimes.runtimeForTab(tabId) ?? rt(), () => {
          const items = linkSpaceMenuItems(opener, url, text)[0]?.submenu ?? [];
          if (!itemId) return items.map(item => ({ id: item.id, label: item.label, enabled: item.enabled !== false }));
          const item = items.find(item => item.id === itemId);
          return item && item.enabled !== false ? item.click() : null;
        });
      },
      openLinkInGlance: (tabId, url) => {
        const opener = tabs.get(tabId);
        return opener ? withWindowRuntime(windowRuntimes.runtimeForTab(opener) ?? rt(), () => openLinkInGlance(opener, url)) : false;
      },
      groupTabByName, renameTab, beginRenameTab, beginRenameGroup, beginRenameDevice, ungroupGroup, setGroupColor, newTabBelow, closeTabsBeside, toggleSiteMute, toggleGroupCollapsed, moveTabTo, reorderGroupBefore, reopenClosedTab,
      closeGroup, newTabUrl,
      getOverlayDragging: () => overlayDragActive(rt()),
      selectTabAtIndex,
      setTabLayout, setVerticalTabsWidth, broadcastTabs,
      runInWindowRuntime,
      chooseWallpaperFileForTest: (file) => { wallpaperTestChosenFile = file ? String(file) : null; return true; },
      arcImportTest(action, args = []) {
        if (action === 'platform') { arcTestPlatform = String(args[0]); return true; }
        if (action === 'choose-file') { arcTestChosenFile = args[0] ? String(args[0]) : null; return true; }
        if (action === 'reads') return arcSidebarReadCount;
        if (action === 'has-session') return arcImport.hasSession();
        if (action === 'records') {
          return namedWorkspaces.list().map((w) => ({
            name: w.name,
            urls: [...w.urls],
            pinned: [...w.pinned],
            groupIds: [...w.groupIds],
            groups: w.groups.map((g) => ({ id: g.id, name: g.name })),
            meta: w.meta.map((m) => ({ title: m.title })),
          }));
        }
        return { error: 'unknown-action' };
      },
      workspaceTestAction(action, args = []) {
        // Like their IPC handlers, these tell every chrome surface (the
        // Island's space mark included) once they succeed.
        const announced = (result) => { if (result?.ok) broadcastWorkspacesUpdated(); return result; };
        if (action === 'list') return workspacesProjection();
        if (action === 'save') return announced(saveCurrentWindowAsWorkspace(rt(), args[0]));
        if (action === 'open') return announced(switchWindowToWorkspace(rt(), args[0], args[1]));
        if (action === 'create') return createBlankWorkspaceAndSwitch(rt(), args[0], args[1]);
        if (action === 'fail-session-commit') {
          const original = fs.renameSync; let writes = 0;
          fs.renameSync = (from, to) => { if (path.basename(String(to)) === 'session.json' && ++writes === 2) throw Object.assign(new Error('fixture ENOSPC'), { code: 'ENOSPC' }); return original(from, to); };
          try { return createBlankWorkspaceAndSwitch(rt(), args[0]); }
          finally { fs.renameSync = original; }
        }
        if (action === 'metrics') return {
          residentSets: windowRuntimes.all().filter((r) => r.resident).length,
          liveOrdinaryTabs: [...tabs.values()].filter((t) => !t.private && liveContents(t)).length,
          quietTabs: [...tabs.values()].filter((t) => t.asleep).length,
          workingSetKB: app.getAppMetrics().reduce((n, p) => n + (p.memory?.workingSetSize || 0), 0),
        };
        if (action === 'remove') return removeNamedWorkspace(args[0]);
        if (action === 'undo-remove') return announced(undoRemoveNamedWorkspace(args[0]));
        if (action === 'update') return announced(namedWorkspaces.update(args[0], args[1]));
        if (action === 'flush') { autosaveWorkspaceBindings(); return namedWorkspaces.flushPending(); }
        // Move to Space: one saved record's URLs, and its one-shot step faults.
        if (action === 'saved-urls') return namedWorkspaces.get(args[0])?.urls ?? null;
        if (action === 'saved-groups') {
          const saved = namedWorkspaces.get(args[0]);
          return saved ? { groups: saved.groups ?? [], groupIds: saved.groupIds ?? [], urls: saved.urls ?? [] } : null;
        }
        if (action === 'arm-move-fault') return { ok: armSpaceMoveFault(args[0], args[1]) };
        if (action === 'reset') {
          spaceMoveFaults.clear();
          for (const r of windowRuntimes.all()) {
            if (r.resident) {
              withWindowRuntime(r, () => { r.closing = true; for (const id of [...r.tabOrder]) closeTab(id, { record: false, selectReplacement: false }); });
              windowRuntimes.discardRuntime(r);
            } else r.workspaceId = null;
          }
          for (const w of namedWorkspaces.list()) namedWorkspaces.remove(w.id);
          for (const w of namedWorkspaces.deleted()) namedWorkspaces.forget(w.workspace.id);
        }
        return { ok: true };
      },
      openNewWindow, windowRuntimeSnapshots, closeWindowRuntime, openTabInWindow,
      setGlanceTabInWindow, closeGlanceInWindow, closeTabInWindow, reopenClosedTabInWindow,
      moveTabToNewWindow,
      createNamedLocalProfileWindow, renameNamedLocalProfile, deleteNamedLocalProfile,
      localProfileSnapshots, profileBookmarkUrls, saveProfileFavorite,
      profileTabSessionSnapshot,
      isSessionPersistenceReady: () => !sessionPersistenceSuspended,
      getVerticalTabsMetrics: () => hasLiveWindow() ? verticalTabsMetrics() : null,
      getRailActivationSerial: () => rt().railActivationSerial,
      normalizeAddressInput, pasteAndGo, classifyExternalNavigation, openInternalPage, openFindBar,
      onePasswordTargetForTest: () => {
        const target = captureOnePasswordTarget(rt());
        return target ? {
          kind: target.kind,
          webContentsId: target.webContents.id,
          windowId: target.window.id,
          url: target.url,
        } : null;
      },
      // Fill-capsule hooks: drive the REAL surface (view creation, IPC,
      // readiness) against a real captured target — not a reimplementation.
      showFillStatusForTest: (kind) => {
        const surface = getFillStatusSurface();
        const target = captureOnePasswordTarget(rt());
        if (!surface || !target) return null;
        target.surfaceGeneration = target.runtime.surfaceGeneration;
        const def = FILL_KINDS[kind];
        if (!def) return null;
        if (def.mode === FILL_MODES.DECISION) {
          testFillStatusOutcome = null;
          surface.decision(target, kind).then((outcome) => { testFillStatusOutcome = outcome; });
          return { mode: 'decision' };
        }
        surface.notice(target, kind);
        return { mode: 'notice' };
      },
      fillStatusState: () => ({
        lastOutcome: testFillStatusOutcome,
        showing: fillStatusSurface?.isShowing() ?? false,
        attached: rt().fillStatusViewAttached === true,
        loaded: rt().fillStatusViewLoaded === true,
        viewFocused: rt().fillStatusView && !rt().fillStatusView.webContents.isDestroyed()
          ? rt().fillStatusView.webContents.isFocused()
          : false,
        viewContentsId: rt().fillStatusView && !rt().fillStatusView.webContents.isDestroyed()
          ? rt().fillStatusView.webContents.id
          : null,
      }),
      readFillStatusDom: (script) => {
        const wc = rt().fillStatusView?.webContents;
        if (!wc || wc.isDestroyed()) return null;
        return wc.executeJavaScript(String(script));
      },
      probeOnePasswordPackage: () => ONE_PASSWORD_AVAILABLE
        ? onePasswordBroker.probePackage()
        : Promise.resolve({ available: false, loaded: false, processCount: 0 }),
      runBlockAdsCommand, runAllowAdsCommand,
      getOverlayMode: () => rt().overlayMode, showOverlay, hideOverlay, getPrivateBrowsingSession,
      getIslandHoverState: () => ({ ...islandHoverRecord(rt()).state }),
      setIslandHoverOpen: (on) => settings.setSettings({ islandHoverOpen: !!on }).islandHoverOpen,
      setIslandAutoHide,
      setIslandAutoHideStyle,
      getFloatViewState: (role) => {
        const record = liveFloatRecord(rt(), role);
        if (!record || !hasLiveWindow()) return null;
        const children = rt().window.contentView.children;
        const index = children.indexOf(record.view);
        const below = [...tabs.values()].filter((tab) => tab.view && children.includes(tab.view)).map((tab) => children.indexOf(tab.view));
        const sheet = rt().utilitySheetUrl ? liveUtilitySheet() : null;
        if (sheet && children.includes(sheet.view)) below.push(children.indexOf(sheet.view));
        return {
          attached: index >= 0,
          shown: record.shown,
          visible: typeof record.view.getVisible === 'function' ? record.view.getVisible() : record.shown,
          bounds: record.view.getBounds(),
          aboveTabsAndSheet: index >= 0 && below.every((other) => other < index),
        };
      },
      getFloatWebContents: (role) => liveFloatRecord(rt(), role)?.view.webContents ?? null,
      getGlanceCardWebContents: () => liveGlanceCardView()?.webContents ?? null,
      getGlanceCardViewVisible: () => liveGlanceCardView()?.getVisible?.() ?? false,
      getGlancePageViewVisible: () => activeGlanceTab()?.view?.getVisible?.() ?? false,
      destroyGlanceCardViewForTest: () => destroyGlanceCardView(rt()),
      // The remembered frame as written to settings, in window coordinates.
      getSavedGlanceFrame: () => {
        const saved = settings.getSettings().glanceFrame;
        return saved && hasLiveWindow() ? fractionsToFrame(saved, glancePageArea()) : null;
      },
      getTooltipViewState: () => ({ attached: rt().tooltipViewAttached === true, bounds: rt().tooltipView?.getBounds() ?? null }),
      getFloatWebContentsIds: (runtimeId) => {
        const runtime = runtimeId == null ? rt() : windowRuntimes.all().find((item) => String(item.id) === runtimeId);
        return runtime ? FLOAT_ROLES.map((role) => liveFloatRecord(runtime, role)?.view.webContents.id).filter((id) => id != null) : [];
      },
      isChromeSurfaceRegistered: (id) => !!windowRuntimes.runtimeForChromeWebContentsId(id),
      getChromeButtonRects: () => ({ windowControlsRect: rt().windowControlsRect, menuButtonRect: rt().menuButtonRect }),
      getMainWindowState: () => (hasLiveWindow()
        ? { maximized: rt().window.isMaximized(), minimized: rt().window.isMinimized() } : null),
      restoreMainWindow: () => {
        if (!hasLiveWindow()) return false;
        if (rt().window.isMinimized()) rt().window.restore();
        if (rt().window.isMaximized()) rt().window.unmaximize();
        return true;
      },
      getMainMenuRequests: () => testMainMenuRequests.map((request) => ({ ...request })),
      holdIslandInWindow: (runtimeId, on) => {
        const runtime = windowRuntimes.all().find((item) => String(item.id) === String(runtimeId));
        if (!runtime?.window || runtime.window.isDestroyed()) return false;
        runtime.testHoldIsland = on === true;
        if (on === true) withWindowRuntime(runtime, () => revealIsland(runtime));
        else withWindowRuntime(runtime, () => resizeActiveView());
        return true;
      },
      // The drawing check: front a window, and say why its pill may not draw.
      focusWindowRuntime: (runtimeId) => {
        const runtime = windowRuntimes.all().find((item) => String(item.id) === String(runtimeId));
        if (!runtime?.window || runtime.window.isDestroyed()) return false;
        runtime.window.show();
        runtime.window.focus();
        return runtime.window.isFocused();
      },
      floatPillDiagnostics: (runtimeId) => {
        const runtime = windowRuntimes.all().find((item) => String(item.id) === String(runtimeId));
        const record = liveFloatRecord(runtime, 'pill');
        if (!runtime?.window || runtime.window.isDestroyed()) return null;
        return {
          focused: runtime.window.isFocused(),
          visible: runtime.window.isVisible(),
          islandRect: runtime.islandRect ?? null,
          floating: withWindowRuntime(runtime, () => islandFloating(runtime)),
          stripHidden: withWindowRuntime(runtime, () => islandStripHidden(runtime)),
          shown: record?.shown ?? null,
          viewVisible: record && typeof record.view.getVisible === 'function' ? record.view.getVisible() : null,
          bounds: record?.view.getBounds() ?? null,
        };
      },
      floatPillWebContentsId: (runtimeId) => {
        const runtime = windowRuntimes.all().find((item) => String(item.id) === String(runtimeId));
        return liveFloatRecord(runtime, 'pill')?.view.webContents.id ?? null;
      },
      getIslandAutoHideState: () => ({
        enabled: islandAutoHide,
        style: islandAutoHideStyle,
        revealed: rt().islandRevealed === true,
        introducing: !!rt().islandAutoHideIntroTimer,
        downloadPeek: !!rt().islandDownloadPeek,
        sliding: !!rt().islandSlide,
        reducedMotion: prefersReducedMotion(),
        introTipShown: !!rt().islandAutoHideIntroTimer && rt().tooltipViewAttached === true
          && rt().islandAutoHideIntroGeneration === rt().tooltipGeneration,
        stripHidden: islandStripHidden(),
        floating: islandFloating(),
        windowButtonsVisible: rt().windowButtonsVisible,
        pageY: currentChromeLayout().pageBounds.y,
        chromeHeight: rt().chromeHeight,
        coveredStripPx: islandAutoHideModule.coveredStripHeight(process.platform),
        // The active view's real native bounds, not the computed layout.
        activeBounds: liveContents(tabs.get(rt().activeTabId)) ? tabs.get(rt().activeTabId).view.getBounds() : null,
      }),
      getOverlayShowCount: () => rt().testOverlayShowCount ?? 0,
      resetOverlayShowCount: () => { rt().testOverlayShowCount = 0; },
      setTestCursorSamplingUnavailable: (on) => {
        if (!acceptanceTestMode) return false;
        testCursorSamplingUnavailable = on === true;
        return true;
      },
      setTestCursorPoint: (point) => {
        if (!acceptanceTestMode) return false;
        if (point == null) {
          testCursorPoint = null;
          return true;
        }
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
        testCursorPoint = { x: point.x, y: point.y };
        return true;
      },
      // The spaces set aside after a switch (D22), oldest first, and whether
      // each of their tabs is loaded or quiet.
      getResidentSpaces: () => windowRuntimes.all().filter((r) => r.resident && !r.closing)
        .sort((a, b) => (a.residentSince ?? 0) - (b.residentSince ?? 0))
        .map((r) => ({
          name: namedWorkspaces.get(r.workspaceId)?.name ?? null,
          tabs: r.tabOrder.map((id) => { const tab = tabs.get(id); return { id, url: tab?.url ?? '', pinned: !!tab?.pinned, live: !!liveContents(tab), asleep: !!tab?.asleep, groupId: tab?.groupId ?? null }; }),
          groups: r.groups.map(groupRecord),
        })),
      getRoomPass: () => lastRoomPass,
      // Starts quieting a set-aside space's active tab, waits until its
      // teardown is under way, then switches this window back to that space.
      raceSwitchBackDuringQuiet: async (workspaceId) => {
        const resident = windowRuntimes.all().find((r) => r.resident && r.workspaceId === workspaceId);
        const id = resident?.activeTabId;
        if (!id) return { error: 'no-resident' };
        const quiet = withWindowRuntime(resident, () => sleepTab(id, { broadcast: false }));
        const deadline = Date.now() + 3000;
        while (!tabs.get(id)?.sleeping && sleepsInFlight.has(id) && Date.now() < deadline) await new Promise((resolve) => setImmediate(resolve));
        const sleepingAtSwitch = !!tabs.get(id)?.sleeping;
        const result = switchWindowToWorkspace(rt(), workspaceId);
        if (result?.ok) broadcastWorkspacesUpdated();
        await quiet;
        return { result, tabId: id, sleepingAtSwitch };
      },
      isOverlayViewShowing: () => {
        const view = rt().overlayView;
        if (!view || !hasLiveWindow()) return false;
        return process.platform === 'linux' ? view.getVisible() : rt().window.contentView.children.includes(view);
      },
      showUtilityPage, hideUtilitySheet,
      getUtilitySheetState: () => {
        const runtime = rt();
        const sheet = liveUtilitySheet(runtime);
        return {
          visible: !!(runtime.utilitySheetUrl && sheet),
          url: runtime.utilitySheetUrl,
          loadedUrl: sheet?.wc.getURL() ?? '',
          ready: utilitySheetNavigationReady(runtime, sheet),
        };
      },
      getUtilitySheetWebContents: () => liveUtilitySheet()?.wc ?? null,
      zoomActiveTab,
      getOverlayWebContents: () => rt().overlayView?.webContents ?? null,
      getChromeWebContents: () => rt().window?.webContents ?? null,
      setWindowContentSize: (width, height) => {
        if (!hasLiveWindow()) return;
        rt().window.setContentSize(width, height);
        resizeActiveView();
      },
      getWindowContentBounds: () => hasLiveWindow() ? rt().window.getContentBounds() : null,
      // Pointer-driven scenarios front the window first: a real drag on the
      // rail implies an unoccluded, key window, and a busy desktop otherwise
      // leaves the chrome renderer deprioritized enough to starve the very
      // events the step is waiting on.
      focusMainWindow: () => {
        if (!hasLiveWindow()) return false;
        const win = rt().window;
        if (win.isMinimized()) win.restore();
        win.show();
        win.moveTop();
        app.focus({ steal: true });
        return win.isFocused();
      },
      getUtilitySheetBounds: () => liveUtilitySheet()?.view.getBounds() ?? null,
      getOverlayBounds: () => rt().overlayView?.getBounds() ?? null,
      setTestSearchSuggestionFixture,
      clearTestSearchSuggestionFixture,
      getTestSearchSuggestionRequests: () => structuredClone(testSearchSuggestionRequests),
      setTestSearchNavigationCapture,
      getTestSearchSubmission: () => structuredClone(testSearchSubmission),
      attemptChromeNavigation: (url) => rt().window?.webContents.executeJavaScript(
        `location.href = ${JSON.stringify(String(url))}`
      ),
      getChromeUrl: () => rt().window?.webContents.getURL() ?? '',
      persistedSessionData: () => JSON.parse(JSON.stringify(ensureSessionStore().data)),
      serializedTabsPayload: () => JSON.parse(JSON.stringify(serializeTabs())),
      sleepTab, wakeTab, runSleepSweep, sleepBackgroundTabsNow,
      // Why Quiet Tabs last left a tab awake (quietTab's fail-safe refusals).
      quietRefusal: (id) => quietRefusals.get(id) ?? null,
      // Split View (F53)
      createSplitFromTabs,
      keepGlanceAsSplit,
      moveGroupToNewWindowForTest: (groupId) => moveGroupToNewWindow(groupId),
      moveGroupToSpaceForTest: (groupId, workspaceId) => moveGroupToSpace(groupId, workspaceId),
      beginNewSpaceForGroupForTest: (groupId) => beginNewSpaceForGroup(groupId),
      /** Tab ids whose splitId names no split in their own window. */
      straySplitIds: () => [...tabs.values()].filter((tab) => tab.splitId
        && !(windowRuntimes.runtimeForTab(tab.id)?.splits ?? []).some((s) => s.id === tab.splitId)).map((tab) => tab.id),
      windowChildViewCount: () => {
        if (!hasLiveWindow()) return { tabViews: 0 };
        const tabViews = new Set([...tabs.values()].map((tab) => tab.view).filter(Boolean));
        const closedViews = new Set((rt().closedEntries ?? []).map((entry) => entry.view).filter(Boolean));
        const children = rt().window.contentView.children;
        return {
          tabViews: children.filter((v) => tabViews.has(v)).length,
          parkedViews: children.filter((v) => closedViews.has(v)).length,
          total: children.length,
        };
      },
      menuContextActionsForTest: () => menuContextActions(rt()),
      selectTabRows, runTabsAction, getSelectedTabIds: () => [...(rt().selectedTabIds ?? [])],
      // The tab menu's items for one tab, as a right-click on its row builds them.
      tabMenuItemsForTest: (id) => {
        const ctx = tabContextData(tabs.get(id), rt());
        return ctx ? buildTabContextMenu({ ...ctx, surface: 'row', t: mainI18n.t }) : null;
      },
      closedEntrySummaries: () => projectEntries(rt().closedEntries ?? []),
      splitLayoutForTest: () => currentSplitLayoutPayload(splitGeometry()),
      // Each corner tab view as drawn: whether it sits above its pane, its
      // bounds, and the site its document shows.
      splitCornerTabsForTest: async () => {
        if (!hasLiveWindow()) return [];
        const children = rt().window.contentView.children;
        return Promise.all([...rt().splitCornerViews.values()].map(async (entry) => {
          const pane = tabs.get(entry.tabId);
          const at = children.indexOf(entry.view);
          const shown = at >= 0 && (entry.view.getVisible?.() ?? true)
            && liveContents(pane) && at > children.indexOf(presentationView(pane));
          const drawn = entry.view.webContents.isDestroyed() ? null : await entry.view.webContents.executeJavaScript(
            "({ site: document.getElementById('site').textContent, focused: document.body.classList.contains('focused') })",
          ).catch(() => null);
          const pill = rt().islandFloat ? liveFloatRecord(rt(), 'pill') : null;
          const belowFloat = !pill || (at >= 0 && at < children.indexOf(pill.view));
          return { tabId: entry.tabId, shown: !!shown, belowFloat, bounds: entry.view.getBounds(), width: entry.width, ...drawn };
        }));
      },
      /** Re-add a tab's view on top of the window, as a stray attach would. */
      raiseTabViewForTest: (tabId) => {
        const tab = tabs.get(tabId);
        if (!hasLiveWindow() || !liveContents(tab)) return false;
        rt().window.contentView.addChildView(tab.view);
        // Read the injected disorder in the same main-process turn: a queued
        // layout may already repair it before a second inspector call.
        const children = rt().window.contentView.children;
        const pill = liveFloatRecord(rt(), 'pill')?.view;
        return { paneIndex: children.indexOf(tab.view), pillIndex: children.indexOf(pill) };
      },
      /** Click a corner tab's × ('close') or body ('tab') through its own
       *  input events, as a real click arrives. */
      clickSplitCornerForTest: (tabId, part) => {
        const entry = rt().splitCornerViews.get(tabId);
        if (!entry || entry.view.webContents.isDestroyed()) return false;
        const at = entry.view.getBounds();
        const x = part === 'close' ? at.width - 8 : 16;
        for (const type of ['mouseDown', 'mouseUp']) {
          entry.view.webContents.sendInputEvent({ type, x, y: at.height - 12, button: 'left', clickCount: 1 });
        }
        return true;
      },
      attachedTabViewIds: () => {
        if (!hasLiveWindow()) return [];
        const children = new Set(rt().window.contentView.children);
        return rt().tabOrder.filter((id) => children.has(tabs.get(id)?.view));
      },
      runArchiveSweep, restoreArchivedEntry,
      runArchiveSweepInEveryWindow: () => {
        const runs = [];
        forEachWindowRuntime(() => { runs.push(runArchiveSweep()); });
        return Promise.all(runs);
      },
      setArchiveGraceUntil: (ms) => { archiveGraceUntil = Number(ms) || 0; },
      setFirstRunPendingForTest: (on) => { firstRunPendingForTest = on === true; },
      setArchiveProbeObserver: (fn) => { archiveProbeObserverForTest = typeof fn === 'function' ? fn : null; },
      getPermissionPrompts: () => rt().permissionPrompts,
      getSleepSnapshots: () => sleepSnapshots,
      // The live array, mirroring getSleepSnapshots: reset() empties it in
      // place. Entries never leave the main process — the hook only clears.
      getClosedEntries: () => rt().closedEntries ??= [],
      clearClosedEntries,
      testRuntimeId: primaryRuntime.id,
      getTabImportSessionProjection: currentTabImportAcceptanceProjection,
      applyTabImportFromRuntime: applyTabImportAcceptanceFromRuntime,
      getTabStateBroadcastCount: () => acceptanceTabStateBroadcastCount,
      getTabHandoffTestState: () => {
        const owner = pendingTabHandoff
          ? windowRuntimes.all().find((runtime) => runtime.id === pendingTabHandoff.runtimeId)
          : null;
        const pending = owner
          ? withWindowRuntime(owner, pendingTabHandoffProjection)
          : { state: 'empty' };
        return {
          pending,
          claimInFlight: tabHandoffClaimInFlight,
          flushable: tabHandoffsFlushable,
          windows: windowRuntimes.all().map((runtime) => ({
            id: runtime.id,
            profileId: runtime.profileId,
            activeTabId: runtime.activeTabId,
            tabs: runtime.tabOrder.map((id) => {
              const tab = tabs.get(id);
              if (!tab) return null;
              return {
                id,
                url: tab.url,
                title: tab.title,
                active: id === runtime.activeTabId,
                asleep: !!tab.asleep,
                live: !!liveContents(tab),
                private: !!tab.private,
                pinned: !!tab.pinned,
                groupId: tab.groupId ?? null,
              };
            }).filter(Boolean),
          })),
        };
      },
      queueTabHandoffForTest: queueTabHandoff,
      acceptTabHandoffForTest: (destination) => {
        const owner = pendingTabHandoff
          ? windowRuntimes.all().find((runtime) => runtime.id === pendingTabHandoff.runtimeId)
          : null;
        return owner
          ? withWindowRuntime(owner, () => acceptPendingTabHandoff(destination))
          : { ok: false, error: 'unavailable' };
      },
      cancelTabHandoffForTest: () => {
        const owner = pendingTabHandoff
          ? windowRuntimes.all().find((runtime) => runtime.id === pendingTabHandoff.runtimeId)
          : null;
        return owner ? withWindowRuntime(owner, cancelPendingTabHandoff) : { ok: true };
      },
      setSleepThresholdOverride: (ms) => {
        sleepThresholdOverrideMs = Number.isFinite(ms) && ms >= 0 ? Number(ms) : null;
        return sleepThresholdOverrideMs;
      },
      setRemoteDevicesSource: (fn) => { remoteDevicesSource = typeof fn === 'function' ? fn : null; },
      setSendsSource: (source) => {
        sendsSource = source && typeof source === 'object' ? source : null;
        pushSentItemsHook?.();
      },
    });
  }

  // One 30-second sweep fans out across independent workspaces. The immediate
  // keeps WebContents lifecycle work outside settings fan-out turns.
  setInterval(() => {
    expireTabImportSessions();
    setImmediate(() => forEachWindowRuntime((runtime) => {
      runSleepSweep().catch((err) =>
        console.warn(`[quiet-tabs] sweep (${runtime.id}):`, err?.message))
        .then(() => runArchiveSweep())
        .catch((err) => console.warn(`[tab-archive] sweep (${runtime.id}):`, err?.message));
    }));
  }, SLEEP_SWEEP_INTERVAL_MS);
  resetArchiveGrace();

  powerMonitor.on('resume', () => {
    broadcastStartPageStatus();
    // Machine sleep is not user idle. Avoid a simultaneous wake-time sweep.
    lastSleepSweepAt = Date.now();
    forEachWindowRuntime(restampBackgroundTabs);
    resetArchiveGrace();
  });

  // Per-tab blocked-request counter. `request.tabId` is the webContents id
  // of the frame the request came from. adblock.js's eventBridge fires this
  // from the network layer — not from any of our own bound roots.
  onRequestBlocked((request) => {
    adblockWeekStats().update((d) => adblockStats.recordBlocked(d));
    const tab = tabs.get(tabIdByWebContentsId.get(request.tabId));
    if (!tab) return;
    const runtime = windowRuntimes.runtimeForTab(tab.id);
    if (!runtime) return;
    withWindowRuntime(runtime, () => {
      tab.blockedCount += 1;
      scheduleBroadcastTabs();
    });
  });

  // Settings fan-out: settings.js calls every registered listener synchronously
  // from setSettings()/etc, which can be reached from pages.js's OWN unbound
  // 'pages:settings:set' IPC handler — not only from already-bound callers here.
  settings.onRecentBangsChanged(() => broadcastBangsChanged());
  let appliedTabArchive = settings.getSettings().tabArchive;
  syncMiniWindowShortcut();
  settings.onSettingsChanged((s) => {
    if (s.miniWindowShortcut !== appliedMiniWindowShortcut) {
      appliedMiniWindowShortcut = s.miniWindowShortcut;
      syncMiniWindowShortcut(s.miniWindowShortcut);
    }
    if (s.tabArchive !== appliedTabArchive) {
      appliedTabArchive = s.tabArchive;
      resetArchiveGrace();
    }
    islandHoverOpen = s.islandHoverOpen === true;
    if (!islandHoverOpen) {
      for (const runtime of windowRuntimes.all()) suppressIslandHover(runtime);
    }
    applyIslandAutoHide(s.islandAutoHide === true);
    applyIslandAutoHideStyle(s.islandAutoHideStyle);
    applyTabSwitchOrder(s.tabSwitchOrder);
    const nextOnePasswordConfigurationKey = JSON.stringify([
      s.onePasswordEnabled,
      s.onePasswordAccount,
    ]);
    if (nextOnePasswordConfigurationKey !== onePasswordConfigurationKey) {
      const [prevEnabled, prevAccount] = JSON.parse(onePasswordConfigurationKey);
      onePasswordConfigurationKey = nextOnePasswordConfigurationKey;
      // A disable/account change ends the old account-scoped SDK client
      // immediately; no authorization handle survives under a new setting.
      onePasswordBroker?.stop();
      // Ambient-hint transitions attach HERE, the central fan-out — every
      // writer (Settings toggle, Verify's persist-first save, any future
      // setSettings caller) flows through this listener by construction.
      const transition = configTransition(
        { onePasswordEnabled: prevEnabled, onePasswordAccount: prevAccount },
        { onePasswordEnabled: s.onePasswordEnabled, onePasswordAccount: s.onePasswordAccount },
      );
      if (transition === 'cleared') {
        fillHintScheduler?.clearAll();
      } else if (transition === 'became-eligible' && fillHintScheduler) {
        for (const runtime of windowRuntimes.all()) {
          const active = runtime.activeTabId != null ? tabs.get(runtime.activeTabId) : null;
          if (active) withWindowRuntime(runtime, () => fillHintScheduler.noteConfigChanged(active));
        }
      }
    }
    blockingProviders.setEnabled(s.adblockEnabled);
    blockingRecovery.continueIfDisabled(s.adblockEnabled).catch(() => {
      console.warn('[blocking] startup continuation failed');
    });
    applyTheme();
    applyAppIcon();
    applyVerticalTabsWidth(s.verticalTabsWidth);
    applyTabLayout(s.tabLayout);
    if (s.verticalTabsTextSize !== verticalTabsTextSize) {
      verticalTabsTextSize = s.verticalTabsTextSize;
      forEachWindowRuntime(() => broadcastTabs(), { liveOnly: true });
    }
    if ((s.islandTabIcons === true) !== islandTabIcons) {
      islandTabIcons = s.islandTabIcons === true;
      forEachWindowRuntime(() => broadcastTabs(), { liveOnly: true });
    }
    if (s.islandSize !== islandSize) {
      islandSize = s.islandSize;
      forEachWindowRuntime(() => broadcastTabs(), { liveOnly: true });
    }
    const nextDarkWebsitesKey = JSON.stringify([s.darkWebsites, s.darkWebsitesExceptions]);
    if (nextDarkWebsitesKey !== lastDarkWebsitesKey) {
      lastDarkWebsitesKey = nextDarkWebsitesKey;
      darkWebsites.broadcast();
      forEachWindowRuntime(() => broadcastTabs(), { liveOnly: true });
    }
    // Recents arrive through settings.onRecentBangsChanged, not this fan-out.
    const nextBangsKey = JSON.stringify([s.bangsEnabled, s.customBangs]);
    if (nextBangsKey !== lastBangsKey) {
      lastBangsKey = nextBangsKey;
      broadcastBangsChanged();
    }
    if (s.islandSiteColors !== lastIslandSiteColors) {
      lastIslandSiteColors = s.islandSiteColors;
      // Re-project every window's strip; turning colors back on resamples
      // the active page because samples were skipped while it was off.
      forEachWindowRuntime((runtime) => {
        broadcastTabs();
        const active = runtime.activeTabId != null ? tabs.get(runtime.activeTabId) : null;
        if (s.islandSiteColors && active) scheduleSampleTint(active);
      }, { liveOnly: true });
    }
    // setPatron() uses this same fan-out after activation and each scheduled
    // subscription validation. Re-project the derived entitlement so an open
    // Workspaces popover hides or restores creation controls immediately;
    // never expose the Patron record itself to chrome.
    broadcastWorkspacesUpdated();
    // WebRTC reapply is unconditional — setWebRTCIPHandlingPolicy is a cheap,
    // idempotent per-tab call and settings writes are infrequent/user-initiated.
    applyWebrtcPolicyToAllTabs();
    broadcastWebrtcAudioBufferToBrowsingContents();
    if (s.secureDns !== lastSecureDns || s.secureDnsTemplate !== lastSecureDnsTemplate) {
      lastSecureDns = s.secureDns;
      lastSecureDnsTemplate = s.secureDnsTemplate;
      app.configureHostResolver(hostResolverOptionsFor(s.secureDns, s.secureDnsTemplate));
      // Clear cached lookups on both sessions so the new resolver takes effect without
      // a restart. clearHostResolverCache returns a promise; Promise.allSettled collects
      // any rejection so a failed clear can't surface as an unhandled rejection.
      Promise.allSettled(
        profileSessionRegistry.all().map((sess) => sess.clearHostResolverCache())
      );
    }
  });

  let profileSyncStarted = false;
  /** Start profile/tab sync only after releaseStartup has replaced the
   * temporary startup tab with the complete restored Personal workspace.
   * tabicons treats its provider as authoritative and prunes cached pixels
   * for URLs absent from it; starting against the temporary new-tab record
   * used to erase every persisted icon on each launch, after which only the
   * one restored tab that woke could repopulate the sidecar. */
  const startProfileSync = () => {
    if (profileSyncStarted) return;
    profileSyncStarted = true;

    // sync.js/tabicons.js pull these providers from their own timers/session
    // flows — bind them rather than trust every caller to already be bound.
    tabsync.setSnapshotProvider(bindWindowRuntime(primaryRuntime, () => ({
      tabList: rt().tabOrder.map((id) => tabs.get(id)).filter(Boolean).map(tab=>({...tab,sharedSpaceId:sharedSidecarSpace(tab,rt())})),
      groups: rt().groups,
    })));
    tabicons.setSnapshotProvider(bindWindowRuntime(primaryRuntime, () => ({
      // Icons are keyed by page address, so a page-opened tab's icon would
      // publish the address syncSnapshot keeps on this device.
      tabList: rt().tabOrder.map((id) => tabs.get(id))
        .filter((tab) => tab && tab.inheritsDocumentPolicy !== true),
    })));

    // Session/icon sync may run from palette open or Sync Now before this
    // point; keep those stores no-ops until the restored tab set is authoritative.
    sync.setTabStateReady(true);

    // A pull changed the cached device map: push the fresh list to the open
    // surfaces (overlay panel; any tab currently on the start page).
    const pushRemoteDevices = () => {
      forEachWindowRuntime((runtime) => {
        const devices = knownRemoteDevices();
        runtime.overlayView?.webContents.send('chrome:remote-tabs-updated', devices);
        for (const id of runtime.tabOrder) {
          const tab = tabs.get(id);
          if (!tab?.url?.startsWith('blanc://newtab')) continue;
          liveContents(tab)?.send('pages:start:remote-tabs', devices);
        }
      });
    };
    tabsync.onRemoteChanged(pushRemoteDevices);
    tabicons.onRemoteChanged(pushRemoteDevices);
    // Connect your iPhone is done once an iPhone shows up in this sync.
    const noteIphoneJoined = () => {
      if (!isIphonePairingOffered() || settings.getSettings().iphoneMigrationCompleted) return;
      if (sync.listSendTargets().some((device) => device.platform === 'ios')) settings.setSettings({ iphoneMigrationCompleted: true });
    };
    tabsync.onRemoteChanged(noteIphoneJoined);
    sync.onSendsChanged(noteIphoneJoined);
    noteIphoneJoined();
    // Pages sent here arrived, or one was opened or dismissed: same surfaces.
    const pushSentItems = () => {
      forEachWindowRuntime((runtime) => {
        const items = knownSentItems();
        runtime.overlayView?.webContents.send('chrome:sent-updated', items);
        for (const id of runtime.tabOrder) {
          const tab = tabs.get(id);
          if (tab?.private || !tab?.url?.startsWith('blanc://newtab')) continue;
          liveContents(tab)?.send('pages:start:sent-items', items);
        }
      });
    };
    sync.onSendsChanged(pushSentItems);
    pushSentItemsHook = pushSentItems;
    // A device renamed here or on another Mac re-labels the same surfaces.
    let shownDeviceNames = settings.getDeviceNames();
    settings.onSettingsChanged((next) => {
      if (deviceNamesEqual(shownDeviceNames, next.deviceNames)) return;
      shownDeviceNames = next.deviceNames;
      pushRemoteDevices();
    });

    // Profile sync: sync-on-launch if configured, then follow local changes.
    // Failures are swallowed and surfaced only in Settings (never startup).
    sync.init();
    // Freshness pull when Blanc regains focus (tab-sync spec §6; throttled inside).
    // Focus also sets the change check's pace: every 15 s while a Blanc window
    // is focused, every minute otherwise (design 2026-11-02).
    app.on('browser-window-focus', () => { sync.setForeground(true); sync.refreshSession(); });
    app.on('browser-window-blur', () => sync.setForeground(false));
    // A full pass on wake: the five-minute pass may have slept through changes.
    powerMonitor.on('resume', () => { sync.syncNow().catch(() => {}); });
    // Best-effort final push — fire-and-forget, never blocks quit (spec §6).
    app.on('before-quit', bindWindowRuntime(primaryRuntime, () => { sync.syncNow().catch(() => {}); }));
    // A sync pull that merged in favorites from another device refreshes the
    // pill's favorite state; open internal pages still pull on their next load,
    // as with any cross-surface bookmark change.
    bookmarks.onMerged(refreshBookmarkFlags);
    // A pulled folder order changes the Favorites menu too.
    favoritesLayout.onMerged(refreshBookmarkFlags);
  };

  // Website sign-in belongs to the website. Never turn an HTTP basic/digest
  // challenge (including navigation, page resource, or proxy challenges) into
  // a separate Blanc credentials dialog.
  app.on('login', (event, _requestingWc, _details, _authInfo, callback) => {
    event.preventDefault();
    callback();
  });

  registerIpcHandlers();
  buildMenu();

  // Snapshot the previous session before the local startup tab exists. Tab
  // broadcasts are temporarily prevented from overwriting this snapshot.
  await resumePendingProfileDeletions();
  recaseSavedGroupNamesOnce();
  // Blanc Player restores nothing and never writes session.json (spec
  // 2026-11-30-blanc-player-reduced-role): its windows come from handoffs.
  const { windows, activeWindowId, readOnly } = loadWorkspace(isPlayer() ? {} : ensureSessionStore().data);
  sessionReadOnly = isPlayer() || readOnly;
  const pendingProfileIds = new Set(profileDeletions.pendingProfileDeletions());
  // Read the crash ledger once, before either recovery branch can resolve it.
  // A clean launch returns pinned tabs home; recovery keeps their last pages.
  const cleanStart = !diagnostics.sessionRecoveryPending();
  const savedWindows = windows
    .filter((saved) => !pendingProfileIds.has(saved.profileId))
    .map((saved) => {
    const prepared = applyPinnedHomes(saved, { cleanStart });
    const cleaned = filterRestoredSession(
      prepared,
      (url, _index, localFile) => isUtilityUrl(url)
        || (isForbiddenTopLevelUrl(url) && !(localFile && restorableLocalHtmlUrl(url)))
    );
    return {
      ...prepared,
      profileId: localProfiles.getLocalProfile(saved.profileId)?.id ?? DEFAULT_PROFILE_ID,
      urls: cleaned.urls,
      groupIds: cleaned.groupIds,
      pinned: cleaned.pinned,
      meta: cleaned.meta,
      localFiles: cleaned.localFiles,
      splitIds: cleaned.splitIds,
      documentPolicy: cleaned.documentPolicy,
      inheritsDocumentPolicy: cleaned.inheritsDocumentPolicy,
      activeIndex: cleaned.activeIndex,
      closedSlot: saved.closedSlot ?? 0,
      groups: (Array.isArray(saved.groups) ? saved.groups : [])
        .filter((group) => group && typeof group.id === 'string' && typeof group.name === 'string')
        .map(groupRecord),
    };
  });
  if (!savedWindows.length) {
    savedWindows.push(freshRecoveryWindow());
  }
  let restoredActiveWindowId = savedWindows.some((saved) => saved.id === activeWindowId)
    ? activeWindowId
    : savedWindows[0].id;
  const recoverySummary = summarizeRecoveryWindows(savedWindows, { newTabUrl: NEW_TAB_URL });
  const recoveryRequired = !sessionReadOnly &&
    !cleanStart &&
    recoverySummary.hasRecoverableContent;
  if (recoveryRequired) {
    sessionRecoveryState = {
      required: true,
      phase: 'pending',
      tabCount: recoverySummary.tabCount,
      windowCount: recoverySummary.windowCount,
      error: null,
    };
  } else if (!cleanStart) {
    // A single disposable blank tab has no meaningful recovery choice.
    diagnostics.resolveSessionRecovery();
  }
  // Whether a recovery choice is wanted is now settled, either way.
  sessionRecoveryState = { ...sessionRecoveryState, decided: true };
  sessionPersistenceSuspended = true;

  const blockingRequested =
    (!acceptanceTestMode || ublockTestMode) && settings.getSettings().adblockEnabled;
  const navigationGateRequested = blockingRequested || recoveryRequired;
  // Materialize every restored profile's session pair before the temporary
  // navigation gate is installed; a named workspace must never race startup
  // through an unconfigured partition.
  for (const profileId of new Set(savedWindows.map((saved) => saved.profileId))) {
    installProfileSessionPolicies(profileId);
  }
  if (navigationGateRequested) installStartupNavigationGate(profileSessionRegistry.all());

  // Normal launches create every saved window. Recovery creates one neutral
  // Personal window and does not materialize any saved web tab or profile
  // window until the user has made a durable choice.
  const orderedSavedWindows = () => [...savedWindows].sort((a, b) =>
    Number(a.id === restoredActiveWindowId) - Number(b.id === restoredActiveWindowId));
  const startupTabIds = new Map();
  const startupRuntimes = [];
  const savedStartupRuntimes = [];
  const savedByRuntime = new Map();
  const chromeReadyPromises = [];
  const createStartupRuntime = (saved, { savedWorkspace = true } = {}) => {
    const existing = windowRuntimes.all().find((runtime) => runtime.id === saved.id);
    let runtime = saved.id === PRIMARY_WINDOW_ID
      ? primaryRuntime
      : (existing ?? windowRuntimes.createRuntime({ id: saved.id, profileId: saved.profileId }));
    // Dock reopening during recovery can already have populated Personal.
    // Keep that runtime's tabs, sessions, and callbacks in their own profile;
    // restore a different saved identity into a separate native window.
    if (runtime === primaryRuntime && runtime.profileId !== saved.profileId
      && (runtime.window || runtime.tabOrder.length || runtime.closedEntries.length)) {
      runtime = windowRuntimes.createRuntime({ id: createWindowRuntimeId(), profileId: saved.profileId });
    }
    // Only an unused primary may adopt its persisted identity at startup.
    if (runtime === primaryRuntime) runtime.profileId = saved.profileId;
    createMainWindow(runtime);
    withWindowRuntime(runtime, () => {
      runtime.groups = savedWorkspace ? saved.groups : [];
      runtime.closedSlot = savedWorkspace ? clampClosedSlot(saved.closedSlot, saved.groups.length) : 0;
      runtime.closedSlotIds = runtime.groups.map((group) => group.id);
      startupTabIds.set(runtime.id, createTab(NEW_TAB_URL));
    });
    startupRuntimes.push(runtime);
    if (savedWorkspace) {
      savedStartupRuntimes.push(runtime);
      savedByRuntime.set(runtime, saved);
    }
    chromeReadyPromises.push(new Promise((resolve) => {
      const window = runtime.window;
      const chromeContents = window.webContents;
      const cleanup = () => {
        chromeContents.removeListener('did-finish-load', onChromeReady);
        window.removeListener('closed', onClosed);
      };
      const onClosed = () => {
        cleanup();
        // Settling is cancellation for a discarded window, not readiness.
        // releaseStartup rechecks runtime registration before restoring tabs.
        resolve();
      };
      const onChromeReady = bindWindowRuntime(runtime, () => {
        cleanup();
        const startupTabId = startupTabIds.get(runtime.id);
        if (startupTabId && tabs.has(startupTabId)) {
          setActiveTab(startupTabId, { focusContent: true });
        }
        resolve();
      });
      // Dock activation can recreate primary while the recovery decision is
      // still pending. Reusing that loaded window must not wait for a second
      // did-finish-load: no navigation will emit it, and recovery would hang
      // after dismissing its prompt, leaving saved tabs and OS links queued.
      if (runtime.chromeReady) onChromeReady();
      else {
        chromeContents.once('did-finish-load', onChromeReady);
        // A dismissed recovery host must not leave its readiness promise
        // pending forever if it closes before its first load completes.
        window.once('closed', onClosed);
      }
    }));
    return runtime;
  };
  if (recoveryRequired) {
    createStartupRuntime(recoveryHostWindow(), { savedWorkspace: false });
  } else {
    for (const saved of orderedSavedWindows()) createStartupRuntime(saved);
  }
  focusedRuntime = recoveryRequired
    ? startupRuntimes[0]
    : (savedStartupRuntimes.find((runtime) => savedByRuntime.get(runtime)?.id === restoredActiveWindowId)
      ?? savedStartupRuntimes.at(-1)
      ?? primaryRuntime);
  setFocusedLocalProfile(focusedRuntime.profileId);
  // Blanc Player's startup window stays hidden until a handoff claims it.
  if (!dormantPlayerRuntime()) focusedRuntime.window?.focus();

  let startupReleased = false;
  let pendingStartupRelease = null;
  let recoveryChoice = null;
  chooseSessionRecovery = async (choice) => {
    if (!sessionRecoveryState.required) {
      return { ok: false, error: 'not-pending', recovery: sessionRecoveryState };
    }
    if (!validRecoveryChoice(choice)) {
      return { ok: false, error: 'invalid-choice', recovery: sessionRecoveryState };
    }

    if (choice === 'fresh') {
      const fresh = freshRecoveryWindow();
      const written = ensureSessionStore().updateAndFlush((data) => {
        Object.assign(data, buildSaveShape([fresh], data, { activeWindowId: PRIMARY_WINDOW_ID }));
      });
      if (!written) {
        sessionRecoveryState = {
          ...sessionRecoveryState,
          error: mainI18n.t('session.error.replaceFailed'),
        };
        broadcastStartPageStatus();
        return { ok: false, error: 'write-failed', recovery: sessionRecoveryState };
      }
      savedWindows.splice(0, savedWindows.length, fresh);
      restoredActiveWindowId = PRIMARY_WINDOW_ID;
    }

    if (!diagnostics.resolveSessionRecovery()) {
      sessionRecoveryState = {
        ...sessionRecoveryState,
        error: mainI18n.t('session.error.choiceFailed'),
      };
      broadcastStartPageStatus();
      return { ok: false, error: 'write-failed', recovery: sessionRecoveryState };
    }

    recoveryChoice = choice;
    sessionRecoveryState = {
      ...sessionRecoveryState,
      required: false,
      phase: choice === 'restore' ? 'restoring' : 'fresh',
      error: null,
    };
    broadcastStartPageStatus();
    if (pendingStartupRelease) {
      const release = pendingStartupRelease;
      pendingStartupRelease = null;
      await releaseStartup(release);
    }
    return { ok: true, recovery: sessionRecoveryState };
  };

  releaseStartup = async ({ blocking, preservePreference = false } = {}) => {
    if (startupReleased) return;
    if (sessionRecoveryState.required) {
      pendingStartupRelease = { blocking, preservePreference };
      broadcastStartPageStatus();
      return;
    }
    startupReleased = true;
    if (recoveryChoice) {
      for (const saved of orderedSavedWindows()) createStartupRuntime(saved);
      focusedRuntime = savedStartupRuntimes.find((runtime) => savedByRuntime.get(runtime)?.id === restoredActiveWindowId)
        ?? savedStartupRuntimes.at(-1)
        ?? primaryRuntime;
      setFocusedLocalProfile(focusedRuntime.profileId);
    }
    await Promise.all(chromeReadyPromises);
    // A saved secondary can close before its chrome (or another window's)
    // finishes loading. Its close handler discarded the runtime and its tabs;
    // never resurrect it from the startup inventory. A dock-closed primary
    // stays registered and retains a quiet workspace for the next activation.
    const registeredRuntimes = new Set(windowRuntimes.all());
    const restorableRuntimes = savedStartupRuntimes.filter((runtime) => registeredRuntimes.has(runtime));
    focusedRuntime = restorableRuntimes.find((runtime) => savedByRuntime.get(runtime)?.id === restoredActiveWindowId)
      ?? restorableRuntimes.at(-1)
      ?? primaryRuntime;
    setFocusedLocalProfile(focusedRuntime.profileId);

    if (!blocking && !preservePreference && settings.getSettings().adblockEnabled) {
      // “Continue without blocking” is an explicit effective-state change,
      // not a shield that stays visually enabled while no engine exists.
      settings.setSettings({ adblockEnabled: false });
    }
    if (navigationGateRequested) {
      releaseStartupNavigationGate(profileSessionRegistry.all(), {
        blockerAttached: blocking,
      });
    }

    // Named Workspaces (Task 6): candidates are collected here, not applied
    // immediately, because a hand-edited or interrupted-write session.json
    // could point two restored windows at the SAME workspaceId — the de-dup
    // pass below (after every window's tabs exist) resolves that before
    // anything is actually bound.
    const workspaceCandidates = new Map(); // runtime -> workspaceId
    const restoredTargets = new Map(); // runtime -> quiet tab selected after shared replay
    for (const runtime of restorableRuntimes) {
      const saved = savedByRuntime.get(runtime);
      if (!saved) continue;
      withWindowRuntime(runtime, () => {
        // Lazy restore: every saved tab is a labelled record with no renderer.
        // Only this window's selected tab wakes.
        const restoredIds = saved.urls.map((url, index) => createTab(url, {
          groupId: saved.groupIds?.[index] ?? null,
          pinned: !!saved.pinned?.[index],
          asleep: true,
          title: saved.meta?.[index]?.title ?? '',
          favicon: saved.meta?.[index]?.favicon ?? null,
          customTitle: saved.meta?.[index]?.customTitle ?? null,
          pinnedHomeUrl: saved.meta?.[index]?.pinnedHomeUrl ?? null,
          lastViewedAt: restoredLastViewedAt(saved.meta?.[index], Date.now()),
          allowLocalFile: saved.localFiles?.[index] === true,
          managedExtension: restorableUblockTool(url),
          inheritsDocumentPolicy: documentPolicy.restoredMarker(saved, index),
        }));
        restoredIds.forEach((id,index)=>{if(tabs.get(id))tabs.get(id).sharedTabId=saved.tabIds?.[index]??null;});
        pruneEmptyGroups();
        applySavedLayout(runtime, saved, restoredIds);
        applyRestoredSplits(runtime, saved, restoredIds);
        // This window's tabs now exist, so it's safe to check whether the
        // saved binding still points at a real workspace. namedWorkspaces.get
        // resolves through the ambient activeLocalProfileId(), which
        // withWindowRuntime has already pointed at this runtime's own
        // profile (same pattern as every other per-runtime call in this
        // loop) — a workspace deleted, or owned by a profile that no longer
        // exists, while the app was closed must leave this window scratch,
        // never a dangling binding. Placed before the early return below so
        // a window whose restored tab set is empty is still considered.
        if (saved.workspaceId && namedWorkspaces.get(saved.workspaceId)) {
          workspaceCandidates.set(runtime, saved.workspaceId);
        }
        const target = restoreTargetId(restoredIds, saved.activeIndex);
        if (!target) return;
        restoredTargets.set(runtime, target);
        const startupTabId = startupTabIds.get(runtime.id);
        if (startupTabId && tabs.has(startupTabId)) closeTab(startupTabId, { selectReplacement: false });
        // Select without waking. Deferred shared navigation must materialize
        // record-only while every restored page is quiet; waking first would
        // make startup await the page's load before persistence is resumed.
        runtime.activeTabId = target;
      });
    }
    // De-duplicate: only one window may bind a given workspace id — a second
    // bound window would give autosave two writers for the same
    // workspaces.json record, exactly the conflict the single-window binding
    // exists to prevent. Prefer the previously-focused window (the one the
    // OS fronts on relaunch) and leave every other candidate for that same
    // id scratch. Array.prototype.sort is stable, so on the (already-corrupt-
    // file) case where neither tied candidate is the focused window, the one
    // earlier in savedStartupRuntimes order wins deterministically rather than at
    // random.
    const claimedWorkspaceIds = new Set();
    const candidatesByPreference = [...workspaceCandidates.keys()].sort(
      (a, b) => Number(b === focusedRuntime) - Number(a === focusedRuntime)
    );
    for (const runtime of candidatesByPreference) {
      const workspaceId = workspaceCandidates.get(runtime);
      const claim = `${runtime.profileId}:${workspaceId}`;
      if (claimedWorkspaceIds.has(claim)) continue;
      claimedWorkspaceIds.add(claim);
      runtime.workspaceId = workspaceId;
      runtime.sharedColdRestore = true;
      try { await withWindowRuntime(runtime,()=>applySharedSpaceChanges(runtime,{force:true})); }
      finally { runtime.sharedColdRestore = false; }
    }
    for (const [runtime,target] of restoredTargets) {
      if (!windowRuntimes.all().includes(runtime)) continue;
      const wakeTarget = tabs.has(target) ? target
        : (tabs.has(runtime.activeTabId) ? runtime.activeTabId : runtime.tabOrder.find(id=>tabs.has(id)));
      if (!wakeTarget) continue;
      withWindowRuntime(runtime,()=>wakeRestoredTarget(runtime,wakeTarget));
    }

    // Recovery is an ephemeral neutral host. Destroy it while persistence is
    // still suspended so neither its id nor its disposable new tab can enter
    // session.json.
    const recoveryRuntime = windowRuntimes.all().find((runtime) => runtime.id === RECOVERY_WINDOW_ID);
    if (recoveryRuntime?.window && !recoveryRuntime.window.isDestroyed()) {
      recoveryRuntime.window.destroy();
    }

    // The first menu is built before session restore, while every workspace
    // is still empty. Rebuild after the real tab set exists so dynamic
    // commands such as Glance have truthful enabled states on first launch.
    buildMenu(focusedRuntime ?? primaryRuntime);

    sessionPersistenceSuspended = false;
    broadcastWorkspacesUpdated();
    persistSession();
    sessionRecoveryState = {
      ...sessionRecoveryState,
      required: false,
      phase: 'complete',
      error: null,
    };
    broadcastStartPageStatus();
    // Blanc Player's startup window stays hidden until a handoff claims it.
    if (!dormantPlayerRuntime()) focusedRuntime.window?.focus();

    // The icon sidecar's first authoritative snapshot must be the restored
    // workspace, never the disposable startup tab above.
    startProfileSync();

    // Cold-start URL handoff waits until the blocker decision and session
    // restore are both complete.
    openExternalUrls(urlsFromArgv(process.argv.slice(1)));
    openLocalHtmlFiles(localHtmlPathsFromArgv(process.argv.slice(1)));
    if (!isPlayer()) pendingTabHandoffUrls.push(...tabImportUrlsFromArgv(process.argv.slice(1)));
    externalUrlsFlushable = true;
    if (isPlayer()) {
      if (playerPendingUrls.length) flushPlayerUrls();
      else openPlayerHome();
    }
    withWindowRuntime(focusedRuntime, flushExternalUrls);
    tabHandoffsFlushable = true;
    withWindowRuntime(focusedRuntime, flushTabHandoffs);
    maybeSendLaunchPing();
    scheduleDefaultBrowserReminder();
    maybeOpenWhatsNew().catch(() => {});
    scheduleIntelNotice();
    scheduleBlanc2InstalledNotice();

    // Patron subscription revalidation — off the critical path, after the
    // navigation gate is released and session restore is done. The model's
    // own once-per-day cadence guard makes a too-frequent call a no-op.
    setImmediate(() => {
      patron.validateIfDue().catch(() => {});
      setInterval(() => patron.validateIfDue().catch(() => {}), patron.DAY_MS);
    });
  };

  const attachAdblockToAllProfileSessions = async () => {
    adblockEngineReady = true;
    await blockingProviders.attachAll(configuredProfileSessions, id => profileSessionRegistry.forProfile(id));
  };

  if (acceptanceTestMode && !ublockTestMode) {
    adblockStartupState = { phase: 'skipped', attempt: 0, error: null };
    broadcastStartPageStatus();
    await releaseStartup({ blocking: false, preservePreference: true });
  } else if (!blockingRequested) {
    adblockStartupState = { phase: 'disabled', attempt: 0, error: null };
    broadcastStartPageStatus();
    await releaseStartup({ blocking: false, preservePreference: true });
    // Keep the engine warm so enabling the setting later in this run works,
    // but never hold browsing for a feature the user turned off.
    setupAdBlocker(privateSes, { enabled: false }).then(async () => {
      await attachAdblockToAllProfileSessions();
      blockingProviders.setEnabled(settings.getSettings().adblockEnabled);
    }).catch((err) => {
      console.warn('[adblock] background initialization failed:', err.message);
    });
  } else {
    adblockStartupController = createAdblockStartupController({
      initialize: async () => {
        if (packagedAdblockFailureTestMode === 'always') {
          throw new Error('packaged smoke: simulated blocker initialization failure');
        }
        if (packagedAdblockInitializationFailuresRemaining > 0) {
          packagedAdblockInitializationFailuresRemaining -= 1;
          throw new Error('packaged smoke: simulated first initialization failure');
        }
        await setupAdBlocker(privateSes, {
          enabled: settings.getSettings().adblockEnabled,
        });
        await attachAdblockToAllProfileSessions();
      },
      onStateChange: (state) => {
        adblockStartupState = state;
        broadcastStartPageStatus();
        blockingProviders.notify();
        if (state.phase === 'failed') {
          for (const runtime of startupRuntimes) {
            const startupTabId = startupTabIds.get(runtime.id);
            if (startupTabId && tabs.has(startupTabId)) {
              withWindowRuntime(runtime, () => setActiveTab(startupTabId, { focusContent: true }));
            }
          }
        }
      },
      onReleased: ({ blocking }) => releaseStartup({ blocking }),
    });
    // The controller converts filter failures into local UI state. This
    // catch is only for an unexpected release/restore failure and prevents
    // an unhandled ready-chain rejection.
    adblockStartupController.start().catch((err) => {
      console.error('[startup] could not release browsing:', err);
    });
  }

  setupAutoUpdater({
    t: mainI18n.t,
    // Blanc Player: Restart to Update under the front site window's Island.
    notifyReady: isPlayer() ? playerUpdateReady : null,
    showIntelNotice: () => { tellIntelMac().catch(() => {}); },
    // Blanc Player stays Blanc Player: it never becomes Blanc 2.
    createBlanc2Move: isPlayer() ? null : ({ offerUrl, onProgress, holdBlanc1, reopen, ...deps }) => createBlanc2Move({
      ...deps,
      t: mainI18n.t,
      // Not a persist: partition, so it lives in memory only.
      readOffer: createOfferReader({ url: offerUrl, getSession: () => session.fromPartition('blanc-2-offer') }),
      store: ensureBlanc2Store(),
      instruct: instructBlanc2,
      makeUpdater: (offer) => createBlanc2Updater({ offer, logger: deps.logger, onProgress, holdBlanc1, reopen }),
      translated: thisComputer().translated,
      context: () => ({
        usesUblock: settings.getSettings().adblockProvider === 'ublock-origin',
        // Electron can't say whether any passkey was saved, only that this Mac
        // could save them; the text speaks of "passkeys you saved".
        hasPasskeys: process.platform === 'darwin',
      }),
    }),
  });
  // A macOS update restart closes every window before it emits before-quit
  // (Electron's autoUpdater.quitAndInstall, which electron-updater's MacUpdater
  // calls). Start the quit first, so those closes keep their windows saved as
  // Quit does rather than each leaving the session, and no Shared Space pass
  // saves the session over them in between. If the install fails instead, the
  // app keeps running: end the quit that never came.
  if (process.platform === 'darwin' && app.isPackaged) {
    const { autoUpdater: nativeUpdater } = require('electron');
    let updateQuitPending = false;
    nativeUpdater.on('before-quit-for-update', () => { updateQuitPending = true; beginQuit(); });
    // Not before-quit: the macOS visibility gate may only pause that one.
    app.on('will-quit', () => { updateQuitPending = false; });
    nativeUpdater.on('error', () => {
      if (!updateQuitPending) return;
      updateQuitPending = false;
      isQuitting = false;
      for (const runtime of windowRuntimes.all()) {
        if (runtime.window && !runtime.window.isDestroyed()) runtime.closing = false;
        // A window the update already closed kept its tabs, as on Quit: keep
        // them saved, as a primary closed to the Dock is, until it reopens.
        else if (runtime.closing && runtime.tabOrder.length) runtime.dockClosed = true;
      }
    });
  }

  app.on('activate', () => {
    if (isQuitting) return;
    // Blanc Player: a Dock click with no window open shows the recent sites.
    if (isPlayer()) {
      if (!currentPlayerWindows().length) openPlayerHome();
      return;
    }
    const runtime = resolveExternalRuntime();
    createMainWindow(runtime, { ensureStartTab: true });
    focusedRuntime = runtime;
    setFocusedLocalProfile(runtime.profileId);
    refreshDockMenu();
    withWindowRuntime(runtime, refocusAddressBarIfWanted);
    withWindowRuntime(runtime, flushExternalUrls);
    withWindowRuntime(runtime, flushTabHandoffs);
  });
}));

app.on('window-all-closed', () => {
  // Blanc Player quits with its last window on the Mac too: it never sits
  // idle in the Dock (spec 2026-11-30-blanc-player-reduced-role).
  if (process.platform !== 'darwin' || isPlayer()) app.quit();
});
