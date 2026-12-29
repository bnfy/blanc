// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#include "blanc/browser/ui/player_handoff.h"

#import <AppKit/AppKit.h>

#include <memory>

#include "base/functional/bind.h"
#include "base/strings/sys_string_conversions.h"
#include "content/public/browser/browser_task_traits.h"
#include "content/public/browser/browser_thread.h"
#include "net/base/apple/url_conversions.h"

namespace blanc::player {
namespace {

// LaunchServices keeps every copy it has seen registered under the bundle ID,
// including ones in the Trash and on a mounted disk image; neither counts.
NSURL* BlancPlayerApp() {
  NSArray<NSURL*>* apps =
      [NSWorkspace.sharedWorkspace URLsForApplicationsWithBundleIdentifier:@"me.bnfy.blanc.player"];
  for (NSURL* app in apps) {
    NSArray<NSString*>* parts = app.pathComponents;
    if ([parts containsObject:@".Trash"] || [parts containsObject:@".Trashes"]) continue;
    NSNumber* read_only = nil;
    [app getResourceValue:&read_only forKey:NSURLVolumeIsReadOnlyKey error:nil];
    if (read_only.boolValue) continue;
    return app;
  }
  return nil;
}

}  // namespace

bool BlancPlayerInstalled() {
  return BlancPlayerApp() != nil;
}

void SetBlancPlayerChangedCallback(base::RepeatingClosure changed) {}

void RefreshBlancPlayer() {}

// Proved on 2026-11-30 (chromium/tests/player-open-url-spike.md): Player
// claims no URL scheme, yet receives the address this way whether or not it
// is running.
void OpenInBlancPlayer(const GURL& url, base::OnceCallback<void(bool opened)> done) {
  NSURL* app = BlancPlayerApp();
  NSURL* page = url.is_valid() && url.SchemeIsHTTPOrHTTPS() ? net::NSURLWithGURL(url) : nil;
  if (!app || !page) {
    content::GetUIThreadTaskRunner({})->PostTask(FROM_HERE, base::BindOnce(std::move(done), false));
    return;
  }
  auto holder = std::make_shared<base::OnceCallback<void(bool)>>(std::move(done));
  [NSWorkspace.sharedWorkspace openURLs:@[ page ]
                   withApplicationAtURL:app
                          configuration:[NSWorkspaceOpenConfiguration configuration]
                      completionHandler:^(NSRunningApplication* running, NSError* error) {
                        content::GetUIThreadTaskRunner({})->PostTask(
                            FROM_HERE, base::BindOnce(std::move(*holder), error == nil));
                      }];
}

std::optional<std::string> BlancPlayerLocationForTest() {
  NSURL* app = BlancPlayerApp();
  if (!app) return std::nullopt;
  return base::SysNSStringToUTF8(app.path);
}

}  // namespace blanc::player
