// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// The Electron profile importer's smaller destinations (owner, 2026-12-18:
// everything a person has in Blanc 1.x moves to 2.0 by itself): the settings
// that need more than a copy, the order of Favorites, zoom, Reader Mode, the
// downloads list, the spelling dictionary, sign-ins and passkeys. The plan
// builder has checked every value; each is checked again here against what
// its destination accepts, and one that does not fit is left out alone.
//
// Included by profile_import.inc inside blanc_prototype_ui.cc's unnamed
// namespace.

constexpr char kImportWidgetsPref[] = "blanc.start.widgets";

// Returns how many choices were applied and the names of any refused.
base::DictValue ApplyImportedChoices(Profile* profile, const base::DictValue& choices) {
  auto* prefs = profile->GetPrefs();
  auto* local = g_browser_process->local_state();
  int applied = 0;
  base::ListValue refused;
  const auto took = [&](const char* name, bool ok) { if (ok) ++applied; else refused.Append(name); };
  if (const auto vertical = choices.FindBool("verticalTabs")) {
    prefs->SetBoolean(prefs::kVerticalTabsEnabled, *vertical);
    took("verticalTabs", true);
  }
  if (const auto width = choices.FindInt("verticalTabsWidth")) {
    const bool ok = *width >= 200 && *width <= 360;
    if (ok) prefs->SetInteger(prefs::kVerticalTabsUncollapsedWidth, *width);
    took("verticalTabsWidth", ok);
  }
  if (const auto* home = choices.FindString("homePage")) {
    const GURL url(*home);
    const bool ok = url.is_valid() && url.SchemeIsHTTPOrHTTPS();
    if (ok) {
      prefs->SetString(prefs::kHomePage, url.spec());
      prefs->SetBoolean(prefs::kHomePageIsNewTabPage, false);
    }
    took("homePage", ok);
  }
  if (const auto ask = choices.FindBool("askWhereToSave")) {
    prefs->SetBoolean(prefs::kPromptForDownload, *ask);
    took("askWhereToSave", true);
  }
  if (const auto* folder = choices.FindString("downloadFolder")) {
    const auto path = base::FilePath::FromUTF8Unsafe(*folder);
    const bool ok = path.IsAbsolute() && !path.ReferencesParent();
    if (ok) prefs->SetFilePath(prefs::kDownloadDefaultDirectory, path);
    took("downloadFolder", ok);
  }
  if (const auto* dns = choices.FindDict("secureDns")) {
    const auto* provider = dns->FindString("provider");
    const std::string name = provider ? *provider : std::string();
    std::string server;
    if (name == "cloudflare") server = "https://cloudflare-dns.com/dns-query";
    if (name == "quad9") server = "https://dns.quad9.net/dns-query";
    if (name == "mullvad") server = "https://dns.mullvad.net/dns-query";
    if (name == "custom") {
      const auto* custom = dns->FindString("template");
      if (custom && net::DnsOverHttpsConfig::FromString(*custom)) server = *custom;
    }
    const bool ok = name == "auto" || name == "off" || !server.empty();
    if (ok) {
      // The servers first, so no moment asks for secure DNS without one.
      local->SetString(prefs::kDnsOverHttpsTemplates, server);
      local->SetString(prefs::kDnsOverHttpsMode, !server.empty() ? "secure" : name == "off" ? "off" : "automatic");
    }
    took("secureDns", ok);
  }
  if (const auto* policy = choices.FindString("webrtcPolicy")) {
    const char* value = *policy == "standard" ? "default_public_interface_only"
        : *policy == "compatibility" ? "default"
        : *policy == "strict" ? "disable_non_proxied_udp" : nullptr;
    if (value) prefs->SetString(prefs::kWebRTCIPHandlingPolicy, value);
    took("webrtcPolicy", value != nullptr);
  }
  if (const auto* mapping = choices.FindDict("gestures")) {
    const bool ok = ValidGestureMapping(*mapping);
    if (ok) prefs->SetDict(kGestureMappingPref, mapping->Clone());
    took("gestures", ok);
  }
  if (const auto* widgets = choices.FindDict("widgets"); widgets && local->FindPreference(kImportWidgetsPref)) {
    const int count = std::clamp(widgets->FindInt("shortcutCount").value_or(6), 1, 12);
    auto next = base::DictValue().Set("v", 1).Set("from", "billboard")
        .Set("favorites", widgets->FindBool("favorites").value_or(false))
        .Set("devices", widgets->FindBool("devices").value_or(false))
        .Set("shortcutCount", count).Set("shortcuts", count == 12);
    for (const char* key : {"place", "sizes"}) {
      if (const auto* value = widgets->FindDict(key)) next.Set(key, value->Clone());
    }
    local->SetDict(kImportWidgetsPref, std::move(next));
    took("widgets", true);
  }
  if (const auto* bangs = choices.FindList("recentBangs"); bangs && prefs->FindPreference("blanc.bangs.recent")) {
    prefs->SetList("blanc.bangs.recent", bangs->Clone());
    took("recentBangs", true);
  }
  if (const auto* frame = choices.FindDict("glanceFrame"); frame && local->FindPreference(kGlanceFramePref)) {
    local->SetDict(kGlanceFramePref, frame->Clone());
    took("glanceFrame", true);
  }
  if (const auto* done = choices.FindDict("checklist"); done && local->FindPreference(kChecklistProgressPref)) {
    auto progress = local->GetDict(kChecklistProgressPref).Clone();
    progress.Merge(done->Clone());
    local->SetDict(kChecklistProgressPref, std::move(progress));
    took("checklist", true);
  }
  if (const auto* news = choices.FindDict("whatsNew")) {
    auto state = local->GetDict(kWhatsNewPref).Clone();
    // What 2.0 has already recorded about itself stays.
    for (auto [key, value] : *news) if (!state.contains(key)) state.Set(key, value.Clone());
    local->SetDict(kWhatsNewPref, std::move(state));
    took("whatsNew", true);
  }
  if (const auto dismissed = choices.FindDouble("patronCalloutDismissedAt")) {
    const bool ok = std::isfinite(*dismissed) && *dismissed > 0 && *dismissed < 1e15;
    if (ok) local->SetInt64(kPatronCalloutDismissedAtPref, static_cast<int64_t>(*dismissed));
    took("patronCalloutDismissedAt", ok);
  }
  if (const auto* patron = choices.FindDict("patron"); patron && local->FindPreference(kPatronPref)) {
    local->SetDict(kPatronPref, patron->Clone());
    took("patron", true);
  }
#if BUILDFLAG(IS_WIN)
  if (const auto decode = choices.FindBool("hardwareVideoDecoding")) {
    flags_ui::PrefServiceFlagsStorage storage(local);
    about_flags::SetFeatureEntryEnabled(&storage, "disable-accelerated-video-decode", *decode);
    storage.CommitPendingWrites();
    took("hardwareVideoDecoding", true);
  }
#endif
  prefs->CommitPendingWrite();
  local->CommitPendingWrite();
  return base::DictValue().Set("applied", applied).Set("refused", std::move(refused));
}

