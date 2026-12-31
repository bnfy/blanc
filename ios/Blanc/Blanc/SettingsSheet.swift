import SwiftUI
import WebKit

/// Native destinations also serve legacy internal links without creating tabs.
enum SettingsDestination: String, Identifiable, Hashable {
    case root, privacy, sync, startPage
    var id: String { rawValue }
    static func resolve(_ url: URL) -> Self? {
        guard url.scheme?.lowercased() == "blanc", url.host?.lowercased() == "settings" else { return nil }
        switch url.fragment?.lowercased() {
        case "group-sync", "sync": return .sync
        case "group-privacy", "privacy": return .privacy
        case "start-page", "startpage", "group-startpage": return .startPage
        default: return .root
        }
    }
}

/// Shared catalog lookup: native controls use the same translations as pages.
enum SettingsCopy {
    static let aliases: [String: String] = [
        "time-of-day": "ios.settings.timeOfDay",
        "title": "footer.settings",
        "done": "shield.done",
        "browsing": "settings.general.cards.browsing",
        "searchEngine": "settings.general.searchEngine.label",
        "appearance": "settings.general.cards.appearance",
        "theme": "settings.general.theme.label",
        "appIcon": "settings.general.appIconSetting.label",
        "appIconHint": "settings.general.appIconSetting.hint",
        "system": "settings.general.theme.system",
        "light": "settings.general.theme.light",
        "dark": "settings.general.theme.dark",
        "startPage": "settings.general.cards.startPage",
        "on": "settings.trust.on",
        "off": "shield.badge.off",
        "sync": "settings.nav.sync",
        "layout": "newtab.customize.layout",
        "ledger": "newtab.layout.ledger",
        "billboard": "newtab.layout.billboard",
        "shelf": "newtab.layout.shelf",
        "tally": "newtab.layout.tally",
        "wallpaper": "newtab.customize.wallpaperHeading",
        "clock": "newtab.customize.clockHeading",
        "sunrise": "settings.general.surfaceStyle.sunrise",
        "color": "groupMenu.colorLabel",
        "fill": "newtab.wallpaper.fillLabel",
        "soft": "newtab.wallpaper.fillSoft",
        "solid": "newtab.clock.solid",
        "gradient": "newtab.wallpaper.fillGradient",
        "auto": "settings.trust.dnsAuto",
        "spotlight": "newtab.wallpaper.styleSpotlight",
        "wash": "newtab.wallpaper.styleLabel",
        "font": "newtab.clock.font",
        "flex": "newtab.clock.font.flex",
        "weight": "newtab.clock.weight",
        "height": "newtab.clock.height",
        "tone": "newtab.clock.tone",
        "style": "newtab.clock.style",
        "glass": "newtab.clock.glass",
        "sage": "spaces.color.sage",
        "sky": "spaces.color.sky",
        "iris": "spaces.color.iris",
        "rose": "spaces.color.rose",
        "clay": "spaces.color.clay",
        "sand": "spaces.color.sand",
        "slate": "spaces.color.slate",
        "graphite": "spaces.color.graphite",
        "connect": "settings.sync.switch.connect",
        "handle": "settings.sync.syncName",
        "cancel": "fill.setupEnable.cancelLabel",
        "syncOffTitle": "settings.sync.syncSetupTitle",
        "syncNow": "settings.sync.syncNow",
        "pairDevice": "settings.sync.addAnotherDevice",
        "copyRecovery": "settings.sync.recovery.copy",
        "pairExpired": "settings.sync.pairing.expired",
        "desktopAccount": "settings.sync.createOnComputer",
        "pairDeviceHelp": "settings.sync.pairing.instruction",
        "clearSiteData": "settings.privacy.clearBrowsingData",
        "clearSiteDataConfirm": "settings.privacy.clearBrowsingData.confirm",
        "clearSiteDataDone": "settings.privacy.clearBrowsingData.done",
        "clearSiteDataHelp": "settings.privacy.removesCookiesCacheAnd",
    ]
    static func text(_ key: String) -> String { SyncCopy.text(aliases[key] ?? "ios.settings." + key) }
    static let searchEngines = BlancSearchEngine.allCases.filter { $0 != .custom }
    static let colors = ["sage", "sky", "iris", "rose", "clay", "sand", "slate", "graphite"]
}

