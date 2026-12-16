// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
// Matching for Blanc's key layer (blanc_shortcuts.h), free of Chromium so the
// fork's unit suite compiles it with the system compiler
// (chromium/tools/shortcuts.test.mjs).
#ifndef BLANC_BROWSER_UI_BLANC_SHORTCUTS_MATCH_H_
#define BLANC_BROWSER_UI_BLANC_SHORTCUTS_MATCH_H_

#include <string_view>

#include "blanc/browser/ui/blanc_shortcuts_table.h"

namespace blanc::shortcuts {

// The id of the shortcut |modifiers| + |key| is on |platform|, or nullptr.
// |key| is a lower-case letter or digit, a punctuation character, or "left",
// "right", "up" or "down"; the modifiers must match exactly.
inline const char* Match(Platform platform, unsigned modifiers, std::string_view key) {
  for (const auto& shortcut : kShortcuts) {
    if (shortcut.platform == platform && shortcut.modifiers == modifiers && key == shortcut.key)
      return shortcut.id;
  }
  return nullptr;
}

// The first key |id| has on |platform| (its primary), or nullptr.
inline const Shortcut* Find(Platform platform, std::string_view id) {
  for (const auto& shortcut : kShortcuts) {
    if (shortcut.platform == platform && id == shortcut.id) return &shortcut;
  }
  return nullptr;
}

}  // namespace blanc::shortcuts

#endif  // BLANC_BROWSER_UI_BLANC_SHORTCUTS_MATCH_H_
