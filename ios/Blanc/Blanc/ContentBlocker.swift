import Foundation
import Observation
import WebKit

protocol RuleListStoring {
    func lookupRuleList(
        forIdentifier identifier: String,
        found: @escaping (Bool) -> Void
    )
    func compileRuleList(
        forIdentifier identifier: String,
        encodedContentRuleList: String,
        completed: @escaping (Bool) -> Void
    )
    func availableRuleListIdentifiers(_ completion: @escaping ([String]) -> Void)
    func removeRuleList(forIdentifier identifier: String)
}

protocol RuleListAttaching: AnyObject {
    func attachContentBlockingRules(from blocker: ContentBlocker)
}

extension WKWebView: RuleListAttaching {
    func attachContentBlockingRules(from blocker: ContentBlocker) {
        guard let ruleList = blocker.compiledRuleList else { return }
        configuration.userContentController.add(ruleList)
        reload()
    }
}

final class WKRuleListStoreAdapter: RuleListStoring {
    private let store = WKContentRuleListStore.default()
    weak var blocker: ContentBlocker?

    func lookupRuleList(
        forIdentifier identifier: String,
        found: @escaping (Bool) -> Void
    ) {
        store?.lookUpContentRuleList(forIdentifier: identifier) { [weak self] ruleList, _ in
            // WKContentRuleListStore — unlike WKWebView and its navigation delegate,
            // which the SDK marks @MainActor — does not annotate its completion as
            // main-actor, yet WebKit does invoke it on the main thread. ContentBlocker's
            // state (isReady/pendingTargets/compiledRuleList) is main-actor-isolated and
            // read by SwiftUI, so assert that isolation before touching it rather than
            // mutating observable state from a nominally non-isolated context.
            MainActor.assumeIsolated {
                if let ruleList {
                    self?.blocker?.compiledRuleList = ruleList
                    found(true)
                } else {
                    found(false)
                }
            }
        }
    }

    func compileRuleList(
        forIdentifier identifier: String,
        encodedContentRuleList: String,
        completed: @escaping (Bool) -> Void
    ) {
        store?.compileContentRuleList(
            forIdentifier: identifier,
            encodedContentRuleList: encodedContentRuleList
        ) { [weak self] ruleList, error in
            MainActor.assumeIsolated {
                if let ruleList {
                    self?.blocker?.compiledRuleList = ruleList
                    completed(true)
                } else {
                    if let error { print("ContentBlocker compile error: \(error)") }
                    completed(false)
                }
            }
        }
    }

    func availableRuleListIdentifiers(_ completion: @escaping ([String]) -> Void) {
        guard let store else { return completion([]) }
        store.getAvailableContentRuleListIdentifiers { identifiers in
            MainActor.assumeIsolated {
                completion(identifiers ?? [])
            }
        }
    }

    func removeRuleList(forIdentifier identifier: String) {
        store?.removeContentRuleList(forIdentifier: identifier) { error in
            if let error { print("ContentBlocker remove error for \(identifier): \(error)") }
        }
    }
}

@Observable
final class ContentBlocker {
    /// A *weakly*-held queued attach target. Web views waiting on the cold-compile
    /// window must not be pinned by the blocker: a tab closed mid-compile has to be
    /// able to deallocate, and a terminal compile failure must not leak the whole
    /// queue for the app's lifetime.
    private struct WeakTarget {
        weak var target: RuleListAttaching?
    }

    var isReady = false
    /// Runtime blocking toggle (Settings → adblock). Gates *attachment* only;
    /// the engine is still compiled at launch so a later enable has a ready list.
    var enabled: Bool = true

    @ObservationIgnored var compiledRuleList: WKContentRuleList?
    @ObservationIgnored private let store: RuleListStoring
    @ObservationIgnored private var pendingTargets: [WeakTarget] = []

    init(store: RuleListStoring = WKRuleListStoreAdapter()) {
        self.store = store
        if let adapter = store as? WKRuleListStoreAdapter {
            adapter.blocker = self
        }
    }

