import XCTest
import WebKit
@testable import Blanc

/// Web links open in a new tab. The Glance event also waits for onboarding.
final class IncomingLinksTests: XCTestCase {
    private let wrapper = URL(string: "https://www.elfster.invalid/v1/links/click/?url=https%3A%2F%2Fwww.amazon.invalid%2Fdp%2FEXAMPLE123")!
    private let product = URL(string: "https://www.amazon.invalid/gp/product/EXAMPLE123?tag=test&item=1%2F2#size")!

    private let glanceIntro = URL(string: "blanc-events://glance")!

    func testOnlyTheRegisteredEventDestinationIsAccepted() throws {
        let types = try XCTUnwrap(Bundle.main.object(forInfoDictionaryKey: "CFBundleURLTypes") as? [[String: Any]])
        XCTAssertTrue(types.contains { ($0["CFBundleURLSchemes"] as? [String]) == ["blanc-events"] })
        XCTAssertTrue(IncomingLinks.accepts(glanceIntro))
        XCTAssertTrue(IncomingLinks.accepts(URL(string: "BLANC-EVENTS://GLANCE")!))
        var links = IncomingLinks()
        for invalid in ["blanc://glance/", "blanc-events://other", "blanc-events://attacker@glance",
                        "blanc-events://glance/path", "blanc-events://glance:80",
                        "blanc-events://glance?url=https://example.org", "blanc-events://glance#other"] {
            links.receive(try XCTUnwrap(URL(string: invalid)), into: nil)
        }
        XCTAssertTrue(links.pending.isEmpty)
    }

    @MainActor func testGlanceIntroWaitsForWindowAndWelcomeThenReusesLiveTab() throws {
        var links = IncomingLinks()
        links.receive(glanceIntro, into: nil)
        XCTAssertEqual(links.pending, [glanceIntro])
        let m = makeManager()
        m.walkthrough = .replay(paired: false, isDefaultBrowser: false)
        let initial = m.tabs.count
        let current = m.activeTabId
        links.flush(into: m)
        XCTAssertTrue(links.pending.isEmpty)
        XCTAssertNotNil(m.walkthrough.current)
        XCTAssertEqual(m.tabs.count, initial)
        XCTAssertNil(m.glanceTab)
        m.closeWalkthrough(usagePingShown: false, searchSuggestionsShown: false)
        let intro = try XCTUnwrap(m.glanceTab)
        XCTAssertEqual(intro.currentURL.absoluteString, "blanc://glance/")
        XCTAssertFalse(intro.isQuiet)
        XCTAssertEqual(m.activeTabId, current)
        links.receive(glanceIntro, into: m)
        XCTAssertTrue(m.glanceTab === intro)
        m.closeGlance()
        links.receive(glanceIntro, into: m)
        XCTAssertTrue(m.glanceTab === intro)
        m.openGlanceAsTab()
        m.showInGlance(try XCTUnwrap(current))
        XCTAssertEqual(m.glanceTabId, current)
        links.receive(glanceIntro, into: m)
        XCTAssertTrue(m.activeTab === intro)
        XCTAssertNil(m.glanceTab)
        XCTAssertEqual(m.tabs.count, initial + 1)
    }

    @MainActor func testNewWebLinkDuringWelcomeSupersedesEvent() {
        let m = makeManager()
        m.walkthrough = .replay(paired: false, isDefaultBrowser: false)
        var links = IncomingLinks()
        links.receive(glanceIntro, into: m)
        links.receive(product, into: m)
        m.closeWalkthrough(usagePingShown: false, searchSuggestionsShown: false)
        XCTAssertNil(m.glanceTab)
        XCTAssertEqual(m.activeTab?.currentURL, product)
    }

    @MainActor func testGlanceIntroRespectsPrivateTabsAndPreservesExistingSplit() throws {
        let m = makeManager()
        m.walkthrough = WalkthroughFlow(paired: true, completedVersion: .max, isDefaultBrowser: true)
        let original = try XCTUnwrap(m.activeTabId)
        m.openGlanceIntro()
        let ordinary = try XCTUnwrap(m.glanceTabId)
        m.closeGlance()
        let privateID = m.createTab(isPrivate: true)
        m.openGlanceIntro()
        XCTAssertEqual(m.activeTabId, privateID)
        XCTAssertEqual(m.glanceTab?.isPrivate, true)
        XCTAssertNotEqual(m.glanceTabId, ordinary)
        m.setActive(original)
        let other = m.createTab(quiet: true)
        m.makeSplit(original, with: other)
        XCTAssertNotNil(m.activeSplit)
        m.openGlanceIntro()
        XCTAssertNil(m.activeSplit)
        XCTAssertNotNil(m.split(for: original))
        XCTAssertEqual(m.glanceTabId, ordinary)
        XCTAssertEqual(m.activeTab?.isPrivate, false)
    }

