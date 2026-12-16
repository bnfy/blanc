// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_BROWSER_UI_COLOR_BLANC_COLOR_MIXER_H_
#define BLANC_BROWSER_UI_COLOR_BLANC_COLOR_MIXER_H_

#include "base/component_export.h"
#include "ui/color/color_provider_key.h"

namespace ui {
class ColorMixer;
}

namespace blanc {

enum class VisualTheme;

ui::ColorProviderKey::InitializerSupplier* GetColorSupplier(VisualTheme theme);

// Implemented in //ui/color:mixers so its lower-level system mixer needn't
// link Chrome, profile prefs or the browser's palette into other processes.
using SystemColorHook = void (*)(ui::ColorMixer&, const ui::ColorProviderKey&);
COMPONENT_EXPORT(COLOR) void SetSystemColorHook(SystemColorHook hook);

}  // namespace blanc

#endif  // BLANC_BROWSER_UI_COLOR_BLANC_COLOR_MIXER_H_
