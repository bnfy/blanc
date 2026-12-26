// Copyright 2026 Bananify Creative. MIT; see LICENSE.

#include "blanc/services/sync_runner/sync_runner_proxy.h"

#include <iterator>
#include <list>
#include <map>
#include <memory>
#include <string>
#include <utility>

#include "base/check.h"
#include "base/command_line.h"
#include "base/containers/flat_map.h"
#include "base/files/file.h"
#include "base/files/file_enumerator.h"
#include "base/files/file_util.h"
#include "base/files/important_file_writer.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/logging.h"
#include "base/no_destructor.h"
#include "base/strings/string_number_conversions.h"
#include "base/strings/string_util.h"
#include "base/synchronization/lock.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/thread_pool.h"
#include "base/thread_annotations.h"
#include "base/time/time.h"
#include "base/values.h"
#include "blanc/services/sync_runner/bundle_hash.h"
#include "blanc/services/sync_runner/store_saves.h"
#include "blanc/services/sync_runner/sync_runner.mojom.h"
#include "build/build_config.h"
#include "content/public/browser/service_process_host.h"
#include "crypto/hash.h"
#include "mojo/public/cpp/bindings/callback_helpers.h"
#include "mojo/public/cpp/bindings/receiver.h"
#include "mojo/public/cpp/bindings/remote.h"
#include "net/base/load_flags.h"
#include "net/base/net_errors.h"
#include "net/http/http_response_headers.h"
#include "net/http/http_util.h"
#include "net/traffic_annotation/network_traffic_annotation.h"
#include "services/network/public/cpp/resource_request.h"
#include "services/network/public/cpp/shared_url_loader_factory.h"
#include "services/network/public/cpp/simple_url_loader.h"
#include "services/network/public/mojom/url_response_head.mojom.h"
#include "url/gurl.h"
#include "url/origin.h"

#if BUILDFLAG(IS_ANDROID)
#include "base/android/apk_assets.h"
#else
#include "blanc/services/sync_runner/sync_resources.h"
#endif

namespace blanc {
namespace {
constexpr size_t kMaxBody = 32 * 1024 * 1024;
// The Worker caps a blob at 512 KB; SimpleURLLoader allows 5 MB as a string.
constexpr size_t kMaxResponse = 4 * 1024 * 1024;
constexpr base::TimeDelta kCrashWindow = base::Seconds(10);
constexpr base::TimeDelta kCrashLimitWindow = base::Minutes(10);
constexpr size_t kCrashLimit = 3;
constexpr net::NetworkTrafficAnnotationTag kAnnotation = net::DefineNetworkTrafficAnnotation("blanc_sync", R"(
  semantics { sender: "Blanc Sync" description: "End-to-end encrypted sync with the person's other devices."
    trigger: "Sync is on." data: "Ciphertext only." destination: OTHER
    destination_other: "Blanc's sync Worker." }
  policy { cookies_allowed: NO setting: "Sync is off until the person turns it on."
    policy_exception_justification: "Not implemented." })");

SyncPlatform* g_platform = nullptr;

bool ValidStoreName(const std::string& name) {
  if (name.empty() || name.size() > 64 || !base::EndsWith(name, ".json")) return false;
  for (char c : name)
    if (!base::IsAsciiAlpha(c) && !base::IsAsciiDigit(c) && c != '-' && c != '.' && c != '_') return false;
  return name[0] != '.';
}

std::string ReadBundle() {
  std::string script;
#if BUILDFLAG(IS_ANDROID)
  base::MemoryMappedFile::Region region;
  const int fd = base::android::OpenApkAsset("assets/blanc_sync/sync-bundle.js", "chrome", &region);
  if (fd < 0 || region.size > 16 * 1024 * 1024) return std::string();
  base::File file(fd);
  script.resize(region.size);
  if (!file.ReadAndCheck(region.offset, base::as_writable_byte_span(script))) return std::string();
#if defined(BLANC_SYNC_TEST_HOOKS)
  // For the emulator check: a wrong bundle must never run.
  if (base::CommandLine::ForCurrentProcess()->HasSwitch("blanc-sync-test-bad-bundle")) script.back() ^= 1;
#endif
#else
  const auto* command = base::CommandLine::ForCurrentProcess();
  if (command->HasSwitch("blanc-sync-assets")) {
    auto path = command->GetSwitchValuePath("blanc-sync-assets").AppendASCII("sync-bundle.js");
    if (!base::ReadFileToStringWithMaxSize(path, &script, 16 * 1024 * 1024)) return std::string();
  } else {
    auto resource = sync_resources::Find("sync-bundle.js");
    if (!resource) return std::string();
    script.assign(reinterpret_cast<const char*>(resource->data()), resource->size());
  }
#endif
  if (base::ToLowerASCII(base::HexEncode(crypto::hash::Sha256(script))) != kBlancSyncBundleSha256) return std::string();
  return script;
}

using Stores = base::flat_map<std::string, std::vector<uint8_t>>;
Stores ReadStores(base::FilePath dir) {
  Stores out;
  base::FileEnumerator files(dir, false, base::FileEnumerator::FILES, FILE_PATH_LITERAL("*.json"));
  for (auto path = files.Next(); !path.empty(); path = files.Next()) {
    std::string data;
    if (ValidStoreName(path.BaseName().MaybeAsASCII()) && base::ReadFileToStringWithMaxSize(path, &data, kMaxBody))
      out[path.BaseName().MaybeAsASCII()] = std::vector<uint8_t>(data.begin(), data.end());
  }
  return out;
}

class Runner : public mojom::SyncHost {
 public:
  static Runner& Get() { static base::NoDestructor<Runner> runner; return *runner; }
  Runner() = default;

