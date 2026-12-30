// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#include "blanc/android/browser/blanc_pages_ui.h"
#include "blanc/android/browser/favorite_folder.h"
#include "blanc/android/browser/favorites_ops.h"
#include "blanc/android/browser/island_position.h"
#include "blanc/android/browser/sync_start_data.h"

#include <algorithm>
#include <initializer_list>
#include <map>
#include <optional>
#include <set>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

#include "base/barrier_callback.h"
#include "base/base64.h"
#include "base/files/file_path.h"
#include "base/functional/bind.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/ref_counted_memory.h"
#include "base/memory/weak_ptr.h"
#include "base/no_destructor.h"
#include "base/scoped_observation.h"
#include "base/strings/string_util.h"
#include "base/strings/string_view_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/cancelable_task_tracker.h"
#include "base/task/sequenced_task_runner.h"
#include "base/task/task_traits.h"
#include "base/task/thread_pool.h"
#include "base/time/time.h"
#include "base/timer/timer.h"
#include "base/uuid.h"
#include "base/values.h"
#include "blanc/android/pages_resources/pages_disk.h"
#include "blanc/android/pages_resources/pages_resources.h"
#include "chrome/browser/bookmarks/bookmark_model_factory.h"
#include "chrome/browser/browser_process.h"
#include "chrome/browser/favicon/favicon_service_factory.h"
#include "chrome/browser/history/history_service_factory.h"
#include "chrome/browser/profiles/profile.h"
#include "chrome/browser/search_engines/template_url_service_factory.h"
#include "components/bookmarks/browser/base_bookmark_model_observer.h"
#include "components/bookmarks/browser/bookmark_model.h"
#include "components/bookmarks/browser/bookmark_node.h"
#include "components/favicon/core/favicon_service.h"
#include "components/favicon_base/favicon_types.h"
#include "components/prefs/pref_change_registrar.h"
#include "components/prefs/pref_service.h"
#include "components/prefs/scoped_user_pref_update.h"
#include "components/search_engines/template_url.h"
#include "components/search_engines/template_url_service.h"
#include "components/history/core/browser/history_service.h"
#include "components/history/core/browser/history_service_observer.h"
#include "components/history/core/browser/history_types.h"
#include "components/keyed_service/core/service_access_type.h"
#include "components/version_info/version_info.h"
#include "content/public/browser/page_navigator.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_ui.h"
#include "content/public/browser/web_ui_data_source.h"
#include "content/public/browser/web_ui_message_handler.h"
#include "services/network/public/mojom/content_security_policy.mojom.h"
#include "third_party/skia/include/core/SkBitmap.h"
#include "ui/base/models/tree_node_iterator.h"
#include "ui/base/page_transition_types.h"
#include "ui/base/window_open_disposition.h"
#include "ui/gfx/codec/png_codec.h"
#include "ui/gfx/image/image.h"
#include "ui/gfx/image/image_skia.h"
#include "ui/gfx/image/image_skia_rep.h"
#include "url/gurl.h"

// blocker_proxy.h needs the blocker's mojom, which this target (inside webui:configs) can't depend on.
namespace content {
class BrowserContext;
}
namespace blanc {
const char* BlockerHealth();
base::DictValue BlockedThisWeek(content::BrowserContext* context);
}

namespace blanc::android {
namespace {

// The pages Android 1.0 opens (tools/android-pages.mjs PAGES).
constexpr std::string_view kPages[] = {"newtab", "bookmarks", "history", "shortcuts", "error"};

// What each page may ask over window.bowserPages. bridges.json grants more; the rest reject with
// "not-yet" until the milestone that adds them (STATUS.md). The Start Page is the desktop fork's
// and asks over its own channel instead (OnStartCall).
constexpr std::pair<std::string_view, std::string_view> kAnswered[] = {
    {"bookmarks", "bookmarks.list"},   {"bookmarks", "bookmarks.capabilities"},
    {"bookmarks", "bookmarks.remove"}, {"bookmarks", "bookmarks.clearFavicon"},
    {"bookmarks", "bookmarks.setFolder"},
    // The folder manager (December 2026; favorites_ops.h).
    {"bookmarks", "bookmarks.tree"},          {"bookmarks", "bookmarks.createFolder"},
    {"bookmarks", "bookmarks.renameFolder"},  {"bookmarks", "bookmarks.moveFolder"},
    {"bookmarks", "bookmarks.removeFolder"},  {"bookmarks", "bookmarks.move"},
    {"bookmarks", "bookmarks.removeMany"},    {"bookmarks", "bookmarks.edit"},
    {"bookmarks", "bookmarks.undo"},
    {"history", "history.list"},       {"history", "history.remove"},
    {"history", "history.clear"},      {"shortcuts", "shortcuts.list"},
};

// Shipping's languages; anything else reads English, as on desktop.
constexpr std::string_view kLocales[] = {"de", "es", "fr", "it", "pt-BR"};

// "history" for chrome://blanc/history.html; empty for anything else.
std::string PageOf(const GURL& url) {
  if (!url.SchemeIs("chrome") || url.host() != kPagesHost) return {};
  std::string_view path = url.path();
  if (!path.starts_with('/') || !path.ends_with(".html")) return {};
  path = path.substr(1, path.size() - 6);
  return std::ranges::find(kPages, path) == std::end(kPages) ? std::string() : std::string(path);
}

std::string StringsFile() {
  const std::string locale = g_browser_process->GetApplicationLocale();
  for (std::string_view candidate : kLocales) {
    if (base::EqualsCaseInsensitiveASCII(locale, candidate) ||
        (candidate.size() == 2 && locale.starts_with(std::string(candidate) + "-")))
      return "strings." + std::string(candidate) + ".js";
  }
  return "strings.en.js";
}

// The language the fork's Start Page catalog (start/strings.js) shows, as its ui-language.js pin:
// the one the other pages' strings.<code>.js is in.
std::string UiLanguage() {
  const std::string file = StringsFile();
  return file.substr(8, file.size() - 11);
}

int64_t Millis(base::Time time) { return time.InMillisecondsSinceUnixEpoch(); }

base::ListValue Favorites(bookmarks::BookmarkModel* model) {
  base::ListValue list;
  if (!model || !model->loaded()) return list;
  ui::TreeNodeIterator<const bookmarks::BookmarkNode> it(model->root_node());
  while (it.has_next()) {
    const bookmarks::BookmarkNode* node = it.Next();
    if (!node->is_url()) continue;
    const bookmarks::BookmarkNode* parent = node->parent();
    const double added = Millis(node->date_added());
    list.Append(base::DictValue()
                    .Set("id", node->uuid().AsLowercaseString())
                    .Set("url", node->url().spec())
                    .Set("title", base::UTF16ToUTF8(node->GetTitle()))
                    .Set("favicon", base::Value())
                    .Set("folder", parent && !parent->is_permanent_node()
                                       ? base::Value(base::UTF16ToUTF8(parent->GetTitle()))
                                       : base::Value())
                    .Set("addedAt", added)
                    .Set("updatedAt", added));
  }
  return list;
}

// The Start Page's pins are the fork's own (sanitizing, the cap of eight, pin and unpin), in the
// fork's profile pref, which patch 0113 registers. They stay on this phone: the iPhone has no pins,
// so nothing syncs them.
#include "blanc/browser/ui/start_page_pins.inc"

// An icon from the local favicon database as a data URL, at its sharpest stored scale, or "" for
// none. Nothing is ever fetched.
std::string FaviconDataUrl(const gfx::Image& image) {
  if (image.IsEmpty()) return std::string();
  const std::vector<gfx::ImageSkiaRep> reps = image.AsImageSkia().image_reps();
  const gfx::ImageSkiaRep* best = nullptr;
  for (const gfx::ImageSkiaRep& rep : reps) {
    if (!best || rep.scale() > best->scale()) best = &rep;
  }
  if (!best) return std::string();
  const SkBitmap& bitmap = best->GetBitmap();
  if (bitmap.drawsNothing() || bitmap.width() > 256 || bitmap.height() > 256) return std::string();
  const std::optional<std::vector<uint8_t>> png = gfx::PNGCodec::EncodeBGRASkBitmap(bitmap, false);
  return png ? "data:image/png;base64," + base::Base64Encode(*png) : std::string();
}

// window.bowserPages' calls, as the iPhone's PagesBridge answers them.
class PagesHandler : public content::WebUIMessageHandler {
 public:
  PagesHandler() = default;
  PagesHandler(const PagesHandler&) = delete;
  PagesHandler& operator=(const PagesHandler&) = delete;
  ~PagesHandler() override { Open().erase(this); }

