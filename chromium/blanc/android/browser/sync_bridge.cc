// Copyright 2026 Bananify Creative. MIT; see LICENSE.

// Android's half of the sync runner: keys, the store directory and the network.

#include <initializer_list>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/android/callback_android.h"
#include "base/android/jni_array.h"
#include "base/android/jni_string.h"
#include "base/barrier_callback.h"
#include "base/base64.h"
#include "base/base_paths_android.h"
#include "base/command_line.h"
#include "base/functional/bind.h"
#include "base/functional/function_ref.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/no_destructor.h"
#include "base/path_service.h"
#include "base/scoped_observation.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/cancelable_task_tracker.h"
#include "base/time/time.h"
#include "base/uuid.h"
#include "base/values.h"
#include "blanc/android/browser/favorite_folder.h"
#include "blanc/android/browser/sync_start_data.h"
#include "blanc/android/sync_jni/SyncBridge_jni.h"
#include "blanc/browser/sync/favorites_mirror.h"
#include "blanc/services/blocker/blocker_proxy.h"
#include "blanc/services/sync_runner/sync_endpoint.h"
#include "blanc/services/sync_runner/sync_runner_proxy.h"
#include "chrome/browser/bookmarks/bookmark_model_factory.h"
#include "chrome/browser/browser_process.h"
#include "chrome/browser/favicon/favicon_service_factory.h"
#include "chrome/browser/net/system_network_context_manager.h"
#include "chrome/browser/profiles/profile.h"
#include "chrome/browser/profiles/profile_manager.h"
#include "components/bookmarks/browser/base_bookmark_model_observer.h"
#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"
#include "components/bookmarks/common/bookmark_metrics.h"
#include "components/favicon/core/favicon_service.h"
#include "components/favicon_base/favicon_types.h"
#include "components/keyed_service/core/service_access_type.h"
#include "components/version_info/version_info.h"
#include "services/network/public/cpp/shared_url_loader_factory.h"
#include "ui/base/models/tree_node_iterator.h"
#include "url/gurl.h"

namespace blanc {
namespace {
// Compiled out of release (blanc/config.gni): only a test build can point sync elsewhere.
std::string TestEndpoint() {
#if defined(BLANC_SYNC_TEST_HOOKS)
  return base::CommandLine::ForCurrentProcess()->GetSwitchValueASCII("blanc-sync-endpoint");
#else
  return std::string();
#endif
}

class AndroidSync : public SyncPlatform {
 public:
  base::FilePath StoreDir() override {
    base::FilePath dir;
    base::PathService::Get(base::DIR_ANDROID_APP_DATA, &dir);
    return dir.AppendASCII("blanc_sync");
  }
  std::string Endpoint() override {
    std::string test = TestEndpoint();
    return test.empty() ? kSyncEndpoint : test;
  }
  std::string ConfigJson() override {
    base::DictValue config;
    config.Set("platform", "android");
    config.Set("version", std::string(version_info::GetVersionNumber()));
    config.Set("deviceName", base::android::ConvertJavaStringToUTF8(Java_SyncBridge_deviceName(jni_zero::AttachCurrentThread())));
    config.Set("keyStore", true);
    std::string test = TestEndpoint();
    if (!test.empty()) {
      config.Set("testEndpoint", test);
      config.Set("env", base::DictValue().Set("BLANC_TEST", "1").Set("BLANC_TEST_SYNC_ENDPOINT", test));
    }
    return base::WriteJson(config).value_or("{}");
  }
  scoped_refptr<network::SharedURLLoaderFactory> UrlLoaderFactory() override {
    return g_browser_process->system_network_context_manager()->GetSharedURLLoaderFactory();
  }
  std::optional<std::vector<uint8_t>> Protect(const std::vector<uint8_t>& data) override {
    return Wrap(data, true);
  }
  std::optional<std::vector<uint8_t>> Unprotect(const std::vector<uint8_t>& data) override {
    return Wrap(data, false);
  }
  void OnEvent(const std::string& event, const std::string& json) override {
    JNIEnv* env = jni_zero::AttachCurrentThread();
    Java_SyncBridge_onEvent(env, base::android::ConvertUTF8ToJavaString(env, event),
                            base::android::ConvertUTF8ToJavaString(env, json));
  }

