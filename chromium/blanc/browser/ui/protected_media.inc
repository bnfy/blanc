// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
//
// The protected-video notice (replacement spec D3/X2; design by the owner,
// 2026-11-16, and for Blanc 2.0 on 2026-11-30). The fork has no Widevine, so a
// page that asks for protected playback gets a notice under the Island. Blanc
// 2.0 offers Blanc Player (Open, Always for the site, Install, or Get Blanc Player); a
// beta without Player offers the released (Electron) Blanc app.
//
// The signal is two of Blink's own use counters in one frame, read through a
// page-load observer, so no renderer code changes: requestMediaKeySystemAccess
// (WebFeature::kEncryptedMediaSecureOrigin) and a video or audio element,
// counted when it is made, in the page or not (kHTMLMediaElement). Asking alone
// is not enough: bot checks list the key systems a browser has on pages with no
// video (apple.com's store, 2026-12-26). A dedicated video service needs only to
// ask (IsVideoService). The counter does not name the key system: a player
// asking only for Clear Key, which the beta can play, is noticed too.
//
// Included by blanc_prototype_ui.cc inside its unnamed namespace.

constexpr char kProtectedMediaKey = 0;
struct ProtectedMediaData : public base::SupportsUserData::Data {
  std::string host;
  bool install_pending = false;
};

// Sites the person said Not now to, or handed off, until Blanc quits.
std::set<std::string>& ProtectedMediaDismissed() {
  static base::NoDestructor<std::set<std::string>> hosts;
  return *hosts;
}
// Whether Blanc Player is public for this platform (design
// docs/superpowers/specs/2026-11-30-protected-video-player-handoff-design.md):
// beta builds then show the Player notice whether or not Player is installed.
// Player 1.0.0 is public for the Mac and Windows (December 22, 2026). Linux has
// no Player yet, so a Linux beta without it keeps the released-Blanc notice.
constexpr bool kBlancPlayerPublic = BUILDFLAG(IS_MAC) || BUILDFLAG(IS_WIN);
constexpr char kBlancPlayerPage[] = "https://blanc.day/player";

#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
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

#endif

bool ElectronBlancAvailable() {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) return TestElectronBlancInstalled().value_or(false);
#endif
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

bool PlayerInstallEnabled() {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) return true;
#endif
  return kBlancPlayerPublic;
}

bool BlancPlayerAvailable() {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) return TestBlancPlayerInstalled().value_or(false);
#endif
  static bool watching = false;
  if (!watching) {
    watching = true;
    // Windows and Linux learn of Player in the background: redraw the notice then.
    blanc::player::SetBlancPlayerChangedCallback(base::BindRepeating(&RefreshAllOwners));
  }
  return blanc::player::BlancPlayerInstalled();
}

bool BetaNoticeChannel() {
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch() && TestProtectedChannel()) return *TestProtectedChannel() == "beta";
#endif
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
  const bool private_tab = active->GetBrowserContext()->IsOffTheRecord();
  const bool can_install = player && !private_tab && PlayerInstallEnabled();
  static bool watching = false;
  if (can_install && !watching) {
    watching = true;
    blanc::player::SetPlayerInstallChangedCallback(base::BindRepeating(&RefreshAllOwners));
  }
  const auto status = blanc::player::PlayerInstallStatus();
  const bool working = can_install && status.stage == blanc::player::InstallStage::kWorking;
  // A new desktop entry can become visible before the installer has exited.
  const bool installed = player && !working && BlancPlayerAvailable();
  const bool offered = can_install && !installed && (working || blanc::player::PlayerInstallSupported());
  const auto site = blanc::player::AlwaysSiteFor(url);
  base::DictValue notice;
  notice.Set("host", data->host);
  notice.Set("mode", player ? "player" : "beta");
  notice.Set("blancInstalled", ElectronBlancAvailable());
  notice.Set("playerInstalled", installed);
  notice.Set("site", site ? base::Value(*site) : base::Value());
  notice.Set("alwaysOffered", installed && site && !private_tab);
  notice.Set("privateTab", private_tab);
  notice.Set("installOffered", offered);
  if (offered && status.stage != blanc::player::InstallStage::kIdle) {
    notice.Set("install", base::DictValue().Set("stage", working ? "working" : "failed")
                                         .Set("percent", status.percent));
  }
  return base::Value(std::move(notice));
}

