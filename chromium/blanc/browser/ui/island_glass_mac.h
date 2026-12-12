// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#ifndef BLANC_BROWSER_UI_ISLAND_GLASS_MAC_H_
#define BLANC_BROWSER_UI_ISLAND_GLASS_MAC_H_

#include <memory>

#include "base/functional/callback.h"
#include "base/values.h"
#include "ui/gfx/native_ui_types.h"

namespace blanc {

// Owned by the Island's WebContents. The native view is a weak reference.
// Unsupported systems return nullptr and never signal the renderer.
class IslandGlassMac {
 public:
  static std::unique_ptr<IslandGlassMac> Create(
      gfx::NativeView island,
      base::RepeatingCallback<void(bool)> changed);
  virtual ~IslandGlassMac() = default;

  virtual void Layout(bool page_fullscreen) = 0;
  // Fractional Island CSS pixels, RGB (-1 for no tint), CSS-to-DIP scale.
  virtual void SetSurfaces(const base::ListValue& surfaces,
                           int tint,
                           double zoom) = 0;
};

}  // namespace blanc

#endif  // BLANC_BROWSER_UI_ISLAND_GLASS_MAC_H_
