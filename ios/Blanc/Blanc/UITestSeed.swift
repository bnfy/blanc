import Foundation

#if DEBUG
/// UI tests only (never in release builds): start from a known local state.
/// `-BlancUITestSends`: the same local cache a sync pull leaves, with one other
/// device ("MacBook Pro") that sent two pages to this phone, and no key, so
/// nothing reaches the network and a send fails fast.
/// `-BlancUITestFavorites`: sync off and no Favorites, so the heart starts empty.
/// `-BlancUITestPrivate`: as Favorites, plus a current private tab.
/// All start with one tab on example.com.
enum UITestSeed {
  static var sends: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestSends") }
  static var longHost: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestLongHost") }
  static var favorites: Bool { longHost || ProcessInfo.processInfo.arguments.contains("-BlancUITestFavorites") }
  static var privateTab: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestPrivate") }
  /// `-BlancUITestReduceMotion`: as if Reduce Motion were on.
  static var reduceMotion: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestReduceMotion") }
  /// `-BlancUITestNoTabDrag`: tabs can't be dragged. On an iPad a long press on a draggable tab starts a
  /// drag lift beside its menu, and XCTest then waits 60 s for the app to stop animating at every step.
  static var noTabDrag: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestNoTabDrag") }
  /// `-BlancUITestPageGeometry`: reports the page's frame and safe area.
  static var pageGeometry: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestPageGeometry") }
  /// `-BlancUITestTapPage`: sync off, one local page titled "tapped" once tapped.
  static var tapPage: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestTapPage") }
  static let tapPageURL = URL(string: "data:text/html,%3Ctitle%3Eready%3C/title%3E%3Cbody%20style=%22height:100vh;margin:0%22%20onclick=%22document.title='tapped'%22%3E")!
  /// Fail a local fixture after it settles so a cold content-blocker reload
  /// can't clear the failure. No simulator network changes are needed.
  static func loadError(for url: URL?) -> URLError? {
    let args = ProcessInfo.processInfo.arguments
    guard (tapPage && url == tapPageURL) || (glance && url?.host == "example.org") else { return nil }
    let code: URLError.Code
    if args.contains("-BlancUITestOffline") { code = .notConnectedToInternet }
    else if args.contains("-BlancUITestTimeout") { code = .timedOut }
    else { return nil }
    let address = args.contains("-BlancUITestLocalRetry")
      ? URL(string: "data:text/html,%3Ctitle%3ERecovered%3C/title%3E")!
      : URL(string: "https://example.org/private?key=hidden")!
    return URLError(code, userInfo: [NSURLErrorFailingURLErrorKey: address])
  }
  /// `-BlancUITestStartPage`: sync off, one tab on the Start Page.
  static var startPage: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestStartPage") }
  /// `-BlancUITestTwoTabs`: sync off, example.com (current) and example.org.
  static var twoTabs: Bool { glance || glanceLink || formPage || ProcessInfo.processInfo.arguments.contains("-BlancUITestTwoTabs") }
  /// `-BlancUITestFormPage`: two tabs, the first a local page with a text
  /// field, a count of its loads and its own ⌘Y (no network needed).
  static var formPage: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestFormPage") }
  static let formPageHTML = """
    <title>Form</title><meta name="viewport" content="width=device-width">
    <body style="font: 20px sans-serif; padding: 80px 24px">
    <input aria-label="Note" style="font-size: 20px"><p id="loads"></p><p id="key">No key yet</p><p id="mode"></p>
    <script>
    const loads = Number(sessionStorage.loads || 0) + 1;
    sessionStorage.loads = loads;
    document.getElementById('loads').textContent = 'Loaded ' + loads;
    document.getElementById('mode').textContent = /Mobile/.test(navigator.userAgent) ? 'Phone layout' : 'Desktop layout';
    addEventListener('keydown', (e) => {
      if (e.metaKey && e.key === 'y') { e.preventDefault(); document.getElementById('key').textContent = 'Page kept it'; }
    });
    </script>
    """
  /// The second of two tabs in a Glance card over the first (F34).
  static var glance: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestGlance") }
  static var glanceLink: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestGlanceLink") }
  /// Freeze only the event document's clock. No launch URL can set this.
  static var glanceEventClock: String? {
    let args = ProcessInfo.processInfo.arguments
    if args.contains("-BlancUITestGlanceTeaser") { return "Date.now = () => new Date(2027, 0, 18).getTime();\n" }
    if args.contains("-BlancUITestGlanceLive") { return "Date.now = () => new Date(2027, 0, 19).getTime();\n" }
    return nil
  }
  static let glanceSourceHTML = """
    <title>Walking routes</title><meta name="viewport" content="width=device-width">
    <body style="font:18px -apple-system;margin:24px;background:#e5ede9;color:#1b3a32">
    <h1 style="font:600 28px -apple-system">Walking routes</h1><hr>
    <p><a href="https://example.org/">Read the guide</a></p>
    <script>
    const loads = Number(sessionStorage.loads || 0) + 1;
    sessionStorage.loads = loads;
    document.body.insertAdjacentHTML('beforeend', '<p>Loaded ' + loads + '</p>');
    </script>
    """
  /// A scrollable local document with a state change that would be lost
  /// if moving the page from Glance into a full tab reloaded it.
  static let glanceHTML = """
    <title>Field notes</title><meta name="viewport" content="width=device-width">
    <style>
    body {margin:0; color:#243e38; background:#f6f4ec; font:19px/1.48 Georgia}
    main {padding:30px 24px; max-width:32em; margin:auto}
    small {font:600 12px -apple-system; letter-spacing:2px}
    h1 {font:normal 40px/1.06 Georgia; margin:22px 0}
    button {border:1px solid #426759; border-radius:24px; padding:10px 18px;
            color:inherit; background:transparent; font:16px -apple-system}
    </style>
    <main><small>FIELD NOTES &nbsp; / &nbsp; 03</small>
    <h1>A morning on the coast</h1>
    <button onclick="this.textContent='Saved for later'">Save for later</button>
    <p>The tide is still out when we reach the headland. A narrow trail winds between the pines,
    then gives way to a ribbon of pale sand.</p>
    <p>For the next mile the only tracks we see are a line of little forks where a sandpiper
    has hurried along the water’s edge.</p>
    <p>Beyond the point, there is a bench facing the sea. We stop here to watch the boats
    set out from the harbor, one by one.</p>
    <h2>The return trail</h2><p style="min-height:75vh">Follow the blue markers back to the village.</p></main>
    """
  /// Two tabs side by side (F53), restored from the session as at a relaunch.
  static var split: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestSplit") }
  static let pageURL = URL(string: longHost
    ? "https://a-very-long-subdomain-name-that-keeps-going.example.com/" : "https://example.com/")!
  /// `-BlancUITestGroups`: sync off; This iPhone has example.com and
  /// example.org loose and a "Research" group of two example.net pages, and
  /// a "Work" Space holds example.edu (M17).
  static var groups: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestGroups") }
  static func groupsState() -> SessionState {
    let research = TabGroup(id: String(repeating: "a", count: 32), name: "Research", color: "#376694")
    let iphone = SavedSet(tabs: [
      SavedTab(url: "https://example.com/", title: "Example Domain"),
      SavedTab(url: "https://example.org/", title: "Example Org"),
      SavedTab(url: "https://example.net/one", title: "Net one", groupId: research.id),
      SavedTab(url: "https://example.net/two", title: "Net two", groupId: research.id),
    ], groups: [research], activeIndex: 0)
    let work = SpaceRecord(id: String(repeating: "b", count: 32), name: "Work", color: "#426c4c", symbol: "briefcase",
                           set: SavedSet(tabs: [SavedTab(url: "https://example.edu/", title: "Example Edu")]))
    return SessionState(shown: TabSets.iphoneId, iphone: iphone, spaces: [work])
  }