  void Call(std::string method, std::string args, SyncCallback callback) {
    if (failed_) { std::move(callback).Run(false, "unavailable"); return; }
    if (ready_) { Send(method, args, std::move(callback)); return; }
    waiting_.push_back({std::move(method), std::move(args), std::move(callback)});
    if (!starting_) Start();
  }

  // mojom::SyncHost
  void Fetch(const std::string& url, const std::string& method, const std::string& headers_json,
             const std::optional<std::vector<uint8_t>>& body, FetchCallback callback) override {
    GURL target(url);
    if (!target.is_valid() || !url::Origin::Create(target).IsSameOriginWith(GURL(g_platform->Endpoint()))) {
      std::move(callback).Run("refused", 0, "{}", {});
      return;
    }
    auto request = std::make_unique<network::ResourceRequest>();
    request->url = target;
    request->method = method;
    request->credentials_mode = network::mojom::CredentialsMode::kOmit;
    request->load_flags = net::LOAD_DISABLE_CACHE;
    // The address was checked above; a redirect mustn't take the request anywhere else.
    request->redirect_mode = network::mojom::RedirectMode::kError;
    std::string content_type = "application/octet-stream";
    if (auto parsed = base::JSONReader::ReadDict(headers_json, base::JSON_PARSE_RFC)) {
      for (auto [name, value] : *parsed) {
        if (!value.is_string() || !net::HttpUtil::IsValidHeaderName(name) ||
            !net::HttpUtil::IsValidHeaderValue(value.GetString())) {
          continue;
        }
        if (base::EqualsCaseInsensitiveASCII(name, "content-type")) content_type = value.GetString();
        else request->headers.SetHeader(name, value.GetString());
      }
    }
    auto loader = network::SimpleURLLoader::Create(std::move(request), kAnnotation);
    loader->SetAllowHttpErrorResults(true);
    if (body) loader->AttachStringForUpload(std::string(body->begin(), body->end()), content_type);
    auto* raw = loader.get();
    auto it = loaders_.insert(loaders_.end(), std::move(loader));
    raw->DownloadToString(g_platform->UrlLoaderFactory().get(),
        base::BindOnce(&Runner::Fetched, base::Unretained(this), it, std::move(callback)), kMaxResponse);
  }
  void WriteStore(const std::string& name, const std::vector<uint8_t>& data) override {
    // A store the browser won't write is never on disk, and FlushStores says so.
    if (!ValidStoreName(name) || data.size() > kMaxBody) {
      writer_->PostTask(FROM_HERE, base::BindOnce(&Runner::RefuseOnWriter, base::Unretained(this)));
      return;
    }
    std::shared_ptr<StoreSaves::Save> save;
    {
      base::AutoLock lock(saves_lock_);
      save = saves_.Add(name, std::string(data.begin(), data.end()));
    }
    if (!save) return;
    writer_->PostTask(FROM_HERE, base::BindOnce(&Runner::WriteOnWriter, base::Unretained(this),
        g_platform->StoreDir().AppendASCII(name), std::move(save), base::TimeTicks::Now()));
  }
  // The writer runs in order, so this answers after every write posted before it.
  void FlushStores(FlushStoresCallback callback) override {
    SealSaves();
    writer_->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&Runner::FlushOnWriter, base::Unretained(this)),
        mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback), false));
  }
  void PersistDesktopStore(const std::string& name, const std::vector<uint8_t>& data,
                           PersistDesktopStoreCallback callback) override {
    if ((name != "shared-spaces.json" && name != "desktop-spaces-visible.json") || data.size() > kMaxBody) {
      std::move(callback).Run(false); return;
    }
    SealSaves();
    writer_->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&Runner::PersistOnWriter, base::Unretained(this),
            g_platform->StoreDir().AppendASCII(name), std::string(data.begin(), data.end())),
        mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback), false));
  }
  void Protect(const std::vector<uint8_t>& data, ProtectCallback callback) override {
#if !BUILDFLAG(IS_ANDROID)
    // Desktop can quit while ThreadPool drops a pending crypto reply. Resolve
    // the open Mojo response as unavailable; never leave a live responder.
    callback = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
        std::move(callback), std::optional<std::vector<uint8_t>>());
