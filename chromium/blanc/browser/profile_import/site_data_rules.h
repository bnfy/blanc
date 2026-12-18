// Copyright 2026 Bananify Creative. MIT; see LICENSE.
//
// Which parts of a Blanc 1.x profile folder are its sites' storage, and which
// rows in it belong to Blanc's own pages. Plain C++, so the unit tests run it
// with the system compiler (tools/profile-import-site-data.test.mjs).
#ifndef BLANC_BROWSER_PROFILE_IMPORT_SITE_DATA_RULES_H_
#define BLANC_BROWSER_PROFILE_IMPORT_SITE_DATA_RULES_H_

#include <array>
#include <optional>
#include <string>
#include <string_view>

namespace blanc::profile_import {

// Sites' storage folders, the same in Electron and Chromium. Session Storage
// is not among them: it belongs to open tabs, which are restored by address.
inline constexpr std::array<std::string_view, 5> kSiteFolders = {
    "Local Storage", "IndexedDB", "WebStorage", "Service Worker",
    "File System"};

// Whether an IndexedDB folder entry is a website's, rather than one of 1.x's
// own pages or its bundled uBlock Origin.
bool KeepIndexedDbEntry(std::string_view name);

// Mahjong's games, records and settings, the shortcuts a person hid from the
// Start Page and the folders open on the Favorites page were kept by pages at
// blanc:// addresses. The same pages are
// at chrome://blanc-prototype in 2.0: a Local Storage row of theirs is
// returned under that address, and any other row is nullopt.
std::optional<std::string> OwnPageRow(std::string_view key);

// The new address's bookkeeping rows, which Local Storage needs to find it.
inline constexpr std::string_view kOwnPagesMetaRow =
    "META:chrome://blanc-prototype";
inline constexpr std::string_view kOwnPagesAccessRow =
    "METAACCESS:chrome://blanc-prototype";
inline constexpr std::array<std::string_view, 3> kOldMetaRows = {
    "META:blanc://mahjong", "META:blanc://newtab", "META:blanc://bookmarks"};

}  // namespace blanc::profile_import

#endif  // BLANC_BROWSER_PROFILE_IMPORT_SITE_DATA_RULES_H_