struct SettingsSheet: View {
    let manager: TabsManager
    let destination: SettingsDestination
    @Environment(\.dismiss) private var dismiss
    @Environment(\.openURL) private var openURL
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @State private var path: [SettingsDestination] = []
    @StateObject private var appIcons = AppIconModel()
    private var style: BrowserStyle { BrowserStyle(scheme: scheme, visualTheme: visualTheme) }

    var body: some View {
        NavigationStack(path: $path) {
            root
                .settingsTitle(SettingsCopy.text("title"))
                .navigationDestination(for: SettingsDestination.self) { destination in
                    switch destination {
                    case .sync: SyncSettingsView(engine: manager.syncEngine, manager: manager)
                    case .privacy: PrivacySettingsView(manager: manager)
                    // The Start Page's choices are in its Customize (customizeStartPage).
                    case .startPage, .root: root
                    }
                }
        }
        .environment(\.dismissSettings, { dismiss() })
        .blancFont(17, role: .label)
        .tracking(0.17)
        .foregroundStyle(style.text)
        .tint(BrowserStyle.adaptiveText(visualTheme))
        .toggleStyle(BrowserSwitchStyle())
        .presentationDetents([.large])
        // A wide window's tall card, which a long list needs; a phone's sheet is unchanged.
        .presentationSizing(.page)
        .presentationDragIndicator(.visible)
        .presentationBackground(style.background)
        .onAppear { if destination != .root, destination != .startPage { path = [destination] } }
    }

    private var root: some View {
        SettingsForm {
            Section(settings: SettingsCopy.text("browsing")) {
                Picker(SettingsCopy.text("searchEngine"), selection: Binding(
                    get: { manager.settingsStore.searchEngine == .custom ? .duckduckgo : manager.settingsStore.searchEngine },
                    set: { manager.applySettingsPatch(["searchEngine": $0.rawValue]) })) {
                    ForEach(SettingsCopy.searchEngines, id: \.self) { Text($0.label).tag($0) }
                }.accessibilityIdentifier("settings.searchEngine")
                DefaultBrowserRow()
            }
            Section {
                IslandPlacementPreview(position: manager.settingsStore.islandPosition,
                                       showsArrows: manager.settingsStore.islandBackForward, style: style)
                    .listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 4, trailing: 8))
                    .listRowSeparator(.hidden, edges: .bottom)
                Picker(SettingsCopy.text("islandPosition"), selection: Binding(
                    get: { manager.settingsStore.islandPosition },
                    set: { manager.setIslandPosition($0) })) {
                    ForEach(IslandPosition.allCases, id: \.self) {
                        Text(SettingsCopy.text("islandPosition." + $0.rawValue)).tag($0)
                    }
                }.accessibilityIdentifier("settings.islandPosition")
                Toggle(SettingsCopy.text("islandTuck"), isOn: Binding(
                    get: { manager.settingsStore.islandTucksOnScroll },
                    set: { manager.settingsStore.update(islandTucksOnScroll: $0) }))
                    .accessibilityIdentifier("settings.islandTuck")
                Toggle(SettingsCopy.text("islandHistoryButtons"), isOn: Binding(
                    get: { manager.settingsStore.islandBackForward },
                    set: { manager.settingsStore.update(islandBackForward: $0) }))
                    .accessibilityIdentifier("settings.islandHistoryButtons")
            } header: { SettingsHeader(SettingsCopy.text("island")) } footer: { SettingsFooter(SettingsCopy.text("islandHistoryButtonsHelp")) }
            Section(settings: SettingsCopy.text("appearance")) {
                Picker(SettingsCopy.text("appearance"), selection: Binding(get: { manager.settingsStore.theme }, set: { manager.applySettingsPatch(["theme": $0.rawValue]) })) {
                    ForEach(BlancThemePreference.allCases, id: \.self) { Text(SettingsCopy.text($0.rawValue)).tag($0) }
                }
                .pickerStyle(.segmented)
                .accessibilityLabel(SettingsCopy.text("appearance"))
                .accessibilityIdentifier("settings.appearanceMode")
            }
            Section(settings: SettingsCopy.text("theme")) {
                ThemeGrid(selected: manager.settingsStore.visualTheme) { manager.applySettingsPatch(["visualTheme": $0.rawValue]) }
            }
            // The app's icon and the Start Page, after the theme they follow.
            Section {
                NavigationLink { AppIconSettingsView(model: appIcons) } label: {
                    HStack(spacing: 10) {
                        Image(appIcons.current.previewImageName)
                            .resizable().frame(width: 32, height: 32).accessibilityHidden(true)
                        summary("appIcon", value: appIcons.current.label)
                    }
                }.accessibilityIdentifier("settings.appIcon")
                // Customize, on the Start Page itself, as on Android.
                Button { manager.customizeStartPage() } label: {
                    HStack(spacing: 10) {
                        Image(icon: "house")
                            .font(.system(size: 18)).frame(width: 32, height: 32)
                            .foregroundStyle(style.accent)
                            .background(style.selection, in: RoundedRectangle(cornerRadius: 9))
                            .accessibilityHidden(true)
                        LabeledContent(SettingsCopy.text("startPage")) {
                            Image(icon: "slider.horizontal.3").foregroundStyle(style.secondary)
                        }
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityIdentifier("settings.startPage")
            }
            Section(settings: SettingsCopy.text("privacySync")) {
                NavigationLink(value: SettingsDestination.privacy) {
                    status("blocker", icon: "shield", active: manager.settingsStore.adblockEnabled,
                           on: "on", off: "off")
                }.accessibilityIdentifier("settings.privacy")
                NavigationLink(value: SettingsDestination.sync) {
                    status("sync", icon: "arrow.triangle.2.circlepath",
                           active: manager.syncEngine.status["enabled"]?.bool == true,
                           on: "connected", off: "notConnected")
                }.accessibilityIdentifier("settings.sync")
            }
            Section {
                LabeledContent(SettingsCopy.text("version"), value: version)
                outbound("website", "https://blanc.day")
                outbound("privacyPolicy", "https://blanc.day/privacy")
                outbound("support", "mailto:support@blanc.day")
                Button(SyncCopy.text("ios.welcome.showAgain")) { manager.replayWalkthrough() }
                    .accessibilityIdentifier("settings.showWelcome")
            } header: {
                // The Blanc 2 lockup is About's header: the app's name once, in place of an "About" label
                // above it (branding.md: no repeated logo).
                // Its drawing has room above and below the letters, so it needs no padding here.
                Image("BlancTwoLockup")
                    .resizable().scaledToFit().frame(height: 42)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .accessibilityLabel(SyncCopy.text("app.title"))
                    .accessibilityAddTraits(.isHeader)
            }
        }
        .settingsFormStyle()
    }

