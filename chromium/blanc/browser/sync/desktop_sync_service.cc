// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/browser/sync/desktop_sync_service.h"

#include "blanc/common/test_launch.h"
#include <utility>
#include <algorithm>
#include <cmath>
#include <vector>
#include "base/command_line.h"
#include "base/auto_reset.h"
#include "base/files/file_enumerator.h"
#include "base/files/file_util.h"
#include "base/files/important_file_writer.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/logging.h"
#include "base/no_destructor.h"
#include "base/strings/utf_string_conversions.h"
#include "base/strings/string_util.h"
#include "base/task/single_thread_task_runner.h"
#include "base/task/thread_pool.h"
#include "base/time/time.h"
#include "base/uuid.h"
#include "blanc/browser/sync/desktop_sync_platform.h"
#include "blanc/browser/sync/desktop_sync_settings.h"
#include "blanc/browser/sync/favorite_helpers.h"
#include "blanc/browser/sync/favorites_mirror.h"
#include "blanc/browser/sync/sync_merge.h"
#include "blanc/browser/sync/runner_wait.h"
#include "chrome/browser/bookmarks/bookmark_model_factory.h"
#include "chrome/browser/browser_process.h"
#include "chrome/browser/profiles/keep_alive/profile_keep_alive_types.h"
#include "chrome/browser/profiles/profile.h"
#include "chrome/browser/profiles/profile_manager.h"
#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"
#include "components/bookmarks/common/bookmark_metrics.h"
#include "components/os_crypt/async/browser/os_crypt_async.h"
#include "components/prefs/pref_service.h"
#include "components/sync_device_info/local_device_info_util.h"
#include "content/public/browser/browser_thread.h"
#include "ui/base/clipboard/clipboard_buffer.h"
#include "ui/base/clipboard/scoped_clipboard_writer.h"
#include "url/gurl.h"
#include "build/build_config.h"
#if BUILDFLAG(IS_MAC)
#include <SystemConfiguration/SystemConfiguration.h>
#include "base/apple/scoped_cftyperef.h"
#include "base/strings/sys_string_conversions.h"
#endif

namespace blanc {
namespace {
constexpr size_t kMaxStateBytes = 32 * 1024 * 1024;
// The name this device publishes to its synced peers, as shipping's
// device-name.js picks it: a Mac goes by its computer name (System Settings,
// General, About; "MacBook Pro"), not Chromium's local host name
// ("MacBook-Pro"), at most 80 characters. Blocking: read on the thread pool.
std::string PublishedDeviceName() {
#if BUILDFLAG(IS_MAC)
  base::apple::ScopedCFTypeRef<CFStringRef> computer(
      SCDynamicStoreCopyComputerName(nullptr, nullptr));
  if (computer) {
    std::u16string name;
    base::TrimWhitespace(base::SysCFStringRefToUTF16(computer.get()), base::TRIM_ALL, &name);
    if (!name.empty()) return base::UTF16ToUTF8(name.substr(0, 80));
  }
#endif
  return syncer::GetPersonalizableDeviceNameBlocking();
}
base::DictValue EmptyState() {
  return base::DictValue().Set("version", 1).Set("account", "")
      .Set("consent", "pending").Set("seen", base::DictValue())
      .Set("incoming", base::DictValue()).Set("excluded", base::DictValue())
      .Set("settingsSeen", base::DictValue()).Set("settingsIncoming", base::DictValue());
}
// Sync off, or another account: nothing agreed about Favorites carries over.
// What this computer and the runner last agreed about settings does. The
// runner keeps its settings store through both, so a setting changed here
// meanwhile is this computer's newer word, not a difference to undo.
base::DictValue ClearedState(const base::DictValue& state, const std::string& account) {
  auto cleared = EmptyState();
  cleared.Set("account", account);
  if (const auto* seen = state.FindDict("settingsSeen")) cleared.Set("settingsSeen", seen->Clone());
  if (state.FindBool("blancThemeMigrated").value_or(false))
    cleared.Set("blancThemeMigrated", true);
  return cleared;
}
std::string Json(const base::Value& value) { return base::WriteJson(value).value_or("null"); }
std::string Json(const base::DictValue& value) { return base::WriteJson(value).value_or("{}"); }
std::string Args(base::Value value) { return base::WriteJson(base::ListValue().Append(std::move(value))).value_or("[]"); }
base::Value ValueAt(const base::DictValue& values, const std::string& key) {
  const auto* value = values.Find(key);
  return value ? value->Clone() : base::Value();
}
bool Equal(const base::Value* a, const base::Value* b) {
  return a && b ? *a == *b : (!a || a->is_none()) && (!b || b->is_none());
}
std::optional<sync_merge::Favorite> Favorite(const base::Value* value) {
  if (!value || !value->is_dict()) return std::nullopt;
  const auto* title = value->GetDict().FindString("title");
  const auto* folder = value->GetDict().FindString("folder");
  if (!title) return std::nullopt;
  // A folder is a path (F63); two spellings of one path are one folder.
  std::string folder_key;
  if (folder && !folder->empty()) {
    const auto path = favorites::StoredFolderPath(*folder);
    const auto key = path ? favorites::FavoriteFolderKey(favorites::JoinPath(*path)) : std::nullopt;
    if (key) folder_key = base::UTF16ToUTF8(*key);
    else folder_key = *folder;
  }
  return sync_merge::Favorite{*title, folder_key};
}
base::DictValue Record(const std::string& title, const std::string& folder) {
  // Match Chromium's title normalization (whitespace is not a desktop edit).
  const auto tidy = base::CollapseWhitespace(base::UTF8ToUTF16(title), false);
  return base::DictValue().Set("title", base::UTF16ToUTF8(tidy))
      .Set("folder", folder.empty() ? base::Value() : base::Value(folder));
}
bool ValidStoredFavorite(const base::Value& value) {
  if (value.is_none()) return true;
  if (!value.is_dict() || !value.GetDict().FindString("title")) return false;
  const auto* folder = value.GetDict().Find("folder");
  return folder && (folder->is_none() || (folder->is_string() &&
      favorites::StoredFolderPath(folder->GetString()).has_value()));
}
bool ValidStoredUrl(const std::string& url) {
  const GURL address(url);
  return address.is_valid() && address.SchemeIsHTTPOrHTTPS() && address.spec() == url;
}
// The addresses one pass is publishing, as {url, local} rows. A build before
// batching journaled one address at the top level; a pass of one still does,
// so that build reads it too.
std::optional<base::ListValue> OutgoingEntries(const base::DictValue& journal) {
  base::ListValue entries;
  if (const auto* list = journal.FindList("entries")) {
    entries = list->Clone();
  } else if (const auto* url = journal.FindString("url"); url && journal.Find("local")) {
    entries.Append(base::DictValue().Set("url", *url).Set("local", journal.Find("local")->Clone()));
  }
  if (entries.empty()) return std::nullopt;
  for (const auto& entry : entries)
    if (!entry.is_dict() || !entry.GetDict().FindString("url") || !entry.GetDict().Find("local")) return std::nullopt;
  return entries;
}
bool ValidOutgoing(const base::DictValue& journal) {
  const auto entries = OutgoingEntries(journal);
  const auto* payload = journal.FindDict("payload");
  const auto* items = payload ? payload->FindList("items") : nullptr;
  const auto* tombstones = payload ? payload->FindList("tombstones") : nullptr;
  if (!entries || !items || !tombstones || entries->size() > sync_merge::kFavoritesPerPass) return false;
  // Each journaled address has its own row in the payload, and nothing else is in it.
  size_t kept = 0, removed = 0;
  std::set<std::string> urls;
  for (const auto& row : *entries) {
    const auto& url = *row.GetDict().FindString("url");
    const auto& local = *row.GetDict().Find("local");
    if (!ValidStoredUrl(url) || !ValidStoredFavorite(local) || !urls.insert(url).second) return false;
    ++(local.is_none() ? removed : kept);
    bool found = false;
    for (const auto& entry : local.is_none() ? *tombstones : *items) {
      if (!entry.is_dict()) return false;
      const auto* wire = entry.GetDict().FindString("url");
      if (!wire || GURL(*wire).spec() != url) continue;
      const auto at = entry.GetDict().FindDouble(local.is_none() ? "deletedAt" : "updatedAt");
      if (!at || !std::isfinite(*at) || *at <= 0 || (!local.is_none() && Favorite(&entry) != Favorite(&local))) return false;
      found = true;
    }
    if (!found) return false;
  }
  if (items->size() != kept || tombstones->size() != removed) return false;
  return true;
}
bool ValidStateRecords(const base::DictValue& state) {
  for (auto [url, value] : *state.FindDict("seen"))
    if (!ValidStoredUrl(url) || value.is_none() || !ValidStoredFavorite(value)) return false;
  for (auto [url, value] : *state.FindDict("excluded"))
    if (!ValidStoredUrl(url) || !value.is_bool() || !value.GetBool()) return false;
  for (auto [url, value] : *state.FindDict("incoming")) {
    if (!ValidStoredUrl(url) || !value.is_dict()) return false;
    const auto* before = value.GetDict().Find("before");
    const auto* after = value.GetDict().Find("after");
    if (!before || !after || !ValidStoredFavorite(*before) || !ValidStoredFavorite(*after)) return false;
  }
  for (auto [key, value] : *state.FindDict("settingsSeen"))
    if (!SupportedDesktopSyncSetting(key, value)) return false;
  for (auto [key, value] : *state.FindDict("settingsIncoming")) {
    if (!value.is_dict()) return false;
    const auto* before = value.GetDict().Find("before");
    const auto* after = value.GetDict().Find("after");
    if (!before || !after || !SupportedDesktopSyncSetting(key, *before) ||
        !SupportedDesktopSyncSetting(key, *after)) return false;
  }
  if (const auto* outgoing = state.Find("settingsOutgoing")) {
    if (!outgoing->is_dict() || outgoing->GetDict().empty()) return false;
    for (auto [key, value] : outgoing->GetDict())
      if (!SupportedDesktopSyncSetting(key, value)) return false;
  }
  const auto* pending = state.Find("outgoing");
  if (!pending) return true;
  return pending->is_dict() && ValidOutgoing(pending->GetDict());
}
// The Electron profile importer stages Sync's stores beside the profile
// (blanc/browser/ui/profile_import.inc). They are taken up here, before the
// runner reads its stores, and only where this profile is not already
// syncing; a staging folder without its `ready` file was never finished and
// is left for the importer to rewrite. Each store is copied and checked, and
// sync.json, the one that turns Sync on, goes last; the staged copy is
// removed only once every store is in place, so a failed move is taken up
// again at the next launch.
bool AdoptImportedSyncFile(const base::FilePath& from, const base::FilePath& to) {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch() && to.BaseName().value() == FILE_PATH_LITERAL("sync.json") &&
      base::CommandLine::ForCurrentProcess()->HasSwitch("blanc-test-sync-adopt-fail")) return false;
#endif
  const base::FilePath temp = to.AddExtension(FILE_PATH_LITERAL("importing"));
  const bool moved = base::CopyFile(from, temp) && base::ReplaceFile(temp, to, nullptr) && base::ContentsEqual(from, to);
  if (!moved) base::DeleteFile(temp);
  return moved;
}
void AdoptImportedSyncStores(const base::FilePath& profile_dir) {
  const base::FilePath staging = profile_dir.AppendASCII("BlancSyncImport");
  if (!base::PathExists(staging.AppendASCII("ready"))) return;
  const base::FilePath live = profile_dir.AppendASCII("BlancSync");
  std::string text;
  if (base::ReadFileToStringWithMaxSize(live.AppendASCII("sync.json"), &text, 1024 * 1024)) {
    const auto current = base::JSONReader::ReadDict(text, base::JSON_PARSE_RFC);
    if (current && current->FindBool("enabled").value_or(false)) {
      base::DeletePathRecursively(staging);
      return;
    }
  }
  if (!base::CreateDirectory(live)) return;
  std::vector<base::FilePath> stores;
  base::FileEnumerator files(staging, false, base::FileEnumerator::FILES, FILE_PATH_LITERAL("*.json"));
  for (auto path = files.Next(); !path.empty(); path = files.Next()) stores.push_back(path);
  std::ranges::stable_partition(stores, [](const base::FilePath& p) { return p.BaseName().value() != FILE_PATH_LITERAL("sync.json"); });
  for (const auto& path : stores) {
    if (!AdoptImportedSyncFile(path, live.Append(path.BaseName()))) return;
  }
  base::DeletePathRecursively(staging);
}
std::optional<base::DictValue> ReadStateAfterImport(const base::FilePath& profile_dir, const base::FilePath& path);

std::optional<base::DictValue> ReadState(const base::FilePath& path) {
  if (!base::PathExists(path)) return EmptyState();
  std::string bytes;
  if (!base::ReadFileToStringWithMaxSize(path, &bytes, kMaxStateBytes)) return std::nullopt;
  auto state = base::JSONReader::ReadDict(bytes, base::JSON_PARSE_RFC);
  if (!state || state->FindInt("version") != 1 || !state->FindString("account") ||
      !state->FindString("consent")) return std::nullopt;
  for (const char* field : {"seen", "incoming", "excluded", "settingsSeen", "settingsIncoming"})
    if (!state->FindDict(field)) return std::nullopt;
  const auto& consent = *state->FindString("consent");
  if (consent != "pending" && consent != "accepted" && consent != "declined") return std::nullopt;
  if (!ValidStateRecords(*state)) return std::nullopt;
  return state;
}
std::optional<base::DictValue> ReadStateAfterImport(const base::FilePath& profile_dir, const base::FilePath& path) {
  AdoptImportedSyncStores(profile_dir);
  return ReadState(path);
}
bool WriteState(const base::FilePath& path, const std::string& bytes) {
  return bytes.size() <= kMaxStateBytes && base::CreateDirectory(path.DirName()) &&
         base::ImportantFileWriter::WriteFileAtomically(path, bytes);
}
// runner.flush flushes JS stores, but the existing host writer is asynchronous
// and only logs disk errors. Never call its response a durability receipt.
bool RunnerFileMatches(const base::FilePath& path, const base::DictValue& expected) {
  std::string bytes;
  if (!base::ReadFileToStringWithMaxSize(path, &bytes, kMaxStateBytes)) return false;
  auto actual = base::JSONReader::ReadDict(bytes, base::JSON_PARSE_RFC);
  if (!actual) return false;
  for (auto [key, value] : expected)
    if (!Equal(actual->Find(key), &value)) return false;
  return true;
}
// Every web favorite under `parent`, its `folder` the whole path below Other
// bookmarks (F63). One whose path can't be stored is listed and blocked.
void Collect(const bookmarks::BookmarkNode* parent, base::DictValue& rows, std::set<std::string>* blocked) {
  for (const bookmarks::BookmarkNode* child : blanc::favorites::ChildNodes(parent)) {
    if (child->is_folder()) Collect(child, rows, blocked);
    else if (child->url().SchemeIsHTTPOrHTTPS()) {
      const auto folder = favorites::FavoriteFolderPath(child);
      rows.Set(child->url().spec(), Record(base::UTF16ToUTF8(child->GetTitle()), folder.value_or("")));
      if (!folder) blocked->insert(child->url().spec());
    }
  }
}
}  // namespace

