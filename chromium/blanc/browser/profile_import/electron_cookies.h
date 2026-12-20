// Copyright 2026 Bananify Creative. MIT; see LICENSE.
//
// A Blanc 1.x profile's cookies, read from a copy of its Cookies database.
#ifndef BLANC_BROWSER_PROFILE_IMPORT_ELECTRON_COOKIES_H_
#define BLANC_BROWSER_PROFILE_IMPORT_ELECTRON_COOKIES_H_

#include <vector>

#include "base/files/file_path.h"
#include "components/os_crypt/async/common/encryptor.h"
#include "net/cookies/canonical_cookie.h"

namespace blanc::profile_import {

struct ElectronCookies {
  ElectronCookies();
  ElectronCookies(ElectronCookies&&);
  ElectronCookies& operator=(ElectronCookies&&);
  ~ElectronCookies();

  std::vector<net::CanonicalCookie> cookies;
  // Rows left out because their value could not be opened or was damaged.
  int unreadable = 0;
  // The database is there but could not be read at all.
  bool failed = false;
};

// Whether |storage| (a 1.x profile's Chromium folder) has cookies to read.
bool HasElectronCookies(const base::FilePath& storage);

// Every cookie that would outlive a restart and hasn't expired. Blocking.
ElectronCookies ReadElectronCookies(
    const base::FilePath& storage,
    const os_crypt_async::Encryptor& encryptor);

}  // namespace blanc::profile_import

#endif  // BLANC_BROWSER_PROFILE_IMPORT_ELECTRON_COOKIES_H_