    /// A row that leaves Blanc (the website, Mail): its arrow says so before the tap.
    private func outbound(_ key: String, _ address: String) -> some View {
        // A plain button like the Start Page row: a Link row in a Form drops its trailing content.
        Button { openURL(URL(string: address)!) } label: {
            LabeledContent(SettingsCopy.text(key)) {
                Image(icon: "arrow.up.right").foregroundStyle(style.secondary)
            }.contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(.isLink)
    }

    private func status(_ key: String, icon: String, active: Bool, on: String, off: String) -> some View {
        LabeledContent {
            Text(SettingsCopy.text(active ? on : off))
                .blancFont(14, semibold: active, relativeTo: .subheadline)
                .foregroundStyle(active ? style.accent : style.secondary)
        } label: {
            HStack(spacing: 10) {
                Image(icon: icon).foregroundStyle(style.accent).frame(width: 22).accessibilityHidden(true)
                Text(SettingsCopy.text(key))
            }
        }
    }

    private func summary(_ key: String, value: String) -> some View {
        LabeledContent(SettingsCopy.text(key)) { Text(value).foregroundStyle(style.secondary) }
    }
    private var version: String {
        let info = Bundle.main.infoDictionary ?? [:]
        return "\(info["CFBundleShortVersionString"] as? String ?? "—") (\(info["CFBundleVersion"] as? String ?? "—"))"
    }
}

/// A miniature of the Island using the bundled wallpaper. No personal sites
/// or addresses are shown. The native controls below it own interaction.
private struct IslandPlacementPreview: View {
    let position: IslandPosition
    let showsArrows: Bool
    let style: BrowserStyle
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    // These live in the Start Page bundle folder, outside the asset catalog.
    private static func wallpaper(_ name: String) -> UIImage? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "png", subdirectory: "start")
        else { return nil }
        return UIImage(contentsOfFile: url.path)?.preparingThumbnail(of: CGSize(width: 1280, height: 720))
    }
    private static let day = wallpaper("start-page-kickturn")
    private static let night = wallpaper("start-page-kickturn-night")

    var body: some View {
        ZStack(alignment: position == .top ? .top : .bottom) {
            style.background
                .overlay {
                    if let image = style.scheme == .dark ? Self.night : Self.day {
                        // Keep the rider in view when the Settings sheet is wide.
                        GeometryReader { proxy in
                            let overflow = proxy.size.width * image.size.height / image.size.width - proxy.size.height
                            Image(uiImage: image).resizable().scaledToFill()
                                .frame(width: proxy.size.width, height: proxy.size.height)
                                .offset(y: -max(0, overflow) * 0.1)
                        }
                    }
                }
            HStack(spacing: 9) {
                if showsArrows {
                    Image(icon: "chevron.left")
                    Image(icon: "chevron.right").opacity(0.55)
                } else {
                    Image(icon: "arrow.clockwise")
                }
                Image("BlancTwo").resizable().scaledToFit().frame(width: 15, height: 15)
                Text(SyncCopy.text("app.title")).blancFont(12, semibold: true)
                Image(icon: "plus")
            }
            .font(.system(size: 12))
            .foregroundStyle(style.text)
            .dynamicTypeSize(.large)
            .padding(.horizontal, 14)
            .frame(height: 34)
            .islandSurface(style, in: RoundedRectangle(cornerRadius: 13, style: .continuous))
            .padding(12)
        }
        .frame(height: 116)
        .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        .animation(reduceMotion ? nil : .snappy(duration: 0.28), value: position)
        .animation(reduceMotion ? nil : .snappy(duration: 0.2), value: showsArrows)
        .accessibilityHidden(true)
        .allowsHitTesting(false)
    }
}

