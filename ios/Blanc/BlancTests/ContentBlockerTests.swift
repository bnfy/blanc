import XCTest
import WebKit
@testable import Blanc

final class ContentBlockerTests: XCTestCase {

    // MARK: - Fakes

    final class FakeRuleListStore: RuleListStoring {
        var lookupResult: Bool = false
        var compileResult: Bool = true
        /// Identifiers the store reports as compiled, as WebKit's store would list them.
        var availableIdentifiers: [String] = []
        private(set) var removedIdentifiers: [String] = []
        private var lookupCallback: ((Bool) -> Void)?
        private var compileCallback: ((Bool) -> Void)?

        func lookupRuleList(
            forIdentifier identifier: String,
            found: @escaping (Bool) -> Void
        ) {
            if lookupResult {
                found(true)
            } else {
                lookupCallback = found
            }
        }

        func compileRuleList(
            forIdentifier identifier: String,
            encodedContentRuleList: String,
            completed: @escaping (Bool) -> Void
        ) {
            if compileResult {
                completed(true)
            } else {
                compileCallback = completed
            }
        }

        func availableRuleListIdentifiers(_ completion: @escaping ([String]) -> Void) {
            completion(availableIdentifiers)
        }

        func removeRuleList(forIdentifier identifier: String) {
            removedIdentifiers.append(identifier)
        }

        func flushCompile() {
            compileCallback?(true)
            compileCallback = nil
        }

        /// Fires a *terminal* compile failure — the real store calls `completed(false)`
        /// when WebKit rejects the rule list (e.g. `WKErrorDomain` 6). Distinct from
        /// `compileResult = false`, which only defers a later *success* via `flushCompile()`.
        func failCompile() {
            compileCallback?(false)
            compileCallback = nil
        }

        func flushLookup(found: Bool) {
            lookupCallback?(found)
            lookupCallback = nil
        }
    }

    final class FakeAttachTarget: RuleListAttaching {
        var attachCount = 0
        func attachContentBlockingRules(from blocker: ContentBlocker) {
            attachCount += 1
        }
    }

    // MARK: - Unit Tests

    func testCacheHitSetsReady() {
        let store = FakeRuleListStore()
        store.lookupResult = true
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        XCTAssertTrue(blocker.isReady)
    }

    func testCacheMissSetsReadyAfterCompile() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        XCTAssertFalse(blocker.isReady)

        store.flushLookup(found: false)
        XCTAssertFalse(blocker.isReady)

