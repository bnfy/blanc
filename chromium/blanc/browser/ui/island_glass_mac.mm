// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "blanc/browser/ui/island_glass_mac.h"

#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>

#include <algorithm>
#include <cmath>
#include <initializer_list>
#include <vector>
#include <optional>
#include <utility>

#include "base/memory/weak_ptr.h"
#include "ui/gfx/geometry/rect_conversions.h"
#include "ui/gfx/geometry/rect_f.h"
#include "ui/gfx/mac/coordinate_conversion.h"

// Like Chromium's GlassFrameBackgroundView: glass never takes a click.
// Remote Cocoa sorts NSGlassEffectView beneath the window's drawing layer
// (SubviewSorter, native_widget_ns_window_bridge.mm), so the Island's
// controls draw on top of it.
API_AVAILABLE(macos(26.0))
@interface BlancIslandGlassSurface : NSGlassEffectView
@end

@implementation BlancIslandGlassSurface
- (NSView*)hitTest:(NSPoint)point {
  return nil;
}
@end

// Regular glass samples beyond the window, even through a fully opaque
// browser band. A blue window above Blanc turned the top of the panel blue.
// Render the band portion of the same material against its base color in
// a separate layer. Fade back to live glass before the page starts. Over a
// wallpaper, keep the base behind the pill's ink all the way to the bottom.
API_AVAILABLE(macos(26.0))
@interface BlancIslandGlassBand : NSView
- (void)setDepth:(CGFloat)depth radius:(CGFloat)radius color:(NSColor*)color pill:(BOOL)pill;
@end

@implementation BlancIslandGlassBand {
  NSView* _band;
  BlancIslandGlassSurface* _material;
  CAGradientLayer* _fade;
  CGFloat _depth;
}

- (instancetype)initWithFrame:(NSRect)frame {
  self = [super initWithFrame:frame];
  if (!self) return nil;
  _band = [[NSView alloc] initWithFrame:NSZeroRect];
  _band.wantsLayer = YES;
  _band.layer.masksToBounds = YES;
  _band.layer.cornerCurve = kCACornerCurveContinuous;
  _band.layer.shouldRasterize = YES;
  _fade = [CAGradientLayer layer];
  _fade.startPoint = CGPointMake(0.5, 1);
  _fade.endPoint = CGPointMake(0.5, 0);
  _fade.colors = @[ (__bridge id)NSColor.blackColor.CGColor,
                    (__bridge id)NSColor.clearColor.CGColor ];
  _fade.locations = @[ @0.28, @0.95 ];
  [self addSubview:_band];
  if (@available(macOS 26, *)) {
    _material = [[BlancIslandGlassSurface alloc] initWithFrame:frame];
    _material.style = NSGlassEffectViewStyleRegular;
    [_band addSubview:_material];
  }
  return self;
}

- (void)setDepth:(CGFloat)depth radius:(CGFloat)radius color:(NSColor*)color pill:(BOOL)pill {
  _depth = depth;
  _band.layer.mask = pill ? nil : _fade;
  _band.layer.maskedCorners = kCALayerMinXMaxYCorner | kCALayerMaxXMaxYCorner |
      (pill ? kCALayerMinXMinYCorner | kCALayerMaxXMinYCorner : 0);
  _band.layer.backgroundColor = color.CGColor;
  _band.layer.cornerRadius = radius;
  _material.cornerRadius = radius;
  self.needsLayout = YES;
}

- (void)viewDidChangeBackingProperties {
  [super viewDidChangeBackingProperties];
  self.needsLayout = YES;
}

- (void)layout {
  [super layout];
  const CGFloat height = NSHeight(self.bounds);
  const CGFloat width = NSWidth(self.bounds);
  const CGFloat depth = std::min(_depth, height);
  _band.frame = NSMakeRect(0, height - depth, width, depth);
  _band.layer.rasterizationScale = self.window.backingScaleFactor ?: 1;
  _band.layer.mask.frame = _band.bounds;
  // Keep the lower corners outside the cut, even during the opening morph.
  _material.frame = NSMakeRect(0, depth - height, width, height);
}
@end

