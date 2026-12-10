// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_ANDROID_BROWSER_FAVORITE_FOLDER_H_
#define BLANC_ANDROID_BROWSER_FAVORITE_FOLDER_H_

#include <string>

#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"

namespace blanc::android {

// The folder a favorite filed under `title` lives in on Android: the folder of that title directly
// under Mobile bookmarks, made if there is none, or Mobile bookmarks itself for no folder. Sync
// files a favorite from another device this way and the Favorites page's Move does too, so a moved
// favorite syncs to the folder it shows in. A desktop path ("Work › Clients") is one folder here.
inline const bookmarks::BookmarkNode* FavoriteFolder(bookmarks::BookmarkModel* model,
                                                     const std::u16string& title) {
  const bookmarks::BookmarkNode* parent = model->mobile_node();
  if (title.empty()) return parent;
  for (const auto& child : parent->children())
    if (child->is_folder() && child->GetTitle() == title) return child.get();
  return model->AddFolder(parent, parent->children().size(), title);
}

}  // namespace blanc::android

#endif  // BLANC_ANDROID_BROWSER_FAVORITE_FOLDER_H_