  /// `-BlancUITestAppStore`: the App Store screenshots' and preview's state
  /// (`scripts/ios-app-store-screenshots.sh`); built below, beside the
  /// Shared Spaces seeds it shares a fake Worker with.
  static var appStore: Bool { appStoreIPad || ProcessInfo.processInfo.arguments.contains("-BlancUITestAppStore") }
  /// `-BlancUITestAppStoreIPad`: the same, with three more paintings loose
  /// before the group, so the iPad's wider tab grid fills a row.
  static var appStoreIPad: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestAppStoreIPad") }

  static func seedSends(into directory: URL) {
    let state = #"{"enabled":true,"handle":"UI test","accountId":"\#(String(repeating: "c", count: 64))","deviceId":"phone-test","syncTabs":false}"#
    let sends = JSONValue.object([("devices", appStoreSends()), ("dismissed", .object([]))])
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    try? Data(state.utf8).write(to: directory.appendingPathComponent("sync.json"))
    try? Data(sends.jsStringify().utf8).write(to: directory.appendingPathComponent("sync-sends.json"))
    try? Data(appStoreMacSession().jsStringify().utf8).write(to: directory.appendingPathComponent("sync-session.json"))
  }

  /// Writes the seeds' sync files, in the order the seeds used to apply them.
  /// BrowserServices calls this before anything can build the sync engine,
  /// which reads sync.json once: a file written later reached the walkthrough,
  /// which reads it again, but not the engine, so after a test that synced the
  /// walkthrough offered pairing and the pairing view drew no rows.
  static func seedSyncFiles(into directory: URL) {
    if groups { seedFavorites(into: directory) }
    if sharedSeed { seedSharedSpaces(into: directory) }
    if appStore { seedAppStore(into: directory) }
    if sends { seedSends(into: directory) }
    if twoTabs || startPage || tapPage || favorites || privateTab { seedFavorites(into: directory) }
  }

