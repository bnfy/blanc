// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/browser/mac/beta_updater.h"
#include "blanc/browser/mac/beta_update_policy.h"
#include "blanc/browser/mac/stable_update_policy.h"
#import <Sparkle/SPUStandardUpdaterController.h>
#import <Sparkle/SPUUpdater.h>
#import <Sparkle/SPUUpdaterDelegate.h>
#import <Sparkle/SUAppcast.h>
#import <Sparkle/SUAppcastItem.h>
#include <unistd.h>
#include <cstdint>
#include "base/check.h"
#include "blanc/buildflags.h"
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
#include "base/strings/string_number_conversions.h"
#include "base/strings/sys_string_conversions.h"
#include "blanc/common/menu_strings.h"
#endif

// Blanc Beta and Blanc share this updater. Each channel compiles in its own
// identity, feed and policy, and nothing at run time can choose another.
namespace {
#if BUILDFLAG(BLANC_BETA_CHANNEL)
namespace policy = blanc::beta;
NSString* const kBundleID = @"me.bnfy.blanc.beta";
NSString* const kDataFolder = @"Blanc Beta";
NSString* const kRefused = @"This update does not match Blanc Beta's update policy.";
bool ValidVersion(std::string_view text) { return blanc::beta::UpdateVersion(text); }
#else
namespace policy = blanc::stable;
NSString* const kBundleID = @"me.bnfy.bowser";
NSString* const kDataFolder = @"Blanc Browser";
NSString* const kRefused = @"This update does not match Blanc's update policy.";
// Kept in the app's own defaults. The seed is random and never leaves the Mac.
NSString* const kRolloutSeed = @"BlancUpdateRolloutSeed";
NSString* const kWithdrawnBuild = @"BlancWithdrawnBuild";
bool ValidVersion(std::string_view text) { return blanc::stable::ReleaseVersion(text); }
#endif
NSString* Feed() {
#if !BUILDFLAG(BLANC_BETA_CHANNEL) && BUILDFLAG(BLANC_BETA_LOCAL_QUALIFICATION)
  return @"http://127.0.0.1:49262/mac/arm64.xml";
#elif !BUILDFLAG(BLANC_BETA_CHANNEL)
  return @"https://blanc.day/updates/mac/arm64.xml";
#elif BUILDFLAG(BLANC_BETA_LOCAL_QUALIFICATION)
  return @"http://127.0.0.1:49262/arm64.xml";
#elif defined(__arm64__)
  return @"https://blanc.day/updates/chromium-beta/arm64.xml";
#else
  return @"https://blanc.day/updates/chromium-beta/x64.xml";
#endif
}
NSString* Arch() {
#if defined(__arm64__)
  return @"arm64";
#else
  return @"x64";
#endif
}
std::string Text(NSString* text) {
  return [text isKindOfClass:NSString.class] ? (text.UTF8String ?: "") : "";
}
BOOL Refuse(NSError** error) {
  if (error) *error = [NSError errorWithDomain:[kBundleID stringByAppendingString:@".updater"] code:1
      userInfo:@{NSLocalizedDescriptionKey:kRefused}];
  return NO;
}
NSString* CurrentBuild() {
  return [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleVersion"];
}
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
// Blanc's own elements of a feed item, which Sparkle passes on as text.
std::string Own(SUAppcastItem* item, NSString* name) {
  return Text(item.propertiesDictionary[name]);
}
int RolloutBucket(int build) {
  NSUserDefaults* defaults = NSUserDefaults.standardUserDefaults;
  NSString* saved = [defaults stringForKey:kRolloutSeed];
  uint64_t seed = 0;
  if (!base::StringToUint64(Text(saved), &seed)) seed = 0;
  while (!seed) {
    arc4random_buf(&seed, sizeof(seed));
    if (seed) [defaults setObject:[NSString stringWithFormat:@"%llu", seed] forKey:kRolloutSeed];
  }
  return blanc::stable::Bucket(seed, build);
}
#endif
}
@interface BlancBetaUpdater () <SPUUpdaterDelegate>
@property(nonatomic, strong) SPUStandardUpdaterController* controller;
@property(nonatomic) BOOL stopping;
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
@property(nonatomic) BOOL asked;
@property(nonatomic, strong) SUAppcastItem* ready;
@property(nonatomic, copy) void (^restart)(void);
- (void)offerRestart;
#endif
@end
static __weak BlancBetaUpdater* g_beta_updater;

@implementation BlancBetaUpdater
@synthesize controller = _controller;
@synthesize stopping = _stopping;
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
@synthesize asked = _asked;
@synthesize ready = _ready;
@synthesize restart = _restart;
#endif
- (void)start {
  CHECK(NSThread.isMainThread);
  if (self.controller || self.stopping || geteuid() == 0 || getuid() == 0) return;
  NSBundle* app = NSBundle.mainBundle;
  NSString* key = [app objectForInfoDictionaryKey:@"SUPublicEDKey"];
  NSData* decoded = [key isKindOfClass:NSString.class]
      ? [[NSData alloc] initWithBase64EncodedString:key options:0] : nil;
  if ([[app objectForInfoDictionaryKey:@"BlancLocalQualification"] boolValue] !=
          BUILDFLAG(BLANC_BETA_LOCAL_QUALIFICATION)) return;
  if (![app.bundleIdentifier isEqualToString:kBundleID] ||
      ![[app objectForInfoDictionaryKey:@"CrProductDirName"] isEqualToString:kDataFolder] ||
      ![[app objectForInfoDictionaryKey:@"SUFeedURL"] isEqualToString:Feed()] ||
      ![[app objectForInfoDictionaryKey:@"SUVerifyUpdateBeforeExtraction"] boolValue] ||
      !ValidVersion(Text([app objectForInfoDictionaryKey:@"CFBundleShortVersionString"])) ||
      !policy::UpdateBuild(Text([app objectForInfoDictionaryKey:@"CFBundleVersion"])) || decoded.length != 32 ||
      ![[decoded base64EncodedStringWithOptions:0] isEqualToString:key] ||
      ![[[NSBundle bundleForClass:SPUUpdater.class] objectForInfoDictionaryKey:@"CFBundleShortVersionString"] isEqualToString:@"2.10.1"])
    return;
  self.controller = [[SPUStandardUpdaterController alloc] initWithStartingUpdater:NO
      updaterDelegate:self userDriverDelegate:nil];
  g_beta_updater = self;
  // No menu item of its own: the app menu's one Check for Updates… (under
  // About, app_menus_mac.mm, tag 65042) reaches this controller through
  // CheckForUpdatesFromMenu. A second item here showed it twice (beta.7–10).
  [self.controller startUpdater];
}
- (NSString*)feedURLStringForUpdater:(SPUUpdater*)updater { return Feed(); }
- (BOOL)updater:(SPUUpdater*)updater mayPerformUpdateCheck:(SPUUpdateCheck)check
         error:(NSError* __autoreleasing*)error {
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
  self.asked = check == SPUUpdateCheckUpdates;
#endif
  return !self.stopping && geteuid() != 0 && getuid() != 0 ? YES : Refuse(error);
}
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
// Before Sparkle drops the items this Mac wouldn't install, so a withdrawn
// build learns of it even when there is nothing yet to replace it.
- (void)updater:(SPUUpdater*)updater didFinishLoadingAppcast:(SUAppcast*)appcast {
  BOOL withdrawn = NO;
  for (SUAppcastItem* item in appcast.items)
    withdrawn |= blanc::stable::ListsBuild(Own(item, @"blanc:withdrawnBuilds"), Text(CurrentBuild()));
  NSUserDefaults* defaults = NSUserDefaults.standardUserDefaults;
  if (withdrawn) [defaults setObject:CurrentBuild() forKey:kWithdrawnBuild];
  else [defaults removeObjectForKey:kWithdrawnBuild];
}
- (SUAppcastItem*)bestValidUpdateInAppcast:(SUAppcast*)appcast forUpdater:(SPUUpdater*)updater {
  SUAppcastItem* item = appcast.items.count == 1 ? appcast.items.firstObject : nil;
  const int build = blanc::stable::UpdateBuild(Text(item.versionString));
  const bool withdrawn =
      blanc::stable::ListsBuild(Own(item, @"blanc:withdrawnBuilds"), Text(CurrentBuild()));
  return build && blanc::stable::Offered(blanc::stable::Rollout(Own(item, @"blanc:rollout")),
                                         RolloutBucket(build), self.asked, withdrawn)
      ? item : SUAppcastItem.emptyAppcastItem;
}
// Sparkle has downloaded and checked the update, and installs it when Blanc
// quits. As Electron Blanc does, offer to restart now, once for each update.
- (BOOL)updater:(SPUUpdater*)updater willInstallUpdateOnQuit:(SUAppcastItem*)item
    immediateInstallationBlock:(void (^)(void))restart {
  const BOOL offered = [self.ready.versionString isEqualToString:item.versionString];
  self.ready = item;
  self.restart = restart;
  if (!offered) [self offerRestart];
  return YES;
}
- (void)offerRestart {
  NSWindow* window = NSApp.mainWindow ?: NSApp.keyWindow;
  if (!window || window.attachedSheet || !self.restart || self.stopping) return;
  // The browser's own language on a Mac, which Chromium also reads from here
  // (ui/base/l10n/l10n_util_mac.mm).
  const auto& text =
      blanc::menu::ForLocale(Text(NSBundle.mainBundle.preferredLocalizations.firstObject));
  NSAlert* alert = [[NSAlert alloc] init];
  // Keep the native sheet, focus order and buttons. Only its illustration
  // changes. Fall back to AppKit's app icon if a bundle lacks the rendition.
  NSAppearanceName appearance = [window.effectiveAppearance
      bestMatchFromAppearancesWithNames:@[ NSAppearanceNameAqua, NSAppearanceNameDarkAqua ]];
  NSString* mark = [appearance isEqualToString:NSAppearanceNameDarkAqua]
      ? @"Blanc2Cream-dark" : @"Blanc2Cream-light";
  NSString* path = [NSBundle.mainBundle pathForResource:mark ofType:@"png" inDirectory:@"dock"];
  NSImage* image = path ? [[NSImage alloc] initWithContentsOfFile:path] : nil;
  if (image) {
    image.size = NSMakeSize(64, 64);
    alert.icon = image;
  }
  alert.messageText = [base::SysUTF16ToNSString(text.update_ready)
      stringByReplacingOccurrencesOfString:@"{version}" withString:self.ready.displayVersionString];
  alert.informativeText = base::SysUTF16ToNSString(text.update_ready_detail);
  [alert addButtonWithTitle:base::SysUTF16ToNSString(text.restart_now)];
  [alert addButtonWithTitle:base::SysUTF16ToNSString(text.restart_later)].keyEquivalent = @"\e";
  __weak BlancBetaUpdater* weak = self;
  [alert beginSheetModalForWindow:window completionHandler:^(NSModalResponse response) {
    BlancBetaUpdater* owner = weak;
    if (response == NSAlertFirstButtonReturn && owner.restart && !owner.stopping) owner.restart();
  }];
}
#endif
- (BOOL)updater:(SPUUpdater*)updater shouldProceedWithUpdate:(SUAppcastItem*)item
   updateCheck:(SPUUpdateCheck)check error:(NSError* __autoreleasing*)error {
  NSString* display = item.displayVersionString;
#if BUILDFLAG(BLANC_BETA_LOCAL_QUALIFICATION)
  return policy::AllowLocalUpdate(Text(CurrentBuild()), Text(item.versionString),
#else
  return policy::AllowUpdate(Text(CurrentBuild()), Text(item.versionString),
#endif
      Text(display), Text(item.fileURL.absoluteString), Text(Arch()),
      item.isDeltaUpdate || item.deltaUpdates.count != 0
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
      , Own(item, @"blanc:rollback") == "yes"
#endif
      )
      ? YES : Refuse(error);
}
- (BOOL)updater:(SPUUpdater*)updater shouldDownloadReleaseNotesForUpdate:(SUAppcastItem*)item {
  return NO;
}
- (void)applicationWillTerminate {
  CHECK(NSThread.isMainThread);
  self.stopping = YES;
  // Keep the controller alive through the normal NSApplication termination
  // handshake. Chromium closes tabs/profiles and flushes its session/Sync in
  // that path. Never kill the browser or invoke an installer from a renderer.
  // ARC releases the controller with the owning AppController after shutdown.
}
@end
namespace blanc::beta {
UpdaterState GetUpdaterState() {
  CHECK(NSThread.isMainThread);
  BlancBetaUpdater* owner = g_beta_updater;
  UpdaterState state;
  if (!owner || owner.stopping || !owner.controller) return state;
  state.available = true;
  state.can_check = owner.controller.updater.canCheckForUpdates;
  state.in_progress = owner.controller.updater.sessionInProgress;
  NSString* version = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"];
  state.version = version.UTF8String ?: "";
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
  state.can_check = state.can_check || owner.restart;
  state.withdrawn = [[NSUserDefaults.standardUserDefaults stringForKey:kWithdrawnBuild]
      isEqualToString:CurrentBuild()];
#endif
  return state;
}
bool CheckForUpdates() {
  CHECK(NSThread.isMainThread);
  BlancBetaUpdater* owner = g_beta_updater;
  if (!GetUpdaterState().can_check) return false;
#if !BUILDFLAG(BLANC_BETA_CHANNEL)
  // Already downloaded: the restart is all that's left to ask about.
  if (owner.restart) {
    [owner offerRestart];
    return true;
  }
#endif
  [owner.controller checkForUpdates:nil];
  return true;
}
}
