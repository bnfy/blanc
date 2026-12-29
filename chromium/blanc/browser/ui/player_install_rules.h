// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#ifndef BLANC_BROWSER_UI_PLAYER_INSTALL_RULES_H_
#define BLANC_BROWSER_UI_PLAYER_INSTALL_RULES_H_

#include <cstdint>
#include <string_view>

namespace blanc::player {

bool InstallUrlAllowed(std::string_view url);
bool InstallSizeAllowed(uint64_t size);
bool InstallSha256Valid(std::string_view hex);
bool InstallVersionValid(std::string_view version);

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_INSTALL_RULES_H_