// Link rules, once every profile is in: each names a 1.x profile and Space,
// which become the Chromium profile and the Space the import made of them. A
// rule whose place did not come across is left out.
int ApplyImportedLinkRoutes(const base::ListValue& rules, const std::map<std::string, std::string>& profiles,
                            const std::map<std::string, std::string>& spaces) {
  auto routes = ReadLinkRoutes();
  int added = 0;
  for (const auto& value : rules) {
    if (!value.is_dict() || routes.size() >= 50) continue;
    auto rule = value.GetDict().Clone();
    auto* destination = rule.FindDict("destination");
    const auto* profile = destination ? destination->FindString("profileId") : nullptr;
    const auto known = profile ? profiles.find(*profile) : profiles.end();
    if (known == profiles.end()) continue;
    const std::string old_profile = *profile;
    if (const auto* space = destination->FindString("spaceId")) {
      const auto moved = spaces.find(old_profile + "/" + *space);
      if (moved == spaces.end()) continue;
      destination->Set("spaceId", moved->second);
    }
    destination->Set("profileId", known->second);
    routes.Append(std::move(rule));
    if (!WriteLinkRoutes(routes)) { routes.erase(routes.end() - 1); continue; }
    ++added;
  }
  return added;
}

// The order of Favorites and their empty folders (favorites-tree.js): in each
// folder, folders without a place A to Z, then favorites without one newest
// first, then everything placed by hand. A folder that already held something
// before the import keeps its own order.
struct ImportedFolder {
  ImportedFolder();
  ImportedFolder(ImportedFolder&&);
  ImportedFolder& operator=(ImportedFolder&&);
  ~ImportedFolder();
  std::string path;  // empty is the top
  std::vector<std::string> order;
};
ImportedFolder::ImportedFolder() = default;
ImportedFolder::ImportedFolder(ImportedFolder&&) = default;
ImportedFolder& ImportedFolder::operator=(ImportedFolder&&) = default;
ImportedFolder::~ImportedFolder() = default;

