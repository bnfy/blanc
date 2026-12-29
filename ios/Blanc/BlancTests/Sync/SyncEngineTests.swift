import XCTest
import CryptoKit
@testable import Blanc

/// A settable clock shared by the engine, its scheduler and the fake Worker.
final class TestClock: @unchecked Sendable {
    private let lock = NSLock()
    private var t: Int64
    init(_ start: Int64) { t = start }
    func now() -> Int64 { lock.lock(); defer { lock.unlock() }; return t }
    func advance(_ ms: Int64) { lock.lock(); t += ms; lock.unlock() }
}

@MainActor final class InMemorySyncSecretStore: SyncSecretStore {
    var key: SymmetricKey?
    func readKey() throws -> SymmetricKey? { key }
    func writeKey(_ key: SymmetricKey) throws { self.key = key }
    func deleteKey() throws { key = nil }
}

/// Real encrypted payloads, version checks, and controllable response suspension.
/// Capture the response before suspending so an old-account reply stays old.
/// A lock-guarded class rather than an actor: Xcode 26.6 rejects this type
/// as an actor (it marks the declaration `nonisolated`); main's copy compiled.
final class MemorySyncTransport: SyncTransport, @unchecked Sendable {
    struct Request: Sendable { let method: String; let path: String; let body: Data? }
    struct Stamp: Sendable { let method: String; let at: Int64 }
    private let lock = NSLock()
    private var blobs: [String: (Int, SyncEnvelope)] = [:]
    private var requests: [Request] = []
    private var failures: [String: [Int]] = [:]
    private var heldPath: String?
    private var heldMethod: String?
    private var held: CheckedContinuation<Void, Never>?
    private var retired: Set<String> = []
    private var stampClock: TestClock?
    private var versionsServed = false
    private var namedAhead: Set<String> = []
    private var stamps: [Stamp] = []
    private func locked<T>(_ body: () throws -> T) rethrows -> T { lock.lock(); defer { lock.unlock() }; return try body() }
    func records() -> [Request] { locked { requests } }
    /// Stamp every request with this (simulated) clock, for window checks.
    func setClock(_ clock: TestClock) { locked { stampClock = clock } }
    func getTimes() -> [Int64] { locked { stamps.filter { $0.method == "GET" }.map(\.at) } }
    /// An older Worker that doesn't serve `store` at all (M7b's `sends`).
    func retire(_ store: SyncStore) { _ = locked { retired.insert(store.rawValue) } }
    func retire(name: String) { _ = locked { retired.insert(name) } }
    /// A Worker with the change check (`GET v1/versions/<account>`); without it, a 404 as from an older Worker.
    func serveVersions() { locked { versionsServed = true } }
    /// The check names `name` one version past what a GET returns, as when the read raced a newer write.
    func nameAhead(_ name: String) { _ = locked { namedAhead.insert(name) } }
    func install(_ account: String, name: String, _ value: JSONValue, key: SymmetricKey) throws {
        let sealed = try SyncCrypto.seal(Data(value.jsStringify().utf8), key: key)
        // A new copy is a new version, as on the Worker.
        locked { blobs["v1/blob/\(account)/\(name)"] = ((blobs["v1/blob/\(account)/\(name)"]?.0 ?? 0) + 1, sealed) }
    }
    func value(_ account: String, name: String, key: SymmetricKey) throws -> JSONValue? {
        guard let (_, blob) = locked({ blobs["v1/blob/\(account)/\(name)"] }) else { return nil }
        return try JSONValue(data: SyncCrypto.open(blob, key: key))
    }
    func value(_ account: String, _ store: SyncStore, key: SymmetricKey) throws -> JSONValue? {
        try value(account, name: store.rawValue, key: key)
    }
    func install(_ account: String, _ store: SyncStore, _ value: JSONValue, key: SymmetricKey) throws {
        try install(account, name: store.rawValue, value, key: key)
    }
    func remove(_ account: String, _ store: SyncStore) { locked { blobs["v1/blob/\(account)/\(store.rawValue)"] = nil } }
    func fail(_ method: String, _ path: String, statuses: [Int]) { locked { failures[method + " " + path] = statuses } }
    func suspendNext(_ method: String, _ path: String) { locked { heldMethod = method; heldPath = path } }
    func isSuspended() -> Bool { locked { held != nil } }
    func release() { let continuation = locked { let c = held; held = nil; return c }; continuation?.resume() }
    func send(method: String, path: String, body: Data?) async throws -> (status: Int, body: Data) {
        let (response, hold) = try locked { try respond(method: method, path: path, body: body) }
        if hold { await withCheckedContinuation { continuation in locked { held = continuation } } }
        return response
    }
    /// The Worker's answer, and whether to suspend before returning it. Called under the lock.
    private func respond(method: String, path: String, body: Data?) throws -> ((status: Int, body: Data), Bool) {
        requests.append(Request(method: method, path: path, body: body))
        if let stampClock { stamps.append(Stamp(method: method, at: stampClock.now())) }
        let response: (status: Int, body: Data)
        let exactKey = method + " " + path
        let failureKey = failures[exactKey] != nil ? exactKey : (failures.keys.first { $0.hasSuffix("/") && exactKey.hasPrefix($0) } ?? exactKey)
        if method == "GET", versionsServed, path.hasPrefix("v1/versions/") {
            let account = String(path.dropFirst("v1/versions/".count))
            var stores: [String: Any] = [:]
            for name in SyncChanges.fixedStores {
                stores[name] = blobs["v1/blob/\(account)/\(name)"].map { String($0.0 + (namedAhead.contains(name) ? 1 : 0)) } ?? NSNull()
            }
            response = (200, try JSONSerialization.data(withJSONObject: ["v": 1, "stores": stores]))
        } else if let store = path.split(separator: "/").last.map(String.init), retired.contains(store), path.hasPrefix("v1/blob/") {
            response = (404, Data("unknown store".utf8))
        } else if var pending = failures[failureKey], !pending.isEmpty {
            let status = pending.removeFirst(); failures[failureKey] = pending
            response = (status, Data("{\"version\":\"1\"}".utf8))
        } else if method == "GET", let (version, blob) = blobs[path] {
            struct Wire: Encodable { let version: String; let blob: SyncEnvelope }
            response = (200, try JSONEncoder().encode(Wire(version: String(version), blob: blob)))
        } else if method == "PUT", let body {
            struct Put: Decodable { let ifVersion: String?; let blob: SyncEnvelope }
            let decoded = try JSONDecoder().decode(Put.self, from: body)
            let existing = blobs[path]
            if decoded.ifVersion != existing.map({ String($0.0) }) {
                response = (409, Data("{}".utf8))
            } else {
                let version = (existing?.0 ?? 0) + 1
                blobs[path] = (version, decoded.blob)
                response = (200, Data("{\"version\":\"\(version)\"}".utf8))
            }
        } else if method == "DELETE" { response = (200, Data("{}".utf8)) }
        else if method == "POST" { response = (201, Data("{}".utf8)) }
        else { response = (404, Data("{\"error\":\"not-found\"}".utf8)) }
        var hold = false
        if heldMethod == method, let requestedPath = heldPath, path == requestedPath || (requestedPath.hasSuffix("/") && path.hasPrefix(requestedPath)) {
            heldMethod = nil; heldPath = nil; hold = true
        }
        return (response, hold)
    }
}

