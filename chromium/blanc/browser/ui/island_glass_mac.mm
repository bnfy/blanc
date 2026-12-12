// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "blanc/browser/ui/island_glass_mac.h"

#import <AppKit/AppKit.h>

#include <algorithm>
#include <cmath>
#include <optional>
#include <utility>

#include "base/memory/weak_ptr.h"

// Like Chromium's GlassFrameBackgroundView, neither level participates in
// hit testing. In particular, even the space between two effects is inert.
API_AVAILABLE(macos(26.0))
@interface BlancIslandGlassContainer : NSGlassEffectContainerView
@end

@implementation BlancIslandGlassContainer
- (NSView*)hitTest:(NSPoint)point {
  return nil;
}
@end

API_AVAILABLE(macos(26.0))
@interface BlancIslandGlassSurface : NSGlassEffectView
@end

@implementation BlancIslandGlassSurface
- (NSView*)hitTest:(NSPoint)point {
  return nil;
}
@end

// The host measures from the top left, independent of whether
// WebContentsViewCocoa is flipped.
@interface BlancIslandGlassCanvas : NSView
@end

@implementation BlancIslandGlassCanvas
- (BOOL)isFlipped {
  return YES;
}
@end

namespace blanc {
namespace {

class IslandGlass final : public IslandGlassMac {
 public:
  IslandGlass(NSView* island, base::RepeatingCallback<void(bool)> changed)
      : island_(island),
        changed_(std::move(changed)),
        was_posting_frames_(island.postsFrameChangedNotifications) {
    auto weak = weak_factory_.GetWeakPtr();
    display_observer_ = [NSWorkspace.sharedWorkspace.notificationCenter
        addObserverForName:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification
                    object:nil
                     queue:NSOperationQueue.mainQueue
                usingBlock:^(NSNotification*) {
                  if (weak) weak->Sync();
                }];
    // A resize of the Island's view (Auto-hide, the panel) resizes the glass.
    island.postsFrameChangedNotifications = YES;
    frame_observer_ = [NSNotificationCenter.defaultCenter
        addObserverForName:NSViewFrameDidChangeNotification
                    object:island
                     queue:nil
                usingBlock:^(NSNotification*) {
                  if (weak) weak->Sync();
                }];
    // Recheck after a move to another window, which needs no resize.
    update_observer_ = [NSNotificationCenter.defaultCenter
        addObserverForName:NSWindowDidUpdateNotification
                    object:nil
                     queue:nil
                usingBlock:^(NSNotification* note) {
                  if (weak && (note.object == weak->island_.window ||
                               note.object == weak->container_.window)) {
                    weak->Sync();
                  }
                }];
  }

  ~IslandGlass() override {
    weak_factory_.InvalidateWeakPtrs();
    [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:display_observer_];
    [NSNotificationCenter.defaultCenter removeObserver:frame_observer_];
    [NSNotificationCenter.defaultCenter removeObserver:update_observer_];
    if (!was_posting_frames_) island_.postsFrameChangedNotifications = NO;
    [container_ removeFromSuperview];
  }

  void Layout(bool page_fullscreen) override {
    page_fullscreen_ = page_fullscreen;
    Sync();
  }

