// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// Blanc Player on Linux: an AppImage has no install record, so Player counts
// as installed when an AppImage integrator (Gear Lever, AppImageLauncher) has
// written a desktop entry for it, with StartupWMClass=blanc-player
// (build/player.config.cjs), whose program still exists.

#include <unistd.h>

#include <algorithm>
#include <vector>

#include "base/environment.h"
#include "base/files/file_enumerator.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/process/kill.h"
#include "base/process/launch.h"
#include "base/strings/string_split.h"
#include "blanc/browser/ui/player_handoff_lookup.h"
#include "blanc/browser/ui/player_handoff_rules.h"

namespace blanc::player {
namespace {

constexpr size_t kMaxEntryBytes = 64 * 1024;
// Any address does to check an entry; the real one replaces it at launch.
const char kProbeAddress[] = "https://player.invalid/";

std::vector<base::FilePath> ApplicationFolders() {
  std::unique_ptr<base::Environment> env = base::Environment::Create();
  std::vector<base::FilePath> folders;
  std::optional<std::string> data_home = env->GetVar("XDG_DATA_HOME");
  std::optional<std::string> home = env->GetVar("HOME");
  if (data_home && !data_home->empty()) {
    folders.push_back(base::FilePath(*data_home).Append("applications"));
  } else if (home && !home->empty()) {
    folders.push_back(base::FilePath(*home).Append(".local/share/applications"));
  }
  std::optional<std::string> data_dirs = env->GetVar("XDG_DATA_DIRS");
  const std::string dirs = data_dirs && !data_dirs->empty() ? *data_dirs : "/usr/local/share:/usr/share";
  for (const auto& dir : base::SplitString(dirs, ":", base::TRIM_WHITESPACE, base::SPLIT_WANT_NONEMPTY)) {
    folders.push_back(base::FilePath(dir).Append("applications"));
  }
  return folders;
}

// The program an entry runs: an absolute path, or a name found on PATH.
std::optional<base::FilePath> ExistingProgram(const std::string& program) {
  auto runnable = [](const base::FilePath& path) {
    return base::PathExists(path) && !base::DirectoryExists(path) && access(path.value().c_str(), X_OK) == 0;
  };
  if (program.empty()) return std::nullopt;
  if (program.front() == '/') {
    base::FilePath path(program);
    return runnable(path) ? std::optional(path) : std::nullopt;
  }
  if (program.find('/') != std::string::npos) return std::nullopt;
  std::optional<std::string> search = base::Environment::Create()->GetVar("PATH");
  for (const auto& dir : base::SplitString(search.value_or(""), ":", base::TRIM_WHITESPACE, base::SPLIT_WANT_NONEMPTY)) {
    base::FilePath path = base::FilePath(dir).Append(program);
    if (runnable(path)) return path;
  }
  return std::nullopt;
}

std::optional<std::vector<std::string>> CommandFromEntry(const base::FilePath& entry, const GURL& url) {
  std::string text;
  if (!base::ReadFileToStringWithMaxSize(entry, &text, kMaxEntryBytes)) return std::nullopt;
  std::optional<std::vector<std::string>> command = PlayerCommandFromDesktopEntry(text, url);
  if (!command || !ExistingProgram(command->front())) return std::nullopt;
  return command;
}

}  // namespace

std::optional<std::string> FindBlancPlayerBlocking() {
  for (const base::FilePath& folder : ApplicationFolders()) {
    base::FileEnumerator files(folder, /*recursive=*/false, base::FileEnumerator::FILES, "*.desktop");
    std::vector<base::FilePath> entries;
    for (base::FilePath file = files.Next(); !file.empty(); file = files.Next()) entries.push_back(file);
    std::sort(entries.begin(), entries.end());
    for (const base::FilePath& entry : entries) {
      if (CommandFromEntry(entry, GURL(kProbeAddress))) return entry.value();
    }
  }
  return std::nullopt;
}

bool LaunchBlancPlayerBlocking(const std::string& location, const GURL& url) {
  std::optional<std::vector<std::string>> command = CommandFromEntry(base::FilePath(location), url);
  if (!command) return false;
  base::LaunchOptions options;
  options.new_process_group = true;
  // A type-2 AppImage mounts itself through the setuid fusermount, which
  // no-new-privs forbids (Chromium's own xdg-open launch allows them too).
  options.allow_new_privs = true;
  base::Process process = base::LaunchProcess(*command, options);
  if (!process.IsValid()) return false;
  // An AppImage that hands off to a running Player exits 0 at once; one that
  // can't start exits nonzero quickly, which counts as a failed launch.
  int exit_code = 0;
  if (process.WaitForExitWithTimeout(base::Milliseconds(1500), &exit_code)) return exit_code == 0;
  base::EnsureProcessGetsReaped(std::move(process));
  return true;
}

}  // namespace blanc::player