@MainActor final class SyncEngineTests: XCTestCase {
    private let accountA = String(repeating: "a", count: 64)
    private let accountB = String(repeating: "b", count: 64)
    private let now: Int64 = 1_800_000_000_000
    private struct Fixture {
        let directory: URL; let state: SyncStateStore; let secrets: InMemorySyncSecretStore
        let transport: MemorySyncTransport; let key: SymmetricKey; let engine: SyncEngine
    }
    private func make(enabled: Bool = true, sharing: Bool = false, tabs: [(String, String)] = [("https://phone.example/", "Phone")]) async throws -> Fixture {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        addTeardownBlock { try? FileManager.default.removeItem(at: directory) }
        let state = SyncStateStore(directory: directory), secrets = InMemorySyncSecretStore()
        let key = SymmetricKey(data: Data(repeating: 42, count: 32)), transport = MemorySyncTransport()
        if enabled {
            try state.update { $0.enabled = true; $0.accountId = accountA; $0.handle = "Account A"; $0.syncTabs = sharing }
            try secrets.writeKey(key)
            try await transport.install(accountA, .settings, settings("light"), key: key)
        }
        // A simulated monotonic clock: waiting for the request window advances
        // it at once, so a test never waits a real minute.
        let monotonic = TestClock(0)
        let engine = SyncEngine(state: state, secrets: secrets, client: SyncWorkerClient(transport: transport), clock: { self.now }, monotonic: { monotonic.now() }, sleep: { monotonic.advance($0) }, settingsSink: { _ in }, tabsSource: { tabs })
        return Fixture(directory: directory, state: state, secrets: secrets, transport: transport, key: key, engine: engine)
    }
    private func settings(_ theme: String, at: Int64 = 100) -> JSONValue {
        .object([("values", .object([("theme", .string(theme))])), ("meta", .object([("theme", .number(Double(at)))])), ("tieBreakers", .object([]))])
    }
    private func session(_ device: String) -> JSONValue {
        .object([("devices", .object([(device, .object([("name", .string(device)), ("platform", .string("darwin")), ("updatedAt", .number(Double(now))), ("tabs", .array([.object([("url", .string("https://\(device).example/")), ("title", .string(device))])])), ("groups", .array([]))]))]))])
    }
    private func code(_ account: String, key: SymmetricKey) throws -> String {
        try SyncPairing.encodeRecovery(PairPayload(v: 1, handle: "Account B", accountId: account, key: key.withUnsafeBytes { Data($0).base64EncodedString() }))
    }
    private func waitSuspended(_ transport: MemorySyncTransport) async throws {
        for _ in 0..<2_000 {
            if await transport.isSuspended() { return }
            try await Task.sleep(for: .milliseconds(10))
        }
        XCTFail("Request did not reach the suspension gate")
        throw SyncError.offline
    }
    private func putCount(_ transport: MemorySyncTransport, suffix: String? = nil) async -> Int {
        await transport.records().filter { $0.method == "PUT" && (suffix == nil || $0.path.hasSuffix(suffix!)) }.count
    }
    private func favoriteURLs(_ store: JSONValue?) -> [String] {
        (store?["items"]?.array ?? []).compactMap { $0["url"]?.string }
    }
    private func addFavorite(_ engine: SyncEngine, _ url: String) {
        engine.editFavorites { SyncedFavorites.toggle($0, url: url, title: "Fav", favicon: nil, now: Double(self.now), makeId: { UUID().uuidString }).store }
    }
    func testFavoriteAddedOnPhoneIsUploaded() async throws {
        let f = try await make()
        addFavorite(f.engine, "https://fav.example/")
        XCTAssertTrue(f.engine.isFavorite(url: "https://fav.example/"))
        await f.engine.syncNow()
        let uploaded = try await f.transport.value(accountA, .bookmarks, key: f.key)
        XCTAssertEqual(favoriteURLs(uploaded), ["https://fav.example/"])
    }
    func testLocalFavoriteEditSurvivesOlderRemoteTombstone() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .bookmarks, .object([("items", .array([])), ("tombstones", .array([.object([("url", .string("https://fav.example/")), ("deletedAt", .number(Double(now - 1)))])]))]), key: f.key)
        addFavorite(f.engine, "https://fav.example/")
        await f.engine.syncNow()
        XCTAssertEqual(favoriteURLs(f.state.load(.bookmarks)), ["https://fav.example/"])
        let uploaded = try await f.transport.value(accountA, .bookmarks, key: f.key)
        XCTAssertEqual(favoriteURLs(uploaded), ["https://fav.example/"])
        XCTAssertEqual(uploaded?["tombstones"]?.array.count, 0)
    }
    func testFavoriteEditDuringPullIsNotLost() async throws {
        let f = try await make()
        await f.transport.suspendNext("GET", "v1/blob/\(accountA)/bookmarks")
        let pass = Task { await f.engine.syncNow() }
        try await waitSuspended(f.transport)
        addFavorite(f.engine, "https://during.example/")
        await f.transport.release()
        await pass.value
        let uploaded = try await f.transport.value(accountA, .bookmarks, key: f.key)
        XCTAssertEqual(favoriteURLs(uploaded), ["https://during.example/"])
        XCTAssertEqual(f.engine.favorites.map(\.url), ["https://during.example/"])
    }
    func testFavoriteEditDuringSessionUploadIsNotLost() async throws {
        let f = try await make(sharing: true)
        addFavorite(f.engine, "https://first.example/")
        await f.transport.suspendNext("PUT", "v1/blob/\(accountA)/session")
        let pass = Task { await f.engine.syncNow() }
        try await waitSuspended(f.transport)
        addFavorite(f.engine, "https://second.example/")
        await f.transport.release()
        await pass.value
        XCTAssertEqual(Set(favoriteURLs(f.state.load(.bookmarks))), ["https://first.example/", "https://second.example/"])
        XCTAssertEqual(Set(f.engine.favorites.map(\.url)), ["https://first.example/", "https://second.example/"])
    }
    func testDisableKeepsFavorites() async throws {
        let f = try await make()
        addFavorite(f.engine, "https://keep.example/")
        _ = await f.engine.disable()
        XCTAssertFalse(f.state.state.enabled)
        XCTAssertEqual(f.engine.favorites.map(\.url), ["https://keep.example/"])
        XCTAssertTrue(FileManager.default.fileExists(atPath: f.directory.appendingPathComponent("sync-favorites.json").path))
    }
    func testJoinMergesLocalFavoritesIntoAccount() async throws {
        let f = try await make()
        addFavorite(f.engine, "https://local.example/")
        let keyB = SymmetricKey(data: Data(repeating: 7, count: 32))
        try await f.transport.install(accountB, .settings, settings("dark"), key: keyB)
        try await f.transport.install(accountB, .bookmarks, .object([("items", .array([.object([("id", .string("b1")), ("url", .string("https://b.example/")), ("title", .string("B")), ("favicon", .null), ("addedAt", .number(50)), ("updatedAt", .number(50)), ("folder", .null)])])), ("tombstones", .array([]))]), key: keyB)
        _ = await f.engine.switchWithCode(try code(accountB, key: keyB))
        XCTAssertEqual(f.state.state.accountId, accountB)
        let uploaded = try await f.transport.value(accountB, .bookmarks, key: keyB)
        XCTAssertEqual(Set(favoriteURLs(uploaded)), ["https://local.example/", "https://b.example/"])
    }
    func testEditWithSyncOffStaysLocal() async throws {
        let f = try await make(enabled: false)
        addFavorite(f.engine, "https://off.example/")
        XCTAssertEqual(f.engine.favorites.map(\.url), ["https://off.example/"])
        try await Task.sleep(for: .milliseconds(400))
        let requests = await f.transport.records()
        XCTAssertTrue(requests.isEmpty)
    }
    func testUnclockedRemoteSettingsSurviveFirstPull() async throws {
        let f = try await make()
        let payload: JSONValue = .object([("values", .object([("theme", .string("dark")), ("futureKey", .object([("nested", .number(7))]))])), ("meta", .object([])), ("tieBreakers", .object([]))])
        try await f.transport.install(accountA, .settings, payload, key: f.key)
        await f.engine.syncNow()
        XCTAssertEqual(f.state.load(.settings)?.canonical(), payload.canonical())
        let puts = await putCount(f.transport, suffix: "/settings")
        XCTAssertEqual(puts, 0, "an unchanged unclocked wire payload must not be rewritten")
    }
    func testLocalVisualThemeChangeIsStampedAsCanonicalId() async throws {
        let f = try await make()
        f.engine.localSettingChanged(key: "visualTheme", value: .string("muted-blues"))
        let saved = f.state.load(.settings)
        XCTAssertEqual(saved?["values"]?["visualTheme"]?.text, "muted-blues")
    }
    func testUnknownRemoteVisualThemeStaysInStoredSettings() async throws {
        let f = try await make()
        let payload: JSONValue = .object([("values", .object([("visualTheme", .string("aurora"))])), ("meta", .object([])), ("tieBreakers", .object([]))])
        try await f.transport.install(accountA, .settings, payload, key: f.key)
        await f.engine.syncNow()
        XCTAssertEqual(f.state.load(.settings)?["values"]?["visualTheme"]?.text, "aurora", "an unknown theme isn't dropped or downgraded")
        let puts = await putCount(f.transport, suffix: "/settings")
        XCTAssertEqual(puts, 0)
    }
    func testSessionBudgetPreservesFullLocalSnapshot() async throws {
        let tabs = (0..<500).map { ("https://example.com/" + String($0) + String(repeating: "x", count: 950), "Tab \($0)") }
        let f = try await make(sharing: true, tabs: tabs)
        await f.engine.syncNow()
        let saved = f.state.load(.session)?["devices"]?[f.state.state.deviceId]
        XCTAssertEqual(saved?["tabs"]?.array.count, 500)
        let before = await putCount(f.transport, suffix: "/session")
        await f.engine.syncNow()
        let after = await putCount(f.transport, suffix: "/session")
        XCTAssertEqual(after, before, "the identical full snapshot must not keep repairing a trimmed upload")
    }
    func testEnableRefusesNewAccount() async throws {
        let f = try await make(enabled: false)
        let result = await f.engine.enable(handle: "Test", passphrase: "correct horse battery staple")
        XCTAssertEqual(result["ok"], .bool(false)); XCTAssertFalse(f.state.state.enabled)
        XCTAssertNil(try f.secrets.readKey())
        let puts = await putCount(f.transport); XCTAssertEqual(puts, 0)
    }
    func testDisableRefusesWipeRemote() async throws {
        let f = try await make()
        let result = await f.engine.disable(wipeRemote: true)
        XCTAssertEqual(result["ok"], .bool(false)); XCTAssertTrue(f.state.state.enabled)
        let requests = await f.transport.records(); XCTAssertTrue(requests.isEmpty)
    }
    func testJoinWithRecoveryAdoptsAccountAndPulls() async throws {
        let f = try await make(enabled: false)
        try await f.transport.install(accountB, .settings, settings("dark"), key: f.key)
        try await f.transport.install(accountB, .session, session("desktop-b"), key: f.key)
        let result = await f.engine.joinWithCode(try code(accountB, key: f.key))
        XCTAssertEqual(result["ok"], .bool(true)); XCTAssertEqual(f.state.state.accountId, accountB)
        XCTAssertEqual(f.engine.remoteDevices.map(\.id), ["desktop-b"])
        XCTAssertNotNil(try f.secrets.readKey())
    }
    func testRateLimitedPassWritesNothing() async throws {
        let f = try await make()
        await f.transport.fail("GET", "v1/blob/\(accountA)/session", statuses: [429])
        await f.engine.syncNow()
        let puts = await putCount(f.transport); XCTAssertEqual(puts, 0)
        XCTAssertEqual(f.state.state.lastError, "rate-limited")
        XCTAssertNil(f.state.load(.settings))
    }
    func testConflictRetryDoesNotRecreateDeletedStores() async throws {
        for store in [SyncStore.settings, .session] {
            let f = try await make(sharing: store == .session)
            let path = "v1/blob/\(accountA)/\(store.rawValue)"
            if store == .settings {
                f.engine.localSettingChanged(key: "theme", value: .string("dark"))
            } else {
                try await f.transport.install(accountA, .session, session("desktop-a"), key: f.key)
            }
            await f.transport.fail("PUT", path, statuses: [409])
            await f.transport.suspendNext("PUT", path)
            let pass = Task { await f.engine.syncNow() }
            try await waitSuspended(f.transport)
            // The account is deleted after our initial GET but before the
            // conflicting PUT completes. Its retry must not create fresh data.
            await f.transport.remove(accountA, .settings)
            await f.transport.remove(accountA, store)
            await f.transport.release()
            await pass.value
            XCTAssertEqual(f.state.state.lastError, "account-gone", store.rawValue)
            let writes = await f.transport.records().filter { $0.method == "PUT" && $0.path == path }
            XCTAssertEqual(writes.count, 1, "a missing retry GET must stop before a second PUT")
            let remote = try await SyncWorkerClient(transport: f.transport).get(accountA, store)
            XCTAssertNil(remote, "the deleted store must stay deleted")
            _ = await f.engine.disable()
        }
    }

    func testConflictRetriesThreeTimesAndThenStops() async throws {
        let f = try await make()
        let path = "v1/blob/\(accountA)/settings"
        await f.transport.fail("PUT", path, statuses: [409, 409, 409, 409])
        f.engine.localSettingChanged(key: "theme", value: .string("dark"))
        await f.engine.syncNow()
        let puts = await putCount(f.transport, suffix: "/settings"); XCTAssertEqual(puts, 4)
        XCTAssertEqual(f.state.state.lastError, "conflict")
        _ = await f.engine.disable()
    }
    func testConflictRetriesThreeTimesThenSucceeds() async throws {
        let f = try await make()
        await f.transport.fail("PUT", "v1/blob/\(accountA)/settings", statuses: [409, 409, 409])
        f.engine.localSettingChanged(key: "theme", value: .string("dark"))
        await f.engine.syncNow()
        let puts = await putCount(f.transport, suffix: "/settings"); XCTAssertEqual(puts, 4)
        XCTAssertNil(f.state.state.lastError)
        _ = await f.engine.disable()
    }
    func testSwitchDiscardsInFlightOldAccountResponse() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .session, session("desktop-a"), key: f.key)
        try await f.transport.install(accountB, .settings, settings("dark"), key: f.key)
        try await f.transport.install(accountB, .session, session("desktop-b"), key: f.key)
        await f.transport.suspendNext("GET", "v1/blob/\(accountA)/session")
        let pass = Task { await f.engine.syncNow() }
        try await waitSuspended(f.transport)
        let recovery = try code(accountB, key: f.key)
        let switchTask = Task { await f.engine.switchWithCode(recovery) }
        await Task.yield(); await f.transport.release()
        await pass.value; let result = await switchTask.value
        XCTAssertEqual(result["ok"], .bool(true))
        XCTAssertEqual(f.engine.remoteDevices.map(\.id), ["desktop-b"])
        XCTAssertFalse(f.state.load(.session)?.jsStringify().contains("desktop-a") ?? true)
        let requests = await f.transport.records()
        let oldSessionIndex = requests.firstIndex { $0.path == "v1/blob/\(accountA)/session" }!
        XCTAssertFalse(requests.dropFirst(oldSessionIndex + 1).contains { $0.path.contains(accountA) })
    }
    func testDisableWaitsForInFlightPutAndStops() async throws {
        let f = try await make()
        f.engine.localSettingChanged(key: "theme", value: .string("dark"))
        await f.transport.suspendNext("PUT", "v1/blob/\(accountA)/settings")
        let pass = Task { await f.engine.syncNow() }
        try await waitSuspended(f.transport)
        let disable = Task { await f.engine.disable() }
        await Task.yield()
        XCTAssertTrue(f.state.state.enabled); XCTAssertNotNil(try f.secrets.readKey())
        await f.transport.release(); await pass.value
        let result = await disable.value
        XCTAssertEqual(result["ok"], .bool(true)); XCTAssertFalse(f.state.state.enabled)
        XCTAssertNil(try f.secrets.readKey()); XCTAssertNil(f.state.load(.settings))
        let requests = await f.transport.records()
        XCTAssertEqual(requests.last?.method, "PUT")
    }
    func testConflictReplyAfterDisableDoesNotStartAnotherRequest() async throws {
        let f = try await make()
        let path = "v1/blob/\(accountA)/settings"
        f.engine.localSettingChanged(key: "theme", value: .string("dark"))
        await f.transport.fail("PUT", path, statuses: [409])
        await f.transport.suspendNext("PUT", path)
        let pass = Task { await f.engine.syncNow() }
        try await waitSuspended(f.transport)
        let countAtBarrier = await f.transport.records().count
        let disable = Task { await f.engine.disable() }
        await Task.yield(); await f.transport.release()
        await pass.value; _ = await disable.value
        let countAfter = await f.transport.records().count
        XCTAssertEqual(countAfter, countAtBarrier)
    }
    func testLocalEditDuringPutSurvivesAndIsPublished() async throws {
        let f = try await make()
        f.engine.localSettingChanged(key: "theme", value: .string("dark"))
        await f.transport.suspendNext("PUT", "v1/blob/\(accountA)/settings")
        let pass = Task { await f.engine.syncNow() }
        try await waitSuspended(f.transport)
        f.engine.localSettingChanged(key: "theme", value: .string("system"))
        await f.transport.release(); await pass.value
        XCTAssertEqual(f.state.load(.settings)?["values"]?["theme"], .string("system"))
        await f.engine.syncNow()
        let client = SyncWorkerClient(transport: f.transport)
        let saved = try await client.get(accountA, .settings)
        let data = try SyncCrypto.open(XCTUnwrap(saved).blob, key: f.key)
        XCTAssertEqual(try JSONValue(data: data)["values"]?["theme"], .string("system"))
        _ = await f.engine.disable()
    }
    func testShareOffPublishesPresenceAndNeverSharedDoesNotCreateSession() async throws {
        let f = try await make(sharing: true)
        await f.engine.syncNow()
        await f.engine.setShareTabs(false)
        let data = try await SyncWorkerClient(transport: f.transport).get(accountA, .session)
        let payload = try JSONValue(data: SyncCrypto.open(XCTUnwrap(data).blob, key: f.key))
        // The phone's tabs go; its presence stays, so Settings → Sync lists it.
        let own = payload["devices"]?[f.state.state.deviceId]
        XCTAssertNotEqual(own?["retracted"], .bool(true))
        XCTAssertEqual(own?["tabs"], .array([]))
        XCTAssertEqual(own?["platform"], .string("ios"))
        let g = try await make()
        await g.engine.syncNow()
        let puts = await putCount(g.transport, suffix: "/session"); XCTAssertEqual(puts, 0)
    }
    // Leaving a sync never depends on the retraction (review of #1068, P1-2).
    func testDisableWithoutKeyStillTurnsSyncOff() async throws {
        let f = try await make(sharing: true)
        f.secrets.key = nil  // a backup restored to a new phone: sync.json, no device-only key
        let result = await f.engine.disable()
        XCTAssertEqual(result["ok"], .bool(true))
        XCTAssertFalse(f.state.state.enabled); XCTAssertNil(f.state.state.accountId)
        let requests = await f.transport.records(); XCTAssertTrue(requests.isEmpty)
    }
    func testDisableWhenRetractionFailsStillTurnsSyncOff() async throws {
        let f = try await make(sharing: true)
        await f.engine.syncNow()
        let before = await putCount(f.transport)
        await f.transport.fail("GET", "v1/blob/\(accountA)/session", statuses: [503])
        let result = await f.engine.disable()
        XCTAssertEqual(result["ok"], .bool(true))
        XCTAssertFalse(f.state.state.enabled); XCTAssertNil(try f.secrets.readKey())
        let after = await putCount(f.transport); XCTAssertEqual(after, before)
    }
    func testSwitchWithoutKeyJoinsTheNewAccount() async throws {
        let f = try await make(sharing: true)
        f.secrets.key = nil
        try await f.transport.install(accountB, .settings, settings("dark"), key: f.key)
        let result = await f.engine.switchWithCode(try code(accountB, key: f.key))
        XCTAssertEqual(result["ok"], .bool(true)); XCTAssertEqual(f.state.state.accountId, accountB)
        let toA = await f.transport.records().filter { $0.path.contains(accountA) }
        XCTAssertTrue(toA.isEmpty)
    }
    // A sync deleted from desktop is never recreated by the phone (P2-3).
    func testDeletedAccountIsNotRecreated() async throws {
        let f = try await make()
        await f.transport.remove(accountA, .settings)
        f.engine.localSettingChanged(key: "theme", value: .string("dark"))
        await f.engine.syncNow()
        XCTAssertEqual(f.state.state.lastError, "account-gone")
        let puts = await putCount(f.transport); XCTAssertEqual(puts, 0)
    }
    func testRetractionNeverCreatesAMissingTabList() async throws {
        let f = try await make(sharing: true)
        await f.engine.setShareTabs(false)
        XCTAssertFalse(f.state.state.syncTabs)
        let puts = await putCount(f.transport, suffix: "/session"); XCTAssertEqual(puts, 0)
    }
    // Favicons are optional, as on desktop (P2-4).
    func testIconsFailureDoesNotBlockThePass() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .session, session("desktop-a"), key: f.key)
        await f.transport.fail("GET", "v1/blob/\(accountA)/icons", statuses: [503])
        await f.engine.syncNow()
        XCTAssertNil(f.state.state.lastError)
        XCTAssertEqual(f.engine.remoteDevices.map(\.id), ["desktop-a"])
        XCTAssertEqual(f.state.load(.settings)?["values"]?["theme"], .string("light"))
    }
    func testDisablePersistenceFailurePreservesOldKeyAndAccount() async throws {
        let f = try await make()
        try f.state.save(.settings, settings("dark"))
        let stateFile = f.directory.appendingPathComponent("sync.json")
        try FileManager.default.removeItem(at: stateFile)
        try FileManager.default.createDirectory(at: stateFile, withIntermediateDirectories: false)
        let result = await f.engine.disable()
        XCTAssertEqual(result["ok"], .bool(false))
        XCTAssertTrue(f.state.state.enabled)
        XCTAssertEqual(f.state.state.accountId, accountA)
        let restored = try XCTUnwrap(f.secrets.readKey())
        XCTAssertEqual(restored.withUnsafeBytes { Data($0) }, f.key.withUnsafeBytes { Data($0) })
        XCTAssertEqual(f.state.load(.settings)?["values"]?["theme"], .string("dark"))
    }

    func testCancelDuringPairingPostRevokesEntryAndKeepsCodeHidden() async throws {
        let f = try await make()
        await f.transport.suspendNext("POST", "v1/pair/")
        let begin = Task { await f.engine.beginPairing() }
        try await waitSuspended(f.transport)
        await f.engine.cancelPairing()
        await f.transport.release()
        let result = await begin.value
        XCTAssertEqual(result["ok"], .bool(false))
        XCTAssertNil(f.engine.pairing)
        XCTAssertEqual(f.engine.pairingStatus()["active"], .bool(false))
        let calls = await f.transport.records()
        XCTAssertEqual(calls.map(\.method), ["POST", "DELETE"])
        XCTAssertEqual(calls[0].path, calls[1].path)
    }
    func testPairingRegeneratesCodeAfterConflicts() async throws {
        let f = try await make()
        await f.transport.fail("POST", "v1/pair/", statuses: [409, 409])
        let result = await f.engine.beginPairing()
        XCTAssertEqual(result["ok"], .bool(true))
        let posts = await f.transport.records().filter { $0.method == "POST" }
        XCTAssertEqual(posts.count, 3)
        XCTAssertEqual(Set(posts.map(\.path)).count, 3)
        XCTAssertNotNil(f.engine.pairing)
        await f.engine.cancelPairing()
    }
    func testForegroundDoesNotRepeatACompletedPassWithinAMinute() async throws {
        let f = try await make()
        await f.engine.appDidBecomeActive()
        let first = await f.transport.records().filter { $0.path.hasPrefix("v1/blob/") }.count
        await f.engine.appDidBecomeActive()
        let second = await f.transport.records().filter { $0.path.hasPrefix("v1/blob/") }.count
        XCTAssertEqual(first, second)
        XCTAssertGreaterThan(first, 0)
    }


    // MARK: Send to device (M7b)

    private func sendsStore(_ entries: [(String, JSONValue)]) -> JSONValue {
        .object([("devices", .object(entries))])
    }
    private func macEntry(items: [JSONValue] = [], at: Int64? = nil) -> JSONValue {
        .object([("name", .string("Mac")), ("platform", .string("darwin")), ("updatedAt", .number(Double(at ?? now - 1000))), ("items", .array(items))])
    }
    private func sentItem(_ id: String, to: String) -> JSONValue {
        .object([("id", .string(id)), ("to", .string(to)), ("url", .string("https://sent.example/\(id)")), ("title", .string("Sent \(id)")), ("sentAt", .number(Double(now - 60_000)))])
    }
    private func requestCount(_ t: MemorySyncTransport, _ method: String, suffix: String? = nil) async -> Int {
        await t.records().filter { $0.method == method && (suffix == nil || $0.path.hasSuffix(suffix!)) }.count
    }

    func testPassIsFiveGetsAndPresenceAloneNeverCreatesTheStore() async throws {
        let f = try await make()
        await f.engine.syncNow()
        let gets = await requestCount(f.transport, "GET")
        XCTAssertEqual(gets, 5)
        let sendsPuts = await requestCount(f.transport, "PUT", suffix: "/sends")
        XCTAssertEqual(sendsPuts, 0)
        let stored = try await f.transport.value(accountA, .sends, key: f.key)
        XCTAssertNil(stored)
    }
    func testPresencePublishedOncePerDay() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .sends, sendsStore([("mac", macEntry())]), key: f.key)
        await f.engine.syncNow()
        let own = try await f.transport.value(accountA, .sends, key: f.key)?["devices"]?[f.state.state.deviceId]
        XCTAssertEqual(own?["name"], .string(ThisDevice.name))
        XCTAssertEqual(own?["platform"], .string("ios"))
        await f.engine.syncNow()
        let puts = await requestCount(f.transport, "PUT", suffix: "/sends")
        XCTAssertEqual(puts, 1, "an unchanged presence entry is not republished within a day")
    }
    func testSendPutsImmediatelyToAPresenceOnlyTarget() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .sends, sendsStore([("mac", macEntry())]), key: f.key)
        await f.engine.syncNow()
        XCTAssertEqual(f.engine.sendTargets.map(\.id), ["mac"], "a device that shares no tabs is still a target")
        let result = await f.engine.send(url: "https://example.org/a", title: "A", to: "mac")
        XCTAssertEqual(result, .sent)
        let items = try await f.transport.value(accountA, .sends, key: f.key)?["devices"]?[f.state.state.deviceId]?["items"]?.array ?? []
        XCTAssertEqual(items.map { $0["to"]?.string }, ["mac"])
        XCTAssertEqual(items.first?["url"], .string("https://example.org/a"))
    }
    func testSendRetries409KeepingOtherEntries() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .sends, sendsStore([("mac", macEntry())]), key: f.key)
        await f.engine.syncNow()
        await f.transport.fail("PUT", "v1/blob/\(accountA)/sends", statuses: [409])
        let result = await f.engine.send(url: "https://example.org/b", title: "B", to: "mac")
        XCTAssertEqual(result, .sent)
        let devices = try await f.transport.value(accountA, .sends, key: f.key)?["devices"]
        XCTAssertNotNil(devices?["mac"])
        XCTAssertEqual(devices?[f.state.state.deviceId]?["items"]?.array.count, 1)
    }
    func testSendOnOldWorkerReportsUnavailable() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .session, session("desktop-a"), key: f.key)
        await f.transport.retire(.sends)
        await f.engine.syncNow()
        XCTAssertNil(f.state.state.lastError, "an older Worker never makes the pass fail")
        XCTAssertEqual(f.state.state.lastSyncedAt, now)
        XCTAssertEqual(f.engine.sendTargets.map(\.id), ["desktop-a"])
        let result = await f.engine.send(url: "https://example.org/c", title: "C", to: "desktop-a")
        XCTAssertEqual(result, .unavailable)
        let puts = await requestCount(f.transport, "PUT", suffix: "/sends")
        XCTAssertEqual(puts, 0)
        XCTAssertNil(f.state.load(.sends)?["devices"]?[f.state.state.deviceId]?["items"]?.array.first)
    }
    func testSendRefusesThisDeviceAndUnknownDevices() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .sends, sendsStore([("mac", macEntry())]), key: f.key)
        await f.engine.syncNow()
        let toSelf = await f.engine.send(url: "https://example.org/", title: "", to: f.state.state.deviceId)
        XCTAssertEqual(toSelf, .invalid)
        let toNobody = await f.engine.send(url: "https://example.org/", title: "", to: "nobody")
        XCTAssertEqual(toNobody, .invalid)
        let notHttp = await f.engine.send(url: "file:///etc/hosts", title: "", to: "mac")
        XCTAssertEqual(notHttp, .invalid)
    }
    func testDismissSurvivesRepullAndRelaunch() async throws {
        let f = try await make()
        let own = f.state.state.deviceId
        try await f.transport.install(accountA, .sends, sendsStore([("mac", macEntry(items: [sentItem("p1", to: own), sentItem("p2", to: "pc")]))]), key: f.key)
        await f.engine.syncNow()
        XCTAssertEqual(f.engine.inbox.map(\.id), ["p1"])
        XCTAssertEqual(f.engine.inbox.first?.fromName, "Mac")
        f.engine.dismiss("p1")
        XCTAssertTrue(f.engine.inbox.isEmpty)
        await f.engine.syncNow()
        XCTAssertTrue(f.engine.inbox.isEmpty, "a re-pull does not bring it back")
        let relaunched = SyncEngine(state: SyncStateStore(directory: f.directory), secrets: f.secrets, client: SyncWorkerClient(transport: f.transport), clock: { self.now }, settingsSink: { _ in }, tabsSource: { [] })
        XCTAssertTrue(relaunched.inbox.isEmpty)
    }
    func testSwitchAccountClearsInbox() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .sends, sendsStore([("mac", macEntry(items: [sentItem("p1", to: f.state.state.deviceId)]))]), key: f.key)
        await f.engine.syncNow()
        XCTAssertEqual(f.engine.inbox.count, 1)
        try await f.transport.install(accountB, .settings, settings("dark"), key: f.key)
        _ = await f.engine.switchWithCode(try code(accountB, key: f.key))
        XCTAssertTrue(f.engine.inbox.isEmpty)
        XCTAssertTrue(f.engine.sendTargets.isEmpty)
    }
    // Every device announces itself (Settings → Sync's device list): a phone
    // that doesn't share tabs publishes its presence into an existing tab list.
    func testNotSharingAnnouncesPresenceIntoAnExistingTabList() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .session, session("desktop-a"), key: f.key)
        await f.engine.syncNow()
        let devices = try await f.transport.value(accountA, .session, key: f.key)?["devices"]
        let own = devices?[f.state.state.deviceId]
        XCTAssertEqual(own?["tabs"], .array([]))
        XCTAssertNotEqual(own?["retracted"], .bool(true))
        XCTAssertNotNil(devices?["desktop-a"])
        // Unchanged presence is not uploaded again on the next pass.
        let before = await putCount(f.transport, suffix: "/session")
        await f.engine.syncNow()
        let after = await putCount(f.transport, suffix: "/session")
        XCTAssertEqual(after, before)
    }
    func testDisableRetractsPresenceFromTheTabList() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .session, session("desktop-a"), key: f.key)
        await f.engine.syncNow()
        let own = f.state.state.deviceId
        _ = await f.engine.disable()
        let devices = try await f.transport.value(accountA, .session, key: f.key)?["devices"]
        XCTAssertEqual(devices?[own]?["retracted"], .bool(true))
        XCTAssertNotNil(devices?["desktop-a"])
    }
    func testDisablePublishesSendsRetraction() async throws {
        let f = try await make()
        let own = f.state.state.deviceId
        try await f.transport.install(accountA, .sends, sendsStore([("mac", macEntry())]), key: f.key)
        await f.engine.syncNow()
        _ = await f.engine.disable()
        let devices = try await f.transport.value(accountA, .sends, key: f.key)?["devices"]
        XCTAssertEqual(devices?[own]?["retracted"], .bool(true))
        XCTAssertNotNil(devices?["mac"])
        XCTAssertTrue(f.engine.inbox.isEmpty)
        XCTAssertNil(f.state.load(.sends))
    }

}

