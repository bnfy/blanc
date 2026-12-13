// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_BROWSER_SYNC_DESKTOP_SYNC_SETTINGS_H_
#define BLANC_BROWSER_SYNC_DESKTOP_SYNC_SETTINGS_H_
#include <algorithm>
#include <array>
#include <string_view>
#include "base/values.h"
#include "blanc/browser/sync/sync_merge.h"
#include "blanc/common/visual_theme.h"
class Profile;
namespace blanc {
// Keep the pinned shipping inventory separate from fork-only settings.
inline constexpr auto kDesktopSettings = [] {
  std::array<sync_merge::SettingMapping, sync_merge::kSettings.size() + 1> all{};
  std::ranges::copy(sync_merge::kSettings, all.begin());
  all.back() = {"visualTheme", kVisualThemePref, sync_merge::SettingKind::kTheme};
  return all;
}();

// Omit unloaded, policy-controlled and unrepresentable native values.
base::DictValue ReadDesktopSyncSettings(Profile* profile);
bool SupportedDesktopSyncSetting(std::string_view key, const base::Value& value);
// Only mapped keys are considered. Search engine/template apply as
// one pair. The caller reads back to detect policy refusals / normalization.
void ApplyDesktopSyncSettings(Profile* profile, const base::DictValue& patch);
}  // namespace blanc
#endif