 private:
  std::optional<std::vector<uint8_t>> Wrap(const std::vector<uint8_t>& data, bool protect) {
    JNIEnv* env = jni_zero::AttachCurrentThread();
    auto input = base::android::ToJavaByteArray(env, data);
    auto output = protect ? Java_SyncBridge_protect(env, input) : Java_SyncBridge_unprotect(env, input);
    if (!output) return std::nullopt;
    std::vector<uint8_t> out;
    base::android::JavaByteArrayToByteVector(env, output, &out);
    return out;
  }
};
struct Lists {
  base::ListValue devices, sent;
};
Lists& StartLists() {
  static base::NoDestructor<Lists> lists;
  return *lists;
}

Profile* MainProfile() {
  Profile* profile = ProfileManager::GetLastUsedProfile();
  return profile ? profile->GetOriginalProfile() : nullptr;
}

bookmarks::BookmarkModel* Bookmarks() {
  Profile* profile = MainProfile();
  return profile ? BookmarkModelFactory::GetForBrowserContext(profile) : nullptr;
}

// Any change to Chromium's Favorites, however it's made, reaches ProfileSync.
class FavoritesWatch : public bookmarks::BaseBookmarkModelObserver {
 public:
  void Watch(bookmarks::BookmarkModel* model) {
    if (model && !observation_.IsObserving()) observation_.Observe(model);
  }
  void BookmarkModelChanged() override { Java_SyncBridge_onFavoritesChanged(jni_zero::AttachCurrentThread()); }
  void BookmarkModelLoaded(bool) override { BookmarkModelChanged(); }

