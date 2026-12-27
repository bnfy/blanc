import SwiftUI

/// The first-minute walkthrough (M18 §3): a card rising over the start page
/// and the Island, each step swapping its content. Pairing leads; closing the
/// card at any step keeps every choice already made (`closeWalkthrough`).
struct WalkthroughSheet: View {
    let manager: TabsManager
    /// A pairing QR scanned with the Camera app while the card shows: asked
    /// here, and a join moves the card to What arrived.
    @Binding var pairLink: PairLinkRequest?
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var pairModel = SyncSettingsModel()
    @State private var measureUsage = BlancSettingsDefaults.usagePing
    @State private var searchSuggestions = BlancSettingsDefaults.searchSuggestions
    @State private var showSpacesChooser = false
    @State private var defaultBrowser = DefaultBrowserStatus()
    @State private var detent: PresentationDetent = .height(482)

    private var style: BrowserStyle { BrowserStyle(scheme: colorScheme, visualTheme: visualTheme) }
    private var engine: SyncEngine { manager.syncEngine }
    private var step: WalkthroughStep? { manager.walkthrough.current }

    private var showPoster: Bool { verticalSizeClass != .compact && !dynamicTypeSize.isAccessibilitySize }

    var body: some View {
        VStack(spacing: 0) {
            if let step {
                content(step)
                    .id(step)
                    .transition(.opacity)
            }
        }
        .animation(reduceMotion ? nil : .easeInOut(duration: 0.22), value: step)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .overlay(alignment: .topTrailing) {
            if step != .welcome { closeButton }
        }
        .foregroundStyle(style.text)
        .tint(style.text)
        .toggleStyle(BrowserSwitchStyle())
        .presentationDetents(Set([detent]), selection: $detent)
        .presentationDragIndicator(.visible)
        .modifier(WalkthroughSurface(style: style))
        .onAppear {
            measureUsage = manager.settingsStore.usagePingShown
            searchSuggestions = manager.settingsStore.searchSuggestionsShown
            detent = detent(for: step)
            // Someone already default skips the offer.
            defaultBrowser.refresh()
            manager.walkthrough.defaultBrowserChanged(defaultBrowser.isDefault)
        }
        .onChange(of: step) { _, step in
            withAnimation(reduceMotion ? nil : .default) { detent = detent(for: step) }
        }
        .onChange(of: dynamicTypeSize) { detent = detent(for: step) }
        .onChange(of: horizontalSizeClass) { detent = detent(for: step) }
        // A join from the Pair step, or from a pairing link confirmed meanwhile.
        .onChange(of: SettingsSyncStatus(engine.status).enabled) { _, enabled in
            if enabled { manager.walkthrough.joined() }
        }
        .onChange(of: scenePhase) { _, phase in
            guard phase == .active, step == .defaultBrowser else { return }
            defaultBrowser.refresh()
            manager.walkthrough.defaultBrowserChanged(defaultBrowser.isDefault)
        }
        .sheet(isPresented: $showSpacesChooser) { SharedSpacesSheet(manager: manager) }
        .sheet(item: $pairLink) { request in PairLinkConfirmView(engine: engine, code: request.code) }
        // Past Welcome the card closes with its ✕, so a choice on screen is
        // never lost to a stray swipe.
        .interactiveDismissDisabled(step != .welcome)
    }

    private func detent(for step: WalkthroughStep?) -> PresentationDetent {
        // Fixed heights are sized for ordinary text; large text gets the room.
        if dynamicTypeSize >= .xxLarge { return .large }
        let wide = horizontalSizeClass == .regular
        return switch step {
        case .pair: .large
        case .arrived: .height(430)
        case .shareBack: .height(wide ? 500 : 560)
        case .privacy: .height(wide ? 466 : 540)
        case .defaultBrowser: .height(498)
        case .welcome, nil: dynamicTypeSize >= .xLarge ? .height(526) : .height(wide ? 440 : 482)
        }
    }

    @ViewBuilder private func content(_ step: WalkthroughStep) -> some View {
        switch step {
        case .welcome: welcome
        case .pair: pair
        case .arrived: arrived
        case .shareBack: shareBack
        case .privacy: privacy
        case .defaultBrowser: defaultBrowserCard
        }
    }

    // MARK: Steps

