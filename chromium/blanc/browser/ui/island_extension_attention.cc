// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "blanc/browser/ui/island_extension_attention.h"

#include <utility>

#include "base/functional/bind.h"
#include "base/memory/weak_ptr.h"
#include "base/one_shot_event.h"
#include "base/scoped_observation.h"
#include "base/task/single_thread_task_runner.h"
#include "blanc/browser/ui/blanc_prototype_ui.h"
#include "blanc/common/menu_strings.h"
#include "chrome/browser/browser_process.h"
#include "chrome/browser/profiles/profile.h"
#include "extensions/browser/blocklist_extension_prefs.h"
#include "extensions/browser/disable_reason.h"
#include "extensions/browser/extension_prefs.h"
#include "extensions/browser/extension_prefs_observer.h"
#include "extensions/browser/extension_registry.h"
#include "extensions/browser/extension_registry_observer.h"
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

namespace {

class AttentionWatch final : public IslandExtensionAttentionWatch,
                             public extensions::ExtensionRegistryObserver,
                             public extensions::ExtensionPrefsObserver {
 public:
  AttentionWatch(Profile* original,
                 base::RepeatingCallback<void(std::u16string)> on_change)
      : profile_(original->GetWeakPtr()), on_change_(std::move(on_change)) {
    registry_.Observe(extensions::ExtensionRegistry::Get(original));
    prefs_.Observe(extensions::ExtensionPrefs::Get(original));
    // Disabled extensions restored at startup may never send a load event.
    extensions::ExtensionSystem::Get(original)->ready().Post(
        FROM_HERE, base::BindOnce(&AttentionWatch::ScheduleRefresh,
                                  weak_factory_.GetWeakPtr()));
  }

 private:
  void OnExtensionLoaded(content::BrowserContext*,
                         const extensions::Extension*) override {
    ScheduleRefresh();
  }
  void OnExtensionUnloaded(content::BrowserContext*,
                           const extensions::Extension*,
                           extensions::UnloadedExtensionReason) override {
    ScheduleRefresh();
  }
  void OnExtensionInstalled(content::BrowserContext*,
                            const extensions::Extension*, bool) override {
    ScheduleRefresh();
  }
  void OnExtensionUninstalled(content::BrowserContext*,
                              const extensions::Extension*,
                              extensions::UninstallReason) override {
    ScheduleRefresh();
  }
  void OnExtensionDisableReasonsChanged(const extensions::ExtensionId&,
                                        extensions::DisableReasonSet) override {
    ScheduleRefresh();
  }
  void OnExtensionPrefsUpdated(const extensions::ExtensionId& id) override {
    // Blocklist prefs can change while already off, without an unload.
    if (!registry_.GetSource()->enabled_extensions().Contains(id))
      ScheduleRefresh();
  }
  void OnShutdown(extensions::ExtensionRegistry*) override { Stop(); }
  void OnExtensionPrefsWillBeDestroyed(extensions::ExtensionPrefs*) override {
    Stop();
  }

  void Stop() {
    weak_factory_.InvalidateWeakPtrs();
    registry_.Reset();
    prefs_.Reset();
  }

  // A single operation can update prefs and move an extension between
  // registry sets. Read the settled state once, outside both notifications.
  void ScheduleRefresh() {
    if (pending_)
      return;
    pending_ = true;
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(&AttentionWatch::Refresh,
                                  weak_factory_.GetWeakPtr()));
  }

  void Refresh() {
    pending_ = false;
    if (!profile_ || !extensions::ExtensionSystem::Get(profile_.get())->is_ready())
      return;
    const bool attention = IslandExtensionsNeedAttention(profile_.get());
    if (attention_ == attention)
      return;
    attention_ = attention;
    const auto& labels =
        blanc::menu::ForLocale(g_browser_process->GetApplicationLocale());
    on_change_.Run(attention ? std::u16string(labels.extensions_attention)
                             : std::u16string());
  }

  const base::WeakPtr<Profile> profile_;
  const base::RepeatingCallback<void(std::u16string)> on_change_;
  bool pending_ = false;
  bool attention_ = false;
  base::ScopedObservation<extensions::ExtensionRegistry,
                          extensions::ExtensionRegistryObserver> registry_{this};
  base::ScopedObservation<extensions::ExtensionPrefs,
                          extensions::ExtensionPrefsObserver> prefs_{this};
  base::WeakPtrFactory<AttentionWatch> weak_factory_{this};
};

}  // namespace

std::unique_ptr<IslandExtensionAttentionWatch> IslandExtensionAttentionWatch::Create(
    Profile* profile, base::RepeatingCallback<void(std::u16string)> on_change) {
  return std::make_unique<AttentionWatch>(profile->GetOriginalProfile(),
                                          std::move(on_change));
}

}  // namespace blanc_prototype
