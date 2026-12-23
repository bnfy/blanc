// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#include "blanc/browser/ui/player_install_platform.h"

#import <CoreFoundation/CoreFoundation.h>
#import <CoreServices/CoreServices.h>
#import <Foundation/Foundation.h>
#import <Security/Security.h>

#include <stdio.h>

#include <atomic>
#include <cstdint>
#include <memory>
#include <string>
#include <utility>
#include <vector>

#include "base/apple/scoped_cftyperef.h"
#include "base/files/file.h"
#include "base/files/file_enumerator.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/functional/callback.h"
#include "base/location.h"
#include "base/mac/mac_util.h"
#include "base/process/launch.h"
#include "base/process/process.h"
#include "base/memory/scoped_refptr.h"
#include "base/task/sequenced_task_runner.h"
#include "base/time/time.h"
#include "blanc/browser/ui/player_handoff.h"

// Security.framework exports this part of Apple's SecAssessment.h without
// shipping the header in the SDK.
extern "C" {
typedef struct _SecAssessment* SecAssessmentRef;
extern CFStringRef kSecAssessmentContextKeyOperation;
extern CFStringRef kSecAssessmentOperationTypeExecute;
extern CFStringRef kSecAssessmentAssessmentVerdict;
SecAssessmentRef SecAssessmentCreate(CFURLRef, uint64_t, CFDictionaryRef, CFErrorRef*);
CFDictionaryRef SecAssessmentCopyResult(SecAssessmentRef, uint64_t, CFErrorRef*);
}

namespace blanc::player {
namespace {

NSURL* FileURL(const base::FilePath& app) {
  return [NSURL fileURLWithFileSystemRepresentation:app.value().c_str() isDirectory:YES relativeToURL:nil];
}

bool GatekeeperAllows(CFURLRef url) {
  constexpr uint64_t kEnforce = 1ULL << 26;
  constexpr uint64_t kIgnoreCache = 1ULL << 28;
  NSDictionary* context = @{(__bridge NSString*)kSecAssessmentContextKeyOperation :
                                (__bridge NSString*)kSecAssessmentOperationTypeExecute};
  base::apple::ScopedCFTypeRef<SecAssessmentRef> assessment(
      SecAssessmentCreate(url, kEnforce | kIgnoreCache, (__bridge CFDictionaryRef)context, nullptr));
  if (!assessment) return false;
  base::apple::ScopedCFTypeRef<CFDictionaryRef> result(
      SecAssessmentCopyResult(assessment.get(), kEnforce, nullptr));
  return result && CFDictionaryGetValue(result.get(), kSecAssessmentAssessmentVerdict) == kCFBooleanTrue;
}

// Blanc's downloads are quarantined, and ditto copies the mark onto every file
// it unpacks. macOS runs a quarantined app that Finder didn't move from a
// temporary read-only copy (App Translocation), where Player can't update
// itself. Call this only once the app has passed CheckPlayerAppSignature,
// which includes Gatekeeper's own assessment.
bool ReleaseFromQuarantine(const base::FilePath& app) {
  if (!base::mac::RemoveQuarantineAttribute(app)) return false;
  base::FileEnumerator items(app, true, base::FileEnumerator::FILES | base::FileEnumerator::DIRECTORIES);
  for (auto item = items.Next(); !item.empty(); item = items.Next()) {
    if (!base::IsLink(item) && !base::mac::RemoveQuarantineAttribute(item)) return false;
  }
  return items.GetError() == base::File::FILE_OK;
}

bool InstallBlocking(const base::FilePath& package, std::shared_ptr<std::atomic_bool> cancelled) {
  if (cancelled && cancelled->load()) return false;
  const auto staging = package.DirName().Append("unpacked");
  if (!base::CreateDirectory(staging)) return false;
  base::Process unpack = base::LaunchProcess(
      std::vector<std::string>{"/usr/bin/ditto", "-x", "-k", package.value(), staging.value()},
      base::LaunchOptions());
  if (!unpack.IsValid()) return false;
  int code = -1;
  const auto deadline = base::TimeTicks::Now() + base::Minutes(5);
  while (!unpack.WaitForExitWithTimeout(base::Milliseconds(200), &code)) {
    if ((cancelled && cancelled->load()) || base::TimeTicks::Now() >= deadline) {
      unpack.Terminate(1, true);
      return false;
    }
  }
  const auto app = staging.Append("Blanc Player.app");
  if (code != 0 || !CheckPlayerAppSignature(app) || !ReleaseFromQuarantine(app)) return false;

  base::FilePath folder("/Applications");
  if (!base::PathIsWritable(folder)) {
    const auto home = base::GetHomeDir();
    if (home.empty()) return false;
    folder = home.Append("Applications");
    if (!base::CreateDirectory(folder)) return false;
  }
  const auto destination = folder.Append(app.BaseName());
  if (base::IsLink(destination) || (cancelled && cancelled->load())) return false;
  // Swap in one operation. The old bundle stays in staging until registration
  // succeeds. Never fall back to copying a partial bundle into Applications.
  const bool replacing = base::PathExists(destination);
  const char* from = app.value().c_str();
  const char* to = destination.value().c_str();
  if (renamex_np(from, to, replacing ? RENAME_SWAP : RENAME_EXCL) != 0) return false;
  if ((cancelled && cancelled->load()) ||
      LSRegisterURL((__bridge CFURLRef)FileURL(destination), true) != noErr) {
    if (renamex_np(to, from, replacing ? RENAME_SWAP : RENAME_EXCL) != 0 && replacing) {
      // Keep the previous app out of the temporary directory on rollback failure.
      base::FilePath recovery;
      if (base::CreateTemporaryDirInDir(folder, ".blanc-recovery", &recovery))
        base::Move(app, recovery.Append(app.BaseName()));
    }
    return false;
  }
  return true;
}

// LaunchServices registers the app at once, but this process's lookup can
// still miss it for a moment, and OpenInBlancPlayer then finds no Player and
// leaves the page unopened. Wait for the lookup it uses.
void FinishWhenListed(base::OnceCallback<void(bool)> done, base::TimeTicks deadline) {
  if (BlancPlayerInstalled() || base::TimeTicks::Now() >= deadline) {
    std::move(done).Run(true);
    return;
  }
  base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
      FROM_HERE, base::BindOnce(&FinishWhenListed, std::move(done), deadline), base::Milliseconds(50));
}

}  // namespace