DesktopSyncService* DesktopSyncService::ForProfile(Profile* profile) {
  DCHECK_CURRENTLY_ON(content::BrowserThread::UI);
  if (!profile || profile->IsOffTheRecord() || !profile->IsRegularProfile() ||
      !g_browser_process || !g_browser_process->profile_manager() ||
      profile->GetPath() != g_browser_process->profile_manager()->user_data_dir().Append(ProfileManager::GetInitialProfileDir())) return nullptr;
  static base::NoDestructor<std::unique_ptr<DesktopSyncService>> service;
  if (!*service) service->reset(new DesktopSyncService(profile));
  // Reusing the singleton runner for a different/recreated profile requires a
  // process restart. Never silently bind its existing stores to another one.
  return (*service)->profile_ == profile ? service->get() : nullptr;
}
DesktopSyncService::DesktopSyncService(Profile* profile)
    : profile_(profile),
      state_path_(profile->GetPath().AppendASCII("BlancSyncDesktop").AppendASCII("state.json")),
      io_(base::ThreadPool::CreateSequencedTaskRunner({base::MayBlock(), base::TaskShutdownBehavior::BLOCK_SHUTDOWN})),
      run_(base::Uuid::GenerateRandomV4().AsLowercaseString()) {
  profile_observation_.Observe(profile);
  profile_keep_alive_ = std::make_unique<ScopedProfileKeepAlive>(
      profile, ProfileKeepAliveOrigin::kBackgroundMode);
  bookmarks_ = BookmarkModelFactory::GetForBrowserContext(profile);
  if (bookmarks_) {
    bookmark_observation_.Observe(bookmarks_);
    if (bookmarks_->loaded()) { std::set<std::string> blocked; last_local_ = LocalFavorites(&blocked); }
  }
  MigrateVisualTheme(profile->GetPrefs());
  pref_changes_.Init(profile->GetPrefs());
  for (const auto& mapping : kDesktopSettings) {
    if (!mapping.pref.empty() && profile->GetPrefs()->FindPreference(mapping.pref))
      pref_changes_.Add(mapping.pref, base::BindRepeating(&DesktopSyncService::Reconcile, weak_factory_.GetWeakPtr()));
  }
  io_->PostTaskAndReplyWithResult(FROM_HERE, base::BindOnce(ReadStateAfterImport, profile->GetPath(), state_path_),
      base::BindOnce(&DesktopSyncService::Loaded, weak_factory_.GetWeakPtr()));
}
DesktopSyncService::~DesktopSyncService() = default;
void DesktopSyncService::Loaded(std::optional<base::DictValue> state) {
  if (!state) { Fail("desktop-state-unreadable"); return; }
  state_ = std::move(*state);
  for (auto [url, value] : *state_.FindDict("incoming")) recovered_incoming_.insert(url);
  base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
      base::BindOnce(&PublishedDeviceName),
      base::BindOnce([](base::WeakPtr<DesktopSyncService> self, std::string name) {
        if (!self) return;
        if (!g_browser_process->os_crypt_async()) { self->Fail("keychain-unavailable"); return; }
        g_browser_process->os_crypt_async()->GetInstance(base::BindOnce(
            &DesktopSyncService::InitializePlatform, self, std::move(name)));
      }, weak_factory_.GetWeakPtr()));
}
void DesktopSyncService::InitializePlatform(std::string name, scoped_refptr<os_crypt_async::Encryptor> encryptor) {
  if (!encryptor || !encryptor->IsEncryptionAvailable()) { Fail("keychain-unavailable"); return; }
  platform_ = std::make_unique<DesktopSyncPlatform>(profile_, std::move(name), std::move(encryptor),
      base::BindRepeating(&DesktopSyncService::OnEvent, weak_factory_.GetWeakPtr()));
  SetSyncPlatform(platform_.get());
  ready_ = true;
  Call("sync.setForeground", "[true]", base::BindOnce([](bool, const std::string&) {}));
}
// The desktop-only entry accepts browser-owned tabs and bounded native PNGs.
// Renderer input must never reach this entry point; Android keeps phone.setTabs.
void DesktopSyncService::SetTabs(base::ListValue tabs, base::ListValue groups) {
  if (!ready_ || !profile_ || failed_ || timed_out_ || tabs_pending_) return;
  auto args = base::WriteJson(base::ListValue().Append(std::move(tabs)).Append(std::move(groups))).value_or("[]");
  if (args == tabs_sent_ && base::TimeTicks::Now() - tabs_sent_at_ < base::Seconds(30)) return;
  tabs_pending_ = true;
  Call("desktop.setTabs", args, base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, std::string args, bool ok, const std::string&) {
        if (!self) return;
        self->tabs_pending_ = false;
        if (ok) { self->tabs_sent_ = std::move(args); self->tabs_sent_at_ = base::TimeTicks::Now(); }
      }, weak_factory_.GetWeakPtr(), args));
}
void DesktopSyncService::Call(std::string method, std::string args_json, SyncCallback callback) {
  DCHECK_CURRENTLY_ON(content::BrowserThread::UI);
  if (!profile_ || failed_ || timed_out_) { std::move(callback).Run(false, "desktop-sync-unavailable"); return; }
  // Local views must remain available while a network operation waits for
  // its request window. These calls read the runner's current state; they do
  // not start network requests or change the account. The local preview may
  // capture current tab edits, as shipping does while a pass is on the wire.
  // Cold restore also checkpoints its local replay journal before views are
  // created; hiding a received Send is also an immediate local-store mutation.
  // Neither waits on network I/O. Account changes and network
  // passes stay on the serialized queue. Native inventory must also reach
  // the runner while that queue waits, or a capture can become minutes stale;
  // row acknowledgements and account checks remain in the desktop adapter.
  bool local_preview = false;
  if (method == "desktop.spaces.preview") {
    auto args = base::JSONReader::ReadList(args_json, base::JSON_PARSE_RFC);
    local_preview = args && args->size() == 1 && (*args)[0].is_dict() &&
        (*args)[0].GetDict().size() == 1 && (*args)[0].GetDict().FindBool("local").value_or(false);
  }
  bool native_inventory = false;
  if (method == "desktop.spaces.push") {
    auto args = base::JSONReader::ReadList(args_json, base::JSON_PARSE_RFC);
    native_inventory = args && args->size() == 1 && (*args)[0].is_dict() &&
        (*args)[0].GetDict().FindInt("revision").has_value() &&
        (*args)[0].GetDict().FindList("rows") && (*args)[0].GetDict().FindList("windows");
  }
  bool local_hide = false;
  if (method == "sync.hideSentItem") {
    auto args = base::JSONReader::ReadList(args_json, base::JSON_PARSE_RFC);
    local_hide = args && args->size() == 1 && (*args)[0].is_string() &&
        !(*args)[0].GetString().empty() && (*args)[0].GetString().size() <= 128;
  }
  const bool observation = args_json == "[]" && (method == "sync.status" ||
      method == "sync.cadenceForTest" || method == "desktop.spaces.status" || method == "desktop.spaces.snapshotForTest" ||
      method == "desktop.spaces.coldRestore" ||
      method == "sync.listRemoteDevices" || method == "sync.listSendTargets" ||
      method == "sync.listSentToThisDevice" || method == "desktop.closed.inbox");
  // Test launches only: freeing the runner's request window is local and
  // starts nothing, so it reaches the runner while a pass waits for that
  // window, as shipping v1.48.0's settleRequestsForTest frees it mid-pass.
  const bool test_window = method == "sync.resetRequestWindowForTest" && args_json == "[]" &&
      blanc::BlancTestLaunch();
  if (ready_ && (observation || local_preview || local_hide || native_inventory || test_window)) {
    SetSyncPlatform(platform_.get());
    auto reply = std::make_shared<SyncCallback>(std::move(callback));
    SyncCall(std::move(method), std::move(args_json), base::BindOnce(
        [](std::shared_ptr<SyncCallback> reply, bool ok, const std::string& value) {
          if (*reply) std::move(*reply).Run(ok, value);
        }, reply));
    base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
        base::BindOnce([](std::shared_ptr<SyncCallback> reply) {
          if (*reply) std::move(*reply).Run(false, "runner-timeout");
        }, reply), native_inventory ? base::Seconds(30) : base::Seconds(5));
    return;
  }
  requests_.push_back({std::move(method), std::move(args_json), std::move(callback)});
  Pump();
}
void DesktopSyncService::Pump() {
  if (!ready_ || running_ || failed_ || !profile_ || timed_out_) return;
  while (!requests_.empty() && sync_merge::WaitsOutsideLane(requests_.front().method)) {
    auto request = std::move(requests_.front()); requests_.pop_front();
    RunOutsideLane(std::move(request));
  }
  if (requests_.empty()) { Reconcile(); return; }
  running_ = true;
  auto request = std::move(requests_.front()); requests_.pop_front();
  const bool started = request.method == "sync.startNew";
  Run(std::move(request.method), std::move(request.args), base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, SyncCallback callback, bool started, bool ok, const std::string& value) {
        if (!self) { std::move(callback).Run(false, "profile-closed"); return; }
        // A refused start leaves Sync off, and Status() clears this again.
        if (ok && started) self->started_account_ = true;
        std::move(callback).Run(ok, value);
        self->Finish(true);
      }, weak_factory_.GetWeakPtr(), std::move(request.callback), started), false);
}
void DesktopSyncService::RunOutsideLane(Request request) {
  SetSyncPlatform(platform_.get());
  auto reply = std::make_shared<SyncCallback>(std::move(request.callback));
  std::erase_if(outside_replies_, [](const auto& each) { return !*each; });
  outside_replies_.push_back(reply);
  const auto deadline = base::TimeTicks::Now() + base::Milliseconds(sync_merge::kRunnerCallLimitMs);
  SyncCall(std::move(request.method), std::move(request.args), base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, std::shared_ptr<SyncCallback> reply, bool ok, const std::string& value) {
        if (*reply) std::move(*reply).Run(ok, value);
        // What it fetched is compared with this computer's now, not at the next look.
        if (self) self->Reconcile();
      }, weak_factory_.GetWeakPtr(), reply));
  base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
      base::BindOnce(&DesktopSyncService::CheckRunTimeout, weak_factory_.GetWeakPtr(),
          reply, deadline, true, sync_merge::RunnerBusy()), base::Seconds(30));
}
void DesktopSyncService::Run(std::string method, std::string args, SyncCallback callback, bool guard_account) {
  SetSyncPlatform(platform_.get());
  auto reply = std::make_shared<SyncCallback>(std::move(callback));
  active_reply_ = reply;
  const auto epoch = account_epoch_;
  const bool may_wait_for_budget = sync_merge::MayWaitForRunnerWindow(method);
  // A full pass spans several 60 s windows (including a full persisted
  // startup window and the requests reserved for foreground change checks).
  // This limit is never granted without a fresh responsive queue probe.
  const auto deadline = base::TimeTicks::Now() + base::Milliseconds(sync_merge::kRunnerCallLimitMs);
  SyncCall(std::move(method), std::move(args), base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, uint64_t epoch, bool guard_account,
         std::shared_ptr<SyncCallback> reply, bool ok, const std::string& value) {
        if (!self) { if (*reply) std::move(*reply).Run(false, "profile-closed"); return; }
        if (!*reply) { self->timed_out_ = false; self->Reconcile(); return; }
        std::move(*reply).Run(ok && (!guard_account || epoch == self->account_epoch_), value);
      }, weak_factory_.GetWeakPtr(), epoch, guard_account, reply));
  base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
      base::BindOnce(&DesktopSyncService::CheckRunTimeout, weak_factory_.GetWeakPtr(),
          reply, deadline, may_wait_for_budget, sync_merge::RunnerBusy()), base::Seconds(30));
}
void DesktopSyncService::ExpireRun(std::shared_ptr<SyncCallback> reply) {
  if (!*reply) return;
  // One that waited beside the lane holds nothing up: only its caller is told.
  if (reply != active_reply_) {
    Notify("desktop-error", "\"runner-timeout\"");
    std::move(*reply).Run(false, "runner-timeout");
    return;
  }
  timed_out_ = true;
  // The late reply normally frees the lane. A call the runner never answers
  // would otherwise hold it until Blanc quits, with Sync still running behind
  // a Settings page that can only say it could not check.
  timed_out_at_ = base::TimeTicks::Now();
  idle_probes_ = 0;
  ++lane_probe_id_;
  lane_probe_.Start(FROM_HERE, base::Seconds(10), this, &DesktopSyncService::ProbeLane);
  Notify("desktop-error", "\"runner-timeout\"");
  std::move(*reply).Run(false, "runner-timeout");
  auto waiting = std::move(requests_);
  for (auto& request : waiting) std::move(request.callback).Run(false, "runner-timeout");
}
void DesktopSyncService::ProbeLane() {
  if (!timed_out_ || !profile_ || failed_) { lane_probe_.Stop(); return; }
  SetSyncPlatform(platform_.get());
  // Only the newest probe counts: answers a stopped runner held back arrive
  // together and are not two observations ten seconds apart.
  SyncCall("sync.sharedStatus", "[]", base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, uint64_t id, bool ok, const std::string& json) {
        if (!self || !self->timed_out_ || id != self->lane_probe_id_) return;
        auto state = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
        // No answer worth reading is no evidence: keep the lane.
        if (!state) { self->idle_probes_ = 0; return; }
        const bool idle = sync_merge::RunnerQueueIdle(
            state->FindInt("waiting").value_or(-1), state->FindInt("running").value_or(-1),
            state->FindBool("backoff").value_or(true));
        self->idle_probes_ = idle ? self->idle_probes_ + 1 : 0;
        if (!sync_merge::ReleaseTimedOutLane(self->idle_probes_,
                (base::TimeTicks::Now() - self->timed_out_at_).InMillisecondsF())) return;
        self->lane_probe_.Stop();
        self->timed_out_ = false;
        self->Reconcile();
      }, weak_factory_.GetWeakPtr(), ++lane_probe_id_));
}
void DesktopSyncService::CheckRunTimeout(std::shared_ptr<SyncCallback> reply,
    base::TimeTicks deadline, bool may_wait_for_budget, sync_merge::RunnerBusy busy) {
  if (!*reply) return;
  if (!may_wait_for_budget || base::TimeTicks::Now() >= deadline) {
    ExpireRun(reply); return;
  }
  // Bypass this service's serialized mutation queue only for the runner's
  // synchronous, read-only scheduler status. A stopped runner still fails in
  // five seconds; a healthy one can legitimately wait for its persisted quota.
  auto answered = std::make_shared<bool>(false);
  SyncCall("sync.sharedStatus", "[]", base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, std::shared_ptr<SyncCallback> reply,
         base::TimeTicks deadline, sync_merge::RunnerBusy busy, std::shared_ptr<bool> answered,
         bool ok, const std::string& json) {
        if (!self || !*reply || *answered) return;
        *answered = true;
        auto state = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
        const auto wait = state ? sync_merge::RunnerQueueWait(
            state->FindInt("waiting").value_or(-1), state->FindInt("running").value_or(-1),
            state->FindDouble("windowFreesAt").value_or(0),
            base::Time::Now().InMillisecondsFSinceUnixEpoch(),
            (deadline - base::TimeTicks::Now()).InMillisecondsF(), busy)
            : sync_merge::RunnerWait();
        if (wait.ms <= 0) { self->ExpireRun(reply); return; }
        base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
            base::BindOnce(&DesktopSyncService::CheckRunTimeout, self, reply, deadline, true, wait.busy),
            base::Milliseconds(static_cast<int64_t>(std::ceil(wait.ms))));
      }, weak_factory_.GetWeakPtr(), reply, deadline, busy, answered));
  base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
      base::BindOnce([](base::WeakPtr<DesktopSyncService> self,
          std::shared_ptr<SyncCallback> reply, std::shared_ptr<bool> answered) {
        if (!self || *answered || !*reply) return;
        *answered = true;
        self->ExpireRun(reply);
      }, weak_factory_.GetWeakPtr(), reply, answered), base::Seconds(5));
}

