import XCTest
import CryptoKit
import WebKit
@testable import Blanc

@MainActor final class NativeSettingsTests: XCTestCase {
    private func manager(siteDataStore: WKWebsiteDataStore = .nonPersistent()) -> TabsManager {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        addTeardownBlock { try? FileManager.default.removeItem(at: dir) }
        return TabsManager(settingsDirectory: dir, sessionDirectory: dir, siteDataStore: siteDataStore)
    }
    private func cookie(_ name: String) -> HTTPCookie {
        HTTPCookie(properties: [.domain: "example.com", .path: "/", .name: name, .value: "1",
                                .expires: Date().addingTimeInterval(3600)])!
    }
    private func cookieNames(_ store: WKWebsiteDataStore) async -> [String] {
        await store.httpCookieStore.allCookies().map(\.name)
    }
    /// Waits for a web view's document to finish loading: up to 30 s, since a
    /// cold CI simulator can take several seconds to start a page's process.
    private func loaded(_ webView: WKWebView) async throws {
        for _ in 0..<300 {
            if webView.url != nil, !webView.isLoading,
               (try? await webView.evaluateJavaScript("document.readyState")) as? String == "complete" { return }
            try await Task.sleep(for: .milliseconds(100))
        }
        XCTFail("page never finished loading")
    }

    func testInternalSettingsRoutes() {
        XCTAssertEqual(SettingsDestination.resolve(URL(string: "blanc://settings/#group-sync")!), .sync)
        XCTAssertEqual(SettingsDestination.resolve(URL(string: "blanc://settings/#privacy")!), .privacy)
        XCTAssertEqual(SettingsDestination.resolve(URL(string: "blanc://settings/")!), .root)
        XCTAssertNil(SettingsDestination.resolve(URL(string: "https://settings/")!))
        XCTAssertNil(SettingsDestination.resolve(URL(string: "blanc://history/")!))
    }

    /// Settings → Privacy's Clear cookies, cache & site data empties the normal
    /// web store and the private one, as on the computer.
    func testClearSiteDataRemovesCookies() async {
        let store = WKWebsiteDataStore.nonPersistent()
        let manager = manager(siteDataStore: store)
        await store.httpCookieStore.setCookie(cookie("blanc-normal"))
        await manager.privateDataStore.httpCookieStore.setCookie(cookie("blanc-private"))
        await manager.clearSiteData()
        let normal = await cookieNames(store), privateNames = await cookieNames(manager.privateDataStore)
        XCTAssertFalse(normal.contains("blanc-normal"))
        XCTAssertFalse(privateNames.contains("blanc-private"))
    }

    /// The usual case: no private tab has ever opened.
    func testClearSiteDataWithoutPrivateTabs() async {
        let store = WKWebsiteDataStore.nonPersistent()
        let manager = manager(siteDataStore: store)
        await store.httpCookieStore.setCookie(cookie("blanc-normal"))
        await manager.clearSiteData()
        let names = await cookieNames(store)
        XCTAssertFalse(names.contains("blanc-normal"))
    }

    /// Websites lose their storage; Blanc's own pages (Mahjong saves, the Start
    /// Page's hidden sites) keep theirs.
    func testClearSiteDataKeepsBlancPageStorage() async throws {
        let store = WKWebsiteDataStore.nonPersistent()
        let manager = manager(siteDataStore: store)
        let site = WKWebView(frame: .zero, configuration: {
            let configuration = WKWebViewConfiguration()
            configuration.websiteDataStore = store
            return configuration
        }())
        site.loadHTMLString("<p>site</p>", baseURL: URL(string: "https://example.com/")!)
        try await loaded(site)
        _ = try await site.evaluateJavaScript("localStorage.setItem('site-key', '1'); 'ok'")
        manager.createTab(url: URL(string: "blanc://mahjong/")!)
        let blanc = try XCTUnwrap(manager.activeTab).webView
        try await loaded(blanc)
        _ = try await blanc.evaluateJavaScript("localStorage.setItem('blanc-key', '1'); 'ok'")

        await manager.clearSiteData()

        blanc.reload()
        try await loaded(blanc)
        let kept = try await blanc.evaluateJavaScript("String(localStorage.getItem('blanc-key'))") as? String
        XCTAssertEqual(kept, "1")
        site.loadHTMLString("<p>site again</p>", baseURL: URL(string: "https://example.com/")!)
        try await loaded(site)
        let gone = try await site.evaluateJavaScript("String(localStorage.getItem('site-key'))") as? String
        XCTAssertEqual(gone, "null")
    }

