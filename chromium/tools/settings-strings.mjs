#!/usr/bin/env node
// The strings Blanc's own controls in chrome://settings show (S1.7):
// loadTimeData names the settings pages read with $i18n{} and
// loadTimeData.getString(), generated from shipping's published catalogs
// for each selectable language, as menu-strings.mjs does for the menus.
//   node chromium/tools/settings-strings.mjs --write | --check
// Settings has its own catalog pin in blanc/settings-strings.json (owner,
// 2026-11-15, #1505). Move it to a commit on main and run --write.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {catalogs} from './menu-strings.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const header = path.join(root, 'blanc/common/settings_strings.h');
const {ref, commit, profiles, appearance, performance: performanceStrings, sync: syncStrings, themeNames, wording} = JSON.parse(fs.readFileSync(path.join(root, 'blanc/settings-strings.json'), 'utf8'));
// loadTimeData name, shipping message key.
export const STRINGS = [
  // The import's result list: shipping's own names for what came across.
  ["blancProfileImportPersonal", "tabHandoff.personalProfile"],
  ["blancProfileImportFavorites", "settings.sync.what.favorites"],
  ["blancProfileImportHistory", "footer.history"],
  ["blancProfileImportSpaces", "spaces.menuLabel"],
  ["blancProfileImportArchived", "history.view.archived"],
  ["blancProfileImportPermissions", "settings.privacy.sitePermissions.title"],
  ["blancGestureEmpty", "settings.gesture.empty"],
  ["blancGestureLabel", "settings.general.mouseGesturesEnabled.label"],
  ["blancGestureAdd", "settings.general.mouseGestureAdd"],
  ["blancGestureReset", "settings.general.mouseGestureReset"],
  ["blancGestureChooseAction", "settings.general.action"],
  ["blancGestureCancel", "settings.general.mouseGestureCancel"],
  ["blancGestureSaveFailed", "settings.gesture.saveFailed"],
  ["blancGestureLimit", "settings.gesture.limit"],
  ["blancGestureTooLong", "settings.gesture.tooLong"],
  ["blancGestureTooShort", "settings.gesture.tooShort"],
  ["blancGestureDuplicate", "settings.gesture.duplicate"],
  ["blancGestureRemove", "settings.gesture.removeLabel"],
  ["blancGestureRemoved", "settings.gesture.removed"],
  ["blancGestureReady", "settings.gesture.ready"],
  ["blancGestureSaved", "settings.gesture.saved"],
  ["blancGestureResetDone", "settings.gesture.reset"],
  ["blancGestureActionback", "settings.gesture.action.back"],
  ["blancGestureActionforward", "settings.gesture.action.forward"],
  ["blancGestureActionreload", "settings.gesture.action.reload"],
  ["blancGestureActionnewTab", "settings.gesture.action.newTab"],
  ["blancGestureActioncloseTab", "settings.gesture.action.closeTab"],
  ["blancGestureActionreopenTab", "settings.gesture.action.reopenTab"],
  ["blancGestureActionpreviousTab", "settings.gesture.action.previousTab"],
  ["blancGestureActionnextTab", "settings.gesture.action.nextTab"],
  ["blancGestureActionisland", "settings.gesture.action.island"],

  ['blancVerticalTabsTextSize', 'settings.general.verticalTabsTextSize.label'],
  ['blancVerticalTabsTextSizeHint', 'settings.general.verticalTabsTextSize.hint'],
  ['blancMiniLabel', 'settings.general.miniWindow.label'],
  ['blancMiniHint', 'settings.general.miniWindow.hint'],
  ['blancMiniUnavailable', 'settings.general.miniWindow.unavailable'],
  ['blancMiniOff', 'settings.general.miniWindow.off'],
  ['blancMiniAltCmdN', 'settings.general.miniWindow.shortcut.altCmdN'],
  ['blancMiniCtrlAltSpaceMac', 'settings.general.miniWindow.shortcut.ctrlAltSpaceMac'],
  ['blancMiniCtrlAltSpace', 'settings.general.miniWindow.shortcut.ctrlAltSpace'],
  ['blancMiniCtrlShiftSpace', 'settings.general.miniWindow.shortcut.ctrlShiftSpace'],
  ["blancLinkRouteTitle", "settings.linkRoutes.title"],
  ["blancLinkRouteHint", "settings.linkRoutes.hint"],
  ["blancLinkRouteInAppLabel", "settings.linkRoutes.inApp.label"],
  ["blancLinkRouteInAppHint", "settings.linkRoutes.inApp.hint"],
  ["blancLinkRouteFallback", "settings.linkRoutes.fallback"],
  ["blancLinkRouteAdd", "settings.linkRoutes.add"],
  ["blancLinkRouteLinksTo", "settings.linkRoutes.linksTo"],
  ["blancLinkRouteLinksContaining", "settings.linkRoutes.linksContaining"],
  ["blancLinkRouteOpenIn", "settings.linkRoutes.openIn"],
  ["blancLinkRouteDomainLabel", "settings.linkRoutes.domainLabel"],
  ["blancLinkRouteContainsLabel", "settings.linkRoutes.containsLabel"],
  ["blancLinkRouteDomainPlaceholder", "settings.linkRoutes.domainPlaceholder"],
  ["blancLinkRouteContainsPlaceholder", "settings.linkRoutes.containsPlaceholder"],
  ["blancLinkRouteProfileLabel", "settings.linkRoutes.profileLabel"],
  ["blancLinkRouteSpaceLabel", "settings.linkRoutes.spaceLabel"],
  ["blancLinkRouteAnyWindow", "settings.linkRoutes.anyWindow"],
  ["blancLinkRoutePrivate", "settings.linkRoutes.private"],
  ["blancLinkRouteProfileDeleted", "settings.linkRoutes.profileDeleted"],
  ["blancLinkRouteSpaceDeleted", "settings.linkRoutes.spaceDeleted"],
  ["blancLinkRouteProfileDeletedNote", "settings.linkRoutes.profileDeletedNote"],
  ["blancLinkRouteSpaceDeletedNote", "settings.linkRoutes.spaceDeletedNote"],
  ["blancLinkRouteDestinationSpace", "settings.linkRoutes.destinationSpace"],
  ["blancLinkRouteDestinationPrivate", "settings.linkRoutes.destinationPrivate"],
  ["blancLinkRouteSummaryDomain", "settings.linkRoutes.summaryDomain"],
  ["blancLinkRouteSummaryContains", "settings.linkRoutes.summaryContains"],
  ["blancLinkRouteSummaryNew", "settings.linkRoutes.summaryNew"],
  ["blancLinkRouteMore", "settings.linkRoutes.more"],
  ["blancLinkRouteMoveUp", "settings.linkRoutes.moveUp"],
  ["blancLinkRouteMoveDown", "settings.linkRoutes.moveDown"],
  ["blancLinkRouteMatchContains", "settings.linkRoutes.matchContains"],
  ["blancLinkRouteMatchDomain", "settings.linkRoutes.matchDomain"],
  ["blancLinkRouteDelete", "settings.linkRoutes.delete"],
  ["blancLinkRouteDeleted", "settings.linkRoutes.deleted"],
  ["blancLinkRouteMoved", "settings.linkRoutes.moved"],
  ["blancLinkRouteInvalidDomain", "settings.linkRoutes.invalidDomain"],
  ["blancLinkRouteInvalidContains", "settings.linkRoutes.invalidContains"],
  ["blancLinkRouteTooLong", "settings.linkRoutes.tooLong"],
  ["blancLinkRouteKeptHost", "settings.linkRoutes.keptHost"],
  ["blancLinkRouteLimit", "settings.linkRoutes.limit"],
  ["blancLinkRouteSaveFailed", "settings.linkRoutes.saveFailed"],
  ["blancLinkRouteLoadFailed", "settings.linkRoutes.loadFailed"],

  ['blancTabSwitchOrder', 'settings.general.tabSwitchOrder.label'],
  ['blancTabSwitchOrderHint', 'settings.general.tabSwitchOrder.hint'],
  ['blancTabSwitchOrderRecent', 'settings.general.tabSwitchOrder.recent'],
  ['blancTabSwitchOrderList', 'settings.general.tabSwitchOrder.list'],
  // The trust receipt and Diagnostics in About (N16).
  ['blancTrustFacts', 'settings.trust.factsCheckedOnThis'],
  ['blancTrustChecking', 'settings.trust.trustReceiptStatus'],
  ['blancTrustChecked', 'settings.trust.checked'],
  ['blancTrustFailed', 'settings.trust.failed'],
  ['blancTrustOn', 'settings.trust.on'],
  ['blancTrustOff', 'settings.trust.off'],
  ['blancTrustDnsAuto', 'settings.trust.dnsAuto'],
  ['blancTrustDnsCustom', 'settings.trust.dnsCustom'],
  ['blancTrustSignatureVerified', 'settings.trust.signature.verified'],
  ['blancTrustSignatureMismatch', 'settings.trust.signature.mismatch'],
  ['blancTrustSignatureUnknownPublisher', 'settings.trust.signature.unknownPublisher'],
  ['blancTrustSignatureUnavailable', 'settings.trust.signature.unavailable'],
  ['blancTrustSignatureDevelopment', 'settings.trust.signature.development'],
  ['blancTrustSignatureManifestBacked', 'settings.trust.signature.manifestBacked'],
  ['blancTrustSignatureUnknown', 'settings.trust.signature.unknown'],
  ['blancTrustFactBuild', 'settings.trust.fact.build'],
  ['blancTrustFactRuntime', 'settings.trust.fact.runtime'],
  ['blancTrustFactPlatform', 'settings.trust.fact.platform'],
  ['blancTrustFactPublisher', 'settings.trust.fact.publisher'],
  ['blancTrustFactBlockerDigest', 'settings.trust.fact.blockerDigest'],
  ['blancTrustFactSync', 'settings.trust.fact.sync'],
  ['blancTrustFactOpenTabs', 'settings.trust.fact.openTabs'],
  ['blancTrustFactUsage', 'settings.trust.fact.usage'],
  ['blancTrustFactSuggestions', 'settings.trust.fact.suggestions'],
  ['blancTrustFactSecureDns', 'settings.trust.fact.secureDns'],
  ['blancTrustFactCrashLedger', 'settings.trust.fact.crashLedger'],
  ['blancTrustBuildPackaged', 'settings.trust.buildPackaged'],
  ['blancTrustBuildDevelopment', 'settings.trust.buildDevelopment'],
  ['blancTrustSyncScope', 'settings.trust.syncScope'],
  ['blancTrustCrashLedger', 'settings.trust.crashLedger'],
  ['blancDiagnosticsHint', 'settings.diagnostics.blancKeepsALocal'],
  ['blancDiagnosticsChecking', 'settings.diagnostics.diagnosticsSummary'],
  ['blancDiagnosticsExport', 'settings.diagnostics.diagnosticsExport'],
  ['blancDiagnosticsClear', 'settings.diagnostics.diagnosticsClear'],
  ['blancDiagnosticsNone', 'settings.diagnostics.none'],
  ['blancDiagnosticsCount', 'settings.diagnostics.count'],
  ['blancDiagnosticsSaved', 'settings.diagnostics.saved'],
  ['blancDiagnosticsSaveFailed', 'settings.diagnostics.saveFailed'],
  ['blancDiagnosticsClearConfirm', 'settings.diagnostics.clearConfirm'],
  ['blancDiagnosticsCleared', 'settings.diagnostics.cleared'],
  ['blancDiagnosticsClearFailed', 'settings.diagnostics.clearFailed'],
  ['blancDiagnosticsReadFailed', 'settings.diagnostics.readFailed'],
  ['blancTabArchive', 'settings.general.tabArchive.label'],
  ['blancTabArchiveHint', 'settings.general.tabArchive.hint'],
  ['blancTabArchiveOff', 'settings.general.tabArchive.off'],
  ['blancTabArchive12h', 'settings.general.tabArchive.12h'],
  ['blancTabArchive1d', 'settings.general.tabArchive.1d'],
  ['blancTabArchive7d', 'settings.general.tabArchive.7d'],
  ['blancTabArchive30d', 'settings.general.tabArchive.30d'],

  ['blancIslandHoverOpen', 'settings.general.islandHoverOpen.label'],
  ['blancIslandHoverOpenHint', 'settings.general.islandHoverOpen.hint'],
  ['blancIslandAutoHide', 'settings.general.islandAutoHide.label'],
  ['blancIslandAutoHideHint', 'settings.general.islandAutoHide.hint'],
  ['blancIslandAutoHideStyle', 'settings.general.islandAutoHideStyle.label'],
  ['blancIslandAutoHideStyleHint', 'settings.general.islandAutoHideStyle.hint'],
  ['blancIslandAutoHideStyleFloat', 'settings.general.islandAutoHideStyle.float'],
  ['blancIslandAutoHideStylePush', 'settings.general.islandAutoHideStyle.push'],
  ['blancIslandSize', 'settings.general.islandSize.label'],
  ['blancIslandSizeHint', 'settings.general.islandSize.hint'],
  ['blancIslandSizeDefault', 'settings.general.islandSize.default'],
  ['blancIslandSizeLarge', 'settings.general.islandSize.large'],
  ['blancIslandSizeExtraLarge', 'settings.general.islandSize.extraLarge'],
  ['blancIslandSiteColors', 'settings.general.islandSiteColors.label'],
  ['blancIslandSiteColorsHint', 'settings.general.islandSiteColors.hint'],
  ['blancReuseNewTab', 'settings.general.reuseNewTab.label'],
  ['blancReuseNewTabHint', 'settings.general.reuseNewTab.hint'],
  ['blancProfiles', 'settings.profiles.title'],
  ['blancPatron', 'settings.patron.title'],
  ['blancPatronCheckout', 'settings.patron.patronCheckout'],
  ['blancOpenLinkInSpace', 'contextMenu.openLinkInSpace'],
  ['blancLinkNewSpace', 'tabMenu.newSpace'],
  ['blancOpenLinkInGlance', 'contextMenu.openLinkInGlance'],
  ['blancSiteZoomHint', 'settings.general.siteZoom.hint'],
  ['blancWelcomeTour', 'settings.general.showWelcomeTour.label'],
  ['blancWelcomeTourHint', 'settings.general.showWelcomeTour.hint'],
  ['blancUsagePing', 'settings.privacy.usagePing.label'],
  ['blancUsagePingHint', 'settings.privacy.usagePing.hint'],
  ['blancResetInstallId', 'settings.privacy.resetInstallId'],
  ['blancResetInstallIdDone', 'settings.privacy.resetInstallId.done'],
  ['blancResetInstallIdFailed', 'settings.privacy.resetInstallId.failed'],
  ['blancAppIcon', 'settings.general.appIconSetting.label'],
  ['blancAppIconHint', 'settings.general.appIconSetting.hint'],
  ['blancImportBar', 'import.folder.bookmarksBar'],
  ['blancImportOther', 'import.folder.other'],
  ['blancImportMobile', 'import.folder.mobile'],
  ['blancImportPermission', 'import.permissionGuidance'],
  ['blancSurfaceStyle', 'settings.general.surfaceStyle.label'],
  ['blancSurfaceStyleHint', 'settings.general.surfaceStyle.hint'],
  ['blancSurfaceStyleSunrise', 'settings.general.surfaceStyle.sunrise'],
  ['blancSurfaceStyleNeutral', 'settings.general.surfaceStyle.neutral'],
  ['blancSearchPriorityResults', 'settings.general.searchPriorityResults.label'],
  ['blancSearchPriorityResultsHint', 'settings.general.searchPriorityResults.hint'],
  ['blancSearchSuggestions', 'settings.general.searchSuggestions.label'],
  ['blancSearchSuggestionsHint', 'settings.general.searchSuggestions.hint'],
  ['blancBangs', 'settings.general.bangs.label'],
  ['blancBangsHint', 'settings.general.bangs.hint'],
  ['blancBlocking', 'settings.privacy.adblockEnabled.label'],
  ['blancBlockingHint', 'settings.privacy.adblockEnabled.hint'],
  // Lists and the language, through the native handler.
  ['blancCustomBangs', 'settings.general.customBangs.label'],
  ['blancCustomBangsHint', 'settings.general.customBangs.hint'],
  ['blancCustomBangsCode', 'settings.general.customBangs.code'],
  ['blancCustomBangsName', 'settings.general.customBangs.name'],
  ['blancCustomBangsAddress', 'settings.general.customBangs.address'],
  ['blancCustomBangsAdd', 'settings.general.customBangs.add'],
  ['blancCustomBangsEmpty', 'settings.general.customBangs.empty'],
  ['blancCustomBangsReplaces', 'settings.general.customBangs.replaces'],
  ['blancCustomBangsDuplicate', 'settings.general.customBangs.duplicate'],
  ['blancCustomBangsError', 'settings.general.customBangsError'],
  ['blancCustomBangsRemove', 'settings.general.customBangs.remove'],
  ['blancBlockingStatusReady', 'settings.blockingStatus.ready'],
  ['blancBlockingStatusInitializing', 'settings.blockingStatus.initializing'],
  ['blancBlockingStatusDisabled', 'settings.blockingStatus.disabled'],
  ['blancBlockingStatusFailed', 'settings.blockingStatus.failed'],
  ['blancCallAudio', 'settings.privacy.webrtcAudioBuffer.label'],
  ['blancCallAudioHint', 'settings.privacy.webrtcAudioBuffer.hint'],
  ['blancCallAudioAutomatic', 'settings.privacy.webrtcAudioBuffer.automatic'],
  ['blancCallAudioStable', 'settings.privacy.webrtcAudioBuffer.stable'],
  ['blancCallAudioResilient', 'settings.privacy.webrtcAudioBuffer.resilient'],
  ['blancExceptions', 'settings.privacy.sitesListedHereLoad'],
  ['blancExceptionsAdd', 'settings.privacy.exceptionAdd'],
  ['blancExceptionsEmpty', 'settings.privacy.exceptionList.empty'],
  ['blancExceptionsRemove', 'settings.siteList.remove'],
  ['blancLanguage', 'settings.language.label'],
  ['blancLanguageHint', 'settings.language.hint'],
  ['blancLanguageSystem', 'settings.language.system'],
  ['blancLanguageRelaunch', 'settings.language.relaunch'],
  // About's update row in Blanc for macOS (the release channel).
  ['blancUpdatesCheck', 'menu.checkForUpdates'],
  // The Sync page (Settings → Sync). Shipping's own words wherever it has them;
  // the rest are the "sync" strings in blanc/settings-strings.json. A name
  // ending in Mac is the Mac's wording of the name before it.
  ['blancSyncTitle', 'settings.sync.title'],
  ['blancSyncOffTitle', 'settings.sync.syncSetupTitle'],
  ['blancSyncTurnOn', 'settings.sync.off.turnOn'],
  ['blancSyncAddCode', 'settings.sync.off.addWithCode'],
  ['blancSyncOtherWays', 'settings.sync.off.otherWays'],
  ['blancSyncUsePassphrase', 'settings.sync.off.usePassphrase'],
  ['blancSyncStartWithPassphrase', 'settings.sync.off.startWithPassphrase'],
  ['blancSyncStartOnlyFirstDevice', 'settings.sync.startOnlyFirstDevice'],
  ['blancSyncStartIntro', 'settings.sync.syncSetupIntro'],
  ['blancSyncCodeTitle', 'settings.sync.setup.codeTitle'],
  ['blancSyncCodeHint', 'settings.sync.setup.codeHint'],
  ['blancSyncUsePassphraseInstead', 'settings.sync.setup.usePassphrase'],
  ['blancSyncConnect', 'settings.sync.setup.connect'],
  ['blancSyncBack', 'settings.sync.syncBack'],
  ['blancSyncName', 'settings.sync.syncName'],
  ['blancSyncPassphrase', 'settings.sync.enterPassphrase'],
  ['blancSyncJoinIntro', 'settings.sync.setup.joinIntro'],
  ['blancSyncHandleHint', 'settings.sync.setup.joinHandleHint'],
  ['blancSyncPassphraseHint', 'settings.sync.setup.joinPassphraseHint'],
  ['blancSyncNotFound', 'settings.sync.nothingWasFoundUnder'],
  ['blancSyncNow', 'settings.sync.syncNow'],
  ['blancSyncDisable', 'settings.sync.syncDisable'],
  // Moving this computer to another sync (More options).
  ['blancSyncSwitchOpen', 'settings.sync.switch.open'],
  ['blancSyncSwitchHint', 'settings.sync.switch.hint'],
  ['blancSyncSwitchEnterCode', 'settings.sync.switch.enterCode'],
  ['blancSyncSwitchTitle', 'settings.sync.switch.title'],
  ['blancSyncSwitchBody', 'settings.sync.switch.body'],
  ['blancSyncTurnOffTitle', 'settings.sync.turnOff.title'],
  ['blancSyncTurnOffHint', 'settings.sync.turnOff.hint'],
  ['blancSyncWipe', 'settings.sync.syncWipe'],
  ['blancSyncChecking', 'settings.sync.checking'],
  ['blancSyncCheckFailed', 'settings.sync.checkFailed'],
  ['blancSyncSyncing', 'settings.sync.syncing'],
  ['blancSyncNotSynced', 'settings.sync.notSynced'],
  ['blancSyncLastSynced', 'settings.sync.lastSynced'],
  ['blancSyncDefaultName', 'settings.sync.defaultName'],
  ['blancSyncContinue', 'settings.sync.sheet.continue'],
  ['blancSyncNotNow', 'settings.sync.recoveryPrompt.notNow'],
  ['blancSyncTryAgain', 'settings.sync.tryAgain'],
  ['blancSyncConnectedTo', 'settings.sync.connectedTo'],
  ['blancSyncLastError', 'settings.sync.lastError'],
  ['blancSyncOff', 'sync.error.off'],
  ['blancSyncWhatTitle', 'settings.sync.what.title'],
  ['blancSyncWhatFavorites', 'settings.sync.what.favorites'],
  ['blancSyncWhatSettings', 'settings.sync.what.settings'],
  ['blancSyncWhatAlways', 'settings.sync.what.always'],
  ['blancSyncWhatTabs', 'settings.sync.what.tabs'],
  ['blancSyncWhatTabsHint', 'settings.sync.what.tabsHint'],
  ['blancSyncDevicesTitle', 'settings.sync.devices.title'],
  ['blancSyncDevicesAdd', 'settings.sync.addAnotherDevice'],
  ['blancSyncThisDevice', 'settings.sync.devices.thisDevice'],
  ['blancSyncDeviceName', 'settings.sync.deviceName'],
  ['blancSyncDeviceNameHint', 'settings.sync.deviceNameHint'],
  ['blancSyncMoreTitle', 'settings.sync.more.title'],
  ['blancSyncRecoveryTitle', 'settings.sync.recoveryPrompt.title'],
  ['blancSyncRecoveryBody', 'settings.sync.recoveryPrompt.body'],
  ['blancSyncRecoveryCopy', 'settings.sync.recoveryPrompt.copy'],
  ['blancSyncRecoveryRowTitle', 'settings.sync.recovery.title'],
  ['blancSyncRecoveryRowHint', 'settings.sync.recovery.hint'],
  ['blancSyncRecoveryRowCopy', 'settings.sync.recovery.copyShort'],
  ['blancSyncRecoveryDialogTitle', 'settings.sync.recovery.dialogMessage'],
  ['blancSyncRecoveryDialogDetail', 'settings.sync.recovery.dialogDetail'],
  ['blancSyncRecoveryDialogCopy', 'settings.sync.recovery.dialogCopy'],
  ['blancSyncRecoveryDialogCancel', 'settings.sync.recovery.cancel'],
  ['blancSyncRecoveryCopied', 'settings.sync.recovery.copied'],
  // The pairing sheet.
  ['blancSyncConnectIphone', 'settings.sync.connectIphone'],
  ['blancSyncAddAnotherDevice', 'settings.sync.addAnotherDevice'],
  ['blancSyncPairingTurnsOnHere', 'settings.sync.sheet.startBodyGeneric'],
  ['blancSyncPairingTurnsOnHereMac', 'settings.sync.sheet.startBody'],
  ['blancSyncPairingAddThisFirst', 'settings.sync.sheet.addThisFirstGeneric'],
  ['blancSyncPairingAddThisFirstMac', 'settings.sync.sheet.addThisFirst'],
  ['blancSyncNotReady', 'settings.sync.sheet.notReady'],
  ['blancSyncMakingCode', 'settings.sync.sheet.makingCode'],
  ['blancSyncScanIphone', 'settings.sync.sheet.scanIphone'],
  ['blancSyncOrType', 'settings.sync.sheet.orType'],
  ['blancSyncExpiresIn', 'settings.sync.pairing.expiresIn'],
  ['blancSyncPairExpired', 'settings.sync.pairing.expired'],
  ['blancSyncJoined', 'settings.sync.sheet.joined'],
  ['blancSyncYourIphone', 'settings.sync.sheet.yourIphone'],
  ['blancSyncYourDevice', 'settings.sync.sheet.yourDevice'],
  ['blancSyncDone', 'settings.sync.sheet.done'],
  ['blancSyncCancel', 'settings.sync.pairing.cancel'],
  // Choose Spaces to sync.
  ['blancSyncSpacesTitle', 'sharedSpaces.title'],
  ['blancSyncSpacesChecking', 'sharedSpaces.checking'],
  ['blancSyncSpacesAccountLine', 'sharedSpaces.accountLine'],
  ['blancSyncSpacesTabs', 'sharedSpaces.tabs'],
  ['blancSyncSpacesShared', 'sharedSpaces.shared'],
  ['blancSyncSpacesShare', 'sharedSpaces.share'],
  ['blancSyncSpacesConfirm', 'sharedSpaces.confirm'],
  ['blancSyncSpacesUnavailable', 'sharedSpaces.unavailable'],
  ['blancSyncSpacesUploading', 'sharedSpaces.uploading'],
  ['blancSyncSpacesListUpdated', 'sharedSpaces.listUpdated'],
  // What the runner's refusals say.
  ['blancSyncPairInvalid', 'sync.error.pairInvalid'],
  ['blancSyncPairNotFound', 'sync.error.pairNotFound'],
  ['blancSyncPairUnavailable', 'sync.error.pairUnavailable'],
  ['blancSyncOffline', 'sync.error.offline'],
  ['blancSyncRateLimited', 'sync.error.rateLimited'],
  ['blancSyncBadPassphrase', 'sync.error.badPassphrase'],
  ['blancSyncNameTooShort', 'sync.error.nameTooShort'],
  ['blancSyncWeakPassphrase', 'sync.error.weakPassphrase'],
  ['blancSyncKeyProtect', 'sync.error.keyProtect'],
  ['blancSyncCredentialsSave', 'sync.error.credentialsSave'],
  ['blancSyncLocalKeyUnlock', 'sync.error.localKeyUnlock'],
  ['blancSyncServer', 'sync.error.server'],
  ['blancSyncErasurePending', 'sync.error.erasurePending'],
];

