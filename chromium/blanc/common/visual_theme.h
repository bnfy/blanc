// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_COMMON_VISUAL_THEME_H_
#define BLANC_COMMON_VISUAL_THEME_H_

#include <array>
#include <string>
#include <string_view>

#include "components/prefs/pref_service.h"

namespace blanc {

inline constexpr char kVisualThemePref[] = "blanc.appearance.visual_theme";
inline constexpr char kSurfaceStylePref[] = "blanc.appearance.surface_style";

enum class VisualTheme {
  kChampagne,
  kGolden,
  kMonochrome,
  kMidnight,
  kSage,
  kTerracotta,
  kObsidian,
  kMutedBlues,
};

struct VisualThemeEntry {
  VisualTheme theme;
  std::string_view id;
};

inline constexpr std::array<VisualThemeEntry, 8> kVisualThemes = {{
    {VisualTheme::kChampagne, "champagne"},
    {VisualTheme::kGolden, "golden"},
    {VisualTheme::kMonochrome, "monochrome"},
    {VisualTheme::kMidnight, "midnight"},
    {VisualTheme::kSage, "sage"},
    {VisualTheme::kTerracotta, "terracotta"},
    {VisualTheme::kObsidian, "obsidian"},
    {VisualTheme::kMutedBlues, "muted-blues"},
}};

constexpr VisualTheme ParseVisualTheme(std::string_view id) {
  for (const auto& entry : kVisualThemes) {
    if (entry.id == id)
      return entry.theme;
  }
  return VisualTheme::kChampagne;
}

constexpr std::string_view VisualThemeId(VisualTheme theme) {
  for (const auto& entry : kVisualThemes) {
    if (entry.theme == theme)
      return entry.id;
  }
  return "champagne";
}

constexpr VisualTheme ThemeFromSurfaceStyle(std::string_view style) {
  return style == "neutral" ? VisualTheme::kMonochrome : VisualTheme::kChampagne;
}

constexpr const char* LegacySurfaceStyle(VisualTheme theme) {
  return theme == VisualTheme::kMonochrome ? "neutral" : "sunrise";
}

inline VisualTheme GetVisualTheme(PrefService* prefs) {
  if (!prefs)
    return VisualTheme::kChampagne;
  return ParseVisualTheme(prefs->GetString(kVisualThemePref));
}

// The theme id for pages Chromium draws outside WebUI, which name it in
// data-visual-theme (patch 0143). Champagne when `prefs` is missing or has
// no theme preference registered, as in some test profiles.
inline std::string_view PageVisualThemeId(const PrefService* prefs) {
  const PrefService::Preference* pref =
      prefs ? prefs->FindPreference(kVisualThemePref) : nullptr;
  const base::Value* value = pref ? pref->GetValue() : nullptr;
  return VisualThemeId(ParseVisualTheme(
      value && value->is_string() ? std::string_view(value->GetString())
                                  : std::string_view()));
}

inline void SetVisualTheme(PrefService* prefs, VisualTheme theme) {
  prefs->SetString(kVisualThemePref, std::string(VisualThemeId(theme)));
  prefs->SetString(kSurfaceStylePref, LegacySurfaceStyle(theme));
}

inline void MigrateVisualTheme(PrefService* prefs, std::string_view legacy) {
  if (!prefs->GetUserPrefValue(kVisualThemePref))
    SetVisualTheme(prefs, ThemeFromSurfaceStyle(legacy));
}

inline void MigrateVisualTheme(PrefService* prefs) {
  // An explicit Champagne counts, even though it equals the default. When
  // both are unset, use the registered default without preempting a legacy
  // profile import that can finish after the first window has opened.
  if (prefs->GetUserPrefValue(kSurfaceStylePref))
    MigrateVisualTheme(prefs, prefs->GetString(kSurfaceStylePref));
}

static_assert(ParseVisualTheme("neutral") == VisualTheme::kChampagne);
static_assert(ThemeFromSurfaceStyle("neutral") == VisualTheme::kMonochrome);
static_assert(ThemeFromSurfaceStyle("sunrise") == VisualTheme::kChampagne);
static_assert(ThemeFromSurfaceStyle("") == VisualTheme::kChampagne);
static_assert([] {
  for (const auto& [theme, id] : kVisualThemes) {
    if (ParseVisualTheme(id) != theme || VisualThemeId(theme) != id ||
        std::string_view(LegacySurfaceStyle(theme)) !=
            (id == "monochrome" ? "neutral" : "sunrise"))
      return false;
  }
  return true;
}());

}  // namespace blanc
#endif  // BLANC_COMMON_VISUAL_THEME_H_
