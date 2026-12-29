import SwiftUI

/// Glance (F34) keeps one live tab over the current page. In compact
/// layouts the header swipes vertically. Wide cards move and resize freely.
struct GlanceCard: View {
    let manager: TabsManager
    let tab: TabModel
    let style: BrowserStyle
    let compact: Bool
    let reduceMotion: Bool
    @GestureState(resetTransaction: Transaction(animation: .snappy(duration: 0.22))) private var pull: CGFloat = 0
    @State private var move: CGSize = .zero
    @State private var grow: CGSize = .zero

    var body: some View {
        GeometryReader { geo in
            if compact {
                compactCard(height: geo.size.height)
            } else {
                floatingCard(in: geo.size)
            }
        }
        .transition(.opacity)
        .task(id: tab.id) { manager.wakePane(tab) }
    }

    private func compactCard(height: CGFloat) -> some View {
        VStack(spacing: 0) {
            compactHeader
            page
        }
        .background(cardBackground)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("glance.card")
        .accessibilityAction(.escape) { manager.closeGlance() }
        .offset(y: reduceMotion ? 0 : pull)
        .padding(.top, GlanceGeometry.compactTopInset(height: height))
        .padding([.horizontal, .bottom], GlanceGeometry.tinyMargin)
    }

    private var radius: CGFloat { compact ? 28 : GlanceGeometry.radius }

    private var host: String? {
        TabUIDelegate.glanceable(tab.currentURL) ? tab.currentURL.host : nil
    }

    // Keep the site visible even when a page supplies its own title. The
    // introductory card has no host and "Glance" is itself the swipe target.
    private var identity: some View {
        let title = TabTitle.display(tab)
        return VStack(alignment: compact ? .center : .leading, spacing: 1) {
            if compact, host != nil {
                Text(SyncCopy.text("glance.eyebrow"))
                    .blancFont(10, semibold: true)
                    .tracking(0.7)
                    .foregroundStyle(style.islandAccent)
            }
            Text(compact ? (host ?? title) : title)
                .blancFont(16, semibold: true)
                .truncationMode(.middle)
            if !compact, let host, host != title {
                Text(host)
                    .blancFont(13)
                    .foregroundStyle(style.secondary)
                    .truncationMode(.middle)
            }
        }
        .lineLimit(1)
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("glance.handle")
    }

