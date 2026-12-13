// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#ifndef BLANC_BROWSER_UI_PLAYER_INSTALL_PLATFORM_H_
#define BLANC_BROWSER_UI_PLAYER_INSTALL_PLATFORM_H_

#include <atomic>
#include <memory>

#include "base/files/file_path.h"
#include "base/functional/callback.h"
#include "build/build_config.h"

namespace blanc::player {

#if BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN)
// Called on the UI thread. The directory must outlive the worker. Cancellation
// also reaches a worker already unpacking or verifying a package.
void InstallDownloadedPlayer(const base::FilePath& package,
                             base::OnceCallback<void(bool)> done,
                             std::shared_ptr<std::atomic_bool> cancelled = nullptr);
#if BUILDFLAG(IS_MAC)
bool CheckPlayerAppSignature(const base::FilePath& app);
#else
bool CheckPlayerInstallerSignature(const base::FilePath& exe);
#endif
#endif

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_INSTALL_PLATFORM_H_