  void RegisterMessages() override {
    web_ui()->RegisterMessageCallback(
        "blancPages", base::BindRepeating(&PagesHandler::OnCall, base::Unretained(this)));
    // The Start Page is the desktop fork's, and its own adapter asks over the fork's channel.
    web_ui()->RegisterMessageCallback(
        "blancNewTab", base::BindRepeating(&PagesHandler::OnStartCall, base::Unretained(this)));
    // android-start.js asks where the Island sits, to make room for it.
    web_ui()->RegisterMessageCallback(
        "blancAndroidIsland", base::BindRepeating(&PagesHandler::OnIslandCall, base::Unretained(this)));
    Open().insert(this);
  }

  // Repaint open internal pages without losing edits, scroll position or private state.
  static void VisualThemeChanged() {
    const base::Value id(::blanc::AndroidVisualTheme());
    for (PagesHandler* handler : Open()) {
      if (handler->IsJavascriptAllowed())
        handler->CallJavascriptFunction("blancAndroidVisualTheme", id);
    }
  }

  // Every open Start Page hears when other devices' lists change. Private ones never do.
  static void StartListsChanged() {
    for (PagesHandler* handler : Open()) handler->PushStartLists();
  }

  void OnJavascriptDisallowed() override {
    weak_factory_.InvalidateWeakPtrs();
    tracker_.TryCancelAll();
    favicons_changed_ = {};
    history_observation_.Reset();
    bookmark_observation_.Reset();
    pending_trees_.clear();
    ForgetUndo();
  }

 private:
  static std::set<PagesHandler*>& Open() {
    static base::NoDestructor<std::set<PagesHandler*>> open;
    return *open;
  }
  void PushStartLists() {
    if (!IsJavascriptAllowed() || profile()->IsOffTheRecord()) return;
    if (IsStartPage()) {
      StartEvent("remoteTabs");
      StartEvent("sentItems");
      return;
    }
    CallJavascriptFunction("__blancEmit", base::Value("start.onRemoteTabs"), base::Value(::blanc::SyncRemoteDevices()));
    CallJavascriptFunction("__blancEmit", base::Value("start.onSentItems"), base::Value(::blanc::SyncSentItems()));
  }
  Profile* profile() { return Profile::FromWebUI(web_ui()); }

  void Reply(int id, bool ok, base::Value payload) {
    if (IsJavascriptAllowed())
      CallJavascriptFunction("__blancResolve", base::Value(id), base::Value(ok), payload);
  }
  void Done(int id) { Reply(id, true, base::Value()); }

  // [id, group or null, method, args]
  void OnCall(const base::ListValue& message) {
    AllowJavascript();
    if (message.size() != 4 || !message[0].is_int() || !message[2].is_string() || !message[3].is_list())
      return;
    const int id = message[0].GetInt();
    const std::string method = message[1].is_string()
        ? message[1].GetString() + "." + message[2].GetString() : message[2].GetString();
    const std::string page = PageOf(web_ui()->GetWebContents()->GetLastCommittedURL());
    if (page.empty() || std::ranges::find(kAnswered, std::pair<std::string_view, std::string_view>(page, method)) ==
                            std::end(kAnswered)) {
      Reply(id, false, base::Value("not-yet"));
      return;
    }
    const base::ListValue& args = message[3].GetList();
    if (method == "shortcuts.list") return Reply(id, true, base::Value(base::ListValue()));
    if (method == "bookmarks.list") return Reply(id, true, base::Value(Favorites(Bookmarks())));
    if (method == "bookmarks.capabilities")
      return Reply(id, true, base::Value(base::DictValue().Set("editable", true).Set("import", false).Set("pins", false).Set("tree", true)));
    if (method.starts_with("bookmarks.") && page == "bookmarks") WatchFavorites();
    if (method == "bookmarks.remove" || method == "bookmarks.removeMany" || method == "bookmarks.tree" ||
        method == "bookmarks.createFolder" || method == "bookmarks.renameFolder" || method == "bookmarks.moveFolder" ||
        method == "bookmarks.removeFolder" || method == "bookmarks.move" || method == "bookmarks.edit" ||
        method == "bookmarks.undo")
      return FolderCall(id, method, args);
    if (method == "bookmarks.setFolder") return SetFolder(id, args);
    if (method == "history.list") return ListHistory(id, args);
    if (method == "history.remove") return RemoveHistory(id, args);
    if (method == "history.clear") return ClearHistory(id);
    // bookmarks.clearFavicon has nothing to do on Android yet.
    Done(id);
  }

  bookmarks::BookmarkModel* Bookmarks() { return BookmarkModelFactory::GetForBrowserContext(profile()); }
  history::HistoryService* History() {
    return HistoryServiceFactory::GetForProfile(profile(), ServiceAccessType::EXPLICIT_ACCESS);
  }

  // ---- The Start Page (A5b): the desktop fork's page, answered over its blancNewTab protocol ----

