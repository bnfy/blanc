// Copyright 2026 Bananify Creative. MIT; see the Blanc repository LICENSE.
#ifndef CHROME_BROWSER_UI_BLANC_PROTOTYPE_UI_H_
#define CHROME_BROWSER_UI_BLANC_PROTOTYPE_UI_H_

#include "base/functional/callback.h"
#include "base/values.h"
#include "build/build_config.h"
#include <optional>
#include "third_party/skia/include/core/SkColor.h"
#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <string_view>
#include <vector>
#include "content/public/browser/web_ui_controller.h"
#include "content/public/browser/webui_config.h"
#include "mojo/public/cpp/bindings/pending_receiver.h"
#include "ui/webui/mojo_web_ui_controller.h"

class GURL;
struct NavigateParams;
namespace sessions { struct SessionWindow; }
namespace ui { class ColorProvider; class ImageModel; class SimpleMenuModel; }
namespace content { class WebContents; class RenderFrameHost; }
namespace page_load_metrics { class PageLoadTracker; }
namespace blanc::browser_api::mojom { class BrowserApiFactory; }
class BrowserWindowInterface;
class MultiContentsView;
class ToolbarButtonProvider;
class Profile;
namespace settings { class SettingsPageUIHandler; }
namespace views {
class Button;
class View;
struct ProposedLayout;
class WebView;
class Widget;
}
namespace aura { class Window; }
namespace gfx { class Point; }

namespace blanc_prototype {
base::OnceClosure ShowBlockerRecovery();
// startup_complete is false for a link the Mac's app controller receives
// before Chromium's own startup window exists; trusted is false for one it
// stripped of a chromium: scheme. Neither opens a mini window (#1734).
bool OpenExternalLink(const GURL& url, bool startup_complete = true, bool trusted = true);
// A link from another app that arrived before any window could take it: true
// when its link rule or the mini window setting took it (#1734 part 3).
bool ClaimStartupLink(const GURL& url);
bool IsMiniWindow(BrowserWindowInterface* browser);
void OpenMiniWindow();
void ConfirmLinkRouteActivation(content::WebContents* created);
bool RouteNewTabLink(NavigateParams* params);
void RememberLinkRouteSource(content::WebContents* source, content::RenderFrameHost* frame,
                             content::WebContents* created, const GURL& url);
base::DictValue RouteActiveSite(BrowserWindowInterface* browser, const std::string& mode);
// Reconcile durable accepted closes before SessionRestore creates any views.
void ReadSharedSessionPlan(Profile* profile,
    base::OnceCallback<void(std::string)> ready);
void ApplySharedSessionPlan(
    std::vector<std::unique_ptr<sessions::SessionWindow>>* windows,
    std::string_view plan);
inline constexpr char kAssetsSwitch[] = "blanc-prototype-assets";
inline constexpr char kHost[] = "blanc-prototype";

class BrowserApiHost;

class UI : public ui::MojoWebUIController {
 public:
  explicit UI(content::WebUI* web_ui);
  UI(const UI&) = delete;
  UI& operator=(const UI&) = delete;
  ~UI() override;
  // Binds the typed Island interface (F0.6), for the Island host document only.
  void BindInterface(
      mojo::PendingReceiver<blanc::browser_api::mojom::BrowserApiFactory> receiver);

