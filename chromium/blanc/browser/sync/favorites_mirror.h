// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_BROWSER_SYNC_FAVORITES_MIRROR_H_
#define BLANC_BROWSER_SYNC_FAVORITES_MIRROR_H_

#include <map>
#include <optional>
#include <set>
#include <string>
#include <utility>
#include <vector>
#include "base/functional/function_ref.h"
#include "base/location.h"
#include "base/uuid.h"
#include "base/values.h"
#include "blanc/browser/sync/favorite_helpers.h"
#include "components/bookmarks/browser/bookmark_client.h"
#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"
#include "components/bookmarks/common/bookmark_metrics.h"

// The native side of the Sync runner's favorites.mirror (shims/favorites-mirror.js): what the
// folders under a fork's Favorites hold, and the changes the runner answers with. A folder's order
// and an empty folder live only in Chromium's bookmark model; the runner decides, this carries out.
namespace blanc::favorites {

// Every folder under `root`, and `root` itself, with its children in order. `carried` says whether
// Sync carries a favorite. What it doesn't carry is listed by id alone, so the runner knows the
// folder isn't empty and keeps that child's place. `run` names this browser process.
inline base::DictValue DescribeFolders(bookmarks::BookmarkModel* model, const bookmarks::BookmarkNode* root,
                                       const std::string& run,
                                       base::FunctionRef<bool(const bookmarks::BookmarkNode*)> carried) {
  base::ListValue folders;
  std::vector<const bookmarks::BookmarkNode*> waiting{root};
  while (!waiting.empty()) {
    const auto* folder = waiting.back();
    waiting.pop_back();
    base::ListValue children;
    for (const auto* child : ChildNodes(folder)) {
      base::DictValue entry;
      entry.Set("id", child->uuid().AsLowercaseString());
      if (!model->client()->IsNodeManaged(child)) {
        if (child->is_folder()) {
          entry.Set("folder", true);
          waiting.push_back(child);
        } else if (carried(child)) {
          entry.Set("url", child->url().spec());
        }
      }
      children.Append(std::move(entry));
    }
    base::DictValue described;
    described.Set("id", folder->uuid().AsLowercaseString());
    described.Set("name", base::UTF16ToUTF8(folder->GetTitle()));
    described.Set("children", std::move(children));
    folders.Append(std::move(described));
  }
  base::DictValue result;
  result.Set("run", run);
  result.Set("root", root->uuid().AsLowercaseString());
  result.Set("folders", std::move(folders));
  return result;
}

// Carries out the runner's answer to `described`. Returns whether all of it is done, which is when
// the runner may be told (favorites.mirrored). Does nothing when the folders have changed since
// they were described: a person was faster, and the next pass plans again.
inline bool ApplyMirror(bookmarks::BookmarkModel* model, const bookmarks::BookmarkNode* root,
                        const base::DictValue& described, const base::DictValue& answer,
                        base::FunctionRef<bool(const bookmarks::BookmarkNode*)> carried) {
  const std::string* run = described.FindString("run");
  if (!run || DescribeFolders(model, root, *run, carried) != described) return false;
  // The folders' own nodes. The steps below only add folders, take out ones that are looked up
  // once, and reorder, so these stay good.
  std::map<std::string, const bookmarks::BookmarkNode*> folders;
  std::vector<const bookmarks::BookmarkNode*> waiting{root};
  while (!waiting.empty()) {
    const auto* folder = waiting.back();
    waiting.pop_back();
    folders[folder->uuid().AsLowercaseString()] = folder;
    for (const auto* child : ChildNodes(folder))
      if (child->is_folder() && !model->client()->IsNodeManaged(child)) waiting.push_back(child);
  }

  bool done = true;
  // Orders first: they name exactly the children described.
  if (const auto* orders = answer.FindList("order")) {
    for (const auto& value : *orders) {
      const auto* order = value.GetIfDict();
      const std::string* id = order ? order->FindString("id") : nullptr;
      const auto* children = order ? order->FindList("children") : nullptr;
      const auto found = id ? folders.find(*id) : folders.end();
      if (found == folders.end() || !children) { done = false; continue; }
      std::map<std::string, const bookmarks::BookmarkNode*> held;
      for (const auto* child : ChildNodes(found->second)) held[child->uuid().AsLowercaseString()] = child;
      std::vector<const bookmarks::BookmarkNode*> ordered;
      for (const auto& child : *children) {
        auto node = child.is_string() ? held.extract(child.GetString()) : decltype(held)::node_type();
        if (node) ordered.push_back(node.mapped());
      }
      // Every child exactly once, or the folder stays as it is.
      if (!held.empty() || ordered.size() != children->size()) { done = false; continue; }
      model->ReorderChildren(found->second, ordered);
    }
  }
  // Innermost first, as the runner lists them, so a folder left empty by the one before it goes too.
  if (const auto* removes = answer.FindList("remove")) {
    for (const auto& value : *removes) {
      const auto found = value.is_string() ? folders.find(value.GetString()) : folders.end();
      if (found == folders.end() || found->second == root || !found->second->children().empty()) { done = false; continue; }
      const auto* folder = found->second;
      folders.erase(found);
      model->Remove(folder, bookmarks::metrics::BookmarkEditSource::kOther, FROM_HERE);
    }
  }
  if (const auto* creates = answer.FindList("create")) {
    for (const auto& value : *creates) {
      const auto path = value.is_string() ? StoredFolderPath(value.GetString()) : std::nullopt;
      if (!path || path->empty() || !FindOrCreateFolderPath(model, root, *path)) done = false;
    }
  }
  return done;
}

}  // namespace blanc::favorites
#endif  // BLANC_BROWSER_SYNC_FAVORITES_MIRROR_H_
