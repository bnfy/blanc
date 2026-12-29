// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// Blanc Player on Windows: its per-user installer (electron-builder's NSIS,
// build/player.config.cjs) writes an uninstall entry under a key fixed by its
// app ID, me.bnfy.blanc.player.

#include <windows.h>

#include "base/command_line.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/process/launch.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/win/registry.h"
#include "blanc/browser/ui/player_handoff_lookup.h"

namespace blanc::player {

// electron-builder's NSIS keys for appId me.bnfy.blanc.player: UUID v5 of the
// app ID in its namespace 50e065bc-3134-11e6-9bab-38c9862bdaf3
// (app-builder-lib NsisTarget.js, ELECTRON_BUILDER_NS_UUID). The uninstall
// entry names the app; the install key, Software\<guid>, holds its folder
// (templates/nsis/include/installer.nsh, registryAddInstallInfo). Pinned by
// chromium/tools/player-handoff.test.mjs.
constexpr wchar_t kPlayerUninstallKey[] =
    L"Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\00191a1f-3e00-50bf-8b77-4eb452c0a7ec";
constexpr wchar_t kPlayerInstallKey[] = L"Software\\00191a1f-3e00-50bf-8b77-4eb452c0a7ec";

std::optional<std::string> FindBlancPlayerBlocking() {
  base::win::RegKey uninstall(HKEY_CURRENT_USER, kPlayerUninstallKey, KEY_READ);
  std::wstring name;
  if (!uninstall.Valid() || uninstall.ReadValue(L"DisplayName", &name) != ERROR_SUCCESS ||
      !base::StartsWith(name, L"Blanc Player", base::CompareCase::SENSITIVE)) {
    return std::nullopt;
  }
  base::win::RegKey install(HKEY_CURRENT_USER, kPlayerInstallKey, KEY_READ);
  std::wstring location;
  if (!install.Valid() || install.ReadValue(L"InstallLocation", &location) != ERROR_SUCCESS) return std::nullopt;
  const base::FilePath exe = base::FilePath(location).Append(L"Blanc Player.exe");
  if (!base::PathExists(exe) || base::DirectoryExists(exe)) return std::nullopt;
  return base::WideToUTF8(exe.value());
}

// `"Blanc Player.exe" -- <address>`: Electron refuses a URL argument without
// the separator (its CVE-2018-1000006 guard; src/main/startup-urls.js).
bool LaunchBlancPlayerBlocking(const std::string& location, const GURL& url) {
  base::CommandLine command(base::FilePath(base::UTF8ToWide(location)));
  command.AppendArgNative(L"--");
  command.AppendArgNative(base::UTF8ToWide(url.spec()));
  base::LaunchOptions options;
  options.current_directory = base::FilePath(base::UTF8ToWide(location)).DirName();
  return base::LaunchProcess(command, options).IsValid();
}

}  // namespace blanc::player