void DesktopSyncService::AddObserver(Observer* observer) { observers_.AddObserver(observer); }
void DesktopSyncService::RemoveObserver(Observer* observer) { observers_.RemoveObserver(observer); }
size_t DesktopSyncService::PendingFirstUploadCount() const { return pending_uploads_.size(); }
size_t DesktopSyncService::UnsyncedFavoriteCount() const { return unsynced_favorites_; }
void DesktopSyncService::ConfirmFirstUpload(bool accept) {
  if (!ready_ || pending_uploads_.empty() || *state_.FindString("consent") != "pending") return;
  confirmation_ = accept;
  confirmed_urls_ = pending_uploads_;
  Reconcile();
}
void DesktopSyncService::Reconcile() {
  DCHECK_CURRENTLY_ON(content::BrowserThread::UI);
  if (!profile_ || failed_ || timed_out_) return;
  if (!ready_ || running_) { again_ = true; return; }
  if (!requests_.empty()) { Pump(); return; }
  timer_.Stop();
  running_ = true;
  again_ = false;
  Run("sync.status", "[]", base::BindOnce(&DesktopSyncService::Status, weak_factory_.GetWeakPtr()));
}
void DesktopSyncService::Status(bool ok, const std::string& json) {
  auto status = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
  if (!status || !status->FindBool("enabled").has_value()) { Finish(); return; }
  if (*status->FindBool("enabled")) {
    auto* local = g_browser_process->local_state();
    auto progress = local->GetDict("blanc.checklist.progress").Clone();
    if (!progress.FindBool("sync").value_or(false)) {
      progress.Set("sync", true);
      local->SetDict("blanc.checklist.progress", std::move(progress));
    }
  }
  if (last_status_json_ != json) {
    const bool first_status = last_status_json_.empty();
    last_status_json_ = json; Notify("status", json);
    if (first_status && *status->FindBool("enabled")) NoteDevicesForChecklist();
  }
  if (!*status->FindBool("enabled")) {
    if (!pending_uploads_.empty()) Notify("first-upload", "{\"count\":0}");
    pending_uploads_.clear(); confirmation_.reset(); offered_settings_.clear();
    started_account_ = false;
    unsynced_favorites_ = 0;
    auto off = ClearedState(state_, "");
    if (state_ != off) Commit(std::move(off), base::BindOnce(&DesktopSyncService::Finish, weak_factory_.GetWeakPtr(), false));
    else Finish();
    return;
  }
  // A fresh join has to finish its initial account read before absence can
  // mean a remote deletion or form the first-upload consent inventory.
  if (status->FindDouble("lastSyncedAt").value_or(0) <= 0) { Finish(); return; }
  Run("sync.sharedContext", "[]", base::BindOnce([](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string& json) {
    if (!self) return;
    auto context = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
    const auto* account = context ? context->FindString("accountId") : nullptr;
    if (!account || account->empty()) { self->Finish(); return; }
    if (*account != *self->state_.FindString("account")) {
      auto fresh = ClearedState(self->state_, *account);
      // A switch goes straight from one account to another, never through off:
      // the old one's upload question goes, and an account another device
      // started isn't one this computer did. Joining from off keeps the mark.
      const bool asked = !self->pending_uploads_.empty();
      if (!self->state_.FindString("account")->empty()) self->started_account_ = false;
      self->pending_uploads_.clear(); self->confirmation_.reset(); self->recovered_incoming_.clear(); self->applied_settings_.clear();
      self->offered_settings_.clear();
      if (asked) self->Notify("first-upload", "{\"count\":0}");
      self->Commit(std::move(fresh), base::BindOnce(&DesktopSyncService::Favorites, self));
    } else self->Favorites();
  }, weak_factory_.GetWeakPtr()));
}