namespace blanc {
namespace {

// The browser window's corners on macOS 26: BrowserNativeWidgetWindow's
// -_getCachedWindowCornerRadius (components/remote_cocoa/app_shim).
constexpr CGFloat kBrowserWindowCornerRadius = 20.0;

class IslandGlass final : public IslandGlassMac {
 public:
  IslandGlass(NSWindow* window,
              base::RepeatingCallback<void(bool)> changed,
              base::RepeatingCallback<bool(const gfx::Point&)> owns)
      : window_(window), changed_(std::move(changed)), owns_(std::move(owns)) {
    auto weak = weak_factory_.GetWeakPtr();
    display_observer_ = [NSWorkspace.sharedWorkspace.notificationCenter
        addObserverForName:NSWorkspaceAccessibilityDisplayOptionsDidChangeNotification
                    object:nil
                     queue:NSOperationQueue.mainQueue
                usingBlock:^(NSNotification*) {
                  if (weak) weak->Sync();
                }];
    // The window takes the mouse only over what the Island draws. Decide on
    // every move, in whichever window it arrives, before the next click.
    monitor_ = [NSEvent
        addLocalMonitorForEventsMatchingMask:
            NSEventMaskMouseMoved | NSEventMaskMouseEntered |
            NSEventMaskMouseExited | NSEventMaskLeftMouseUp |
            NSEventMaskRightMouseUp | NSEventMaskOtherMouseUp |
            NSEventMaskScrollWheel
                                     handler:^NSEvent*(NSEvent* event) {
                                       if (weak) weak->UpdateMouse();
                                       return event;
                                     }];
    ClipCorners();
    Sync();
  }

  ~IslandGlass() override {
    weak_factory_.InvalidateWeakPtrs();
    [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:display_observer_];
    [NSEvent removeMonitor:monitor_];
    RemoveSurfaces();
    window_.ignoresMouseEvents = YES;
  }

  void Layout(bool page_fullscreen) override {
    page_fullscreen_ = page_fullscreen;
    ClipCorners();
    Sync();
    UpdateMouse();
  }

  void SetSurfaces(const base::ListValue& surfaces,
                   int tint,
                   bool dark,
                   double zoom,
                   const gfx::Vector2d& origin) override {
    NSView* content = window_.contentView;
    if (!showing_ || !content || surfaces.size() > 6 || tint < -1 ||
        tint > 0xffffff)
      return;

    if (@available(macOS 26, *)) {
      const bool recolor = tint != tint_;
      const bool retone = dark != dark_;
      dark_ = dark;
      // Untinted: a wash of the theme color made the glass milky, and
      // macOS adapts clear glass to what's beneath on its own.
      if (recolor) {
        tint_ = tint;
        color_ = nil;
      }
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
        const double x = origin.x() + number("x");
        const double top = origin.y() + number("y");
        const NSRect frame = NSMakeRect(
            x, content.isFlipped ? top : NSHeight(content.bounds) - top - height,
            width, height);
        NSGlassEffectView* effect;
        const bool reuse = index < surfaces_.count;
        if (reuse) {
          effect = (NSGlassEffectView*)surfaces_[index];
          if (!NSEqualRects(effect.frame, frame)) effect.frame = frame;
        } else {
          effect = [[BlancIslandGlassSurface alloc] initWithFrame:frame];
          effect.wantsLayer = YES;
          effect.style = NSGlassEffectViewStyleRegular;
          // Beneath everything, as Remote Cocoa's sort would place it.
          [content addSubview:effect positioned:NSWindowBelow relativeTo:nil];
          [surfaces_ addObject:effect];
        }
        ++index;
        const double radius =
            std::clamp(number("radius"), 0.0, std::min(width, height) / 2);
        if (effect.cornerRadius != radius) effect.cornerRadius = radius;
        // The host sends opacity only while a surface fades (the closing
        // panel); its glass fades with it.
        const double alpha =
            std::clamp(rect->FindDouble("opacity").value_or(1.0), 0.0, 1.0);
        if (std::isfinite(alpha) && effect.alphaValue != alpha)
          effect.alphaValue = alpha;
        if (!reuse || recolor) effect.tintColor = color_;
        // Over a dark band the glass is dark, as the ink over it is; nil
        // follows the Mac's appearance.
        if (!reuse || retone) {
          effect.appearance =
              dark_ ? [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]
                    : nil;
        }
        const auto rgb = rect->FindInt("bandRGB");
        const double depth = std::clamp(number("bandDepth"), 0.0, height);
        if (rgb && *rgb >= 0 && *rgb <= 0xffffff && depth > 0) {
          BlancIslandGlassBand* band = nil;
          if ([effect.contentView isKindOfClass:[BlancIslandGlassBand class]])
            band = static_cast<BlancIslandGlassBand*>(effect.contentView);
          if (!band) {
            band = [[BlancIslandGlassBand alloc] initWithFrame:effect.bounds];
            effect.contentView = band;
          }
          NSColor* color = [NSColor colorWithSRGBRed:((*rgb >> 16) & 255) / 255.0
                                               green:((*rgb >> 8) & 255) / 255.0
                                                blue:(*rgb & 255) / 255.0
                                               alpha:1];
          [band setDepth:depth radius:radius color:color
                    pill:rect->FindBool("bandPill").value_or(false)];
        } else if (effect.contentView) {
          effect.contentView = nil;
        }
      }
      while (surfaces_.count > index) {
        [surfaces_.lastObject removeFromSuperview];
        [surfaces_ removeLastObject];
      }
    }
    UpdateMouse();
  }