    @MainActor func testIncomingRedirectHandsOffTheProductAndRemovesOnlyTheEmptyTab() throws {
        let manager = makeManager()
        let previous = manager.activeTabId
        manager.createTab(quiet: true)
        let before = manager.tabs.map(\.id)
        var links = IncomingLinks()
        links.receive(wrapper, into: nil)
        links.flush(into: manager)
        let delegate = try XCTUnwrap(manager.activeTab?.navigationDelegate)
        var offered: [URL] = []
        var complete: ((Bool) -> Void)?
        manager.openUniversalLink = { url, answer in offered.append(url); complete = answer }
        var decisions: [WKNavigationActionPolicy] = []
        for url in [wrapper, URL(string: "http://amazon.invalid/gp/product/EXAMPLE123")!, product] {
            delegate.decideIncomingRedirect(URLRequest(url: url), type: .other) { decisions.append($0) }
        }
        XCTAssertEqual(offered, [product])
        XCTAssertEqual(decisions, [.allow, .allow], "WebKit waits for iOS on the product link")
        try XCTUnwrap(complete)(true)
        XCTAssertEqual(decisions, [.allow, .allow, .cancel])
        XCTAssertEqual(manager.tabs.map(\.id), before)
        XCTAssertEqual(manager.activeTabId, previous)
        XCTAssertNil(manager.lastClosed)
    }

    @MainActor func testAppCanAcceptProductAfterDecliningAnotherPathOnTheSameHost() throws {
        let manager = makeManager()
        let previous = manager.activeTabId
        manager.openIncomingLink(wrapper)
        let delegate = try XCTUnwrap(manager.activeTab?.navigationDelegate)
        let interstitial = URL(string: "https://www.amazon.invalid/redirect")!
        manager.openUniversalLink = { [product] url, answer in answer(url == product) }
        var decisions: [WKNavigationActionPolicy] = []
        for url in [interstitial, product] {
            delegate.decideIncomingRedirect(URLRequest(url: url), type: .other) { decisions.append($0) }
        }
        XCTAssertEqual(decisions, [.allow, .cancel])
        XCTAssertEqual(manager.activeTabId, previous)
    }

    @MainActor func testSuccessfulHandoffPreservesATabSelectedWhileWaiting() throws {
        let manager = makeManager()
        manager.openIncomingLink(wrapper)
        let tab = try XCTUnwrap(manager.activeTab)
        var complete: ((Bool) -> Void)?
        manager.openUniversalLink = { _, answer in complete = answer }
        tab.navigationDelegate.decideIncomingRedirect(URLRequest(url: product), type: .other) {
            XCTAssertEqual($0, .cancel)
        }
        let selected = manager.createTab()
        try XCTUnwrap(complete)(true)
        XCTAssertEqual(manager.activeTabId, selected)
        XCTAssertFalse(manager.tabs.contains { $0 === tab })
    }

    @MainActor func testNoAssociatedAppContinuesTheOriginalNavigation() throws {
        let manager = makeManager()
        manager.openIncomingLink(wrapper)
        let tab = try XCTUnwrap(manager.activeTab)
        var offered: [URL] = []
        manager.openUniversalLink = { url, answer in offered.append(url); answer(false) }
        var decisions: [WKNavigationActionPolicy] = []
        for url in [product, product, URL(string: "https://shop.invalid/item")!] {
            tab.navigationDelegate.decideIncomingRedirect(URLRequest(url: url), type: .other) { decisions.append($0) }
        }
        XCTAssertEqual(offered.compactMap(\.host), ["www.amazon.invalid", "shop.invalid"])
        XCTAssertEqual(decisions, [.allow, .allow, .allow])
        XCTAssertTrue(manager.activeTab === tab)
    }

    @MainActor func testExplicitShareAndLaterNavigationsStayInBlanc() throws {
        let manager = makeManager()
        manager.openUniversalLink = { _, answer in XCTFail("Unexpected app handoff"); answer(false) }
        var links = IncomingLinks()
        links.receive(try XCTUnwrap(SharedLink.shareURL(items: [wrapper], texts: [])), into: nil)
        func staysInBlanc(_ tab: TabModel) {
            tab.navigationDelegate.decideIncomingRedirect(URLRequest(url: product), type: .other) {
                XCTAssertEqual($0, .allow)
            }
        }
        links.flush(into: manager)
        staysInBlanc(try XCTUnwrap(manager.activeTab))
        links.receive(wrapper, into: manager)
        let loaded = try XCTUnwrap(manager.activeTab)
        loaded.navigationDelegate.committed(nil, url: wrapper, title: "")
        staysInBlanc(loaded)
        links.receive(wrapper, into: manager)
        let background = try XCTUnwrap(manager.activeTab)
        manager.createTab()
        staysInBlanc(background)
        staysInBlanc(try XCTUnwrap(manager.activeTab))
    }