    /// Clearing reloads the open web pages so none stays signed in from memory;
    /// quiet tabs (no page yet) and Blanc's own pages are left alone.
    func testClearSiteDataReloadsOpenWebPages() {
        let manager = manager()
        manager.createTab(url: URL(string: "https://quiet.example/")!, quiet: true)
        manager.createTab(url: URL(string: "https://open.example/")!)
        _ = manager.activeTab?.webView
        manager.createTab(url: URL(string: "blanc://mahjong/")!)
        _ = manager.activeTab?.webView
        XCTAssertEqual(manager.pagesToReloadAfterClearing.map(\.currentURL.host), ["open.example"])
    }

    func testPaletteWaitsForDismissalAndPreservesTabs() {
        let manager = manager(), id = manager.activeTabId, count = manager.tabs.count
        manager.isPalettePresented = true
        SlashCommand.available.first { $0.command == "/sync" }!.execute(manager)
        XCTAssertFalse(manager.isPalettePresented)
        XCTAssertNil(manager.settingsDestination)
        XCTAssertEqual(manager.pendingSettingsDestination, .sync)
        manager.presentPendingSettings()
        XCTAssertEqual(manager.settingsDestination, .sync)
        XCTAssertNil(manager.pendingSettingsDestination)
        XCTAssertEqual(manager.activeTabId, id)
        XCTAssertEqual(manager.tabs.count, count)
    }

    func testRestoredWebSettingsTabRemainsCompatible() {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let session = SessionStore(directory: directory)
        session.save(urls: ["blanc://settings/", "blanc://history/"], activeIndex: 0)
        session.flush()
        let restored = TabsManager(settingsDirectory: directory, sessionDirectory: directory)
        XCTAssertEqual(restored.tabs.map(\.currentURL.absoluteString), ["blanc://settings/", "blanc://history/"])
        XCTAssertNil(restored.settingsDestination)
    }

    func testTypedAndCreatedSettingsDoNotReplacePage() {
        let manager = manager(), id = manager.activeTabId, url = manager.activeTab!.currentURL
        manager.activeTab!.addressText = "blanc://settings/"
        manager.submitActiveTabAddress()
        XCTAssertEqual(manager.activeTab!.currentURL, url)
        XCTAssertEqual(manager.activeTab!.addressText, url.absoluteString)
        XCTAssertEqual(manager.createTab(url: URL(string: "blanc://settings/#sync")!), id)
        XCTAssertEqual(manager.tabs.count, 1)
        XCTAssertEqual(manager.settingsDestination, .sync)
    }

    func testSettingsUpdatesAndAppearanceRoundTrip() throws {
        let manager = manager()
        manager.applySettingsPatch(["searchEngine": "kagi", "theme": "dark"])
        XCTAssertEqual(manager.normalizer.searchURL(for: "test").host, "kagi.com")
        XCTAssertEqual(manager.settingsStore.theme, .dark)
        let clock = try manager.startAppearance.writeClock(["newtabClockFont": "flex", "newtabClockHeight": 280])
        XCTAssertEqual(clock["newtabClockHeight"] as? Int, 280)
        XCTAssertEqual(manager.startAppearance.values["newtabClockFont"] as? String, "flex")
        manager.setAdblockExceptions(["https://WWW.Example.com/path", "example.com"])
        XCTAssertEqual(manager.settingsStore.adblockExceptions, ["example.com"])
        manager.settingsStore.flush()
    }