std::string FavoriteOrderKey(const std::string& url) {
  const auto hash = crypto::hash::Sha256(url);
  return "u:" + base::Base64UrlEncode(base::span(hash).first(6u), base::Base64UrlEncodePolicy::OMIT_PADDING);
}

std::set<int64_t> FavoriteIds(const bookmarks::BookmarkNode* folder) {
  std::set<int64_t> ids;
  for (const bookmarks::BookmarkNode* child : blanc::favorites::ChildNodes(folder)) {
    ids.insert(child->id());
    if (child->is_folder()) ids.merge(FavoriteIds(child));
  }
  return ids;
}

void ApplyFavoritesLayout(bookmarks::BookmarkModel* model, const bookmarks::BookmarkNode* root,
                          const std::vector<browser_import::Entry>& entries,
                          const std::vector<ImportedFolder>& folders, const std::set<int64_t>& before) {
  std::map<const bookmarks::BookmarkNode*, const std::vector<std::string>*> orders;
  for (const auto& folder : folders) {
    const auto path = blanc::favorites::StoredFolderPath(folder.path);
    const auto* node = path ? blanc::favorites::FindOrCreateFolderPath(model, root, *path) : nullptr;
    if (node) orders[node] = &folder.order;
  }
  // 1.x hashed the address as it had stored it, which Chromium may spell
  // differently.
  std::map<GURL, std::string> keys;
  for (const auto& entry : entries) keys.emplace(GURL(entry.url), FavoriteOrderKey(entry.url));
  UErrorCode status = U_ZERO_ERROR;
  std::unique_ptr<icu::Collator> collator(icu::Collator::createInstance(status));
  std::vector<const bookmarks::BookmarkNode*> waiting = {root};
  while (!waiting.empty()) {
    const auto* parent = waiting.back();
    waiting.pop_back();
    const auto children = blanc::favorites::ChildNodes(parent);
    std::vector<const bookmarks::BookmarkNode*> unlisted;
    std::map<std::string, const bookmarks::BookmarkNode*> named;
    bool ours = true;
    for (const bookmarks::BookmarkNode* child : children) {
      if (before.contains(child->id())) ours = false;
      std::string key;
      if (child->is_folder()) {
        waiting.push_back(child);
        const auto name = blanc::favorites::FavoriteFolderKey(child->GetTitle());
        key = "f:" + (name ? base::UTF16ToUTF8(*name) : std::string());
      } else {
        const auto known = keys.find(child->url());
        key = known != keys.end() ? known->second : std::string();
      }
      if (key.empty() || !named.emplace(key, child).second) unlisted.push_back(child);
    }
    if (!ours || children.size() < 2) continue;
    std::vector<const bookmarks::BookmarkNode*> listed;
    if (const auto found = orders.find(parent); found != orders.end()) {
      for (const auto& key : *found->second) {
        if (auto node = named.extract(key)) listed.push_back(node.mapped());
      }
    }
    for (const auto& [key, node] : named) unlisted.push_back(node);
    std::ranges::stable_sort(unlisted, [&](const auto* a, const auto* b) {
      if (a->is_folder() != b->is_folder()) return a->is_folder();
      if (!a->is_folder()) return a->date_added() > b->date_added();
      return collator ? base::i18n::CompareString16WithCollator(*collator, a->GetTitle(), b->GetTitle()) == UCOL_LESS
                      : a->GetTitle() < b->GetTitle();
    });
    unlisted.insert(unlisted.end(), listed.begin(), listed.end());
    model->ReorderChildren(parent, unlisted);
  }
}

// Zoom a person set for a site.
int ApplyImportedZoom(Profile* profile, const base::DictValue* sites) {
  auto* zoom = content::HostZoomMap::GetDefaultForBrowserContext(profile);
  int applied = 0;
  if (!sites || !zoom) return applied;
  for (auto [host, percent] : *sites) {
    const auto value = percent.GetIfInt();
    if (!value || *value < 25 || *value > 500) continue;
    zoom->SetZoomLevelForHost(host, blink::ZoomFactorToZoomLevel(*value / 100.0));
    ++applied;
  }
  return applied;
}

