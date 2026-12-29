// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// Finding and opening Blanc Player, the Electron build that plays protected
// video beside Blanc 2.0 (design
// docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md).
// Mac: LaunchServices by bundle ID me.bnfy.blanc.player, skipping copies in
// the Trash or on read-only volumes. Windows: Player's per-user uninstall
// entry. Linux: a desktop entry with StartupWMClass=blanc-player whose
// program exists. Only http and https addresses are ever handed off.

#ifndef BLANC_BROWSER_UI_PLAYER_HANDOFF_H_
#define BLANC_BROWSER_UI_PLAYER_HANDOFF_H_

#include <optional>
#include <string>

#include "base/functional/callback.h"
#include "url/gurl.h"

namespace blanc::player {

// Whether Player is installed. On Windows and Linux the answer is the last
// lookup's, refreshed in the background (at most every 2 seconds); a change
// runs the callback set with SetBlancPlayerChangedCallback. The Mac answers
// at once. UI thread only.
bool BlancPlayerInstalled();
void SetBlancPlayerChangedCallback(base::RepeatingClosure changed);
// Starts a background lookup now (Windows and Linux; nothing on the Mac).
void RefreshBlancPlayer();

// Opens an http(s) address in Player. `done` runs on the UI thread with false
// when Player wasn't found, the address isn't http(s), or the launch reported
// an error.
void OpenInBlancPlayer(const GURL& url, base::OnceCallback<void(bool opened)> done);

// What a fresh lookup finds, for the test hooks: the app (Mac), the
// executable (Windows) or the desktop entry (Linux). Blocks; never launches.
std::optional<std::string> BlancPlayerLocationForTest();

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_HANDOFF_H_