  bool IsStartPage() { return PageOf(web_ui()->GetWebContents()->GetLastCommittedURL()) == "newtab"; }
  // A private Start Page shares the regular profile's widgets and clock, as the fork's does.
  PrefService* StartPrefs() { return profile()->GetOriginalProfile()->GetPrefs(); }

  void StartReply(const std::string& id, bool ok, base::Value value) {
    if (IsJavascriptAllowed())
      CallJavascriptFunction("blancNewTabReply", base::Value(id), base::Value(ok), value);
  }
  // Tells this Start Page to read one kind of its data again (the fork adapter's refreshers).
  void StartEvent(const char* kind) {
    if (IsJavascriptAllowed() && IsStartPage()) CallJavascriptFunction("blancNewTabEvent", base::Value(kind));
  }

  // Every open Start Page follows a change to the widgets, the clock or Favorites at once.
  void WatchStart() {
    if (start_prefs_.prefs()) return;
    start_prefs_.Init(StartPrefs());
    start_prefs_.Add(kStartWidgets, base::BindRepeating(&PagesHandler::StartEvent, base::Unretained(this), "widgets"));
    start_prefs_.Add(kStartClock, base::BindRepeating(&PagesHandler::StartEvent, base::Unretained(this), "clock"));
    start_prefs_.Add(kStartPagePinsPref, base::BindRepeating(&PagesHandler::StartEvent, base::Unretained(this), "pins"));
    bookmarks::BookmarkModel* model = Bookmarks();
    if (model && !bookmark_observation_.IsObserving()) bookmark_observation_.Observe(model);
  }

  // Start Page, Favorites and History make room for the native Island.
  // IslandCoordinator reloads those pages when its position changes.
  void OnIslandCall(const base::ListValue& message) {
    AllowJavascript();
    const std::string page = PageOf(web_ui()->GetWebContents()->GetLastCommittedURL());
    if (!message.empty() || (page != "newtab" && page != "bookmarks" && page != "history")) return;
    CallJavascriptFunction("blancAndroidIsland", base::Value(::blanc::IslandAtTop() ? "top" : "bottom"));
  }

  // [id, method, args], as the fork's newtab-adapter.js sends them.
  void OnStartCall(const base::ListValue& message) {
    AllowJavascript();
    if (message.size() != 3 || !message[0].is_string() || !message[1].is_string() || !message[2].is_list()) return;
    const std::string& id = message[0].GetString();
    if (!IsStartPage()) return StartReply(id, false, base::Value("Not the Start Page"));
    WatchStart();
    const std::string& method = message[1].GetString();
    const base::ListValue& args = message[2].GetList();
    const bool off_the_record = profile()->IsOffTheRecord();

    if (method == "clockRead" && args.empty()) return StartReply(id, true, base::Value(StartClock()));
    if (method == "clockWrite" && args.size() == 1 && args[0].is_dict()) {
      base::DictValue update = SanitizeClockUpdate(args[0].GetDict());
      if (!update.empty()) {
        ScopedDictPrefUpdate saved(StartPrefs(), kStartClock);
        for (auto [key, value] : update) saved->Set(key, value.Clone());
        StartPrefs()->CommitPendingWrite();
      }
      return StartReply(id, true, base::Value(StartClock()));
    }
    // Billboard is the one layout (V24).
    if ((method == "layoutRead" && args.empty()) ||
        ((method == "layoutWrite" || method == "layoutInitialize") && args.size() == 1 && args[0].is_string()))
      return StartReply(id, true, base::Value("billboard"));
    if (method.starts_with("widgets")) return StartWidgets(id, method, args);

    if (method == "bookmarks" && args.empty()) {
      bookmarks::BookmarkModel* model = Bookmarks();
      // null tells the page the model is still loading; it asks again.
      return StartReply(id, true, model && model->loaded() ? base::Value(Favorites(model)) : base::Value());
    }
    // Billboard's shortcuts: ranked sites and pins, as the fork answers them.
    if (method == "topSites") return StartTopSites(id, args, off_the_record);
    if (method == "pinsList" || method == "pinsPin" || method == "pinsUnpin")
      return StartPins(id, method, args, off_the_record);
    // Android has no tab groups on the Start Page yet.
    if (method == "groupsRead") return StartReply(id, true, base::Value(base::ListValue()));
    if (method == "focusGroup" || method == "openIsland") return StartReply(id, true, base::Value(false));
    // A private Start Page gets nothing from other devices, as on desktop.
    if (method == "remoteDevices")
      return StartReply(id, true, base::Value(off_the_record ? base::ListValue() : ::blanc::SyncRemoteDevices()));
    if (method == "sentItems")
      return StartReply(id, true, base::Value(off_the_record ? base::ListValue() : ::blanc::SyncSentItems()));
    if ((method == "openSent" || method == "dismissSent") && args.size() == 1 && args[0].is_string()) {
      if (!off_the_record) ::blanc::SyncSentAction(args[0].GetString(), method == "openSent");
      return StartReply(id, true, base::Value(!off_the_record));
    }
    // The line under the clock: the week's blocks, which the blocker records for the regular profile.
    if (method == "blockedWeek")
      return StartReply(id, true, off_the_record ? base::Value() : base::Value(::blanc::BlockedThisWeek(profile())));
    // No openMahjong: Blanc doesn't offer Mahjong on phones yet, and its page isn't served here.
    // The Favorites heading opens Android's Favorites page, in this tab.
    if (method == "openSheet" && args.size() == 1 && args[0].is_string() && args[0].GetString() == "bookmarks") {
      OpenPage("bookmarks.html", WindowOpenDisposition::kCurrentTab);
      return StartReply(id, true, base::Value(true));
    }
    // Desktop's installed browser themes, the Island's band, Patron, the moving-in checklist and
    // What's New have no Android counterpart: the page shows none of them.
    if (method == "installedTheme" && args.size() == 1 && args[0].is_string())
      return StartReply(id, true, args[0].GetString().empty() ? base::Value() : base::Value(base::DictValue()));
    if (method == "islandBackdrop")
      return StartReply(id, true, base::Value(base::DictValue().Set("band", 0).Set("rail", 0)));
    if (method == "firstRun" || method == "patronCallout" || method == "checklist" || method == "whatsNew" ||
        method == "patronCalloutDismiss" || method == "checklistDismiss" || method == "whatsNewDismiss" ||
        method == "layoutUsed")
      return StartReply(id, true, base::Value());
    if (method == "launchSunrise") return StartReply(id, true, base::Value(false));
    // Onboarding, the default browser, Settings from the page and imports come later (A5c).
    StartReply(id, false, base::Value("not-yet"));
  }

  // `page` is a file the WebUI serves, with any query.
  void OpenPage(const char* page, WindowOpenDisposition disposition) {
    const GURL url(std::string("chrome://") + kPagesHost + "/" + page);
    web_ui()->GetWebContents()->OpenURL(
        content::OpenURLParams(url, content::Referrer(), disposition, ui::PAGE_TRANSITION_AUTO_BOOKMARK, false),
        /*navigation_handle_callback=*/{});
  }