// Strings shipping has no words for (blanc/fork-strings.json), each in every
// selectable language: loadTimeData name, fork message key.
export const FORK_STRINGS = [
  ['blancVideoDecoding', 'settings.videoDecoding.label'],
  ['blancVideoDecodingHint', 'settings.videoDecoding.hint'],
  ['blancProfileImportTitle', 'settings.profileImport.title'],
  ['blancProfileImportHint', 'settings.profileImport.hint'],
  ['blancProfileImportStart', 'settings.profileImport.start'],
  ['blancProfileImportDecline', 'settings.profileImport.decline'],
  ['blancProfileImportRetry', 'settings.profileImport.retry'],
  ['blancProfileImportWorking', 'settings.profileImport.working'],
  ['blancProfileImportDone', 'settings.profileImport.done'],
  ['blancProfileImportDoneRestart', 'settings.profileImport.doneRestart'],
  ['blancProfileImportDoneSyncOff', 'settings.profileImport.doneSyncOff'],
  ['blancProfileImportAlready', 'settings.profileImport.already'],
  ['blancProfileImportNoSource', 'settings.profileImport.noSource'],
  ['blancProfileImportRunning', 'settings.profileImport.running'],
  ['blancProfileImportOld', 'settings.profileImport.old'],
  ['blancProfileImportPartial', 'settings.profileImport.partial'],
  ['blancProfileImportFailed', 'settings.profileImport.failed'],
  ['blancProfileImportPins', 'settings.profileImport.pins'],
  ['blancProfileImportNotRead', 'settings.profileImport.notRead'],
  ['blancProfileImportLeftBehind', 'settings.profileImport.leftBehind'],
  ['blancProfileImportSignInsFailed', 'settings.profileImport.signInsFailed'],
  ['blancProfileImportCookies', 'settings.profileImport.cookies'],
  ['blancProfileImportDownloads', 'settings.profileImport.downloads'],
  ['blancProfileImportSyncFailed', 'settings.profileImport.syncFailed'],
  ['blancUpdatesHint', 'settings.updates.hint'],
  ['blancUpdatesChecking', 'settings.updates.checking'],
  ['blancUpdatesWithdrawn', 'settings.updates.withdrawn'],
  // Shipping's words since bnfy/blanc#1792 (#1734 part 3), after this pin.
  ['blancMiniLinks', 'settings.general.miniWindowLinks.label'],
  ['blancMiniLinksHint', 'settings.general.miniWindowLinks.hint'],
  // Sites that open in Blanc Player (the protected-video notice's Always).
  ['blancPlayerSitesTitle', 'settings.playerSites.title'],
  ['blancPlayerSitesRemove', 'settings.playerSites.remove'],
  // How many tab icons the closed Island shows (fork only).
  ['blancIslandTabIndicators', 'settings.islandTabIndicators.label'],
  ['blancIslandTabIndicatorsHint', 'settings.islandTabIndicators.hint'],
  ['blancIslandTabIndicatorsOff', 'settings.islandTabIndicators.off'],
  // Whether the closed Island grows as the pointer approaches (fork only).
  ['blancIslandApproachSwell', 'settings.islandApproachSwell.label'],
  ['blancIslandApproachSwellHint', 'settings.islandApproachSwell.hint'],
  // Mouse gestures: named in words, and editable from the keyboard.
  ['blancGestureHint', 'settings.gesture.hint'],
  ['blancGestureHintMac', 'settings.gesture.hintMac'],
  ['blancGestureEdit', 'settings.gesture.edit'],
  ['blancGestureDirL', 'settings.gesture.left'],
  ['blancGestureDirR', 'settings.gesture.right'],
  ['blancGestureDirU', 'settings.gesture.up'],
  ['blancGestureDirD', 'settings.gesture.down'],
  ['blancGestureThen', 'settings.gesture.then'],
  ['blancGesturePadLabel', 'settings.gesture.padLabel'],
  ['blancGesturePadPrompt', 'settings.gesture.padPrompt'],
  ['blancGestureDrawHint', 'settings.gesture.padHint'],
  ['blancGestureSave', 'settings.gesture.save'],
];
// Settings-only labels stay out of the Island and mobile catalogs. Like
// Sunrise, the palette names are product names in every language.
const localized = {...profiles, ...appearance, ...performanceStrings, ...syncStrings};
const SETTINGS_ONLY = [...Object.keys(localized), ...Object.keys(themeNames)];
const ALL = [...STRINGS, ...FORK_STRINGS, ...SETTINGS_ONLY.map(name => [name])];
export function withForkStrings(rows) {
  const own = JSON.parse(fs.readFileSync(path.join(root, 'blanc/fork-strings.json'), 'utf8'));
  return rows.map(({code, values}) => ({code, values: [...values, ...FORK_STRINGS.map(([, key]) => {
    const value = own[key]?.[code];
    if (typeof value !== 'string' || !value) throw Error(`${code}: missing fork string ${key}`);
    return value;
  }), ...SETTINGS_ONLY.map(name => {
    const value = themeNames[name] ?? localized[name]?.[code];
    if (typeof value !== 'string' || !value.trim()) throw Error(`${code}: missing Settings string ${name}`);
    return value;
  })]}));
}
// The fork's own corrections to a published translation, each with the text it
// corrects, so a catalog that has since changed stops the build instead.
export function withWording(rows, names, fixes) {
  for (const code of Object.keys(fixes)) if (!rows.some(row => row.code === code)) throw Error(`no language ${code}`);
  return rows.map(({code, values}) => {
    const next = [...values];
    for (const [name, {from, to}] of Object.entries(fixes[code] ?? {})) {
      const at = names.indexOf(name);
      if (at < 0) throw Error(`${code}: no string ${name}`);
      if (next[at] !== from) throw Error(`${code}: ${name} no longer reads "${from}"; review its wording in settings-strings.json`);
      next[at] = to;
    }
    return {code, values: next};
  });
}
export function generate(rows = withWording(withForkStrings(catalogs(STRINGS, ref)), ALL.map(([name]) => name), wording)) {
  const id = code => code.replace('-', '_');
  const fallback = rows.filter(({code}) => code !== 'en').map(({code}) =>
    `  if (primary == "${code.split('-')[0]}") return kStrings_${id(code)};`).join('\n');
  return `// Generated by chromium/tools/settings-strings.mjs from shipping ${ref}
// (${commit}); do not edit.
#ifndef BLANC_COMMON_SETTINGS_STRINGS_H_
#define BLANC_COMMON_SETTINGS_STRINGS_H_

#include <array>
#include <span>
#include <string>
#include <string_view>

namespace blanc::settings {

struct String {
  std::string_view name;
  std::u16string_view value;
};
${rows.map(({code, values}) => `inline constexpr std::array<String, ${ALL.length}> kStrings_${id(code)} = {{
${ALL.map(([name], i) => `    {"${name}", u${JSON.stringify(values[i])}},`).join('\n')}
}};`).join('\n')}

// Chromium's application locale chooses, as for the settings page around
// these strings; a region falls back to its language and anything else to
// English, as shipping's resolveLocale does.
inline std::span<const String> ForLocale(std::string locale) {
  for (char& c : locale) c = c == '_' ? '-' : (c >= 'A' && c <= 'Z') ? static_cast<char>(c + 32) : c;
  const std::string primary = locale.substr(0, locale.find('-'));
${fallback}
  return kStrings_en;
}

// Native profile UI uses the same localized strings as Settings.
${Object.keys(profiles).map(name => `inline std::u16string_view ${name.slice('blanc'.length)}(const std::string& locale) {
  return ForLocale(locale)[${ALL.findIndex(([key]) => key === name)}].value;
}`).join('\n\n')}

}  // namespace blanc::settings

#endif  // BLANC_COMMON_SETTINGS_STRINGS_H_
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = generate();
  if (process.argv.includes('--write')) {
    fs.writeFileSync(header, text);
    console.log(`Wrote ${path.relative(root, header)} from ${ref}`);
  } else if (process.argv.includes('--check')) {
    if (!fs.existsSync(header) || fs.readFileSync(header, 'utf8') !== text)
      throw Error(`${path.relative(root, header)} differs from ${ref}; run --write`);
    console.log(`Settings strings match ${ref}`);
  } else {
    throw Error('Usage: settings-strings.mjs --write | --check');
  }
}
