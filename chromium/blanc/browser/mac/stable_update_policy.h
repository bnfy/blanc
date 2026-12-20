// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_BROWSER_MAC_STABLE_UPDATE_POLICY_H_
#define BLANC_BROWSER_MAC_STABLE_UPDATE_POLICY_H_
#include <cstdint>
#include <string>
#include <string_view>
// What Blanc for macOS accepts from its update feed. The feed is unsigned and
// the archive is signed, so nothing here can make Blanc install other bytes:
// it decides which signed release is offered, to whom, and when.
//
// Every rule must be in the first release, because copies already installed
// can't learn a new one before they update.
namespace blanc::stable {
// Build numbers start above every Electron Blanc's (1.56.1 is 1561).
inline constexpr int kFirstBuild = 2000;
inline constexpr int kLastBuild = 99999;
inline int UpdateBuild(std::string_view text) {
  if (text.size() < 4 || text.size() > 5 || text.front() == '0') return 0;
  int value = 0;
  for (char c : text) {
    if (c < '0' || c > '9') return 0;
    value = value * 10 + c - '0';
  }
  return value >= kFirstBuild && value <= kLastBuild ? value : 0;
}
// The major number of a plain X.Y.Z version; 0 for anything else.
inline int MajorVersion(std::string_view text) {
  int major = 0;
  for (int i = 0; i < 3; ++i) {
    int part = 0;
    size_t length = 0;
    while (length < text.size() && text[length] >= '0' && text[length] <= '9') {
      if (length == 4) return 0;
      part = part * 10 + text[length++] - '0';
    }
    if (!length || (length > 1 && text.front() == '0')) return 0;
    if (i == 0) major = part;
    text.remove_prefix(length);
    if (i < 2) {
      if (text.empty() || text.front() != '.') return 0;
      text.remove_prefix(1);
    }
  }
  return text.empty() ? major : 0;
}
inline bool ReleaseVersion(std::string_view text) { return MajorVersion(text) >= 2; }

// Sparkle never installs a lower build number, so a rollback to Electron Blanc
// is a new Electron release whose build number is above the one it replaces.
// The feed must call it a rollback, so a wrong item can't become one.
inline bool AllowUpdate(std::string_view current, std::string_view next,
                        std::string_view version, std::string_view url,
                        std::string_view arch, bool delta, bool rollback) {
  if (delta || arch != "arm64" || !UpdateBuild(current) || !UpdateBuild(next) ||
      UpdateBuild(next) <= UpdateBuild(current)) return false;
  const int major = MajorVersion(version);
  if (rollback ? major != 1 : major < 2) return false;
  const std::string name = "Blanc-" + std::string(version) +
      (rollback ? "-arm64.dmg" : "-mac-arm64.dmg");
  return url == "https://github.com/bnfy/blanc/releases/download/v" +
      std::string(version) + "/" + name;
}
// Fixed loopback origin, compiled only into local qualification builds.
inline bool AllowLocalUpdate(std::string_view current, std::string_view next,
                             std::string_view version, std::string_view url,
                             std::string_view arch, bool delta, bool rollback) {
  constexpr std::string_view origin = "http://127.0.0.1:49262/";
  if (!url.starts_with(origin)) return false;
  return AllowUpdate(current, next, version,
      "https://github.com/bnfy/blanc/releases/download/v" + std::string(version) +
          "/" + std::string(url.substr(origin.size())),
      arch, delta, rollback);
}

// A release's share of installs, 0 to 100. Missing or malformed is 0.
inline int Rollout(std::string_view text) {
  if (text.empty() || text.size() > 3 || (text.size() > 1 && text.front() == '0')) return 0;
  int value = 0;
  for (char c : text) {
    if (c < '0' || c > '9') return 0;
    value = value * 10 + c - '0';
  }
  return value <= 100 ? value : 0;
}
// This install's place in a release's rollout, 0 to 99. The seed is random and
// never leaves the Mac. Mixing in the build gives each release its own order,
// so the same people aren't first every time. (SplitMix64.)
inline int Bucket(uint64_t seed, int build) {
  uint64_t x = seed + 0x9E3779B97F4A7C15ull * static_cast<uint64_t>(build);
  x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9ull;
  x = (x ^ (x >> 27)) * 0x94D049BB133111EBull;
  return static_cast<int>((x ^ (x >> 31)) % 100);
}
// 0 stops a release for everyone. Otherwise someone who asks for updates, or
// who runs a withdrawn build, gets it at once, and the rest by their bucket.
inline bool Offered(int rollout, int bucket, bool asked, bool withdrawn) {
  return rollout > 0 && (asked || withdrawn || bucket < rollout);
}
// Whether a comma-separated list of builds names this one.
inline bool ListsBuild(std::string_view list, std::string_view build) {
  if (!UpdateBuild(build)) return false;
  while (!list.empty()) {
    const size_t comma = list.find(',');
    if (list.substr(0, comma) == build) return true;
    if (comma == std::string_view::npos) break;
    list.remove_prefix(comma + 1);
  }
  return false;
}
}  // namespace blanc::stable
#endif  // BLANC_BROWSER_MAC_STABLE_UPDATE_POLICY_H_
