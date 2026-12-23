// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "blanc/browser/ui/app_menus_mac.h"

#import <AppKit/AppKit.h>

#import <Security/Security.h>

#include "base/strings/sys_string_conversions.h"
#include "blanc/browser/ui/blanc_prototype_ui.h"
#include "blanc/browser/ui/blanc_shortcuts.h"
#include "blanc/common/menu_strings.h"
#include "chrome/app/chrome_command_ids.h"
#include "chrome/browser/browser_process.h"
#include "net/base/apple/url_conversions.h"
#include "url/gurl.h"

@interface BlancAppMenuTarget : NSObject
- (void)openMiniWindow:(id)sender;
- (void)checkForUpdates:(id)sender;
- (void)focusActiveWindow:(id)sender;
- (void)showAllShortcuts:(id)sender;
- (void)menuDidBeginTracking:(NSNotification*)notification;
@end
@implementation BlancAppMenuTarget
- (instancetype)init {
  self = [super init];
  if (self) {
    // One observer on the process-wide target. Chromium can replace the
    // menu bar without creating another Island window.
    [NSNotificationCenter.defaultCenter addObserver:self
                                           selector:@selector(menuDidBeginTracking:)
                                               name:NSMenuDidBeginTrackingNotification
                                             object:nil];
  }
  return self;
}
- (void)menuDidBeginTracking:(NSNotification*)notification {
  if (notification.object == NSApp.mainMenu || notification.object == NSApp.helpMenu)
    blanc::InstallAppMenus();
}
- (void)showAllShortcuts:(id)sender {
  [NSApp activateIgnoringOtherApps:YES];
  blanc_prototype::ShowShortcutsFromMenu();
}
- (void)checkForUpdates:(id)sender {
  [NSApp activateIgnoringOtherApps:YES];
  blanc_prototype::CheckForUpdatesFromMenu();
}
- (void)focusActiveWindow:(id)sender {
  [NSApp activateIgnoringOtherApps:YES];
  blanc_prototype::FocusDockActiveWindow();
}
- (void)openMiniWindow:(id)sender {
  [NSApp activateIgnoringOtherApps:YES];
  blanc_prototype::OpenMiniWindow();
}
@end