  static func seedFavorites(into directory: URL) {
    let state = #"{"enabled":false,"deviceId":"phone-test","syncTabs":false}"#
    try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    try? Data(state.utf8).write(to: directory.appendingPathComponent("sync.json"))
    try? FileManager.default.removeItem(at: directory.appendingPathComponent("sync-favorites.json"))
  }
}
#endif

#if DEBUG
import CryptoKit

extension UITestSeed {
    static var settings: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestSettings") }
    static var settingsDirectory: URL {
        FileManager.default.temporaryDirectory.appendingPathComponent("BlancSettingsUITests", isDirectory: true)
    }
    static func prepareSettings() {
        if ProcessInfo.processInfo.arguments.contains("-BlancUITestSettingsReset") {
            try? FileManager.default.removeItem(at: settingsDirectory)
        }
    }
}

/// Public desktop test-vector material, not credentials. The client still runs
/// its real pairing KDF. The fixture server must not repeat that expensive work
/// (or derive an unrelated account password) while a UI test is waiting.
nonisolated enum SettingsUITestFixture {
    static let pairId = "3aaa18b580b04488b044c9e1276bb37ef2506dd7e55c814a0aa5bfcb7b71d47b"
    static let wrapKey = SymmetricKey(data: Data(base64Encoded: "PTSH9f/rWuipVP/FKeWZQkLwMLue8d4c5foSKM/Tzhg=")!)
    static let payload = PairPayload(v: 1, handle: "Anthony",
        accountId: "ed29085a3fb2698b09382f8a6f4e9d1ee643036b7e8d5cd6eae89fa5c6bcafd4",
        key: "Raq7E9RlUhFA31NZaxo4Y8XsY+uWeLOchqu+GlLnuAY=")
    static let keys = SyncKeys(accountId: payload.accountId,
        contentKey: SymmetricKey(data: Data(base64Encoded: payload.key)!))
}

/// Test-only service: real encrypted payloads, no production network or Keychain.
actor SettingsUITestTransport: SyncTransport {
    private var blobs: [String: (Int, SyncEnvelope)] = [:]
    func send(method: String, path: String, body: Data?) async throws -> (status: Int, body: Data) {
        if ProcessInfo.processInfo.arguments.contains("-BlancUITestSettingsOffline") { throw SyncError.offline }
        let keys = SettingsUITestFixture.keys
        let settingsPath = "v1/blob/\(keys.accountId)/settings"
        if blobs[settingsPath] == nil {
            blobs[settingsPath] = (1, try SyncCrypto.seal(Data("{\"values\":{},\"clocks\":{}}".utf8), key: keys.contentKey))
        }
        if method == "GET", path == "v1/pair/" + SettingsUITestFixture.pairId {
            let blob = try SyncPairing.wrap(SettingsUITestFixture.payload, wrapKey: SettingsUITestFixture.wrapKey)
            struct Response: Encodable { let blob: SyncEnvelope }
            return (200, try JSONEncoder().encode(Response(blob: blob)))
        }
        if method == "GET", let (version, blob) = blobs[path] {
            struct Response: Encodable { let version: String; let blob: SyncEnvelope }
            return (200, try JSONEncoder().encode(Response(version: String(version), blob: blob)))
        }
        if method == "PUT", let body {
            struct Put: Decodable { let blob: SyncEnvelope }
            let blob = try JSONDecoder().decode(Put.self, from: body).blob
            let version = (blobs[path]?.0 ?? 0) + 1
            blobs[path] = (version, blob)
            return (200, Data("{\"version\":\"\(version)\"}".utf8))
        }
        if method == "POST" { return (201, Data("{}".utf8)) }
        if method == "DELETE" { return (200, Data("{}".utf8)) }
        return (404, Data("{}".utf8))
    }
}