    /// The Start Page's choices live in its Customize, as on Android: Settings'
    /// Start Page row (and blanc://settings#start-page) opens it on a Start Page.
    func testStartPageSettingsOpenCustomize() {
        let manager = manager()
        manager.activeTab!.currentURL = URL(string: "https://example.com/")!
        let count = manager.tabs.count
        // The row is in the open Settings, which closes.
        manager.showSettings()
        XCTAssertEqual(manager.settingsDestination, .root)
        manager.showSettings(.startPage)
        XCTAssertNil(manager.settingsDestination)
        XCTAssertEqual(manager.tabs.count, count + 1)
        XCTAssertEqual(manager.activeTab?.currentURL.absoluteString, "blanc://newtab/#customize")
        // On a Start Page, that page opens it; no new tab.
        manager.customizeStartPage()
        XCTAssertEqual(manager.tabs.count, count + 1)
        // Never on a private Start Page: a wallpaper chosen there would be forgotten.
        manager.createTab(isPrivate: true)
        manager.customizeStartPage()
        XCTAssertEqual(manager.activeTab?.isPrivate, false)
        XCTAssertEqual(manager.activeTab?.currentURL.absoluteString, "blanc://newtab/#customize")
    }

    func testSyncStatusMapping() {
        let status = SettingsSyncStatus(.object([
            ("enabled", .bool(true)), ("handle", .string("Test")), ("syncTabs", .bool(true)),
            ("lastSyncedAt", .number(1000)), ("lastError", .string("Offline")), ("deviceName", .string("Phone"))
        ]))
        XCTAssertTrue(status.enabled)
        XCTAssertTrue(status.sharesTabs)
        XCTAssertEqual(status.handle, "Test")
        XCTAssertEqual(status.lastSynced, Date(timeIntervalSince1970: 1))
        XCTAssertEqual(status.error, "Offline")
        XCTAssertEqual(status.deviceName, "Phone")
    }