namespace blanc {

namespace {
BlancAppMenuTarget* MenuTarget() {
  static BlancAppMenuTarget* target = [[BlancAppMenuTarget alloc] init];
  return target;
}

// Shipping's app menu: Check for Updates… directly under About.
void InstallCheckForUpdates() {
  NSMenu* app = [NSApp.mainMenu itemAtIndex:0].submenu;
  if (!app || [app itemWithTag:65042]) return;
  const NSInteger about = [app indexOfItemWithTag:IDC_ABOUT];
  if (about == -1) return;
  NSMenuItem* item = [[NSMenuItem alloc] initWithTitle:base::SysUTF16ToNSString(
      menu::ForLocale(g_browser_process->GetApplicationLocale()).check_for_updates)
      action:@selector(checkForUpdates:) keyEquivalent:@""];
  item.target = MenuTarget(); item.tag = 65042;
  [app insertItem:item atIndex:about + 1];
}

void InstallKeyboardShortcutsMenu() {
  constexpr NSInteger kKeyboardShortcutsTag = 65043;
  NSMenu* help = NSApp.helpMenu;
  if (!help || [help itemWithTag:kKeyboardShortcutsTag]) return;
  // Leave AppKit's Search above the reference section and Chromium Help below.
  const NSInteger at = [help indexOfItemWithTag:IDC_HELP_PAGE_VIA_MENU];
  if (at == -1) return;

  const auto& labels = menu::ForLocale(g_browser_process->GetApplicationLocale());
  NSString* title = base::SysUTF16ToNSString(labels.keyboard_shortcuts);
  NSMenu* submenu = [[NSMenu alloc] initWithTitle:title];
  // AppKit would dim the actionless reference rows during menu validation.
  submenu.autoenablesItems = NO;
  for (const auto& row : labels.shortcut_rows) {
    NSMenuItem* reference = [submenu addItemWithTitle:base::SysUTF16ToNSString(row)
                                              action:nil
                                       keyEquivalent:@""];
    reference.enabled = YES;
  }
  [submenu addItem:[NSMenuItem separatorItem]];
  // The local key monitor consumes a handled press before AppKit looks up
  // this equivalent. A menu selection goes straight to the same runner.
  NSMenuItem* show = [[NSMenuItem alloc] initWithTitle:base::SysUTF16ToNSString(labels.show_all_shortcuts)
                                               action:@selector(showAllShortcuts:)
                                        keyEquivalent:@""];
  SetShortcutKeyEquivalent(show, "show-shortcuts");
  show.target = MenuTarget();
  [submenu addItem:show];

  NSMenuItem* item = [[NSMenuItem alloc] initWithTitle:title action:nil keyEquivalent:@""];
  item.tag = kKeyboardShortcutsTag;
  item.submenu = submenu;
  [help insertItem:item atIndex:at];
  [help insertItem:[NSMenuItem separatorItem] atIndex:at + 1];
}
}  // namespace

void AddDockActiveTab(NSMenu* menu) {
  const auto tab = blanc_prototype::DockActiveTab();
  if (tab.label.empty()) return;
  NSMenuItem* item = [[NSMenuItem alloc] initWithTitle:base::SysUTF16ToNSString(tab.label)
      action:@selector(focusActiveWindow:) keyEquivalent:@""];
  item.target = MenuTarget(); item.tag = 65041;
  if (!tab.icon_png.empty()) {
    NSImage* icon = [[NSImage alloc] initWithData:[NSData dataWithBytes:tab.icon_png.data()
                                                                 length:tab.icon_png.size()]];
    if (icon) { icon.size = NSMakeSize(16, 16); item.image = icon; }
  }
  [menu addItem:item];
  [menu addItem:[NSMenuItem separatorItem]];
}

void InstallAppMenus() {
  // Start watching even if this first window predates the menu bar.
  auto* target = MenuTarget();
  if (!g_browser_process || !NSApp.mainMenu.numberOfItems) return;
  InstallCheckForUpdates();
  InstallKeyboardShortcutsMenu();
  NSMenu* file = [NSApp.mainMenu itemWithTag:IDC_FILE_MENU].submenu;
  if (!file || [file itemWithTag:65040]) return;
  NSMenuItem* item = [[NSMenuItem alloc] initWithTitle:base::SysUTF16ToNSString(
      menu::ForLocale(g_browser_process->GetApplicationLocale()).new_mini_window)
      action:@selector(openMiniWindow:) keyEquivalent:@""];
  item.target = target; item.tag = 65040;
  const NSInteger at = [file indexOfItemWithTag:IDC_NEW_WINDOW];
  [file insertItem:item atIndex:at == -1 ? 0 : at + 1];
}


namespace {
// The menu AppController builds each time the Dock asks for one.
NSMenuItem* DockMenuItem(int item_tag) {
  id<NSApplicationDelegate> delegate = NSApp.delegate;
  if (![delegate respondsToSelector:@selector(applicationDockMenu:)]) return nil;
  return [[delegate applicationDockMenu:NSApp] itemWithTag:item_tag];
}
}  // namespace

std::u16string MainMenuItemTitle(int menu_tag, int item_tag) {
  NSMenuItem* item = [[NSApp.mainMenu itemWithTag:menu_tag].submenu itemWithTag:item_tag];
  return item ? base::SysNSStringToUTF16(item.title) : std::u16string();
}

std::u16string DockMenuItemTitle(int item_tag) {
  NSMenuItem* item = DockMenuItem(item_tag);
  return item ? base::SysNSStringToUTF16(item.title) : std::u16string();
}

bool ClickDockMenuItem(int item_tag) {
  NSMenuItem* item = DockMenuItem(item_tag);
  if (!item.action || !item.target) return false;
  return [NSApp sendAction:item.action to:item.target from:item];
}

bool OpenURLsAsTheSystem(const std::string& spec) {
  id<NSApplicationDelegate> delegate = NSApp.delegate;
  NSURL* url = [NSURL URLWithString:base::SysUTF8ToNSString(spec)];
  if (!url || ![delegate respondsToSelector:@selector(application:openURLs:)]) return false;
  [delegate application:NSApp openURLs:@[ url ]];
  return true;
}

std::pair<std::string, std::string> BundleVersion() {
  NSString* version = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"];
  NSString* build = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleVersion"];
  return {base::SysNSStringToUTF8(version ?: @""), base::SysNSStringToUTF8(build ?: @"")};
}

std::vector<std::u16string> DockMenuItemTitles() {
  std::vector<std::u16string> titles;
  id<NSApplicationDelegate> delegate = NSApp.delegate;
  if (![delegate respondsToSelector:@selector(applicationDockMenu:)]) return titles;
  for (NSMenuItem* item in [delegate applicationDockMenu:NSApp].itemArray)
    titles.push_back(item.separatorItem ? u"-" : base::SysNSStringToUTF16(item.title));
  return titles;
}

bool DockMenuItemHasImage(int item_tag) {
  return DockMenuItem(item_tag).image != nil;
}

std::u16string DockBadge() {
  return base::SysNSStringToUTF16(NSApp.dockTile.badgeLabel ?: @"");
}

bool ClickAppMenuItem(int item_tag) {
  NSMenuItem* item = [[NSApp.mainMenu itemAtIndex:0].submenu itemWithTag:item_tag];
  if (!item.action || !item.target) return false;
  return [NSApp sendAction:item.action to:item.target from:item];
}

std::vector<std::u16string> AppMenuItemTitles() {
  std::vector<std::u16string> titles;
  for (NSMenuItem* item in [NSApp.mainMenu itemAtIndex:0].submenu.itemArray)
    if (!item.separatorItem) titles.push_back(base::SysNSStringToUTF16(item.title));
  return titles;
}

std::vector<std::u16string> HelpMenuItemTitles() {
  std::vector<std::u16string> titles;
  for (NSMenuItem* item in NSApp.helpMenu.itemArray) {
    titles.push_back(item.separatorItem ? u"-" : base::SysNSStringToUTF16(item.title));
    if (item.tag != 65043) continue;
    for (NSMenuItem* row in item.submenu.itemArray) {
      if (row.separatorItem) { titles.push_back(u"  -"); continue; }
      NSMutableString* text = [NSMutableString stringWithFormat:@"  %@", row.title];
      if (row.keyEquivalent.length) {
        const NSEventModifierFlags flags = row.keyEquivalentModifierMask;
        [text appendFormat:@" [%@%@%@%@%@]", (flags & NSEventModifierFlagControl) ? @"⌃" : @"",
            (flags & NSEventModifierFlagOption) ? @"⌥" : @"", (flags & NSEventModifierFlagShift) ? @"⇧" : @"",
            (flags & NSEventModifierFlagCommand) ? @"⌘" : @"", row.keyEquivalent];
      }
      if (!row.enabled) [text appendString:@" (disabled)"];
      titles.push_back(base::SysNSStringToUTF16(text));
    }
  }
  return titles;
}

bool ClickShowAllShortcuts() {
  NSMenu* submenu = [NSApp.helpMenu itemWithTag:65043].submenu;
  NSMenuItem* item = submenu.itemArray.lastObject;
  if (!item.action || !item.target) return false;
  return [NSApp sendAction:item.action to:item.target from:item];
}

bool ClickAppMenuAbout() {
  NSMenuItem* item = [[NSApp.mainMenu itemAtIndex:0].submenu itemWithTag:IDC_ABOUT];
  if (!item.action) return false;
  return [NSApp sendAction:item.action to:item.target from:item];
}

void SetDockIcon(base::span<const uint8_t> png) {
  NSImage* image = nil;
  if (!png.empty()) {
    image = [[NSImage alloc] initWithData:[NSData dataWithBytes:png.data() length:png.size()]];
    if (!image) return;
  }
  NSApp.applicationIconImage = image;
}

bool SetDockIconFromBundle(const std::string& name) {
  if (@available(macOS 26, *)) {
    // macOS 26's Icon & widget style, e.g. ClearLight or TintedDark.
    NSString* style = [NSUserDefaults.standardUserDefaults stringForKey:@"AppleIconAppearanceTheme"];
    if ([style hasPrefix:@"Clear"] || [style hasPrefix:@"Tinted"]) {
      NSApp.applicationIconImage = nil;
      return true;
    }
  }
  // Never a named Icon Composer stack: AppKit draws one handed to the Dock
  // once, in Light, and never again for Dark.
  NSString* path = [NSBundle.mainBundle pathForResource:base::SysUTF8ToNSString(name)
                                                 ofType:@"png"
                                            inDirectory:@"dock"];
  NSImage* image = path ? [[NSImage alloc] initWithContentsOfFile:path] : nil;
  if (!image) return false;
  NSApp.applicationIconImage = image;
  return true;
}

namespace {
NSURL* ElectronBlancApp() {
  return [NSWorkspace.sharedWorkspace URLForApplicationWithBundleIdentifier:@"me.bnfy.bowser"];
}
}  // namespace

std::optional<std::string> ReadElectronSafeStoragePassword() {
  // Electron names the account after the app with " Key" added; the plain name
  // is what Chromium itself would use.
  for (NSString* account in @[ @"Blanc Key", @"Blanc" ]) {
    NSDictionary* query = @{
      (__bridge id)kSecClass : (__bridge id)kSecClassGenericPassword,
      (__bridge id)kSecAttrService : @"Blanc Safe Storage",
      (__bridge id)kSecAttrAccount : account,
      (__bridge id)kSecReturnData : @YES,
      (__bridge id)kSecMatchLimit : (__bridge id)kSecMatchLimitOne,
    };
    CFTypeRef found = nullptr;
    const OSStatus status = SecItemCopyMatching((__bridge CFDictionaryRef)query, &found);
    // Only a missing item leads to the other name: a refusal is an answer.
    if (status == errSecItemNotFound) continue;
    if (status != errSecSuccess || !found) return std::nullopt;
    NSData* data = CFBridgingRelease(found);
    if (!data.length || data.length > 1024) return std::nullopt;
    return std::string(static_cast<const char*>(data.bytes), data.length);
  }
  return std::nullopt;
}

bool ElectronBlancRunning() {
  // The replacement build takes over Electron Blanc's bundle ID (G4), so this
  // process carries it too and must not count as the released app.
  const pid_t self = NSProcessInfo.processInfo.processIdentifier;
  for (NSRunningApplication* app in [NSRunningApplication runningApplicationsWithBundleIdentifier:@"me.bnfy.bowser"]) {
    if (app.processIdentifier != self) return true;
  }
  return false;
}

bool ElectronBlancInstalled() {
  return ElectronBlancApp() != nil;
}

void OpenInElectronBlanc(const GURL& url) {
  NSURL* app = ElectronBlancApp();
  NSURL* page = url.SchemeIsHTTPOrHTTPS() ? net::NSURLWithGURL(url) : nil;
  if (!app || !page) return;
  [NSWorkspace.sharedWorkspace openURLs:@[ page ]
                   withApplicationAtURL:app
                          configuration:[NSWorkspaceOpenConfiguration configuration]
                      completionHandler:nil];
}

}  // namespace blanc