    private var siteMark: some View {
        PaneSiteIcon(tab: tab, manager: manager, size: 20)
            .foregroundStyle(style.islandAccent)
            .frame(width: 36, height: 36)
            .background(style.text.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
    }

    private var progress: some View {
        IslandProgress(tab: tab, tint: style.islandAccent)
            .clipShape(Capsule())
            .padding(.horizontal, radius)
    }

    private var compactHeader: some View {
        HStack(spacing: 4) {
            closeButton
            identity
                .frame(maxWidth: .infinity, minHeight: GlanceGeometry.headerHeight)
            openAsTabButton(labeled: false)
        }
        .buttonStyle(.plain)
        .foregroundStyle(style.text)
        .padding(.horizontal, 8)
        .padding(.top, 11)
        .padding(.bottom, 6)
        .overlay(alignment: .top) {
            Capsule().fill(style.text.opacity(0.28))
                .frame(width: 36, height: 4).padding(.top, 6)
        }
        .overlay(alignment: .bottom) { progress }
        .contentShape(Rectangle())
        // Keep page scrolling entirely in WebKit. Global coordinates stay
        // fixed as the card follows the finger.
        .gesture(DragGesture(minimumDistance: 8, coordinateSpace: .global)
            .updating($pull) { value, offset, _ in
                let delta = value.translation
                guard abs(delta.height) > abs(delta.width) else { return }
                offset = max(-70, min(130, delta.height * 0.65))
            }
            .onEnded { value in
                switch GlanceGeometry.release(translation: value.translation, predicted: value.predictedEndTranslation) {
                case .openAsTab: manager.openGlanceAsTab()
                case .dismiss: manager.closeGlance()
                case .stay: break
                }
            })
    }

    private func floatingCard(in area: CGSize) -> some View {
        let base = GlanceGeometry.frame(remembered: manager.glanceFrame, in: area)
        let frame = live(base, in: area)
        return VStack(spacing: 0) {
            header(base: base, area: area)
            page
        }
        .frame(width: frame.width, height: frame.height)
        .background(cardBackground)
        .overlay(alignment: .bottomTrailing) { grip(base: base, area: area) }
        .accessibilityElement(children: .contain)
        // VoiceOver can't drag the grip: the card grows and shrinks by a step instead.
        .accessibilityAction(named: SyncCopy.text("glance.larger")) { resize(by: 120, base: base, in: area) }
        .accessibilityAction(named: SyncCopy.text("glance.smaller")) { resize(by: -120, base: base, in: area) }
        .accessibilityIdentifier("glance.card")
        .position(x: frame.midX, y: frame.midY)
    }

    private var page: some View {
        let pageRadius = radius - GlanceGeometry.pageInset
        return WebView(tab: tab, cornerRadius: pageRadius, presentation: compact ? .compact : .wide)
            .overlay {
                if let failure = tab.loadFailure {
                    LoadFailureView(tab: tab, failure: failure, style: style)
                        .clipShape(RoundedRectangle(cornerRadius: pageRadius))
                } else if !tab.hasCommitted {
                    RoundedRectangle(cornerRadius: pageRadius).fill(style.background)
                        .overlay { ProgressView().tint(style.islandAccent) }.allowsHitTesting(false)
                }
            }
            .padding([.horizontal, .bottom], GlanceGeometry.pageInset)
    }

    // Apply the Island's material to the shell only, never to the live page.
    private var cardBackground: some View {
        glass(in: RoundedRectangle(cornerRadius: radius, style: .continuous))
    }

    private func glass<S: InsettableShape>(in shape: S) -> some View {
        Color.clear
            .islandSurface(style, in: shape)
            .environment(\.islandGlassTint, style.isPrivate ? BrowserStyle.privateGlassTint(style.visualTheme) : nil)
            .environment(\.colorScheme, style.scheme)
    }

    /// Both gestures use global coordinates. Measuring from the moving
    /// header or grip would subtract part of the drag from its own translation.
    private func live(_ base: CGRect, in area: CGSize) -> CGRect {
        GlanceGeometry.clamp(CGRect(x: base.minX + move.width, y: base.minY + move.height,
                                    width: base.width + grow.width, height: base.height + grow.height), in: area)
    }

    /// Grows (or shrinks) the card about its center, kept inside the page area.
    private func resize(by step: CGFloat, base: CGRect, in area: CGSize) {
        let grown = base.insetBy(dx: -step / 2, dy: -step / 2)
        manager.glanceFrame = GlanceGeometry.fraction(GlanceGeometry.clamp(grown, in: area), of: area)
    }

    private func commit(_ base: CGRect, in area: CGSize) {
        manager.glanceFrame = GlanceGeometry.fraction(live(base, in: area), of: area)
        move = .zero
        grow = .zero
    }

    private func header(base: CGRect, area: CGSize) -> some View {
        HStack(spacing: 4) {
            siteMark.padding(.trailing, 6)
            identity
                .frame(minWidth: 92, maxWidth: .infinity, alignment: .leading)
            // Collapse both labels together, leaving space for the site.
            ViewThatFits(in: .horizontal) {
                floatingActions(labeled: true)
                floatingActions(labeled: false)
            }
            .layoutPriority(1)
            closeButton
        }
        .buttonStyle(.plain)
        .foregroundStyle(style.text)
        .padding(.leading, 14)
        .padding(.trailing, 8)
        .padding(.vertical, 8)
        .overlay(alignment: .bottom) { progress }
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 4, coordinateSpace: .global)
            .onChanged { move = $0.translation }
            .onEnded { _ in commit(base, in: area) })
        .accessibilityElement(children: .contain)
        .accessibilityLabel(SyncCopy.text("glance.eyebrow"))
    }

    private func floatingActions(labeled: Bool) -> some View {
        HStack(spacing: 4) {
            openAsTabButton(labeled: labeled)
            headerButton(labeled ? "split.keepAsSplit" : nil, symbol: "rectangle.split.2x1",
                         label: SyncCopy.text("split.keepAsSplit"), id: "glance.keepAsSplit") {
                withAnimation(reduceMotion ? nil : .snappy) { manager.keepGlanceAsSplit() }
            }
        }
        .fixedSize(horizontal: true, vertical: false)
    }

    private func openAsTabButton(labeled: Bool) -> some View {
        headerButton(labeled ? "glance.openAsTab" : nil, primary: true, symbol: "arrow.up.left.and.arrow.down.right",
                     label: SyncCopy.text("glance.openAsTab.title"), id: "glance.openAsTab") {
            manager.openGlanceAsTab()
        }
    }

    @ViewBuilder private var closeButton: some View {
        headerButton(nil, symbol: "xmark", label: SyncCopy.text("glance.close"), id: "glance.close") {
            manager.closeGlance()
        }
        if !manager.isPalettePresented {
            Button("") { manager.closeGlance() }
                .keyboardShortcut(.cancelAction)
                .opacity(0).frame(width: 0).accessibilityHidden(true)
        }
    }

    /// Collapse long translated labels before sacrificing the site and keep
    /// the entire 44-point target even when only the icon is drawn.
    private func headerButton(_ key: String?, primary: Bool = false, symbol: String, label: String,
                              id: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Group {
                if let key {
                    Label(SyncCopy.text(key), icon: symbol)
                        .labelStyle(.titleAndIcon)
                        .blancFont(14, semibold: true)
                        .padding(.horizontal, 14)
                } else {
                    Image(icon: symbol)
                        .font(.system(size: 16, weight: .semibold))
                        .frame(width: 36)
                }
            }
            .frame(minHeight: 36)
            .foregroundStyle(primary ? style.raised : style.text)
            .background(primary ? style.text : style.text.opacity(0.08), in: Capsule())
            .frame(minWidth: 44, minHeight: GlanceGeometry.headerHeight)
            .contentShape(Rectangle())
            .pointerHighlight(cornerRadius: 22)
        }
        .accessibilityLabel(label)
        .accessibilityIdentifier(id)
    }

    /// The corner grip that resizes the card.
    private func grip(base: CGRect, area: CGSize) -> some View {
        Image(icon: "arrow.down.right")
            .font(.system(size: 10, weight: .bold))
            .foregroundStyle(style.secondary)
            .frame(width: 32, height: 32)
            .background { glass(in: Circle()) }
            // Drawn at 32, taken at 44, as Apple's smallest target.
            .contentShape(Rectangle().inset(by: -6))
            .pointerHighlight(cornerRadius: 16)
            .gesture(DragGesture(minimumDistance: 0, coordinateSpace: .global)
                .onChanged { grow = $0.translation }
                .onEnded { _ in commit(base, in: area) })
            .offset(x: 8, y: 8)
            .accessibilityHidden(true)
    }
}

/// Shared by Glance and the pane it becomes. Never look up a regular
/// profile's saved icon to decorate a private page.
struct PaneSiteIcon: View {
    let tab: TabModel
    let manager: TabsManager
    let size: CGFloat

    var body: some View {
        Group {
            if tab.isPrivate {
                Image(icon: "eye.slash")
            } else if tab.currentURL.scheme == "blanc" {
                Image("BlancTwo").resizable().scaledToFit().frame(width: size + 2, height: size + 2)
            } else if let icon = manager.services.siteIcons.image(for: tab.currentURL) {
                Image(uiImage: icon).resizable().scaledToFit().frame(width: size, height: size)
            } else {
                Image(icon: "globe")
            }
        }
        .font(.system(size: size))
        .accessibilityHidden(true)
    }
}