        store.flushCompile()
        XCTAssertTrue(blocker.isReady)
    }

    func testAttachImmediatelyWhenReady() {
        let store = FakeRuleListStore()
        store.lookupResult = true
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        let target = FakeAttachTarget()
        blocker.attach(to: target)

        XCTAssertEqual(target.attachCount, 1)
    }

    func testAttachEnqueuesAndDrainsAfterCompile() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        let target1 = FakeAttachTarget()
        let target2 = FakeAttachTarget()
        blocker.attach(to: target1)
        blocker.attach(to: target2)

        XCTAssertEqual(target1.attachCount, 0)
        XCTAssertEqual(target2.attachCount, 0)

        store.flushLookup(found: false)
        store.flushCompile()

        XCTAssertEqual(target1.attachCount, 1)
        XCTAssertEqual(target2.attachCount, 1)
    }

    func testAttachAfterReadyDoesNotEnqueue() {
        let store = FakeRuleListStore()
        store.lookupResult = true
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        let target = FakeAttachTarget()
        blocker.attach(to: target)
        blocker.attach(to: target)

        XCTAssertEqual(target.attachCount, 2)
    }

    func testCacheHitDoesNotLoadJSON() {
        let store = FakeRuleListStore()
        store.lookupResult = true
        let blocker = ContentBlocker(store: store)

        var providerCalls = 0
        blocker.prepare(version: "abc", jsonProvider: {
            providerCalls += 1
            return "[]"
        })

        // On a warm cache the multi-MB rule JSON must never be read.
        XCTAssertEqual(providerCalls, 0)
        XCTAssertTrue(blocker.isReady)
    }

    func testCacheMissLoadsJSONOnce() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = true
        let blocker = ContentBlocker(store: store)

        var providerCalls = 0
        blocker.prepare(version: "abc", jsonProvider: {
            providerCalls += 1
            return "[]"
        })

        // The fake defers the lookup result until flushed (mirrors the async store).
        XCTAssertEqual(providerCalls, 0)

        store.flushLookup(found: false)

        // Miss → provider read exactly once, then compiled.
        XCTAssertEqual(providerCalls, 1)
        XCTAssertTrue(blocker.isReady)
    }

    // MARK: - Failure & lifetime

    func testCompileFailureLeavesNotReadyAndDoesNotRetainQueuedTargets() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false   // defer the compile completion
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        weak var weakTarget: FakeAttachTarget?
        do {
            let target = FakeAttachTarget()
            weakTarget = target
            blocker.attach(to: target)        // queued while not ready

            store.flushLookup(found: false)   // miss → compile (deferred)
            store.failCompile()               // terminal failure: completed(false)

            XCTAssertFalse(blocker.isReady, "a failed compile must leave the blocker not ready")
            XCTAssertEqual(target.attachCount, 0, "a failed compile must not attach queued targets")
        }
        // After a terminal failure the queue must not pin the web view for the app's lifetime.
        XCTAssertNil(weakTarget, "compile failure must drop queued targets, not retain them")
    }

    func testDeallocatedTargetIsNotRetainedOrAttachedOnDrain() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        weak var weakDoomed: FakeAttachTarget?
        do {
            let doomed = FakeAttachTarget()
            weakDoomed = doomed
            blocker.attach(to: doomed)        // queued while not ready
        }
        // A tab closed mid-compile deallocates its web view; the queue must hold it weakly.
        XCTAssertNil(weakDoomed, "queued targets must be held weakly so a closed tab can deallocate")

        let survivor = FakeAttachTarget()
        blocker.attach(to: survivor)
        store.flushLookup(found: false)
        store.flushCompile()                  // drain: skip the dead box, attach the survivor

        XCTAssertEqual(survivor.attachCount, 1, "drain attaches live targets after skipping a deallocated one")
    }

    func testTargetRemovedBeforeDrainIsNotAttached() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        let removed = FakeAttachTarget()
        let kept = FakeAttachTarget()
        blocker.attach(to: removed)
        blocker.attach(to: kept)

        blocker.cancelPending(for: removed)   // e.g. its tab was closed during the compile window

        store.flushLookup(found: false)
        store.flushCompile()                  // success → drain

        XCTAssertEqual(removed.attachCount, 0, "a target removed before drain must not be attached")
        XCTAssertEqual(kept.attachCount, 1, "targets still queued at drain time are attached")
    }

    // MARK: - Enabled gate

    func testAttachIsNoOpWhenDisabled() {
        let store = FakeRuleListStore()
        store.lookupResult = true
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })
        blocker.setEnabled(false)

        let target = FakeAttachTarget()
        blocker.attach(to: target)
        XCTAssertEqual(target.attachCount, 0)
    }

    func testDrainSkipsWhenDisabled() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        let target = FakeAttachTarget()
        blocker.attach(to: target)
        blocker.setEnabled(false)

        store.flushLookup(found: false)
        store.flushCompile()

        XCTAssertEqual(target.attachCount, 0, "drain must not attach when disabled")
    }

    func testSetEnabledFalseClearsPendingTargets() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        let target = FakeAttachTarget()
        blocker.attach(to: target)
        blocker.setEnabled(false)
        blocker.setEnabled(true)

        store.flushLookup(found: false)
        store.flushCompile()

        XCTAssertEqual(target.attachCount, 0,
            "re-enabling after disable must not drain stale targets (queue was cleared)")
    }

    func testPrepareWhileDisabledReadiesAndReenableAttaches() {
        // A persisted "adblock disabled" launch must still compile the list, so a
        // later enable has a ready engine to attach — otherwise isReady never flips
        // true and tabs queue forever. (TabsManager.init always calls prepare.)
        let store = FakeRuleListStore()
        store.lookupResult = true            // warm cache: prepare → isReady immediately
        let blocker = ContentBlocker(store: store)
        blocker.setEnabled(false)
        blocker.prepare(version: "abc", jsonProvider: { "[]" })

        XCTAssertTrue(blocker.isReady, "prepare must complete even while disabled")

        let target = FakeAttachTarget()
        blocker.attach(to: target)
        XCTAssertEqual(target.attachCount, 0, "attach is a no-op while disabled")

        blocker.setEnabled(true)
        blocker.attach(to: target)
        XCTAssertEqual(target.attachCount, 1, "re-enable after a disabled-launch prepare attaches")
    }

    // MARK: - Stale rule list cleanup

    func testStaleIdentifiersAreOtherBlancVersionsOnly() {
        // WebKit keeps its own lists in the same store (seen in the simulator);
        // only Blanc's eight-hex-digit blocklist versions are ours to remove.
        let stale = ContentBlocker.staleRuleListIdentifiers(
            in: [
                "3db734c6",
                "3e550f81",
                "com.apple.WebPrivacy.ResourceMonitorURLsRuleList",
                "integration-3e550f81",
                "DEADBEEF",
                "0a1b2c3d",
            ],
            current: "3e550f81"
        )

        XCTAssertEqual(stale, ["3db734c6", "0a1b2c3d"])
    }

    func testCacheHitRemovesStaleRuleLists() {
        let store = FakeRuleListStore()
        store.lookupResult = true
        store.availableIdentifiers = ["3db734c6", "3e550f81"]
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "3e550f81", jsonProvider: { "[]" })

        XCTAssertEqual(store.removedIdentifiers, ["3db734c6"])
    }

    func testCompileSuccessRemovesStaleRuleLists() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        store.availableIdentifiers = ["3db734c6", "3e550f81"]
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "3e550f81", jsonProvider: { "[]" })
        store.flushLookup(found: false)

        XCTAssertEqual(store.removedIdentifiers, [], "nothing is removed before the new list is ready")

        store.flushCompile()
        XCTAssertEqual(store.removedIdentifiers, ["3db734c6"])
    }

    func testCompileFailureRemovesNothing() {
        let store = FakeRuleListStore()
        store.lookupResult = false
        store.compileResult = false
        store.availableIdentifiers = ["3db734c6"]
        let blocker = ContentBlocker(store: store)
        blocker.prepare(version: "3e550f81", jsonProvider: { "[]" })
        store.flushLookup(found: false)
        store.failCompile()

        XCTAssertEqual(store.removedIdentifiers, [])
    }

    // MARK: - Integration Test

    func testBundledBlocklistCompilesInWebKit() {
        guard let loaded = ContentBlocker.loadBundledBlocklist() else {
            XCTFail("loadBundledBlocklist returned nil")
            return
        }

        guard let json = loaded.loadJSON() else {
            XCTFail("loadJSON returned nil")
            return
        }

        guard let store = WKContentRuleListStore.default() else {
            XCTFail("WKContentRuleListStore.default() returned nil")
            return
        }

        let exp = expectation(description: "compile bundled blocklist")
        store.compileContentRuleList(
            forIdentifier: "integration-\(loaded.version)",
            encodedContentRuleList: json
        ) { ruleList, error in
            if ruleList == nil {
                XCTFail("Compile failed: \(error?.localizedDescription ?? "unknown")")
            }
            exp.fulfill()
        }

        waitForExpectations(timeout: 120)
    }
}