    private var welcome: some View {
        card {
            if showPoster {
                WalkthroughArt(.skater)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(SyncCopy.text("app.title"))
            }
            heading(SyncCopy.text("ios.welcome.title"), line: SyncCopy.text("ios.welcome.body"))
        } actions: {
            primary(SettingsCopy.text("pairWithBlanc"), id: "welcome.pair") { manager.walkthrough.pairWithBlanc() }
            quiet(SyncCopy.text("ios.welcome.browse"), id: "welcome.browse") { manager.walkthrough.browseWithoutPairing() }
        }
    }

    private var pair: some View {
        Form {
            if showPoster {
                WalkthroughArt(.flight)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
                    .accessibilityHidden(true)
            }
            PairWithBlancSections(engine: engine, model: pairModel)
        }
        .scrollContentBackground(.hidden)
        .padding(.top, 44)
        .disabled(pairModel.busy)
        .overlay { if pairModel.busy { ProgressView().accessibilityLabel(SettingsCopy.text("working")) } }
        .safeAreaInset(edge: .bottom) {
            if let error = pairModel.error {
                ErrorText(error).padding().accessibilityIdentifier("welcome.pairError")
            }
        }
    }

    private var arrived: some View {
        card {
            illustratedTitle(.flight) {
                Text(SyncCopy.text("ios.welcome.connected", ["name": SettingsSyncStatus(engine.status).handle]))
                    .blancFont(12, semibold: true).foregroundStyle(style.secondary).textCase(.uppercase)
                Text(SyncCopy.text("ios.welcome.arrived")).blancDisplay(28)
            }
            WalkthroughArrived(engine: engine, style: style)
        } actions: {
            primary(SyncCopy.text("ios.welcome.continue"), id: "welcome.continue") { manager.walkthrough.next() }
        }
    }

