import SwiftUI

struct TabGridView: View {
    let manager: TabsManager
    /// Closes the grid; the window moves the page back out of its card.
    let close: () -> Void
    /// Where each tab's card sits, for its page to land on or grow from.
    let onCardFrame: (UUID, CGRect) -> Void
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.verticalSizeClass) private var heightClass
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

    /// Two on a portrait phone. Fit more in landscape and in wider iPad windows.
    private var columns: [GridItem] {
        guard sizeClass == .regular || heightClass == .compact else {
            return Array(repeating: GridItem(.flexible(), spacing: 16, alignment: .top), count: 2)
        }
        return [GridItem(.adaptive(minimum: 212), spacing: 16, alignment: .top)]
    }

    var body: some View {
        VStack(spacing: 0) {
            overviewHeader
            ScrollViewReader { proxy in
                ScrollView {
                    VStack(alignment: .leading, spacing: 20) {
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
                    .padding(.horizontal, 20)
                    .padding(.vertical, 12)
                }
                .clippedBeforeSoftEdge()
                .onAppear {
                    if let id = manager.activeTabId { proxy.scrollTo(id, anchor: .center) }
                }
            }
            newTabBar
        }
        .overlay(alignment: .bottom) {
            UndoBanner(manager: manager, style: style).padding(.bottom, 76)
        }
        .foregroundStyle(style.text)
        .background(style.background.ignoresSafeArea())
        .background(TabPreviewRenderer(tabs: manager.tabs).allowsHitTesting(false).accessibilityHidden(true))
        .buttonStyle(.plain)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("tabs.grid")
        .accessibilityAction(.escape) { close() }
        .sheet(item: $naming) { current in
            switch current {
            case .rename(let group):
                GroupNameSheet(title: SyncCopy.text("groupMenu.nameLabel"), confirm: SyncCopy.text("ws.editor.done"),
                               initial: group.name, color: group.color) { name in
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

    private var overviewHeader: some View {
        HStack(spacing: 10) {
            if let space = manager.shownSpace {
                spaceName(space)
            } else {
                Text(SyncCopy.text("ios.tabs.openTabs"))
                    .blancDisplay(26, relativeTo: .title2)
                    .accessibilityAddTraits(.isHeader)
            }
            TabCountBadge(count: manager.tabs.count, style: style)
            Spacer(minLength: 0)
            Button(action: close) {
                Text(SettingsCopy.text("done"))
                    .blancFont(16, semibold: true)
                    .padding(.horizontal, 18)
                    .frame(minHeight: 44)
                    .islandSurface(style, in: Capsule())
            }
            .accessibilityIdentifier("tabs.done")
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 8)
    }

    private var newTabBar: some View {
        HStack(spacing: 10) {
            Button {
                manager.createTab()
                close()
            } label: {
                Label(SyncCopy.text("tab.new"), icon: "plus")
                    .blancFont(16, semibold: true)
                    .foregroundStyle(style.background)
                    .padding(.horizontal, 24)
                    .frame(minHeight: 48)
                    .background(style.text, in: Capsule())
                    .contentShape(Capsule())
            }
            .accessibilityIdentifier("tabs.new")
            Button {
                manager.createTab(isPrivate: true)
                close()
            } label: {
                Image(icon: "eye.slash").font(.system(size: 20))
                    .frame(width: 48, height: 48)
                    .islandSurface(style, in: Circle())
                    .contentShape(Circle())
            }
            .accessibilityLabel(SyncCopy.text("menu.newPrivateTab"))
            .accessibilityIdentifier("tabs.newPrivate")
        }
        .padding(.horizontal, 20)
        .padding(.vertical, 12)
    }

    /// Which Space this is, since the Island is away while the grid is open.
    private func spaceName(_ space: SpaceRecord) -> some View {
        HStack(spacing: 8) {
            SpaceTile(color: space.color, symbol: space.symbol, size: 28)
            Text(space.name).blancDisplay(24, relativeTo: .title2).lineLimit(1)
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
        let paired = manager.split(for: tab.id) != nil
        return VStack(alignment: .leading, spacing: 8) {
            // A tap rather than a Button: a Button also fires when a sideways
            // swipe that closes the card lifts inside it.
            Group {
                ZStack {
                    style.raised
                    if let image = tab.thumbnail {
                        Image(uiImage: image).resizable().scaledToFill()
                    } else {
                        placeholder(tab)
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
            .shadow(color: .black.opacity(manager.activeTabId == tab.id ? 0.11 : 0.04), radius: 6, y: 3)
            .contentShape(Rectangle())
            .pointerLift(cornerRadius: 18)
            .onTapGesture { select(tab) }
            .contextMenu {
                TabMoveMenu(manager: manager, tab: tab, newGroup: { naming = .newGroup(tab.id) }, newSpace: { newSpaceTab = tab.id }, close: close)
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
            .accessibilityValue(paired ? SyncCopy.text("split.cornerLabel", ["site": tab.currentURL.host ?? title(tab)]) : "")
            .overlay(alignment: .bottomLeading) {
                // A saved pair still exists when the window only fits one pane.
                if paired {
                    Image(icon: "rectangle.split.2x1").font(.system(size: 16))
                        .frame(width: 36, height: 28)
                        .islandSurface(style, in: Capsule(), shadow: false)
                        .padding(8)
                        .accessibilityHidden(true)
                        .allowsHitTesting(false)
                }
            }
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
                        .islandSurface(style, in: Circle(), shadow: false)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                        .pointerHighlight(cornerRadius: 22)
                }
                .accessibilityLabel(SyncCopy.text("ios.tabs.close", ["title": title(tab)]))
            }
            HStack(spacing: 7) {
                if tab.isPrivate {
                    Image(icon: "eye.slash").font(.system(size: 14))
                        .accessibilityLabel(SyncCopy.text("tab.privateLabel"))
                } else if tab.currentURL.scheme == "blanc" {
                    Image("BlancTwo").resizable().scaledToFit().frame(width: 18, height: 18)
                        .accessibilityHidden(true)
                } else if let icon = manager.services.siteIcons.image(for: tab.currentURL) {
                    Image(uiImage: icon).resizable().scaledToFit().frame(width: 16, height: 16)
                        .clipShape(RoundedRectangle(cornerRadius: 4))
                        .accessibilityHidden(true)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text(title(tab)).blancFont(14, semibold: true).lineLimit(1)
                    if let host = tab.currentURL.host, tab.currentURL.scheme != "blanc", host != title(tab) {
                        Text(host).blancFont(12, relativeTo: .caption).foregroundStyle(style.secondary).lineLimit(1)
                    }
                }
            }
            .padding(.horizontal, 3)
        }
    }

    /// A quiet tab may have no snapshot. Identify it without waking the page
    /// or displaying its title twice.
    @ViewBuilder private func placeholder(_ tab: TabModel) -> some View {
        if tab.isPrivate {
            Image(icon: "eye.slash").font(.system(size: 32)).foregroundStyle(style.secondary)
        } else if tab.currentURL.scheme == "blanc" {
            Image("BlancTwo").resizable().scaledToFit().frame(width: 48, height: 48)
        } else if let icon = manager.services.siteIcons.image(for: tab.currentURL) {
            Image(uiImage: icon).resizable().scaledToFit().frame(width: 36, height: 36)
                .clipShape(RoundedRectangle(cornerRadius: 8))
        } else {
            Text(String(title(tab).prefix(1)).uppercased())
                .blancDisplay(34).dynamicTypeSize(.large)
                .foregroundStyle(style.accent)
                .frame(width: 68, height: 68)
                .background(style.accent.opacity(0.10), in: RoundedRectangle(cornerRadius: 22))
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
            // Undo brings the closed card back with this state kept, so it
            // came back still swiped away: a tab counted but not shown.
            .onAppear { dx = 0 }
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
