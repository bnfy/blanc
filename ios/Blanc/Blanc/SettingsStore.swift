import Foundation
import Observation
import SwiftUI
import UIKit

/// A private tab always uses the private theme, whatever the appearance setting.
func resolvedTheme(preference: BlancThemePreference, systemScheme: ColorScheme, isPrivate: Bool = false) -> BlancTheme {
    if isPrivate { return .privateBrowsing }
    switch preference {
    case .system: return systemScheme == .dark ? .dark : .light
    case .light: return .light
    case .dark: return .dark
    }
}

@Observable
final class SettingsStore {
    private(set) var theme: BlancThemePreference = BlancSettingsDefaults.theme
    /// The Blanc 2.0 palette (Blanc, Champagne, …), synced as `visualTheme`.
    /// Separate from `theme`, which is Light, Dark or System.
    private(set) var visualTheme: BlancVisualTheme = BlancSettingsDefaults.visualTheme
    /// A stored theme id this build doesn't know (a newer app wrote it): kept
    /// as written until the person picks one here, and never applied.
    private var unrecognizedVisualTheme: String?
    private(set) var searchEngine: BlancSearchEngine = BlancSettingsDefaults.searchEngine
    private(set) var adblockEnabled: Bool = BlancSettingsDefaults.adblockEnabled
    /// Sites where Blanc Blocker is off (desktop's `adblockExceptions`).
    private(set) var adblockExceptions: [String] = []

    private(set) var newtabLayout: BlancStartPageLayout = MobileStartPageDefaults.layout
    /// The launch ping's consent (desktop's `usagePing`, F21): `nil` until the
    /// person saves or skips the walkthrough's privacy step, and an unsaved
    /// choice means no ping (M18 §3.3). The switch shows the schema default.
    private(set) var usagePing: Bool?
    var usagePingShown: Bool { usagePing ?? BlancSettingsDefaults.usagePing }
    /// The walkthrough version this phone has finished (M18 §3.3);
    /// device-local, never synced.
    private(set) var walkthroughCompletedVersion = 0
    /// Whether the Island tucks away while a page scrolls down; off keeps it
    /// always on screen. iPhone-only and device-local, never synced (D11).
    private(set) var islandTucksOnScroll = true
    /// Back and Forward on the iPhone Island, after the address; off shows
    /// Reload there instead. On by default, device-local, never synced.
    private(set) var islandBackForward = true
    /// Sites an iPad asks for their phone layout (Request Mobile Website),
    /// hosts as in `adblockExceptions`. Device-local, never synced.
    private(set) var mobileSites: [String] = []
    /// The Island along the bottom of the screen (the default) or the top.
    /// iPhone-only and device-local, never synced (D11).
    private(set) var islandPosition: IslandPosition = .bottom
    /// Launches counted toward the one-time tip that teaches the Island's swipe
    /// up to the tab grid; -1 once it was shown or the grid was opened first.
    /// Device-local, never synced.
    private(set) var tabGridTipLaunches = 0

    /// Search suggestions in the palette (F5), device-local and never synced.
    /// Like `usagePing`, `nil` until the person saves or skips the
    /// walkthrough's privacy step or sets it in Settings → Privacy, and an
    /// unsaved choice sends nothing. A phone that finished the walkthrough
    /// before it asked is shown the privacy step once more
    /// (`WalkthroughFlow.version` 2). The walkthrough's switch shows the
    /// schema default.
    private(set) var searchSuggestions: Bool?
    var searchSuggestionsShown: Bool { searchSuggestions ?? BlancSettingsDefaults.searchSuggestions }
    /// Whether typed text may go to the search provider at all.
    var searchSuggestionsOn: Bool { searchSuggestions == true }

    @ObservationIgnored private let fileURL: URL
    @ObservationIgnored private var unknownKeys: [String: Any] = [:]
    @ObservationIgnored private var saveWork: DispatchWorkItem?
    @ObservationIgnored private var backgroundObserver: Any?

    /// The saved appearance, read without making a store (a store saves on
    /// backgrounding), for the launch frame before the window's manager exists.
    private static func storedPalette(_ dict: [String: Any]) -> BlancVisualTheme? {
        guard let raw = dict["visualTheme"] as? String else { return nil }
        if raw == "champagne", dict["blancThemeMigrated"] as? Bool != true { return .golden }
        return BlancVisualTheme(syncValue: raw)
    }