// Reader Mode's look. 2.0 has no monospaced face and no page width to choose.
void ApplyImportedReader(PrefService* prefs, const base::DictValue& reader) {
  const auto* theme = reader.FindString("theme");
  const auto* font = reader.FindString("font");
  const auto size = reader.FindInt("size");
  constexpr char kColor[] = "settings.a11y.read_anything.color_info";
  constexpr char kFont[] = "settings.a11y.read_anything.font_name";
  constexpr char kScale[] = "settings.a11y.read_anything.font_scale";
  if (theme && prefs->FindPreference(kColor)) {
    prefs->SetInteger(kColor, *theme == "light" ? 1 : *theme == "dark" ? 2 : *theme == "sepia" ? 3 : 0);
  }
  if (font && *font != "mono" && prefs->FindPreference(kFont)) {
    prefs->SetString(kFont, *font == "serif" ? "Serif" : "Sans-serif");
  }
  if (size && *size >= 16 && *size <= 28 && prefs->FindPreference(kScale)) prefs->SetDouble(kScale, *size / 10.0);
}

// The downloads list: the rows, not the files, which stay where they are.
// Download history keeps each item it sees created.
void ApplyImportedDownloads(Profile* profile, const base::ListValue& items) {
  auto* manager = profile->GetDownloadManager();
  if (!manager) return;
  for (const auto& value : items) {
    const auto* row = value.GetIfDict();
    const auto* url = row ? row->FindString("url") : nullptr;
    const auto* saved = row ? row->FindString("savePath") : nullptr;
    const auto* state = row ? row->FindString("state") : nullptr;
    if (!url || !saved || !state) continue;
    const GURL address(*url);
    const auto path = base::FilePath::FromUTF8Unsafe(*saved);
    if (!address.is_valid() || !path.IsAbsolute() || path.ReferencesParent()) continue;
    const auto when = [&](const char* key) {
      const auto ms = row->FindDouble(key);
      return ms && std::isfinite(*ms) && *ms > 0 && *ms < 1e15 ? base::Time::FromMillisecondsSinceUnixEpoch(*ms) : base::Time();
    };
    const auto bytes = [&](const char* key) {
      const double count = row->FindDouble(key).value_or(0);
      return std::isfinite(count) && count > 0 && count < 1e15 ? static_cast<int64_t>(count) : int64_t{0};
    };
    using Item = download::DownloadItem;
    const bool complete = *state == "completed", cancelled = *state == "cancelled";
    base::Time started = when("startedAt");
    if (started.is_null()) started = base::Time::Now();
    base::Time finished = when("finishedAt");
    if (finished.is_null()) finished = started;
    manager->GetNextId(base::BindOnce(
        [](base::WeakPtr<Profile> profile, GURL address, base::FilePath path, base::Time started, base::Time finished,
           int64_t received, int64_t total, Item::DownloadState state, download::DownloadInterruptReason reason, uint32_t id) {
          auto* manager = profile ? profile->GetDownloadManager() : nullptr;
          if (!manager || id == Item::kInvalidId) return;
          manager->CreateDownloadItem(base::Uuid::GenerateRandomV4().AsLowercaseString(), id, path, path, {address}, GURL(),
              content::StoragePartitionConfig::CreateDefault(profile.get()), GURL(), GURL(), std::nullopt, std::string(),
              std::string(), started, finished, std::string(), std::string(), received, total, std::string(), state,
              download::DOWNLOAD_DANGER_TYPE_NOT_DANGEROUS, reason, /*opened=*/false, base::Time(), /*transient=*/false,
              std::vector<Item::ReceivedSlice>(), base::FilePath());
        },
        profile->GetWeakPtr(), address, path, started, finished, bytes("receivedBytes"), bytes("totalBytes"),
        complete ? Item::COMPLETE : cancelled ? Item::CANCELLED : Item::INTERRUPTED,
        complete ? download::DOWNLOAD_INTERRUPT_REASON_NONE
            : cancelled ? download::DOWNLOAD_INTERRUPT_REASON_USER_CANCELED : download::DOWNLOAD_INTERRUPT_REASON_NETWORK_FAILED));
  }
}

// What Chromium itself kept in the 1.x profile's folder, read off the UI
// thread. |staging| is empty for a profile whose site storage must stay.
struct ImportedStorage {
  ImportedStorage();
  ImportedStorage(ImportedStorage&&);
  ImportedStorage& operator=(ImportedStorage&&);
  ~ImportedStorage();
  blanc::profile_import::ElectronCookies sign_ins;
  std::set<std::string> words;
  std::string passkey_secret;
  blanc::profile_import::StageResult site_data = blanc::profile_import::StageResult::kNothing;
};
ImportedStorage::ImportedStorage() = default;
ImportedStorage::ImportedStorage(ImportedStorage&&) = default;
ImportedStorage& ImportedStorage::operator=(ImportedStorage&&) = default;
ImportedStorage::~ImportedStorage() = default;