void DismissProtectedMedia(BrowserWindowInterface* browser) {
  auto* active = browser->GetTabStripModel()->GetActiveWebContents();
  auto* data = active ? static_cast<ProtectedMediaData*>(active->GetUserData(&kProtectedMediaKey)) : nullptr;
  if (data) ProtectedMediaDismissed().insert(data->host);
}

// The profile's Always list (design: per profile, never synced, at most 100,
// never a shared site). Off-the-record profiles have none.
constexpr char kPlayerSitesPref[] = "blanc.protected_media.player_sites";

base::ListValue ReadPlayerSites(Profile* profile) {
  if (!profile || profile->IsOffTheRecord()) return base::ListValue();
  return blanc::player::CleanPlayerSites(profile->GetPrefs()->GetList(kPlayerSitesPref));
}

bool AddPlayerSite(Profile* profile, const std::string& site) {
  if (!profile || profile->IsOffTheRecord() || blanc::player::IsSharedVideoSite(site)) return false;
  base::ListValue sites = ReadPlayerSites(profile);
  for (const auto& entry : sites) {
    if (entry.GetString() == site) return true;
  }
  sites.Append(site);
  base::ListValue clean = blanc::player::CleanPlayerSites(sites);
  const bool kept = clean.size() > 0 && clean.back().GetString() == site;
  profile->GetPrefs()->SetList(kPlayerSitesPref, std::move(clean));
  return kept;
}

bool RemovePlayerSite(Profile* profile, const std::string& site) {
  if (!profile || profile->IsOffTheRecord()) return false;
  base::ListValue kept;
  bool removed = false;
  for (auto& entry : ReadPlayerSites(profile)) {
    if (entry.GetString() == site) {
      removed = true;
    } else {
      kept.Append(std::move(entry));
    }
  }
  profile->GetPrefs()->SetList(kPlayerSitesPref, std::move(kept));
  return removed;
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

#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) {
    if (TestProtectedHandoffFails()) ProtectedHandoffFailed(page, host);
    return;
  }
#endif
  blanc::player::OpenInBlancPlayer(url, base::BindOnce(
      [](base::WeakPtr<content::WebContents> page, std::string host, bool opened) {
        if (!opened) ProtectedHandoffFailed(page, std::move(host));
      },
      page, host));
}

// Open in released Blanc / Open in Blanc Player / Always for site: the current
// page's address goes to the other app, which opens it as any link from
// another app. A private tab's address goes to released Blanc (owner,
// 2026-11-16: the click is the person's own choice), never to Blanc Player,
// which has no private mode (owner, 2026-11-30): the Player notice offers only
// Not now there. Where the app is absent, its page opens in a new tab instead.
// Returns whether it was handed off.
bool OpenProtectedMedia(BrowserWindowInterface* browser, bool always) {
  auto* active = browser->GetTabStripModel()->GetActiveWebContents();
  base::Value state = ProtectedMediaFor(browser);
  if (!active || !state.is_dict()) return false;
  const base::DictValue& notice = state.GetDict();
  if (always && !notice.FindBool("alwaysOffered").value_or(false)) return false;
  const GURL url = active->GetLastCommittedURL();
  const bool player = *notice.FindString("mode") == "player";
  if (player && notice.FindBool("privateTab").value_or(false)) return false;
  const bool installed = player ? notice.FindBool("playerInstalled").value_or(false) : ElectronBlancAvailable();
  // The website is a fallback only. An in-flight notice only has Cancel.
  if (notice.FindBool("installOffered").value_or(false)) {
    const auto* install = notice.FindDict("install");
    if (!install || *install->FindString("stage") != "failed") return false;
  }
  DismissProtectedMedia(browser);
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) {
    TestProtectedHandoffs().Append(
        base::DictValue().Set("url", url.spec()).Set("handedOff", installed).Set("target", player ? "player" : "blanc"));
  }
