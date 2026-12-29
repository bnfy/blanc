// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#ifndef BLANC_BROWSER_UI_PLAYER_INSTALL_H_
#define BLANC_BROWSER_UI_PLAYER_INSTALL_H_

#include "base/functional/callback.h"
#include "blanc/buildflags.h"
#include "build/buildflag.h"

#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
#include "base/values.h"
#endif

namespace blanc::player {

// UI thread only. Each caller joins the current install and receives exactly
// one result. The caller owns the page, the install never owns a window.
enum class InstallStage { kIdle, kWorking, kFailed };
struct InstallStatus {
  InstallStage stage = InstallStage::kIdle;
  int percent = -1;
};

bool PlayerInstallSupported();
void StartPlayerInstall(base::OnceCallback<void(bool installed)> done);
void CancelPlayerInstall();
InstallStatus PlayerInstallStatus();
void SetPlayerInstallChangedCallback(base::RepeatingClosure changed);

#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
bool SetPlayerInstallTest(const base::DictValue& options, base::RepeatingClosure installed);
base::DictValue PlayerInstallStatusForTest();
#endif

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_INSTALL_H_
