// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "blanc/browser/ui/island_extension_attention.h"

#include "chrome/browser/profiles/profile.h"
#include "extensions/browser/blocklist_extension_prefs.h"
#include "extensions/browser/disable_reason.h"
#include "extensions/browser/extension_prefs.h"
#include "extensions/browser/extension_registry.h"
#include "extensions/browser/extension_system.h"
#include "extensions/browser/management_policy.h"
#include "extensions/browser/ui_util.h"
#include "extensions/common/extension.h"
#include "extensions/common/manifest.h"

namespace blanc_prototype {

// Themes have their own controls in the Island, including inactive themes.
bool IslandExtensionVisible(const extensions::Extension& extension) {
  return !extensions::Manifest::IsComponentLocation(extension.location()) &&
         (extension.is_theme() ||
          extensions::ui_util::ShouldDisplayInExtensionSettings(extension));
}

std::string IslandExtensionReason(Profile* profile,
                                  const extensions::Extension& extension) {
  using namespace extensions::disable_reason;
  auto* registry = extensions::ExtensionRegistry::Get(profile);
  auto* prefs = extensions::ExtensionPrefs::Get(profile);
  const auto& id = extension.id();
  const auto reasons = prefs->GetDisableReasons(id);
  const bool enabled = registry->enabled_extensions().Contains(id);
  if (registry->blocklisted_extensions().Contains(id) ||
      reasons.contains(DISABLE_GREYLIST) ||
      (!enabled && extensions::blocklist_prefs::IsExtensionGreylisted(id, prefs)))
    return "blocklisted";
  if (registry->blocked_extensions().Contains(id) ||
      reasons.contains(DISABLE_BLOCKED_BY_POLICY) ||
      reasons.contains(DISABLE_UPDATE_REQUIRED_BY_POLICY) ||
      reasons.contains(DISABLE_PUBLISHED_IN_STORE_REQUIRED_BY_POLICY) ||
      reasons.contains(DISABLE_BLOCKED_BY_CLOUD_POLICY_CHECK))
    return "policy";
  if (reasons.contains(DISABLE_UNSUPPORTED_DEVELOPER_EXTENSION))
    return "developer";
  if (reasons.contains(DISABLE_UNSUPPORTED_MANIFEST_VERSION) ||
      reasons.contains(DISABLE_UNSUPPORTED_REQUIREMENT))
    return "unsupported";
  if (reasons.contains(DISABLE_CORRUPTED))
    return "corrupted";
  if (reasons.contains(DISABLE_PERMISSIONS_INCREASE))
    return "permissions";
  if (registry->terminated_extensions().Contains(id))
    return "crashed";
  if (!enabled && extensions::ExtensionSystem::Get(profile)->management_policy()
                      ->MustRemainDisabled(&extension, nullptr))
    return "policy";
  return "";
}

bool IslandExtensionsNeedAttention(Profile* profile) {
  auto* original = profile->GetOriginalProfile();
  const auto installed = extensions::ExtensionRegistry::Get(original)
                             ->GenerateInstalledExtensionsSet();
  for (const auto& extension : installed) {
    if (IslandExtensionVisible(*extension) &&
        !IslandExtensionReason(original, *extension).empty())
      return true;
  }
  return false;
}

}  // namespace blanc_prototype