@MainActor final class SettingsUITestSecrets: SyncSecretStore {
    private var key: SymmetricKey?
    func readKey() throws -> SymmetricKey? { key }
    func writeKey(_ key: SymmetricKey) throws { self.key = key }
    func deleteKey() throws { key = nil }
}
#endif

#if DEBUG
/// `-BlancUITestSharedSpaces` (M17c): sync on with the Spaces switch off.
/// This iPhone holds example.com; the phone's Spaces are "Reading" (two tabs)
/// and "Archive" (501 tabs, too many to share). The account's library, served
/// by an in-process fake Worker (no network), holds "Travel", made on
/// "MacBook Pro", with a "Flights" group.
/// `-BlancUITestSharedSpacesOn`: sync and the switch on, showing the shared
/// Space "Work" (example.com selected, example.org/b behind it); the fake
/// Worker's copy has MacBook Pro's close of example.org/b, not yet merged here.
extension UITestSeed {
    static var sharedSpaces: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestSharedSpaces") }
    static var sharedSpacesOn: Bool { ProcessInfo.processInfo.arguments.contains("-BlancUITestSharedSpacesOn") }
    static var sharedSeed: Bool { sharedSpaces || sharedSpacesOn }
    static let sharedAccount = String(repeating: "d", count: 64)
    static let sharedKey = SymmetricKey(data: Data(repeating: 7, count: 32))
    static func hex(_ n: Int) -> String { String(format: "%032x", n) }
    static let travelId = hex(0x71), workId = hex(0x77)

    private static func field(_ v: JSONValue, _ c: Int64 = 100) -> JSONValue { SharedSpacesModel.field(v, c, "mac") }
    private static func tabRecord(_ url: String, _ title: String, pos: String, group: String? = nil,
                                  deleted: Bool = false, c: Int64 = 100) -> JSONValue {
        .object([
            ("nav", field(.object([("url", .string(url)), ("title", .string(title))]))), ("name", field(.null)),
            ("pinned", field(.bool(false))), ("groupId", field(group.map(JSONValue.string) ?? .null)),
            ("pos", field(.string(pos))), ("deleted", field(.bool(deleted), c)),
        ])
    }
    private static func blob(_ id: String, tabs: [(String, String, String, String?)], groups: [(String, String)] = [],
                             closed: Set<String> = []) -> JSONValue {
        var left = ""
        var records: [(String, JSONValue)] = []
        for (tid, url, title, group) in tabs {
            left = (try? SharedSpacesModel.keyFor(left, "", tid)) ?? left
            records.append((tid, tabRecord(url, title, pos: left, group: group, deleted: closed.contains(tid),
                                           c: closed.contains(tid) ? Int64(Date().timeIntervalSince1970 * 1000) : 100)))
        }
        var groupLeft = ""
        let groupRecords: [(String, JSONValue)] = groups.map { (gid, name) in
            groupLeft = (try? SharedSpacesModel.keyFor(groupLeft, "", gid)) ?? groupLeft
            return (gid, .object([("name", field(.string(name))), ("color", field(.string("#376694"))),
                                  ("collapsed", field(.bool(false))), ("pos", field(.string(groupLeft))),
                                  ("deleted", field(.bool(false)))]))
        }
        return .object([("v", .number(1)), ("spaceId", .string(id)), ("groups", .object(groupRecords)),
                        ("tabs", .object(records)), ("active", field(.string(tabs.first?.0 ?? "")))])
    }
    static func travelBlob() -> JSONValue {
        blob(travelId, tabs: [(hex(0x701), "https://example.net/flight1", "Flight one", hex(0x791)),
                              (hex(0x702), "https://example.net/flight2", "Flight two", hex(0x791)),
                              (hex(0x703), "https://example.net/hotel", "Hotel", nil)],
             groups: [(hex(0x791), "Flights")])
    }
    static func workBlob(closed: Bool) -> JSONValue {
        blob(workId, tabs: [(hex(0x771), "https://example.com/", "Example Domain", nil),
                            (hex(0x772), "https://example.org/b", "Example B", nil)],
             closed: closed ? [hex(0x772)] : [])
    }
    private static func index(_ entries: [(id: String, name: String, blob: JSONValue)]) -> JSONValue {
        var left = ""
        return .object([("v", .number(1)), ("spaces", .object(entries.map { entry in
            left = (try? SharedSpacesModel.keyFor(left, "", entry.id)) ?? left
            return (entry.id, .object([
                ("name", field(.string(entry.name))), ("color", field(.string("#376694"))),
                ("symbol", field(.string("plane"))), ("pos", field(.string(left))), ("deleted", field(.bool(false))),
                ("createdAt", .number(100)), ("createdBy", .string("mac")),
                ("rev", .string(SharedSpacesModel.revisionOf(entry.blob))), ("revAt", .number(100)),
                ("revBy", .string("mac")),
            ]))
        }))])
    }
    private static func macSession() -> JSONValue {
        let now = Double(Int64(Date().timeIntervalSince1970 * 1000))
        return .object([("devices", .object([("mac", .object([
            ("name", .string("MacBook Pro")), ("platform", .string("darwin")), ("updatedAt", .number(now)),
            ("tabs", .array([.object([("url", .string("https://example.edu/")), ("title", .string("Example Edu")),
                                       ("groupId", .null), ("pinned", .bool(false))])])),
            ("groups", .array([])),
        ]))]))])
    }
    /// What the fake Worker serves, by store name.
    static func workerStores() -> [String: JSONValue] {
        if appStore { return appStoreWorkerStores() }
        var stores: [String: JSONValue] = [
            "settings": .object([("values", .object([])), ("clocks", .object([]))]),
            "session": macSession(),
        ]
        if sharedSpacesOn {
            stores["spaces"] = index([(workId, "Work", workBlob(closed: true))])
            stores["space-" + workId] = workBlob(closed: true)
        } else {
            stores["spaces"] = index([(travelId, "Travel", travelBlob())])
            stores["space-" + travelId] = travelBlob()
        }
        return stores
    }

