import Foundation

/// One entry in the Sunrise mark's menu on the Island.
enum IslandMenuItem: Equatable {
    case closePrivateTab
    /// On the Start Page: its layout, wallpaper and clock in Settings.
    case customizeStartPage
    /// Blanc Blocker's switch for the current site.
    case blocking(on: Bool)
    /// Blocking is off everywhere: the way back is Settings.
    case blockingSettings
    case favorite(saved: Bool)
    /// Send to Device ▸, when sync has somewhere to send the page.
    case send
    /// The iPhone Island shows Reload only with Back and Forward off; pull to
    /// refresh also reloads.
    case reload
    case share
    /// The page's whole address, which the Island shows only the site of.
    case copyLink
    case find
    /// Enter or Exit Reader Mode, when the page has an article. The panel's
    /// footer offers it too, but only as a small glyph.
    case reader(on: Bool)
    /// iPad only: Request Mobile Website, or Request Desktop Website on a
    /// site already asked for its phone layout.
    case requestSite(mobile: Bool)
    /// Page Zoom opens the size controls in the Island.
    case pageZoom
    /// Request Desktop Website, or Request Mobile Website once it was asked for.
    case desktopSite(on: Bool)
    /// Glance (F34): Open in Glance ▸ lists the other
    /// open tabs; Close Glance while a card is open.
    case glance
    case closeGlance
    case newTab
    /// The tab grid, which otherwise only a swipe up or a pinch opens. The
    /// Island shows no tab count (owner decision), so this is its visible way in.
    case allTabs
    case newPrivateTab
    /// Blanc's Settings, always last.
    case settings

    // UIKit puts the first section nearest the mark, above or below the Island.
    // Keep frequent page tools within reach even when a small menu scrolls.
    enum Section: CaseIterable {
        case privateTab, page, reading, library, protection, site, windows, browser

        var compact: Bool { self == .page || self == .reading || self == .browser }
    }

    var section: Section {
        switch self {
        case .closePrivateTab: .privateTab
        case .reload, .share, .copyLink: .page
        case .find, .reader, .pageZoom: .reading
        case .favorite, .send: .library
        case .blocking, .blockingSettings: .protection
        case .requestSite, .desktopSite: .site
        case .glance, .closeGlance, .newTab, .customizeStartPage: .windows
        case .allTabs, .newPrivateTab, .settings: .browser
        }
    }
}

/// The Island keeps the site, Back, Forward and New tab; everything else about the
/// page lives behind the Sunrise mark. Entries that don't apply to the page
/// (Blanc's own pages, a private tab) are left out rather than disabled.
enum IslandMenu {
    @MainActor static func items(for tab: TabModel?, manager: TabsManager,
                                 onPad: Bool = ThisDevice.isPad) -> [IslandMenuItem] {
        var items: [IslandMenuItem] = tab?.isPrivate == true ? [.closePrivateTab] : []
        if let tab, tab.currentURL.scheme == "blanc", tab.currentURL.host == "newtab" {
            items.append(.customizeStartPage)
        }
        if let tab, AdblockExceptions.host(for: tab.currentURL) != nil {
            items.append(manager.settingsStore.adblockEnabled ? .blocking(on: manager.isSiteProtected(tab)) : .blockingSettings)
            if !tab.isPrivate, TabsManager.canFavorite(tab.currentURL) {
                items.append(.favorite(saved: manager.isFavorite(tab)))
            }
            if manager.canSend(tab), !manager.syncEngine.sendTargets.isEmpty { items.append(.send) }
            items.append(contentsOf: [.reload, .share, .copyLink, .find])
            if tab.readerAvailable || tab.reader != nil { items.append(.reader(on: tab.reader != nil)) }
            items.append(.pageZoom)
            if onPad { items.append(.requestSite(mobile: !manager.wantsMobileSite(tab.currentURL, isPrivate: tab.isPrivate))) }
            else { items.append(.desktopSite(on: tab.wantsDesktopSite)) }
        }
        if manager.glanceTab != nil { items.append(.closeGlance) }
        else if !manager.glanceCandidates.isEmpty { items.append(.glance) }
        if tab?.isLoading == true { items.append(.newTab) }
        items.append(contentsOf: [.allTabs, .newPrivateTab, .settings])
        return items
    }
}