#endif
    // Keystore goes through binder: never on the thread that draws the app.
    base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
        base::BindOnce(&SyncPlatform::Protect, base::Unretained(g_platform), data), std::move(callback));
  }
  void Unprotect(const std::vector<uint8_t>& data, UnprotectCallback callback) override {
#if !BUILDFLAG(IS_ANDROID)
    callback = mojo::WrapCallbackWithDefaultInvokeIfNotRun(
        std::move(callback), std::optional<std::vector<uint8_t>>());
#endif
    base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
        base::BindOnce(&SyncPlatform::Unprotect, base::Unretained(g_platform), data), std::move(callback));
  }
  void Emit(const std::string& event, const std::string& json) override {
    g_platform->OnEvent(event, json);
  }

 private:
  struct Waiting { std::string method, args; SyncCallback callback; };
  using Loaders = std::list<std::unique_ptr<network::SimpleURLLoader>>;

  // A call the runner never answers, because it ended, still answers here.
  void Send(const std::string& method, const std::string& args, SyncCallback callback) {
    service_->Call(method, args, mojo::WrapCallbackWithDefaultInvokeIfNotRun(std::move(callback), false, std::string("ended")));
  }

  void Fetched(Loaders::iterator it, FetchCallback callback, std::optional<std::string> body) {
    auto loader = std::move(*it);
    loaders_.erase(it);
    const auto* head = loader->ResponseInfo();
    if (!head || !head->headers) {
      std::move(callback).Run(net::ErrorToString(loader->NetError()), 0, "{}", {});
      return;
    }
    base::DictValue headers;
    size_t iter = 0;
    std::string name, value;
    while (head->headers->EnumerateHeaderLines(&iter, &name, &value)) headers.Set(base::ToLowerASCII(name), value);
    std::string text = body.value_or("");
    std::move(callback).Run("", head->headers->response_code(), base::WriteJson(headers).value_or("{}"),
                            std::vector<uint8_t>(text.begin(), text.end()));
  }

  void SealSaves() {
    base::AutoLock lock(saves_lock_);
    saves_.Seal();
  }

  // The writer's sequence only, as unsaved_ and refused_ are. The runner is never destroyed.
  static bool WriteFile(const base::FilePath& path, const std::string& data) {
    return base::CreateDirectory(path.DirName()) && base::ImportantFileWriter::WriteFileAtomically(path, data);
  }
  void WriteOnWriter(base::FilePath path, std::shared_ptr<StoreSaves::Save> save, base::TimeTicks asked) {
    const base::TimeTicks began = base::TimeTicks::Now();
    std::string data;
    {
      base::AutoLock lock(saves_lock_);
      data = StoreSaves::Take(*save);
    }
    const bool written = WriteFile(path, data);
    // Everything Sync agrees on waits for these, so a disk this slow is worth a line,
    // one each time it falls behind.
    const base::TimeTicks ended = base::TimeTicks::Now();
    const bool slow = ended - asked > base::Seconds(3);
    if (slow && !slow_) {
      LOG(ERROR) << "sync: " << path.BaseName() << " waited " << (began - asked).InMilliseconds()
                 << " ms and took " << (ended - began).InMilliseconds() << " ms to write";
    }
    slow_ = slow;
    if (written) { unsaved_.erase(path); return; }
    LOG(ERROR) << "sync: could not write " << path.BaseName();
    unsaved_[path] = std::move(data);
  }
  void RefuseOnWriter() { refused_ = true; }
  // A newer copy on disk retires an older one still waiting to be tried again.
  bool PersistOnWriter(base::FilePath path, std::string data) {
    if (!WriteFile(path, data)) return false;
    unsaved_.erase(path);
    return true;
  }
  // The runner believes a store is saved once it has handed it over, and won't hand it over
  // again until it changes: a write that failed is this side's to finish.
  bool FlushOnWriter() {
    for (auto it = unsaved_.begin(); it != unsaved_.end();)
      it = WriteFile(it->first, it->second) ? unsaved_.erase(it) : std::next(it);
    return unsaved_.empty() && !refused_;
  }
  std::pair<std::string, Stores> LoadOnWriter(base::FilePath dir) {
    // The next runner starts from the disk: what the last one could not save is gone with it.
    unsaved_.clear();
    refused_ = false;
    return std::make_pair(ReadBundle(), ReadStores(dir));
  }

  void Start() {
    CHECK(g_platform);
    starting_ = true;
    SealSaves();
    // On the writer's sequence: a restart reads what the last runner wrote, not what it had.
    writer_->PostTaskAndReplyWithResult(FROM_HERE,
        base::BindOnce(&Runner::LoadOnWriter, base::Unretained(this), g_platform->StoreDir()),
        base::BindOnce(&Runner::Loaded, base::Unretained(this)));
  }
  void Loaded(std::pair<std::string, Stores> loaded) {
    if (loaded.first.empty()) { Fail("bundle"); return; }
    service_ = content::ServiceProcessHost::Launch<mojom::SyncRunner>(
        content::ServiceProcessHost::Options().WithDisplayName("Blanc Sync").Pass());
    service_.set_disconnect_handler(base::BindOnce(&Runner::Ended, base::Unretained(this)));
    host_.reset();
    service_->Start(loaded.first, loaded.second, g_platform->ConfigJson(), host_.BindNewPipeAndPassRemote(),
                    base::BindOnce(&Runner::Started, base::Unretained(this)));
  }
  void Started(bool ready) {
    if (!ready) { Fail("start"); return; }
    ready_ = true;
    ready_at_ = base::TimeTicks::Now();
    starting_ = false;
    auto pending = std::move(waiting_);
    for (auto& call : pending) Send(call.method, call.args, std::move(call.callback));
  }
  // Android ends background processes in normal use, so an end is only a crash soon after
  // starting: three of those in ten minutes stop the runner, as the blocker's limit does.
  void Ended() {
    const base::TimeTicks now = base::TimeTicks::Now();
    const bool crash = !ready_ || now - ready_at_ < kCrashWindow;
    service_.reset();
    host_.reset();
    ready_ = false;
    starting_ = false;
    if (crash) {
      std::erase_if(crashes_, [&](base::TimeTicks at) { return now - at > kCrashLimitWindow; });
      crashes_.push_back(now);
      if (crashes_.size() >= kCrashLimit) { failed_ = true; Fail("ended"); return; }
    }
    if (!waiting_.empty()) Start();
  }
  void Fail(const char* why) {
    LOG(ERROR) << "sync: runner failed: " << why;
    starting_ = false;
    auto pending = std::move(waiting_);
    for (auto& call : pending) std::move(call.callback).Run(false, why);
  }

  mojo::Remote<mojom::SyncRunner> service_;
  mojo::Receiver<mojom::SyncHost> host_{this};
  bool ready_ = false, starting_ = false, failed_ = false;
  base::TimeTicks ready_at_;
  std::vector<base::TimeTicks> crashes_;
  std::list<Waiting> waiting_;
  Loaders loaders_;
  base::Lock saves_lock_;
  StoreSaves saves_ GUARDED_BY(saves_lock_);
  std::map<base::FilePath, std::string> unsaved_;
  bool refused_ = false;
  bool slow_ = false;
  scoped_refptr<base::SequencedTaskRunner> writer_ = base::ThreadPool::CreateSequencedTaskRunner(
      {base::MayBlock(), base::TaskShutdownBehavior::BLOCK_SHUTDOWN});
};
}  // namespace

void SetSyncPlatform(SyncPlatform* platform) { g_platform = platform; }
void SyncCall(std::string method, std::string args_json, SyncCallback callback) {
  Runner::Get().Call(std::move(method), std::move(args_json), std::move(callback));
}
}  // namespace blanc
