import XCTest
@testable import Blanc

/// What the Sunrise mark's menu offers on each kind of page.
@MainActor final class IslandMenuTests: XCTestCase {
    private func manager() -> TabsManager {
        TabsManager(
            settingsDirectory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString),
            sessionDirectory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString))
    }

    func testPageToolsAreNearestTheMarkAndBrowserActionsStayTogether() {
        let m = manager()
        let tab = m.activeTab!
        tab.currentURL = URL(string: "https://example.com/story")!
        tab.readerAvailable = true
        let items = IslandMenu.items(for: tab, manager: m, onPad: false)
        let grouped = Dictionary(grouping: items, by: \.section)
        let sections = IslandMenuItem.Section.allCases.filter { grouped[$0] != nil }
        XCTAssertEqual(sections, [.page, .reading, .library, .protection, .site, .browser])
        XCTAssertEqual(grouped[.page], [.reload, .share, .copyLink])
        XCTAssertEqual(grouped[.reading], [.find, .reader(on: false), .pageZoom])
        XCTAssertEqual(grouped[.browser], [.allTabs, .newPrivateTab, .settings])
        XCTAssertEqual(IslandMenuItem.reader(on: true).section, .reading)
        XCTAssertEqual(IslandMenuItem.requestSite(mobile: true).section, .site)
        XCTAssertEqual(IslandMenuItem.blockingSettings.section, .protection)
    }

    func testWebPageOffersEverything() {
        let m = manager()
        m.activeTab!.currentURL = URL(string: "https://nintendo.com/")!
        XCTAssertEqual(IslandMenu.items(for: m.activeTab, manager: m, onPad: false),
                       [.blocking(on: true), .favorite(saved: false), .reload, .share, .copyLink, .find, .pageZoom,
                        .desktopSite(on: false), .allTabs, .newPrivateTab, .settings])
    }

    func testAnArticleOffersReaderAfterFind() {
        let m = manager()
        m.activeTab!.currentURL = URL(string: "https://example.com/story")!
        XCTAssertFalse(IslandMenu.items(for: m.activeTab, manager: m, onPad: false).contains(.reader(on: false)))
        m.activeTab!.readerAvailable = true
        let items = IslandMenu.items(for: m.activeTab, manager: m, onPad: false)
        XCTAssertEqual(items.firstIndex(of: .reader(on: false)), items.firstIndex(of: .find).map { $0 + 1 })
    }

    func testFavoritesFromThePanelGoesBackToItsTab() {
        let m = manager()
        let first = m.activeTabId!
        m.showBlancPage("bookmarks")
        let count = m.tabs.count, favorites = m.activeTabId
        m.setActive(first)
        m.showBlancPage("bookmarks")
        XCTAssertEqual(m.tabs.count, count, "no second Favorites tab")
        XCTAssertEqual(m.activeTabId, favorites)
    }

    func testStartPageOffersCustomizeAndAPrivateTab() {
        let m = manager()
        m.activeTab!.currentURL = TabsManager.newTabURL
        XCTAssertEqual(IslandMenu.items(for: m.activeTab, manager: m, onPad: false), [.customizeStartPage, .allTabs, .newPrivateTab, .settings])
    }

    func testHoldingTheStartPageOpensCustomizeThere() {
        let m = manager()
        m.activeTab!.currentURL = TabsManager.newTabURL
        let count = m.tabs.count
        m.startPageHeld(m.activeTab!)
        XCTAssertNil(m.settingsDestination)
        XCTAssertEqual(m.tabs.count, count, "Customize opens on the Start Page that was held")
    }

    func testHoldingAWebPageDoesNothing() {
        let m = manager()
        m.activeTab!.currentURL = URL(string: "https://nintendo.com/")!
        m.startPageHeld(m.activeTab!)
        XCTAssertNil(m.settingsDestination)
    }

    func testStartPageSettingsLinkResolves() {
        XCTAssertEqual(SettingsDestination.resolve(URL(string: "blanc://settings/#start-page")!), .startPage)
    }

    func testAPrivateTabLeadsWithClosePrivateTab() {
        let m = manager()
        let url = URL(string: "https://example.com/")!
        m.activeTab!.currentURL = url
        XCTAssertFalse(IslandMenu.items(for: m.activeTab, manager: m).contains(.closePrivateTab))
        let id = m.createTab(url: url, isPrivate: true)
        XCTAssertEqual(IslandMenu.items(for: m.tabs.first { $0.id == id }, manager: m).first, .closePrivateTab)
    }

    func testPrivatePageIsNeverAFavorite() {
        let m = manager()
        let id = m.createTab(url: URL(string: "https://secret.example/")!, isPrivate: true)
        let tab = m.tabs.first { $0.id == id }
        XCTAssertEqual(IslandMenu.items(for: tab, manager: m, onPad: false),
                       [.closePrivateTab, .blocking(on: true), .reload, .share, .copyLink, .find, .pageZoom, .desktopSite(on: false),
                        .allTabs, .newPrivateTab, .settings])
    }

    func testStatesFollowTheSiteAndTheFavorite() {
        let m = manager()
        let tab = m.activeTab!
        tab.currentURL = URL(string: "https://nintendo.com/")!
        m.setSiteProtection(tab, on: false)
        m.toggleFavorite(tab)
        XCTAssertEqual(Array(IslandMenu.items(for: tab, manager: m, onPad: false).prefix(2)), [.blocking(on: false), .favorite(saved: true)])
    }

    func testDesktopSiteReadsAsMobileOnceAsked() {
        let m = manager()
        let tab = m.activeTab!
        tab.currentURL = URL(string: "https://nintendo.com/")!
        tab.wantsDesktopSite = true
        XCTAssertTrue(IslandMenu.items(for: tab, manager: m, onPad: false).contains(.desktopSite(on: true)))
    }

    func testBlockingOffEverywhereOffersSettings() {
        let m = manager()
        m.activeTab!.currentURL = URL(string: "https://nintendo.com/")!
        m.applySettingsPatch(["adblockEnabled": false])
        XCTAssertEqual(IslandMenu.items(for: m.activeTab, manager: m, onPad: false).first, .blockingSettings)
    }

    func testAnIPadOffersTheOtherLayoutOfTheSite() {
        let m = manager()
        let tab = m.activeTab!
        tab.currentURL = URL(string: "https://www.nintendo.com/store")!
        XCTAssertFalse(IslandMenu.items(for: tab, manager: m, onPad: false).contains(.requestSite(mobile: true)), "a phone asks for nothing")
        XCTAssertTrue(IslandMenu.items(for: tab, manager: m, onPad: true).contains(.requestSite(mobile: true)))
        m.setMobileSite(tab, mobile: true)
        XCTAssertEqual(m.settingsStore.mobileSites, ["nintendo.com"])
        XCTAssertTrue(IslandMenu.items(for: tab, manager: m, onPad: true).contains(.requestSite(mobile: false)))
        XCTAssertTrue(m.wantsMobileSite(URL(string: "https://nintendo.com/news")!, isPrivate: false), "the whole site, in any tab")
        m.setMobileSite(tab, mobile: false)
        XCTAssertEqual(m.settingsStore.mobileSites, [])
    }

    func testASitesPhoneLayoutCoversItsSubdomains() {
        let m = manager()
        let tab = m.activeTab!
        tab.currentURL = URL(string: "https://example.com/")!
        m.setMobileSite(tab, mobile: true)
        XCTAssertTrue(m.wantsMobileSite(URL(string: "https://m.example.com/")!, isPrivate: false), "the redirect keeps the phone layout")
        XCTAssertFalse(m.wantsMobileSite(URL(string: "https://notexample.com/")!, isPrivate: false))
        tab.currentURL = URL(string: "https://m.example.com/")!
        m.setMobileSite(tab, mobile: false)
        XCTAssertEqual(m.settingsStore.mobileSites, [], "Request Desktop Website works from the subdomain")
    }

    func testThePhoneLayoutChosenOnASubdomainClearsFromTheSite() {
        let m = manager()
        let tab = m.activeTab!
        tab.currentURL = URL(string: "https://m.example.com/")!
        m.setMobileSite(tab, mobile: true)
        tab.currentURL = URL(string: "https://example.com/")!
        m.setMobileSite(tab, mobile: false)
        XCTAssertEqual(m.settingsStore.mobileSites, [], "the redirect to m.example.com would bring the phone layout back")
        XCTAssertFalse(m.wantsMobileSite(URL(string: "https://m.example.com/")!, isPrivate: false))
    }

    func testAPrivateTabsLayoutChoiceIsNeverSaved() {
        let m = manager()
        let id = m.createTab(url: URL(string: "https://secret.example/")!, isPrivate: true)
        let tab = m.tabs.first { $0.id == id }!
        m.setMobileSite(tab, mobile: true)
        XCTAssertTrue(m.wantsMobileSite(tab.currentURL, isPrivate: true))
        XCTAssertFalse(m.wantsMobileSite(tab.currentURL, isPrivate: false), "only private tabs")
        XCTAssertEqual(m.settingsStore.mobileSites, [])
    }
}