private struct SettingsDismissKey: EnvironmentKey {
    static let defaultValue: () -> Void = {}
}
extension EnvironmentValues {
    var dismissSettings: () -> Void {
        get { self[SettingsDismissKey.self] }
        set { self[SettingsDismissKey.self] = newValue }
    }
}

private struct SettingsFormStyle: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @Environment(\.dismissSettings) private var dismissSettings
    func body(content: Content) -> some View {
        content.scrollContentBackground(.hidden)
            .background(BrowserStyle(scheme: scheme, visualTheme: visualTheme).background)
            .scrollDismissesKeyboard(.interactively)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(SettingsCopy.text("done"), action: dismissSettings)
                        .accessibilityIdentifier("settings.done")
                }
            }
    }
}
extension View {
    func settingsFormStyle() -> some View { modifier(SettingsFormStyle()) }
    func settingsTitle(_ title: String) -> some View {
        navigationTitle(title).toolbar {
            ToolbarItem(placement: .principal) {
                Text(title).blancFont(17, semibold: true)
                    .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
                    .lineLimit(1).minimumScaleFactor(0.8)
                    .accessibilityAddTraits(.isHeader)
            }
        }
    }
}

enum SettingsSiteInput {
    static func normalize(_ input: String) -> String? {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed.contains("://") ? trimmed : "https://" + trimmed),
              ["http", "https"].contains(url.scheme?.lowercased() ?? ""),
              let host = AdblockExceptions.normalize(trimmed),
              !host.contains(where: { $0.isWhitespace }) else { return nil }
        return host
    }
}

struct PrivacySettingsView: View {
    let manager: TabsManager
    @State private var site = ""
    @State private var error: String?
    @State private var confirmingClear = false
    @State private var clearing = false
    @State private var cleared = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @Environment(\.dynamicTypeSize) private var typeSize
    @FocusState private var editingSite: Bool
    private var style: BrowserStyle { BrowserStyle(scheme: scheme, visualTheme: visualTheme) }
    private var enabled: Bool { manager.settingsStore.adblockEnabled }
    private var exceptions: [String] { manager.settingsStore.adblockExceptions }

