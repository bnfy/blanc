// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#ifndef BLANC_BROWSER_UI_BROWSER_API_FIRST_LAUNCH_IMPORT_H_
#define BLANC_BROWSER_UI_BROWSER_API_FIRST_LAUNCH_IMPORT_H_

namespace blanc::browser_api {

// This state belongs to the replacement installation, across all its windows.
enum class ImportLaunchState { kFirst, kPending, kComplete, kDeclined, kNoSource };
enum class ImportLaunchAction { kQuiet, kRecordNoSource, kAskToQuit, kStart };

bool ShouldProbeImportSource(bool replacement, ImportLaunchState state);

ImportLaunchAction DecideFirstLaunchImport(bool replacement,
                                         ImportLaunchState state,
                                         bool source_present,
                                         bool electron_running);

}  // namespace blanc::browser_api
#endif  // BLANC_BROWSER_UI_BROWSER_API_FIRST_LAUNCH_IMPORT_H_