base::DictValue DesktopSyncService::LocalFavorites(std::set<std::string>* blocked) const {
  base::DictValue rows;
  if (!bookmarks_ || !bookmarks_->loaded()) return rows;
  Collect(bookmarks_->other_node(), rows, blocked);
  for (auto [url, value] : rows) {
    const auto nodes = bookmarks_->GetNodesByURL(GURL(url));
    const auto* folder = value.GetDict().FindString("folder");
    if (nodes.size() != 1 || bookmarks_->client()->IsNodeManaged(nodes.front().get()) ||
        (folder && !favorites::StoredFolderPath(*folder))) blocked->insert(url);
  }
  return rows;
}
bool DesktopSyncService::ApplyFavorite(const std::string& url, const base::Value& desired) {
  if (!bookmarks_ || !bookmarks_->loaded() || !favorites::CanEditFavorites(profile_)) return false;
  const GURL address(url);
  if (!address.is_valid() || !address.SchemeIsHTTPOrHTTPS()) return false;
  const auto nodes = bookmarks_->GetNodesByURL(address);
  if (nodes.size() > 1) return false;
  const auto* node = nodes.empty() ? nullptr : nodes.front().get();
  if (node) {
    const auto* root = node;
    while (root->parent() && !root->is_permanent_node()) root = root->parent();
    if (root != bookmarks_->other_node() || bookmarks_->client()->IsNodeManaged(node)) return false;
  }
  base::AutoReset<bool> applying(&applying_, true);
  if (desired.is_none()) {
    if (node) bookmarks_->Remove(node, bookmarks::metrics::BookmarkEditSource::kOther, FROM_HERE);
    return true;
  }
  const auto entry = Favorite(&desired);
  if (!entry) return false;
  const bookmarks::BookmarkNode* parent = bookmarks_->other_node();
  const auto* folder = desired.GetDict().FindString("folder");
  if (folder && !folder->empty()) {
    const auto path = favorites::StoredFolderPath(*folder);
    if (!path) return false;
    parent = favorites::FindOrCreateFolderPath(bookmarks_, parent, *path);
  }
  if (!parent) return false;
  const auto title = base::UTF8ToUTF16(entry->title);
  if (!node) return bookmarks_->AddNewURL(parent, parent->children().size(), title, address) != nullptr;
  bookmarks_->SetTitle(node, title, bookmarks::metrics::BookmarkEditSource::kOther);
  if (node->parent() != parent) bookmarks_->Move(node, parent, parent->children().size());
  return true;
}
void DesktopSyncService::Favorites() {
  if (state_.FindDict("outgoing")) { ReplayOutgoing(); return; }
  if (!bookmarks_ || !bookmarks_->loaded() || !favorites::CanEditFavorites(profile_)) { Settings(); return; }
  Run("bookmarks.exportForSync", "[]", base::BindOnce(&DesktopSyncService::PlanFavorites, weak_factory_.GetWeakPtr()));
}
void DesktopSyncService::PlanFavorites(bool ok, const std::string& json) {
  auto remote = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
  if (!remote || !remote->FindList("items") || !remote->FindList("tombstones")) { Finish(); return; }
  std::set<std::string> blocked;
  auto local = LocalFavorites(&blocked);
  base::DictValue theirs, raw;
  for (const auto& item : *remote->FindList("items")) {
    if (!item.is_dict()) { Finish(); return; }
    const auto* url = item.GetDict().FindString("url");
    if (!url) { Finish(); return; }
    GURL address(*url);
    if (!address.is_valid() || !address.SchemeIsHTTPOrHTTPS()) continue;
    const auto key = address.spec();
    if (theirs.contains(key)) blocked.insert(key);  // two runner URLs canonicalize alike
    const auto* title = item.GetDict().FindString("title");
    const auto* folder = item.GetDict().FindString("folder");
    if (folder && !folder->empty() && !favorites::StoredFolderPath(*folder)) { blocked.insert(key); continue; }
    theirs.Set(key, Record(title && !title->empty() ? *title : key, folder ? *folder : ""));
    raw.Set(key, item.Clone());
    if (!local.contains(key) && !bookmarks_->GetNodesByURL(address).empty()) blocked.insert(key);
  }
  // Favorites left out of Sync, both ways: an address bookmarked more than
  // once, a managed bookmark, a folder path Sync cannot store. Nothing else
  // would tell the person, so the Sync page says how many.
  if (blocked.size() != unsynced_favorites_) {
    unsynced_favorites_ = blocked.size();
    Notify("unsynced", Json(base::DictValue().Set("count", static_cast<int>(unsynced_favorites_))));
  }
  auto next = state_.Clone();
  auto* seen = next.FindDict("seen");
  auto* incoming = next.FindDict("incoming");
  auto* excluded = next.FindDict("excluded");
  std::set<std::string> urls;
  for (const auto* rows : {&local, &theirs, seen, incoming})
    for (auto [url, value] : *rows) urls.insert(url);

  std::set<std::string> pending;
  if (*state_.FindString("consent") == "pending") {
    for (auto [url, value] : local)
      if (!theirs.contains(url) && !seen->contains(url) && !excluded->contains(url) && !blocked.contains(url)) pending.insert(url);
  }
  if (pending != pending_uploads_) {
    pending_uploads_ = std::move(pending);
    Notify("first-upload", Json(base::DictValue().Set("count", static_cast<int>(pending_uploads_.size()))));
  }
  if (confirmation_ && confirmed_urls_ != pending_uploads_) {
    // Consent was for the displayed inventory, not a silently enlarged set.
    confirmation_.reset();
    Notify("first-upload", Json(base::DictValue().Set("count", static_cast<int>(pending_uploads_.size()))));
  }
  if (confirmation_) {
    next.Set("consent", *confirmation_ ? "accepted" : "declined");
    if (!*confirmation_)
      for (const auto& url : pending_uploads_) excluded->Set(url, true);
    confirmation_.reset(); pending_uploads_.clear();
    Commit(std::move(next), base::BindOnce([](base::WeakPtr<DesktopSyncService> self) {
      if (!self) return;
      self->Notify("first-upload", "{\"count\":0}");
      self->Favorites();
    }, weak_factory_.GetWeakPtr()));
    return;
  }
  // Empty local inventory needs no confirmation. Once inventory is nonempty,
  // an answer applies only to the URLs displayed; additions while waiting are
  // included in the refreshed count before an answer is consumed.
  if (*next.FindString("consent") == "pending" && pending_uploads_.empty()) next.Set("consent", "accepted");

  left_out_ = blocked;
  for (auto [url, value] : *excluded) left_out_.insert(url);

  // Every address goes in this pass, up to kFavoritesPerPass each way, where
  // the first one that needed anything used to end it. What the account
  // changed is written first; what this computer publishes waits for the next
  // pass, 100 ms later.
  base::ListValue publish_entries;
  auto publish = base::DictValue().Set("items", base::ListValue()).Set("tombstones", base::ListValue());
  std::vector<FavoriteWrite> applies;
  for (const auto& url : urls) {
    if (blocked.contains(url) || excluded->contains(url)) continue;
    auto mine = ValueAt(local, url), other = ValueAt(theirs, url);
    if (!local.contains(url) && !bookmarks_->GetNodesByURL(GURL(url)).empty()) continue;
    bool recover = false;
    if (const auto* journal = incoming->FindDict(url)) {
      const auto* before = journal->Find("before");
      const auto* after = journal->Find("after");
      recover = sync_merge::RecoverFavoriteWrite(Favorite(&mine), Favorite(before), Favorite(after), local_changes_.contains(url));
      if (recovered_incoming_.contains(url) && Favorite(&mine) == Favorite(after)) {
        incoming->Remove(url); recovered_incoming_.erase(url);
      } else if (!recover && Favorite(&mine) != Favorite(after)) {
        incoming->Remove(url);  // an intentional subsequent local edit
      }
    }
    auto direction = recover ? sync_merge::Direction::kApplyRemote : sync_merge::FavoriteDirection(
        Favorite(&mine), Favorite(&other), Favorite(seen->Find(url)), false,
        *next.FindString("consent") != "pending");
    if (direction == sync_merge::Direction::kAskFirstUpload) continue;
    if (direction == sync_merge::Direction::kPublishLocal) {
      if (publish_entries.size() >= sync_merge::kFavoritesPerPass) continue;
      const double now = local_changes_.contains(url) ? local_changes_.at(url) : base::Time::Now().InMillisecondsFSinceUnixEpoch();
      const auto* original = raw.FindDict(url);
      const auto* wire_url = original ? original->FindString("url") : nullptr;
      if (mine.is_none()) {
        publish.FindList("tombstones")->Append(base::DictValue().Set("url", wire_url ? *wire_url : url).Set("deletedAt", now));
      } else {
        auto item = original ? original->Clone() : base::DictValue()
            .Set("url", url).Set("id", base::Uuid::GenerateRandomV4().AsLowercaseString())
            .Set("addedAt", now).Set("favicon", base::Value());
        item.Set("title", mine.GetDict().Find("title")->Clone());
        item.Set("folder", mine.GetDict().Find("folder")->Clone());
        item.Set("updatedAt", now);
        publish.FindList("items")->Append(std::move(item));
      }
      publish_entries.Append(base::DictValue().Set("url", url).Set("local", std::move(mine)));
      continue;
    }
    if (direction == sync_merge::Direction::kApplyRemote) {
      if (applies.size() >= sync_merge::kFavoritesPerPass) continue;
      incoming->Set(url, base::DictValue().Set("before", mine.Clone()).Set("after", other.Clone()));
      if (other.is_none()) seen->Remove(url); else seen->Set(url, other.Clone());
      applies.push_back({url, std::move(mine), std::move(other)});
      continue;
    }
    if (mine.is_none() && other.is_none()) {
      seen->Remove(url);
    } else if (Favorite(&mine) == Favorite(&other) && !seen->contains(url)) {
      seen->Set(url, mine.Clone());
      // Even a locally-created Favorite can be waiting for Chromium's delayed
      // save. Keep the missing-node recovery guard until a later launch has
      // actually loaded it from Chromium's own store.
      incoming->Set(url, base::DictValue().Set("before", base::Value()).Set("after", mine.Clone()));
    }
  }
  if (!applies.empty()) {
    // Verify the remote store on disk before installing a baseline that
    // could otherwise turn a failed runner save into a remote deletion.
    VerifyRunnerFile("bookmarks.json", remote->Clone(), base::BindOnce(
        [](base::WeakPtr<DesktopSyncService> self, base::DictValue next, std::vector<FavoriteWrite> writes) {
          if (self) self->Commit(std::move(next), base::BindOnce(&DesktopSyncService::ApplyFavorites, self, std::move(writes)));
        }, weak_factory_.GetWeakPtr(), std::move(next), std::move(applies)));
    return;
  }
  // Persist the original proposals and their clocks before calling the runner.
  if (publish_entries.size() == 1) {
    auto& only = publish_entries[0].GetDict();
    next.Set("outgoing", base::DictValue().Set("url", *only.FindString("url"))
        .Set("local", only.Find("local")->Clone()).Set("payload", std::move(publish)));
  } else if (!publish_entries.empty()) {
    next.Set("outgoing", base::DictValue().Set("entries", std::move(publish_entries)).Set("payload", std::move(publish)));
  }
  auto then = next.FindDict("outgoing")
      ? base::BindOnce(&DesktopSyncService::ReplayOutgoing, weak_factory_.GetWeakPtr())
      : base::BindOnce(&DesktopSyncService::Folders, weak_factory_.GetWeakPtr());
  if (next != state_ && *next.FindDict("seen") == *state_.FindDict("seen") &&
      *next.FindDict("incoming") == *state_.FindDict("incoming")) {
    Commit(std::move(next), std::move(then));
  } else if (next != state_) {
    VerifyRunnerFile("bookmarks.json", remote->Clone(), base::BindOnce(
        [](base::WeakPtr<DesktopSyncService> self, base::DictValue next, base::OnceClosure then) {
          if (self) self->Commit(std::move(next), std::move(then));
        }, weak_factory_.GetWeakPtr(), std::move(next), std::move(then)));
  } else std::move(then).Run();
}
void DesktopSyncService::ApplyFavorites(std::vector<FavoriteWrite> writes) {
  std::set<std::string> blocked;
  const auto now = LocalFavorites(&blocked);
  for (auto& write : writes) {
    // Changed on this computer since the pass was planned: its journal stays,
    // and the next pass decides between the two.
    if (blocked.contains(write.url) || Favorite(now.Find(write.url)) != Favorite(&write.before)) continue;
    local_changes_.erase(write.url);
    if (!ApplyFavorite(write.url, write.after)) {
      // The ones after it keep their journals and are written by a later pass.
      Notify("desktop-error", "\"favorite-write-refused\""); Finish(); return;
    }
  }
  Finish(true);
}