  void UpdateMouse() override {
    NSWindow* window = window_;
    // Never switch windows under a held button: a press, its drag and its
    // release stay with the window that took the press.
    if (!window || NSEvent.pressedMouseButtons != 0) return;
    const NSPoint at = NSEvent.mouseLocation;
    const bool take = window.visible && !InWindowButtons(at) &&
                      owns_.Run(gfx::ScreenPointFromNSPoint(at));
    if (window.ignoresMouseEvents == take) window.ignoresMouseEvents = !take;
  }

  std::vector<gfx::RectF> WindowButtons() override {
    NSWindow* window = window_;
    NSView* content = window.contentView;
    std::vector<gfx::RectF> buttons;
    if (!content) return buttons;
    for (const NSRect screen : ButtonFramesInScreen()) {
      NSRect local = [content convertRect:[window convertRectFromScreen:screen]
                                 fromView:nil];
      if (!content.isFlipped)
        local.origin.y = NSHeight(content.bounds) - NSMaxY(local);
      buttons.emplace_back(local.origin.x, local.origin.y, local.size.width,
                           local.size.height);
    }
    return buttons;
  }

 private:
  std::vector<NSRect> ButtonFramesInScreen() {
    NSWindow* parent = window_.parentWindow;
    std::vector<NSRect> frames;
    for (NSWindowButton kind :
         {NSWindowCloseButton, NSWindowMiniaturizeButton, NSWindowZoomButton}) {
      NSButton* button = [parent standardWindowButton:kind];
      if (!button || button.hiddenOrHasHiddenAncestor) continue;
      frames.push_back([parent
          convertRectToScreen:[button convertRect:button.bounds toView:nil]]);
    }
    return frames;
  }

  // The pointer over this area hovers and clicks the buttons themselves.
  NSRect WindowButtonsInScreen() {
    NSRect all = NSZeroRect;
    for (const NSRect frame : ButtonFramesInScreen())
      all = NSIsEmptyRect(all) ? frame : NSUnionRect(all, frame);
    return NSIsEmptyRect(all) ? all : NSInsetRect(all, -6, -6);
  }

  bool InWindowButtons(NSPoint screen) {
    return NSPointInRect(screen, WindowButtonsInScreen());
  }

  void RemoveSurfaces() {
    for (NSView* view in surfaces_) [view removeFromSuperview];
    [surfaces_ removeAllObjects];
    tint_ = -1;
    color_ = nil;
    dark_ = false;
  }

  // This window lies over the whole browser view but is a window of its own,
  // so macOS never rounds it with the browser window: the Island's band drew
  // square top corners over the window's round ones (beta.21). Clip to the
  // browser window's corners, and to none in full screen, where it has none.
  void ClipCorners() {
    NSWindow* window = window_;
    NSView* content = window.contentView;
    if (!content) return;
    const bool full_screen =
        (window.parentWindow.styleMask & NSWindowStyleMaskFullScreen) != 0;
    const CGFloat radius = full_screen ? 0 : kBrowserWindowCornerRadius;
    content.wantsLayer = YES;
    CALayer* layer = content.layer;
    if (layer.cornerRadius != radius) layer.cornerRadius = radius;
    layer.cornerCurve = kCACornerCurveContinuous;
    layer.masksToBounds = YES;
  }

  void Sync() {
    const bool show =
        !page_fullscreen_ &&
        !NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceTransparency;
    if (!show) RemoveSurfaces();
    if (showing_ != show) {
      showing_ = show;
      changed_.Run(show);
    }
  }

  NSWindow* __weak window_;
  base::RepeatingCallback<void(bool)> changed_;
  base::RepeatingCallback<bool(const gfx::Point&)> owns_;
  NSMutableArray<NSView*>* __strong surfaces_ = [NSMutableArray array];
  id __strong display_observer_ = nil;
  id __strong monitor_ = nil;
  bool page_fullscreen_ = false;
  std::optional<bool> showing_;
  int tint_ = -1;
  bool dark_ = false;
  NSColor* __strong color_ = nil;
  base::WeakPtrFactory<IslandGlass> weak_factory_{this};
};

}  // namespace

std::unique_ptr<IslandGlassMac> IslandGlassMac::Create(
    gfx::NativeWindow window,
    base::RepeatingCallback<void(bool)> changed,
    base::RepeatingCallback<bool(const gfx::Point&)> owns) {
  if (@available(macOS 26, *)) {
    NSWindow* ns_window = window.GetNativeNSWindow();
    if (ns_window && NSClassFromString(@"NSGlassEffectView")) {
      return std::make_unique<IslandGlass>(ns_window, std::move(changed),
                                           std::move(owns));
    }
  }
  return nullptr;
}

}  // namespace blanc
