import SwiftUI

struct TabGridView: View {
    let manager: TabsManager
    /// Closes the grid; the window moves the page back out of its card.
    let close: () -> Void
    /// Where each tab's card sits, for its page to land on or grow from.
    let onCardFrame: (UUID, CGRect) -> Void
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var style: BrowserStyle { BrowserStyle(scheme: colorScheme, visualTheme: visualTheme) }
    /// The group being renamed, or the tab a new group is being made for.
    @State private var naming: Naming?
    @State private var newSpaceTab: UUID?

    private enum Naming: Identifiable {
        case rename(TabGroup), newGroup(UUID)
        var id: String {
            switch self { case .rename(let g): "rename-\(g.id)"; case .newGroup(let t): "new-\(t)" }
        }
    }

    /// Two on a phone. Wider, as many as fit, so a big iPad's cards don't grow
    /// to fill it: three on the Duo or a phone in landscape, up to five on a 13" iPad.
    private var columns: [GridItem] {
        guard sizeClass == .regular else {
            return Array(repeating: GridItem(.flexible(), spacing: 16, alignment: .top), count: 2)
        }
        return [GridItem(.adaptive(minimum: 230), spacing: 16, alignment: .top)]
    }

    var body: some View {
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
                        if let space = manager.shownSpace { spaceName(space) }
                        ForEach(manager.displaySections, id: \.id) { section in
                            if let group = section.group {
                                VStack(alignment: .leading, spacing: 12) {
                                    GroupHeader(group: group, count: section.tabs.count, manager: manager, style: style) {
                                        naming = .rename(group)
                                    }
                                    let shown = shownTabs(of: group, in: section.tabs)
                                    if !shown.isEmpty { cards(shown) }
                                }
                            } else {
                                cards(section.tabs)
                            }
                        }
                    }
                    .padding(20)
                }
                .clippedBeforeSoftEdge()
                .onAppear {
                    if let id = manager.activeTabId { proxy.scrollTo(id, anchor: .center) }
                }
            }
            Button {
                manager.createTab()
                close()
            } label: {
                Label(SyncCopy.text("tab.new"), icon: "plus")
                    .blancFont(16, semibold: true)
                    .frame(maxWidth: .infinity, minHeight: 48)
                    .background(style.raised, in: RoundedRectangle(cornerRadius: 16))
                    .overlay(RoundedRectangle(cornerRadius: 16).strokeBorder(style.border, lineWidth: 1))
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
        }
        .overlay(alignment: .bottom) {
            UndoBanner(manager: manager, style: style).padding(.bottom, 76)
        }
        .foregroundStyle(style.text)
        .background(style.surface.ignoresSafeArea())
        .background(TabPreviewRenderer(tabs: manager.tabs).allowsHitTesting(false).accessibilityHidden(true))
        .buttonStyle(.plain)
        .accessibilityIdentifier("tabs.grid")
        // There's no close button: a card leaves the grid, or VoiceOver's escape.
        .accessibilityAction(.escape) { close() }
        .sheet(item: $naming) { current in
            switch current {
            case .rename(let group):
                GroupNameSheet(title: SyncCopy.text("groupMenu.nameLabel"), confirm: SyncCopy.text("ws.editor.done"),
                               initial: group.name) { name in
                    GroupNameSheet.refusal(name) { try manager.renameGroup(group.id, to: name) }
                }
            case .newGroup(let tab):
                GroupNameSheet(title: SyncCopy.text("tabMenu.newGroup"), confirm: SyncCopy.text("tabGroups.create"),
                               initial: "") { name in
                    GroupNameSheet.refusal(name) { _ = try withAnimation { try manager.createGroup(named: name, with: tab) } }
                }
            }
        }
        .sheet(item: Binding(get: { newSpaceTab.map(SpaceEditorTarget.newWithTab) }, set: { if $0 == nil { newSpaceTab = nil } })) { target in
            SpaceEditor(manager: manager, target: target)
        }
    }

    /// Which Space this is, since the Island is away while the grid is open.
    private func spaceName(_ space: SpaceRecord) -> some View {
        HStack(spacing: 8) {
            SpaceTile(color: space.color, symbol: space.symbol, size: 22)
            Text(space.name).blancFont(17, semibold: true).lineLimit(1)
        }
        .accessibilityElement(children: .combine)
        .accessibilityAddTraits(.isHeader)
        .accessibilityIdentifier("tabs.spaceName")
    }

    /// A folded group keeps the current tab's card: it's the way back to that
    /// page, and where the page lands.
    private func shownTabs(of group: TabGroup, in tabs: [TabModel]) -> [TabModel] {
        group.collapsed ? tabs.filter { $0.id == manager.activeTabId } : tabs
    }

    private func cards(_ tabs: [TabModel]) -> some View {
        LazyVGrid(columns: columns, spacing: 24) {
            ForEach(tabs) { tab in
                SwipeToClose(reduceMotion: reduceMotion) {
                    closeCard(tab)
                } content: {
                    card(tab)
                }
                .id(tab.id)
            }
        }
    }

    private func card(_ tab: TabModel) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            // A tap rather than a Button: a Button also fires when a sideways
            // swipe that closes the card lifts inside it.
            Group {
                ZStack {
                    style.raised
                    if let image = tab.thumbnail {
                        Image(uiImage: image).resizable().scaledToFill()
                    } else {
                        VStack(spacing: 12) {
                            Image(icon: tab.currentURL.scheme == "blanc" ? "sun.horizon" : "globe")
                                .font(.system(size: 30, weight: .light))
                            Text(title(tab)).blancFont(14).lineLimit(2)
                        }
                        .foregroundStyle(style.secondary)
                        .padding(20)
                    }
                }
                .aspectRatio(1, contentMode: .fit)
                .clipShape(RoundedRectangle(cornerRadius: 18))
                // The current tab's card is ringed in the theme's ink, so the
                // way back to the page you came from shows at a glance, not
                // only to VoiceOver.
                .overlay(RoundedRectangle(cornerRadius: 18).strokeBorder(
                    manager.activeTabId == tab.id ? style.text : style.border,
                    lineWidth: manager.activeTabId == tab.id ? 2.5 : 1))
            }
            .contentShape(Rectangle())
            .pointerLift(cornerRadius: 18)
            .onTapGesture { select(tab) }
            .contextMenu {
                TabMoveMenu(manager: manager, tab: tab, newGroup: { naming = .newGroup(tab.id) }, newSpace: { newSpaceTab = tab.id }, close: close)
                // The panel row's menu has these; the card's had only the moves.
                if TabsManager.canFavorite(tab.currentURL) {
                    Divider()
                    Button(SyncCopy.text("tabMenu.copyLink"), icon: "link") { manager.copyLink(tab) }
                    ShareLink(item: tab.currentURL) { Label(SyncCopy.text("share.picker.share"), icon: "square.and.arrow.up") }
                }
                Divider()
                Button(SyncCopy.text("menu.closeTab"), icon: "xmark", role: .destructive) { closeCard(tab) }
            }
            .tabDrag(tab)
            .accessibilityElement(children: .ignore)
            .accessibilityAddTraits(.isButton)
            .accessibilityAction { select(tab) }
            .accessibilityAction(named: SyncCopy.text("settings.gesture.action.closeTab")) {
                closeCard(tab)
            }
            .accessibilityIdentifier("tab.card")
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { onCardFrame(tab.id, $0) }
            .accessibilityLabel(SyncCopy.text("ios.tabs.switchTo", ["title": title(tab)]))
            .accessibilityAddTraits(manager.activeTabId == tab.id ? .isSelected : [])
            .overlay(alignment: .topLeading) {
                if manager.isUnsynced(tab) {
                    Circle().fill(style.secondary).frame(width: 8, height: 8)
                        .padding(12)
                        .accessibilityElement()
                        .accessibilityLabel(SyncCopy.text("sharedSpaces.unsyncedTab"))
                        .accessibilityIdentifier("tab.unsynced")
                }
            }
            .overlay(alignment: .topTrailing) {
                Button { closeCard(tab) } label: {
                    Image(icon: "xmark")
                        .font(.system(size: 12, weight: .semibold))
                        .frame(width: 28, height: 28)
                        .background(style.raised, in: Circle())
                        .overlay(Circle().strokeBorder(style.border, lineWidth: 0.5))
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                        .pointerHighlight(cornerRadius: 22)
                }
                .accessibilityLabel(SyncCopy.text("ios.tabs.close", ["title": title(tab)]))
            }
            Text(title(tab)).blancFont(14, semibold: true).lineLimit(1)
            if let host = tab.currentURL.host, tab.currentURL.scheme != "blanc" {
                Text(host).blancFont(12).foregroundStyle(style.secondary).lineLimit(1)
            }
        }
    }

    /// Every way a card closes (its ×, a swipe, its menu, VoiceOver): the
    /// others close up around it, or with Reduce Motion it fades, and a light
    /// tap says it went.
    private func closeCard(_ tab: TabModel) {
        Feedback.tap()
        withAnimation(reduceMotion ? .easeOut(duration: 0.2) : .snappy(duration: 0.3)) { manager.closeTab(tab.id) }
    }

    private func select(_ tab: TabModel) {
        manager.setActive(tab.id)
        close()
    }

    private func title(_ tab: TabModel) -> String { TabTitle.display(tab) }
}

