// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#ifndef BLANC_BROWSER_UI_PLAYER_INSTALL_KEY_H_
#define BLANC_BROWSER_UI_PLAYER_INSTALL_KEY_H_

#include <cstdint>

namespace blanc::player {

// No public download until the first release's signing key is pinned.
inline constexpr bool kPlayerInstallKeyPinned = false;
inline constexpr uint8_t kPlayerInstallPublicKey[32] = {};

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_INSTALL_KEY_H_
