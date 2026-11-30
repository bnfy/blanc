// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// The protected-video notice (replacement spec D3/X2; design by the owner,
// 2026-11-16, and for Blanc 2.0 on 2026-11-30). The fork has no Widevine, so a
// page that asks for protected playback gets a notice under the Island. Blanc
// 2.0 offers Blanc Player (Open, Always for the site, or Get Blanc Player); a
// beta without Player offers the released (Electron) Blanc app.
//
// The signal is Blink's own use counter for requestMediaKeySystemAccess
// (WebFeature::kEncryptedMediaSecureOrigin), read through a page-load
// observer, so no renderer code changes. It does not name the key system: a
// page asking only for Clear Key, which the beta can play, is noticed too.
//
// Included by blanc_prototype_ui.cc inside its unnamed namespace.

constexpr char kProtectedMediaKey = 0;
struct ProtectedMediaData : public base::SupportsUserData::Data {
  std::string host;
};

// Sites the person said Not now to, or handed off, until Blanc quits.
std::set<std::string>& ProtectedMediaDismissed() {
  static base::NoDestructor<std::set<std::string>> hosts;
  return *hosts;
}
// Blanc Player's first public release flips this (design
// docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md):
// from then on, beta builds show the Player notice whether or not Player is
// installed. Until then a beta without Player keeps the released-Blanc notice.
constexpr bool kBlancPlayerPublic = false;
constexpr char kBlancPlayerPage[] = "https://blanc.day/player";

// Test launches never start another app: what would have been handed off is
// recorded, and the apps' presence, the channel and a failed launch can be set.
std::optional<bool>& TestElectronBlancInstalled() {
  static std::optional<bool> installed;
  return installed;
}
std::optional<bool>& TestBlancPlayerInstalled() {
  static std::optional<bool> installed;
  return installed;
}
std::optional<std::string>& TestProtectedChannel() {
  static base::NoDestructor<std::optional<std::string>> channel;
  return *channel;
}
bool& TestProtectedHandoffFails() {
  static bool fails = false;
  return fails;
}
base::ListValue& TestProtectedHandoffs() {
  static base::NoDestructor<base::ListValue> handoffs;
  return *handoffs;
}

bool ElectronBlancAvailable() {
  if (blanc::BlancTestLaunch()) return TestElectronBlancInstalled().value_or(false);
#if BUILDFLAG(IS_MAC)
  return blanc::ElectronBlancInstalled();
#else
  return false;
#endif
}

void RefreshOwnersOf(content::WebContents* contents);
void RefreshAllOwners() {
  for (auto* owner : Owner::Live()) RefreshHostSoon(owner);
}

bool BlancPlayerAvailable() {
  if (blanc::BlancTestLaunch()) return TestBlancPlayerInstalled().value_or(false);
  static bool watching = false;
  if (!watching) {
    watching = true;
    // Windows and Linux learn of Player in the background: redraw the notice then.
    blanc::player::SetBlancPlayerChangedCallback(base::BindRepeating(&RefreshAllOwners));
  }
  return blanc::player::BlancPlayerInstalled();
}

bool BetaNoticeChannel() {
  if (blanc::BlancTestLaunch() && TestProtectedChannel()) return *TestProtectedChannel() == "beta";
  return BUILDFLAG(BLANC_BETA_CHANNEL);
}

// Release and prototype builds offer Blanc Player; a beta does when Player is
// installed or public, and otherwise keeps the released-Blanc notice.
bool PlayerNotice() {
  return !BetaNoticeChannel() || kBlancPlayerPublic || BlancPlayerAvailable();
}

void RefreshOwnersOf(content::WebContents* contents) {
  for (auto* owner : Owner::Live()) {
    if (owner->browser && owner->browser->GetTabStripModel()->GetIndexOfWebContents(contents) != TabStripModel::kNoTab) {
      RefreshHostSoon(owner);
    }
  }
}

void NoteProtectedMedia(content::WebContents* contents) {
  if (!contents) return;
  const GURL url = contents->GetLastCommittedURL();
  if (!url.SchemeIsHTTPOrHTTPS()) return;
  auto data = std::make_unique<ProtectedMediaData>();
  data->host = std::string(url.host());
  contents->SetUserData(&kProtectedMediaKey, std::move(data));
  RefreshOwnersOf(contents);
}

// The window's current tab, when it asked for protected playback on the site
// it is still showing and the person has not put the notice away: null
// otherwise. `mode` is "player" (Blanc 2.0) or "beta" (the released-Blanc
// notice); `site` is what an Always rule would store, null on a shared site.
base::Value ProtectedMediaFor(BrowserWindowInterface* browser) {
  auto* active = browser ? browser->GetTabStripModel()->GetActiveWebContents() : nullptr;
  auto* data = active ? static_cast<ProtectedMediaData*>(active->GetUserData(&kProtectedMediaKey)) : nullptr;
  if (!data) return base::Value();
  const GURL url = active->GetLastCommittedURL();
  if (!url.SchemeIsHTTPOrHTTPS() || url.host() != data->host || ProtectedMediaDismissed().contains(data->host)) {
    return base::Value();
  }
  const bool player = PlayerNotice();
  const bool player_installed = player && BlancPlayerAvailable();
  const std::optional<std::string> site = blanc::player::AlwaysSiteFor(url);
  const bool always = player && player_installed && site && !active->GetBrowserContext()->IsOffTheRecord();
  return base::Value(base::DictValue()
                         .Set("host", data->host)
                         .Set("mode", player ? "player" : "beta")
                         .Set("blancInstalled", ElectronBlancAvailable())
                         .Set("playerInstalled", player_installed)
                         .Set("site", site ? base::Value(*site) : base::Value())
                         .Set("alwaysOffered", always));
}