// MARK: The change check's remembered versions (design 2026-11-02)
extension SyncEngineTests {
    func testAPassRemembersEachFixedStoresVersion() async throws {
        let f = try await make()
        await f.engine.syncNow()
        XCTAssertEqual(f.engine.seenVersions["settings"], .some("1"), "the settings read")
        XCTAssertEqual(f.engine.seenVersions["bookmarks"], .some(nil), "a store not on the Worker is remembered as absent")
        addFavorite(f.engine, "https://fav.example/")
        await f.engine.syncNow()
        XCTAssertEqual(f.engine.seenVersions["bookmarks"], .some("1"), "the version this phone's own upload got")
    }
    func testAnotherAccountOrSyncOffStartsEmpty() async throws {
        let f = try await make()
        await f.engine.syncNow()
        XCTAssertFalse(f.engine.seenVersions.isEmpty)
        try f.state.update { $0.accountId = accountB }
        XCTAssertTrue(f.engine.seenVersions.isEmpty, "versions belong to the account that read them")
        try f.state.update { $0.accountId = accountA }
        _ = await f.engine.disable()
        XCTAssertTrue(f.engine.seenVersions.isEmpty)
        XCTAssertNil(f.state.state.seenVersions)
    }
}

// MARK: A pass over only the stores that changed (design 2026-11-02)
extension SyncEngineTests {
    func testOnlySettingsReadsOneStore() async throws {
        let f = try await make()
        try await f.transport.install(accountA, .bookmarks, .object([("items", .array([])), ("tombstones", .array([]))]), key: f.key)
        try await f.transport.install(accountA, .settings, settings("dark", at: 200), key: f.key)
        await f.engine.syncNow(only: [.settings])
        let requests = await f.transport.records()
        XCTAssertEqual(requests.map(\.method), ["GET"])
        XCTAssertEqual(requests.map(\.path), ["v1/blob/\(accountA)/settings"])
        XCTAssertEqual(f.state.load(.settings)?["values"]?["theme"], .string("dark"), "what it read is applied")
        XCTAssertEqual(f.engine.seenVersions.keys.sorted(), ["settings"])
        XCTAssertNil(f.state.state.lastError)
    }
    func testAPassOverOptionalStoresKeepsTheSyncStatus() async throws {
        let f = try await make()
        try f.state.update { $0.lastError = "server"; $0.lastSyncedAt = 5 }
        await f.engine.syncNow(only: [.icons])
        XCTAssertEqual(f.state.state.lastError, "server", "only a required store can clear an error")
        XCTAssertEqual(f.state.state.lastSyncedAt, 5)
    }
    func testAMissingSettingsEndsTheAccountOnlyWhenSettingsWasRead() async throws {
        let f = try await make()
        await f.transport.remove(accountA, .settings)
        await f.engine.syncNow(only: [.bookmarks])
        XCTAssertNil(f.state.state.lastError, "a pass that didn't read settings can't tell")
        await f.engine.syncNow(only: [.settings])
        XCTAssertEqual(f.state.state.lastError, SyncError.accountGone.code)
    }
    func testAPhoneEditStillGoesOutInAFullPass() async throws {
        let f = try await make()
        addFavorite(f.engine, "https://fav.example/")
        await f.engine.syncNow(only: [.settings])
        let before = try await f.transport.value(accountA, .bookmarks, key: f.key)
        XCTAssertNil(before, "a store not read is never written")
        XCTAssertEqual(f.engine.favorites.map(\.url), ["https://fav.example/"], "and the phone's copy stays")
        await f.engine.syncNow()
        let after = try await f.transport.value(accountA, .bookmarks, key: f.key)
        XCTAssertEqual(favoriteURLs(after), ["https://fav.example/"])
    }
}
