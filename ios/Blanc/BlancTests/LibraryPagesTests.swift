import XCTest
import WebKit
@testable import Blanc

@MainActor
final class LibraryPagesTests: XCTestCase {
    /// Exercise the shipping HTML, scheme handler, WebKit and native bridge.
    /// All search, rename and removal checks use disposable local stores.
    func testMobileLibrary() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let entries = [
            ("Design", "Brand guidelines", "studio"), ("Design", "Type specimens", "foundry"),
            ("Design", "Color studies", "palette"), ("Travel", "A weekend in Kyoto", "journal"),
            ("Travel", "Japan by rail", "transit"), ("Travel", "City guide", "maps"),
            (nil, "Daily mix", "radio"),
        ] as [(String?, String, String)]
        // Seed a second day of visits and recent icon misses so nothing in
        // this fixture needs to load a website, even when Sync refreshes it.
        let today = Calendar.current.startOfDay(for: Date())
        let yesterday = try XCTUnwrap(Calendar.current.date(byAdding: .day, value: -1, to: today))
        let visits = entries.reversed().enumerated().map { index, item in
            let day = index < 3 ? today : yesterday
            let offset = index < 3 ? 30600 - index * 780 : 64200 - index * 1200
            return HistoryEntry(url: "https://\(item.2).example/", title: item.1,
                                visitedAt: Int64(day.addingTimeInterval(Double(offset)).timeIntervalSince1970 * 1000))
        }
        try JSONEncoder().encode(["entries": visits]).write(to: directory.appendingPathComponent("history.json"))
        let icons = Dictionary(uniqueKeysWithValues: entries.map {
            ("\($0.2).example", ["icon": "", "at": Date().timeIntervalSince1970] as [String: Any])
        })
        try JSONSerialization.data(withJSONObject: icons).write(to: directory.appendingPathComponent("site-icons.json"))
        let services = BrowserServices(settingsDirectory: directory, sessionDirectory: directory, siteDataStore: .nonPersistent())
        services.applySettingsPatch(["visualTheme": "champagne"])
        let manager = TabsManager(services: services)
        let web = try XCTUnwrap(manager.activeTab?.webView)
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        let wide = scene.traitCollection.userInterfaceIdiom == .pad
        window.frame = CGRect(x: 0, y: 0, width: wide ? 820 : 390, height: wide ? 1080 : 780)
        let controller = UIViewController()
        controller.view = web
        window.rootViewController = controller
        window.makeKeyAndVisible()
        defer { window.isHidden = true }
        web.frame = window.bounds
        web.scrollView.contentInsetAdjustmentBehavior = .never
        if #available(iOS 26.0, *) {
            web.scrollView.topEdgeEffect.isHidden = true
        }
        for (index, item) in entries.enumerated() {
            let id = UUID().uuidString.lowercased()
            let url = "https://\(item.2).example/"
            let time = Date().timeIntervalSince1970 * 1000 + Double(index)
            services.syncEngine.editFavorites { store in
                let next = SyncedFavorites.toggle(store, url: url, title: item.1, favicon: nil,
                                                  now: time, makeId: { id }).store
                return SyncedFavorites.setFolder(next, id: id, folder: item.0, now: time)
            }
        }

        func expect(_ expression: String, line: UInt = #line) async throws {
            for _ in 0..<80 {
                if (try? await web.evaluateJavaScript(expression) as? Bool) == true { return }
                try await Task.sleep(for: .milliseconds(100))
            }
            let content = try? await web.evaluateJavaScript("document.body.innerText.slice(0,250)")
            XCTFail("\(expression) on \(String(describing: web.url)) — \(String(describing: content))", line: line)
        }
        func search(_ query: String) async throws {
            _ = try await web.evaluateJavaScript("""
                document.getElementById('search').value = '\(query)';
                document.getElementById('search').dispatchEvent(new Event('input')); true
                """)
        }
        func open(_ host: String) async throws {
            web.load(URLRequest(url: try XCTUnwrap(URL(string: "blanc://\(host)/"))))
            try await expect("""
                location.host === '\(host)' && document.readyState === 'complete' &&
                document.querySelector('input[type=search]') !== null &&
                document.querySelectorAll('#list .row').length === 7
                """)
            try await expect("""
                document.documentElement.scrollWidth <= innerWidth &&
                [...document.querySelectorAll('.actions > button, .folder-actions > button')].every(b => {
                  const r = b.getBoundingClientRect();
                  return r.width >= 44 && r.height >= 44 && r.right <= innerWidth;
                })
                """)
            _ = try await web.callAsyncJavaScript("""
                await document.fonts.ready;
                await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
                return true;
                """, arguments: [:], in: nil, contentWorld: .page)
            let shot = try await web.takeSnapshot(configuration: nil)
            let attachment = XCTAttachment(image: shot)
            attachment.name = host
            attachment.lifetime = .keepAlways
            add(attachment)
        }

        try await open("bookmarks")
        try await expect("document.querySelectorAll('.folder-count').length === 2")
        try await expect("""
            [...document.querySelectorAll('.folder-header button')].every(b => b.title.length > 0)
            """)
        try await search("DESIGN")
        try await expect("document.querySelectorAll('.row:not([hidden])').length === 3")
        _ = try await web.evaluateJavaScript("document.querySelector('.row:not([hidden]) .folder-chip').click(); true")
        try await expect("!!document.querySelector('.folder-picker:popover-open .picker-item')")
        _ = try await web.evaluateJavaScript("document.body.click(); true")
        try await search("transit.example")
        try await expect("document.querySelectorAll('.row:not([hidden])').length === 1")
        _ = try await web.evaluateJavaScript("document.querySelector('.row:not([hidden]) .danger').click(); true")
        try await expect("document.querySelectorAll('.row').length === 6 && !document.querySelector('#list + .empty').hidden")
        try await search("")
        try await expect("document.querySelectorAll('.row:not([hidden])').length === 6")

        try await open("history")
        try await expect("document.querySelectorAll('.day-heading').length === 2")
        try await expect("""
            [...document.querySelectorAll('.row')].every(row => {
              const title = row.querySelector('.title').getBoundingClientRect();
              const remove = row.querySelector('.danger').getBoundingClientRect();
              return title.width > 48 && title.right <= remove.left;
            })
            """)
        try await search("Kyoto")
        try await expect("document.querySelectorAll('.row').length === 1")
        _ = try await web.evaluateJavaScript("document.querySelector('.row .danger').click(); true")
        try await expect("!!document.querySelector('#list .empty')")
        XCTAssertEqual(services.historyStore.entries.count, 6)
        try await search("")
        try await expect("document.querySelectorAll('.row').length === 6")
    }
}
