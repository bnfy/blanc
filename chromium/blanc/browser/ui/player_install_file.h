// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#ifndef BLANC_BROWSER_UI_PLAYER_INSTALL_FILE_H_
#define BLANC_BROWSER_UI_PLAYER_INSTALL_FILE_H_

#include <cstddef>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>

#include "base/containers/span.h"
#include "url/gurl.h"

namespace blanc::player {

inline constexpr size_t kMaxInstallFileBytes = 64 * 1024;

struct PlayerInstallFile {
  std::string version;
  GURL url;
  uint64_t size;
  std::string sha256;
};

std::optional<PlayerInstallFile> ParsePlayerInstallFile(
    std::string_view bytes, std::string_view signature_base64,
    base::span<const uint8_t, 32> public_key, std::string_view platform_key);
const char* PlayerInstallPlatformKey();

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_INSTALL_FILE_H_