void DesktopSyncService::ReplayOutgoing() {
  const auto* journal = state_.FindDict("outgoing");
  if (!journal || !journal->FindDict("payload") || !OutgoingEntries(*journal)) {
    Fail("invalid-favorite-journal"); return;
  }
  Run("bookmarks.mergeFromSync", Args(base::Value(journal->FindDict("payload")->Clone())), base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string&) {
        if (!self) return;
        if (!ok) { self->Finish(); return; }
        self->Run("runner.flush", "[]", base::BindOnce([](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string&) {
          if (!self) return;
          if (!ok) { self->Finish(); return; }
          self->Run("bookmarks.exportForSync", "[]", base::BindOnce([](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string& json) {
            if (!self) return;
            auto snapshot = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
            if (!snapshot || !snapshot->FindList("items") || !snapshot->FindList("tombstones")) { self->Finish(); return; }
            self->VerifyRunnerFile("bookmarks.json", std::move(*snapshot), base::BindOnce([](base::WeakPtr<DesktopSyncService> self) {
              if (!self) return;
              auto next = self->state_.Clone();
              const auto entries = OutgoingEntries(*next.FindDict("outgoing"));
              if (!entries) { self->Fail("invalid-favorite-journal"); return; }
              for (const auto& entry : *entries) {
                const std::string url = *entry.GetDict().FindString("url");
                const auto& proposed = *entry.GetDict().Find("local");
                if (proposed.is_none()) next.FindDict("seen")->Remove(url);
                else {
                  next.FindDict("seen")->Set(url, proposed.Clone());
                  next.FindDict("incoming")->Set(url, base::DictValue().Set("before", base::Value()).Set("after", proposed.Clone()));
                }
              }
              next.Remove("outgoing");
              // Record the submitted local version, then re-read shipping's
              // winner. A future-clock remote edit can beat this proposal;
              // that result must be applied, never resubmitted at a new clock.
              self->Commit(std::move(next), base::BindOnce([](base::WeakPtr<DesktopSyncService> self) {
                if (!self) return;
                // mergeFromSync is a pull API and doesn't schedule a push.
                // Network backoff must not hold the local reconciliation lane.
                SyncCall("sync.syncNow", "[[\"bookmarks\"]]", base::BindOnce(
                    [](base::WeakPtr<DesktopSyncService> self, bool, const std::string&) {
                      if (self) self->Reconcile();
                    }, self));
                self->Finish(true);
              }, self));
            }, self));
          }, self));
        }, self));
      }, weak_factory_.GetWeakPtr()));
}