  // Let the shared clock model supply Allo and its defaults. A phone that
  // explicitly chose Flex keeps its tall clock. Always solid (#1504).
  base::DictValue StartClock() {
    base::DictValue clock = StartPrefs()->GetDict(kStartClock).Clone();
    clock.Set("newtabClockStyle", "solid");
    // The shared adapter leaves private mobile defaults to the host. Match
    // the regular Allo face without changing a saved weight or the Flex face.
    const std::string* font = clock.FindString("newtabClockFont");
    if (profile()->IsOffTheRecord() && (!font || *font == "allo") &&
        !clock.contains("newtabClockWeight")) {
      clock.Set("newtabClockWeight", 870);
    }
    return clock;
  }

  // The fork's SanitizeClockUpdate (billboard_clock_settings.inc) without the style: Android never
  // writes one, so a Glass chosen elsewhere stays for the devices that draw it.
  static base::DictValue SanitizeClockUpdate(const base::DictValue& input) {
    base::DictValue out;
    const auto pick = [&](const char* key, std::initializer_list<std::string_view> allowed) {
      const std::string* value = input.FindString(key);
      if (value && std::ranges::find(allowed, *value) != allowed.end()) out.Set(key, *value);
    };
    pick("newtabClockFont", {"allo", "flex"});
    pick("newtabClockColor", {"auto", "sage", "sky", "iris", "rose", "clay", "sand", "slate", "graphite"});
    const auto integer = [&](const char* key, int min, int max) {
      const std::optional<int> value = input.FindInt(key);
      if (value && *value >= min && *value <= max) out.Set(key, *value);
    };
    integer("newtabClockWeight", 100, 1000);
    integer("newtabClockTone", 0, 100);
    integer("newtabClockHeight", 100, 300);
    return out;
  }

  // The Start Page's widgets (V24, V26): blanc_prototype_ui.cc's handler, on Android's profile. A
  // phone that never chose starts with none, as a new desktop profile does.
  void StartWidgets(const std::string& id, const std::string& method, const base::ListValue& args) {
    static constexpr std::string_view kNames[] = {"favorites", "devices", "shortcuts"};
    static constexpr std::string_view kCards[] = {"favorites", "devices", "sent"};
    static constexpr int kSizes[] = {240, 360, 480, 600, 720};
    const auto named = [](std::string_view name) { return std::ranges::find(kNames, name) != std::end(kNames); };
    const auto card = [](std::string_view name) { return std::ranges::find(kCards, name) != std::end(kCards); };
    const auto size = [](int value) { return std::ranges::find(kSizes, value) != std::end(kSizes); };
    const auto sizable = [](std::string_view name) { return name == "favorites" || name == "devices"; };
    PrefService* prefs = StartPrefs();
    if (!prefs->GetDict(kStartWidgets).FindInt("v")) {
      prefs->SetDict(kStartWidgets, base::DictValue().Set("v", 1).Set("favorites", false).Set("devices", false)
                                        .Set("shortcuts", false).Set("from", "android"));
    }
    // Where each card sits: unknown or repeated names dropped, a missing card back on its default side.
    const auto place = [&](const base::ListValue* left, const base::ListValue* right) {
      base::ListValue l, r;
      std::set<std::string> seen;
      const auto take = [&](const base::ListValue* from, base::ListValue& to) {
        if (!from) return;
        for (const base::Value& item : *from) {
          if (item.is_string() && card(item.GetString()) && seen.insert(item.GetString()).second)
            to.Append(item.GetString());
        }
      };
      take(left, l);
      take(right, r);
      for (std::string_view name : kCards) {
        if (!seen.contains(std::string(name))) (sizable(name) ? l : r).Append(name);
      }
      return base::DictValue().Set("left", std::move(l)).Set("right", std::move(r));
    };
    if (method == "widgetsWrite") {
      if (args.size() != 2 || !args[0].is_string() || !args[1].is_bool() || !named(args[0].GetString()))
        return StartReply(id, false, base::Value("Unknown Start Page widget"));
      ScopedDictPrefUpdate next(prefs, kStartWidgets);
      next->Set(args[0].GetString(), args[1].GetBool());
      // The old 6-or-12 switch sets the count it stood for.
      if (args[0].GetString() == "shortcuts") next->Set("shortcutCount", args[1].GetBool() ? 12 : 6);
    } else if (method == "widgetsShortcuts") {
      if (args.size() != 1 || !args[0].is_int() || args[0].GetInt() < 1 || args[0].GetInt() > 12)
        return StartReply(id, false, base::Value("Shortcuts are 1 to 12"));
      ScopedDictPrefUpdate next(prefs, kStartWidgets);
      next->Set("shortcutCount", args[0].GetInt());
      next->Set("shortcuts", args[0].GetInt() == 12);
    } else if (method == "widgetsSize") {
      if (args.size() != 2 || !args[0].is_string() || !args[1].is_int() || !sizable(args[0].GetString()) ||
          (args[1].GetInt() != 0 && !size(args[1].GetInt())))
        return StartReply(id, false, base::Value("Unknown card size"));
      ScopedDictPrefUpdate next(prefs, kStartWidgets);
      base::DictValue* sizes = next->EnsureDict("sizes");
      if (args[1].GetInt()) sizes->Set(args[0].GetString(), args[1].GetInt());
      else sizes->Remove(args[0].GetString());
    } else if (method == "widgetsPlace") {
      if (args.size() != 2 || !args[0].is_list() || !args[1].is_list())
        return StartReply(id, false, base::Value("Unknown card place"));
      ScopedDictPrefUpdate next(prefs, kStartWidgets);
      next->Set("place", place(&args[0].GetList(), &args[1].GetList()));
    } else if (method != "widgetsRead" || !args.empty()) {
      return StartReply(id, false, base::Value("not-yet"));
    }
    // A choice is on disk at once, as in the fork: Android may end the app without warning.
    if (method != "widgetsRead") prefs->CommitPendingWrite();
    const base::DictValue& saved = prefs->GetDict(kStartWidgets);
    base::DictValue out;
    for (std::string_view name : kNames) out.Set(name, saved.FindBool(name).value_or(false));
    // A count saved by the stepper, else what the old switch stood for.
    const std::optional<int> count = saved.FindInt("shortcutCount");
    out.Set("shortcutCount",
            count && *count >= 1 && *count <= 12 ? *count : saved.FindBool("shortcuts").value_or(false) ? 12 : 6);
    const base::DictValue* saved_place = saved.FindDict("place");
    out.Set("place", place(saved_place ? saved_place->FindList("left") : nullptr,
                           saved_place ? saved_place->FindList("right") : nullptr));
    base::DictValue sizes;
    if (const base::DictValue* stored = saved.FindDict("sizes")) {
      for (auto [name, value] : *stored) {
        if (sizable(name) && value.is_int() && size(value.GetInt())) sizes.Set(name, value.GetInt());
      }
    }
    out.Set("sizes", std::move(sizes));
    StartReply(id, true, base::Value(std::move(out)));
  }