    static func seedSharedSpaces(into directory: URL) {
        let state = #"{"enabled":true,"handle":"UI test","accountId":"\#(sharedAccount)","deviceId":"phone-test","syncTabs":false}"#
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        for name in ["shared-spaces.json", "sync-closed.json", "sync-sends.json", "sync-favorites.json",
                     "recently-closed.json", "sync-settings.json", "sync-icons.json"] {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        }
        try? Data(state.utf8).write(to: directory.appendingPathComponent("sync.json"))
        try? Data(macSession().jsStringify().utf8).write(to: directory.appendingPathComponent("sync-session.json"))
        guard sharedSpacesOn else { return }
        let shared = SharedSpacesState(directory: directory)
        shared.rebind(accountId: sharedAccount)
        shared.setEnabled(true)
        let old = workBlob(closed: false)
        try? shared.setIndex(index([(workId, "Work", old)]))
        try? shared.noteLocalSpace(id: workId, blob: old, edits: nil)
    }

    /// `-BlancUITestSplit`: This iPhone's two tabs saved as a split, plus a third.
    static func splitState() -> SessionState {
        SessionState(iphone: SavedSet(
            tabs: [SavedTab(url: pageURL.absoluteString, title: "Example Domain"),
                   SavedTab(url: "https://example.org/", title: "Example Domain"),
                   SavedTab(url: "https://example.net/", title: "Example Domain")],
            splits: [SavedSplit(id: "split-seed", ratio: 0.5)], splitIds: ["split-seed", "split-seed", nil]))
    }

    static func sharedSpacesState() -> SessionState {
        if sharedSpacesOn {
            let work = SpaceRecord(
                id: hex(0xa1), name: "Work", color: "#376694", symbol: "plane",
                set: SavedSet(tabs: [SavedTab(url: "https://example.com/", title: "Example Domain", tabId: hex(0x771)),
                                     SavedTab(url: "https://example.org/b", title: "Example B", tabId: hex(0x772))]),
                sharedId: workId, link: .active)
            return SessionState(shown: work.id, iphone: SavedSet(tabs: [SavedTab(url: pageURL.absoluteString, title: "")]),
                                spaces: [work], sharedBaselines: [workId: workBlob(closed: false)],
                                sharedAccount: sharedAccount)
        }
        let reading = SpaceRecord(
            id: hex(0xb1), name: "Reading", color: "#426c4c", symbol: "book",
            set: SavedSet(tabs: [SavedTab(url: "https://example.org/r1", title: "Read one"),
                                 SavedTab(url: "https://example.org/r2", title: "Read two")]))
        let archive = SpaceRecord(
            id: hex(0xb2), name: "Archive", color: "#6b6f76", symbol: "briefcase",
            set: SavedSet(tabs: (1...501).map { SavedTab(url: "https://example.net/a\($0)", title: "Archived \($0)") }))
        return SessionState(shown: TabSets.iphoneId,
                            iphone: SavedSet(tabs: [SavedTab(url: pageURL.absoluteString, title: "Example Domain")]),
                            spaces: [reading, archive])
    }
}