bool DesktopSyncService::Carries(const bookmarks::BookmarkNode* favorite) const {
  return favorite->url().SchemeIsHTTPOrHTTPS() && !left_out_.contains(favorite->url().spec());
}
// Reached with every Favorite settled, so the runner and Chromium hold the same
// ones and only their folders are left to compare. Not before the person has
// answered the first upload: a folder's name is theirs to send as well.
void DesktopSyncService::Folders() {
  if (*state_.FindString("consent") == "pending" || !bookmarks_ || !bookmarks_->loaded()) { Settings(); return; }
  auto described = favorites::DescribeFolders(bookmarks_, bookmarks_->other_node(), run_,
      [this](const bookmarks::BookmarkNode* favorite) { return Carries(favorite); });
  auto args = Args(base::Value(described.Clone()));
  Run("favorites.mirror", std::move(args),
      base::BindOnce(&DesktopSyncService::ApplyFolders, weak_factory_.GetWeakPtr(), account_epoch_, std::move(described)));
}
void DesktopSyncService::ApplyFolders(uint64_t epoch, base::DictValue described, bool ok, const std::string& json) {
  if (timed_out_ || epoch != account_epoch_) { Finish(); return; }
  // Folders the runner can't compare leave folders alone, not settings too.
  LOG_IF(WARNING, !ok) << "Sync could not compare the Favorites folders";
  auto answer = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
  if (!answer || !answer->FindInt("token")) { Settings(); return; }
  // First the runner's own record of what is about to change. If this browser
  // ended with a new folder saved and that record not, the next one would take
  // the folder for a person's and send it to every device.
  Run("runner.flush", "[]", base::BindOnce(&DesktopSyncService::CarryOutFolders, weak_factory_.GetWeakPtr(),
      epoch, std::move(described), std::move(*answer)));
}
void DesktopSyncService::CarryOutFolders(uint64_t epoch, base::DictValue described, base::DictValue answer,
                                         bool saved, const std::string&) {
  if (timed_out_ || epoch != account_epoch_) { Finish(); return; }
  // Not saved: nothing changes here, and a later pass gets the answer again.
  if (!saved || !bookmarks_ || !bookmarks_->loaded() || !favorites::CanEditFavorites(profile_)) { Settings(); return; }
  const int token = *answer.FindInt("token");
  // These are Sync's own changes and touch no Favorite. Watching them would
  // list every Favorite again for each folder.
  bookmark_observation_.Reset();
  const bool done = favorites::ApplyMirror(bookmarks_, bookmarks_->other_node(), described, answer,
      [this](const bookmarks::BookmarkNode* favorite) { return Carries(favorite); });
  bookmark_observation_.Observe(bookmarks_);
  // Not all of it could be done: say nothing, and a later pass asks again. A
  // person who changed the folders meanwhile has already started that pass.
  if (!done) { Settings(); return; }
  Run("favorites.mirrored", Args(base::Value(token)), base::BindOnce(
      [](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string&) {
        if (!self) return;
        if (ok) self->Settings(); else self->Finish();
      }, weak_factory_.GetWeakPtr()));
}

