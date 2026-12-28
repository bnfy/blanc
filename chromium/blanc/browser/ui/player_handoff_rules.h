// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// The pure rules of the protected-video notice's handoff to Blanc Player
// (design docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md):
// the site an Always rule stores, the shared sites that never get one, a
// stored list read back clean, and the command a Linux desktop entry gives.
// No platform code: blanc_prototype_ui.cc's test hooks read them directly.

#ifndef BLANC_BROWSER_UI_PLAYER_HANDOFF_RULES_H_
#define BLANC_BROWSER_UI_PLAYER_HANDOFF_RULES_H_

#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <vector>

#include "base/no_destructor.h"
#include "base/strings/string_split.h"
#include "base/strings/string_util.h"
#include "base/values.h"
#include "net/base/registry_controlled_domains/registry_controlled_domain.h"
#include "url/gurl.h"

namespace blanc::player {

// At most this many Always sites are kept.
inline constexpr size_t kMaxPlayerSites = 100;

// Hosts a test launch treats as shared, so the suite can try one on its own
// pages (127.0.0.1, localhost).
inline std::set<std::string>& TestSharedVideoSites() {
  static base::NoDestructor<std::set<std::string>> hosts;
  return *hosts;
}

// The key an http(s) address is matched by: its registrable domain, or the
// whole host when it has none (an IP address, localhost). Empty otherwise.
inline std::string SiteKeyFor(const GURL& url) {
  if (!url.is_valid() || !url.SchemeIsHTTPOrHTTPS() || url.host().empty()) return std::string();
  std::string domain = net::registry_controlled_domains::GetDomainAndRegistry(
      url, net::registry_controlled_domains::INCLUDE_PRIVATE_REGISTRIES);
  return base::ToLowerASCII(domain.empty() ? std::string(url.host()) : domain);
}

// Big sites that host much more than video (owner, 2026-11-30): an Always
// rule there would send a site's shopping or search to Player. amazon.* and
// google.* by the name before the public suffix, so amazon.co.uk counts.
inline bool IsSharedVideoSite(std::string_view domain) {
  if (TestSharedVideoSites().contains(std::string(domain))) return true;
  static constexpr std::string_view kShared[] = {"youtube.com", "apple.com", "microsoft.com", "facebook.com"};
  for (std::string_view shared : kShared) {
    if (domain == shared) return true;
  }
  const std::string_view name = domain.substr(0, domain.find('.'));
  return domain.find('.') != std::string_view::npos && (name == "amazon" || name == "google");
}

inline std::set<std::string>& TestVideoServices() {
  static base::NoDestructor<std::set<std::string>> hosts;
  return *hosts;
}

// Services that play only music, whose notice says song instead of video.
inline std::set<std::string>& TestMusicServices() {
  static base::NoDestructor<std::set<std::string>> hosts;
  return *hosts;
}
inline bool IsMusicService(const GURL& url) {
  const std::string domain = SiteKeyFor(url);
  return url.host() == "music.apple.com" || domain == "spotify.com" || domain == "tidal.com" ||
         TestMusicServices().contains(domain);
}

// Sites that are only a video or music service, tv.apple.com and
// music.apple.com by their own host. One that asks for protected
// playback is about to play some, so its notice does not wait for a media
// element: some may give up before making one, and they can't be checked
// without an account. Never a site that also sells or searches.
inline bool IsVideoService(const GURL& url) {
  const std::string domain = SiteKeyFor(url);
  if (domain.empty()) return false;
  if (url.host() == "tv.apple.com" || IsMusicService(url)) return true;
  if (TestVideoServices().contains(domain)) return true;
  static constexpr std::string_view kServices[] = {
      "netflix.com", "disneyplus.com", "hulu.com", "hbomax.com", "max.com", "primevideo.com",
      "peacocktv.com", "paramountplus.com"};
  for (std::string_view service : kServices) {
    if (domain == service) return true;
  }
  return false;
}

// The site an Always rule for this address stores, or nullopt when none may
// be made (not http(s), or a shared site).
inline std::optional<std::string> AlwaysSiteFor(const GURL& url) {
  std::string key = SiteKeyFor(url);
  if (key.empty() || IsSharedVideoSite(key)) return std::nullopt;
  return key;
}

// A stored list read back clean: strings only, lowercased, each one already a
// site (not an address), no shared sites, no repeats, at most 100.
inline base::ListValue CleanPlayerSites(const base::ListValue& stored) {
  base::ListValue clean;
  std::set<std::string> seen;
  for (const base::Value& entry : stored) {
    if (clean.size() >= kMaxPlayerSites) break;
    if (!entry.is_string()) continue;
    const std::string site = base::ToLowerASCII(entry.GetString());
    if (site.empty() || site.find_first_of("/:@?# ") != std::string::npos) continue;
    const std::optional<std::string> expected = AlwaysSiteFor(GURL("https://" + site + "/"));
    if (!expected || *expected != site || !seen.insert(site).second) continue;
    clean.Append(site);
  }
  return clean;
}

inline bool MatchesPlayerSite(const GURL& url, const base::ListValue& sites) {
  const std::string key = SiteKeyFor(url);
  if (key.empty()) return false;
  for (const base::Value& site : sites) {
    if (site.is_string() && site.GetString() == key) return true;
  }
  return false;
}

// The Desktop Entry Specification's two escaping layers for Exec: the
// general string escapes (\s \n \t \r \\), then the argument quoting
// (double quotes, inside which \" \` \$ \\ are escapes).
inline std::optional<std::vector<std::string>> SplitDesktopExec(std::string_view raw) {
  std::string value;
  for (size_t i = 0; i < raw.size(); ++i) {
    if (raw[i] == '\\' && i + 1 < raw.size()) {
      const char next = raw[++i];
      switch (next) {
        case 's': value += ' '; break;
        case 'n': value += '\n'; break;
        case 't': value += '\t'; break;
        case 'r': value += '\r'; break;
        case '\\': value += '\\'; break;
        default: value += '\\'; value += next;  // For the quoting layer.
      }
    } else {
      value += raw[i];
    }
  }
  std::vector<std::string> args;
  std::string current;
  bool quoted = false, any = false;
  for (size_t i = 0; i < value.size(); ++i) {
    const char c = value[i];
    if (quoted) {
      if (c == '\\' && i + 1 < value.size() && std::string_view("\"`$\\").find(value[i + 1]) != std::string_view::npos) {
        current += value[++i];
      } else if (c == '"') {
        quoted = false;
      } else {
        current += c;
      }
    } else if (c == '"') {
      quoted = any = true;
    } else if (c == ' ' || c == '\t') {
      if (any) args.push_back(std::move(current));
      current.clear();
      any = false;
    } else {
      current += c;
      any = true;
    }
  }
  if (quoted) return std::nullopt;
  if (any) args.push_back(std::move(current));
  return args;
}

// Player's command from a desktop entry's text: only an entry whose
// StartupWMClass is blanc-player (Player's own, build/player.config.cjs).
// %U or %u becomes the address; other field codes are dropped; with neither,
// the address goes last. nullopt for any other entry or an empty Exec.
inline std::optional<std::vector<std::string>> PlayerCommandFromDesktopEntry(std::string_view entry_text,
                                                                             const GURL& url) {
  if (!url.is_valid() || !url.SchemeIsHTTPOrHTTPS()) return std::nullopt;
  bool in_entry = false;
  std::optional<std::string> exec, wm_class;
  for (std::string_view line : base::SplitStringPiece(entry_text, "\n", base::TRIM_WHITESPACE, base::SPLIT_WANT_NONEMPTY)) {
    if (line.front() == '[') {
      in_entry = line == "[Desktop Entry]";
      continue;
    }
    if (!in_entry || line.front() == '#') continue;
    const size_t eq = line.find('=');
    if (eq == std::string_view::npos) continue;
    const std::string_view key = base::TrimWhitespaceASCII(line.substr(0, eq), base::TRIM_ALL);
    const std::string value(base::TrimWhitespaceASCII(line.substr(eq + 1), base::TRIM_ALL));
    if (key == "Exec" && !exec) exec = value;
    if (key == "StartupWMClass" && !wm_class) wm_class = value;
  }
  if (wm_class != "blanc-player" || !exec) return std::nullopt;
  std::optional<std::vector<std::string>> split = SplitDesktopExec(*exec);
  if (!split || split->empty()) return std::nullopt;
  std::vector<std::string> command;
  bool placed = false;
  for (const std::string& arg : *split) {
    if (arg == "%U" || arg == "%u") {
      if (!placed) command.push_back(url.spec());
      placed = true;
      continue;
    }
    if (arg.size() == 2 && arg[0] == '%') {
      if (arg[1] == '%') command.push_back("%");
      continue;
    }
    std::string kept;
    for (size_t i = 0; i < arg.size(); ++i) {
      if (arg[i] == '%' && i + 1 < arg.size()) {
        if (arg[i + 1] == '%') kept += '%';
        ++i;
        continue;
      }
      kept += arg[i];
    }
    command.push_back(kept);
  }
  if (command.empty() || command.front().empty()) return std::nullopt;
  if (!placed) command.push_back(url.spec());
  return command;
}

}  // namespace blanc::player

#endif  // BLANC_BROWSER_UI_PLAYER_HANDOFF_RULES_H_
