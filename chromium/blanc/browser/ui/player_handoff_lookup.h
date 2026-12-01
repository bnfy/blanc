// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// What each platform file gives the shared lookup (player_handoff_lookup.cc)
// on Windows and Linux. Both block; call them on a MayBlock task.

#ifndef BLANC_BROWSER_UI_PLAYER_HANDOFF_LOOKUP_H_
#define BLANC_BROWSER_UI_PLAYER_HANDOFF_LOOKUP_H_

#include <optional>
#include <string>

#include "blanc/browser/ui/player_handoff.h"
#include "url/gurl.h"

namespace blanc::player {

// Where Player is (the executable on Windows, the desktop entry on Linux), or
// nullopt when it isn't installed.
std::optional<std::string> FindBlancPlayerBlocking();
// Launches Player at `location` with the address; false on failure.
bool LaunchBlancPlayerBlocking(const std::string& location, const GURL& url);

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_HANDOFF_LOOKUP_H_
