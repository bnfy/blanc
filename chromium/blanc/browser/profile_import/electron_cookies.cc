// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/browser/profile_import/electron_cookies.h"

#include <stddef.h>

#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>

#include "base/containers/span.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/files/scoped_temp_dir.h"
#include "base/time/time.h"
#include "components/os_crypt/async/common/encryptor.h"
#include "crypto/hash.h"
#include "net/cookies/canonical_cookie.h"
#include "net/cookies/cookie_constants.h"
#include "net/cookies/cookie_partition_key.h"
#include "sql/database.h"
#include "sql/statement.h"

namespace blanc::profile_import {

namespace {

// The database's versions this reads (net/extras/sqlite): 24 put the host's
// SHA-256 in front of each sealed value.
constexpr int kOldestVersion = 23;
constexpr int kHostHashVersion = 24;
constexpr int kNewestVersion = 24;
constexpr size_t kMaxCookies = 20000;

// Chromium moved the database into Network/ when the network service got its
// own sandbox; Electron keeps an older profile's where it was.
base::FilePath CookiesFile(const base::FilePath& storage) {
  const base::FilePath moved =
      storage.AppendASCII("Network").AppendASCII("Cookies");
  return base::PathExists(moved) ? moved : storage.AppendASCII("Cookies");
}

net::CookiePriority PriorityOf(int value) {
  return value == 0   ? net::COOKIE_PRIORITY_LOW
         : value == 2 ? net::COOKIE_PRIORITY_HIGH
                      : net::COOKIE_PRIORITY_MEDIUM;
}

net::CookieSameSite SameSiteOf(int value) {
  switch (value) {
    case 0:
      return net::CookieSameSite::NO_RESTRICTION;
    case 1:
      return net::CookieSameSite::LAX_MODE;
    case 2:
      return net::CookieSameSite::STRICT_MODE;
    default:
      return net::CookieSameSite::UNSPECIFIED;
  }
}

net::CookieSourceScheme SchemeOf(int value) {
  return value == 1   ? net::CookieSourceScheme::kNonSecure
         : value == 2 ? net::CookieSourceScheme::kSecure
                      : net::CookieSourceScheme::kUnset;
}

net::CookieSourceType TypeOf(int value) {
  return value == 1   ? net::CookieSourceType::kHTTP
         : value == 2 ? net::CookieSourceType::kScript
                      : net::CookieSourceType::kOther;
}

std::optional<std::string> OpenValue(const os_crypt_async::Encryptor& encryptor,
                                     const std::string& sealed,
                                     const std::string& host,
                                     bool host_hash) {
  std::string value;
  if (!encryptor.DecryptString(sealed, &value)) {
    return std::nullopt;
  }
  if (!host_hash) {
    return value;
  }
  const auto hash = crypto::hash::Sha256(host);
  if (value.size() < hash.size() ||
      base::as_byte_span(value).first(hash.size()) != base::span(hash)) {
    return std::nullopt;
  }
  return value.substr(hash.size());
}

}  // namespace

ElectronCookies::ElectronCookies() = default;
ElectronCookies::ElectronCookies(ElectronCookies&&) = default;
ElectronCookies& ElectronCookies::operator=(ElectronCookies&&) = default;
ElectronCookies::~ElectronCookies() = default;

bool HasElectronCookies(const base::FilePath& storage) {
  const base::FilePath file = CookiesFile(storage);
  return !base::IsLink(file) && base::PathExists(file) &&
         !base::DirectoryExists(file);
}

ElectronCookies ReadElectronCookies(
    const base::FilePath& storage,
    const os_crypt_async::Encryptor& encryptor) {
  ElectronCookies out;
  if (!HasElectronCookies(storage)) {
    return out;
  }
  out.failed = true;
  // SQLite may finish an interrupted write when it opens a file, so it gets a
  // copy; its values stay sealed there.
  base::ScopedTempDir folder;
  const base::FilePath source = CookiesFile(storage);
  if (!folder.CreateUniqueTempDir()) {
    return out;
  }
  const base::FilePath copy = folder.GetPath().AppendASCII("Cookies");
  if (!base::CopyFile(source, copy)) {
    return out;
  }
  for (const char* suffix : {"-journal", "-wal"}) {
    const base::FilePath beside = source.InsertBeforeExtensionASCII(suffix);
    if (base::PathExists(beside) &&
        !base::CopyFile(beside, copy.InsertBeforeExtensionASCII(suffix))) {
      return out;
    }
  }
  sql::Database db(sql::Database::Tag("Cookie"));
  if (!db.Open(copy)) {
    return out;
  }
  int version = 0;
  {
    sql::Statement meta(
        db.GetUniqueStatement("SELECT value FROM meta WHERE key='version'"));
    if (!meta.is_valid() || !meta.Step()) {
      return out;
    }
    version = meta.ColumnInt(0);
  }
  if (version < kOldestVersion || version > kNewestVersion) {
    return out;
  }
  sql::Statement rows(db.GetUniqueStatement(
      "SELECT creation_utc,host_key,top_frame_site_key,name,value,path,"
      "expires_utc,is_secure,is_httponly,last_access_utc,has_expires,"
      "is_persistent,priority,encrypted_value,samesite,source_scheme,"
      "source_port,last_update_utc,source_type,has_cross_site_ancestor "
      "FROM cookies"));
  if (!rows.is_valid()) {
    return out;
  }
  const base::Time now = base::Time::Now();
  while (out.cookies.size() < kMaxCookies && rows.Step()) {
    const base::Time expires = rows.ColumnTime(6);
    if (!rows.ColumnBool(10) || !rows.ColumnBool(11) || expires <= now) {
      continue;
    }
    const std::string host = rows.ColumnString(1);
    std::optional<std::string> value = rows.ColumnString(4);
    if (const std::string sealed = rows.ColumnBlobAsString(13);
        !sealed.empty()) {
      value = value->empty() ? OpenValue(encryptor, sealed, host,
                                         version >= kHostHashVersion)
                             : std::nullopt;
    }
    const auto partition = net::CookiePartitionKey::FromStorage(
        rows.ColumnString(2), rows.ColumnBool(19));
    std::unique_ptr<net::CanonicalCookie> cookie;
    if (value && partition.has_value()) {
      cookie = net::CanonicalCookie::FromStorage(
          rows.ColumnString(3), std::move(*value), host, rows.ColumnString(5),
          rows.ColumnTime(0), expires, rows.ColumnTime(9), rows.ColumnTime(17),
          rows.ColumnBool(7), rows.ColumnBool(8), SameSiteOf(rows.ColumnInt(14)),
          PriorityOf(rows.ColumnInt(12)), partition.value(),
          SchemeOf(rows.ColumnInt(15)), rows.ColumnInt(16),
          TypeOf(rows.ColumnInt(18)),
          net::CanonicalCookieFromStorageCallSite::kCookieManager);
    }
    if (!cookie) {
      ++out.unreadable;
      continue;
    }
    out.cookies.push_back(std::move(*cookie));
  }
  out.failed = !rows.Succeeded();
  return out;
}

}  // namespace blanc::profile_import