 private:
  std::unique_ptr<BrowserApiHost> browser_api_;
  WEB_UI_CONTROLLER_TYPE_DECL();
};

class Config : public content::DefaultWebUIConfig<UI> {
 public:
  Config();
  bool IsWebUIEnabled(content::BrowserContext* context) override;
};

ToolbarButtonProvider* ToolbarProvider(BrowserWindowInterface* browser,
                                      ToolbarButtonProvider* delegate);
inline constexpr char kWindowIdentityKey[] = "blanc.window.identity.v1";
std::string WindowIdentity(BrowserWindowInterface* browser);
inline constexpr char kWindowSpaceKey[] = "blanc.window.space.v1";
std::string WindowSpace(BrowserWindowInterface* browser);
void SetWindowSpace(BrowserWindowInterface* browser, const std::string& name);
inline constexpr char kWindowSharedGroupsKey[] = "blanc.window.shared-groups.v1";
std::string WindowSharedGroups(BrowserWindowInterface* browser);
std::string WindowSharedGroup(BrowserWindowInterface* browser, const std::string& local);
void SetWindowSharedGroup(BrowserWindowInterface* browser, const std::string& local, const std::string& shared);
void ClearWindowSharedGroups(BrowserWindowInterface* browser);
void RemapWindowSharedGroup(BrowserWindowInterface* browser, const std::string& previous, const std::string& current);
void RestoreWindowIdentity(BrowserWindowInterface* browser,
    const std::map<std::string, std::string>& extra_data);
inline constexpr char kClosedBatchKey[] = "blanc.closed.batch.v1";
std::map<std::string, std::string> ClosedBatchExtraData(content::WebContents* tab);
inline constexpr char kPersistentSplitKey[] = "blanc.split.persistent.v1";
std::string PersistentSplitState(content::WebContents* tab);
bool IsPersistentSplitTab(content::WebContents* tab);
bool HasSplitPresentation(content::WebContents* tab);
// A Glance over a split lets go of `contents` before Chromium shows it.
void ReleaseOverlayGlance(content::WebContents* contents);
// A page command while focus is in a Glance over a split goes to its page.
bool ExecuteForFocusedGlance(BrowserWindowInterface* browser, int command_id);
inline constexpr char kGroupPinKey[] = "blanc.tab.group-pin.v1";
bool GroupPinned(content::WebContents* tab);
void SetGroupPinned(content::WebContents* tab, bool pinned);
inline constexpr char kPinnedHomeKey[] = "blanc.tab.pinned-home.v1";
// The one local HTML file a tab was granted (N15), saved with its session.
inline constexpr char kLocalFileGrantKey[] = "blanc.tab.local-file.v1";
std::string LocalFileGrant(content::WebContents* tab);
std::string PinnedHome(content::WebContents* tab);
void SetPinnedHome(content::WebContents* tab, const std::string& url);
void ApplyPinnedHomesOnStartup(Profile* profile,
    std::vector<std::unique_ptr<sessions::SessionWindow>>* windows);
inline constexpr char kTabNameKey[] = "blanc.tab.name.v1";
inline constexpr char kSharedTabIdKey[] = "blanc.tab.shared-id.v1";
std::string SharedTabId(content::WebContents* tab);
inline constexpr char kSharedColdNavigationKey[] = "blanc.tab.shared-cold-navigation.v1";
std::string SharedColdNavigationToken(content::WebContents* tab);
void SetSharedColdNavigationToken(content::WebContents* tab, const std::string& token);
void SetSharedTabId(BrowserWindowInterface* browser, content::WebContents* tab,
                    const std::string& id);
std::string CustomTabName(content::WebContents* tab);
std::string PersistentTabName(content::WebContents* tab);
void RestoreCustomTabName(content::WebContents* tab,
    const std::map<std::string, std::string>& extra_data);
bool RenameTab(BrowserWindowInterface* browser, content::WebContents* tab,
               const std::string& raw);
inline constexpr char kTabIdentityKey[] = "blanc.tab.identity.v1";
std::string TabIdentity(content::WebContents* tab);
void RestoreTabIdentity(content::WebContents* tab,
    const std::map<std::string, std::string>& extra_data);
// N4 (V4): the sandbox flags a page-opened tab inherited from its opener,
// kept for the life of its WebContents and saved with the tab. A tab rebuilt
// from session, Space or Recently closed is created with them
// (WebContents::CreateParams::starting_sandbox_flags), so its page loads
// under the same sandbox; Duplicate and Quiet refuse it.
inline constexpr char kInheritedDocumentPolicyKey[] = "blanc.tab.inherited-policy.v1";
bool HasInheritedDocumentPolicy(content::WebContents* tab);
// A native duplicate remains usable but keeps its source's Sync exclusion.
void CopySyncExclusion(content::WebContents* source, content::WebContents* copy);
inline constexpr char kInheritedSandboxKey[] = "blanc.tab.inherited-sandbox.v1";
void NoteInheritedSandbox(content::WebContents* tab);
uint32_t InheritedSandboxFlags(content::WebContents* tab);
bool HasInheritedSandbox(content::WebContents* tab);
std::string InheritedSandboxState(content::WebContents* tab);
// None without a saved mark; every flag when the saved value is malformed.
uint32_t RestoredSandboxFlags(const std::map<std::string, std::string>& extra_data);
void RestoreInheritedSandbox(content::WebContents* tab, uint32_t flags);
bool RestoreClosedSplitFromCommand(BrowserWindowInterface* browser);
bool ParkClosedTab(BrowserWindowInterface* browser, content::WebContents* tab);
bool SelectIslandSlot(BrowserWindowInterface* browser, int slot);
bool ToggleGlance(BrowserWindowInterface* browser);
inline constexpr int kLinkSpaceMenuCommand = 59900;
inline constexpr int kLinkSpaceFirstCommand = 59901;
std::u16string LinkSpaceLabel(bool fresh);
std::vector<std::pair<std::string, std::u16string>> LinkSpaceTargets(content::WebContents*, content::RenderFrameHost*, const GURL&);
void OpenLinkInSpace(content::WebContents*, content::RenderFrameHost*, const GURL&, const std::u16string&, const std::string&);
// Open Link in Glance, in the page context menu (F34). Above every id
// Chromium's menus use, so no generated command header has to change.
inline constexpr int kOpenLinkInGlanceCommand = 59990;
bool CanOpenLinkInGlance(content::WebContents* source, const GURL& url);
std::u16string OpenLinkInGlanceLabel();
void OpenLinkInGlance(content::WebContents* source, const GURL& url);
// Returns a dismissal closure; no browser/profile/session state is created.
base::OnceClosure ShowSessionRecovery();
bool IsEnabled();
bool IsBetaBuild();
// Blanc or Blanc Beta as a finished Mac app, which updates through Sparkle.
bool IsPackagedMacBuild();
// Blanc Beta or Blanc for Windows: updated by Chromium's own updater.
bool IsPackagedWindowsBuild();
// Blanc Beta or Blanc, on any desktop platform.
bool IsPackagedBuild();
bool IsIslandWindow(const BrowserWindowInterface* browser);
// The never-shown window a profile's set-aside Space pages live in (F41).
bool IsHoldWindow(BrowserWindowInterface* browser);
// The window |contents|, a Settings page, belongs to: the one its sheet is
// over, or its tab's. FindBrowserWithTab alone finds no window for the sheet.
BrowserWindowInterface* SettingsWindow(content::WebContents* contents);
// Opens |url| in a new tab of that window, closing the sheet. False without
// a window.
bool OpenFromSettings(content::WebContents* contents, const GURL& url);
// What a window is to the quit rule (W2 A2): an ordinary Island window, a
// mini window, a profile's hidden hold window, or anything else.
enum class BrowserKind { kOrdinary, kMini, kHold, kOther };
// True when no ordinary window remains, so holds and mini windows close.
bool ShouldCloseHolds(const std::vector<BrowserKind>& remaining);
// After an Island window goes: closes the hold windows and mini windows
// when no ordinary window remains. Does nothing on the Mac.
void CloseHoldsIfNoOrdinaryWindow();
// Shipping's private tab (owner decision D1): |url| (the private Start Page
// when empty) in a new private tab of |browser|, an ordinary window.
content::WebContents* NewPrivateTab(BrowserWindowInterface* browser, const GURL& url);
// #1505: switches |browser| to an unused Start Page of that kind (private or
// not), opening the Island on it when |open_island|; null when there is none
// or the setting is off, and the caller opens a new tab as before.
content::WebContents* ReuseNewTab(BrowserWindowInterface* browser, bool is_private,
                                  bool open_island = true);
// F59: a Ctrl+Tab (1) or Ctrl+Shift+Tab (-1) taken as a step of the
// most-recent-use switch; false when Chromium should step by position.
bool TabSwitchCommand(BrowserWindowInterface* browser, int direction);
// The Dock's New Private Window, and ⌘⇧N with no window open: a window
// Chromium just opened becomes one private tab, as shipping's
// openNewWindow({private: true}). False leaves it as Chromium made it.
bool MakePrivateWindow(BrowserWindowInterface* browser);
// The protected-video notice (protected_media.inc): watches a page load for
// a request for protected playback. Called for each tracked page (patch 0091).
void AddProtectedMediaObserver(page_load_metrics::PageLoadTracker* tracker);
bool HasIsland(views::View* parent);
int RailWidth(views::View* parent);
int HeaderHeight(views::View* parent);
bool IsCaption(views::View* parent, int x, int y);
#if defined(USE_AURA)
// Whether an event at `location` (root view coordinates) skips `child`, the
// Island's native window, for the page beneath (#1808).
bool IslandPassesThrough(views::View* parent, aura::Window* child, const gfx::Point& location);
#endif
#if BUILDFLAG(IS_LINUX)
void LinuxWindowButtonsChanged(views::View* parent);
int LinuxWindowButtonAt(views::View* parent, int x, int y);
#endif
void RestoreExtensions(views::View* parent);
// Native notices keep their own readable surface over the Island band.
// Outside Island windows, leave Chromium's layout and colors alone.
struct InfoBarStyle {
  SkColor background;
  SkColor foreground;
  SkColor link;
  SkColor band;
  bool over_wallpaper;
};
std::optional<InfoBarStyle> InfoBarStyleFor(const views::View* infobar);
// The Island band behind |browser_view|'s own minimize, maximize and close
// buttons, which Windows' and Linux's frames draw in ink chosen to read on it.
// nullopt outside Island windows and in forced colors, where Chromium's own
// choice stays.
std::optional<SkColor> WindowButtonBand(views::View* browser_view);
// Re-inks |button|'s toolkit images where their symbol can't be read on |band|;
// a theme whose buttons can keeps them as they are. Linux only.
void KeepWindowButtonReadable(views::Button* button, SkColor band);
// Blanc's Sunrise mark, for the infobars that show Chromium's logo.
ui::ImageModel InfoBarMark();
bool OpenExtensions(BrowserWindowInterface* browser);
// Blanc's palette for a native view on the Island where |widget|'s own colors
// differ from the Island's: while a private tab is in front (its window keeps
// the ordinary palette), or when a Linux system theme (GTK or Qt) has replaced
// Blanc's. Null when |widget|'s colors already match, or a policy,
// accessibility or custom theme applies.
const ui::ColorProvider* IslandSystemThemeColors(const views::Widget* widget,
                                                 Profile* profile);
// Owned by the Island button. The callback receives a localized notice, or
// an empty string when the last extension needing attention clears.
class IslandExtensionAttentionWatch {
 public:
  virtual ~IslandExtensionAttentionWatch() = default;
  static std::unique_ptr<IslandExtensionAttentionWatch> Create(
      Profile* profile,
      base::RepeatingCallback<void(std::u16string)> on_change);
};

// Whether an extension may open its action popup in |browser| on its own
// (chrome.action.openPopup): an Island window, unless a page is fullscreen.
// The Island hides Chromium's toolbar but keeps its extensions container,
// where the popup anchors.
bool CanOpenExtensionPopup(BrowserWindowInterface* browser);
// Chromium's extensions container in |browser| started or stopped showing
// an action popup. With Auto-hide on, the Island comes down and stays while
// the popup is open, as shipping's open popups hold it.
void ExtensionPopupChanged(BrowserWindowInterface* browser, bool open);
// Shipping's macOS Dock close: a person's close of the primary Island window
// hides it and keeps its tabs (true); anything else closes as usual (false).
bool HoldWindowOnClose(BrowserWindowInterface* browser);
// The Dock icon with no window showing: show the held primary window.
bool ReopenHeldWindow();
// The front Island window comes forward (the held one is shown again).
void FocusDockActiveWindow();
// Help → Keyboard Shortcuts → Show All Shortcuts… uses the front window's ⌘/.
void ShowShortcutsFromMenu();
#if BUILDFLAG(IS_WIN) || BUILDFLAG(IS_LINUX)
// The app menu uses one command map across all its submenus. Stay below
// IDC_FIRST_UNBOUNDED_MENU, where Views routes IDs to bookmarks and tabs.
inline constexpr int kShortcutsMenuCommand = 55000;
std::unique_ptr<ui::SimpleMenuModel> CreateShortcutsMenu(BrowserWindowInterface* browser);
#endif
// The app menu's Check for Updates…: Blanc Beta's updater checks now; a build
// with no updater opens About, where the version is.
void CheckForUpdatesFromMenu();
// History, Downloads and the bookmark manager in an Island window open
// Blanc's utility sheet ("history", "downloads" or "bookmarks"), as
// shipping's menu items do. False leaves Chromium's own page.
bool OpenUtilitySheet(BrowserWindowInterface* browser, std::string_view page, std::string_view section = {});
bool OpenFindIsland(BrowserWindowInterface* browser, int direction = 0);
// ⌘D in an Island window: toggle the Favorite like the Island heart instead of
// opening Chromium's star bubble. Returns true when the window is an Island
// window, whether or not the page could be saved.
bool ToggleFavoriteFromIsland(BrowserWindowInterface* browser);
bool ToggleTabLayout(BrowserWindowInterface* browser);
bool OpenIsland(BrowserWindowInterface* browser, bool new_tab = false,
                const std::string& initial_text = std::string());
std::unique_ptr<views::WebView> CreateIsland(BrowserWindowInterface* browser);
void AdjustSplitLayout(const MultiContentsView* view, views::ProposedLayout* layout);
void LayoutIsland(views::View* parent, int top);
// Blanc's lists and language in chrome://settings (S1.7), for SettingsUI.
std::unique_ptr<settings::SettingsPageUIHandler> CreateSettingsHandler(Profile* profile);
}  // namespace blanc_prototype

#endif  // CHROME_BROWSER_UI_BLANC_PROTOTYPE_UI_H_
