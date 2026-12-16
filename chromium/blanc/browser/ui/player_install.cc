// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#include "blanc/browser/ui/player_install.h"

#include <algorithm>
#include <array>
#include <atomic>
#include <cstddef>
#include <cstdint>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/callback_list.h"
#include "base/containers/span.h"
#include "base/files/file.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/files/scoped_temp_dir.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/location.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/strings/string_number_conversions.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/task_traits.h"
#include "base/task/thread_pool.h"
#include "base/threading/platform_thread.h"
#include "base/time/time.h"
#include "blanc/browser/ui/player_install_file.h"
#include "blanc/browser/ui/player_install_key.h"
#include "blanc/browser/ui/player_install_platform.h"
#include "blanc/buildflags.h"
#include "build/build_config.h"
#include "build/buildflag.h"
#include "chrome/browser/browser_process.h"
#include "chrome/browser/lifetime/termination_notification.h"
#include "chrome/browser/net/system_network_context_manager.h"
#include "crypto/hash.h"
#include "net/base/load_flags.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "net/url_request/redirect_info.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/cpp/simple_url_loader.h"
#include "services/network/public/mojom/fetch_api.mojom.h"
#include "services/network/public/mojom/url_loader_factory.mojom-forward.h"
#include "services/network/public/mojom/url_response_head.mojom-forward.h"
#include "url/gurl.h"

#if BUILDFLAG(IS_WIN)
#include <windows.h>
#endif
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
#include "base/base64.h"
#include "base/values.h"
#include "blanc/common/test_launch.h"
#endif

namespace blanc::player {

// Directory creation, verification, the platform worker and final removal run
// in order, even when cancellation invalidates a reply on the UI thread.
scoped_refptr<base::SequencedTaskRunner> PlayerInstallTaskRunner() {
  static base::NoDestructor<scoped_refptr<base::SequencedTaskRunner>> runner(
      base::ThreadPool::CreateSequencedTaskRunner(
          {base::MayBlock(), base::WithBaseSyncPrimitives(), base::TaskPriority::USER_VISIBLE,
           base::TaskShutdownBehavior::BLOCK_SHUTDOWN}));
  return *runner;
}

namespace {

constexpr char kInstallFile[] = "https://blanc.day/player-install.json";

bool VerifyPackage(const base::FilePath& path, const PlayerInstallFile& expected,
                   std::shared_ptr<std::atomic_bool> cancelled) {
  base::File file(path, base::File::FLAG_OPEN | base::File::FLAG_READ);
  if (!file.IsValid() || file.GetLength() != static_cast<int64_t>(expected.size)) return false;
  crypto::hash::Hasher hash(crypto::hash::kSha256);
  std::array<uint8_t, 32768> buffer;
  uint64_t total = 0;
  while (!cancelled->load()) {
    const auto count = file.ReadAtCurrentPos(buffer);
    if (!count || (total += *count) > expected.size) return false;
    if (!*count) break;
    hash.Update(base::span(buffer).first(*count));
  }
  std::array<uint8_t, crypto::hash::kSha256Size> digest;
  hash.Finish(digest);
  return !cancelled->load() && total == expected.size && base::HexEncodeLower(digest) == expected.sha256;
}

void RemoveDirectory(std::shared_ptr<base::ScopedTempDir> dir) {
  // SimpleURLLoader closes a cancelled file asynchronously. On Windows the
  // last handle must close before the directory can be removed.
  if (!dir->IsValid()) return;
  const auto path = dir->Take();
  for (int i = 0; i < 40; ++i) {
    if (base::DeletePathRecursively(path)) return;
    base::PlatformThread::Sleep(base::Milliseconds(50));
  }
}

#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
struct TestInstall {
  GURL manifest;
  std::array<uint8_t, 32> key;
  std::string platform;
  bool succeeds = false;
  int attempts = 0;
  int initial_percent = -1;
  base::RepeatingClosure installed;
};
#endif

class Controller {
 public:
  bool Supported();
  void Start(base::OnceCallback<void(bool)> done);
  void Cancel();
  void Changed() {
    if (changed) changed.Run();
  }

  InstallStatus status;
  base::RepeatingClosure changed;
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  std::optional<TestInstall> test;
  base::FilePath test_directory;
#if BUILDFLAG(IS_LINUX)
  base::RepeatingClosure package_kit_installed;
#endif
#endif