void DesktopSyncService::Settings() {
  Run("settings.exportForSync", "[]", base::BindOnce(&DesktopSyncService::PlanSettings, weak_factory_.GetWeakPtr()));
}
void DesktopSyncService::PlanSettings(bool ok, const std::string& json) {
  auto snapshot = ok ? base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC) : std::nullopt;
  const auto* remote = snapshot ? snapshot->FindDict("values") : nullptr;
  if (!remote) { Finish(); return; }
  // A proposal may reach the runner before its asynchronous disk writer and
  // our acknowledgement finish. It is our own echo, not a new remote edit.
  // Journal it before publishing, and acknowledge it before comparing later
  // native edits. Otherwise rapid light -> dark clicks can reinstall light.
  // The journal survives restart and refused writes; no native value is
  // changed while resolving it. A genuinely different remote value retains
  // the normal remote-wins conflict policy on the following reconciliation.
  if (const auto* outgoing = state_.FindDict("settingsOutgoing")) {
    auto next = state_.Clone();
    base::DictValue durable;
    for (auto [key, proposed] : *outgoing) {
      if (Equal(remote->Find(key), &proposed)) {
        durable.Set(key, proposed.Clone());
        next.FindDict("settingsSeen")->Set(key, proposed.Clone());
        next.FindDict("settingsIncoming")->Remove(key);
      }
    }
    next.Remove("settingsOutgoing");
    auto acknowledged = base::BindOnce([](base::WeakPtr<DesktopSyncService> self, base::DictValue next) {
      if (self) self->Commit(std::move(next), base::BindOnce(&DesktopSyncService::Finish, self, true));
    }, weak_factory_.GetWeakPtr(), std::move(next));
    if (durable.empty()) std::move(acknowledged).Run();
    else VerifyRunnerFile("settings.json", std::move(durable), std::move(acknowledged));
    return;
  }
  const auto local = ReadDesktopSyncSettings(profile_);
  // The runner starts with shipping's defaults, which carry no clock: nobody
  // chose them. Only a value some device set may replace this computer's
  // while nothing is agreed yet (see SettingDirection).
  const auto* clocks = snapshot->FindDict("meta");
  auto next = state_.Clone();
  base::DictValue apply, publish, disk;
  auto* seen = next.FindDict("settingsSeen");
  auto* incoming = next.FindDict("settingsIncoming");
  if (!next.FindBool("blancThemeMigrated").value_or(false)) {
    const auto* previous = seen->FindString("visualTheme");
    if (previous && *previous == "champagne")
      seen->Set("visualTheme", "golden");
    incoming->Remove("visualTheme");
    next.Set("blancThemeMigrated", true);
  }
  // Only a post-upgrade choice is allowed to restore Champagne. The runner
  // keeps the original bytes for older clients and disk verification.
  const auto* tie = snapshot->FindStringByDottedPath("tieBreakers.visualTheme");
  const base::Value blanc_default("golden");
  for (const auto& mapping : kDesktopSettings) {
    const std::string key(mapping.key);
    const auto* mine = local.Find(key);
    const auto* theirs = remote->Find(key);
    if (key == "visualTheme" && theirs && theirs->is_string() &&
        theirs->GetString() == "champagne" && (!tie || !tie->starts_with("v2:")))
      theirs = &blanc_default;
    // The shipping runner has no visualTheme default. An absent key must
    // never overwrite a migrated Neutral profile or stamp a fresh default.
    if (key == "visualTheme" && mine && !theirs &&
        mine->GetString() != VisualThemeId(VisualTheme::kGolden)) {
      publish.Set(key, mine->Clone());
      continue;
    }
    if (!mine || !theirs || !SupportedDesktopSyncSetting(key, *theirs)) continue;
    const bool chosen = sync_merge::RunnerSettingChosen(
        started_account_ ? 0 : clocks ? clocks->FindDouble(key).value_or(0) : 0);
    const auto* agreed = seen->Find(key);
    // Offered already, and the runner still holds its default: leave both.
    if (!agreed && !chosen && !sync_merge::MayOfferSetting(offered_settings_[key])) continue;
    auto direction = sync_merge::SettingDirection(Json(*mine), Json(*theirs),
        agreed ? std::optional<std::string>(Json(*agreed)) : std::nullopt, true, chosen);
    if (const auto* journal = incoming->FindDict(key);
        journal && !applied_settings_.contains(key) && Equal(mine, journal->Find("before")) &&
        !Equal(mine, journal->Find("after"))) direction = sync_merge::Direction::kApplyRemote;
    if (direction == sync_merge::Direction::kApplyRemote) {
      apply.Set(key, theirs->Clone());
      disk.Set(key, remote->Find(key)->Clone());
      incoming->Set(key, base::DictValue().Set("before", mine->Clone()).Set("after", theirs->Clone()));
      seen->Set(key, theirs->Clone());
    } else if (direction == sync_merge::Direction::kPublishLocal) {
      publish.Set(key, mine->Clone());
    } else if (*mine == *theirs) {
      seen->Set(key, mine->Clone());
      disk.Set(key, remote->Find(key)->Clone());
      // The initial profile prefs are already loaded when the service starts.
      if (!applied_settings_.contains(key)) incoming->Remove(key);
    }
  }
  // Search and its address are a pair; never apply a custom selection with
  // an address that this version cannot hold, or publish half an invalid pair.
  const auto* remote_engine = remote->FindString("searchEngine");
  const auto* remote_template = remote->Find("searchEngineTemplate");
  if (!remote_engine || !remote_template || !SupportedDesktopSyncSetting("searchEngine", base::Value(*remote_engine)) ||
      !SupportedDesktopSyncSetting("searchEngineTemplate", *remote_template) ||
      (*remote_engine == "custom" && remote_template->GetString().empty())) {
    for (const char* key : {"searchEngine", "searchEngineTemplate"}) {
      apply.Remove(key); publish.Remove(key); disk.Remove(key); incoming->Remove(key);
      if (const auto* old = state_.FindDict("settingsSeen")->Find(key)) seen->Set(key, old->Clone());
      else seen->Remove(key);
    }
  } else if (apply.contains("searchEngine") || apply.contains("searchEngineTemplate")) {
    // Remote changes in either half win the coupled setting, like shipping's
    // atomic custom-search validation. Do not mix local and remote halves.
    for (const char* key : {"searchEngine", "searchEngineTemplate"}) {
      if (!local.Find(key)) continue;
      const auto& value = *remote->Find(key);
      apply.Set(key, value.Clone()); disk.Set(key, value.Clone()); publish.Remove(key);
      incoming->Set(key, base::DictValue().Set("before", local.Find(key)->Clone()).Set("after", value.Clone()));
      seen->Set(key, value.Clone());
    }
  }
  if (apply.empty() && publish.empty()) started_account_ = false;
  if (!apply.empty()) {
    VerifyRunnerFile("settings.json", std::move(disk), base::BindOnce(
        [](base::WeakPtr<DesktopSyncService> self, base::DictValue next, base::DictValue before, base::DictValue patch) {
          if (!self) return;
          self->Commit(std::move(next), base::BindOnce(
              [](base::WeakPtr<DesktopSyncService> self, base::DictValue before, base::DictValue patch) {
                if (!self) return;
                const auto current = ReadDesktopSyncSettings(self->profile_);
                for (auto [key, value] : patch) {
                  if (!Equal(current.Find(key), before.Find(key))) { self->Finish(true); return; }
                }
                {
                  base::AutoReset<bool> applying(&self->applying_, true);
                  ApplyDesktopSyncSettings(self->profile_, patch);
                }
                const auto actual = ReadDesktopSyncSettings(self->profile_);
                bool applied = true;
                for (auto [key, value] : patch) {
                  if (Equal(actual.Find(key), &value)) self->applied_settings_.insert(key);
                  else applied = false;
                }
                if (!applied) self->Notify("desktop-error", "\"settings-write-refused\"");
                self->Finish(applied);
              }, self, std::move(before), std::move(patch)));
        }, weak_factory_.GetWeakPtr(), std::move(next), local.Clone(), std::move(apply)));
    return;
  }
  if (!publish.empty()) {
    // Persist ownership of the proposal before it can emit a settings event.
    // File verification and its baseline commit happen in PlanSettings above.
    for (auto [key, value] : publish)
      if (!state_.FindDict("settingsSeen")->Find(key)) ++offered_settings_[key];
    auto journal = state_.Clone();
    journal.Set("settingsOutgoing", publish.Clone());
    Commit(std::move(journal), base::BindOnce(
        [](base::WeakPtr<DesktopSyncService> self, base::DictValue patch) {
          if (!self) return;
          self->Run("settings.setSettings", Args(base::Value(std::move(patch))), base::BindOnce(
              [](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string&) {
                if (!self) return;
                if (!ok) { self->Finish(); return; }
                self->Run("runner.flush", "[]", base::BindOnce(
                    [](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string&) {
                      if (self) self->Finish(ok);
                    }, self));
              }, self));
        }, weak_factory_.GetWeakPtr(), std::move(publish)));
    return;
  }
  if (next != state_) {
    // Unclocked runner defaults need not have a settings.json yet. Agreement
    // on these defaults is safe; no change was made to either native store.
    Commit(std::move(next), base::BindOnce(&DesktopSyncService::Finish, weak_factory_.GetWeakPtr(), false));
  } else Finish();
}