    private var shareBack: some View {
        card {
            illustratedTitle(.flight) {
                heading(SyncCopy.text("ios.welcome.shareTitle"), line: nil, leading: true)
            }
            Text(SyncCopy.text("ios.welcome.shareBody")).blancFont(15).foregroundStyle(style.secondary)
                .frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .leading, spacing: 14) {
                Toggle(isOn: Binding(
                    get: { SettingsSyncStatus(engine.status).sharesTabs },
                    set: { value in Task { await engine.setShareTabs(value) } })) { wrapping(SettingsCopy.text("shareTabs")) }
                    .accessibilityIdentifier("welcome.shareTabs")
                Text(SettingsCopy.text("shareTabsHelp")).blancFont(13, relativeTo: .footnote).foregroundStyle(style.secondary).fixedSize(horizontal: false, vertical: true)
                Divider()
                Toggle(isOn: Binding(
                    get: { engine.spacesEnabled },
                    set: { value in if value { showSpacesChooser = true } else { manager.turnOffSharedSpaces() } })) {
                    wrapping(SyncCopy.text("sharedSpaces.switch.iphone"))
                }
                    .accessibilityIdentifier("welcome.spaces")
                Text(SyncCopy.text("sharedSpaces.switch.line.iphone")).blancFont(13, relativeTo: .footnote).foregroundStyle(style.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .padding(16).background(style.raised, in: RoundedRectangle(cornerRadius: 16))
        } actions: {
            primary(SyncCopy.text("ios.welcome.continue"), id: "welcome.continue") { manager.walkthrough.next() }
        }
    }

    private var privacy: some View {
        card {
            illustratedTitle(.reader) {
                heading(SyncCopy.text("ios.welcome.privacyTitle"), line: nil, leading: true)
            }
            VStack(alignment: .leading, spacing: 10) {
                Toggle(isOn: $searchSuggestions) { wrapping(SyncCopy.text("settings.general.searchSuggestions.label")) }
                    .accessibilityIdentifier("welcome.searchSuggestions")
                Text(SyncCopy.text("ios.welcome.suggestionsHelp")).blancFont(13, relativeTo: .footnote).foregroundStyle(style.secondary).fixedSize(horizontal: false, vertical: true)
                Divider()
                Toggle(isOn: $measureUsage) { wrapping(SyncCopy.text("ios.welcome.measureUsage")) }
                    .accessibilityIdentifier("welcome.measureUsage")
                Text(SyncCopy.text("ios.welcome.measureUsageHelp")).blancFont(13, relativeTo: .footnote).foregroundStyle(style.secondary).fixedSize(horizontal: false, vertical: true)
            }
            .padding(16).background(style.raised, in: RoundedRectangle(cornerRadius: 16))
        } actions: {
            primary(SyncCopy.text("ios.welcome.continue"), id: "welcome.continue") {
                manager.settingsStore.update(usagePing: measureUsage, searchSuggestions: searchSuggestions)
                manager.walkthrough.next()
                if manager.walkthrough.current == nil { close() }
            }
        }
    }

    private var defaultBrowserCard: some View {
        card {
            if showPoster { WalkthroughArt(.dancer).accessibilityHidden(true) }
            heading(SyncCopy.text(defaultBrowser.isDefault == true ? "ios.defaultBrowser.done" : "ios.defaultBrowser.title"),
                    line: defaultBrowser.isDefault == true ? nil : SyncCopy.text("ios.defaultBrowser.body"))
        } actions: {
            if defaultBrowser.isDefault == true {
                primary(SettingsCopy.text("done"), id: "welcome.done") { finish() }
            } else {
                primary(SyncCopy.text("ios.defaultBrowser.open"), id: "welcome.openDefaultApps") {
                    if let url = DefaultBrowserOffer.settingsURL { openURL(url) }
                }
                quiet(SyncCopy.text("ios.defaultBrowser.notNow"), id: "welcome.notNow") { finish() }
            }
        }
    }

    // MARK: Pieces

    private func finish() {
        manager.walkthrough.next()
        close()
    }

    /// Closing keeps what the privacy step shows, or would have shown.
    private func close() {
        manager.closeWalkthrough(usagePingShown: measureUsage, searchSuggestionsShown: searchSuggestions)
    }

    private var closeButton: some View {
        Button { close() } label: {
            Image(icon: "xmark").font(.system(size: 12, weight: .semibold)).foregroundStyle(style.secondary)
                .frame(width: 30, height: 30).islandSurface(style, in: Circle(), shadow: false)
                .frame(width: 44, height: 44)
        }
        .padding(.top, 10).padding(.trailing, 10)
        .accessibilityLabel(SettingsCopy.text("cancel"))
        .accessibilityIdentifier("welcome.close")
    }

    private func illustratedTitle<Title: View>(_ subject: WalkthroughArt.Subject,
                                                @ViewBuilder title: () -> Title) -> some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 6) { title() }
                .frame(maxWidth: .infinity, alignment: .leading)
            if dynamicTypeSize < .xxLarge {
                WalkthroughArt(subject, compact: true).frame(width: 106).accessibilityHidden(true)
            }
        }
    }

    private func card<Body: View, Actions: View>(@ViewBuilder _ body: () -> Body,
                                                  @ViewBuilder actions: () -> Actions) -> some View {
        let content = VStack(spacing: 16) { body() }
        return VStack(spacing: 22) {
            // A scroll only when it has to, so the actions always stay on screen.
            ViewThatFits(in: .vertical) {
                content.fixedSize(horizontal: false, vertical: true)
                ScrollView { content }
            }
            .frame(maxHeight: .infinity, alignment: .top)
            VStack(spacing: 4) { actions() }.fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 24).padding(.top, step == .welcome ? 24 : 54).padding(.bottom, 20)
    }

    /// A switch's label that wraps rather than truncating (German runs long).
    private func wrapping(_ text: String) -> some View {
        Text(text).fixedSize(horizontal: false, vertical: true)
    }

    private func heading(_ title: String, line: String?, leading: Bool = false) -> some View {
        VStack(alignment: leading ? .leading : .center, spacing: 8) {
            Text(title).blancDisplay(leading ? 28 : 31)
            // Wraps rather than truncates: a fixed-height card cut the welcome line to "…from Blanc on".
            if let line { Text(line).blancFont(15).foregroundStyle(style.secondary).fixedSize(horizontal: false, vertical: true) }
        }
        .multilineTextAlignment(leading ? .leading : .center)
        .frame(maxWidth: .infinity, alignment: leading ? .leading : .center)
    }

    private func primary(_ title: String, id: String, action: @escaping () -> Void) -> some View {
        let button = Button(action: action) {
            Text(title).blancFont(17, semibold: true).foregroundStyle(style.background)
                .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                .frame(maxWidth: .infinity)
        }
        return Group {
            if #available(iOS 26, *) {
                button.buttonStyle(.glassProminent).controlSize(.large).tint(style.text)
            } else {
                button.buttonStyle(.plain).padding(.horizontal, 12).padding(.vertical, 14)
                    .background(style.text, in: Capsule())
            }
        }.accessibilityIdentifier(id)
    }

    private func quiet(_ title: String, id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).blancFont(15, semibold: true).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true).frame(maxWidth: .infinity, minHeight: 44)
        }
        .buttonStyle(.plain).accessibilityIdentifier(id)
    }
}