void DismissProtectedMedia(BrowserWindowInterface* browser) {
  auto* active = browser->GetTabStripModel()->GetActiveWebContents();
  auto* data = active ? static_cast<ProtectedMediaData*>(active->GetUserData(&kProtectedMediaKey)) : nullptr;
  if (data) ProtectedMediaDismissed().insert(data->host);
}

// The profile's Always list. Not stored yet: the next change keeps it.
bool AddPlayerSite(Profile* profile, const std::string& site) {
  return false;
}

// A handoff that failed: the notice comes back for that page.
void ProtectedHandoffFailed(base::WeakPtr<content::WebContents> page, std::string host) {
  ProtectedMediaDismissed().erase(host);
  if (page) RefreshOwnersOf(page.get());
}

// Hands an address to Player. A launch that fails brings the notice back for
// the page, so the site never ends up unreachable from Blanc.
void HandOffToPlayer(content::WebContents* contents, const GURL& url) {
  base::WeakPtr<content::WebContents> page = contents ? contents->GetWeakPtr() : nullptr;
  std::string host(url.host());
  if (blanc::BlancTestLaunch()) {
    if (TestProtectedHandoffFails()) ProtectedHandoffFailed(page, host);
    return;
  }
  blanc::player::OpenInBlancPlayer(url, base::BindOnce(
      [](base::WeakPtr<content::WebContents> page, std::string host, bool opened) {
        if (!opened) ProtectedHandoffFailed(page, std::move(host));
      },
      page, host));
}

// Open in released Blanc / Open in Blanc Player / Always for site: the current
// page's address goes to the other app, which opens it as any link from
// another app. A private tab's address goes too (owner, 2026-11-16): the click
// is the person's own choice. Where the app is absent, its page opens in a new
// tab instead. Returns whether it was handed off.
bool OpenProtectedMedia(BrowserWindowInterface* browser, bool always) {
  auto* active = browser->GetTabStripModel()->GetActiveWebContents();
  base::Value state = ProtectedMediaFor(browser);
  if (!active || !state.is_dict()) return false;
  const base::DictValue& notice = state.GetDict();
  if (always && !notice.FindBool("alwaysOffered").value_or(false)) return false;
  const GURL url = active->GetLastCommittedURL();
  const bool player = *notice.FindString("mode") == "player";
  const bool installed = player ? notice.FindBool("playerInstalled").value_or(false) : ElectronBlancAvailable();
  DismissProtectedMedia(browser);
  if (blanc::BlancTestLaunch()) {
    TestProtectedHandoffs().Append(
        base::DictValue().Set("url", url.spec()).Set("handedOff", installed).Set("target", player ? "player" : "blanc"));
  }
  if (!installed) {
    chrome::AddAndReturnTabAt(browser, GURL(player ? kBlancPlayerPage : "https://blanc.day/download"), -1, true);
    return false;
  }
  if (!player) {
#if BUILDFLAG(IS_MAC)
    if (!blanc::BlancTestLaunch()) blanc::OpenInElectronBlanc(url);
#endif
    return true;
  }
  if (always) {
    if (const std::string* site = notice.FindString("site")) {
      AddPlayerSite(Profile::FromBrowserContext(active->GetBrowserContext()), *site);
    }
  }
  HandOffToPlayer(active, url);
  return true;
}

class ProtectedMediaObserver : public page_load_metrics::PageLoadMetricsObserver {
 public:
  ProtectedMediaObserver() = default;
  ~ProtectedMediaObserver() override = default;
  ObservePolicy OnFencedFramesStart(content::NavigationHandle* navigation_handle,
                                    const GURL& currently_committed_url) override;
  ObservePolicy OnPrerenderStart(content::NavigationHandle* navigation_handle,
                                 const GURL& currently_committed_url) override;
  ObservePolicy OnCommit(content::NavigationHandle* navigation_handle) override;
  void OnFeaturesUsageObserved(content::RenderFrameHost* rfh,
                               const std::vector<blink::UseCounterFeature>& features) override;
};

// A new page starts without the notice: it belongs to the page that asked,
// not to everything the tab shows on that site afterwards.
page_load_metrics::PageLoadMetricsObserver::ObservePolicy ProtectedMediaObserver::OnCommit(
    content::NavigationHandle* navigation_handle) {
  auto* contents = GetDelegate().GetWebContents();
  if (contents && contents->GetUserData(&kProtectedMediaKey)) {
    contents->RemoveUserData(&kProtectedMediaKey);
    RefreshOwnersOf(contents);
  }
  return CONTINUE_OBSERVING;
}

page_load_metrics::PageLoadMetricsObserver::ObservePolicy ProtectedMediaObserver::OnFencedFramesStart(
    content::NavigationHandle* navigation_handle, const GURL& currently_committed_url) {
  return STOP_OBSERVING;
}

page_load_metrics::PageLoadMetricsObserver::ObservePolicy ProtectedMediaObserver::OnPrerenderStart(
    content::NavigationHandle* navigation_handle, const GURL& currently_committed_url) {
  return STOP_OBSERVING;
}

void ProtectedMediaObserver::OnFeaturesUsageObserved(content::RenderFrameHost* rfh,
                                                     const std::vector<blink::UseCounterFeature>& features) {
  for (const auto& feature : features) {
    if (feature.type() == blink::mojom::UseCounterFeatureType::kWebFeature &&
        feature.value() == static_cast<blink::UseCounterFeature::EnumValue>(
                               blink::mojom::WebFeature::kEncryptedMediaSecureOrigin)) {
      NoteProtectedMedia(GetDelegate().GetWebContents());
      return;
    }
  }
}