  // ---- Billboard's shortcuts: blanc_prototype_ui.cc's NewTabHandler, on Android's profile ----

  // topSites([offset, limit]): the sites visited most in the last 90 days, one per site (www.
  // folded), http(s) only, each as the page of it visited last under that page's title, with its
  // icon from the local database. A private Start Page gets none.
  //
  // Unlike desktop, which ranks Chromium's most visited (typed and bookmark visits only), every
  // visit counts here (owner, November 14: a phone reaches most sites from search results and
  // links, so typed visits alone left one shortcut). Search engines' results pages don't count, or
  // every search would put the search engine first; its home page still does.
  void StartTopSites(const std::string& id, const base::ListValue& args, bool off_the_record) {
    if (off_the_record) return StartReply(id, true, base::Value(base::ListValue()));
    int offset = 0, limit = 48;
    if (!args.empty()) {
      if (args.size() != 2 || !args[0].is_int() || !args[1].is_int() || args[0].GetInt() < 0 ||
          args[0].GetInt() > 5000 || args[1].GetInt() < 1 || args[1].GetInt() > 48)
        return StartReply(id, false, base::Value("Invalid Top Sites page"));
      offset = args[0].GetInt();
      limit = args[1].GetInt();
    }
    history::HistoryService* history = History();
    if (!history) return StartReply(id, false, base::Value("History unavailable"));
    WatchHistory(history);
    history::QueryOptions options;
    options.begin_time = base::Time::Now() - base::Days(90);
    options.max_count = 2000;
    options.duplicate_policy = history::QueryOptions::REMOVE_ALL_DUPLICATES;
    const auto task = history->QueryHistory(
        std::u16string(), options,
        base::BindOnce(&PagesHandler::OnRecentPages, weak_factory_.GetWeakPtr(), id, offset, limit), &tracker_);
    if (task == base::CancelableTaskTracker::kBadTaskId) StartReply(id, false, base::Value("History unavailable"));
  }

  // One page per address, newest first, each with its visit count.
  void OnRecentPages(std::string id, int offset, int limit, history::QueryResults pages) {
    TemplateURLService* engines = TemplateURLServiceFactory::GetForProfile(profile());
    const TemplateURLService::TemplateURLVector known =
        engines && engines->loaded() ? engines->GetTemplateURLs() : TemplateURLService::TemplateURLVector();
    const auto search_results = [&](const GURL& url) {
      return std::ranges::any_of(known, [&](const TemplateURL* engine) {
        return engine->IsSearchURL(url, engines->search_terms_data());
      });
    };
    struct Site {
      std::string key;
      GURL url;  // the site's page visited last, and its title
      std::u16string title;
      int visits = 0;
    };
    std::vector<Site> sites;
    std::map<std::string, size_t> by_key;
    for (const history::URLResult& page : pages) {
      const GURL& url = page.url();
      if (!url.SchemeIsHTTPOrHTTPS() || url.has_username() || url.has_password() || search_results(url)) continue;
      std::string key(url.host());
      if (key.starts_with("www.")) key.erase(0, 4);
      auto [found, added] = by_key.try_emplace(key, sites.size());
      if (added) sites.push_back({key, url, page.title()});
      sites[found->second].visits += page.visit_count();
    }
    // Most visits first; between equals, the one visited last.
    std::ranges::stable_sort(sites, [](const Site& a, const Site& b) { return a.visits > b.visits; });
    base::ListValue items;
    for (size_t i = static_cast<size_t>(offset); i < sites.size() && items.size() < static_cast<size_t>(limit); ++i) {
      items.Append(base::DictValue()
                       .Set("url", sites[i].url.spec())
                       .Set("key", sites[i].key)
                       .Set("title", base::UTF16ToUTF8(sites[i].title)));
    }
    WithIcons(std::move(items), base::BindOnce(&PagesHandler::ReplySites, weak_factory_.GetWeakPtr(), id));
  }
  void ReplySites(std::string id, base::ListValue sites) { StartReply(id, true, base::Value(std::move(sites))); }

  // pinsList, pinsPin(url, title), pinsUnpin(url): up to eight pages, which lead Billboard's row
  // whatever history does. A private Start Page lists them without icons and changes none.
  void StartPins(const std::string& id, const std::string& method, const base::ListValue& args, bool off_the_record) {
    PrefService* prefs = StartPrefs();
    if (method == "pinsList" && args.empty()) {
      base::ListValue pins = SanitizeStartPins(prefs->GetList(kStartPagePinsPref));
      if (off_the_record) return ReplyPins(id, std::move(pins));
      WatchHistory(History());
      return WithIcons(std::move(pins), base::BindOnce(&PagesHandler::ReplyPins, weak_factory_.GetWeakPtr(), id));
    }
    const bool pin = method == "pinsPin";
    if (pin ? args.size() != 2 || !args[0].is_string() || !args[1].is_string()
            : method != "pinsUnpin" || args.size() != 1 || !args[0].is_string())
      return StartReply(id, false, base::Value("Unsupported start-page request"));
    if (off_the_record) {
      return StartReply(id, true, pin ? base::Value(base::DictValue().Set("ok", false).Set("reason", "private"))
                                      : base::Value(false));
    }
    StartReply(id, true, ChangeStartPin(prefs, pin, args[0].GetString(), pin ? args[1].GetString() : std::string()));
  }
  // The pins as they are now, so one unpinned while its icon loaded doesn't come back.
  void ReplyPins(std::string id, base::ListValue loaded) {
    std::map<std::string, std::string> icons;
    for (const base::Value& pin : loaded) {
      const std::string* icon = pin.GetDict().FindString("favicon");
      if (icon) icons[*pin.GetDict().FindString("url")] = *icon;
    }
    base::ListValue pins = SanitizeStartPins(StartPrefs()->GetList(kStartPagePinsPref));
    for (base::Value& pin : pins) {
      const auto icon = icons.find(*pin.GetDict().FindString("url"));
      if (icon != icons.end()) pin.GetDict().Set("favicon", icon->second);
    }
    StartReply(id, true,
               base::Value(base::DictValue().Set("max", static_cast<int>(kStartPageMaxPins)).Set("pins", std::move(pins))));
  }

