// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_ANDROID_BROWSER_FAVORITE_FOLDER_H_
#define BLANC_ANDROID_BROWSER_FAVORITE_FOLDER_H_

#include <string>

#include "blanc/browser/sync/favorite_helpers.h"
#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"

namespace blanc::android {

// A favorite's folder on Android is a path, as on desktop and the iPhone (folder manager,
// December 2026): its names joined by " › " are real folders nested under Mobile bookmarks, where
// Android files every favorite. Sync, the Favorites page and the old Move picker all file by it.

// The meta-info key an Undo on the Favorites page stamps on a favorite it puts back, with the time
// in milliseconds: Sync publishes that favorite again even if its removal had already reached other
// devices.
inline constexpr char kFavoriteRestoredAtKey[] = "blanc.restoredAt";

// Brings folders saved before paths to the path rules once per run (a flat "Work › Clients" folder
// becomes Clients inside Work; two same-named folders in one place become one), whichever of Sync
// or the Favorites page sees the loaded model first.
inline void RepairFavoritesOnce(bookmarks::BookmarkModel* model) {
  static bool repaired = false;
  if (repaired || !model || !model->loaded()) return;
  repaired = true;
  blanc::favorites::NormalizeFavoriteFolders(model);
}

// The folder a stored path names under Mobile bookmarks, each missing name made at the end of its
// parent; Mobile bookmarks itself for "" or a path too long to store.
inline const bookmarks::BookmarkNode* FavoriteFolder(bookmarks::BookmarkModel* model,
                                                     const std::string& folder) {
  const auto path = blanc::favorites::StoredFolderPath(folder);
  if (!path || path->empty()) return model->mobile_node();
  const auto* node = blanc::favorites::FindOrCreateFolderPath(model, model->mobile_node(), *path);
  return node ? node : model->mobile_node();
}

// Whether `node` already sits at the stored path `folder` within its own top folder, each name
// compared without regard to case, so Sync moves only what really moved.
inline bool FavoriteIsIn(const bookmarks::BookmarkNode* node, const std::string& folder) {
  namespace fav = blanc::favorites;
  const auto want = fav::StoredFolderPath(folder);
  const auto* parent = node->parent();
  const auto have = parent ? fav::FolderPathOf(parent, fav::PermanentRootOf(parent)) : std::nullopt;
  if (!want || !have || want->size() != have->size()) return false;
  for (size_t i = 0; i < want->size(); ++i) {
    const auto a = fav::FavoriteFolderKey((*want)[i]);
    const auto b = fav::FavoriteFolderKey((*have)[i]);
    if (!a || !b || *a != *b) return false;
  }
  return true;
}

}  // namespace blanc::android

#endif  // BLANC_ANDROID_BROWSER_FAVORITE_FOLDER_H_
