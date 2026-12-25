// Copyright 2026 Bananify Creative. MIT; see LICENSE.
// The Android Favorites page's folder operations (folder manager, December
// 2026; docs/superpowers/specs/2026-12-10-android-favorites-folders-design.md).
// Desktop's favorites_page:: rules (utility_sheet_ops.inc) and error codes,
// rooted at Mobile bookmarks instead of Other bookmarks, where Android files
// every favorite. Bookmarks bar and Other bookmarks show as fixed folders:
// things can move out of them, nothing can be made or moved into them, and
// they and their folders can't be renamed or deleted.
//
// Paths cross the bridge as " › " strings; null or "" is the top level. Every
// call answers {ok: true, ...} or {ok: false, error} with error one of
// invalid, missing, too-long, cycle, exists, invalid-url, fixed or stale.
#ifndef BLANC_ANDROID_BROWSER_FAVORITES_OPS_H_
#define BLANC_ANDROID_BROWSER_FAVORITES_OPS_H_

#include <map>
#include <optional>
#include <set>
#include <string>
#include <utility>
#include <vector>

#include "base/time/time.h"
#include "base/uuid.h"
#include "base/values.h"
#include "blanc/android/browser/favorite_folder.h"
#include "blanc/browser/sync/favorite_helpers.h"
#include "url/gurl.h"

namespace bookmarks {
class BookmarkModel;
class BookmarkNode;
}  // namespace bookmarks

namespace blanc::android::favorites_ops {

// Favorite icons by page address, as data URLs, filled by the caller.
using Icons = std::map<std::string, std::string>;

// What one Remove or Delete changed, enough to put it back. Kept by the page
// handler for the last change only.
struct UndoRecord {
  UndoRecord();
  UndoRecord(UndoRecord&&);
  UndoRecord& operator=(UndoRecord&&);
  ~UndoRecord();

  struct Item {
    base::Uuid uuid;
    bool is_folder = false;
    std::u16string title;
    GURL url;
    base::Time added;
    // The folder it was in before, relative to the deleted folder (Delete) or
    // to the top level (Remove), and its place there.
    blanc::favorites::FolderPath parent;
    size_t index = 0;
    // Where the change left it: its parent's uuid (Delete), so Undo can tell
    // whether anything moved it since.
    std::optional<base::Uuid> left_in;
    // Remove: it was under Bookmarks bar or Other bookmarks, where Undo never
    // makes a missing folder again.
    bool fixed = false;
    // Remove: the other favorites that held its address then, which don't
    // stop Undo (one saved there since does).
    std::set<base::Uuid> twins;
  };

  enum class Kind { kRemove, kDelete };
  Kind kind = Kind::kRemove;
  // Delete: the folder, where it was, and everything that was inside it, in
  // tree order (each item after its folder).
  base::Uuid folder_uuid;
  base::Uuid folder_parent_uuid;
  std::u16string folder_name;
  base::Time folder_added;
  size_t folder_index = 0;
  // Remove: the favorites, each with its folder's uuid in left_in. Delete:
  // the folder's contents.
  std::vector<Item> items;
  // Delete: its folders that a folder already there was merged into, so Undo
  // makes them again rather than taking that folder with them.
  std::set<base::Uuid> merged_into;
};

// Every favorite's page address (for the caller's icon lookup).
std::vector<GURL> FavoriteUrls(bookmarks::BookmarkModel* model);

// tree(): {path, name, fixed, folders: [...], favorites: [...]}, each favorite
// {id, title, url, favicon, addedAt}; folders and favorites in model order, each
// with `at`, its place among both (Chromium's own folders have none).
// Brings folders to the path rules first (NormalizeFavoriteFolders).
base::DictValue Tree(bookmarks::BookmarkModel* model, const Icons& icons);

// createFolder(parent, name) → {ok, path, existed}.
base::DictValue CreateFolder(bookmarks::BookmarkModel* model, const base::Value& parent,
                             const base::Value& name);
// renameFolder(path, name) → {ok, path}; a sibling's name merges into it.
base::DictValue RenameFolder(bookmarks::BookmarkModel* model, const base::Value& path,
                             const base::Value& name);
// moveFolder(path, parent) → {ok, path}; a same-named folder there takes it in.
base::DictValue MoveFolder(bookmarks::BookmarkModel* model, const base::Value& path,
                           const base::Value& parent);
// removeFolder(path) → {ok}: its contents move up one level, into its place.
base::DictValue RemoveFolder(bookmarks::BookmarkModel* model, const base::Value& path,
                             UndoRecord* undo);
// move(ids, folder) → {ok, moved}: each favorite to the end of the folder.
base::DictValue MoveFavorites(bookmarks::BookmarkModel* model, const base::Value& ids,
                              const base::Value& folder);
// remove(id) / removeMany(ids) → {ok, removed}.
base::DictValue RemoveFavorites(bookmarks::BookmarkModel* model, const base::Value& ids,
                                UndoRecord* undo);
// edit(id, {title, url}) → {ok, url, previousUrl, title}. The address must be a
// web page no other favorite holds; a blank name becomes the address.
base::DictValue EditFavorite(bookmarks::BookmarkModel* model, const base::Value& id,
                             const base::Value& changes);
// undo() → {ok} or stale, when anything it would put back has moved since.
base::DictValue Undo(bookmarks::BookmarkModel* model, const UndoRecord& undo);

}  // namespace blanc::android::favorites_ops

#endif  // BLANC_ANDROID_BROWSER_FAVORITES_OPS_H_