  // Sets each item's "favicon" from the local favicon database, then hands the items on.
  void WithIcons(base::ListValue items, base::OnceCallback<void(base::ListValue)> then) {
    favicon::FaviconService* favicons =
        FaviconServiceFactory::GetForProfile(profile(), ServiceAccessType::EXPLICIT_ACCESS);
    if (!favicons || items.empty()) return std::move(then).Run(std::move(items));
    using Icon = std::pair<size_t, std::string>;
    auto done = base::BarrierCallback<Icon>(
        items.size(), base::BindOnce(
                          [](base::ListValue items, base::OnceCallback<void(base::ListValue)> then,
                             std::vector<Icon> icons) {
                            for (auto& [i, icon] : icons) {
                              if (!icon.empty()) items[i].GetDict().Set("favicon", std::move(icon));
                            }
                            std::move(then).Run(std::move(items));
                          },
                          items.Clone(), std::move(then)));
    for (size_t i = 0; i < items.size(); ++i) {
      const auto task = favicons->GetFaviconImageForPageURL(
          GURL(*items[i].GetDict().FindString("url")),
          base::BindOnce([](size_t i, base::RepeatingCallback<void(Icon)> done,
                            const favicon_base::FaviconImageResult& result) { done.Run({i, FaviconDataUrl(result.image)}); },
                         i, done),
          &tracker_);
      if (task == base::CancelableTaskTracker::kBadTaskId) done.Run({i, std::string()});
    }
  }

  // Visits, deletions and new icons reach every open Start Page, as on desktop.
  void WatchHistory(history::HistoryService* history) {
    if (!history || history_observation_.IsObserving()) return;
    history_observation_.Observe(history);
    favicons_changed_ = history->AddFaviconsChangedCallback(base::BindRepeating(
        [](base::WeakPtr<PagesHandler> self, const std::set<GURL>&, const GURL&) {
          if (!self) return;
          self->StartEvent("topSites");
          self->StartEvent("pins");
        },
        weak_factory_.GetWeakPtr()));
  }
  class HistoryWatch : public history::HistoryServiceObserver {
   public:
    explicit HistoryWatch(PagesHandler* handler) : handler_(handler) {}
    void OnURLVisited(history::HistoryService*, const history::VisitedURLInfo&) override {
      handler_->StartEvent("topSites");
      handler_->StartEvent("pins");
    }
    // The page hides its ranked sites and pin icons until it has read them again.
    void OnHistoryDeletions(history::HistoryService*, const history::DeletionInfo&) override {
      handler_->StartEvent("topSitesInvalidated");
      handler_->StartEvent("pinIconsInvalidated");
    }
    void HistoryServiceBeingDeleted(history::HistoryService*) override {
      handler_->favicons_changed_ = {};
      handler_->history_observation_.Reset();
    }

   private:
    raw_ptr<PagesHandler> handler_;
  };

  // Favorites changed (the Island's heart, the Favorites page, Sync): the Start Page reads them again.
  // On the Favorites page: a change this page didn't make ends its Undo and redraws it, and a
  // tree asked for before the model loaded is answered once it has.
  class FavoritesWatch : public bookmarks::BaseBookmarkModelObserver {
   public:
    explicit FavoritesWatch(PagesHandler* handler) : handler_(handler) {}
    void BookmarkModelChanged() override {
      handler_->StartEvent("bookmarks");
      handler_->FavoritesChanged(/*structure=*/true);
    }
    void BookmarkModelLoaded(bool ids_reassigned) override {
      handler_->AnswerPendingTrees();
      BaseBookmarkModelObserver::BookmarkModelLoaded(ids_reassigned);
    }
    // A new icon redraws the page but leaves its Undo.
    void BookmarkNodeFaviconChanged(const bookmarks::BookmarkNode*) override {
      handler_->StartEvent("bookmarks");
      handler_->FavoritesChanged(/*structure=*/false);
    }

   private:
    raw_ptr<PagesHandler> handler_;
  };

  // ---- The Favorites page's folder manager (favorites_ops.h) ----

  bool IsFavoritesPage() { return PageOf(web_ui()->GetWebContents()->GetLastCommittedURL()) == "bookmarks"; }

  void WatchFavorites() {
    bookmarks::BookmarkModel* model = Bookmarks();
    if (model && !bookmark_observation_.IsObserving()) bookmark_observation_.Observe(model);
  }

  void FavoritesChanged(bool structure) {
    if (!IsFavoritesPage()) return;
    if (own_change_) return;
    if (structure) ForgetUndo();
    // One notice per task, however many nodes a change touches.
    if (change_posted_) return;
    change_posted_ = true;
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(
                       [](base::WeakPtr<PagesHandler> self) {
                         if (!self) return;
                         self->change_posted_ = false;
                         if (self->IsJavascriptAllowed())
                           self->CallJavascriptFunction("__blancEmit", base::Value("bookmarks.onChanged"), base::Value());
                       },
                       weak_factory_.GetWeakPtr()));
  }

  void ForgetUndo() {
    undo_.reset();
    undo_timer_.Stop();
  }

  void AnswerPendingTrees() {
    for (int id : std::exchange(pending_trees_, {})) ReplyTree(id);
  }

  // Each call answers {ok, ...}; only a broken message rejects.
  void FolderCall(int id, const std::string& method, const base::ListValue& args) {
    namespace ops = favorites_ops;
    bookmarks::BookmarkModel* model = Bookmarks();
    if (!model) return Reply(id, true, base::Value(base::DictValue().Set("ok", false).Set("error", "missing")));
    if (!model->loaded()) {
      if (method == "bookmarks.tree") return pending_trees_.push_back(id);
      return Reply(id, true, base::Value(base::DictValue().Set("ok", false).Set("error", "missing")));
    }
    if (method == "bookmarks.tree") return ReplyTree(id);
    const auto arg = [&](size_t i) -> const base::Value& {
      static const base::NoDestructor<base::Value> none;
      return i < args.size() ? args[i] : *none;
    };
    base::DictValue result;
    std::optional<ops::UndoRecord> undo;
    own_change_ = true;
    if (method == "bookmarks.createFolder") {
      result = ops::CreateFolder(model, arg(0), arg(1));
    } else if (method == "bookmarks.renameFolder") {
      result = ops::RenameFolder(model, arg(0), arg(1));
    } else if (method == "bookmarks.moveFolder") {
      result = ops::MoveFolder(model, arg(0), arg(1));
    } else if (method == "bookmarks.removeFolder") {
      undo.emplace();
      result = ops::RemoveFolder(model, arg(0), &*undo);
    } else if (method == "bookmarks.move") {
      result = ops::MoveFavorites(model, arg(0), arg(1));
    } else if (method == "bookmarks.removeMany" || method == "bookmarks.remove") {
      base::Value ids = method == "bookmarks.remove" ? base::Value(base::ListValue().Append(arg(0).Clone())) : arg(0).Clone();
      undo.emplace();
      result = ops::RemoveFavorites(model, ids, &*undo);
    } else if (method == "bookmarks.edit") {
      result = ops::EditFavorite(model, arg(0), arg(1));
      const std::string* from = result.FindString("previousUrl");
      const std::string* to = result.FindString("url");
      const std::string* title = result.FindString("title");
      // A pinned favorite's Start Page shortcut follows its new address and name.
      if (result.FindBool("ok").value_or(false) && from && to && title && !profile()->IsOffTheRecord())
        ReplaceStartPin(StartPrefs(), *from, *to, *title);
    } else if (method == "bookmarks.undo") {
      result = undo_ ? ops::Undo(model, *undo_) : base::DictValue().Set("ok", false).Set("error", "stale");
    }
    own_change_ = false;
    const bool ok = result.FindBool("ok").value_or(false);
    // Undo covers the newest change only, for 30 seconds; any other change here ends it.
    if (method != "bookmarks.undo" || ok) ForgetUndo();
    if (ok && undo && (undo->kind == ops::UndoRecord::Kind::kDelete || !undo->items.empty())) {
      undo_ = std::move(undo);
      undo_timer_.Start(FROM_HERE, base::Seconds(30), base::BindOnce(&PagesHandler::ForgetUndo, base::Unretained(this)));
    }
    Reply(id, true, base::Value(std::move(result)));
  }

