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
// (WebFeature::kEncryptedMediaSecureOrigin) and a video or audio element put into
// the page (kHTMLMediaElementInDocument). Asking alone is not enough: bot checks
// list the key systems a browser has on pages with no video (apple.com's store,
// 2026-12-26), and SoundCloud asks while its player stays out of the page. Nor
// are both: ordinary players ask too (CNN). So the frame's media is looked at
// (kMediaVerdictProbe): media that works, or an ordinary file waiting to be
// played, gets no notice, and media that starts working later loses it. A frame of
// a dedicated video service needs only to ask (IsVideoService) and keeps its
// notice. The counter does not name the key system: a player asking only for
// Clear Key, which the beta can play, is noticed too.
//
// A player kept out of the page can't be looked at, only heard asking. SoundCloud
// says nothing about a locked track: it asks, is refused, and asks again for the
// next in the queue until one plays. Patch 0173 has Blink report every burst of
// asks, and every ask that repeats one of its burst, so two reports after a
// click and before anything starts mean the track was refused.
//
// Included by blanc_prototype_ui.cc inside its unnamed namespace.

constexpr char kProtectedMediaKey = 0;
struct ProtectedMediaData : public base::SupportsUserData::Data {
  std::string host;
  bool install_pending = false;
  bool song = false;      // Only sound was blocked: the notice says song, not video.
  bool unneeded = false;  // Nothing blocked is left; only the install keeps it.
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

// Whether the notice in this tab still waits for an install.
bool InstallPending(content::WebContents* contents) {
  auto* data = static_cast<ProtectedMediaData*>(contents->GetUserData(&kProtectedMediaKey));
  return data && data->install_pending;
}

void NoteProtectedMedia(content::WebContents* contents, bool song) {
  if (!contents) return;
  const GURL url = contents->GetLastCommittedURL();
  if (!url.SchemeIsHTTPOrHTTPS()) return;
  // Another frame of the page may have asked first: its install goes on.
  auto* noted = static_cast<ProtectedMediaData*>(contents->GetUserData(&kProtectedMediaKey));
  if (noted && noted->host == url.host()) {
    noted->unneeded = false;
    if (noted->song == song) return;
    noted->song = song;
    RefreshOwnersOf(contents);
    return;
  }
  auto data = std::make_unique<ProtectedMediaData>();
  data->host = std::string(url.host());
  data->song = song;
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
  notice.Set("song", data->song);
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
  if (data && !installed && data->unneeded) {
    page->RemoveUserData(&kProtectedMediaKey);
    RefreshOwnersOf(page.get());
    return;
  }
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

// A frame that asked is first looked at this long after media is in its page, so
// an ordinary player can load, then a few times more. Media that starts, or a
// click (a player's Play button), begins the looks again.
constexpr base::TimeDelta kFirstMediaLook = base::Seconds(3);
constexpr base::TimeDelta kNextMediaLook = base::Milliseconds(1500);
constexpr int kMediaLooks = 7;
// SoundCloud's Next starts the track before once more, and asks about the next one
// up to 0.8 s after the click. A start counts once this has passed without a refusal.
constexpr base::TimeDelta kStartSettles = base::Milliseconds(1500);
// How long after a click an ask still answers it: later ones have another cause.
constexpr base::TimeDelta kClickAnswered = base::Seconds(10);

// What the frame's own media says, the first that applies:
//   waiting       has its data and still can't play: it waits for a key
//   works         media that loaded
//   loading       media on its way (loading-file: only ordinary files are)
//   empty         an element with nothing in it, as a refused player leaves, or
//                 one the page has taken away again
//   file          only ordinary files not loaded yet, lazy ones included
// Ordinary media with data ahead of it is ready to play, except for a moment while
// it decodes (0.7 s at most in the 2026-12-26 measurements), so `waiting` counts
// only when two looks in a row see it. A data: address is a test for autoplay or a
// codec, not the page's media. Media in a closed shadow root is not seen.
constexpr char16_t kMediaVerdictProbe[] = uR"js((() => {
  const media = [];
  const visit = root => {
    for (const e of root.querySelectorAll('*')) {
      if (e instanceof HTMLMediaElement) media.push(e);
      if (e.shadowRoot) visit(e.shadowRoot);
    }
  };
  visit(document);
  const plain = /\.(mp4|m4v|mov|webm|ogv|ogg|mp3|m4a|wav)([?#]|$)/i;
  const file = m => {
    const address = m.currentSrc || m.src || m.querySelector('source')?.src || '';
    if (address) return /^https?:/i.test(address) && !/\.(m3u8|mpd)([?#]|$)/i.test(address);
    return [m, ...m.querySelectorAll('source')].some(e => Object.values(e.dataset).some(v => plain.test(v)));
  };
  const waiting = m => {
    if (m.mediaKeys || m.error || m.seeking || m.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return false;
    for (let i = 0; i < m.buffered.length; i++) {
      if (m.buffered.start(i) <= m.currentTime + 0.1 && m.buffered.end(i) > m.currentTime + 0.5) return true;
    }
    return false;
  };
  // Sound alone: an audio player, or a file whose data holds no picture.
  const sound = m => m instanceof HTMLAudioElement ||
      (m.readyState >= HTMLMediaElement.HAVE_METADATA && !m.videoWidth);
  // Media still waiting since the look before is locked; two clips that each
  // stopped for a moment are not. The isolated world keeps what waited.
  const before = globalThis.blancWaiting ?? new WeakMap(), now = globalThis.blancWaiting = new WeakMap();
  const own = media.filter(m => !/^data:/i.test(m.currentSrc || m.src));
  // A test sound the page has taken away again leaves no player behind.
  if (media.length ? !own.length : globalThis.blancOnlyTests) {
    globalThis.blancOnlyTests = true;
    return 'test';
  }
  globalThis.blancOnlyTests = false;
  const verdicts = own.map(m => {
    if (waiting(m)) {
      now.set(m, m.currentSrc);
      return before.get(m) === m.currentSrc ? 'blocked' : 'waiting';
    }
    if (m.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return 'works';
    if (m.readyState === HTMLMediaElement.HAVE_METADATA) return m.paused && !m.mediaKeys ? 'works' : 'loading';
    if (m.networkState === HTMLMediaElement.NETWORK_LOADING) return file(m) ? 'loading-file' : 'loading';
    return file(m) && !m.error ? 'file' : 'empty';
  });
  const found = new Set(verdicts);
  // A file that never arrives doesn't speak for an empty player beside it.
  if (found.has('loading-file') && found.has('empty')) found.add('loading');
  const verdict = ['blocked', 'waiting', 'works', 'loading', 'loading-file', 'empty', 'file'].find(v => found.has(v)) ?? 'empty';
  const players = own.filter((_, i) => verdicts[i] === verdict);
  return players.length && players.every(sound) ? verdict + ' sound' : verdict;
})())js";

class ProtectedMediaObserver : public page_load_metrics::PageLoadMetricsObserver {
 public:
  ProtectedMediaObserver();
  ~ProtectedMediaObserver() override;
  ObservePolicy OnPrerenderStart(content::NavigationHandle* navigation_handle,
                                 const GURL& currently_committed_url) override;
  ObservePolicy OnCommit(content::NavigationHandle* navigation_handle) override;
  void OnFeaturesUsageObserved(content::RenderFrameHost* rfh,
                               const std::vector<blink::UseCounterFeature>& features) override;
  void MediaStartedPlaying(const content::WebContentsObserver::MediaPlayerInfo& video_type,
                           content::RenderFrameHost* rfh) override;
  void FrameReceivedUserActivation(content::RenderFrameHost* rfh) override;
  void OnDidFinishSubFrameNavigation(content::NavigationHandle* navigation_handle) override;
  void OnRenderFrameDeleted(content::RenderFrameHost* rfh) override;

 private:
  // One document of the page, the main frame's or a subframe's. A frame that
  // navigates starts over, even where Chromium keeps its host.
  struct Document {
    content::WeakDocumentPtr document;
    bool asked = false;      // It called requestMediaKeySystemAccess.
    bool made_media = false;  // It made a video or audio element,
    bool has_media = false;   // and put one into the page.
    bool service = false;    // A dedicated video service: asking was enough.
    bool noted = false;      // The notice is for it,
    bool song = false;       // and only its sound was blocked.
    bool only_tests = false; // Its page holds only data: sounds, tried to test autoplay.
    int attempt = 0;         // What it asked to play, to tell late looks apart.
    bool works = false;      // Judged to play; only media waiting for a key changes that.
    bool look_due = false;
    int looks = 0;
    // Since the last click, until something starts:
    bool clicked = false;
    int clicks = 0;  // Every click, to tell them apart.
    base::TimeTicks clicked_at;
    bool replacing = false;  // It hasn't asked since that click.
    int asks = 0;
    bool refused = false;  // It asked again with nothing started.
    bool skipped = false;  // The notice is for that, until a choice plays.
  };
  Document* Find(content::RenderFrameHost* rfh);
  Document& FindOrAdd(content::RenderFrameHost* rfh);
  void LookAgain(content::RenderFrameHost* rfh, base::TimeDelta delay);
  void LookLater(Document& document, base::TimeDelta delay);
  void Look(content::WeakDocumentPtr document, int attempt);
  void Looked(content::WeakDocumentPtr document, int attempt, base::Value verdict);
  void Judge(Document& document, const std::string& found);
  // Whether its player is in the page, where it can be looked at.
  static bool InPage(const Document& document) { return document.has_media && !document.only_tests; }
  void Note(Document& document, bool song);
  void NoteIfRefused(Document& document);
  // One blocked picture is enough to call it a video.
  bool OnlySound() const;
  // After Not now nothing is shown on that site, so nothing is looked at.
  bool Dismissed();
  void StartSettled(content::WeakDocumentPtr document, int click);
  // Forgets documents that are gone, and their notice with them. `frame` is any
  // frame of the page; `deleted` names one that keeps its document after a crash.
  void ForgetGoneDocuments(content::RenderFrameHost* frame, content::RenderFrameHost* deleted);
  void DropNoticeIfUnneeded();

  std::vector<Document> documents_;
  base::WeakPtrFactory<ProtectedMediaObserver> weak_factory_{this};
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

ProtectedMediaObserver::Document* ProtectedMediaObserver::Find(content::RenderFrameHost* rfh) {
  if (!rfh) return nullptr;
  for (Document& document : documents_) {
    if (document.document.AsRenderFrameHostIfValid() == rfh) return &document;
  }
  return nullptr;
}

ProtectedMediaObserver::Document& ProtectedMediaObserver::FindOrAdd(content::RenderFrameHost* rfh) {
  if (Document* found = Find(rfh)) return *found;
  Document& added = documents_.emplace_back();
  added.document = rfh->GetWeakDocumentPtr();
  return added;
}

void ProtectedMediaObserver::OnFeaturesUsageObserved(content::RenderFrameHost* rfh,
                                                     const std::vector<blink::UseCounterFeature>& features) {
  const auto reports = [&features](blink::mojom::WebFeature wanted) {
    return static_cast<int>(std::ranges::count_if(features, [wanted](const blink::UseCounterFeature& feature) {
      return feature.type() == blink::mojom::UseCounterFeatureType::kWebFeature &&
             feature.value() == static_cast<blink::UseCounterFeature::EnumValue>(wanted);
    }));
  };
  const int asks = reports(blink::mojom::WebFeature::kEncryptedMediaSecureOrigin);
  const bool made_media = reports(blink::mojom::WebFeature::kHTMLMediaElement) > 0;
  const bool in_page = reports(blink::mojom::WebFeature::kHTMLMediaElementInDocument) > 0;
  if (!rfh || (!asks && !made_media && !in_page)) return;
  Document& document = FindOrAdd(rfh);
  const bool both = document.asked && document.has_media;
  document.asked |= asks > 0;
  document.made_media |= made_media;
  document.has_media |= in_page;
  if (!document.asked || document.service) return;
  // The frame that asked decides, not the page around it: a player embedded in
  // another site counts, and another site's frame in a service's page does not.
  if (blanc::player::IsVideoService(rfh->GetLastCommittedURL())) {
    document.service = true;
    Note(document, blanc::player::IsMusicService(rfh->GetLastCommittedURL()));
    return;
  }
  const bool answers = document.clicked && base::TimeTicks::Now() - document.clicked_at < kClickAnswered;
  if (answers) document.asks += asks;
  if (document.has_media) {
    // A player that asks after a click is starting something else, which what
    // worked before doesn't speak for, nor a look already on its way.
    if (both && asks && answers && document.replacing && !document.only_tests) {
      document.works = document.replacing = document.look_due = false;
      ++document.attempt;
    }
    if (!both || asks) LookAgain(rfh, kFirstMediaLook);
    if (!document.only_tests) return;
  }
  NoteIfRefused(document);
}

// A player outside the page that asked again before anything started.
void ProtectedMediaObserver::NoteIfRefused(Document& document) {
  if (!document.clicked || !document.made_media || document.asks < 2 || document.refused) return;
  document.refused = document.skipped = true;
  // Nobody can watch a player that isn't in the page: it plays sound.
  Note(document, /*song=*/true);
}

void ProtectedMediaObserver::Note(Document& document, bool song) {
  document.noted = true;
  document.song = song;
  NoteProtectedMedia(GetDelegate().GetWebContents(), OnlySound());
}

bool ProtectedMediaObserver::OnlySound() const {
  return std::ranges::none_of(documents_, [](const Document& document) { return document.noted && !document.song; });
}

void ProtectedMediaObserver::MediaStartedPlaying(const content::WebContentsObserver::MediaPlayerInfo& video_type,
                                                 content::RenderFrameHost* rfh) {
  LookAgain(rfh, kNextMediaLook);
  Document* document = Find(rfh);
  if (!document || InPage(*document) || document->service || !document->clicked) return;
  base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
      FROM_HERE,
      base::BindOnce(&ProtectedMediaObserver::StartSettled, weak_factory_.GetWeakPtr(), document->document,
                     document->clicks),
      kStartSettles);
}

// Outside the page, what the person chose has started. After a refusal it is
// another track, and the notice stays for the one they chose.
void ProtectedMediaObserver::StartSettled(content::WeakDocumentPtr document, int click) {
  auto* rfh = document.AsRenderFrameHostIfValid();
  Document* found = Find(rfh);
  if (!found || !rfh->IsActive() || found->clicks != click || found->refused) return;
  if (InPage(*found) || found->service) return;
  found->clicked = found->noted = found->skipped = false;
  found->asks = 0;
  DropNoticeIfUnneeded();
}

void ProtectedMediaObserver::FrameReceivedUserActivation(content::RenderFrameHost* rfh) {
  if (!rfh) return;
  Document& document = FindOrAdd(rfh);
  document.clicked = document.replacing = true;
  document.clicked_at = base::TimeTicks::Now();
  ++document.clicks;
  document.asks = 0;
  document.refused = false;
  LookAgain(rfh, kFirstMediaLook);
}

void ProtectedMediaObserver::OnDidFinishSubFrameNavigation(content::NavigationHandle* navigation_handle) {
  ForgetGoneDocuments(navigation_handle->GetParentFrameOrOuterDocument(), nullptr);
}

void ProtectedMediaObserver::OnRenderFrameDeleted(content::RenderFrameHost* rfh) {
  ForgetGoneDocuments(rfh, rfh);
}

void ProtectedMediaObserver::LookAgain(content::RenderFrameHost* rfh, base::TimeDelta delay) {
  Document* document = Find(rfh);
  if (!document || !document->asked || !document->has_media || document->service) return;
  document->looks = 0;
  LookLater(*document, delay);
}

bool ProtectedMediaObserver::Dismissed() {
  auto* contents = GetDelegate().GetWebContents();
  return !contents || (!InstallPending(contents) && ProtectedMediaDismissed().contains(
                                                        std::string(contents->GetLastCommittedURL().host())));
}

void ProtectedMediaObserver::LookLater(Document& document, base::TimeDelta delay) {
  if (document.look_due || Dismissed()) return;
  document.look_due = true;
  base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
      FROM_HERE,
      base::BindOnce(&ProtectedMediaObserver::Look, weak_factory_.GetWeakPtr(), document.document, document.attempt),
      delay);
}

void ProtectedMediaObserver::Look(content::WeakDocumentPtr document, int attempt) {
  auto* rfh = document.AsRenderFrameHostIfValid();
  Document* found = Find(rfh);
  if (!found || found->attempt != attempt) return;
  found->look_due = false;
  // Not while the page waits in the back/forward cache behind another one.
  if (!rfh->IsRenderFrameLive() || !rfh->IsActive() || Dismissed()) return;
  rfh->ExecuteJavaScriptInIsolatedWorld(
      kMediaVerdictProbe, base::BindOnce(&ProtectedMediaObserver::Looked, weak_factory_.GetWeakPtr(), document, attempt),
      ISOLATED_WORLD_ID_CHROME_INTERNAL);
}

void ProtectedMediaObserver::Looked(content::WeakDocumentPtr document, int attempt, base::Value verdict) {
  auto* rfh = document.AsRenderFrameHostIfValid();
  Document* found = Find(rfh);
  if (found && found->attempt == attempt && rfh->IsActive() && verdict.is_string()) {
    Judge(*found, verdict.GetString());
  }
}

void ProtectedMediaObserver::Judge(Document& document, const std::string& found) {
  constexpr std::string_view kSound = " sound";
  const bool sound = found.ends_with(kSound);
  const std::string verdict = found.substr(0, found.size() - (sound ? kSound.size() : 0));
  document.only_tests = verdict == "test";
  auto* contents = GetDelegate().GetWebContents();
  if (!contents) return;
  const bool last = ++document.looks >= kMediaLooks;
  const bool waiting = verdict == "waiting";
  const bool blocked = verdict == "blocked";
  // The second look at waiting media always comes, though not without end.
  if (!last || (waiting && document.looks < 2 * kMediaLooks)) LookLater(document, kNextMediaLook);
  if (waiting) return;
  if (!last && (verdict == "loading" || verdict == "loading-file")) return;
  if (verdict == "works" || verdict == "file" || verdict == "loading-file" || verdict == "test") {
    // Beside test sounds alone the player is elsewhere: what it was refused stands.
    document.works = !document.only_tests;
    if (document.only_tests) NoteIfRefused(document);
    if (document.only_tests && document.skipped) return;
    document.noted = false;
    DropNoticeIfUnneeded();
    return;
  }
  // An ordinary player is empty between two clips.
  if (document.noted ? !blocked || document.song == sound : document.works && !blocked) return;
  document.works = document.skipped = false;
  Note(document, sound);
}

void ProtectedMediaObserver::ForgetGoneDocuments(content::RenderFrameHost* frame, content::RenderFrameHost* deleted) {
  // The tab's notice is the page's on screen, not one's in the back/forward cache.
  if (!frame || !frame->GetOutermostMainFrame()->IsActive()) return;
  bool noted = false;
  std::erase_if(documents_, [&noted, deleted](const Document& d) {
    auto* rfh = d.document.AsRenderFrameHostIfValid();
    const bool gone = !rfh || rfh == deleted || !rfh->IsActive();
    noted |= gone && d.noted;
    return gone;
  });
  if (noted) DropNoticeIfUnneeded();
}

void ProtectedMediaObserver::DropNoticeIfUnneeded() {
  auto* contents = GetDelegate().GetWebContents();
  if (!contents) return;
  if (std::ranges::any_of(documents_, &Document::noted)) {
    // What is left may be a video where a song was, or the other way round.
    if (contents->GetUserData(&kProtectedMediaKey)) NoteProtectedMedia(contents, OnlySound());
    return;
  }
  // An install the person started from this notice keeps it.
  auto* data = static_cast<ProtectedMediaData*>(contents->GetUserData(&kProtectedMediaKey));
  if (!data) return;
  data->unneeded = true;
  if (data->install_pending) return;
  contents->RemoveUserData(&kProtectedMediaKey);
  RefreshOwnersOf(contents);
}