 private:
  void Progress(int percent);
  void Finish(bool success);
  void Complete(InstallStatus result, bool success);
  network::mojom::URLLoaderFactory* Request(const GURL& url, bool package);
  void Redirect(const GURL& from, const net::RedirectInfo& info,
                const network::mojom::URLResponseHead&, std::vector<std::string>*);
  void GotManifest(std::optional<std::string> body);
  void GotSignature(std::optional<std::string> body);
  void Download(bool ready);
  void Downloaded(base::FilePath path);
  void Verified(base::FilePath path, bool valid);
  void DownloadProgress(uint64_t bytes);

  std::vector<base::OnceCallback<void(bool)>> waiting_;
  base::CallbackListSubscription shutdown_;
  std::shared_ptr<std::atomic_bool> cancelled_;
  std::unique_ptr<network::SimpleURLLoader> loader_;
  std::shared_ptr<base::ScopedTempDir> directory_;
  GURL manifest_;
  std::string bytes_;
  std::optional<PlayerInstallFile> file_;
  base::WeakPtrFactory<Controller> weak_{this};
};

Controller& Get() {
  static base::NoDestructor<Controller> controller;
  return *controller;
}

bool Controller::Supported() {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) {
#if BUILDFLAG(IS_LINUX) && defined(ARCH_CPU_X86_64)
    if (package_kit_installed) return PackageKitPresent();
#endif
    return test.has_value();
  }
#endif
#if BUILDFLAG(IS_LINUX) && defined(ARCH_CPU_X86_64)
  return PackageKitPresent();
#else
#if BUILDFLAG(IS_WIN)
  SYSTEM_INFO system = {};
  GetNativeSystemInfo(&system);
  if (system.wProcessorArchitecture != PROCESSOR_ARCHITECTURE_AMD64) return false;
#endif
  return kPlayerInstallKeyPinned && PlayerInstallPlatformKey() != nullptr;
#endif
}

void Controller::Start(base::OnceCallback<void(bool)> done) {
  if (status.stage == InstallStage::kWorking) {
    waiting_.push_back(std::move(done));
    return;
  }
  if (!g_browser_process || g_browser_process->IsShuttingDown() || !Supported()) {
    std::move(done).Run(false);
    return;
  }
  waiting_.push_back(std::move(done));
  shutdown_ = browser_shutdown::AddAppTerminatingCallback(base::BindOnce(&Controller::Cancel, weak_.GetWeakPtr()));
  cancelled_ = std::make_shared<std::atomic_bool>(false);
  status = {InstallStage::kWorking, 0};
  Changed();
  manifest_ = GURL(kInstallFile);
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (test) {
    test->initial_percent = status.percent;
    manifest_ = test->manifest;
  }
#endif
#if BUILDFLAG(IS_LINUX)
  if (manifest_ == GURL(kInstallFile)) {
    InstallPlayerPackage(base::BindRepeating(&Controller::Progress, weak_.GetWeakPtr()),
                         base::BindOnce(&Controller::Finish, weak_.GetWeakPtr()));
    return;
  }
#endif
  auto* factory = Request(manifest_, false);
  if (!factory) return Finish(false);
  loader_->DownloadToString(factory, base::BindOnce(&Controller::GotManifest, weak_.GetWeakPtr()),
                            kMaxInstallFileBytes);
}

network::mojom::URLLoaderFactory* Controller::Request(const GURL& url, bool package) {
  if (!g_browser_process || g_browser_process->IsShuttingDown()) return nullptr;
  auto* manager = SystemNetworkContextManager::GetInstance();
  if (!manager) return nullptr;
  auto request = std::make_unique<network::ResourceRequest>();
  request->url = url;
  request->credentials_mode = network::mojom::CredentialsMode::kOmit;
  request->do_not_prompt_for_login = true;
  request->load_flags = net::LOAD_DISABLE_CACHE;
  if (!package) request->redirect_mode = network::mojom::RedirectMode::kError;
  loader_ = network::SimpleURLLoader::Create(std::move(request),
      net::DefineNetworkTrafficAnnotation("blanc_player_install", R"(
        semantics {
          sender: "Blanc Player installer"
          description: "Checks the signed release file on blanc.day and fetches the selected GitHub asset."
          trigger: "The user selects Install Blanc Player or Try again."
          data: "The selected package identifies the platform. No page address or profile data."
          destination: OTHER
          destination_other: "blanc.day and GitHub release downloads"
        }
        policy {
          cookies_allowed: NO
          setting: "Only runs on an explicit install request."
          policy_exception_justification: "User initiated download of an optional app."
        })"));
  loader_->SetTimeoutDuration(package ? base::Minutes(10) : base::Seconds(30));
  loader_->SetOnRedirectCallback(base::BindRepeating(&Controller::Redirect, weak_.GetWeakPtr()));
  return manager->GetURLLoaderFactory();
}

void Controller::Redirect(const GURL& from, const net::RedirectInfo& info,
                          const network::mojom::URLResponseHead&, std::vector<std::string>*) {
  const auto& to = info.new_url;
  if (!file_ || from != file_->url || !to.SchemeIs("https") || to.has_port() ||
      to.has_username() || to.has_password() || to.has_ref() ||
      to.host() != "release-assets.githubusercontent.com") Finish(false);
}

void Controller::GotManifest(std::optional<std::string> body) {
  if (!body || body->empty()) return Finish(false);
  bytes_ = std::move(*body);
  auto* factory = Request(GURL(manifest_.spec() + ".sig"), false);
  if (!factory) return Finish(false);
  loader_->DownloadToString(factory, base::BindOnce(&Controller::GotSignature, weak_.GetWeakPtr()), 1024);
}

void Controller::GotSignature(std::optional<std::string> body) {
  loader_.reset();
  if (!body) return Finish(false);
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (test) {
    file_ = ParsePlayerInstallFile(bytes_, *body, test->key, test->platform);
  } else
#endif
  {
    const char* platform = PlayerInstallPlatformKey();
    if (!kPlayerInstallKeyPinned || !platform) return Finish(false);
    file_ = ParsePlayerInstallFile(bytes_, *body, kPlayerInstallPublicKey, platform);
  }
  if (!file_) return Finish(false);
  directory_ = std::make_shared<base::ScopedTempDir>();
  PlayerInstallTaskRunner()->PostTaskAndReplyWithResult(
      FROM_HERE, base::BindOnce([](std::shared_ptr<base::ScopedTempDir> dir) {
        return dir->CreateUniqueTempDir();
      }, directory_), base::BindOnce(&Controller::Download, weak_.GetWeakPtr()));
}

void Controller::Download(bool ready) {
  if (!ready) return Finish(false);
  GURL asset = file_->url;
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  // The signed address must still pass the production parser. Substitute
  // only the transport, and only in a test launch with a stand-in installer.
  if (test) {
    test_directory = directory_->GetPath();
    asset = manifest_.Resolve("package");
  }
#endif
  auto* factory = Request(asset, true);
  if (!factory) return Finish(false);
  loader_->SetOnDownloadProgressCallback(base::BindRepeating(&Controller::DownloadProgress, weak_.GetWeakPtr()));
  loader_->DownloadToFile(factory, base::BindOnce(&Controller::Downloaded, weak_.GetWeakPtr()),
                          directory_->GetPath().AppendASCII(file_->url.ExtractFileName()), file_->size);
}

void Controller::DownloadProgress(uint64_t bytes) {
  if (bytes > file_->size) return Finish(false);
  Progress(static_cast<int>(bytes * 95 / file_->size));
}

void Controller::Progress(int percent) {
  percent = std::clamp(percent, 0, 99);
  if (percent == status.percent) return;
  status.percent = percent;
  Changed();
}

void Controller::Downloaded(base::FilePath path) {
  loader_.reset();
  if (path.empty()) return Finish(false);
  Progress(96);
  PlayerInstallTaskRunner()->PostTaskAndReplyWithResult(
      FROM_HERE, base::BindOnce(&VerifyPackage, path, *file_, cancelled_),
      base::BindOnce(&Controller::Verified, weak_.GetWeakPtr(), path));
}

void Controller::Verified(base::FilePath path, bool valid) {
  if (!valid) return Finish(false);
  Progress(98);
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (test) {
    ++test->attempts;
    if (test->succeeds) test->installed.Run();
    return Finish(test->succeeds);
  }
#endif
#if BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN)
  InstallDownloadedPlayer(path, base::BindOnce(&Controller::Finish, weak_.GetWeakPtr()), cancelled_);
#else
  Finish(false);
#endif
}

void Controller::Cancel() {
  if (status.stage != InstallStage::kWorking) return;
  cancelled_->store(true);
#if BUILDFLAG(IS_LINUX)
  if (manifest_ == GURL(kInstallFile)) CancelPlayerPackageInstall();
#endif
  Complete({}, false);
}

void Controller::Finish(bool success) {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS) && BUILDFLAG(IS_LINUX)
  if (success && package_kit_installed) package_kit_installed.Run();
#endif
  Complete(success ? InstallStatus{InstallStage::kIdle, 100} : InstallStatus{InstallStage::kFailed, -1}, success);
}

void Controller::Complete(InstallStatus result, bool success) {
  weak_.InvalidateWeakPtrs();
  shutdown_ = {};
  loader_.reset();
  if (directory_) {
    PlayerInstallTaskRunner()->PostTask(FROM_HERE, base::BindOnce(&RemoveDirectory, std::move(directory_)));
  }
  bytes_.clear();
  file_.reset();
  status = result;
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  test_directory.clear();
#endif
  auto callbacks = std::exchange(waiting_, {});
  for (auto& callback : callbacks) std::move(callback).Run(success);
  Changed();
}

}  // namespace