  void ReplyTree(int id) {
    bookmarks::BookmarkModel* model = Bookmarks();
    if (!model || !model->loaded()) return Reply(id, true, base::Value(base::DictValue().Set("ok", false).Set("error", "missing")));
    base::ListValue urls;
    for (const GURL& url : favorites_ops::FavoriteUrls(model)) urls.Append(base::DictValue().Set("url", url.spec()));
    WithIcons(std::move(urls), base::BindOnce(&PagesHandler::ReplyTreeWithIcons, weak_factory_.GetWeakPtr(), id));
  }
  void ReplyTreeWithIcons(int id, base::ListValue loaded) {
    favorites_ops::Icons icons;
    for (const base::Value& item : loaded) {
      const std::string* url = item.GetDict().FindString("url");
      const std::string* icon = item.GetDict().FindString("favicon");
      if (url && icon) icons[*url] = *icon;
    }
    // The tree as it is now, with whatever icons came back for it.
    bookmarks::BookmarkModel* model = Bookmarks();
    if (!model || !model->loaded()) return Reply(id, true, base::Value(base::DictValue().Set("ok", false).Set("error", "missing")));
    own_change_ = true;  // Tree() may tidy folder names, which is no one's change to undo
    base::DictValue tree = favorites_ops::Tree(model, icons);
    own_change_ = false;
    Reply(id, true, base::Value(std::move(tree)));
  }

  // The favorite args[0] names (bookmarks.list's id), or null.
  const bookmarks::BookmarkNode* FavoriteNode(bookmarks::BookmarkModel* model, const base::ListValue& args) {
    const base::Uuid uuid = args.size() && args[0].is_string() ? base::Uuid::ParseLowercase(args[0].GetString()) : base::Uuid();
    const bookmarks::BookmarkNode* node = model && model->loaded() && uuid.is_valid()
        ? model->GetNodeByUuid(uuid, bookmarks::BookmarkModel::NodeTypeForUuidLookup::kLocalOrSyncableNodes)
        : nullptr;
    return node && node->is_url() ? node : nullptr;
  }

  // bookmarks.setFolder(id, folder): Move on the Favorites page. null is no folder; a folder is a
  // path ("Work › Clients") whose every name is trimmed and the whole at most 100 characters, as on
  // desktop, or the call is refused and nothing moves. Missing folders are made under Mobile
  // bookmarks, as Sync files favorites (favorite_folder.h).
  void SetFolder(int id, const base::ListValue& args) {
    bookmarks::BookmarkModel* model = Bookmarks();
    const bookmarks::BookmarkNode* node = FavoriteNode(model, args);
    if (!node || args.size() < 2) return Done(id);
    std::string folder;
    if (args[1].is_string()) {
      if (!::blanc::favorites::ValidFolderPath(args[1].GetString())) return Reply(id, false, base::Value("invalid"));
      folder = args[1].GetString();
    } else if (!args[1].is_none()) {
      return Reply(id, false, base::Value("invalid"));
    }
    own_change_ = true;
    const bookmarks::BookmarkNode* parent = FavoriteFolder(model, folder);
    if (node->parent() != parent) model->Move(node, parent, parent->children().size());
    own_change_ = false;
    ForgetUndo();
    Done(id);
  }

  // history.list({query, limit}): every visit, newest first, as desktop lists them.
  void ListHistory(int id, const base::ListValue& args) {
    history::HistoryService* history = History();
    if (!history) return Reply(id, true, base::Value(base::ListValue()));
    const base::DictValue* options = args.size() && args[0].is_dict() ? &args[0].GetDict() : nullptr;
    const std::string* query = options ? options->FindString("query") : nullptr;
    const double limit = options ? options->FindDouble("limit").value_or(500) : 500;
    history::QueryOptions query_options;
    query_options.max_count = std::clamp(static_cast<int>(limit), 1, 5000);
    query_options.duplicate_policy = history::QueryOptions::KEEP_ALL_DUPLICATES;
    history->QueryHistory(base::UTF8ToUTF16(query ? *query : std::string()), query_options,
                          base::BindOnce(&PagesHandler::OnHistory, weak_factory_.GetWeakPtr(), id), &tracker_);
  }

  void OnHistory(int id, history::QueryResults results) {
    base::ListValue list;
    for (const history::URLResult& result : results) {
      list.Append(base::DictValue()
                      .Set("url", result.url().spec())
                      .Set("title", base::UTF16ToUTF8(result.title()))
                      .Set("visitedAt", static_cast<double>(Millis(result.visit_time())))
                      .Set("favicon", base::Value()));
    }
    Reply(id, true, base::Value(std::move(list)));
  }

  // history.remove(url, visitedAt): that one visit.
  void RemoveHistory(int id, const base::ListValue& args) {
    history::HistoryService* history = History();
    const GURL url(args.size() > 1 && args[0].is_string() ? args[0].GetString() : std::string());
    if (!history || !url.is_valid() || !(args[1].is_int() || args[1].is_double())) return Done(id);
    history::ExpireHistoryArgs visit;
    visit.urls = {url};
    visit.begin_time = base::Time::FromMillisecondsSinceUnixEpoch(static_cast<int64_t>(args[1].GetDouble()));
    visit.end_time = visit.begin_time + base::Milliseconds(1);
    history->ExpireHistory({visit}, base::BindOnce(&PagesHandler::Done, weak_factory_.GetWeakPtr(), id), &tracker_);
  }