void DesktopSyncService::Commit(base::DictValue next, base::OnceClosure done) {
  const auto epoch = account_epoch_;
  auto bytes = base::WriteJson(next);
  if (!bytes) { Fail("desktop-state-encoding"); return; }
  io_->PostTaskAndReplyWithResult(FROM_HERE, base::BindOnce(WriteState, state_path_, std::move(*bytes)),
      base::BindOnce([](base::WeakPtr<DesktopSyncService> self, uint64_t epoch,
                       base::DictValue next, base::OnceClosure done, bool ok) {
        if (!self) return;
        if (!ok) { self->Notify("desktop-error", "\"desktop-state-write-failed\""); self->Finish(); return; }
        self->state_ = std::move(next);
        if (epoch != self->account_epoch_) { self->Finish(true); return; }
        std::move(done).Run();
      }, weak_factory_.GetWeakPtr(), epoch, std::move(next), std::move(done)));
}
void DesktopSyncService::VerifyRunnerFile(std::string name, base::DictValue expected, base::OnceClosure done, int attempt) {
  const auto epoch = account_epoch_;
  auto path = platform_->StoreDir().AppendASCII(name);
  auto wanted = expected.Clone();
  io_->PostTaskAndReplyWithResult(FROM_HERE,
      base::BindOnce(RunnerFileMatches, std::move(path), std::move(wanted)),
      base::BindOnce([](base::WeakPtr<DesktopSyncService> self, uint64_t epoch, std::string name,
                       base::DictValue expected, base::OnceClosure done, int attempt, bool ok) {
        if (!self) return;
        if (epoch != self->account_epoch_) { self->Finish(true); return; }
        if (!ok) {
          // The first look is often a moment early (see StoreLagRecheckMs).
          // Look again shortly: giving the pass up costs 30 seconds, and
          // Favorites go up one per pass.
          if (const int wait = sync_merge::StoreLagRecheckMs(attempt)) {
            base::SingleThreadTaskRunner::GetCurrentDefault()->PostDelayedTask(FROM_HERE,
                base::BindOnce(&DesktopSyncService::VerifyRunnerFile, self, std::move(name),
                    std::move(expected), std::move(done), attempt + 1),
                base::Milliseconds(wait));
            return;
          }
          // Usually the host writer lagging: keep every journal and retry;
          // no missing file or refused write can install a deletion baseline.
          // Settings shows any error code as "Could not check sync", so a
          // lag the retry clears stays quiet.
          if (sync_merge::ShowRunnerStoreLag(++self->store_lag_checks_))
            self->Notify("desktop-error", "\"runner-store-not-durable\"");
          self->again_ = false; self->Finish(); return;
        }
        self->store_lag_checks_ = 0;
        std::move(done).Run();
      }, weak_factory_.GetWeakPtr(), epoch, std::move(name), std::move(expected), std::move(done), attempt));
}
void DesktopSyncService::Finish(bool retry) {
  running_ = false;
  if (!profile_ || failed_) return;
  if (!requests_.empty() && !timed_out_) { Pump(); return; }
  const bool soon = retry || again_;
  again_ = false;
  timer_.Start(FROM_HERE, soon ? base::Milliseconds(100) : base::Seconds(30),
      base::BindOnce(&DesktopSyncService::Reconcile, weak_factory_.GetWeakPtr()));
}
void DesktopSyncService::Notify(const std::string& event, const std::string& json) {
  for (auto& observer : observers_) observer.OnSyncEvent(event, json);
}
void DesktopSyncService::NoteDevicesForChecklist() {
  if (!profile_ || g_browser_process->local_state()->GetDict("blanc.checklist.progress").FindBool("iphone").value_or(false)) return;
  Call("sync.listDevices", "[]", base::BindOnce([](base::WeakPtr<DesktopSyncService> self, bool ok, const std::string& json) {
    if (!self || !self->profile_ || !ok) return;
    auto value = base::JSONReader::ReadDict(json, base::JSON_PARSE_RFC);
    const auto* devices = value ? value->FindList("devices") : nullptr;
    if (!devices) return;
    for (const auto& device : *devices) {
      const auto* platform = device.is_dict() ? device.GetDict().FindString("platform") : nullptr;
      if (!platform || *platform != "ios") continue;
      auto* local = g_browser_process->local_state();
      auto progress = local->GetDict("blanc.checklist.progress").Clone();
      progress.Set("iphone", true);
      local->SetDict("blanc.checklist.progress", std::move(progress));
      break;
    }
  }, weak_factory_.GetWeakPtr()));
}
namespace {
DesktopSyncService::RecoveryCodeSink& RecoveryCodeSinkForTesting() {
  static base::NoDestructor<DesktopSyncService::RecoveryCodeSink> sink;
  return *sink;
}
}  // namespace
void DesktopSyncService::SetRecoveryCodeSinkForTesting(RecoveryCodeSink sink) {
  RecoveryCodeSinkForTesting() = std::move(sink);
}
void DesktopSyncService::OnEvent(const std::string& event, const std::string& json) {
  // The recovery code (sync.copyRecoveryCode) arrives as this event's text. It
  // opens the whole account, so it goes to the clipboard, marked so clipboard
  // history leaves it out, and to nothing else: no observer, no page.
  if (event == "clipboard") {
    const std::u16string code = base::UTF8ToUTF16(json);
    if (RecoveryCodeSinkForTesting()) { RecoveryCodeSinkForTesting().Run(code); return; }
    ui::ScopedClipboardWriter writer(ui::ClipboardBuffer::kCopyPaste);
    writer.WriteText(code);
    writer.MarkAsConfidential();
    return;
  }
  if (event == "account") ++account_epoch_;
  if (event == "remote") NoteDevicesForChecklist();
  Notify(event, json);
  if (event == "favorites" || event == "settings" || event == "account") Reconcile();
}
void DesktopSyncService::Fail(const std::string& error) {
  failed_ = true; running_ = false; timer_.Stop(); lane_probe_.Stop();
  Notify("desktop-error", Json(base::Value(error)));
  auto requests = std::move(requests_);
  for (auto& request : requests) std::move(request.callback).Run(false, error);
}
void DesktopSyncService::BookmarkModelChanged() {
  if (!bookmarks_ || !bookmarks_->loaded()) return;
  std::set<std::string> blocked, urls;
  auto current = LocalFavorites(&blocked);
  for (const auto* rows : {&current, &last_local_})
    for (auto [url, value] : *rows) urls.insert(url);
  if (!applying_) {
    const double now = base::Time::Now().InMillisecondsFSinceUnixEpoch();
    for (const auto& url : urls)
      if (!blocked.contains(url) && Favorite(current.Find(url)) != Favorite(last_local_.Find(url))) local_changes_[url] = now;
  }
  last_local_ = std::move(current);
  if (!applying_) Reconcile();
}
void DesktopSyncService::BookmarkModelLoaded(bool) {
  std::set<std::string> blocked;
  last_local_ = LocalFavorites(&blocked);
  Reconcile();
}
void DesktopSyncService::BookmarkModelBeingDeleted() {
  bookmark_observation_.Reset(); bookmarks_ = nullptr;
}
void DesktopSyncService::OnProfileWillBeDestroyed(Profile*) {
  profile_observation_.Reset(); bookmark_observation_.Reset();
  pref_changes_.RemoveAll(); timer_.Stop(); lane_probe_.Stop();
  profile_keep_alive_.reset();
  profile_ = nullptr; bookmarks_ = nullptr;
  weak_factory_.InvalidateWeakPtrs();
  if (active_reply_ && *active_reply_) std::move(*active_reply_).Run(false, "profile-closed");
  for (auto& reply : std::exchange(outside_replies_, {}))
    if (*reply) std::move(*reply).Run(false, "profile-closed");
  auto requests = std::move(requests_);
  for (auto& request : requests) std::move(request.callback).Run(false, "profile-closed");
}
}  // namespace blanc
