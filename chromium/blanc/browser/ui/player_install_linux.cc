// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#include "blanc/browser/ui/player_install_platform.h"

#include <algorithm>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/containers/span.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/functional/callback_helpers.h"
#include "base/location.h"
#include "base/memory/scoped_refptr.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/strings/string_split.h"
#include "base/strings/string_util.h"
#include "base/task/sequenced_task_runner.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "blanc/browser/ui/player_handoff.h"
#include "blanc/browser/ui/player_handoff_lookup.h"
#include "components/dbus/thread_linux/dbus_thread_linux.h"
#include "dbus/bus.h"
#include "dbus/message.h"
#include "dbus/object_path.h"
#include "dbus/object_proxy.h"

namespace blanc::player {
namespace {

// Must be filled from a hosted run of pkcon resolve on Ubuntu and Fedora
// before this feature ships. Record the run here. Never guess an origin.
// Read at run time, not as a constant: an empty list would otherwise make the
// install path unreachable code, which the build treats as an error.
const std::vector<std::string_view>& BlancRepositoryOrigins() {
  static const base::NoDestructor<std::vector<std::string_view>> origins;
  return *origins;
}
constexpr char kService[] = "org.freedesktop.PackageKit";
constexpr char kRoot[] = "/org/freedesktop/PackageKit";
constexpr char kTransaction[] = "org.freedesktop.PackageKit.Transaction";
constexpr char kProperties[] = "org.freedesktop.DBus.Properties";
constexpr char kBus[] = "org.freedesktop.DBus";
// PackageKit's pk-enum.h uses the enum value as a bit index for flags.
constexpr uint64_t kFilterNotInstalled = 1ULL << 3;
constexpr uint64_t kOnlyTrusted = 1ULL << 1;
constexpr uint32_t kExitSuccess = 1;

bool Allowed(const std::string& id) {
  const auto parts = base::SplitStringPiece(id, ";", base::KEEP_WHITESPACE, base::SPLIT_WANT_ALL);
  return parts.size() == 4 && parts[0] == "blanc-player" && !parts[1].empty() &&
         (parts[2] == "amd64" || parts[2] == "x86_64") && !parts[3].empty() &&
         std::ranges::find(BlancRepositoryOrigins(), parts[3]) != BlancRepositoryOrigins().end();
}

// The shared system bus performs I/O on Chromium's D-Bus thread. Merely
// looking for the service must not activate it or refresh package lists.
dbus::ObjectProxy* BusProxy() {
  return dbus_thread_linux::GetSharedSystemBus()->GetObjectProxy(kBus, dbus::ObjectPath("/org/freedesktop/DBus"));
}

struct Availability {
  bool present = false;
  bool checking = false;
  base::TimeTicks checked;

  void Store(bool found) {
    checking = false;
    checked = base::TimeTicks::Now();
    const bool changed = present != found;
    present = found;
    if (changed) PlayerInstallAvailabilityChanged();
  }

  void Names(dbus::Response* response) {
    std::vector<std::string> names;
    Store(response && dbus::MessageReader(response).PopArrayOfStrings(&names) &&
          std::ranges::find(names, kService) != names.end());
  }

  void Owner(dbus::Response* response) {
    bool owned = false;
    if (response && dbus::MessageReader(response).PopBool(&owned) && owned) return Store(true);
    dbus::MethodCall list(kBus, "ListActivatableNames");
    BusProxy()->CallMethod(&list, 5000, base::BindOnce(&Availability::Names, base::Unretained(this)));
  }

  bool Check() {
    if (!checking && (checked.is_null() || base::TimeTicks::Now() - checked > base::Minutes(1))) {
      checking = true;
      dbus::MethodCall owner(kBus, "NameHasOwner");
      dbus::MessageWriter(&owner).AppendString(kService);
      BusProxy()->CallMethod(&owner, 5000, base::BindOnce(&Availability::Owner, base::Unretained(this)));
    }
    return present;
  }
};

// A fresh object path and fresh subscriptions for each step. The method
// reply only acknowledges the request. Finished carries its actual result.
class PackageInstall {
 public:
  void Start(base::RepeatingCallback<void(int)> progress, base::OnceCallback<void(bool)> done);
  void Cancel();