/// `-BlancUITestAppStore`: This iPhone holds public-domain paintings from
/// The Met's open-access collection (owner's choice, November 2, 2026), three
/// of them in a "Museum day" group; a "Work" Space holds blanc.day pages, and
/// "Trip", made on a MacBook Pro, is shared with it. The MacBook Pro's open
/// tabs and two pages it sent here come from the same in-memory fake Worker
/// as the Shared Spaces seeds, so nothing reaches the network but the pages.
extension UITestSeed {
    static func met(_ id: Int) -> String { "https://www.metmuseum.org/art/collection/search/\(id)" }
    static let tripId = hex(0x7a)
    static func appStoreTripBlob() -> JSONValue {
        blob(tripId, tabs: [(hex(0x7a1), "https://www.metmuseum.org/plan-your-visit", "Plan Your Visit | The Met", nil),
                            (hex(0x7a2), "https://www.metmuseum.org/plan-your-visit/met-cloisters", "The Met Cloisters", nil)])
    }

    static func appStoreState() -> SessionState {
        let museum = TabGroup(id: hex(0xe1), name: "Museum day", color: "#815c02")
        let iPadOnly = appStoreIPad ? [
            SavedTab(url: met(435809), title: "The Harvesters"),
            SavedTab(url: met(438817), title: "The Dance Class"),
            SavedTab(url: met(435868), title: "The Card Players"),
        ] : []
        let iphone = SavedSet(tabs: [
            SavedTab(url: met(436535), title: "Wheat Field with Cypresses"),
            SavedTab(url: met(45434), title: "Under the Wave off Kanagawa"),
        ] + iPadOnly + [
            SavedTab(url: met(437127), title: "Bridge over a Pond of Water Lilies", groupId: museum.id),
            SavedTab(url: met(436524), title: "Sunflowers", groupId: museum.id),
            SavedTab(url: met(437881), title: "Young Woman with a Water Pitcher", groupId: museum.id),
        ], groups: [museum], activeIndex: 0)
        let work = SpaceRecord(id: hex(0xf1), name: "Work", color: "#426c4c", symbol: "briefcase",
                               set: SavedSet(tabs: [SavedTab(url: "https://blanc.day/features", title: "Blanc features"),
                                                    SavedTab(url: "https://blanc.day/support", title: "Support")]))
        let trip = SpaceRecord(
            id: hex(0xf2), name: "Trip", color: "#376694", symbol: "plane",
            set: SavedSet(tabs: [SavedTab(url: "https://www.metmuseum.org/plan-your-visit", title: "Plan Your Visit | The Met", tabId: hex(0x7a1)),
                                 SavedTab(url: "https://www.metmuseum.org/plan-your-visit/met-cloisters", title: "The Met Cloisters", tabId: hex(0x7a2))]),
            sharedId: tripId, link: .active)
        return SessionState(shown: TabSets.iphoneId, iphone: iphone, spaces: [work, trip],
                            sharedBaselines: [tripId: appStoreTripBlob()], sharedAccount: sharedAccount)
    }

    private static func appStoreMacSession() -> JSONValue {
        let now = Double(Int64(Date().timeIntervalSince1970 * 1000))
        let tabs: [(String, String)] = [
            (met(436528), "Irises"),
            ("https://www.metmuseum.org/exhibitions", "Exhibitions | The Met"),
            ("https://blanc.day/whats-new", "What’s New in Blanc"),
            ("https://blanc.day/features", "Blanc features"),
        ]
        return .object([("devices", .object([("mac", .object([
            ("name", .string("MacBook Pro")), ("platform", .string("darwin")), ("updatedAt", .number(now)),
            ("tabs", .array(tabs.map { url, title in
                .object([("url", .string(url)), ("title", .string(title)), ("groupId", .null), ("pinned", .bool(false))])
            })),
            ("groups", .array([])),
        ]))]))])
    }

