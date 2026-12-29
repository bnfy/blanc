import Foundation

/// Links another app hands Blanc (M18 §6, the default-browser prerequisite):
/// each http(s) link opens in a new, ordinary tab. On a cold launch a link can
/// arrive before `BlancApp` has made its `TabsManager`, so it waits here and
/// opens once the manager exists. The Glance introduction waits in the same queue. The desktop's
/// pairing QR (`https://blanc.day/pair#CODE`, design 2026-10-28 §7.3) is never
/// opened: its code waits for Blanc to ask the person first.
struct IncomingLinks {
    // Match the entire custom URL. No caller-supplied page, query or fragment
    // may pass through to an internal document.
    private static func isGlanceIntro(_ url: URL) -> Bool {
        url.absoluteString.lowercased() == "blanc-events://glance"
    }

    private struct Link {
        let url: URL
        let shared: Bool

        func open(in manager: TabsManager) {
            if isGlanceIntro(url) {
                manager.openGlanceIntro()
            } else {
                manager.openIncomingLink(url, allowAppRedirect: !shared)
            }
        }
    }

    private var queue: [Link] = []
    var pending: [URL] { queue.map(\.url) }
    private(set) var pairCode: String?

    static func accepts(_ url: URL) -> Bool {
        SharedLink.isWebURL(url) || isGlanceIntro(url)
    }

    mutating func receive(_ url: URL, into manager: TabsManager?) {
        // A link shared to Blanc arrives inside a blanc-share: link (M18 §8).
        let shared = SharedLink.fromShareURL(url)
        let url = shared ?? url
        guard Self.accepts(url) else { return }
        if let code = PairLink.code(from: url) { pairCode = code; return }
        // Choosing Blanc in Share is an explicit request to stay in Blanc.
        let link = Link(url: url, shared: shared != nil)
        if let manager { link.open(in: manager) } else { queue.append(link) }
    }

    /// The pairing code a link carried, once.
    mutating func takePairCode() -> String? {
        defer { pairCode = nil }
        return pairCode
    }

    /// Opens what arrived before the manager existed, in arrival order.
    mutating func flush(into manager: TabsManager) {
        for link in queue { link.open(in: manager) }
        queue = []
    }
}
