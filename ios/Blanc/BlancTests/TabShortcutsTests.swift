import WebKit
import XCTest
@testable import Blanc

/// Hardware-keyboard shortcuts (D7): ⌘1–9, next and previous tab, and zoom.
final class TabShortcutsTests: XCTestCase {
    private func item(_ id: String, _ group: String? = nil, pinned: Bool = false) -> TabSections.Item {
        TabSections.Item(id: id, groupId: group, pinned: pinned)
    }

    func testWithoutGroupsNumbersAreTabsAndNineIsTheLast() {
        let items = ["a", "b", "c"].map { item($0) }
        XCTAssertEqual(TabShortcuts.target(number: 1, items: items, splits: []), .tab("a"))
        XCTAssertEqual(TabShortcuts.target(number: 3, items: items, splits: []), .tab("c"))
        XCTAssertNil(TabShortcuts.target(number: 4, items: items, splits: []))
        XCTAssertEqual(TabShortcuts.target(number: 9, items: items, splits: []), .tab("c"))
        XCTAssertNil(TabShortcuts.target(number: 0, items: items, splits: []))
    }

    func testASplitCountsOnce() {
        let items = ["a", "b", "c"].map { item($0) }
        XCTAssertEqual(TabShortcuts.target(number: 2, items: items, splits: [["a", "b"]]), .tab("c"))
    }

    func testWithGroupsNumbersAreClustersPinsFirst() {
        let items = [item("p", pinned: true), item("g1", "G"), item("g2", "G"), item("u1"), item("u2")]
        XCTAssertEqual(TabShortcuts.target(number: 1, items: items, splits: []), .tab("p"))
        XCTAssertEqual(TabShortcuts.target(number: 2, items: items, splits: []), .group("G"))
        XCTAssertEqual(TabShortcuts.target(number: 3, items: items, splits: []), .tab("u1"))
        XCTAssertNil(TabShortcuts.target(number: 4, items: items, splits: []))
    }

    func testZoomSteps() {
        XCTAssertEqual(TabShortcuts.zoom(from: 1, step: 1), 1.1)
        XCTAssertEqual(TabShortcuts.zoom(from: 1, step: -1), 0.9)
        XCTAssertEqual(TabShortcuts.zoom(from: 3, step: 1), 3)
        XCTAssertEqual(TabShortcuts.zoom(from: 0.5, step: -1), 0.5)
        XCTAssertEqual(TabShortcuts.zoom(from: 1.3, step: -1), 1.25)
        XCTAssertEqual(TabShortcuts.zoom(from: 2.5, step: 0), 1)
    }
}

@MainActor final class KeyboardShortcutManagerTests: XCTestCase {
    private func manager() -> TabsManager {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("Shortcuts-\(UUID().uuidString)")
        let m = TabsManager(settingsDirectory: dir, sessionDirectory: dir)
        let first = m.tabs[0].id
        for url in ["https://a.test/", "https://b.test/", "https://c.test/"] { m.createTab(url: URL(string: url)!, quiet: true) }
        m.closeTab(first); m.expireUndo()
        m.setActive(m.tabs[0].id)
        return m
    }

    func testZoomFollowsThePageAndResetsOnlyWhenAsked() throws {
        let m = manager()
        let first = try XCTUnwrap(m.activeTab)
        m.showPageZoom()
        XCTAssertEqual(m.pageZoom, 1)
        m.zoomActive(step: 1)
        m.zoomActive(step: 1)
        XCTAssertEqual(m.pageZoom, 1.25)
        m.cycleTab(by: 1)
        XCTAssertNil(m.pageZoom)
        m.showPageZoom()
        XCTAssertEqual(m.pageZoom, 1)
        m.setActive(first.id)
        m.showPageZoom()
        XCTAssertEqual(m.pageZoom, 1.25)
        m.zoomActive(step: 0)
        XCTAssertEqual(first.webView.pageZoom, 1)
        m.openPalette()
        XCTAssertNil(m.pageZoom)
    }

    func testNextAndPreviousTabWrap() {
        let m = manager()
        m.cycleTab(by: -1)
        XCTAssertEqual(m.activeTab?.currentURL.host, "c.test")
        m.cycleTab(by: 1)
        XCTAssertEqual(m.activeTab?.currentURL.host, "a.test")
    }

    func testCommandNumberShowsAGroupUnfolded() throws {
        let m = manager()
        let group = try m.createGroup(named: "G", with: m.tabs[1].id)
        m.setGroupCollapsed(group, true)
        m.selectTab(number: 2)
        XCTAssertEqual(m.activeTab?.groupId, group)
        XCTAssertEqual(m.groups.first?.collapsed, false)
    }
}