    /// Returns the blocklist version plus a *lazy* loader for the rule JSON.
    /// Only the tiny `blocklist.meta.json` is read eagerly; the multi-megabyte
    /// `blocklist.json` is read only if `prepare` misses the compiled cache, so
    /// a warm launch never pays a large synchronous file read on the main thread.
    static func loadBundledBlocklist(in bundle: Bundle = .main) -> (version: String, loadJSON: () -> String?)? {
        guard let generatedDir = bundle.resourceURL?.appendingPathComponent("generated") else { return nil }

        let metaURL = generatedDir.appendingPathComponent("blocklist.meta.json")
        guard let metaData = try? Data(contentsOf: metaURL),
              let meta = try? JSONSerialization.jsonObject(with: metaData) as? [String: Any],
              let version = meta["version"] as? String else { return nil }

        let jsonURL = generatedDir.appendingPathComponent("blocklist.json")
        return (version, { try? String(contentsOf: jsonURL, encoding: .utf8) })
    }

    /// Compiled Blanc blocklists other than `current`. Each one is a full compiled
    /// copy of an older blocklist (about 50 MB) that no launch looks up again.
    /// Blanc names compiled lists by their blocklist version, the first eight
    /// lowercase hex digits of the rules' SHA-256 (`adblock/build.mjs`); anything
    /// else in the store, such as WebKit's own
    /// `com.apple.WebPrivacy.ResourceMonitorURLsRuleList`, is left alone.
    static func staleRuleListIdentifiers(in identifiers: [String], current: String) -> [String] {
        identifiers.filter { identifier in
            identifier != current
                && identifier.count == 8
                && identifier.allSatisfy { ("0"..."9").contains($0) || ("a"..."f").contains($0) }
        }
    }

    func prepare(version: String, jsonProvider: @escaping () -> String?) {
        store.lookupRuleList(forIdentifier: version) { [weak self] found in
            guard let self else { return }
            if found {
                self.isReady = true
                self.drainPending()
                self.removeStaleRuleLists(keeping: version)
            } else if let jsonString = jsonProvider() {
                self.compile(version: version, jsonString: jsonString)
            }
        }
    }

    func attach(to target: RuleListAttaching) {
        guard enabled else { return }
        if isReady {
            target.attachContentBlockingRules(from: self)
        } else {
            pendingTargets.append(WeakTarget(target: target))
        }
    }

    /// Removes `target` from the pending queue — called when a tab closes during the
    /// compile window so its detached web view never receives a pointless add-rules +
    /// reload on drain. `closeTab` calls this with the web view still alive (before the
    /// tab is dropped), so an identity match is sufficient; `drainPending` separately
    /// skips any box whose target deallocated while queued.
    func cancelPending(for target: RuleListAttaching) {
        pendingTargets.removeAll { $0.target === target }
    }

    /// Toggles request blocking at runtime (Settings). Disabling clears the
    /// pending-attach queue so a later re-enable during the cold-compile window
    /// produces exactly one attachment per tab, not a stale duplicate.
    func setEnabled(_ newValue: Bool) {
        enabled = newValue
        if !newValue {
            pendingTargets.removeAll()
        }
    }

    private func compile(version: String, jsonString: String) {
        store.compileRuleList(
            forIdentifier: version,
            encodedContentRuleList: jsonString
        ) { [weak self] success in
            guard let self else { return }
            guard success else {
                // Terminal failure: drop the queue so it can't leak for the app's lifetime.
                self.pendingTargets.removeAll()
                return
            }
            self.isReady = true
            self.drainPending()
            self.removeStaleRuleLists(keeping: version)
        }
    }

    /// Called only after `version` is ready, so nothing is removed when the new
    /// list fails to compile.
    private func removeStaleRuleLists(keeping version: String) {
        store.availableRuleListIdentifiers { [store] identifiers in
            for identifier in ContentBlocker.staleRuleListIdentifiers(in: identifiers, current: version) {
                store.removeRuleList(forIdentifier: identifier)
            }
        }
    }

    private func drainPending() {
        let boxes = pendingTargets
        pendingTargets.removeAll()
        guard enabled else { return }
        for box in boxes {
            // Skip any target that deallocated while queued (e.g. a tab closed mid-compile).
            box.target?.attachContentBlockingRules(from: self)
        }
    }
}
