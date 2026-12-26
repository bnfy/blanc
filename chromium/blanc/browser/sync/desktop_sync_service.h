// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_BROWSER_SYNC_DESKTOP_SYNC_SERVICE_H_
#define BLANC_BROWSER_SYNC_DESKTOP_SYNC_SERVICE_H_

#include <cstddef>
#include <cstdint>
#include <deque>
#include <memory>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <vector>

#include "blanc/buildflags.h"
#include "base/files/file_path.h"
#include "base/functional/callback.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/weak_ptr.h"
#include "base/observer_list.h"
#include "base/scoped_observation.h"
#include "base/task/sequenced_task_runner.h"
#include "base/timer/timer.h"
#include "base/values.h"
#include "blanc/browser/sync/runner_wait.h"
#include "blanc/services/sync_runner/sync_runner_proxy.h"
#include "chrome/browser/profiles/keep_alive/scoped_profile_keep_alive.h"
#include "chrome/browser/profiles/profile_observer.h"
#include "components/bookmarks/browser/base_bookmark_model_observer.h"
#include "components/prefs/pref_change_registrar.h"

class Profile;
namespace bookmarks { class BookmarkModel; class BookmarkNode; }
namespace os_crypt_async { class Encryptor; }
namespace blanc {
class DesktopSyncPlatform;

// UI sequence only. There is exactly one default-profile runner per process.
// This object and its platform stay alive through shutdown: SyncPlatform's
// off-thread key operations have process lifetime. Profile teardown detaches
// observers, invalidates callbacks and refuses further calls.
class DesktopSyncService final : public ProfileObserver,
                                 public bookmarks::BaseBookmarkModelObserver {
 public:
  class Observer : public base::CheckedObserver {
   public:
    virtual void OnSyncEvent(const std::string& event, const std::string& json) = 0;
  };
  static DesktopSyncService* ForProfile(Profile* profile);
  // Where the recovery code goes in place of the clipboard. Set only by a test
  // launch, whose clipboard is an in-memory board: the Mac's own pasteboard is
  // shared with every app, the owner's included.
  using RecoveryCodeSink = base::RepeatingCallback<void(const std::u16string&)>;
  static void SetRecoveryCodeSinkForTesting(RecoveryCodeSink sink);
  ~DesktopSyncService() override;
  DesktopSyncService(const DesktopSyncService&) = delete;
  DesktopSyncService& operator=(const DesktopSyncService&) = delete;

  void Call(std::string method, std::string args_json, blanc::SyncCallback callback);
  void AddObserver(Observer* observer);
  void RemoveObserver(Observer* observer);
  void Reconcile();
  void SetTabs(base::ListValue tabs, base::ListValue groups);
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  const std::string& AcceptedTabsForTesting() const { return tabs_sent_; }
#endif
  size_t PendingFirstUploadCount() const;
  // Favorites the last pass left out of Sync (see PlanFavorites).
  size_t UnsyncedFavoriteCount() const;
  void ConfirmFirstUpload(bool accept);

 private:
  explicit DesktopSyncService(Profile* profile);
  struct Request { std::string method, args; SyncCallback callback; };
  void Loaded(std::optional<base::DictValue> state);
  void InitializePlatform(std::string name, scoped_refptr<os_crypt_async::Encryptor> encryptor);
  void Pump();
  void RunOutsideLane(Request request);
  void Run(std::string method, std::string args, SyncCallback callback, bool guard_account = true);
  void CheckRunTimeout(std::shared_ptr<SyncCallback> reply, base::TimeTicks deadline,
                       bool may_wait_for_budget, sync_merge::RunnerBusy busy);
  void ExpireRun(std::shared_ptr<SyncCallback> reply);
  void ProbeLane();
  void Status(bool ok, const std::string& json);
  void Favorites();
  void PlanFavorites(bool ok, const std::string& json);
  // One Favorite the account changed: what this computer held when the pass
  // was planned, and what it is to hold.
  struct FavoriteWrite { std::string url; base::Value before, after; };
  void ApplyFavorites(std::vector<FavoriteWrite> writes);
  void ReplayOutgoing();
  // The order inside each folder, and the empty ones (favorites_mirror.h).
  void Folders();
  void ApplyFolders(uint64_t epoch, base::DictValue described, bool ok, const std::string& json);
  void CarryOutFolders(uint64_t epoch, base::DictValue described, base::DictValue answer, bool saved, const std::string& error);
  bool Carries(const bookmarks::BookmarkNode* favorite) const;
  void Settings();
  void PlanSettings(bool ok, const std::string& json);
  void Finish(bool retry = false);
  void Commit(base::DictValue next, base::OnceClosure done);
  void VerifyRunnerFile(std::string name, base::DictValue expected, base::OnceClosure done, int attempt = 0);
  void OnEvent(const std::string& event, const std::string& json);
  void NoteDevicesForChecklist();
  void Notify(const std::string& event, const std::string& json);
  void Fail(const std::string& error);
  base::DictValue LocalFavorites(std::set<std::string>* blocked) const;
  bool ApplyFavorite(const std::string& url, const base::Value& desired);

  void OnProfileWillBeDestroyed(Profile* profile) override;
  void BookmarkModelChanged() override;
  void BookmarkModelLoaded(bool ids_reassigned) override;
  void BookmarkModelBeingDeleted() override;

  raw_ptr<Profile> profile_;
  // On macOS Chromium unloads a profile when its last window closes, though the
  // app keeps running, and loads a new Profile for the next window; this service
  // is bound to the first for the process's life (beta.3: Settings then said
  // Sync was unavailable, and open tabs stopped publishing). Keep it loaded.
  std::unique_ptr<ScopedProfileKeepAlive> profile_keep_alive_;
  raw_ptr<bookmarks::BookmarkModel> bookmarks_ = nullptr;
  // Never destroyed while the process can issue SyncPlatform work.
  std::unique_ptr<DesktopSyncPlatform> platform_;
  const base::FilePath state_path_;
  scoped_refptr<base::SequencedTaskRunner> io_;
  base::DictValue state_;
  std::string last_status_json_;
  base::ObserverList<Observer> observers_;
  base::ScopedObservation<Profile, ProfileObserver> profile_observation_{this};
  base::ScopedObservation<bookmarks::BookmarkModel, bookmarks::BookmarkModelObserver> bookmark_observation_{this};
  PrefChangeRegistrar pref_changes_;
  base::OneShotTimer timer_;
  // Runs only while a timed-out call holds the lane (runner_wait.h).
  base::RepeatingTimer lane_probe_;
  base::TimeTicks timed_out_at_;
  uint64_t lane_probe_id_ = 0;
  int idle_probes_ = 0;
  // Runner-store checks that failed in a row (runner_wait.h ShowRunnerStoreLag).
  int store_lag_checks_ = 0;
  std::deque<Request> requests_;
  std::shared_ptr<SyncCallback> active_reply_;
  // Calls waiting beside the lane (runner_wait.h WaitsOutsideLane).
  std::vector<std::shared_ptr<SyncCallback>> outside_replies_;
  std::optional<bool> confirmation_;
  std::set<std::string> pending_uploads_;
  size_t unsynced_favorites_ = 0;
  // The addresses the last pass left out of Sync: blocked or declined.
  std::set<std::string> left_out_;
  // Names this browser process to the runner, which tells an order a person
  // chose from one Chromium never saved (shims/favorites-mirror.js).
  const std::string run_;
  // Only pre-existing journals can be retired by a freshly loaded model.
  std::set<std::string> recovered_incoming_;
  std::set<std::string> applied_settings_;
  // How often this device offered each setting in place of a runner default
  // nobody chose (sync_merge::MayOfferSetting).
  std::map<std::string, int> offered_settings_;
  // "Turn on Sync" started an account no other device is in. Until its first
  // settings pass settles, whatever the runner holds is this computer's own
  // from an earlier Sync session, and older than its settings now.
  bool started_account_ = false;
  std::set<std::string> confirmed_urls_;
  std::map<std::string, double> local_changes_;
  base::DictValue last_local_;
  std::string tabs_sent_;
  base::TimeTicks tabs_sent_at_;
  bool tabs_pending_ = false;
  bool ready_ = false;
  bool running_ = false;
  bool again_ = false;
  bool applying_ = false;
  bool timed_out_ = false;
  bool failed_ = false;
  uint64_t account_epoch_ = 0;
  base::WeakPtrFactory<DesktopSyncService> weak_factory_{this};
};
}  // namespace blanc
#endif