    /// Turning the form off under a field with the keyboard up froze the app.
    func testRunningASyncActionPutsTheKeyboardAwayFirst() async throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene), before = scene.keyWindow
        let root = UIViewController(), field = UITextField(frame: CGRect(x: 0, y: 100, width: 200, height: 40))
        root.view.addSubview(field); window.rootViewController = root; window.makeKeyAndVisible()
        defer { window.isHidden = true; before?.makeKey() }
        XCTAssertTrue(field.becomeFirstResponder())
        var editing: Bool?
        await SyncSettingsModel().run { editing = field.isFirstResponder; return .object([("ok", .bool(true))]) }
        XCTAssertEqual(editing, false)
    }

    func testSyncSuccessClearsSecretsAndFailureKeepsRetryInput() async {
        let model = SyncSettingsModel()
        model.code = "K7MR-4PX2"
        XCTAssertTrue(model.canJoin)
        await model.run { .object([("ok", .bool(false)), ("message", .string("Offline"))]) }
        XCTAssertEqual(model.error, "Offline")
        XCTAssertFalse(model.busy)
        XCTAssertEqual(model.code, "K7MR-4PX2")
        XCTAssertTrue(model.canJoin, "Connect stays on for another try")
        await model.run { .object([("ok", .bool(true))]) }
        XCTAssertNil(model.error)
        XCTAssertEqual(model.code, "")
        XCTAssertNotNil(model.notice)
    }

    func testSyncRejectsConcurrentActionAndDismissalDropsLateReply() async {
        let model = SyncSettingsModel()
        var continuation: CheckedContinuation<JSONValue, Never>?
        let task = Task { await model.run { await withCheckedContinuation { continuation = $0 } } }
        while continuation == nil { await Task.yield() }
        var duplicateRan = false
        await model.run { duplicateRan = true; return .null }
        XCTAssertFalse(duplicateRan)
        model.code = "secret"
        model.dismiss()
        continuation?.resume(returning: .object([("ok", .bool(false)), ("message", .string("Late"))]))
        await task.value
        XCTAssertEqual(model.code, "")
        XCTAssertNil(model.error)
        XCTAssertFalse(model.busy)
    }

    func testSettingsUITestServiceMatchesDesktopPairingVector() async throws {
        let vector = try XCTUnwrap(try SyncVectors.section("pairing").first)
        let expected = try XCTUnwrap(vector["expected"])
        XCTAssertEqual(SettingsUITestFixture.pairId, expected["pairId"]?.text)
        let wrapHex = SettingsUITestFixture.wrapKey.withUnsafeBytes { bytes in
            bytes.map { String(format: "%02x", $0) }.joined()
        }
        XCTAssertEqual(wrapHex, expected["wrapKey"]?.text)
        let transport = SettingsUITestTransport()
        let client = SyncWorkerClient(transport: transport)
        let envelope = try await client.takePair(SettingsUITestFixture.pairId)
        let payload = try SyncPairing.unwrap(envelope, wrapKey: SettingsUITestFixture.wrapKey)
        XCTAssertEqual(payload, SettingsUITestFixture.payload)
        let expectedPayload = try JSONDecoder().decode(PairPayload.self,
            from: Data(try XCTUnwrap(vector["input"]?["payload"]).serialized.utf8))
        XCTAssertEqual(payload, expectedPayload)
        let account = try XCTUnwrap(try SyncVectors.section("deriveKeys").first?["expected"])
        XCTAssertEqual(payload.accountId, account["accountId"]?.text)
        let contentHex = SettingsUITestFixture.keys.contentKey.withUnsafeBytes { bytes in
            bytes.map { String(format: "%02x", $0) }.joined()
        }
        XCTAssertEqual(contentHex, account["contentKey"]?.text)
        let response = try await client.get(payload.accountId, .settings)
        let settings = try XCTUnwrap(response)
        XCTAssertEqual(try JSONValue(data: SyncCrypto.open(settings.blob, key: SettingsUITestFixture.keys.contentKey))["values"], .object([]))
        let unknown = try await transport.send(method: "GET", path: "v1/pair/" + String(repeating: "0", count: 64), body: nil)
        XCTAssertEqual(unknown.status, 404)
    }

    func testAllowedSiteInputValidation() {
        XCTAssertEqual(SettingsSiteInput.normalize(" https://www.example.com:443/path "), "example.com")
        XCTAssertEqual(SettingsSiteInput.normalize("localhost:8080"), "localhost")
        XCTAssertNil(SettingsSiteInput.normalize("ftp://example.com"))
        XCTAssertNil(SettingsSiteInput.normalize("bad host"))
        XCTAssertNil(SettingsSiteInput.normalize(""))
    }

    /// Every label Settings draws, in every language Blanc offers. A key a
    /// language lacks falls back to English, so this reads the language's own
    /// messages.
    func testAllNativeLabelsHaveTranslations() throws {
        func catalog(_ locale: String) throws -> [String: String] {
            let url = try XCTUnwrap(Bundle.main.url(forResource: "strings.\(locale)", withExtension: "js", subdirectory: "pages"), locale)
            return SyncCopy.catalog(try String(contentsOf: url, encoding: .utf8)).own
        }
        let english = try catalog("en")
        XCTAssertEqual(english[try XCTUnwrap(SettingsCopy.aliases["syncOffTitle"])], "Set up Sync")
        let native = english.keys.filter { $0.hasPrefix("ios.settings.") }
        XCTAssertGreaterThan(native.count, 40)
        let keys = Set(native).union(SettingsCopy.aliases.values)
        for key in keys { XCTAssertNotNil(english[key], "en: \(key)") }
        let titles = ["de": "Einstellungen", "es": "Configuración", "fr": "Réglages", "it": "Impostazioni", "pt-BR": "Configurações"]
        for (locale, title) in titles {
            XCTAssertEqual(BlancPageResolver.resolvedLocale(preferred: [locale]), locale)
            let messages = try catalog(locale)
            XCTAssertEqual(messages["footer.settings"], title)
            for key in keys { XCTAssertFalse((messages[key] ?? "").isEmpty, "\(locale): \(key)") }
        }
        XCTAssertFalse(SettingsCopy.searchEngines.contains(.custom))
    }
}
