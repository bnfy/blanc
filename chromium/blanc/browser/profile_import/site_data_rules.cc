// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/browser/profile_import/site_data_rules.h"

#include <optional>
#include <string>
#include <string_view>

namespace blanc::profile_import {

namespace {

// A Local Storage row is "_<address>", a zero byte, one byte for the key's
// encoding (1 is Latin-1) and the key.
std::string RowPrefix(std::string_view address) {
  std::string prefix = "_";
  prefix.append(address);
  prefix.push_back('\0');
  return prefix;
}

}  // namespace

bool KeepIndexedDbEntry(std::string_view name) {
  return !name.starts_with("chrome-extension_") && !name.starts_with("blanc_");
}

std::optional<std::string> OwnPageRow(std::string_view key) {
  struct Rule {
    std::string_view address;
    std::string_view name;
    bool prefix;
  };
  static constexpr Rule kRules[] = {
      {"blanc://mahjong", "\x01mahjong.", true},
      {"blanc://newtab", "\x01" "blanc.billboard.hidden-top-sites.v1", false},
      {"blanc://bookmarks", "\x01" "favorites.manager.open", false},
      {"blanc://bookmarks", "\x01" "favorites.manager.selected", false},
  };
  for (const Rule& rule : kRules) {
    const std::string address = RowPrefix(rule.address);
    if (!key.starts_with(address)) {
      continue;
    }
    const std::string_view name = key.substr(address.size());
    if (rule.prefix ? name.starts_with(rule.name) : name == rule.name) {
      return RowPrefix("chrome://blanc-prototype").append(name);
    }
  }
  return std::nullopt;
}

}  // namespace blanc::profile_import
