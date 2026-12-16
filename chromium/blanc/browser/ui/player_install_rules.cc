// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#include "blanc/browser/ui/player_install_rules.h"

#include <cstdint>
#include <string_view>

namespace blanc::player {

bool InstallUrlAllowed(std::string_view url) {
  constexpr std::string_view prefix = "https://github.com/bnfy/blanc-player/releases/download/";
  if (!url.starts_with(prefix)) return false;
  // Check the original spelling before URL canonicalization. A release asset
  // has exactly two plain path components, the tag and the file name.
  const auto path = url.substr(prefix.size());
  const auto slash = path.find('/');
  const auto plain = [](std::string_view part) {
    return !part.empty() && !part.starts_with('.') && part.find("..") == std::string_view::npos &&
           part.find_first_not_of("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_.") ==
               std::string_view::npos;
  };
  return slash != std::string_view::npos && plain(path.substr(0, slash)) && plain(path.substr(slash + 1));
}

bool InstallSizeAllowed(uint64_t size) {
  return size > 0 && size <= 400 * 1024 * 1024;
}

bool InstallSha256Valid(std::string_view hex) {
  return hex.size() == 64 && hex.find_first_not_of("0123456789abcdef") == std::string_view::npos;
}

bool InstallVersionValid(std::string_view version) {
  int dots = 0;
  bool digit = false;
  for (char c : version) {
    if (c >= '0' && c <= '9') {
      digit = true;
    } else if (c == '.' && digit && dots < 2) {
      ++dots;
      digit = false;
    } else {
      return false;
    }
  }
  return dots == 2 && digit;
}

}  // namespace blanc::player
