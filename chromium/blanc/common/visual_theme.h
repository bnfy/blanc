// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_COMMON_VISUAL_THEME_H_
#define BLANC_COMMON_VISUAL_THEME_H_

#include <array>
#include <string>
#include <string_view>

#include "components/prefs/pref_service.h"

namespace blanc {

inline constexpr char kVisualThemePref[] = "blanc.appearance.visual_theme";
inline constexpr char kBlancThemeMigrated[] = "blanc.appearance.blanc_theme_migrated";
inline constexpr char kSurfaceStylePref[] = "blanc.appearance.surface_style";

enum class VisualTheme {
  kGolden,
  kChampagne,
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
    {VisualTheme::kGolden, "golden"},
    {VisualTheme::kChampagne, "champagne"},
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
  return VisualTheme::kGolden;
}

constexpr std::string_view VisualThemeId(VisualTheme theme) {
  for (const auto& entry : kVisualThemes) {
    if (entry.theme == theme)
      return entry.id;
  }
  return "golden";
}

constexpr VisualTheme ThemeFromSurfaceStyle(std::string_view style) {
  return style == "neutral" ? VisualTheme::kMonochrome : VisualTheme::kGolden;
}

constexpr const char* LegacySurfaceStyle(VisualTheme theme) {
  return theme == VisualTheme::kMonochrome ? "neutral" : "sunrise";
}

// The color provider can paint before the first window runs migration.
inline VisualTheme EffectiveTheme(const PrefService* prefs, std::string_view id) {
  if (prefs && prefs->FindPreference(kSurfaceStylePref) &&
      prefs->FindPreference(kVisualThemePref) &&
      !prefs->GetUserPrefValue(kVisualThemePref) &&
      prefs->GetString(kSurfaceStylePref) == "neutral")
    return VisualTheme::kMonochrome;
  if (prefs && id == "champagne" && prefs->FindPreference(kBlancThemeMigrated) &&
      !prefs->GetBoolean(kBlancThemeMigrated))
    return VisualTheme::kGolden;
  return ParseVisualTheme(id);
}

inline VisualTheme GetVisualTheme(PrefService* prefs) {
  if (!prefs)
    return VisualTheme::kGolden;
  return EffectiveTheme(prefs, prefs->GetString(kVisualThemePref));
}

// The theme id for pages Chromium draws outside WebUI, which name it in
// data-visual-theme (patch 0143). Blanc when `prefs` is missing or has
// no theme preference registered, as in some test profiles.
inline std::string_view PageVisualThemeId(const PrefService* prefs) {
  const PrefService::Preference* pref =
      prefs ? prefs->FindPreference(kVisualThemePref) : nullptr;
  const base::Value* value = pref ? pref->GetValue() : nullptr;
  return VisualThemeId(EffectiveTheme(
      prefs, value && value->is_string() ? std::string_view(value->GetString())
                                         : std::string_view()));
}

inline void SetVisualTheme(PrefService* prefs, VisualTheme theme) {
  prefs->SetBoolean(kBlancThemeMigrated, true);
  prefs->SetString(kVisualThemePref, std::string(VisualThemeId(theme)));
  prefs->SetString(kSurfaceStylePref, LegacySurfaceStyle(theme));
}

inline void MigrateVisualTheme(PrefService* prefs, std::string_view legacy) {
  if (!prefs->GetUserPrefValue(kVisualThemePref))
    SetVisualTheme(prefs, ThemeFromSurfaceStyle(legacy));
}

inline void MigrateVisualTheme(PrefService* prefs) {
  // Leave an unset profile unset so a late Neutral import can still win.
  // Unknown values belong to newer versions and must survive an upgrade.
  if (!prefs->GetBoolean(kBlancThemeMigrated)) {
    const auto* value = prefs->GetUserPrefValue(kVisualThemePref);
    if (value && value->is_string() && value->GetString() == "champagne")
      prefs->SetString(kVisualThemePref, "golden");
    prefs->SetBoolean(kBlancThemeMigrated, true);
  }
  if (prefs->GetUserPrefValue(kSurfaceStylePref))
    MigrateVisualTheme(prefs, prefs->GetString(kSurfaceStylePref));
}

static_assert(ParseVisualTheme("neutral") == VisualTheme::kGolden);
static_assert(ThemeFromSurfaceStyle("neutral") == VisualTheme::kMonochrome);
static_assert(ThemeFromSurfaceStyle("sunrise") == VisualTheme::kGolden);
static_assert(ThemeFromSurfaceStyle("") == VisualTheme::kGolden);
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
