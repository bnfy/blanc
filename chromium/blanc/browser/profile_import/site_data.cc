// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/browser/profile_import/site_data.h"

#include <stdint.h>

#include <map>
#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/files/file_enumerator.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/logging.h"
#include "base/no_destructor.h"
#include "base/system/sys_info.h"
#include "base/uuid.h"
#include "blanc/browser/profile_import/site_data_rules.h"
#include "build/build_config.h"
#include "third_party/leveldatabase/env_chromium.h"
#include "third_party/leveldatabase/src/include/leveldb/db.h"
#include "third_party/leveldatabase/src/include/leveldb/iterator.h"
#include "third_party/leveldatabase/src/include/leveldb/options.h"
#include "third_party/leveldatabase/src/include/leveldb/slice.h"
#include "third_party/leveldatabase/src/include/leveldb/status.h"
#include "third_party/leveldatabase/src/include/leveldb/write_batch.h"

#if BUILDFLAG(IS_MAC)
#include <copyfile.h>
#endif

namespace blanc::profile_import {

namespace {

constexpr char kStagingFolder[] = "BlancSiteDataImport";
constexpr char kReadyFile[] = "ready";

#if !BUILDFLAG(IS_MAC)
// Room kept free after the copy, so an import never fills the disk.
constexpr int64_t kSpareBytes = int64_t{1} << 30;
#endif

std::map<base::FilePath, base::FilePath>& Offers() {
  static base::NoDestructor<std::map<base::FilePath, base::FilePath>> offers;
  return *offers;
}

bool CopyFolder(const base::FilePath& from, const base::FilePath& to) {
#if BUILDFLAG(IS_MAC)
  // A clone takes no room and no time on the same APFS volume, and is an
  // ordinary copy anywhere else.
  return copyfile(from.value().c_str(), to.value().c_str(), nullptr,
                  COPYFILE_ALL | COPYFILE_RECURSIVE | COPYFILE_CLONE |
                      COPYFILE_NOFOLLOW_SRC) == 0;
#else
  return base::CopyDirectory(from, to, /*recursive=*/true);
#endif
}

// A new profile keeps Local Storage in an SQLite file, and Chromium may prefer
// it to the folder 1.x has (storage::GetSqliteRolloutStage). The file goes
// before the folder comes.
bool RemoveNewLocalStorage(const base::FilePath& profile) {
  bool gone = true;
  for (const char* name : {"LocalStorage-journal", "LocalStorage-wal",
                           "LocalStorage-shm", "LocalStorage"}) {
    gone = base::DeleteFile(profile.AppendASCII(name)) && gone;
  }
  return gone;
}

// Copies the rows of Blanc's own pages to their 2.0 address, beside the old
// ones, which nothing reads again. Best effort: the sites' rows matter more.
void MoveOwnPages(const base::FilePath& database) {
  leveldb_env::Options options;
  options.create_if_missing = false;
  std::unique_ptr<leveldb::DB> db;
  if (!base::DirectoryExists(database) ||
      !leveldb_env::OpenDB(options, database.AsUTF8Unsafe(), &db).ok()) {
    return;
  }
  leveldb::WriteBatch batch;
  bool found = false;
  {
    const std::string prefix = "_blanc://";
    std::unique_ptr<leveldb::Iterator> rows(
        db->NewIterator(leveldb::ReadOptions()));
    for (rows->Seek(prefix); rows->Valid() && rows->key().starts_with(prefix);
         rows->Next()) {
      if (const auto moved = OwnPageRow(rows->key().ToString())) {
        batch.Put(*moved, rows->value());
        found = true;
      }
    }
  }
  if (!found) {
    return;
  }
  for (std::string_view old : kOldMetaRows) {
    std::string meta;
    if (db->Get(leveldb::ReadOptions(), leveldb::Slice(old.data(), old.size()),
                &meta)
            .ok()) {
      batch.Put(leveldb::Slice(kOwnPagesMetaRow.data(), kOwnPagesMetaRow.size()),
                meta);
      break;
    }
  }
  leveldb::WriteOptions durable;
  durable.sync = true;
  if (!db->Write(durable, &batch).ok()) {
    LOG(ERROR) << "Blanc's own pages' storage was not imported.";
  }
}

}  // namespace

base::FilePath SiteDataStaging(const base::FilePath& profile) {
  return profile.AppendASCII(kStagingFolder);
}

base::FilePath NewStaging(const base::FilePath& user_data) {
  return user_data.AppendASCII(
      std::string(kStagingFolder) + "-" +
      base::Uuid::GenerateRandomV4().AsLowercaseString());
}

void RemoveOldStaging(const base::FilePath& user_data) {
  std::vector<base::FilePath> old;
  base::FileEnumerator folders(user_data, false,
                               base::FileEnumerator::DIRECTORIES);
  for (base::FilePath folder = folders.Next(); !folder.empty();
       folder = folders.Next()) {
    if (folder.BaseName().AsUTF8Unsafe().starts_with(
            std::string(kStagingFolder) + "-")) {
      old.push_back(folder);
    }
  }
  for (const auto& folder : old) {
    base::DeletePathRecursively(folder);
  }
}

StageResult StageSiteData(const base::FilePath& source,
                          const base::FilePath& staging) {
  std::vector<base::FilePath> folders;
  for (std::string_view name : kSiteFolders) {
    const base::FilePath folder = source.AppendASCII(name);
    if (!base::IsLink(folder) && base::DirectoryExists(folder) &&
        !base::IsDirectoryEmpty(folder)) {
      folders.push_back(folder);
    }
  }
  if (!base::DeletePathRecursively(staging)) {
    return StageResult::kFailed;
  }
  if (folders.empty()) {
    return StageResult::kNothing;
  }
  if (!base::CreateDirectory(staging)) {
    return StageResult::kFailed;
  }
#if BUILDFLAG(IS_POSIX)
  if (!base::SetPosixFilePermissions(staging, 0700)) {
    return StageResult::kFailed;
  }
#endif
#if !BUILDFLAG(IS_MAC)
  int64_t needed = kSpareBytes;
  for (const auto& folder : folders) {
    needed += base::ComputeDirectorySize(folder);
  }
  if (const auto room = base::SysInfo::AmountOfFreeDiskSpace(staging);
      room && *room < needed) {
    base::DeletePathRecursively(staging);
    return StageResult::kNoRoom;
  }
#endif
  for (const auto& folder : folders) {
    if (!CopyFolder(folder, staging.Append(folder.BaseName()))) {
      base::DeletePathRecursively(staging);
      return StageResult::kFailed;
    }
  }
  const base::FilePath databases = staging.AppendASCII("IndexedDB");
  if (base::DirectoryExists(databases)) {
    std::vector<base::FilePath> own;
    base::FileEnumerator entries(
        databases, false,
        base::FileEnumerator::FILES | base::FileEnumerator::DIRECTORIES);
    for (base::FilePath entry = entries.Next(); !entry.empty();
         entry = entries.Next()) {
      if (!KeepIndexedDbEntry(entry.BaseName().AsUTF8Unsafe())) {
        own.push_back(entry);
      }
    }
    for (const auto& entry : own) {
      base::DeletePathRecursively(entry);
    }
  }
  MoveOwnPages(staging.AppendASCII("Local Storage").AppendASCII("leveldb"));
  if (!base::WriteFile(staging.AppendASCII(kReadyFile), "1")) {
    base::DeletePathRecursively(staging);
    return StageResult::kFailed;
  }
  return StageResult::kStaged;
}

void OfferSiteData(const base::FilePath& profile,
                   const base::FilePath& staging) {
  Offers()[profile] = staging;
}

void AdoptSiteData(const base::FilePath& profile) {
  base::FilePath staging = SiteDataStaging(profile);
  if (const auto offer = Offers().find(profile); offer != Offers().end()) {
    staging = offer->second;
    Offers().erase(offer);
  }
  if (!base::PathExists(staging)) {
    return;
  }
  // Each folder moves on its own, the live one out of its way first, so a
  // crash here leaves the rest to the next start.
  if (base::PathExists(staging.AppendASCII(kReadyFile))) {
    for (std::string_view name : kSiteFolders) {
      const base::FilePath from = staging.AppendASCII(name);
      const base::FilePath to = profile.AppendASCII(name);
      if (!base::DirectoryExists(from)) {
        continue;
      }
      if (name == "Local Storage" && !RemoveNewLocalStorage(profile)) {
        LOG(ERROR) << "The new profile's Local Storage was not cleared.";
      }
      if (!base::DeletePathRecursively(to) || !base::Move(from, to)) {
        LOG(ERROR) << "A site storage folder was not imported.";
      }
    }
  }
  base::DeletePathRecursively(staging);
}

}  // namespace blanc::profile_import