  void ClearHistory(int id) {
    history::HistoryService* history = History();
    if (!history) return Done(id);
    history->ExpireHistoryBetween({}, std::nullopt, base::Time(), base::Time::Max(), /*user_initiated=*/true,
                                  base::BindOnce(&PagesHandler::Done, weak_factory_.GetWeakPtr(), id), &tracker_);
  }

  static constexpr char kStartWidgets[] = "blanc.start.widgets";  // patch 0113
  static constexpr char kStartClock[] = "blanc.start.clock";      // patch 0113
  PrefChangeRegistrar start_prefs_;
  FavoritesWatch favorites_watch_{this};
  base::ScopedObservation<bookmarks::BookmarkModel, bookmarks::BaseBookmarkModelObserver> bookmark_observation_{
      &favorites_watch_};
  HistoryWatch history_watch_{this};
  base::ScopedObservation<history::HistoryService, history::HistoryServiceObserver> history_observation_{
      &history_watch_};
  base::CallbackListSubscription favicons_changed_;
  // The Favorites page: its last Remove or Delete, which Undo puts back.
  std::optional<favorites_ops::UndoRecord> undo_;
  base::OneShotTimer undo_timer_;
  bool own_change_ = false;
  bool change_posted_ = false;
  std::vector<int> pending_trees_;
  base::CancelableTaskTracker tracker_;
  base::WeakPtrFactory<PagesHandler> weak_factory_{this};
};

// A page's bytes, with the adapter (or the Start Page's phone files) put first in its head.
void ServePage(const std::string& file, bool start_page, content::WebUIDataSource::GotDataCallback callback,
               scoped_refptr<base::RefCountedMemory> bytes) {
  if (!bytes || !file.ends_with(".html") || PageOf(GURL("chrome://blanc/" + file)).empty())
    return std::move(callback).Run(std::move(bytes));
  std::string html(base::as_string_view(*bytes));
  const size_t head = html.find("<head>");
  if (head == std::string::npos) return std::move(callback).Run(nullptr);
  // The Start Page's own files load from start/, Android's phone script and stylesheet first.
  // Every other page loads the adapter first.
  html.insert(head + 6, start_page ? "<base href=\"start/\"><script src=\"/android-start.js\"></script>"
                                     "<link rel=\"stylesheet\" href=\"/android-start.css\">"
                                   : "<script src=\"android-pages-adapter.js\"></script>");
  // Keep the shared History document pinned while both tabs use Sunrise 2.
  const bool library_page = file == "bookmarks.html" || file == "history.html";
  if (library_page) {
    constexpr std::string_view legacy = "type=\"image/png\" href=\"icon-sunrise.png\"";
    const size_t favicon = html.find(legacy);
    if (favicon != std::string::npos) {
      html.replace(favicon, legacy.size(), "type=\"image/svg+xml\" href=\"/start/kickturn-sun.svg\"");
    }
  }
  // SettingsStore returns only generated IDs. Set the palette before the first stylesheet.
  const size_t root = html.find("<html");
  if (root != std::string::npos && root < head) {
    html.insert(root + 5, " data-visual-theme=\"" + ::blanc::AndroidVisualTheme() + "\"");
  }
  const size_t end = html.find("</head>");
  if (end != std::string::npos) {
    std::string styles;
    if (!start_page)
      styles = "<link rel=\"stylesheet\" href=\"/start/visual-themes.css\">";
    styles += "<link rel=\"stylesheet\" href=\"/android-blanc.css\">";
    if (library_page) {
      styles += "<link rel=\"stylesheet\" href=\"/android-library.css\">"
                "<script src=\"/android-library.js\"></script>";
    }
    html.insert(end, styles);
  }
  std::move(callback).Run(base::MakeRefCounted<base::RefCountedString>(std::move(html)));
}

}  // namespace

void LoadPageFile(const std::string& name, content::WebUIDataSource::GotDataCallback callback) {
  const base::FilePath root = pages_resources::DiskRoot();
  if (root.empty()) return std::move(callback).Run(pages_resources::Find(name));
  base::ThreadPool::PostTaskAndReplyWithResult(
      FROM_HERE, {base::MayBlock(), base::TaskPriority::USER_BLOCKING},
      base::BindOnce([](base::FilePath root, std::string name) {
        auto bytes = pages_resources::ReadFromDisk(root, name);
        return bytes ? bytes : pages_resources::Find(name);
      }, root, name),
      std::move(callback));
}

std::string PagesStringsFile() { return StringsFile(); }

PagesUIConfig::PagesUIConfig() : DefaultWebUIConfig("chrome", kPagesHost) {}

PagesUI::PagesUI(content::WebUI* web_ui) : content::WebUIController(web_ui) {
  auto* source = content::WebUIDataSource::CreateAndAdd(Profile::FromWebUI(web_ui), kPagesHost);
  // Shipping's pages carry their own CSPs and, like the iPhone's, use no
  // Trusted Types: the adapter sets a script's src.
  source->OverrideContentSecurityPolicy(network::mojom::CSPDirectiveName::RequireTrustedTypesFor, "");
  source->OverrideContentSecurityPolicy(network::mojom::CSPDirectiveName::TrustedTypes, "");
  source->SetRequestFilter(
      base::BindRepeating([](const std::string&) { return true; }),
      base::BindRepeating([](const std::string& path, content::WebUIDataSource::GotDataCallback callback) {
        // The private Start Page and Mahjong deals carry a query; nothing else does.
        const std::string file = path.substr(0, path.find_first_of("?#"));
        // The fork's Start Page reads its language from this before its all-language catalog
        // (start/strings.js): the one Android's other pages are in.
        if (file == "ui-language.js") {
          return std::move(callback).Run(base::MakeRefCounted<base::RefCountedString>(
              "window.__blancUiLanguage=\"" + UiLanguage() + "\";\n"));
        }
        // The fork's Start Page is served only as the Start Page, at newtab.html.
        if (file.starts_with("start/") && file.ends_with(".html")) return std::move(callback).Run(nullptr);
        // The reading page's files are reader_ui.cc's.
        if (file.starts_with("reader/")) return std::move(callback).Run(nullptr);
        const bool start_page = file == "newtab.html";
        const std::string key = file == "strings.js" ? StringsFile() : start_page ? "start/newtab.html" : file;
        auto serve = base::BindOnce(&ServePage, file, start_page, std::move(callback));
        LoadPageFile(key, std::move(serve));
      }));
  web_ui->AddMessageHandler(std::make_unique<PagesHandler>());
}

PagesUI::~PagesUI() = default;

WEB_UI_CONTROLLER_TYPE_IMPL(PagesUI)

void PushStartLists() {
  PagesHandler::StartListsChanged();
}

}  // namespace blanc::android

namespace blanc {
void NotifyAndroidVisualThemeChanged() {
  android::PagesHandler::VisualThemeChanged();
}

void SyncStartListsChanged() {
  android::PushStartLists();
}
}  // namespace blanc