 private:
  enum class Step { kRefresh, kResolve, kInstall };
  void Begin(Step step);
  void Created(dbus::Response* response);
  void Connected(const std::string&, const std::string&, bool ok);
  void HintsSet(dbus::Response* response);
  void Accepted(dbus::Response* response);
  void Package(dbus::Signal* signal);
  void Properties(dbus::Signal* signal);
  void Finished(dbus::Signal* signal);
  void Timeout();
  void ReleaseTransaction();
  void End(bool success);
  dbus::ObjectProxy* Proxy() {
    return dbus_thread_linux::GetSharedSystemBus()->GetObjectProxy(kService, path_);
  }

  Step step_ = Step::kRefresh;
  dbus::ObjectPath path_;
  int connecting_ = 0;
  std::string package_;
  bool refused_ = false;
  base::OneShotTimer timer_;
  base::RepeatingCallback<void(int)> progress_;
  base::OnceCallback<void(bool)> done_;
  base::WeakPtrFactory<PackageInstall> weak_{this};
};

PackageInstall& Current() {
  static base::NoDestructor<PackageInstall> current;
  return *current;
}

void PackageInstall::Start(base::RepeatingCallback<void(int)> progress, base::OnceCallback<void(bool)> done) {
  if (done_ || !PackageKitPresent() || BlancRepositoryOrigins().empty()) {
    std::move(done).Run(false);
    return;
  }
  progress_ = std::move(progress);
  done_ = std::move(done);
  refused_ = false;
  package_.clear();
  Begin(Step::kRefresh);
}

void PackageInstall::Begin(Step step) {
  step_ = step;
  timer_.Start(FROM_HERE, base::Minutes(5), base::BindOnce(&PackageInstall::Timeout, weak_.GetWeakPtr()));
  auto* service = dbus_thread_linux::GetSharedSystemBus()->GetObjectProxy(kService, dbus::ObjectPath(kRoot));
  dbus::MethodCall create(kService, "CreateTransaction");
  service->CallMethod(&create, dbus::ObjectProxy::TIMEOUT_USE_DEFAULT,
                      base::BindOnce(&PackageInstall::Created, weak_.GetWeakPtr()));
}

void PackageInstall::Created(dbus::Response* response) {
  if (!response || !dbus::MessageReader(response).PopObjectPath(&path_) ||
      path_.value().empty() || path_.value() == "/" || path_.value() == kRoot) return End(false);
  connecting_ = step_ == Step::kResolve ? 3 : 2;
  auto* proxy = Proxy();
  proxy->ConnectToSignal(kTransaction, "Finished", base::BindRepeating(&PackageInstall::Finished, weak_.GetWeakPtr()),
                         base::BindOnce(&PackageInstall::Connected, weak_.GetWeakPtr()));
  proxy->ConnectToSignal(kProperties, "PropertiesChanged",
                         base::BindRepeating(&PackageInstall::Properties, weak_.GetWeakPtr()),
                         base::BindOnce(&PackageInstall::Connected, weak_.GetWeakPtr()));
  if (step_ == Step::kResolve) {
    proxy->ConnectToSignal(kTransaction, "Package", base::BindRepeating(&PackageInstall::Package, weak_.GetWeakPtr()),
                           base::BindOnce(&PackageInstall::Connected, weak_.GetWeakPtr()));
  }
}

void PackageInstall::Connected(const std::string&, const std::string&, bool ok) {
  if (!ok) return End(false);
  if (--connecting_ != 0) return;
  dbus::MethodCall hints(kTransaction, "SetHints");
  dbus::MessageWriter(&hints).AppendArrayOfStrings({"interactive=true"});
  Proxy()->CallMethod(&hints, dbus::ObjectProxy::TIMEOUT_USE_DEFAULT,
                      base::BindOnce(&PackageInstall::HintsSet, weak_.GetWeakPtr()));
}

void PackageInstall::HintsSet(dbus::Response* response) {
  if (!response) return End(false);
  dbus::MethodCall call(kTransaction, step_ == Step::kRefresh ? "RefreshCache" :
                                      step_ == Step::kResolve ? "Resolve" : "InstallPackages");
  dbus::MessageWriter writer(&call);
  if (step_ == Step::kRefresh) {
    writer.AppendBool(false);
  } else if (step_ == Step::kResolve) {
    writer.AppendUint64(kFilterNotInstalled);
    writer.AppendArrayOfStrings({"blanc-player"});
  } else {
    if (refused_ || !Allowed(package_)) return End(false);
    writer.AppendUint64(kOnlyTrusted);
    writer.AppendArrayOfStrings({package_});
  }
  Proxy()->CallMethod(&call, dbus::ObjectProxy::TIMEOUT_USE_DEFAULT,
                      base::BindOnce(&PackageInstall::Accepted, weak_.GetWeakPtr()));
}

void PackageInstall::Accepted(dbus::Response* response) {
  if (!response) Timeout();
}

void PackageInstall::Package(dbus::Signal* signal) {
  dbus::MessageReader reader(signal);
  uint32_t info;
  std::string id;
  // Refuse mixed origins too. An apt backend can select a different
  // candidate for a name if the sources disagree.
  if (!reader.PopUint32(&info) || !reader.PopString(&id) || !Allowed(id)) {
    refused_ = true;
    return;
  }
  if (package_.empty()) package_ = id;
}

void PackageInstall::Properties(dbus::Signal* signal) {
  dbus::MessageReader reader(signal), changes(nullptr);
  std::string interface;
  if (!reader.PopString(&interface) || interface != kTransaction || !reader.PopArray(&changes)) return;
  while (changes.HasMoreData()) {
    dbus::MessageReader entry(nullptr);
    std::string name;
    if (!changes.PopDictEntry(&entry) || !entry.PopString(&name)) return;
    uint32_t percent;
    if (name != "Percentage" || !entry.PopVariantOfUint32(&percent) || percent > 100) continue;
    const int value = static_cast<int>(percent);
    progress_.Run(step_ == Step::kRefresh ? value / 10 :
                  step_ == Step::kResolve ? 10 + value / 20 : 15 + value * 84 / 100);
    return;
  }
}

void PackageInstall::Finished(dbus::Signal* signal) {
  dbus::MessageReader reader(signal);
  uint32_t code;
  if (!reader.PopUint32(&code) || code != kExitSuccess || refused_) return End(false);
  ReleaseTransaction();
  if (step_ == Step::kRefresh) return Begin(Step::kResolve);
  if (step_ == Step::kResolve) {
    if (!Allowed(package_)) return End(false);
    return Begin(Step::kInstall);
  }
  // Confirm a runnable desktop entry before handing the tab back.
  RefreshBlancPlayer();
  PlayerInstallTaskRunner()->PostTaskAndReplyWithResult(
      FROM_HERE, base::BindOnce([] { return FindBlancPlayerBlocking().has_value(); }),
      base::BindOnce(&PackageInstall::End, weak_.GetWeakPtr()));
}

void PackageInstall::ReleaseTransaction() {
  timer_.Stop();
  weak_.InvalidateWeakPtrs();
  if (path_.value().empty()) return;
  dbus_thread_linux::GetSharedSystemBus()->RemoveObjectProxy(kService, path_, base::DoNothing());
  path_ = dbus::ObjectPath();
}

void PackageInstall::Cancel() {
  if (!done_) return;
  if (!path_.value().empty()) {
    dbus::MethodCall cancel(kTransaction, "Cancel");
    Proxy()->CallMethod(&cancel, 5000, base::DoNothing());
  }
  ReleaseTransaction();
  progress_.Reset();
  done_.Reset();  // The controller resolves all waiting callers on Cancel.
}

void PackageInstall::Timeout() {
  if (!path_.value().empty()) {
    dbus::MethodCall cancel(kTransaction, "Cancel");
    Proxy()->CallMethod(&cancel, 5000, base::DoNothing());
  }
  End(false);
}

void PackageInstall::End(bool success) {
  ReleaseTransaction();
  progress_.Reset();
  std::move(done_).Run(success);
}

}  // namespace

bool PlayerRepositoryPinned() { return !BlancRepositoryOrigins().empty(); }

bool PackageKitPresent() {
  // Trivially destructible, so a plain function-local static (no NoDestructor).
  static Availability availability;
  return PlayerRepositoryPinned() && availability.Check();
}

void InstallPlayerPackage(base::RepeatingCallback<void(int)> progress, base::OnceCallback<void(bool)> done) {
  Current().Start(std::move(progress), std::move(done));
}

void CancelPlayerPackageInstall() { Current().Cancel(); }

}  // namespace blanc::player
