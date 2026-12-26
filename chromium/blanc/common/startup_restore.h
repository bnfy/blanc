// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#ifndef BLANC_COMMON_STARTUP_RESTORE_H_
#define BLANC_COMMON_STARTUP_RESTORE_H_

#include <utility>
#include <vector>

#include "base/functional/callback.h"
#include "base/location.h"
#include "base/no_destructor.h"
#include "base/task/single_thread_task_runner.h"

// On the Mac, Blanc restores the last session once the app has launched
// (baseline patch): its restore runs a nested loop, which must not be AppKit's
// first. Being the next task is not enough. Chromium's message pump runs
// tasks before AppKit launches the app (kMacPumpTasksBeforeFinishLaunching),
// and a link the system delivered to the restore's loop then found no handler
// of the app's, so macOS passed it on to the default browser. The restore
// therefore waits for the launch here, and what the system asks for before the
// restore waits for that, in order. UI thread only. Header-only so the startup
// code and the app controller share it.
namespace blanc {

struct StartupRestores {
  bool launched = false;
  int pending = 0;
  std::vector<base::OnceClosure> restores;
  std::vector<base::OnceClosure> waiting;
};

inline StartupRestores& GetStartupRestores() {
  static base::NoDestructor<StartupRestores> restores;
  return *restores;
}

inline bool StartupRestorePending() {
  return GetStartupRestores().pending > 0;
}

// Only while StartupRestorePending().
inline void AfterStartupRestore(base::OnceClosure closure) {
  GetStartupRestores().waiting.push_back(std::move(closure));
}

// Runs `restore` as a task of the main loop, once the app has launched. It
// must end with EndStartupRestore().
inline void RestoreAfterLaunch(base::OnceClosure restore) {
  auto& restores = GetStartupRestores();
  ++restores.pending;
  if (!restores.launched) {
    restores.restores.push_back(std::move(restore));
    return;
  }
  base::SingleThreadTaskRunner::GetCurrentDefault()->PostNonNestableTask(
      FROM_HERE, std::move(restore));
}

// The app controller: AppKit has launched the app, or it is quitting before
// that (a restore that never ran would keep the process alive).
inline void AppLaunched() {
  auto& restores = GetStartupRestores();
  restores.launched = true;
  for (auto& restore : std::exchange(restores.restores, {})) {
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostNonNestableTask(
        FROM_HERE, std::move(restore));
  }
}

// `run` is false when Blanc is quitting: nothing more opens.
inline void EndStartupRestore(bool run) {
  auto& restores = GetStartupRestores();
  if (--restores.pending > 0) {
    return;
  }
  auto waiting = std::exchange(restores.waiting, {});
  if (!run) {
    return;
  }
  for (auto& closure : waiting) {
    std::move(closure).Run();
  }
}

}  // namespace blanc

#endif  // BLANC_COMMON_STARTUP_RESTORE_H_
