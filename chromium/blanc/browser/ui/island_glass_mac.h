// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#ifndef BLANC_BROWSER_UI_ISLAND_GLASS_MAC_H_
#define BLANC_BROWSER_UI_ISLAND_GLASS_MAC_H_

#include <memory>
#include <vector>

#include "base/functional/callback.h"
#include "base/values.h"
#include "ui/gfx/geometry/point.h"
#include "ui/gfx/geometry/rect.h"
#include "ui/gfx/geometry/rect_f.h"
#include "ui/gfx/geometry/vector2d.h"
#include "ui/gfx/native_ui_types.h"

namespace ui { class ColorProvider; }
namespace views { class Widget; }

namespace blanc_prototype {
// The dark palette of the Island's child widget, or null outside that window.
const ui::ColorProvider* DarkIslandColors(const views::Widget* widget);
}

namespace blanc {

// Native Liquid Glass for the Island's own see-through child window. Chromium
// draws a window's pages and Views in one layer beneath every native view, so
// glass can only sit behind that layer, in a window of its own: the Island's.
// Unsupported systems return nullptr.
class IslandGlassMac {
 public:
  // `window` is the Island's window. `owns` says whether a screen point (DIP,
  // top-left) is something the Island draws; elsewhere the window lets the
  // mouse through to the browser window beneath it.
  static std::unique_ptr<IslandGlassMac> Create(
      gfx::NativeWindow window,
      base::RepeatingCallback<void(bool)> changed,
      base::RepeatingCallback<bool(const gfx::Point&)> owns);
  virtual ~IslandGlassMac() = default;

  // `x` and `width` are the Island view's in its window (DIP). Surfaces
  // measured at another width stay over the middle of this one until the next
  // SetSurfaces.
  virtual void Layout(bool page_fullscreen, double x, double width) = 0;
  // Whether the browser window is on its way to another size: macOS stepping
  // it through a zoom or a tile, or an edge being dragged.
  virtual bool WindowResizing() = 0;
  // Fractional Island CSS pixels, RGB (-1 for no tint), whether the glass is
  // dark whatever the Mac's appearance (a dark band behind a light Island),
  // CSS-to-DIP scale, the Island view's origin in its window (DIP), and the
  // width the Island had when it measured them (DIP). A surface with `fixed`
  // keeps its left edge as the window grows; the rest stay centered.
  virtual void SetSurfaces(const base::ListValue& surfaces,
                           int tint,
                           bool dark,
                           double zoom,
                           const gfx::Vector2d& origin,
                           double measured_width) = 0;
  // Rechecks which window takes the mouse at the pointer's current place.
  virtual void UpdateMouse() = 0;
  // The browser window's close, minimize and zoom buttons in the Island
  // window (DIP, top-left), one rect each; none while they're hidden.
  virtual std::vector<gfx::RectF> WindowButtons() = 0;
};

}  // namespace blanc

#endif  // BLANC_BROWSER_UI_ISLAND_GLASS_MAC_H_
