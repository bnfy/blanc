// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/browser/ui/color/blanc_color_mixer.h"

#include <array>
#include <cstddef>

#include "base/no_destructor.h"
#include "blanc/common/visual_theme.h"
#include "chrome/browser/ui/color/chrome_color_id.h"
#include "third_party/skia/include/core/SkColor.h"
#include "ui/color/color_id.h"
#include "ui/color/color_mixer.h"
#include "ui/color/color_provider.h"
#include "ui/color/color_recipe.h"

namespace blanc {
namespace {

using Key = ui::ColorProviderKey;

struct Palette {
  SkColor canvas;
  SkColor paper;
  SkColor surface;
  SkColor muted_surface;
  SkColor selected;
  SkColor ink;
  SkColor secondary;
  SkColor glyph;
  SkColor accent;
  SkColor on_accent;
  SkColor separator;
  SkColor danger;
};

struct ThemeColors {
  Palette light;
  Palette dark;
  Palette private_browsing;
};

constexpr std::array<ThemeColors, kVisualThemes.size()> kColors = {{
#include "blanc/browser/ui/color/blanc_theme_colors.inc"
}};

class Supplier final : public Key::InitializerSupplier {
 public:
  void AddColorMixers(ui::ColorProvider* provider, const Key& key) const override;
};

void AddSystemColors(ui::ColorMixer& mixer, const Key& key);

struct Suppliers {
  Suppliers() { SetSystemColorHook(&AddSystemColors); }
  std::array<Supplier, kVisualThemes.size()> themes;
};

auto& GetSuppliers() {
  static base::NoDestructor<Suppliers> suppliers;
  return suppliers->themes;
}

const Palette* ColorsFor(const Key& key) {
  // Compare identities only. An app may supply its own unrelated controller.
  const auto& suppliers = GetSuppliers();
  for (size_t i = 0; i < suppliers.size(); ++i) {
    if (key.app_controller.get() == &suppliers[i]) {
      // ThemeService reserves grayscale for OTR when a Blanc supplier is set.
      if (key.user_color_source == Key::UserColorSource::kGrayscale) {
        return &kColors[i].private_browsing;
      }
      return key.color_mode == Key::ColorMode::kDark ? &kColors[i].dark
                                                     : &kColors[i].light;
    }
  }
  return nullptr;
}

void AddSystemColors(ui::ColorMixer& mixer, const Key& key) {
  const Palette* p = ColorsFor(key);
  if (!p) {
    return;
  }

  mixer[ui::kColorSysSurface] = {p->surface};
  mixer[ui::kColorSysSurfaceVariant] = {p->muted_surface};
  mixer[ui::kColorSysSurface1] = {p->paper};
  mixer[ui::kColorSysSurface2] = {p->surface};
  mixer[ui::kColorSysSurface3] = {p->muted_surface};
  mixer[ui::kColorSysSurface4] = {p->muted_surface};
  mixer[ui::kColorSysSurface5] = {p->selected};
  mixer[ui::kColorSysSurfaceContainerLowest] = {p->canvas};
  mixer[ui::kColorSysSurfaceContainerLow] = {p->paper};
  mixer[ui::kColorSysSurfaceContainer] = {p->surface};
  mixer[ui::kColorSysSurfaceContainerHigh] = {p->muted_surface};
  mixer[ui::kColorSysSurfaceContainerHighest] = {p->selected};
  mixer[ui::kColorSysBase] = {p->canvas};
  mixer[ui::kColorSysBaseContainer] = {p->paper};
  mixer[ui::kColorSysBaseContainerElevated] = {p->surface};
  mixer[ui::kColorSysNeutralContainer] = {p->muted_surface};
  mixer[ui::kColorSysOnSurface] = {p->ink};
  mixer[ui::kColorSysOnSurfacePrimary] = {p->ink};
  mixer[ui::kColorSysOnSurfaceSecondary] = {p->secondary};
  mixer[ui::kColorSysOnSurfaceSubtle] = {p->secondary};
  mixer[ui::kColorSysOnSurfaceVariant] = {p->glyph};

  mixer[ui::kColorSysPrimary] = {p->accent};
  mixer[ui::kColorSysOnPrimary] = {p->on_accent};
  mixer[ui::kColorSysSecondary] = {p->glyph};
  mixer[ui::kColorSysOnSecondary] = {p->surface};
  mixer[ui::kColorSysPrimaryContainer] = {p->selected};
  mixer[ui::kColorSysOnPrimaryContainer] = {p->ink};
  mixer[ui::kColorSysTonalContainer] = {p->selected};
  mixer[ui::kColorSysOnTonalContainer] = {p->ink};
  mixer[ui::kColorSysBaseTonalContainer] = {p->muted_surface};
  mixer[ui::kColorSysOnBaseTonalContainer] = {p->ink};
  mixer[ui::kColorSysError] = {p->danger};
  mixer[ui::kColorSysOnError] = {p->surface};
  mixer[ui::kColorSysErrorContainer] = {p->selected};
  mixer[ui::kColorSysOnErrorContainer] = {p->danger};
  mixer[ui::kColorSysOutline] = {p->secondary};
  mixer[ui::kColorSysNeutralOutline] = {p->secondary};
  mixer[ui::kColorSysTonalOutline] = {p->secondary};
  mixer[ui::kColorSysDivider] = {p->separator};
  mixer[ui::kColorSysStateFocusRing] = {p->accent};
  mixer[ui::kColorSysStateTextHighlight] = {p->accent};
  mixer[ui::kColorSysStateOnTextHighlight] = {p->on_accent};
}

// Chrome calls this after its platform mixers. Keep exact Views colors here.
void Supplier::AddColorMixers(ui::ColorProvider* provider, const Key& key) const {
  const Palette* p = ColorsFor(key);
  if (!p) {
    return;
  }
  auto& mixer = provider->AddMixer();
  mixer[ui::kColorDialogBackground] = {p->surface};
  mixer[ui::kColorBubbleBackground] = {p->surface};
  mixer[ui::kColorTextfieldBackground] = {p->muted_surface};
  mixer[ui::kColorMenuBackground] = {p->surface};
  mixer[ui::kColorMenuSelectionBackground] = {p->selected};
  mixer[ui::kColorMenuItemBackgroundSelected] = {p->selected};
  mixer[ui::kColorMenuItemForeground] = {p->ink};
  mixer[ui::kColorMenuItemForegroundSelected] = {p->ink};
  mixer[ui::kColorMenuSeparator] = {p->separator};
  mixer[kColorAppMenuSeparator] = {p->separator};
  mixer[ui::kColorProgressBarBackground] = {p->separator};
  mixer[kColorDownloadToolbarButtonRingBackground] = {p->separator};
  mixer[kColorDownloadToolbarButtonActive] = {p->accent};
  mixer[ui::kColorAccent] = {p->accent};
  // macOS can replace the system token with the keyboard focus color.
  mixer[ui::kColorSysStateFocusRing] = {p->accent};
  mixer[ui::kColorFocusableBorderFocused] = {p->accent};
  mixer[ui::kColorButtonBackgroundProminent] = {p->accent};
  mixer[ui::kColorButtonBackgroundProminentFocused] = {p->accent};
  mixer[ui::kColorButtonForegroundProminent] = {p->on_accent};
  mixer[ui::kColorLinkForeground] = {p->accent};
  mixer[kColorInfoBarBackground] = {p->canvas};
  mixer[kColorInfoBarForeground] = {p->ink};
}

}  // namespace

ui::ColorProviderKey::InitializerSupplier* GetColorSupplier(VisualTheme theme) {
  for (size_t i = 0; i < kVisualThemes.size(); ++i) {
    if (kVisualThemes[i].theme == theme) {
      return &GetSuppliers()[i];
    }
  }
  return nullptr;
}

}  // namespace blanc