  void SetSurfaces(const base::ListValue& surfaces,
                   int tint,
                   double zoom) override {
    if (!container_ || surfaces.size() > 6 || tint < -1 || tint > 0xffffff)
      return;

    if (@available(macOS 26, *)) {
      // A private tab can need dark glass in a light system window.
      const bool recolor = tint != tint_;
      if (recolor) {
        tint_ = tint;
        const double red = ((tint >> 16) & 255) / 255.0;
        const double green = ((tint >> 8) & 255) / 255.0;
        const double blue = (tint & 255) / 255.0;
        const bool dark = red * .2126 + green * .7152 + blue * .0722 < .5;
        color_ = tint == -1 ? nil : [NSColor colorWithSRGBRed:red
                                                       green:green
                                                        blue:blue
                                                       alpha:0.12];
        container_.appearance = tint == -1 ? nil : [NSAppearance
            appearanceNamed:dark ? NSAppearanceNameDarkAqua : NSAppearanceNameAqua];
      }

      NSArray<NSView*>* views = canvas_.subviews;
      NSUInteger index = 0;
      for (const auto& value : surfaces) {
        const auto* rect = value.GetIfDict();
        if (!rect) continue;
        auto number = [rect, zoom](const char* key) {
          const double n = rect->FindDouble(key).value_or(0) * zoom;
          return std::isfinite(n) && std::abs(n) <= 32768 ? n : 0.0;
        };
        const double width = number("width");
        const double height = number("height");
        if (width <= 0 || height <= 0) continue;
        const NSRect frame = NSMakeRect(number("x"), number("y"), width, height);
        NSGlassEffectView* effect;
        const bool reuse = index < views.count;
        if (reuse) {
          effect = static_cast<NSGlassEffectView*>(views[index]);
          if (!NSEqualRects(effect.frame, frame)) effect.frame = frame;
        } else {
          effect = [[BlancIslandGlassSurface alloc] initWithFrame:frame];
          effect.wantsLayer = YES;
          effect.style = NSGlassEffectViewStyleRegular;
          [canvas_ addSubview:effect];
        }
        ++index;
        const double radius = std::clamp(number("radius"), 0.0,
                                         std::min(width, height) / 2);
        if (effect.cornerRadius != radius) effect.cornerRadius = radius;
        if (!reuse || recolor) effect.tintColor = color_;
      }
      while (index < views.count) [views[index++] removeFromSuperview];
    }
  }

 private:
  void Sync() {
    NSView* island = island_;
    const bool show = !page_fullscreen_ && island.window &&
        !island.hiddenOrHasHiddenAncestor &&
        !NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceTransparency;
    if (!show) {
      [container_ removeFromSuperview];
      container_ = nil;
      canvas_ = nil;
      tint_ = -1;
      color_ = nil;
    } else if (@available(macOS 26, *)) {
      // The glass lives inside the Island's own view, beneath its web
      // content. Remote Cocoa sorts the window's top-level views on every
      // attach: an NSGlassEffectView there goes under the page, and any other
      // view it doesn't own goes over everything, Island included
      // (SubviewSorter in native_widget_ns_window_bridge.mm). It never
      // reorders inside a hosted view, and here the glass follows the Island
      // when push Auto-hide moves it. The canvas is flipped, so surfaces use
      // the same top-left coordinates as getBoundingClientRect().
      if (!container_) {
        BlancIslandGlassContainer* glass =
            [[BlancIslandGlassContainer alloc] initWithFrame:island.bounds];
        glass.wantsLayer = YES;
        glass.spacing = 0;
        glass.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        canvas_ = [[BlancIslandGlassCanvas alloc] initWithFrame:glass.bounds];
        canvas_.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
        glass.contentView = canvas_;
        container_ = glass;
      }
      if (island.subviews.firstObject != container_) {
        [island addSubview:container_ positioned:NSWindowBelow relativeTo:nil];
      }
      if (!NSEqualRects(container_.frame, island.bounds)) container_.frame = island.bounds;
    }
    if (showing_ != show) {
      showing_ = show;
      changed_.Run(show);
    }
  }

  NSView* __weak island_;
  base::RepeatingCallback<void(bool)> changed_;
  const bool was_posting_frames_;
  NSView* __strong container_ = nil;
  NSView* __strong canvas_ = nil;
  id __strong display_observer_ = nil;
  id __strong frame_observer_ = nil;
  id __strong update_observer_ = nil;
  bool page_fullscreen_ = false;
  std::optional<bool> showing_;
  int tint_ = -1;
  NSColor* __strong color_ = nil;
  base::WeakPtrFactory<IslandGlass> weak_factory_{this};
};

}  // namespace

std::unique_ptr<IslandGlassMac> IslandGlassMac::Create(
    gfx::NativeView island,
    base::RepeatingCallback<void(bool)> changed) {
  if (@available(macOS 26, *)) {
    NSView* view = island.GetNativeNSView();
    if (view && NSClassFromString(@"NSGlassEffectView") &&
        NSClassFromString(@"NSGlassEffectContainerView")) {
      return std::make_unique<IslandGlass>(view, std::move(changed));
    }
  }
  return nullptr;
}

}  // namespace blanc