 private:
  base::ScopedObservation<bookmarks::BookmarkModel, bookmarks::BookmarkModelObserver> observation_{this};
};

void ForEach(const base::DictValue& plan, const char* key, base::FunctionRef<void(const base::DictValue&)> run) {
  const base::ListValue* list = plan.FindList(key);
  if (!list) return;
  for (const base::Value& item : *list)
    if (item.is_dict()) run(item.GetDict());
}

// Sets "favicon" on each tab of phone.setTabs' arguments ([tabs, groups]) that has an icon in
// Chromium's local favicon database, as the 32px PNG shipping's sync carries (tabicons-model.js),
// then hands them on. Nothing is fetched. As on desktop, at most 256 icons: they share a 256 KB store.
void WithTabIcons(base::ListValue args, base::OnceCallback<void(base::ListValue)> then) {
  constexpr int kIconPixels = 32;
  constexpr size_t kMaxIcons = 256;
  Profile* profile = MainProfile();
  favicon::FaviconService* favicons =
      profile ? FaviconServiceFactory::GetForProfile(profile, ServiceAccessType::EXPLICIT_ACCESS) : nullptr;
  std::vector<std::pair<size_t, GURL>> pages;
  if (favicons && !args.empty() && args[0].is_list()) {
    const base::ListValue& tabs = args[0].GetList();
    for (size_t i = 0; i < tabs.size() && pages.size() < kMaxIcons; ++i) {
      const std::string* url = tabs[i].is_dict() ? tabs[i].GetDict().FindString("url") : nullptr;
      GURL page(url ? *url : std::string());
      if (page.SchemeIsHTTPOrHTTPS()) pages.emplace_back(i, std::move(page));
    }
  }
  if (pages.empty()) return std::move(then).Run(std::move(args));
  using Icon = std::pair<size_t, std::string>;
  const size_t count = pages.size();
  auto done = base::BarrierCallback<Icon>(
      count, base::BindOnce(
                 [](base::ListValue args, base::OnceCallback<void(base::ListValue)> then, std::vector<Icon> icons) {
                   for (auto& [i, icon] : icons) {
                     if (!icon.empty()) args[0].GetList()[i].GetDict().Set("favicon", std::move(icon));
                   }
                   std::move(then).Run(std::move(args));
                 },
                 std::move(args), std::move(then)));
  static base::NoDestructor<base::CancelableTaskTracker> tracker;
  for (const auto& [i, page] : pages) {
    const auto task = favicons->GetRawFaviconForPageURL(
        page, {favicon_base::IconType::kFavicon}, kIconPixels, /*fallback_to_host=*/false,
        base::BindOnce(
            [](size_t i, base::RepeatingCallback<void(Icon)> done, const favicon_base::FaviconRawBitmapResult& icon) {
              done.Run({i, icon.is_valid() ? "data:image/png;base64," + base::Base64Encode(*icon.bitmap_data)
                                           : std::string()});
            },
            i, done),
        tracker.get());
    if (task == base::CancelableTaskTracker::kBadTaskId) done.Run({i, std::string()});
  }
}
}  // namespace

// Each favorite with its folder's whole path ("Work › Clients", null at the top of its folder), as
// desktop and the iPhone hold it. `blocked` keeps Sync off a favorite it can't match one to one: an
// address saved more than once here (Sync matches by address) or a path longer than Sync stores,
// as desktop leaves such favorites alone. `addedAt` and an Undo's `restoredAt` (ms) let Sync tell a
// favorite saved again here from one removed elsewhere.
static jni_zero::ScopedJavaLocalRef<jstring> JNI_SyncBridge_FavoritesList(JNIEnv* env) {
  static base::NoDestructor<FavoritesWatch> watch;
  auto* model = Bookmarks();
  watch->Watch(model);
  if (!model || !model->loaded()) return nullptr;
  ::blanc::android::RepairFavoritesOnce(model);
  base::ListValue list;
  ui::TreeNodeIterator<const bookmarks::BookmarkNode> it(model->root_node());
  while (it.has_next()) {
    const bookmarks::BookmarkNode* node = it.Next();
    if (!node->is_url()) continue;
    const auto folder = ::blanc::favorites::FavoriteFolderPath(node);
    const bool blocked = !folder || model->GetNodesByURL(node->url()).size() > 1;
    base::DictValue entry;
    entry.Set("url", node->url().spec());
    entry.Set("title", base::UTF16ToUTF8(node->GetTitle()));
    entry.Set("folder", folder && !folder->empty() ? base::Value(*folder) : base::Value());
    entry.Set("addedAt", static_cast<double>(node->date_added().InMillisecondsSinceUnixEpoch()));
    if (blocked) entry.Set("blocked", true);
    std::string restored;
    int64_t restored_at = 0;
    if (node->GetMetaInfo(::blanc::android::kFavoriteRestoredAtKey, &restored) &&
        base::StringToInt64(restored, &restored_at))
      entry.Set("restoredAt", static_cast<double>(restored_at));
    list.Append(std::move(entry));
  }
  return base::android::ConvertUTF8ToJavaString(env, base::WriteJson(list).value_or("[]"));
}

// The one favorite with this address, or null when there is none or more than one (Sync leaves an
// address saved twice alone rather than change both).
static const bookmarks::BookmarkNode* OnlyFavorite(bookmarks::BookmarkModel* model, const std::string* url) {
  if (!url) return nullptr;
  const auto nodes = model->GetNodesByURL(GURL(*url));
  return nodes.size() == 1 ? nodes.begin()->get() : nullptr;
}

static void JNI_SyncBridge_FavoritesApply(JNIEnv* env, const jni_zero::JavaRef<jstring>& plan_json) {
  auto* model = Bookmarks();
  auto plan = base::JSONReader::ReadDict(base::android::ConvertJavaStringToUTF8(env, plan_json), base::JSON_PARSE_RFC);
  if (!model || !model->loaded() || !plan) return;
  ::blanc::android::RepairFavoritesOnce(model);
  ForEach(*plan, "add", [&](const base::DictValue& item) {
    const std::string* url = item.FindString("url");
    const std::string* title = item.FindString("title");
    const std::string* folder = item.FindString("folder");
    GURL address(url ? *url : std::string());
    if (!address.is_valid() || model->IsBookmarked(address)) return;
    const auto* parent = ::blanc::android::FavoriteFolder(model, folder ? *folder : std::string());
    model->AddURL(parent, parent->children().size(), base::UTF8ToUTF16(title ? *title : *url), address);
  });
  ForEach(*plan, "remove", [&](const base::DictValue& item) {
    if (const auto* node = OnlyFavorite(model, item.FindString("url")))
      model->Remove(node, bookmarks::metrics::BookmarkEditSource::kOther, FROM_HERE);
  });
  ForEach(*plan, "retitle", [&](const base::DictValue& item) {
    const std::string* title = item.FindString("title");
    const std::string* folder = item.FindString("folder");
    const auto* node = OnlyFavorite(model, item.FindString("url"));
    if (!node || !title) return;
    const std::u16string name = base::UTF8ToUTF16(*title);
    if (node->GetTitle() != name) model->SetTitle(node, name, bookmarks::metrics::BookmarkEditSource::kOther);
    // Compared before anything is made, so a name changed elsewhere never leaves an empty folder.
    const std::string path = folder ? *folder : std::string();
    if (::blanc::android::FavoriteIsIn(node, path)) return;
    const auto* parent = ::blanc::android::FavoriteFolder(model, path);
    if (node->parent() != parent) model->Move(node, parent, parent->children().size());
  });
}

// Whether Sync carries this favorite: what FavoritesList doesn't call blocked.
static bool CarriesFavorite(bookmarks::BookmarkModel* model, const bookmarks::BookmarkNode* favorite) {
  return ::blanc::favorites::FavoriteFolderPath(favorite) && model->GetNodesByURL(favorite->url()).size() == 1;
}

// The folders under Mobile bookmarks, where Android files every favorite. A favorite under Bookmarks
// bar or Other bookmarks syncs by its folder's name; the runner keeps its place in an order.
static jni_zero::ScopedJavaLocalRef<jstring> JNI_SyncBridge_FoldersDescribe(JNIEnv* env) {
  // Names this run of the app to the runner, which tells an order a person chose from one Chromium
  // never saved.
  static const base::NoDestructor<std::string> run(base::Uuid::GenerateRandomV4().AsLowercaseString());
  auto* model = Bookmarks();
  if (!model || !model->loaded()) return nullptr;
  ::blanc::android::RepairFavoritesOnce(model);
  const auto described = ::blanc::favorites::DescribeFolders(model, model->mobile_node(), *run,
      [&](const bookmarks::BookmarkNode* favorite) { return CarriesFavorite(model, favorite); });
  return base::android::ConvertUTF8ToJavaString(env, base::WriteJson(described).value_or("null"));
}

static jboolean JNI_SyncBridge_FoldersApply(JNIEnv* env, const jni_zero::JavaRef<jstring>& described_json,
                                            const jni_zero::JavaRef<jstring>& answer_json) {
  auto* model = Bookmarks();
  const auto described = base::JSONReader::ReadDict(base::android::ConvertJavaStringToUTF8(env, described_json), base::JSON_PARSE_RFC);
  const auto answer = base::JSONReader::ReadDict(base::android::ConvertJavaStringToUTF8(env, answer_json), base::JSON_PARSE_RFC);
  if (!model || !model->loaded() || !described || !answer) return false;
  return ::blanc::favorites::ApplyMirror(model, model->mobile_node(), *described, *answer,
      [&](const bookmarks::BookmarkNode* favorite) { return CarriesFavorite(model, favorite); });
}

// For the emulator checks only (test.favoritesSeed; a build without test hooks does nothing):
// {clear, items: [{root: "mobile" | "bar" | "other", folders: [names...], url?, title?}]}. Folder
// names are taken as they are, " › " included, and an address is added even when it's already
// saved, so a check can start from what an older build or another browser left behind.
static jboolean JNI_SyncBridge_FavoritesSeed(JNIEnv* env, const jni_zero::JavaRef<jstring>& seed_json) {
#if defined(BLANC_SYNC_TEST_HOOKS)
  auto* model = Bookmarks();
  auto seed = base::JSONReader::ReadDict(base::android::ConvertJavaStringToUTF8(env, seed_json), base::JSON_PARSE_RFC);
  if (!model || !model->loaded() || !seed) return false;
  const auto root = [&](const std::string* name) -> const bookmarks::BookmarkNode* {
    if (name && *name == "bar") return model->bookmark_bar_node();
    if (name && *name == "other") return model->other_node();
    return model->mobile_node();
  };
  if (seed->FindBool("clear").value_or(false)) {
    for (const bookmarks::BookmarkNode* top : {model->mobile_node(), model->bookmark_bar_node(), model->other_node()}) {
      while (!top->children().empty())
        model->Remove(top->children().back().get(), bookmarks::metrics::BookmarkEditSource::kOther, FROM_HERE);
    }
  }
  bool ok = true;
  // Each favorite a millisecond after the one before, in the seed's order, so Newest first has an
  // order to show (favorites added in one go would otherwise share a time).
  const base::Time start = base::Time::Now();
  int added = 0;
  ForEach(*seed, "items", [&](const base::DictValue& item) {
    const bookmarks::BookmarkNode* parent = root(item.FindString("root"));
    if (const base::ListValue* folders = item.FindList("folders")) {
      for (const base::Value& name : *folders) {
        if (!name.is_string()) { ok = false; return; }
        const std::u16string title = base::UTF8ToUTF16(name.GetString());
        const bookmarks::BookmarkNode* found = nullptr;
        for (const auto& child : parent->children()) {
          if (child->is_folder() && child->GetTitle() == title) { found = child.get(); break; }
        }
        parent = found ? found : model->AddFolder(parent, parent->children().size(), title);
      }
    }
    const std::string* url = item.FindString("url");
    if (!url) return;
    const std::string* title = item.FindString("title");
    const GURL address(*url);
    if (!address.is_valid()) { ok = false; return; }
    model->AddURL(parent, parent->children().size(), base::UTF8ToUTF16(title ? *title : *url), address,
                  nullptr, start + base::Milliseconds(added++));
  });
  return ok;
#else
  return false;
#endif
}

static jni_zero::ScopedJavaLocalRef<jstring> JNI_SyncBridge_CanonicalUrls(JNIEnv* env, const jni_zero::JavaRef<jstring>& urls_json) {
  base::ListValue out;
  if (auto urls = base::JSONReader::Read(base::android::ConvertJavaStringToUTF8(env, urls_json), base::JSON_PARSE_RFC); urls && urls->is_list()) {
    for (const base::Value& url : urls->GetList()) {
      GURL address(url.is_string() ? url.GetString() : std::string());
      out.Append(address.is_valid() ? address.spec() : std::string());
    }
  }
  return base::android::ConvertUTF8ToJavaString(env, base::WriteJson(out).value_or("[]"));
}

static void JNI_SyncBridge_SetStartData(JNIEnv* env, const jni_zero::JavaRef<jstring>& devices,
                                        const jni_zero::JavaRef<jstring>& sent) {
  auto read = [&](const jni_zero::JavaRef<jstring>& json) {
    auto value = base::JSONReader::Read(base::android::ConvertJavaStringToUTF8(env, json), base::JSON_PARSE_RFC);
    return value && value->is_list() ? std::move(value->GetList()) : base::ListValue();
  };
  StartLists().devices = read(devices);
  StartLists().sent = read(sent);
  SyncStartListsChanged();
}

void SyncSentAction(const std::string& id, bool open) {
  JNIEnv* env = jni_zero::AttachCurrentThread();
  Java_SyncBridge_sentAction(env, base::android::ConvertUTF8ToJavaString(env, id), open);
}

base::ListValue SyncRemoteDevices() {
  return StartLists().devices.Clone();
}

base::ListValue SyncSentItems() {
  return StartLists().sent.Clone();
}

static jboolean JNI_SyncBridge_BlockingEnabled(JNIEnv*) {
  return BlockingEnabled(MainProfile());
}
static void JNI_SyncBridge_SetBlockingEnabled(JNIEnv*, jboolean on) {
  SetBlockingEnabled(MainProfile(), on);
}

static void JNI_SyncBridge_WithTabIcons(JNIEnv* env, const jni_zero::JavaRef<jstring>& args_json,
                                        const jni_zero::JavaRef<JCallback<jstring>>& done) {
  const std::string json = base::android::ConvertJavaStringToUTF8(env, args_json);
  auto args = base::JSONReader::ReadList(json, base::JSON_PARSE_RFC);
  // The icons are optional, the tabs aren't: an empty list would read as every tab closed.
  if (!args) return base::android::RunStringCallbackAndroid(done, json);
  WithTabIcons(std::move(*args),
               base::BindOnce([](jni_zero::ScopedJavaGlobalRef<jobject> done, std::string json, base::ListValue args) {
                 base::android::RunStringCallbackAndroid(done, base::WriteJson(args).value_or(json));
               }, jni_zero::ScopedJavaGlobalRef<jobject>(env, done), json));
}

static void JNI_SyncBridge_Call(JNIEnv* env, const jni_zero::JavaRef<jstring>& method,
                                const jni_zero::JavaRef<jstring>& args,
                                const jni_zero::JavaRef<JCallback<jstring>>& done) {
  static base::NoDestructor<AndroidSync> platform;
  SetSyncPlatform(platform.get());
  jni_zero::ScopedJavaGlobalRef<jobject> callback(env, done);
  SyncCall(base::android::ConvertJavaStringToUTF8(env, method),
           base::android::ConvertJavaStringToUTF8(env, args),
           base::BindOnce([](jni_zero::ScopedJavaGlobalRef<jobject> done, bool ok, const std::string& result) {
             base::android::RunStringCallbackAndroid(
                 done, ok ? "{\"ok\":true,\"value\":" + result + "}"
                          : "{\"ok\":false,\"error\":" + base::WriteJson(base::Value(result)).value_or("\"\"") + "}");
           }, std::move(callback)));
}
}  // namespace blanc

DEFINE_JNI(SyncBridge)