    @MainActor func testRedirectCannotRemoveAReplacementNavigation() throws {
        let manager = makeManager()
        manager.openIncomingLink(wrapper)
        let tab = try XCTUnwrap(manager.activeTab)
        var complete: ((Bool) -> Void)?
        manager.openUniversalLink = { _, answer in complete = answer }
        tab.navigationDelegate.decideIncomingRedirect(URLRequest(url: product), type: .other) {
            XCTAssertEqual($0, .cancel)
        }
        tab.navigationDelegate.load(URL(string: "https://another.invalid/")!, in: tab.webView)
        try XCTUnwrap(complete)(true)
        XCTAssertTrue(manager.activeTab === tab)
    }

    @MainActor func testOnlyWebRedirectsCanOpenAnApp() throws {
        let manager = makeManager()
        manager.openUniversalLink = { _, answer in XCTFail("Unexpected app handoff"); answer(false) }
        manager.openIncomingLink(wrapper)
        let delegate = try XCTUnwrap(manager.activeTab?.navigationDelegate)
        for address in ["example://item", "https://www.elfster.invalid/next", "https://user@shop.test/",
                        "https://shop.test:8443/", "http://shop.test/"] {
            let request = URLRequest(url: try XCTUnwrap(URL(string: address)))
            delegate.decideIncomingRedirect(request, type: .other) { XCTAssertEqual($0, .allow) }
        }
        var post = URLRequest(url: product)
        post.httpMethod = "POST"
        delegate.decideIncomingRedirect(post, type: .other) { XCTAssertEqual($0, .allow) }
        delegate.decideIncomingRedirect(URLRequest(url: product), type: .other) { XCTAssertEqual($0, .allow) }
    }

    private func makeManager() -> TabsManager {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("IncomingLinksTests-\(UUID().uuidString)")
        return TabsManager(settingsDirectory: dir, sessionDirectory: dir)
    }

    /// The desktop's pairing QR scanned with the Camera app (design
    /// 2026-10-28 §7.3): never loaded, never a tab; Blanc asks first.
    @MainActor func testPairLinkNeverOpensATabAndWaitsToBeAsked() {
        let m = makeManager()
        let before = m.tabs.count
        var links = IncomingLinks()
        links.receive(URL(string: "https://blanc.day/pair#K7MR-4PX2")!, into: m)
        XCTAssertEqual(m.tabs.count, before)
        XCTAssertTrue(links.pending.isEmpty)
        XCTAssertEqual(links.takePairCode(), "K7MR4PX2")
        XCTAssertNil(links.takePairCode(), "asked once")
        links.receive(URL(string: "https://blanc.day/pair#K7MR4PX2")!, into: nil)
        XCTAssertTrue(links.pending.isEmpty, "a pair link doesn't wait for the manager either")
        links.receive(URL(string: "https://blanc.day/pair")!, into: m)
        XCTAssertEqual(m.tabs.count, before + 1, "the page without a code is an ordinary link")
    }

    @MainActor func testLinkBeforeTheManagerWaitsThenOpens() {
        var links = IncomingLinks()
        let first = URL(string: "https://example.com/a")!, second = URL(string: "http://example.org/b")!
        links.receive(first, into: nil)
        links.receive(second, into: nil)
        XCTAssertEqual(links.pending, [first, second])

        let m = makeManager()
        let before = m.tabs.count
        links.flush(into: m)
        XCTAssertTrue(links.pending.isEmpty)
        XCTAssertEqual(m.tabs.count, before + 2)
        XCTAssertEqual(m.tabs.suffix(2).map(\.currentURL), [first, second], "in arrival order")
        XCTAssertEqual(m.activeTab?.currentURL, second, "the last link is current")
        XCTAssertEqual(m.incomingLinkCount, 2)

        links.flush(into: m)
        XCTAssertEqual(m.tabs.count, before + 2, "a flush opens each link once")
    }

    @MainActor func testLinkOpensInANewOrdinaryTabEvenFromAPrivateOne() {
        let m = makeManager()
        m.createTab(isPrivate: true)
        m.isPalettePresented = true
        var links = IncomingLinks()
        let url = URL(string: "https://example.com/")!
        links.receive(url, into: m)
        XCTAssertTrue(links.pending.isEmpty, "with a manager, nothing waits")
        XCTAssertEqual(m.activeTab?.currentURL, url)
        XCTAssertEqual(m.activeTab?.isPrivate, false)
        XCTAssertFalse(m.isPalettePresented, "the page shows, not the palette")
    }

    @MainActor func testOtherSchemesAreIgnored() {
        let m = makeManager()
        let before = m.tabs.count
        var links = IncomingLinks()
        for text in ["blanc://settings/", "mailto:a@example.com", "file:///etc/hosts", "javascript:alert(1)", "https:"] {
            links.receive(URL(string: text)!, into: nil)
            links.receive(URL(string: text)!, into: m)
        }
        XCTAssertTrue(links.pending.isEmpty)
        XCTAssertEqual(m.tabs.count, before)
        XCTAssertTrue(IncomingLinks.accepts(URL(string: "HTTPS://Example.com/")!), "the scheme is matched without regard to case")
    }
}
