// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.

#include "blanc/browser/ui/player_install_file.h"

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "base/base64.h"
#include "base/containers/span.h"
#include "base/json/json_reader.h"
#include "base/strings/string_util.h"
#include "base/values.h"
#include "blanc/browser/ui/player_install_rules.h"
#include "build/build_config.h"
#include "build/buildflag.h"
#include "third_party/boringssl/src/include/openssl/curve25519.h"
#include "url/gurl.h"

namespace blanc::player {

std::optional<PlayerInstallFile> ParsePlayerInstallFile(
    std::string_view bytes, std::string_view signature_base64,
    base::span<const uint8_t, 32> public_key, std::string_view platform_key) {
  if (bytes.empty() || bytes.size() > kMaxInstallFileBytes) return std::nullopt;
  const auto signature = base::Base64Decode(base::TrimWhitespaceASCII(signature_base64, base::TRIM_ALL));
  if (!signature || signature->size() != 64 ||
      !ED25519_verify(base::as_byte_span(bytes).data(), bytes.size(), signature->data(), public_key.data())) {
    return std::nullopt;
  }

  const auto root = base::JSONReader::ReadDict(bytes, base::JSON_PARSE_RFC);
  if (!root || root->FindInt("schemaVersion") != 1) return std::nullopt;
  const auto* version = root->FindString("version");
  const auto* files = root->FindDict("files");
  if (!version || !InstallVersionValid(*version) || !files ||
      (platform_key != "mac-arm64" && platform_key != "windows-x64")) return std::nullopt;
  const auto* entry = files->FindDict(platform_key);
  if (!entry) return std::nullopt;
  const auto* url = entry->FindString("url");
  const auto* hash = entry->FindString("sha256");
  const int size = entry->FindInt("size").value_or(0);
  if (!url || !InstallUrlAllowed(*url) || !hash || !InstallSha256Valid(*hash) ||
      size <= 0 || !InstallSizeAllowed(size)) return std::nullopt;
  const GURL download(*url);
  if (!download.is_valid() || download.spec() != *url) return std::nullopt;
  return PlayerInstallFile{*version, download, static_cast<uint64_t>(size), *hash};
}

const char* PlayerInstallPlatformKey() {
#if BUILDFLAG(IS_MAC) && defined(ARCH_CPU_ARM64)
  return "mac-arm64";
#elif BUILDFLAG(IS_WIN) && defined(ARCH_CPU_X86_64)
  return "windows-x64";
#else
  return nullptr;
#endif
}

}  // namespace blanc::player
