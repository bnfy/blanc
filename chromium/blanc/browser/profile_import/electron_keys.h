// Copyright 2026 Bananify Creative. MIT; see LICENSE.
//
// Opening what Blanc 1.x (Electron) sealed: its cookies and its Sync key. Both
// use Chromium's OSCrypt with a key of Electron's own: in the Keychain on
// macOS, in the data folder's Local State under DPAPI on Windows, and in the
// Secret Service or KWallet (or Chromium's fixed key without either) on Linux.
// Nothing here writes to any of them.
#ifndef BLANC_BROWSER_PROFILE_IMPORT_ELECTRON_KEYS_H_
#define BLANC_BROWSER_PROFILE_IMPORT_ELECTRON_KEYS_H_

#include <optional>
#include <string>

#include "base/files/file_path.h"
#include "base/functional/callback.h"
#include "base/memory/scoped_refptr.h"
#include "components/os_crypt/async/common/encryptor.h"

namespace blanc::profile_import {

// Reads the password of 1.x's Keychain item; blocking. Used on macOS, and by
// a test launch everywhere, so no test reads a person's real key.
using PasswordReader =
    base::OnceCallback<std::optional<std::string>()>;
using EncryptorReady =
    base::OnceCallback<void(scoped_refptr<os_crypt_async::Encryptor>)>;

// |password| is null to use the platform's own place for the key. |source| is
// the 1.x data folder. The encryptor opens only what a key was found for.
void OpenElectronEncryptor(const base::FilePath& source,
                           const std::string& password_store,
                           PasswordReader password,
                           EncryptorReady ready);

// 1.x's Sync key: base64 of the sealed base64 text of 32 bytes. Returns that
// inner text, or nullopt when it cannot be opened or is not a key.
std::optional<std::string> OpenElectronSyncKey(
    const os_crypt_async::Encryptor& encryptor,
    const std::string& protected_key);

}  // namespace blanc::profile_import

#endif  // BLANC_BROWSER_PROFILE_IMPORT_ELECTRON_KEYS_H_