    private static func appStoreSends() -> JSONValue {
        let now = Double(Int64(Date().timeIntervalSince1970 * 1000))
        func item(_ id: String, _ url: String, _ title: String, ago: Double) -> JSONValue {
            .object([("id", .string(id)), ("to", .string("phone-test")), ("url", .string(url)),
                     ("title", .string(title)), ("sentAt", .number(now - ago))])
        }
        return .object([("mac", .object([
            ("name", .string("MacBook Pro")), ("platform", .string("darwin")), ("updatedAt", .number(now)),
            ("items", .array([
                item("s1", met(436532), "Self-Portrait with a Straw Hat", ago: 240_000),
                item("s2", "https://www.metmuseum.org/plan-your-visit", "Plan Your Visit | The Met", ago: 10_800_000),
            ])),
        ]))])
    }

    static func appStoreWorkerStores() -> [String: JSONValue] {
        [
            "settings": .object([("values", .object([])), ("clocks", .object([]))]),
            "session": appStoreMacSession(),
            "sends": .object([("devices", appStoreSends())]),
            "spaces": index([(tripId, "Trip", appStoreTripBlob())]),
            "space-" + tripId: appStoreTripBlob(),
        ]
    }

    static func seedAppStore(into directory: URL) {
        let state = #"{"enabled":true,"handle":"Blanc","accountId":"\#(sharedAccount)","deviceId":"phone-test","syncTabs":false}"#
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        for name in ["shared-spaces.json", "sync-closed.json", "sync-favorites.json",
                     "recently-closed.json", "sync-settings.json", "sync-icons.json"] {
            try? FileManager.default.removeItem(at: directory.appendingPathComponent(name))
        }
        try? Data(state.utf8).write(to: directory.appendingPathComponent("sync.json"))
        try? Data(appStoreMacSession().jsStringify().utf8).write(to: directory.appendingPathComponent("sync-session.json"))
        let sends = JSONValue.object([("devices", appStoreSends()), ("dismissed", .object([]))])
        try? Data(sends.jsStringify().utf8).write(to: directory.appendingPathComponent("sync-sends.json"))
        let shared = SharedSpacesState(directory: directory)
        shared.rebind(accountId: sharedAccount)
        shared.setEnabled(true)
        try? shared.setIndex(index([(tripId, "Trip", appStoreTripBlob())]))
        try? shared.noteLocalSpace(id: tripId, blob: appStoreTripBlob(), edits: nil)
    }
}

/// The fake Worker for the Shared Spaces seeds: real encrypted payloads in
/// memory, nothing over the network.
actor SharedSpacesUITestTransport: SyncTransport {
    private var blobs: [String: (Int, SyncEnvelope)] = [:]
    init(stores: [String: JSONValue], account: String, key: SymmetricKey) {
        for (name, value) in stores {
            if let sealed = try? SyncCrypto.seal(Data(value.jsStringify().utf8), key: key) {
                blobs["v1/blob/\(account)/\(name)"] = (1, sealed)
            }
        }
    }
    func send(method: String, path: String, body: Data?) async throws -> (status: Int, body: Data) {
        if method == "GET", let (version, blob) = blobs[path] {
            struct Response: Encodable { let version: String; let blob: SyncEnvelope }
            return (200, try JSONEncoder().encode(Response(version: String(version), blob: blob)))
        }
        if method == "PUT", let body {
            struct Put: Decodable { let ifVersion: String?; let blob: SyncEnvelope }
            let put = try JSONDecoder().decode(Put.self, from: body)
            let current = blobs[path]?.0
            if let current, put.ifVersion != String(current) { return (409, Data("{\"version\":\"\(current)\"}".utf8)) }
            let version = (current ?? 0) + 1
            blobs[path] = (version, put.blob)
            return (200, Data("{\"version\":\"\(version)\"}".utf8))
        }
        if method == "DELETE" { return (200, Data("{}".utf8)) }
        return (404, Data("{}".utf8))
    }
}

@MainActor final class SharedSpacesUITestSecrets: SyncSecretStore {
    private var key: SymmetricKey? = UITestSeed.sharedKey
    func readKey() throws -> SymmetricKey? { key }
    func writeKey(_ key: SymmetricKey) throws { self.key = key }
    func deleteKey() throws { key = nil }
}
#endif
