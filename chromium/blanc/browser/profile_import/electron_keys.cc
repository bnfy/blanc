// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/browser/profile_import/electron_keys.h"

#include <stddef.h>
#include <stdint.h>

#include <array>
#include <memory>
#include <optional>
#include <string>
#include <utility>
#include <vector>

#include "base/base64.h"
#include "base/files/file_path.h"
#include "base/files/file_util.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/location.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/thread_pool.h"
#include "base/types/expected.h"
#include "base/values.h"
#include "build/build_config.h"
#include "components/os_crypt/async/browser/key_provider.h"
#include "components/os_crypt/async/browser/os_crypt_async.h"
// Through common's public dependencies; its own target is private.
#include "components/os_crypt/async/common/algorithm.mojom.h"  // nogncheck
#include "components/os_crypt/async/common/encryptor.h"
#include "third_party/boringssl/src/include/openssl/evp.h"

#if BUILDFLAG(IS_LINUX)
#include "components/os_crypt/async/browser/freedesktop_secret_key_provider.h"
#include "components/os_crypt/async/browser/posix_key_provider.h"
#endif

#if BUILDFLAG(IS_WIN)
#include <windows.h>

#include <wincrypt.h>

#include "base/compiler_specific.h"
#include "base/containers/span.h"
#include "base/win/scoped_localalloc.h"
#endif

namespace blanc::profile_import {

namespace {

using os_crypt_async::Encryptor;
using os_crypt_async::KeyProvider;
using os_crypt_async::OSCryptAsync;
namespace mojom = os_crypt_async::mojom;

// The raw bytes of a "v10" key; their length says which cipher they are for.
using KeyBytes = std::optional<std::vector<uint8_t>>;

// macOS: PBKDF2-HMAC-SHA1 of the Keychain password, 1003 rounds.
KeyBytes KeyFromPassword(PasswordReader password) {
  const auto text = std::move(password).Run();
  if (!text || text->empty()) {
    return std::nullopt;
  }
  static constexpr std::array<uint8_t, 9> kSalt = {'s', 'a', 'l', 't', 'y',
                                                   's', 'a', 'l', 't'};
  std::vector<uint8_t> key(Encryptor::Key::kAES128CBCKeySize);
  if (!PKCS5_PBKDF2_HMAC_SHA1(text->data(), text->size(), kSalt.data(),
                              kSalt.size(), 1003, key.size(), key.data())) {
    return std::nullopt;
  }
  return key;
}

#if BUILDFLAG(IS_WIN)
// Windows: the data folder's Local State holds the key under DPAPI, which the
// same Windows user opens.
KeyBytes KeyFromLocalState(const base::FilePath& source) {
  std::string text;
  if (!base::ReadFileToStringWithMaxSize(source.AppendASCII("Local State"),
                                         &text, 16 * 1024 * 1024)) {
    return std::nullopt;
  }
  const auto state = base::JSONReader::ReadDict(text, base::JSON_PARSE_RFC);
  const auto* sealed =
      state ? state->FindStringByDottedPath("os_crypt.encrypted_key") : nullptr;
  const auto blob = sealed ? base::Base64Decode(*sealed) : std::nullopt;
  static constexpr std::array<uint8_t, 5> kPrefix = {'D', 'P', 'A', 'P', 'I'};
  if (!blob || blob->size() <= kPrefix.size() ||
      base::span(*blob).first(kPrefix.size()) != base::span(kPrefix)) {
    return std::nullopt;
  }
  std::vector<uint8_t> body(blob->begin() + kPrefix.size(), blob->end());
  DATA_BLOB input = {static_cast<DWORD>(body.size()), body.data()};
  DATA_BLOB output = {};
  if (!::CryptUnprotectData(&input, nullptr, nullptr, nullptr, nullptr,
                            CRYPTPROTECT_UI_FORBIDDEN, &output)) {
    return std::nullopt;
  }
  auto plain = base::win::TakeLocalAlloc(output.pbData);
  std::vector<uint8_t> key(plain.get(),
                           UNSAFE_TODO(plain.get() + output.cbData));
  if (key.size() != Encryptor::Key::kAES256GCMKeySize) {
    return std::nullopt;
  }
  return key;
}
#endif

// Hands OSCryptAsync a key read off the UI thread, for opening only.
class ReadKeyProvider final : public KeyProvider {
 public:
  explicit ReadKeyProvider(base::OnceCallback<KeyBytes()> read)
      : read_(std::move(read)) {}
  ~ReadKeyProvider() override = default;

  void GetKey(KeyCallback callback) override {
    base::ThreadPool::PostTaskAndReplyWithResult(
        FROM_HERE, {base::MayBlock(), base::TaskPriority::USER_VISIBLE},
        std::move(read_),
        base::BindOnce(
            [](KeyCallback callback, KeyBytes bytes) {
              if (!bytes) {
                std::move(callback).Run(
                    "v10",
                    base::unexpected(KeyError::kTemporarilyUnavailable));
                return;
              }
              std::move(callback).Run(
                  "v10",
                  Encryptor::Key(
                      *bytes,
                      bytes->size() == Encryptor::Key::kAES256GCMKeySize
                          ? mojom::Algorithm::kAES256GCM
                          : mojom::Algorithm::kAES128CBC));
            },
            std::move(callback)));
  }
  bool UseForEncryption() override { return false; }

 private:
  base::OnceCallback<KeyBytes()> read_;
};

}  // namespace

void OpenElectronEncryptor(const base::FilePath& source,
                           const std::string& password_store,
                           PasswordReader password,
                           EncryptorReady ready) {
  std::vector<std::pair<size_t, std::unique_ptr<KeyProvider>>> providers;
  if (password) {
    providers.emplace_back(10u, std::make_unique<ReadKeyProvider>(
        base::BindOnce(&KeyFromPassword, std::move(password))));
  } else {
#if BUILDFLAG(IS_WIN)
    providers.emplace_back(10u, std::make_unique<ReadKeyProvider>(
        base::BindOnce(&KeyFromLocalState, source)));
#elif BUILDFLAG(IS_LINUX)
    // Electron names its entry after the app, which is also the name of its
    // data folder.
    static constexpr char kElectronApp[] = "Blanc";
    providers.emplace_back(
        10u, os_crypt_async::FreedesktopSecretKeyProvider::CreateReadOnly(
                 password_store, kElectronApp));
    providers.emplace_back(
        5u, std::make_unique<os_crypt_async::PosixKeyProvider>());
#endif
  }
  auto crypt = std::make_unique<OSCryptAsync>(std::move(providers));
  auto* waiting = crypt.get();
  // Kept alive by its own callback until the key is there.
  waiting->GetInstance(base::BindOnce(
      [](std::unique_ptr<OSCryptAsync> crypt, EncryptorReady ready,
         scoped_refptr<Encryptor> encryptor) {
        base::SequencedTaskRunner::GetCurrentDefault()->DeleteSoon(
            FROM_HERE, std::move(crypt));
        std::move(ready).Run(std::move(encryptor));
      },
      std::move(crypt), std::move(ready)));
}

std::optional<std::string> OpenElectronSyncKey(
    const Encryptor& encryptor,
    const std::string& protected_key) {
  const auto sealed = base::Base64Decode(protected_key);
  if (!sealed || sealed->empty()) {
    return std::nullopt;
  }
  auto text = encryptor.DecryptData(*sealed);
  const auto key = text ? base::Base64Decode(*text) : std::nullopt;
  if (!key || key->size() != 32) {
    return std::nullopt;
  }
  return text;
}

}  // namespace blanc::profile_import