bool CheckPlayerAppSignature(const base::FilePath& app) {
  if (!base::DirectoryExists(app) || base::IsLink(app)) return false;
  NSURL* url = FileURL(app);
  base::apple::ScopedCFTypeRef<SecStaticCodeRef> code;
  base::apple::ScopedCFTypeRef<SecRequirementRef> requirement;
  if (SecStaticCodeCreateWithPath((__bridge CFURLRef)url, kSecCSDefaultFlags, code.InitializeInto()) != errSecSuccess ||
      SecRequirementCreateWithString(
          CFSTR("anchor apple generic and identifier \"me.bnfy.blanc.player\" "
                "and certificate leaf[subject.OU] = \"XYGUCY4498\""),
          kSecCSDefaultFlags, requirement.InitializeInto()) != errSecSuccess) return false;
  return SecStaticCodeCheckValidity(code.get(), kSecCSStrictValidate | kSecCSCheckAllArchitectures |
                                                   kSecCSCheckNestedCode, requirement.get()) == errSecSuccess &&
         GatekeeperAllows((__bridge CFURLRef)url);
}

void InstallDownloadedPlayer(const base::FilePath& package, base::OnceCallback<void(bool)> done,
                             std::shared_ptr<std::atomic_bool> cancelled) {
  PlayerInstallTaskRunner()->PostTaskAndReplyWithResult(
      FROM_HERE,
      base::BindOnce(&InstallBlocking, package, std::move(cancelled)),
      base::BindOnce([](base::OnceCallback<void(bool)> done, bool ok) {
        if (!ok) {
          std::move(done).Run(false);
          return;
        }
        FinishWhenListed(std::move(done), base::TimeTicks::Now() + base::Seconds(5));
      }, std::move(done)));
}

}  // namespace blanc::player
