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
        .overlay(cardBorder)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("glance.card")
        .accessibilityAction(.escape) { manager.closeGlance() }
        .offset(y: reduceMotion ? 0 : pull)
        .padding(.top, GlanceGeometry.compactTopInset(height: height))
        .padding([.horizontal, .bottom], GlanceGeometry.tinyMargin)
    }

    private var radius: CGFloat { compact ? 22 : GlanceGeometry.radius }

    // The introduction already has the page title “Glance”.
    @ViewBuilder private var eyebrow: some View {
        if tab.currentURL != TabsManager.glanceIntroURL {
            Text(SyncCopy.text("glance.eyebrow"))
                .blancFont(11, semibold: true)
                .tracking(0.6)
                .foregroundStyle(style.secondary)
        }
    }

    private var compactTitle: String {
        if TabUIDelegate.glanceable(tab.currentURL), let site = tab.currentURL.host { return site }
        return TabTitle.display(tab)
    }

    private var compactHeader: some View {
        HStack(spacing: 4) {
            closeButton
            HStack(spacing: 8) {
                eyebrow
                Text(compactTitle)
                    .blancFont(14, semibold: true)
                    .truncationMode(.middle)
            }
            .lineLimit(1)
            .frame(maxWidth: .infinity, minHeight: GlanceGeometry.headerHeight)
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("glance.handle")
            openAsTabButton
        }
        .buttonStyle(.plain)
        .foregroundStyle(style.text)
        .padding(.horizontal, 6)
        .padding(.top, 8)
        .overlay(alignment: .top) {
            Capsule().fill(style.secondary.opacity(0.45))
                .frame(width: 36, height: 4).padding(.top, 6)
        }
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
        .overlay(cardBorder)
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
                        .overlay { ProgressView() }.allowsHitTesting(false)
                }
            }
            .padding([.horizontal, .bottom], GlanceGeometry.pageInset)
    }

    // Shadow just the shape so WebKit scrolling doesn't redraw it.
    private var cardBackground: some View {
        RoundedRectangle(cornerRadius: radius).fill(style.raised)
            .shadow(color: .black.opacity(style.scheme == .dark ? 0.35 : 0.16), radius: 18, y: 8)
    }

    private var cardBorder: some View {
        RoundedRectangle(cornerRadius: radius).strokeBorder(style.border, lineWidth: 0.5)
    }

    /// The frame while it's dragged or resized, kept inside the page area.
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
        let title = TabTitle.display(tab)
        return HStack(spacing: 4) {
            eyebrow
            Text(title).blancFont(14).lineLimit(1).truncationMode(.middle)
                .padding(.leading, 6)
            Spacer(minLength: 8)
            openAsTabButton
            headerButton("split.keepAsSplit", symbol: "rectangle.split.2x1",
                         label: SyncCopy.text("split.keepAsSplit"), id: "glance.keepAsSplit") {
                withAnimation(.snappy) { manager.keepGlanceAsSplit() }
            }
            closeButton
        }
        .buttonStyle(.plain)
        .foregroundStyle(style.text)
        .padding(.leading, 14)
        .padding(.trailing, 4)
        .frame(height: GlanceGeometry.headerHeight)
        .contentShape(Rectangle())
        .gesture(DragGesture(minimumDistance: 4)
            .onChanged { move = $0.translation }
            .onEnded { _ in commit(base, in: area) })
        .accessibilityElement(children: .contain)
        .accessibilityLabel(SyncCopy.text("glance.eyebrow"))
    }

    private var openAsTabButton: some View {
        headerButton("glance.openAsTab", symbol: "arrow.up.left.and.arrow.down.right",
                     label: SyncCopy.text("glance.openAsTab.title"), id: "glance.openAsTab") {
            manager.openGlanceAsTab()
        }
    }

    @ViewBuilder private var closeButton: some View {
        Button { manager.closeGlance() } label: {
            Image(icon: "xmark").font(.system(size: 13, weight: .semibold))
                .frame(width: 44, height: GlanceGeometry.headerHeight).contentShape(Rectangle())
                .pointerHighlight()
        }
        .accessibilityLabel(SyncCopy.text("glance.close"))
        .accessibilityIdentifier("glance.close")
        if !manager.isPalettePresented {
            Button("") { manager.closeGlance() }
                .keyboardShortcut(.cancelAction)
                .opacity(0).frame(width: 0).accessibilityHidden(true)
        }
    }

    /// A header button with its label, the label hidden when the card is narrow.
    private func headerButton(_ key: String, symbol: String, label: String, id: String,
                              action: @escaping () -> Void) -> some View {
        Button(action: action) {
            ViewThatFits(in: .horizontal) {
                if !compact { Label(SyncCopy.text(key), icon: symbol).labelStyle(.titleAndIcon) }
                Image(icon: symbol)
            }
            .blancFont(compact ? 16 : 13)
            .padding(.horizontal, 8)
            .frame(minWidth: 44, minHeight: GlanceGeometry.headerHeight)
            .contentShape(Rectangle())
            .pointerHighlight()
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
            .background(style.raised.opacity(0.9), in: Circle())
            // Drawn at 32, taken at 44, as Apple's smallest target.
            .contentShape(Rectangle().inset(by: -6))
            .pointerHighlight(cornerRadius: 16)
            .gesture(DragGesture(minimumDistance: 0)
                .onChanged { grow = $0.translation }
                .onEnded { _ in commit(base, in: area) })
            .offset(x: 8, y: 8)
            .accessibilityHidden(true)
    }
}