/// What arrived after pairing (M18 §3.2 step 3): counts from the first sync
/// pass, shown as they come; Continue never waits for them.
struct WalkthroughArrived: View {
    let engine: SyncEngine
    let style: BrowserStyle

    private var synced: Bool { SettingsSyncStatus(engine.status).lastSynced != nil }

    var body: some View {
        VStack(spacing: 0) {
            if !synced {
                row(SyncCopy.text("ios.welcome.arriving")) { ProgressView() }
            } else {
                ForEach(engine.remoteDevices.filter { !$0.tabs.isEmpty }) { device in
                    row(SyncCopy.text("ios.welcome.tabsOn", ["device": device.name])) { count(device.tabs.count) }
                }
                row(SyncCopy.text("pagesNav.bookmarks")) { count(engine.favorites.count) }
                row(SyncCopy.text("ios.welcome.settings")) { Image(icon: "checkmark").accessibilityHidden(true) }
                if engine.libraryCount > 0 {
                    row(SyncCopy.text("ios.welcome.spaces")) { count(engine.libraryCount) }
                } else {
                    Text(SyncCopy.text("ios.welcome.spacesLater")).blancFont(13, relativeTo: .footnote).foregroundStyle(style.secondary).fixedSize(horizontal: false, vertical: true)
                        .frame(maxWidth: .infinity, alignment: .leading).padding(.vertical, 12)
                }
            }
        }
        .padding(.horizontal, 16)
        .background(style.raised, in: RoundedRectangle(cornerRadius: 16))
        .accessibilityIdentifier("welcome.arrived")
    }

    private func row<Trailing: View>(_ title: String, @ViewBuilder trailing: () -> Trailing) -> some View {
        HStack {
            Text(title).blancFont(15).lineLimit(2)
            Spacer()
            trailing()
        }
        .padding(.vertical, 12)
        .overlay(alignment: .bottom) { Rectangle().fill(style.border).frame(height: 0.5) }
    }

    private func count(_ n: Int) -> some View {
        Text("\(n)").blancFont(15, semibold: true).monospacedDigit()
    }
}

/// Keep the native sheet material and screen-matched corners on iOS 26.
private struct WalkthroughSurface: ViewModifier {
    let style: BrowserStyle

    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            // A light wash inside the glass keeps the Start Page clock behind the copy.
            content.background(style.surface.opacity(style.scheme == .dark ? 0.68 : 0.53).ignoresSafeArea())
        } else {
            content.presentationBackground(style.surface).presentationCornerRadius(30)
        }
    }
}

/// The same cutouts and brush stroke as desktop onboarding. The lockup stays
/// on gold in every theme, so its dark lettering works in Dark Mode too.
private struct WalkthroughArt: View {
    enum Subject: String {
        case skater = "WelcomeSkater", flight = "WelcomeFlight"
        case reader = "WelcomeReader", dancer = "WelcomeDancer"
    }

    let subject: Subject
    let compact: Bool

    init(_ subject: Subject, compact: Bool = false) {
        self.subject = subject
        self.compact = compact
    }

    var body: some View {
        GeometryReader { box in
            ZStack(alignment: .trailing) {
                Color(red: 1, green: 192 / 255, blue: 89 / 255)
                Image("WelcomeStroke").resizable()
                HStack(spacing: 0) {
                    if subject == .skater {
                        Image("WelcomeLogo").resizable().scaledToFit()
                            .frame(width: box.size.width * 0.43)
                            .padding(.leading, box.size.width * 0.05)
                    }
                    Image(subject.rawValue).resizable().scaledToFit()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
            }
        }
        .frame(height: compact ? 72 : 172)
        .clipShape(RoundedRectangle(cornerRadius: compact ? 16 : 22, style: .continuous))
    }
}