#endif
  if (!installed) {
    chrome::AddAndReturnTabAt(browser, GURL(player ? kBlancPlayerPage : "https://blanc.day/download"), -1, true);
    return false;
  }
  if (!player) {
#if BUILDFLAG(IS_MAC)
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
    if (blanc::BlancTestLaunch()) return true;
#endif
    blanc::OpenInElectronBlanc(url);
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

// The click belongs to this tab, even if the person switches tabs or moves
// the tab to another window. Never add an Always rule or dismiss the site.
void PlayerInstalledForTab(base::WeakPtr<content::WebContents> page, std::string site, bool installed) {
  if (!page) return;
  auto* data = static_cast<ProtectedMediaData*>(page->GetUserData(&kProtectedMediaKey));
  if (data) data->install_pending = false;
  if (!installed || page->GetBrowserContext()->IsOffTheRecord() ||
      !GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(page.get())) return;
  const GURL url = page->GetLastCommittedURL();
  if (site.empty() || blanc::player::SiteKeyFor(url) != site) return;
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) {
    TestProtectedHandoffs().Append(
        base::DictValue().Set("url", url.spec()).Set("handedOff", true).Set("target", "player"));
    if (!TestProtectedHandoffFails()) page->RemoveUserData(&kProtectedMediaKey);
    return;
  }
#endif
  blanc::player::OpenInBlancPlayer(url, base::BindOnce(
      [](base::WeakPtr<content::WebContents> tab, GURL handed, bool opened) {
        if (!tab || !opened || tab->GetLastCommittedURL() != handed) return;
        tab->RemoveUserData(&kProtectedMediaKey);
        RefreshOwnersOf(tab.get());
      }, page, url));
}

bool InstallProtectedMedia(BrowserWindowInterface* browser) {
  const auto state = ProtectedMediaFor(browser);
  if (!state.is_dict() || !state.GetDict().FindBool("installOffered").value_or(false)) return false;
  auto* tab = browser->GetTabStripModel()->GetActiveWebContents();
  auto* data = static_cast<ProtectedMediaData*>(tab->GetUserData(&kProtectedMediaKey));
  if (data->install_pending) return true;
  data->install_pending = true;
  blanc::player::StartPlayerInstall(base::BindOnce(&PlayerInstalledForTab, tab->GetWeakPtr(),
                                                   blanc::player::SiteKeyFor(tab->GetLastCommittedURL())));
  return true;
}

bool CancelProtectedMediaInstall(BrowserWindowInterface* browser) {
  const auto state = ProtectedMediaFor(browser);
  if (!state.is_dict() || !state.GetDict().FindBool("installOffered").value_or(false) ||
      blanc::player::PlayerInstallStatus().stage != blanc::player::InstallStage::kWorking) return false;
  blanc::player::CancelPlayerInstall();
  return true;
}