/// M11: swiping a tab's card sideways closes the tab, the card following the
/// finger and fading as it goes. Left closes; a drag to the right resists and
/// springs back. With Reduce Motion the card only fades.
private struct SwipeToClose<Content: View>: View {
    let reduceMotion: Bool
    let close: () -> Void
    @ViewBuilder let content: Content
    @State private var dx: CGFloat = 0
    @State private var isSwiping = false
    @GestureState private var isDragging = false

    var body: some View {
        content
            .offset(x: reduceMotion ? 0 : dx)
            .opacity(1 - min(abs(dx) / 240, 0.7))
            .onChange(of: isDragging) { _, dragging in
                // A cancelled drag gets no onEnded: put the card back.
                guard !dragging, isSwiping else { return }
                isSwiping = false
                withAnimation(.spring(response: 0.35, dampingFraction: 0.85)) { dx = 0 }
            }
            .simultaneousGesture(DragGesture(minimumDistance: 20)
                .updating($isDragging) { _, dragging, _ in dragging = true }
                .onChanged { value in
                    if !isSwiping {
                        guard IslandSwipe.isSideways(value.translation) else { return }
                        isSwiping = true
                    }
                    let x = value.translation.width
                    dx = x < 0 ? x : x * 0.25
                }
                .onEnded { value in
                    guard isSwiping else { return }
                    isSwiping = false
                    if value.translation.width < -100 || value.predictedEndTranslation.width < -200 {
                        withAnimation(.easeOut(duration: 0.2)) { dx = -400 } completion: { close() }
                    } else {
                        withAnimation(.spring(response: 0.35, dampingFraction: 0.85)) { dx = 0 }
                    }
                })
    }
}

private extension View {
    /// Before iOS 26's soft scroll edge, cards would run sharply under the clock.
    @ViewBuilder func clippedBeforeSoftEdge() -> some View {
        if #available(iOS 26, *) { self } else { clipped() }
    }
}