    var body: some View {
        SettingsForm {
            Section {
                Toggle(isOn: Binding(get: { enabled }, set: { manager.applySettingsPatch(["adblockEnabled": $0]) })) {
                    HStack(spacing: 12) {
                        if !typeSize.isAccessibilitySize {
                            Image("BlockerShield").resizable().scaledToFit()
                                .frame(width: 48, height: 60)
                                .rotationEffect(.degrees(-10))
                                .saturation(enabled ? 1 : 0)
                                .opacity(enabled ? 1 : 0.55)
                                .accessibilityHidden(true)
                        }
                        VStack(alignment: .leading, spacing: 3) {
                            Text(SettingsCopy.text("blocker")).blancFont(20, role: .section, relativeTo: .headline)
                            Text(SettingsCopy.text(enabled ? "on" : "off"))
                                .blancFont(14, semibold: true, relativeTo: .subheadline)
                                .foregroundStyle(enabled ? style.accent : style.secondary)
                                .accessibilityHidden(true)
                        }
                    }.padding(.vertical, 4)
                }
                .accessibilityIdentifier("settings.blocker")
                if let tab = manager.activeTab, let host = AdblockExceptions.host(for: tab.currentURL) {
                    siteSwitch(tab, host: host)
                }
            } footer: { SettingsFooter(SettingsCopy.text("blockerHelp")) }

            Section {
                siteEntry
                    .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                ForEach(exceptions, id: \.self) { host in
                    HStack(spacing: 12) {
                        Image(icon: "globe").foregroundStyle(style.secondary).accessibilityHidden(true)
                        Text(host).frame(maxWidth: .infinity, alignment: .leading)
                        Button(role: .destructive) {
                            manager.setAdblockExceptions(exceptions.filter { $0 != host })
                            error = nil
                        } label: {
                            Image(icon: "minus.circle").frame(width: 44, height: 44)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.borderless)
                        .accessibilityLabel(SettingsCopy.text("removeSite") + ": " + host)
                    }
                }
            } header: {
                HStack {
                    SettingsHeader(SettingsCopy.text("exceptions"))
                    Text(exceptions.count, format: .number)
                        .blancFont(13, role: .count, relativeTo: .footnote)
                        .foregroundStyle(style.secondary)
                        .padding(.horizontal, 8).padding(.vertical, 3)
                        .background(style.selection, in: Capsule())
                        .accessibilityIdentifier("settings.allowedCount")
                }
            } footer: { SettingsFooter(SettingsCopy.text("exceptionsHelp")) }
            Section {
                Button(SettingsCopy.text("clearSiteData"), role: .destructive) { cleared = false; confirmingClear = true }
                    .disabled(clearing)
                    .accessibilityIdentifier("settings.clearSiteData")
                if cleared {
                    Text(SettingsCopy.text("clearSiteDataDone")).foregroundStyle(.secondary)
                        .accessibilityIdentifier("settings.clearSiteData.done")
                }
            } footer: { SettingsFooter(SettingsCopy.text("clearSiteDataHelp")) }
            // The walkthrough's privacy step asks first (F5); until that
            // choice is saved, this reads off.
            Section {
                Toggle(SyncCopy.text("settings.general.searchSuggestions.label"), isOn: Binding(
                    get: { manager.settingsStore.searchSuggestionsOn },
                    set: { manager.settingsStore.update(searchSuggestions: $0) }))
                    .accessibilityIdentifier("settings.searchSuggestions")
            } footer: { SettingsFooter(SyncCopy.text("settings.general.searchSuggestions.hint")) }
            // The launch ping's consent (F21, M18 §7.1); off stops it at once.
            Section {
                Toggle(SyncCopy.text("ios.welcome.measureUsage"), isOn: Binding(
                    get: { manager.settingsStore.usagePingShown },
                    set: { manager.settingsStore.update(usagePing: $0) }))
                    .accessibilityIdentifier("settings.measureUsage")
            } footer: { SettingsFooter(SyncCopy.text("ios.welcome.measureUsageHelp")) }
        }
        .settingsFormStyle().settingsTitle(SettingsCopy.text("privacy"))
        .alert(SettingsCopy.text("clearSiteDataConfirm"), isPresented: $confirmingClear) {
            Button(SettingsCopy.text("clearSiteData"), role: .destructive, action: clearSiteData)
            Button(SettingsCopy.text("cancel"), role: .cancel) {}
        }
    }