// A navigation the person started: a typed address, a link they clicked, a
// Favorite, a link from another app (AUTO_TOPLEVEL, below). Not a restored tab (session restore,
// Reopen Closed Tab, Spaces and synced tabs all come back through
// AddRestoredTab), a reload, Back or Forward, or a page's own navigation
// without a click.
bool PersonStartedNavigation(content::NavigationHandle& navigation) {
  if (navigation.GetRestoreType() == content::RestoreType::kRestored) return false;
  const ui::PageTransition transition = navigation.GetPageTransition();
  if (ui::PageTransitionCoreTypeIs(transition, ui::PAGE_TRANSITION_RELOAD) ||
      (transition & ui::PAGE_TRANSITION_FORWARD_BACK)) {
    return false;
  }
  if (navigation.IsRendererInitiated() && !navigation.HasUserGesture()) return false;
  if (transition & ui::PAGE_TRANSITION_FROM_API) return true;
  // A link from another app: Chromium opens addresses the system hands it
  // (open-url, the command line, a second launch) as AUTO_TOPLEVEL
  // (startup_browser_creator_impl.cc).
  if (!navigation.IsRendererInitiated() &&
      ui::PageTransitionCoreTypeIs(transition, ui::PAGE_TRANSITION_AUTO_TOPLEVEL)) {
    return true;
  }
  return ui::PageTransitionCoreTypeIs(transition, ui::PAGE_TRANSITION_TYPED) ||
         ui::PageTransitionCoreTypeIs(transition, ui::PAGE_TRANSITION_AUTO_BOOKMARK) ||
         ui::PageTransitionCoreTypeIs(transition, ui::PAGE_TRANSITION_GENERATED) ||
         ui::PageTransitionCoreTypeIs(transition, ui::PAGE_TRANSITION_LINK);
}

// After a successful handoff, a tab opened only for that page closes, unless
// it is the window's last.
void CloseHandedOffTab(base::WeakPtr<content::WebContents> page) {
  if (!page) return;
  auto* window = GlobalBrowserCollection::GetInstance()->FindBrowserWithTab(page.get());
  if (!window) return;
  auto* model = window->GetTabStripModel();
  const int index = model->GetIndexOfWebContents(page.get());
  if (index != TabStripModel::kNoTab && model->count() > 1) model->CloseWebContentsAt(index, TabCloseTypes::CLOSE_NONE);
}

// Always sites (the notice's third button): a navigation the person started,
// in an ordinary tab, to a site on the profile's list goes to Player when it
// is installed. Checked at the start and at every redirect.
class PlayerSiteThrottle : public content::NavigationThrottle {
 public:
  explicit PlayerSiteThrottle(content::NavigationThrottleRegistry& registry);
  ~PlayerSiteThrottle() override;
  const char* GetNameForLogging() override;
  ThrottleCheckResult WillStartRequest() override;
  ThrottleCheckResult WillRedirectRequest() override;

 private:
  ThrottleCheckResult Check();
  // The navigation waits for Player's answer: opened, it is cancelled (and a
  // tab opened only for it closes); not, it goes on and loads in Blanc.
  void HandoffDone(base::WeakPtr<content::WebContents> page, bool close_if_opened, bool opened);
  base::WeakPtrFactory<PlayerSiteThrottle> weak_factory_{this};
};

PlayerSiteThrottle::PlayerSiteThrottle(content::NavigationThrottleRegistry& registry)
    : content::NavigationThrottle(registry) {}
PlayerSiteThrottle::~PlayerSiteThrottle() = default;

const char* PlayerSiteThrottle::GetNameForLogging() {
  return "BlancPlayerSiteThrottle";
}
content::NavigationThrottle::ThrottleCheckResult PlayerSiteThrottle::WillStartRequest() {
  return Check();
}
content::NavigationThrottle::ThrottleCheckResult PlayerSiteThrottle::WillRedirectRequest() {
  return Check();
}

content::NavigationThrottle::ThrottleCheckResult PlayerSiteThrottle::Check() {
  content::NavigationHandle& navigation = *navigation_handle();
  content::WebContents* contents = navigation.GetWebContents();
  const GURL& url = navigation.GetURL();
  if (!contents || !url.SchemeIsHTTPOrHTTPS() || !PersonStartedNavigation(navigation)) return PROCEED;
  Profile* profile = Profile::FromBrowserContext(contents->GetBrowserContext());
  if (!blanc::player::MatchesPlayerSite(url, ReadPlayerSites(profile))) return PROCEED;
  if (!PlayerNotice() || !BlancPlayerAvailable()) return PROCEED;
  const bool close_if_opened = contents->GetController().IsInitialNavigation();
  auto done = base::BindOnce(&PlayerSiteThrottle::HandoffDone, weak_factory_.GetWeakPtr(),
                             contents->GetWeakPtr(), close_if_opened);
#if BUILDFLAG(ENABLE_BLANC_TEST_HOOKS)
  if (blanc::BlancTestLaunch()) {
    TestProtectedHandoffs().Append(
        base::DictValue().Set("url", url.spec()).Set("handedOff", true).Set("target", "player"));
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
        FROM_HERE, base::BindOnce(std::move(done), !TestProtectedHandoffFails()));
  } else