/// The keys themselves (`BrowserCommand`): which one does what. The iPad's
/// screen tests press ⌘T, ⌘Y and ⌘N, and the iPhone's ⌘L, to show that a real
/// keyboard reaches this table.
@MainActor final class BrowserCommandTests: XCTestCase {
    private func manager() -> TabsManager {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("Commands-\(UUID().uuidString)")
        addTeardownBlock { try? FileManager.default.removeItem(at: dir) }
        let m = TabsManager(settingsDirectory: dir, sessionDirectory: dir)
        let first = m.tabs[0].id
        for url in ["https://a.test/", "https://b.test/", "https://c.test/"] { m.createTab(url: URL(string: url)!, quiet: true) }
        m.closeTab(first); m.expireUndo()
        m.setActive(m.tabs[0].id)
        return m
    }
    /// The command a key press finds, run as the menu runs it.
    private func press(_ key: String, shift: Bool = false, option: Bool = false, in m: TabsManager,
                       file: StaticString = #filePath, line: UInt = #line) {
        let found = BrowserCommand.all.filter { $0.shortcut.pageKey == key && $0.shortcut.shift == shift && $0.shortcut.option == option }
        XCTAssertEqual(found.count, 1, "one command for the key", file: file, line: line)
        found.first?.run(m)
    }
    private func hosts(_ m: TabsManager) -> [String] { m.tabs.map { $0.currentURL.host ?? "" } }

    func testNewCloseAndReopenTabs() {
        let m = manager()
        press("t", in: m)
        XCTAssertEqual(m.tabs.count, 4)
        XCTAssertEqual(m.activeTab?.currentURL, TabsManager.newTabURL)
        press("w", in: m)
        XCTAssertEqual(hosts(m), ["a.test", "b.test", "c.test"])
        press("1", in: m)
        press("w", in: m)
        XCTAssertEqual(hosts(m), ["b.test", "c.test"], "it closes the current tab")
        press("t", shift: true, in: m)
        XCTAssertEqual(hosts(m).sorted(), ["a.test", "b.test", "c.test"], "it brings back the last one closed")
        press("n", shift: true, in: m)
        XCTAssertEqual(m.activeTab?.isPrivate, true)
    }

    func testNumbersAndBracketsSwitchTabs() {
        let m = manager()
        for (number, host) in [("2", "b.test"), ("3", "c.test"), ("1", "a.test"), ("9", "c.test")] {
            press(number, in: m)
            XCTAssertEqual(m.activeTab?.currentURL.host, host, number)
        }
        press("]", shift: true, in: m)
        XCTAssertEqual(m.activeTab?.currentURL.host, "a.test", "next wraps to the first")
        press("[", shift: true, in: m)
        XCTAssertEqual(m.activeTab?.currentURL.host, "c.test", "previous wraps to the last")
    }

    func testTheOtherKeysOpenWhatTheyName() {
        let m = manager()
        press("l", in: m)
        XCTAssertTrue(m.isPalettePresented)
        m.isPalettePresented = false
        press(",", in: m)
        XCTAssertEqual(m.settingsDestination, .root)
        press("y", in: m)
        XCTAssertEqual(m.activeTab?.currentURL.absoluteString, "blanc://history/")
        press("b", option: true, in: m)
        XCTAssertEqual(m.activeTab?.currentURL.absoluteString, "blanc://bookmarks/")
    }

    /// Two commands on one key would leave one of them unreachable.
    func testNoTwoCommandsShareAKey() {
        let shortcuts = BrowserCommand.all.map(\.shortcut)
        XCTAssertEqual(shortcuts.count, 31)
        XCTAssertEqual(Set(shortcuts).count, shortcuts.count)
        XCTAssertEqual(Set(BrowserCommand.all.map(\.title)).count, shortcuts.count, "each has its own name")
    }

    /// Blanc keeps these however a page uses them, as desktop does.
    func testOnlyTabAndSearchKeysSkipThePage() {
        let kept = BrowserCommand.all.filter { !$0.pageFirst }
        XCTAssertEqual(kept, [.newTab, .newWindow, .newPrivateTab, .search, .closeTab, .reopenClosedTab])
    }

    func testCommandsWithNothingToActOnAreOff() {
        let m = manager()
        for command in [BrowserCommand.back, .forward, .focusNextPane, .focusPreviousPane] {
            XCTAssertFalse(command.isEnabled(m), command.title)
        }
        for command in [BrowserCommand.closeTab, .reload, .findInPage, .newTab, .addFavorite] {
            XCTAssertTrue(command.isEnabled(m), command.title)
        }
        XCTAssertFalse(BrowserCommand.closeTab.isEnabled(nil))
    }
}