    /// The site preference can only take effect while the global switch is on.
    private func siteSwitch(_ tab: TabModel, host: String) -> some View {
        Toggle(isOn: Binding(get: { manager.isSiteProtected(tab) }, set: { on in
            guard enabled, manager.activeTab === tab,
                  AdblockExceptions.host(for: tab.currentURL) == host else { return }
            manager.setSiteProtection(tab, on: on)
            error = nil
        })) {
            VStack(alignment: .leading, spacing: 3) {
                Text(SyncCopy.text("shield.title")).blancFont(16, semibold: true)
                Text(host).blancFont(14, relativeTo: .subheadline).foregroundStyle(style.secondary)
            }.padding(.vertical, 3)
        }
        .disabled(!enabled)
        .accessibilityIdentifier("settings.siteProtection")
        .accessibilityHint(SyncCopy.text("shield.reloadNote"))
    }

    private var siteEntry: some View {
        VStack(alignment: .leading, spacing: 8) {
            let layout = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 10))
                : AnyLayout(HStackLayout(spacing: 10))
            layout {
                TextField(SettingsCopy.text("site"), text: $site,
                          prompt: Text(SettingsCopy.text("site")).foregroundStyle(style.secondary))
                    .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                    .accessibilityIdentifier("settings.site")
                    .focused($editingSite)
                    .submitLabel(.done)
                    .onSubmit(addSite)
                    .onChange(of: site) { error = nil }
                    .padding(.horizontal, 12)
                    .frame(minHeight: 44)
                    .background(style.background, in: RoundedRectangle(cornerRadius: 14))
                    .overlay {
                        RoundedRectangle(cornerRadius: 14)
                            .strokeBorder(editingSite ? style.accent : style.border, lineWidth: editingSite ? 1.5 : 0.5)
                    }
                addButton
            }
            if let error { ErrorText(error).accessibilityIdentifier("settings.error") }
        }.padding(.vertical, 5)
    }

    @ViewBuilder private var addButton: some View {
        let button = Button(SettingsCopy.text("addSite"), action: addSite)
            .blancFont(15, semibold: true)
            .controlSize(.large)
            .layoutPriority(1)
            .tint(style.text)
            .accessibilityIdentifier("settings.addSite")
            .disabled(site.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        if #available(iOS 26, *) {
            button.buttonStyle(.glassProminent)
        } else {
            button.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
        }
    }

    private func clearSiteData() {
        clearing = true
        Task {
            await manager.clearSiteData()
            clearing = false
            cleared = true
            AccessibilityNotification.Announcement(SettingsCopy.text("clearSiteDataDone")).post()
        }
    }
    private func addSite() {
        guard let host = SettingsSiteInput.normalize(site) else {
            error = SettingsCopy.text("invalidSite"); return
        }
        guard !manager.settingsStore.adblockExceptions.contains(host) else {
            error = SettingsCopy.text("duplicateSite"); return
        }
        manager.setAdblockExceptions(manager.settingsStore.adblockExceptions + [host])
        site = ""; error = nil
        editingSite = false
    }
}

/// Settings in Apple's grouped style, drawn from the theme: rows on `surface` over the page's
/// `canvas`, as a grouped list puts lighter rows on a darker page (lists-and-tables.md › Style).
/// The form had painted its page in `surface` too, so its rows had no edges and its sections ran
/// together (owner, December 13, 2026: "needs a refinement pass").
struct SettingsForm<Content: View>: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    private let content: Content
    init(@ViewBuilder content: () -> Content) { self.content = content() }
    var body: some View {
        Form {
            Group { content }
                .listRowBackground(BrowserStyle(scheme: scheme, visualTheme: visualTheme).surface)
        }
    }
}

/// The same Allo heading and theme ink as the Island and tab overview.
struct SettingsHeader: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    private let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text)
            .blancFont(18, role: .section, relativeTo: .headline)
            .tracking(0)
            .textCase(nil)
            .foregroundStyle(BrowserStyle(scheme: scheme, visualTheme: visualTheme).text)
            .accessibilityAddTraits(.isHeader)
    }
}

/// A section's explanation, at footnote size in secondary ink.
struct SettingsFooter: View {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    private let text: String
    init(_ text: String) { self.text = text }
    var body: some View {
        Text(text)
            .blancFont(13, relativeTo: .footnote)
            .tracking(0)
            .foregroundStyle(BrowserStyle(scheme: scheme, visualTheme: visualTheme).secondary)
    }
}

extension Section where Parent == SettingsHeader, Footer == EmptyView, Content: View {
    /// A section titled the way every Settings section is (`SettingsHeader`).
    init(settings title: String, @ViewBuilder content: () -> Content) {
        self.init(content: content, header: { SettingsHeader(title) })
    }
}