    static func savedAppearance(directory: URL? = nil) -> (theme: BlancThemePreference, visualTheme: BlancVisualTheme) {
        let dir = directory ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        let dict = (try? Data(contentsOf: dir.appendingPathComponent("settings.json")))
            .flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
        return ((dict["theme"] as? String).flatMap(BlancThemePreference.init(rawValue:)) ?? BlancSettingsDefaults.theme,
                storedPalette(dict) ?? BlancSettingsDefaults.visualTheme)
    }

    init(directory: URL? = nil) {
        let dir = directory ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        self.fileURL = dir.appendingPathComponent("settings.json")
        load()
        backgroundObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didEnterBackgroundNotification,
            object: nil, queue: .main
        ) { [weak self] _ in
            self?.flush()
        }
    }

    deinit {
        if let obs = backgroundObserver {
            NotificationCenter.default.removeObserver(obs)
        }
    }

    /// The single mutation path. Applies whichever fields are non-nil and
    /// schedules the debounced save — so no caller can change a setting
    /// without persisting it. Properties stay `private(set)` so SwiftUI can
    /// still observe reads.
    func update(theme: BlancThemePreference? = nil,
                visualTheme: BlancVisualTheme? = nil,
                searchEngine: BlancSearchEngine? = nil,
                adblockEnabled: Bool? = nil,
                adblockExceptions: [String]? = nil,
                newtabLayout: BlancStartPageLayout? = nil,
                usagePing: Bool? = nil,
                walkthroughCompletedVersion: Int? = nil,
                islandTucksOnScroll: Bool? = nil,
                islandBackForward: Bool? = nil,
                islandPosition: IslandPosition? = nil,
                searchSuggestions: Bool? = nil,
                tabGridTipLaunches: Int? = nil) {
        if let theme { self.theme = theme }
        if let visualTheme { self.visualTheme = visualTheme; unrecognizedVisualTheme = nil }
        if let searchEngine { self.searchEngine = searchEngine }
        if let adblockEnabled { self.adblockEnabled = adblockEnabled }
        if let adblockExceptions {
            var seen = Set<String>()
            self.adblockExceptions = adblockExceptions.compactMap(AdblockExceptions.normalize).filter { seen.insert($0).inserted }
        }
        if let newtabLayout { self.newtabLayout = newtabLayout }
        if let usagePing { self.usagePing = usagePing }
        if let walkthroughCompletedVersion { self.walkthroughCompletedVersion = walkthroughCompletedVersion }
        if let islandTucksOnScroll { self.islandTucksOnScroll = islandTucksOnScroll }
        if let islandBackForward { self.islandBackForward = islandBackForward }
        if let islandPosition { self.islandPosition = islandPosition }
        if let searchSuggestions { self.searchSuggestions = searchSuggestions }
        if let tabGridTipLaunches { self.tabGridTipLaunches = tabGridTipLaunches }
        scheduleSave()
    }

    func flush() {
        saveWork?.cancel()
        saveWork = nil
        save()
    }

    #if DEBUG
    var testFileURL: URL { fileURL }
    #endif

    private func load() {
        guard let data = try? Data(contentsOf: fileURL),
              let dict = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return }

        if let raw = dict["theme"] as? String, let v = BlancThemePreference(rawValue: raw) {
            theme = v
        }
        if let raw = dict["visualTheme"] as? String {
            if let v = Self.storedPalette(dict) { visualTheme = v } else { unrecognizedVisualTheme = raw }
        }
        if let raw = dict["searchEngine"] as? String, let v = BlancSearchEngine(rawValue: raw) {
            searchEngine = v
        }
        if let v = dict["adblockEnabled"] as? Bool {
            adblockEnabled = v
        }
        if let list = dict["adblockExceptions"] as? [String] {
            var seen = Set<String>()
            adblockExceptions = list.compactMap(AdblockExceptions.normalize).filter { seen.insert($0).inserted }
        }

        if let raw = dict["newtabLayout"] as? String, let value = BlancStartPageLayout(rawValue: raw) {
            newtabLayout = value
        }

        if let v = dict["usagePing"] as? Bool { usagePing = v }
        if let v = dict["walkthroughCompletedVersion"] as? Int { walkthroughCompletedVersion = v }
        if let v = dict["islandTucksOnScroll"] as? Bool { islandTucksOnScroll = v }
        if let v = dict["islandBackForward"] as? Bool { islandBackForward = v }
        if let list = dict["mobileSites"] as? [String] { mobileSites = list.compactMap(AdblockExceptions.normalize) }
        if let raw = dict["islandPosition"] as? String, let v = IslandPosition(rawValue: raw) { islandPosition = v }
        if let v = dict["searchSuggestions"] as? Bool { searchSuggestions = v }
        if let v = dict["tabGridTipLaunches"] as? Int { tabGridTipLaunches = v }

        // `islandHistoryButtons` (off by default) is retired for
        // `islandBackForward` (on by default), so a phone that never touched the
        // old switch gets the arrows; listing it here drops it at the next save.
        let knownKeys: Set<String> = ["theme", "visualTheme", "blancThemeMigrated", "searchEngine", "adblockEnabled", "adblockExceptions", "newtabLayout",
                                      "usagePing", "walkthroughCompletedVersion", "islandTucksOnScroll", "islandPosition",
                                      "searchSuggestions", "islandBackForward", "islandHistoryButtons", "mobileSites",
                                      "tabGridTipLaunches"]
        for (key, value) in dict where !knownKeys.contains(key) {
            unknownKeys[key] = value
        }

        // Commit just the migration, without a sync edit or normalizing other fields.
        // If interrupted, the next launch safely resolves the original value again.
        if dict["visualTheme"] as? String == "champagne", dict["blancThemeMigrated"] as? Bool != true {
            var upgraded = dict
            upgraded["visualTheme"] = visualTheme.rawValue
            upgraded["blancThemeMigrated"] = true
            write(upgraded)
        }
    }

    /// A saved site takes in its subdomains: its phone layout often lives on
    /// m.example.com, and asking there for the desktop site would send it back.
    static func site(_ site: String, covers host: String) -> Bool {
        host == site || host.hasSuffix("." + site)
    }

    /// One site taking in the other either way: a choice on example.com also
    /// replaces one made on m.example.com, which its redirect would reach.
    static func sameSite(_ a: String, _ b: String) -> Bool {
        site(a, covers: b) || site(b, covers: a)
    }

    func setMobileSite(_ host: String, mobile: Bool) {
        mobileSites.removeAll { Self.sameSite($0, host) }
        if mobile { mobileSites.append(host) }
        scheduleSave()
    }

    private func scheduleSave() {
        saveWork?.cancel()
        let work = DispatchWorkItem { [weak self] in self?.save() }
        saveWork = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.25, execute: work)
    }

    private func save() {
        var dict: [String: Any] = unknownKeys
        dict["newtabLayout"] = newtabLayout.rawValue
        dict["theme"] = theme.rawValue
        dict["visualTheme"] = unrecognizedVisualTheme ?? visualTheme.rawValue
        dict["blancThemeMigrated"] = true
        dict["searchEngine"] = searchEngine.rawValue
        dict["adblockEnabled"] = adblockEnabled
        dict["adblockExceptions"] = adblockExceptions
        if let usagePing { dict["usagePing"] = usagePing }
        dict["walkthroughCompletedVersion"] = walkthroughCompletedVersion
        dict["islandTucksOnScroll"] = islandTucksOnScroll
        dict["islandBackForward"] = islandBackForward
        dict["mobileSites"] = mobileSites
        dict["islandPosition"] = islandPosition.rawValue
        if let searchSuggestions { dict["searchSuggestions"] = searchSuggestions }
        dict["tabGridTipLaunches"] = tabGridTipLaunches

        write(dict)
    }

    private func write(_ dict: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: dict, options: [.sortedKeys]) else { return }
        // `.atomic` writes to a sibling temp file and renames it into place —
        // creating settings.json on first run and replacing it thereafter.
        // (A hand-rolled replaceItemAt throws when the file doesn't exist yet.)
        try? data.write(to: fileURL, options: .atomic)
    }
}
