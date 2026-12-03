// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#include "blanc/browser/ui/browser_api/first_launch_import.h"

namespace blanc::browser_api {

bool ShouldProbeImportSource(bool replacement, ImportLaunchState state) {
  return replacement && (state == ImportLaunchState::kFirst ||
                         state == ImportLaunchState::kPending);
}

ImportLaunchAction DecideFirstLaunchImport(bool replacement,
                                         ImportLaunchState state,
                                         bool source_present,
                                         bool electron_running) {
  using Action = ImportLaunchAction;
  using State = ImportLaunchState;
  if (!ShouldProbeImportSource(replacement, state))
    return Action::kQuiet;
  if (!source_present)
    return state == State::kFirst ? Action::kRecordNoSource : Action::kQuiet;
  return electron_running ? Action::kAskToQuit : Action::kStart;
}

}  // namespace blanc::browser_api
