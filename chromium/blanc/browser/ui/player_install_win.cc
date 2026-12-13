// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#include "blanc/browser/ui/player_install_platform.h"

#include <windows.h>
#include <softpub.h>
#include <wincrypt.h>
#include <wintrust.h>

#include <atomic>
#include <memory>
#include <string_view>
#include <utility>

#include "base/command_line.h"
#include "base/files/file.h"
#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/location.h"
#include "base/process/launch.h"
#include "base/process/process.h"
#include "base/task/task_traits.h"
#include "base/task/thread_pool.h"
#include "base/time/time.h"
#include "blanc/browser/ui/player_handoff.h"
#include "blanc/browser/ui/player_handoff_lookup.h"

namespace blanc::player {
namespace {

bool InstallBlocking(const base::FilePath& package, std::shared_ptr<std::atomic_bool> cancelled) {
  // Keep the file closed to writes and replacement from verification through launch.
  base::File lock(package, base::File::FLAG_OPEN | base::File::FLAG_READ | base::File::FLAG_WIN_EXCLUSIVE_WRITE);
  if (!lock.IsValid() || !CheckPlayerInstallerSignature(package) || (cancelled && cancelled->load())) return false;
  base::CommandLine command(package);
  command.AppendArgNative(L"/S");
  base::LaunchOptions options;
  options.current_directory = package.DirName();
  base::Process process = base::LaunchProcess(command, options);
  if (!process.IsValid()) return false;
  int code = -1;
  const auto deadline = base::TimeTicks::Now() + base::Minutes(5);
  while (!process.WaitForExitWithTimeout(base::Milliseconds(200), &code)) {
    if ((cancelled && cancelled->load()) || base::TimeTicks::Now() >= deadline) {
      process.Terminate(1, true);
      return false;
    }
  }
  return code == 0 && FindBlancPlayerBlocking().has_value();
}

}  // namespace

bool CheckPlayerInstallerSignature(const base::FilePath& exe) {
  WINTRUST_FILE_INFO file = {sizeof(file)};
  file.pcwszFilePath = exe.value().c_str();
  WINTRUST_DATA data = {sizeof(data)};
  data.dwUIChoice = WTD_UI_NONE;
  data.fdwRevocationChecks = WTD_REVOKE_WHOLECHAIN;
  data.dwUnionChoice = WTD_CHOICE_FILE;
  data.pFile = &file;
  data.dwStateAction = WTD_STATEACTION_VERIFY;
  GUID action = WINTRUST_ACTION_GENERIC_VERIFY_V2;
  const LONG trust = WinVerifyTrust(static_cast<HWND>(INVALID_HANDLE_VALUE), &action, &data);
  bool matches = false;
  if (trust == ERROR_SUCCESS && data.hWVTStateData) {
    auto* provider = WTHelperProvDataFromStateData(data.hWVTStateData);
    auto* signer = provider ? WTHelperGetProvSignerFromChain(provider, 0, FALSE, 0) : nullptr;
    auto* cert = signer ? WTHelperGetProvCertFromChain(signer, 0) : nullptr;
    if (cert && cert->pCert) {
      wchar_t name[256] = {};
      const DWORD length = CertGetNameStringW(cert->pCert, CERT_NAME_SIMPLE_DISPLAY_TYPE, 0, nullptr, name, 256);
      matches = length > 1 && std::wstring_view(name, length - 1) == L"Bananify Creative";
    }
  }
  data.dwStateAction = WTD_STATEACTION_CLOSE;
  WinVerifyTrust(static_cast<HWND>(INVALID_HANDLE_VALUE), &action, &data);
  return matches;
}

void InstallDownloadedPlayer(const base::FilePath& package, base::OnceCallback<void(bool)> done,
                             std::shared_ptr<std::atomic_bool> cancelled) {
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock(), base::WithBaseSyncPrimitives(), base::TaskShutdownBehavior::BLOCK_SHUTDOWN},
      base::BindOnce(&InstallBlocking, package, std::move(cancelled)),
      base::BindOnce([](base::OnceCallback<void(bool)> done, bool ok) {
        if (ok) RefreshBlancPlayer();
        std::move(done).Run(ok);
      }, std::move(done)));
}

}  // namespace blanc::player
