// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#ifndef BLANC_BROWSER_UI_PLAYER_INSTALL_PLATFORM_H_
#define BLANC_BROWSER_UI_PLAYER_INSTALL_PLATFORM_H_

#include <atomic>
#include <memory>

#include "base/files/file_path.h"
#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "base/task/sequenced_task_runner.h"
#include "build/build_config.h"
#include "build/buildflag.h"

namespace blanc::player {

scoped_refptr<base::SequencedTaskRunner> PlayerInstallTaskRunner();

#if BUILDFLAG(IS_LINUX)
bool PlayerRepositoryPinned();
bool PackageKitPresent();
void PlayerInstallAvailabilityChanged();
void InstallPlayerPackage(base::RepeatingCallback<void(int)> progress, base::OnceCallback<void(bool)> done);
void CancelPlayerPackageInstall();
#endif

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
