// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/android/browser/favorites_ops.h"

#include <algorithm>
#include <optional>
#include <set>

#include "base/location.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/uuid.h"
#include "components/bookmarks/browser/bookmark_client.h"
#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"
#include "components/bookmarks/common/bookmark_metrics.h"
#include "ui/base/models/tree_node_iterator.h"

namespace blanc::android::favorites_ops {
namespace {

namespace fav = blanc::favorites;
using bookmarks::BookmarkModel;
using bookmarks::BookmarkNode;

constexpr size_t kIdsLimit = 5000;     // desktop's favorites-page-args.js MAX_IDS
constexpr size_t kTitleMax = 500;      // bookmark-validate.js MAX_TITLE_LENGTH
constexpr size_t kAddressMax = 4096;   // bookmark-validate.js MAX_URL_LENGTH
constexpr auto kUser = bookmarks::metrics::BookmarkEditSource::kUser;
constexpr auto kAnyNode = BookmarkModel::NodeTypeForUuidLookup::kLocalOrSyncableNodes;

base::DictValue Ok() { return base::DictValue().Set("ok", true); }
base::DictValue Refused(const char* error) { return base::DictValue().Set("ok", false).Set("error", error); }

// Where Android files every favorite: Mobile bookmarks is the page's top level.
const BookmarkNode* Base(BookmarkModel* model) { return model->mobile_node(); }

bool Managed(BookmarkModel* model, const BookmarkNode* node) { return model->client()->IsNodeManaged(node); }

// A folder's name as a path segment, or for an unusable title the title itself.
std::u16string SegmentName(const BookmarkNode* node) {
  if (auto segment = fav::CleanSegment(node->GetTitle())) return *segment;
  const auto title = fav::TrimJavaScriptSpace(node->GetTitle());
  return title.empty() ? u"—" : title;
}

// Bookmarks bar and Other bookmarks, when they hold anything, each with the
// name the page shows it by: Chromium's title, made distinct from the top
// level's folders and from each other (" 2"), because the page finds a folder
// by its name. Blanc has no Google sign-in, so there are no account folders.
std::vector<std::pair<const BookmarkNode*, std::u16string>> FixedRoots(BookmarkModel* model) {
  std::vector<std::pair<const BookmarkNode*, std::u16string>> roots;
  std::set<std::u16string> taken;
  for (const auto& child : Base(model)->children()) {
    const auto segment = child->is_folder() ? fav::FolderSegment(child.get()) : std::nullopt;
    if (const auto key = segment ? fav::FavoriteFolderKey(*segment) : std::nullopt) taken.insert(*key);
  }
  for (const BookmarkNode* node : {static_cast<const BookmarkNode*>(model->bookmark_bar_node()),
                                   static_cast<const BookmarkNode*>(model->other_node())}) {
    if (!node || node->children().empty() || Managed(model, node)) continue;
    const std::u16string base = fav::CleanSegment(node->GetTitle()).value_or(u"Bookmarks");
    std::u16string name = base;
    for (int n = 2;; ++n) {
      const auto key = fav::FavoriteFolderKey(name);
      if (key && taken.insert(*key).second) break;
      name = base + u" " + base::NumberToString16(n);
    }
    roots.emplace_back(node, name);
  }
  return roots;
}

std::u16string ShownName(BookmarkModel* model, const BookmarkNode* node) {
  if (node->is_permanent_node())
    for (const auto& [root, name] : FixedRoots(model)) if (root == node) return name;
  return SegmentName(node);
}

// Under Bookmarks bar or Other bookmarks (or one of them itself).
bool IsFixed(BookmarkModel* model, const BookmarkNode* node) {
  return fav::PermanentRootOf(node) != Base(model);
}

// The page's folder argument: null or "" is the top level; any other string
// must be a valid path. Anything else is refused, never read as the top.
bool ReadPath(const base::Value& value, fav::FolderPath* out) {
  out->clear();
  if (value.is_none()) return true;
  if (!value.is_string() || value.GetString().size() > 800) return false;
  if (fav::TrimJavaScriptSpace(base::UTF8ToUTF16(value.GetString())).empty()) return true;
  auto path = fav::ValidFolderPath(value.GetString());
  if (!path) return false;
  *out = std::move(*path);
  return true;
}

// The folder a path names, or null.
const BookmarkNode* Resolve(BookmarkModel* model, const fav::FolderPath& path) {
  if (path.empty()) return Base(model);
  const BookmarkNode* node = fav::FindChildFolder(model, Base(model), path[0]);
  if (!node) {
    const auto key = fav::FavoriteFolderKey(path[0]);
    for (const auto& [root, shown] : FixedRoots(model)) {
      const auto name = fav::FavoriteFolderKey(shown);
      if (key && name && *key == *name) { node = root; break; }
    }
  }
  for (size_t i = 1; node && i < path.size(); ++i) node = fav::FindChildFolder(model, node, path[i]);
  return node;
}

// The path the page knows a folder by.
fav::FolderPath PathOf(BookmarkModel* model, const BookmarkNode* folder) {
  fav::FolderPath path;
  for (const auto* node = folder; node && node != Base(model) && node != model->root_node(); node = node->parent()) {
    path.insert(path.begin(), ShownName(model, node));
    if (node->is_permanent_node()) break;
  }
  return path;
}

std::string Joined(const fav::FolderPath& path) { return base::UTF16ToUTF8(fav::JoinPath(path)); }

// The longest " › a › b" a folder's sub-folders add to its own path.
size_t LongestBelow(const BookmarkNode* folder) {
  size_t longest = 0;
  for (const auto& child : folder->children()) {
    if (!child->is_folder()) continue;
    longest = std::max(longest, std::char_traits<char16_t>::length(fav::kPathSeparator) +
                                    SegmentName(child.get()).size() + LongestBelow(child.get()));
  }
  return longest;
}
// Whether `folder`, under the new path `to`, keeps every path within the limit.
bool Fits(const fav::FolderPath& to, const BookmarkNode* folder) {
  return fav::JoinPath(to).size() + LongestBelow(folder) <= fav::kFolderMaxLength;
}

bool IsWithin(const BookmarkNode* node, const BookmarkNode* ancestor) {
  for (; node; node = node->parent()) if (node == ancestor) return true;
  return false;
}

// Where a new or moved folder goes: after the last folder in `parent`.
size_t FolderInsertIndex(const BookmarkNode* parent) {
  size_t index = 0;
  for (size_t i = 0; i < parent->children().size(); ++i)
    if (parent->children()[i]->is_folder()) index = i + 1;
  return index;
}

const BookmarkNode* ByUuid(BookmarkModel* model, const base::Uuid& uuid) {
  return uuid.is_valid() ? model->GetNodeByUuid(uuid, kAnyNode) : nullptr;
}

// The favorite an id (bookmarks.list's lowercase uuid) names, or null.
const BookmarkNode* FavoriteById(BookmarkModel* model, const base::Value& id) {
  if (!id.is_string() || id.GetString().size() > 64) return nullptr;
  const BookmarkNode* node = ByUuid(model, base::Uuid::ParseLowercase(id.GetString()));
  return node && node->is_url() && !Managed(model, node) ? node : nullptr;
}

std::vector<const BookmarkNode*> ReadFavorites(BookmarkModel* model, const base::Value& ids) {
  std::vector<const BookmarkNode*> nodes;
  if (!ids.is_list()) return nodes;
  for (const auto& id : ids.GetList()) {
    if (nodes.size() >= kIdsLimit) break;
    const auto* node = FavoriteById(model, id);
    if (node && std::find(nodes.begin(), nodes.end(), node) == nodes.end()) nodes.push_back(node);
  }
  return nodes;
}

void CollectUrls(const BookmarkNode* node, std::vector<GURL>* urls) {
  for (const auto& child : node->children()) {
    if (child->is_url()) urls->push_back(child->url());
    else if (child->is_folder()) CollectUrls(child.get(), urls);
  }
}

base::DictValue FolderDict(BookmarkModel* model, const BookmarkNode* node, const fav::FolderPath& path,
                           bool fixed, const Icons& icons) {
  base::ListValue folders, favorites;
  // `at`: the child's place here, folders and favorites counted together, for "Your order".
  int at = 0;
  for (const auto& child : node->children()) {
    if (Managed(model, child.get())) continue;
    if (child->is_folder()) {
      fav::FolderPath inner = path;
      inner.push_back(SegmentName(child.get()));
      folders.Append(FolderDict(model, child.get(), inner, fixed, icons).Set("at", at++));
    } else if (child->is_url()) {
      const auto icon = icons.find(child->url().spec());
      favorites.Append(base::DictValue()
          .Set("id", child->uuid().AsLowercaseString())
          .Set("title", base::UTF16ToUTF8(child->GetTitle()))
          .Set("url", child->url().spec())
          .Set("favicon", icon != icons.end() && !icon->second.empty() ? base::Value(icon->second) : base::Value())
          .Set("addedAt", static_cast<double>(child->date_added().InMillisecondsSinceUnixEpoch()))
          .Set("at", at++));
    }
  }
  return base::DictValue()
      .Set("path", Joined(path))
      .Set("name", path.empty() ? std::string() : base::UTF16ToUTF8(path.back()))
      .Set("fixed", fixed)
      .Set("folders", std::move(folders))
      .Set("favorites", std::move(favorites));
}

// bookmark-validate.js editableAddress(): web pages only; a bare name such as
// example.com reads as https://; no name or password in the address.
std::optional<GURL> EditableAddress(const std::string& value) {
  const std::u16string typed = fav::TrimJavaScriptSpace(base::UTF8ToUTF16(value));
  if (typed.empty() || typed.size() > kAddressMax) return std::nullopt;
  for (const char16_t c : typed) if (fav::IsJavaScriptTrimSpace(c)) return std::nullopt;
  const std::string text = base::UTF16ToUTF8(typed);
  const size_t scheme_end = text.find("://");
  bool has_scheme = scheme_end != std::string::npos && scheme_end > 0 && base::IsAsciiAlpha(text[0]);
  for (size_t i = 1; has_scheme && i < scheme_end; ++i) {
    const char c = text[i];
    if (!base::IsAsciiAlphaNumeric(c) && c != '+' && c != '.' && c != '-') has_scheme = false;
  }
  const GURL url(has_scheme ? text : "https://" + text);
  if (!url.is_valid() || !url.SchemeIsHTTPOrHTTPS() || url.host().empty() || url.has_username() ||
      url.has_password() || url.spec().size() > kAddressMax)
    return std::nullopt;
  return url;
}

// Delete's record: everything inside `node`, each with its folder's path
// relative to the deleted folder, in tree order.
void RecordInside(const BookmarkNode* node, const fav::FolderPath& relative, UndoRecord* undo) {
  for (size_t i = 0; i < node->children().size(); ++i) {
    const BookmarkNode* child = node->children()[i].get();
    if (!child->is_folder() && !child->is_url()) continue;
    UndoRecord::Item item;
    item.uuid = child->uuid();
    item.is_folder = child->is_folder();
    item.title = child->GetTitle();
    if (child->is_url()) item.url = child->url();
    item.added = child->date_added();
    item.parent = relative;
    item.index = i;
    undo->items.push_back(std::move(item));
    if (child->is_folder()) {
      fav::FolderPath inner = relative;
      inner.push_back(SegmentName(child));
      RecordInside(child, inner, undo);
    }
  }
}

}  // namespace

UndoRecord::UndoRecord() = default;
UndoRecord::UndoRecord(UndoRecord&&) = default;
UndoRecord& UndoRecord::operator=(UndoRecord&&) = default;
UndoRecord::~UndoRecord() = default;

std::vector<GURL> FavoriteUrls(BookmarkModel* model) {
  std::vector<GURL> urls;
  if (!model || !model->loaded()) return urls;
  CollectUrls(Base(model), &urls);
  for (const auto& [root, name] : FixedRoots(model)) CollectUrls(root, &urls);
  return urls;
}

base::DictValue Tree(BookmarkModel* model, const Icons& icons) {
  fav::NormalizeFavoriteFolders(model);
  base::DictValue tree = FolderDict(model, Base(model), {}, false, icons);
  base::ListValue* folders = tree.FindList("folders");
  for (const auto& [root, name] : FixedRoots(model)) folders->Append(FolderDict(model, root, {name}, true, icons));
  return tree;
}

base::DictValue CreateFolder(BookmarkModel* model, const base::Value& parent_value, const base::Value& name) {
  fav::FolderPath parent_path;
  if (!ReadPath(parent_value, &parent_path) || !name.is_string()) return Refused("invalid");
  const auto segment = fav::CleanSegment(base::UTF8ToUTF16(name.GetString().substr(0, 800)));
  if (!segment) return Refused("invalid");
  const BookmarkNode* parent = Resolve(model, parent_path);
  if (!parent) return Refused("missing");
  if (IsFixed(model, parent)) return Refused("fixed");
  fav::FolderPath path = PathOf(model, parent);
  path.push_back(*segment);
  if (fav::JoinPath(path).size() > fav::kFolderMaxLength) return Refused("too-long");
  if (const BookmarkNode* found = fav::FindChildFolder(model, parent, *segment))
    return Ok().Set("path", Joined(PathOf(model, found))).Set("existed", true);
  const BookmarkNode* folder = model->AddFolder(parent, FolderInsertIndex(parent), *segment);
  if (!folder) return Refused("invalid");
  return Ok().Set("path", Joined(PathOf(model, folder))).Set("existed", false);
}

base::DictValue RenameFolder(BookmarkModel* model, const base::Value& path_value, const base::Value& name) {
  fav::FolderPath path;
  if (!ReadPath(path_value, &path) || path.empty() || !name.is_string()) return Refused("invalid");
  const auto segment = fav::CleanSegment(base::UTF8ToUTF16(name.GetString().substr(0, 800)));
  if (!segment) return Refused("invalid");
  const BookmarkNode* folder = Resolve(model, path);
  if (!folder) return Refused("missing");
  if (IsFixed(model, folder)) return Refused("fixed");
  if (!folder->is_folder() || folder->is_permanent_node() || Managed(model, folder)) return Refused("invalid");
  fav::FolderPath to = PathOf(model, folder->parent());
  to.push_back(*segment);
  if (!Fits(to, folder)) return Refused("too-long");
  if (const BookmarkNode* sibling = fav::FindChildFolder(model, folder->parent(), *segment, folder)) {
    fav::MergeFolderInto(model, folder, sibling, kUser);
    fav::NormalizeFavoriteFolders(model);
    return Ok().Set("path", Joined(PathOf(model, sibling)));
  }
  if (folder->GetTitle() != *segment) model->SetTitle(folder, *segment, kUser);
  return Ok().Set("path", Joined(to));
}

base::DictValue MoveFolder(BookmarkModel* model, const base::Value& path_value, const base::Value& parent_value) {
  fav::FolderPath path, parent_path;
  if (!ReadPath(path_value, &path) || path.empty() || !ReadPath(parent_value, &parent_path))
    return Refused("invalid");
  const BookmarkNode* folder = Resolve(model, path);
  if (!folder) return Refused("missing");
  // Folders inside Bookmarks bar or Other bookmarks may move out; those two may not move at all.
  if (folder->is_permanent_node()) return Refused("fixed");
  if (!folder->is_folder() || Managed(model, folder)) return Refused("invalid");
  const BookmarkNode* parent = Resolve(model, parent_path);
  if (!parent) return Refused("missing");
  if (IsFixed(model, parent)) return Refused("fixed");
  if (IsWithin(parent, folder)) return Refused("cycle");
  if (parent == folder->parent()) return Ok().Set("path", Joined(PathOf(model, folder)));
  fav::FolderPath to = PathOf(model, parent);
  to.push_back(SegmentName(folder));
  if (!Fits(to, folder)) return Refused("too-long");
  if (const BookmarkNode* same = fav::FindChildFolder(model, parent, SegmentName(folder), folder)) {
    fav::MergeFolderInto(model, folder, same, kUser);
    fav::NormalizeFavoriteFolders(model);
    return Ok().Set("path", Joined(PathOf(model, same)));
  }
  model->Move(folder, parent, FolderInsertIndex(parent));
  return Ok().Set("path", Joined(to));
}

base::DictValue RemoveFolder(BookmarkModel* model, const base::Value& path_value, UndoRecord* undo) {
  fav::FolderPath path;
  if (!ReadPath(path_value, &path) || path.empty()) return Refused("invalid");
  const BookmarkNode* folder = Resolve(model, path);
  if (!folder) return Refused("missing");
  if (IsFixed(model, folder)) return Refused("fixed");
  if (!folder->is_folder() || folder->is_permanent_node() || Managed(model, folder)) return Refused("invalid");
  const BookmarkNode* parent = folder->parent();
  size_t index = *parent->GetIndexOf(folder);
  UndoRecord record;
  record.kind = UndoRecord::Kind::kDelete;
  record.folder_uuid = folder->uuid();
  record.folder_parent_uuid = parent->uuid();
  record.folder_name = folder->GetTitle();
  record.folder_added = folder->date_added();
  record.folder_index = index;
  RecordInside(folder, {}, &record);
  // The folders already beside where its contents go, to tell afterwards which were merged away.
  std::vector<std::pair<base::Uuid, fav::FolderPath>> beside;
  ui::TreeNodeIterator<const BookmarkNode> around(parent);
  while (around.has_next()) {
    const BookmarkNode* node = around.Next();
    if (node->is_folder() && !IsWithin(node, folder)) beside.emplace_back(node->uuid(), PathOf(model, node));
  }
  while (!folder->children().empty()) model->Move(folder->children().front().get(), parent, index++);
  model->Remove(folder, kUser, FROM_HERE);
  fav::NormalizeFavoriteFolders(model);
  // Where everything ended up (a folder merged into a same-named one is gone).
  for (auto& item : record.items)
    if (const BookmarkNode* node = ByUuid(model, item.uuid)) item.left_in = node->parent()->uuid();
  for (const auto& [uuid, where] : beside) {
    if (ByUuid(model, uuid)) continue;
    if (const BookmarkNode* survivor = Resolve(model, where)) record.merged_into.insert(survivor->uuid());
  }
  if (undo) *undo = std::move(record);
  return Ok();
}

base::DictValue MoveFavorites(BookmarkModel* model, const base::Value& ids, const base::Value& folder) {
  fav::FolderPath path;
  if (!ReadPath(folder, &path) || !ids.is_list()) return Refused("invalid");
  const BookmarkNode* target = Resolve(model, path);
  if (!target) return Refused("missing");
  if (IsFixed(model, target)) return Refused("fixed");
  int moved = 0;
  for (const BookmarkNode* node : ReadFavorites(model, ids)) {
    if (node->parent() == target) continue;
    model->Move(node, target, target->children().size());
    ++moved;
  }
  return Ok().Set("moved", moved);
}

base::DictValue RemoveFavorites(BookmarkModel* model, const base::Value& ids, UndoRecord* undo) {
  if (!ids.is_list()) return Refused("invalid");
  UndoRecord record;
  record.kind = UndoRecord::Kind::kRemove;
  const auto nodes = ReadFavorites(model, ids);
  std::set<base::Uuid> removing;
  for (const BookmarkNode* node : nodes) removing.insert(node->uuid());
  for (const BookmarkNode* node : nodes) {
    UndoRecord::Item item;
    for (const auto& twin : model->GetNodesByURL(node->url()))
      if (!removing.contains(twin->uuid())) item.twins.insert(twin->uuid());
    item.uuid = node->uuid();
    item.title = node->GetTitle();
    item.url = node->url();
    item.added = node->date_added();
    item.parent = PathOf(model, node->parent());
    item.index = *node->parent()->GetIndexOf(node);
    item.left_in = node->parent()->uuid();
    item.fixed = IsFixed(model, node);
    record.items.push_back(std::move(item));
  }
  for (const BookmarkNode* node : nodes) model->Remove(node, kUser, FROM_HERE);
  if (undo && !nodes.empty()) *undo = std::move(record);
  return Ok().Set("removed", static_cast<int>(nodes.size()));
}

base::DictValue EditFavorite(BookmarkModel* model, const base::Value& id, const base::Value& changes) {
  if (!changes.is_dict()) return Refused("invalid");
  const BookmarkNode* node = FavoriteById(model, id);
  if (!node) return Refused("missing");
  const GURL from_url = node->url();
  const std::u16string from_title = node->GetTitle();
  GURL url = from_url;
  if (const std::string* typed = changes.GetDict().FindString("url");
      typed && fav::TrimJavaScriptSpace(base::UTF8ToUTF16(*typed)) != base::UTF8ToUTF16(from_url.spec())) {
    const auto address = EditableAddress(typed->substr(0, kAddressMax * 2));
    if (!address) return Refused("invalid-url");
    url = *address;
    // Sync matches favorites by address: two favorites may never share one.
    if (url != from_url && model->IsBookmarked(url)) return Refused("exists");
  }
  std::u16string title = from_title;
  if (const std::string* typed = changes.GetDict().FindString("title")) {
    title = fav::TrimJavaScriptSpace(base::UTF8ToUTF16(typed->substr(0, kTitleMax * 4)));
    if (title.size() > kTitleMax) title = fav::TrimJavaScriptSpace(title.substr(0, kTitleMax));
    if (title.empty()) title = base::UTF8ToUTF16(url.spec());
  }
  if (url != from_url) model->SetURL(node, url, kUser);
  if (title != from_title) model->SetTitle(node, title, kUser);
  return Ok().Set("url", url.spec()).Set("previousUrl", from_url.spec()).Set("title", base::UTF16ToUTF8(title));
}

// Whether everything inside `folder` is in `own`.
bool HoldsOnly(const BookmarkNode* folder, const std::set<base::Uuid>& own) {
  ui::TreeNodeIterator<const BookmarkNode> it(folder);
  while (it.has_next())
    if (!own.contains(it.Next()->uuid())) return false;
  return true;
}

base::DictValue Undo(BookmarkModel* model, const UndoRecord& undo) {
  const BookmarkNode::MetaInfoMap restored = {
      {kFavoriteRestoredAtKey, base::NumberToString(base::Time::Now().InMillisecondsSinceUnixEpoch())}};
  if (undo.kind == UndoRecord::Kind::kRemove) {
    // Each favorite goes back to its folder (that very folder if it's still there, else one made at
    // its path), unless it, or a favorite with its address saved since, is back already.
    std::vector<std::pair<const UndoRecord::Item*, const BookmarkNode*>> plan;
    for (const auto& item : undo.items) {
      if (ByUuid(model, item.uuid)) return Refused("stale");
      for (const auto& holder : model->GetNodesByURL(item.url))
        if (!item.twins.contains(holder->uuid())) return Refused("stale");
      // Bookmarks bar and Other bookmarks keep their ids even when emptied.
      const BookmarkNode* parent = item.left_in ? ByUuid(model, *item.left_in) : nullptr;
      if (!parent || !parent->is_folder()) parent = Resolve(model, item.parent);
      if (parent && IsFixed(model, parent) != item.fixed) parent = nullptr;
      // A folder gone from Bookmarks bar or Other bookmarks isn't made again.
      if (!parent && item.fixed) return Refused("stale");
      plan.emplace_back(&item, parent);
    }
    std::stable_sort(plan.begin(), plan.end(), [](const auto& a, const auto& b) { return a.first->index < b.first->index; });
    for (auto& [item, parent] : plan) {
      if (!parent) parent = fav::FindOrCreateFolderPath(model, Base(model), item->parent);
      if (!parent) continue;
      model->AddURL(parent, std::min(item->index, parent->children().size()), item->title, item->url, &restored,
                    item->added, item->uuid);
    }
    return Ok();
  }

  // Delete: the folder comes back in its place with what was inside it, unless it, or another
  // folder of its name, is there again, or anything that was inside has moved since. A folder of its
  // name that was inside it and moved up in its place (Work › Work) is its own, not another.
  const BookmarkNode* parent = ByUuid(model, undo.folder_parent_uuid);
  if (!parent || !parent->is_folder() || ByUuid(model, undo.folder_uuid)) return Refused("stale");
  if (const BookmarkNode* same = fav::FindChildFolder(model, parent, undo.folder_name)) {
    const bool own = std::any_of(undo.items.begin(), undo.items.end(), [&](const auto& item) {
      return item.is_folder && item.parent.empty() && item.uuid == same->uuid();
    });
    if (!own) return Refused("stale");
  }
  for (const auto& item : undo.items) {
    if (item.is_folder) continue;
    const BookmarkNode* node = ByUuid(model, item.uuid);
    if (!node || !item.left_in || node->parent()->uuid() != *item.left_in) return Refused("stale");
  }
  const BookmarkNode* folder = model->AddFolder(parent, std::min(undo.folder_index, parent->children().size()),
                                                undo.folder_name, nullptr, undo.folder_added, undo.folder_uuid);
  if (!folder) return Refused("stale");
  std::set<base::Uuid> own;
  for (const auto& item : undo.items) own.insert(item.uuid);
  for (const auto& item : undo.items) {
    const BookmarkNode* target = fav::FindFolderPath(model, folder, item.parent);
    if (!target) continue;
    const size_t index = std::min(item.index, target->children().size());
    const BookmarkNode* node = ByUuid(model, item.uuid);
    if (item.is_folder) {
      // A folder that moved up comes back as itself, with what it holds, unless another same-named
      // folder was merged into it (even an empty one) or it holds something from elsewhere: then,
      // like one merged away, it is made again and only its own favorites follow below.
      if (node && !IsWithin(node, folder) && !undo.merged_into.contains(node->uuid()) && HoldsOnly(node, own)) {
        model->Move(node, target, index);
      } else if (!fav::FindChildFolder(model, target, item.title)) {
        model->AddFolder(target, index, item.title, nullptr, item.added,
                         node ? std::optional<base::Uuid>() : std::optional<base::Uuid>(item.uuid));
      }
    } else if (node && node->parent() != target) {
      model->Move(node, target, index);
    }
  }
  return Ok();
}

}  // namespace blanc::android::favorites_ops
