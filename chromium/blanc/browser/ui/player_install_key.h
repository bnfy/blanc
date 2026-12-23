// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#ifndef BLANC_BROWSER_UI_PLAYER_INSTALL_KEY_H_
#define BLANC_BROWSER_UI_PLAYER_INSTALL_KEY_H_

#include <cstdint>

namespace blanc::player {

// The Ed25519 public key that signs https://blanc.day/player-install.json: the
// raw key in build/player-install-key.pub (tools/player-install-key.test.mjs).
inline constexpr bool kPlayerInstallKeyPinned = true;
inline constexpr uint8_t kPlayerInstallPublicKey[32] = {
    0x06, 0x1f, 0xf9, 0x67, 0x1e, 0x3a, 0xf4, 0x5f,
    0x03, 0x0c, 0x9f, 0x7a, 0xe8, 0x04, 0xe5, 0x0c,
    0x24, 0x89, 0x51, 0x59, 0xa9, 0x2e, 0xd3, 0xc5,
    0x8f, 0x64, 0xa6, 0x55, 0x9f, 0xf9, 0xa3, 0x1e};

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_INSTALL_KEY_H_