#endif
  {
    blanc::player::OpenInBlancPlayer(url, std::move(done));
  }
  return DEFER;
}

void PlayerSiteThrottle::HandoffDone(base::WeakPtr<content::WebContents> page, bool close_if_opened, bool opened) {
  if (!opened) {
    Resume();
    return;
  }
  // Cancelling may destroy this throttle: nothing of it is used after.
  if (close_if_opened) {
    base::SequencedTaskRunner::GetCurrentDefault()->PostTask(FROM_HERE, base::BindOnce(&CloseHandedOffTab, page));
  }
  CancelDeferredNavigation(content::NavigationThrottle::CANCEL_AND_IGNORE);
}

void MaybeAddPlayerSiteThrottle(content::NavigationThrottleRegistry& registry) {
  content::NavigationHandle& navigation = registry.GetNavigationHandle();
  if (!navigation.IsInPrimaryMainFrame()) return;
  content::WebContents* contents = navigation.GetWebContents();
  if (!contents || contents->GetBrowserContext()->IsOffTheRecord()) return;
  registry.AddThrottle(std::make_unique<PlayerSiteThrottle>(registry));
}

class ProtectedMediaObserver : public page_load_metrics::PageLoadMetricsObserver {
 public:
  ProtectedMediaObserver();
  ~ProtectedMediaObserver() override;
  ObservePolicy OnPrerenderStart(content::NavigationHandle* navigation_handle,
                                 const GURL& currently_committed_url) override;
  ObservePolicy OnCommit(content::NavigationHandle* navigation_handle) override;
  void OnFeaturesUsageObserved(content::RenderFrameHost* rfh,
                               const std::vector<blink::UseCounterFeature>& features) override;

 private:
  // The page's frames that asked for protected playback, and those that made a
  // video or audio element. Each arrives once per document, in either order.
  std::set<content::GlobalRenderFrameHostId> asked_;
  std::set<content::GlobalRenderFrameHostId> has_media_;
};

ProtectedMediaObserver::ProtectedMediaObserver() = default;
ProtectedMediaObserver::~ProtectedMediaObserver() = default;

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

page_load_metrics::PageLoadMetricsObserver::ObservePolicy ProtectedMediaObserver::OnPrerenderStart(
    content::NavigationHandle* navigation_handle, const GURL& currently_committed_url) {
  return STOP_OBSERVING;
}

void ProtectedMediaObserver::OnFeaturesUsageObserved(content::RenderFrameHost* rfh,
                                                     const std::vector<blink::UseCounterFeature>& features) {
  if (!rfh) return;
  const content::GlobalRenderFrameHostId frame = rfh->GetGlobalId();
  bool news = false;
  for (const auto& feature : features) {
    if (feature.type() != blink::mojom::UseCounterFeatureType::kWebFeature) continue;
    if (feature.value() == static_cast<blink::UseCounterFeature::EnumValue>(
                               blink::mojom::WebFeature::kEncryptedMediaSecureOrigin)) {
      news |= asked_.insert(frame).second;
    } else if (feature.value() == static_cast<blink::UseCounterFeature::EnumValue>(
                                      blink::mojom::WebFeature::kHTMLMediaElement)) {
      news |= has_media_.insert(frame).second;
    }
  }
  if (!news || !asked_.contains(frame)) return;
  auto* contents = GetDelegate().GetWebContents();
  if (has_media_.contains(frame) ||
      (contents && blanc::player::IsVideoService(blanc::player::SiteKeyFor(contents->GetLastCommittedURL())))) {
    NoteProtectedMedia(contents);
  }
}