#if BUILDFLAG(IS_LINUX)
void PlayerInstallAvailabilityChanged() { Get().Changed(); }
#endif

bool PlayerInstallSupported() { return Get().Supported(); }
void StartPlayerInstall(base::OnceCallback<void(bool)> done) { Get().Start(std::move(done)); }
void CancelPlayerInstall() { Get().Cancel(); }
InstallStatus PlayerInstallStatus() { return Get().status; }
void SetPlayerInstallChangedCallback(base::RepeatingClosure changed) { Get().changed = std::move(changed); }

#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
bool SetPlayerInstallTest(const base::DictValue& options, base::RepeatingClosure installed) {
  if (!blanc::BlancTestLaunch() || Get().status.stage == InstallStage::kWorking) return false;
#if BUILDFLAG(IS_LINUX)
  if (options.FindBool("packageKit").value_or(false)) {
    Get().test.reset();
    Get().package_kit_installed = std::move(installed);
    Get().status = {};
    Get().Changed();
    return true;
  }
#endif
  const auto* url = options.FindString("installFileUrl");
  const auto* key = options.FindString("publicKey");
  const auto* platform = options.FindString("platformKey");
  const auto* outcome = options.FindString("outcome");
  if (!url || !key || !platform || !outcome) return false;
  const auto bytes = base::Base64Decode(*key);
  TestInstall test;
  test.manifest = GURL(*url);
  if (!test.manifest.is_valid() || !test.manifest.SchemeIs("http") || test.manifest.host() != "127.0.0.1" ||
      !test.manifest.has_port() || test.manifest.has_username() || test.manifest.has_password() ||
      test.manifest.has_query() || test.manifest.has_ref() || !bytes || bytes->size() != test.key.size() ||
      (*platform != "mac-arm64" && *platform != "windows-x64") ||
      (*outcome != "installs" && *outcome != "fails")) return false;
  base::span(test.key).copy_from(*bytes);
  test.platform = *platform;
  test.succeeds = *outcome == "installs";
  test.installed = std::move(installed);
#if BUILDFLAG(IS_LINUX)
  Get().package_kit_installed.Reset();
#endif
  Get().test = std::move(test);
  Get().status = {};
  Get().Changed();
  return true;
}

base::DictValue PlayerInstallStatusForTest() {
  if (!blanc::BlancTestLaunch()) return {};
  const auto& state = Get();
  const auto stage = state.status.stage;
  return base::DictValue()
      .Set("stage", stage == InstallStage::kWorking ? "working" : stage == InstallStage::kFailed ? "failed" : "idle")
      .Set("percent", state.status.percent)
#if BUILDFLAG(IS_LINUX)
      .Set("originsPinned", PlayerRepositoryPinned())
#endif
      .Set("initialPercent", state.test ? state.test->initial_percent : -1)
      .Set("attempts", state.test ? state.test->attempts : 0)
      .Set("directory", state.test_directory.AsUTF8Unsafe());
}
#endif

}  // namespace blanc::player