ImportedStorage ReadImportedStorage(base::FilePath storage, scoped_refptr<os_crypt_async::Encryptor> encryptor,
                                    base::FilePath staging) {
  ImportedStorage out;
  if (base::IsLink(storage) || !base::DirectoryExists(storage)) return out;
  if (encryptor) out.sign_ins = blanc::profile_import::ReadElectronCookies(storage, *encryptor);
  else out.sign_ins.failed = blanc::profile_import::HasElectronCookies(storage);
  std::string text;
  // Words a person taught the spelling checker (on macOS they are the
  // system's own). The file ends with a checksum line.
#if !BUILDFLAG(IS_MAC)
  if (base::ReadFileToStringWithMaxSize(storage.AppendASCII("Custom Dictionary.txt"), &text, 1024 * 1024)) {
    for (auto& word : base::SplitString(text, "\n", base::TRIM_WHITESPACE, base::SPLIT_WANT_NONEMPTY)) {
      if (!word.starts_with("checksum_v1 = ") && base::IsStringUTF8(word) && word.size() <= 99) out.words.insert(std::move(word));
    }
  }
#endif
  // The secret Touch ID passkeys' details are sealed with; the passkeys
  // themselves are in the Keychain, where the released app finds them.
  if (base::ReadFileToStringWithMaxSize(storage.AppendASCII("Preferences"), &text, 16 * 1024 * 1024)) {
    const auto saved = base::JSONReader::ReadDict(text, base::JSON_PARSE_RFC);
    const auto* secret = saved ? saved->FindStringByDottedPath("electron.webauthn.touchid.metadata_secret") : nullptr;
    if (const auto raw = secret ? base::Base64Decode(*secret) : std::nullopt; raw && raw->size() >= 16 && raw->size() <= 64) {
      out.passkey_secret = *secret;
    }
  }
  if (!staging.empty()) out.site_data = blanc::profile_import::StageSiteData(storage, staging);
  return out;
}

// The site a cookie belongs to: its registrable domain, or its host where
// there is none (an address, a name on the local network).
std::string CookieSite(const net::CanonicalCookie& cookie) {
  const std::string host = cookie.DomainWithoutDot();
  const auto domain = net::registry_controlled_domains::GetDomainAndRegistry(
      host, net::registry_controlled_domains::INCLUDE_PRIVATE_REGISTRIES);
  return domain.empty() ? host : domain;
}

// Puts the cookies in |profile|, leaving alone any site it already has one
// for. Runs |done| with how many were set.
void ApplyImportedCookies(Profile* profile, std::vector<net::CanonicalCookie> cookies,
                          const std::set<std::string>& taken, base::OnceCallback<void(int)> done) {
  std::erase_if(cookies, [&](const auto& cookie) { return taken.contains(CookieSite(cookie)); });
  if (cookies.empty()) { std::move(done).Run(0); return; }
  auto* manager = profile->GetDefaultStoragePartition()->GetCookieManagerForBrowserProcess();
  // A network service that dies mid-way still answers, with no cookie set.
  auto each = base::BarrierCallback<bool>(cookies.size(), base::BindOnce(
      [](base::OnceCallback<void(int)> done, std::vector<bool> set) {
        std::move(done).Run(static_cast<int>(std::ranges::count(set, true)));
      }, std::move(done)));
  for (const auto& cookie : cookies) {
    manager->SetCanonicalCookie(cookie, net::cookie_util::SimulatedCookieSource(cookie, "https"),
        net::CookieOptions::MakeAllInclusive(), mojo::WrapCallbackWithDefaultInvokeIfNotRun(
            base::BindOnce([](net::CookieAccessResult result) { return result.status.IsInclude(); }).Then(each),
            net::CookieAccessResult()));
  }
}

void ApplyImportedWords(Profile* profile, const std::set<std::string>& words) {
#if !BUILDFLAG(IS_MAC)
  auto* spelling = words.empty() ? nullptr : SpellcheckServiceFactory::GetForContext(profile);
  if (!spelling) return;
  for (const auto& word : words) spelling->GetCustomDictionary()->AddWord(word);
#endif
}

void ApplyImportedPasskeySecret(Profile* profile, const std::string& secret) {
#if BUILDFLAG(IS_MAC)
  // A profile that has made a passkey of its own keeps its secret.
  auto* prefs = profile->GetPrefs();
  const char* name = webauthn::pref_names::kWebAuthnTouchIdMetadataSecretPrefName;
  if (!secret.empty() && prefs->GetString(name).empty()) prefs->SetString(name, secret);
#endif
}
