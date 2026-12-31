import SwiftUI
import WebKit

struct ContentView: View {
    let manager: TabsManager
    /// A pairing QR scanned with the Camera app (design 2026-10-28 §7.3).
    var pairLink: Binding<PairLinkRequest?> = .constant(nil)
    @Namespace private var islandSpace
    @State private var askingPair: PairLinkRequest?
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.blancVisualTheme) private var visualTheme
    private var isPrivate: Bool { manager.activeTab?.isPrivate ?? false }
    /// A private tab uses the private (dark) look whatever the appearance setting.
    private var style: BrowserStyle { BrowserStyle(scheme: colorScheme, visualTheme: visualTheme, isPrivate: isPrivate) }
    @State private var showTabGrid = false
    /// Which way the page is going; a finger's moves go straight to the stage.
    @State private var gridPage = TabGridMotion.Page.full
    /// Fades the grid in and out with Reduce Motion, in place of the stage.
    @State private var gridOpacity: Double = 1
    /// True while the stage stands in for the page, so a page playing video
    /// isn't drawn under the grid for nothing.
    @State private var pageHidden = false
    /// Each tab's card in the grid, so the page knows where any tab's sits.
    @State private var cardFrames = TabCardFrames()
    /// Pictures of the pages, which travel to and from the grid in their place.
    @State private var stage = PageStageView()
    /// The Island fades out as the grid opens and back as it closes.
    @State private var islandGoneForGrid = false
    /// Goes up as the grid opens or closes, so a delayed step can tell it's stale.
    @State private var gridPass = 0
    @State private var pageFrame = CGRect.zero
    /// M11: how far the page has followed a sideways swipe on the Island.
    @State private var swipeOffset: CGFloat = 0
    @State private var isSwiping = false
    /// True while a drag on the Island carries the page toward the tab grid.
    @State private var isLifting = false
    /// True while a switch's slide finishes; a new swipe waits for it.
    @State private var isCommitting = false
    /// Resets on its own when the drag ends or is cancelled.
    @GestureState private var isDragging = false
    @State private var pageWidth: CGFloat = 0
    /// The Island's height with its padding, so the Spaces card rises from it.
    @State private var islandHeight: CGFloat = 0
    /// Where the Island menu button is in the window, for the share popover on iPad.
    @State private var islandMenuFrame: CGRect = .zero
    @Environment(\.accessibilityReduceMotion) private var systemReduceMotion
    private var reduceMotion: Bool {
        #if DEBUG
        if UITestSeed.reduceMotion { return true }
        #endif
        return systemReduceMotion
    }
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass
    /// Duo-1: the unfolded layout on the Duo's inner display.
    private var layout: IslandLayout { IslandLayout(horizontalSizeClass, verticalSizeClass) }
    private var isPalettePanelOpen: Bool { manager.isPalettePresented && layout.palette == .panel }
    /// The palette's current placement, kept as state because the sheet's
    /// binding closure outlives the body that made it: read through `layout`
    /// there, an unfold would still look like a sheet and close the palette.
    @State private var paletteIsPanel = false

    /// Every page runs to every edge, as in Safari: under the status bar and
    /// the notch or Dynamic Island, the side strips (the iPhone Duo's camera
    /// and clock strip, an iPhone's notch in landscape), the home indicator and
    /// the floating Island. WebKit keeps the content clear of them and paints
    /// the page out to the edge, and iOS draws its own status bar over it.
    /// A split's panes sit inside the safe area instead, as cards clear of
    /// the Island.
    private var pageEdges: Edge.Set { shownSplit != nil ? [] : .all }

    private var islandAtTop: Bool { manager.settingsStore.islandPosition == .top }
    /// The screen edge the Island sits along, and slides past when it tucks.
    private var islandEdge: VerticalEdge { islandAtTop ? .top : .bottom }

    /// The Island's own band (the Island and its padding, without the banners
    /// over it), which websites leave room for at their end.
    @State private var islandBand: CGFloat = 0
    /// The screen's safe area, for the band a website is told the Island covers.
    @State private var safeArea = EdgeInsets()
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOverEnabled

    /// Out of the way while the page scrolls down, unless the person keeps it
    /// on screen in Settings. Never while something rises from it or sits over
    /// it, and never for VoiceOver, which reads the screen in order and would
    /// lose it.
    private var isIslandTucked: Bool {
        // Never beside a split or a Glance, which leave the Island's band free.
        guard manager.pageZoom == nil, manager.settingsStore.islandTucksOnScroll, manager.activeTab?.islandTucked == true,
              !voiceOverEnabled, shownSplit == nil, manager.glanceTab == nil else { return false }
        return !manager.isSpacesMenuPresented && !isPalettePanelOpen && manager.islandNotice == nil
            && manager.lastClosed == nil && manager.lastDeletedSpaceId == nil
    }

    private var isStartPage: Bool {
        manager.activeTab?.currentURL.scheme == "blanc" && manager.activeTab?.currentURL.host == "newtab"
    }

    /// Split View (F53): the current tab's split, when its panes show side
    /// by side here. Otherwise the focused pane fills the screen.
    private var shownSplit: TabSplit? {
        guard layout.showsSplitView, let split = manager.activeSplit,
              split.tabIds.allSatisfy({ id in manager.tabs.contains { $0.id == id } }) else { return nil }
        return split
    }

    /// The pages on screen: the split's panes, or the current tab alone.
    private var visibleTabs: [TabModel] {
        if let split = shownSplit { return split.tabIds.compactMap { id in manager.tabs.first { $0.id == id } } }
        return manager.activeTab.map { [$0] } ?? []
    }

    /// The divider's share while it's dragged, before it's saved.
    @GestureState private var draggedRatio: Double?
    private static let splitInset: CGFloat = 8
    private static let splitGap: CGFloat = 8
    private static let paneRadius: CGFloat = 20

    /// The page, the Island and what floats over them; `body` adds the
    /// sheets. Split in two so Xcode 26 can type-check each half.
    private var browser: some View {
        ZStack {
            style.background.ignoresSafeArea()
            // Measured inside `ignoresSafeArea`: outside it, this is the safe area.
            Color.clear
                .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { pageFrame = $0 }
                .ignoresSafeArea(edges: pageEdges)
            // One layout for one page or a split's panes: the current tab's
            // view keeps its identity when a split opens or closes around it,
            // so its web view moves and never reloads.
            SplitPaneLayout(ratio: draggedRatio ?? shownSplit?.ratio ?? 0.5,
                            inset: Self.splitInset, gap: Self.splitGap) {
                ForEach(visibleTabs, id: \.id) { tab in pane(tab) }
            }
            .overlay { if let split = shownSplit { splitDivider(split).opacity(showTabGrid ? 0 : 1) } }
            .padding(islandAtTop ? .top : .bottom, shownSplit != nil ? islandBand : 0)
            .ignoresSafeArea(edges: pageEdges)
            .offset(x: swipeOffset)
            .opacity(pageHidden ? 0 : 1)
            .accessibilityHidden(showTabGrid || (!layout.showsSplitView && manager.glanceTab != nil))
            // Keep the clock and its rays from peeking over a partial welcome sheet.
            // Leave the page mounted and the Island above the material.
            if manager.walkthrough.current != nil && isStartPage {
                Rectangle().fill(.thinMaterial).ignoresSafeArea()
                    .allowsHitTesting(false).accessibilityHidden(true)
            }
            // The grid takes the page's touches by covering it. `allowsHitTesting`
            // on the page would put a view around the web view that cuts it off
            // from the safe area, which moves the page and what its picture shows.
            if showTabGrid {
                TabGridView(manager: manager, close: { closeTabGrid() }, onCardFrame: { cardFrames.byTab[$0] = $1 })
                    .opacity(gridOpacity)
            }
            // Pictures of the pages, while they go to and from the grid.
            PageStageHost(stage: stage).ignoresSafeArea().allowsHitTesting(false).accessibilityHidden(true)
            if swipeOffset != 0, let tab = manager.activeTab,
               let neighbor = manager.neighbor(of: tab.id, offset: swipeOffset < 0 ? 1 : -1) {
                neighborPage(neighbor)
                    .offset(x: swipeOffset + (swipeOffset < 0 ? pageWidth : -pageWidth))
            }
            #if DEBUG
            if UITestSeed.pageGeometry { pageGeometryProbe }
            #endif
            // Glance (F34): a tab floating over the current page.
            ZStack {
                if showsGlance, let glance = manager.glanceTab {
                    if !layout.showsSplitView {
                        // Dim the full page, including the area behind the Island.
                        (style.scheme == .dark ? style.background : style.text).opacity(0.28)
                            .ignoresSafeArea(.container)
                            .onTapGesture { manager.closeGlance() }
                            .accessibilityHidden(true)
                    }
                    GlanceCard(manager: manager, tab: glance,
                               style: BrowserStyle(scheme: colorScheme, visualTheme: visualTheme, isPrivate: glance.isPrivate),
                               compact: !layout.showsSplitView, reduceMotion: reduceMotion)
                        .id(glance.id)
                        // Clear of the floating Island, which stays put while it's open.
                        .padding(islandAtTop ? .top : .bottom, islandBand)
                }
            }
            // It fades as the grid comes and goes, rather than blinking.
            .animation(.easeOut(duration: 0.18), value: showsGlance)
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { pageWidth = $0 }
        .onGeometryChange(for: EdgeInsets.self) { $0.safeAreaInsets } action: { safeArea = $0 }
        .overlay(alignment: islandAtTop ? .top : .bottom) {
            // Floats over every page. Tucked, it slides past the screen's edge
            // (or only fades, with Reduce Motion) and takes no touches.
            if !manager.isFindVisible {
                islandContainer
                    .offset(y: isIslandTucked && !reduceMotion ? (islandAtTop ? -(islandHeight + 80) : islandHeight + 40) : 0)
                    // Barely there, not gone, while it's being dragged: a view at
                    // zero opacity would lose the finger.
                    .opacity(isIslandTucked && reduceMotion ? 0 : islandGoneForGrid ? (isLifting ? 0.01 : 0) : 1)
                    .allowsHitTesting(!isIslandTucked && islandTakesTouches)
                    .accessibilityHidden(showTabGrid)
                    .animation(.snappy(duration: 0.3), value: isIslandTucked)
            }
        }
        .task(id: manager.findInteraction) { await manager.followFindVisibility() }
        .overlay(alignment: islandAtTop ? .top : .bottom) {
            if manager.isSpacesMenuPresented { spacesMenu }
        }
        .overlay(alignment: islandAtTop ? .top : .bottom) {
            ZStack {
                if isPalettePanelOpen { palettePanel.transition(.opacity) }
            }
            .animation(panelAnimation, value: isPalettePanelOpen)
            // While it fades out it's already gone: what it opened (the Spaces
            // card, a sheet) takes the next tap, not the fading panel.
            .allowsHitTesting(isPalettePanelOpen)
            .accessibilityHidden(!isPalettePanelOpen)
        }
        .onChange(of: manager.isPalettePresented) { _, presented in
            // The sheet runs this from its onDismiss; the panel has none.
            if !presented, paletteIsPanel { paletteClosed() }
        }
        .onChange(of: layout.palette, initial: true) { _, palette in paletteIsPanel = palette == .panel }
        .onChange(of: layout.showsSplitView, initial: true) { _, wide in manager.showsWideLayout = wide }
    }

    var body: some View {
        browser
        #if DEBUG
        // UI tests read the chosen theme here; release builds carry no probe.
        .overlay(alignment: .topLeading) {
            Color.clear.frame(width: 1, height: 1)
                .accessibilityElement()
                .accessibilityIdentifier("debug.visualTheme")
                .accessibilityValue(manager.settingsStore.visualTheme.rawValue)
        }
        #endif
        .sheet(item: Binding(get: { manager.spaceEditor }, set: { manager.spaceEditor = $0 })) { target in
            SpaceEditor(manager: manager, target: target)
        }
        .sheet(item: Binding(get: { manager.bringSpaceTarget }, set: { manager.bringSpaceTarget = $0 }),
               onDismiss: { manager.presentPendingSettings() }) { remote in
            BringSpaceSheet(manager: manager, remote: remote)
        }
        // A new window's unsaved tabs would close in a switch: ask first, as
        // desktop does.
        .confirmationDialog(SyncCopy.text("ws.decision.title", ["name": manager.setName(manager.pendingSetSwitch ?? "")]),
                            isPresented: Binding(get: { manager.pendingSetSwitch != nil },
                                                 set: { if !$0 { manager.pendingSetSwitch = nil } }),
                            titleVisibility: .visible) {
            Button(SyncCopy.text("ws.decision.closeAndSwitch"), role: .destructive) {
                if let id = manager.pendingSetSwitch { manager.show(set: id, closingUnsaved: true) }
            }
            if UIApplication.shared.supportsMultipleScenes {
                Button(SyncCopy.text("ws.decision.newWindow")) { manager.showPendingSetInNewWindow() }
            }
            Button(SyncCopy.text("common.cancel"), role: .cancel) { manager.pendingSetSwitch = nil }
        } message: {
            Text(SyncCopy.plural("ws.decision.closeUnsaved", count: manager.unsavedTabCount))
        }
        .alert(ReaderCopy.text("reader.title"), isPresented: Binding(get: { manager.readerError }, set: { manager.readerError = $0 })) {
            Button(SyncCopy.text("dialog.ok"), role: .cancel) {}
        } message: { Text(ReaderCopy.text("reader.unavailable")) }
        .onChange(of: manager.incomingLinkCount) { closeTabGrid() }
        .onAppear { manager.onPagePinch = { followPagePinch($0) } }
        // Like an ordinary incoming link, the pair question closes whatever is
        // open first; it's asked once that has gone, so the code is never lost.
        .onChange(of: pairLink.wrappedValue?.id, initial: true) {
            guard let request = pairLink.wrappedValue else { return }
            pairLink.wrappedValue = nil
            let covered = showTabGrid || manager.isPalettePresented
                || manager.settingsDestination != nil || manager.spaceEditor != nil
            closeTabGrid()
            manager.isPalettePresented = false
            manager.settingsDestination = nil
            manager.spaceEditor = nil
            Task {
                if covered { try? await Task.sleep(for: .milliseconds(600)) }
                askingPair = request
            }
        }
        .sheet(item: pairQuestionOutsideWalkthrough) { request in
            PairLinkConfirmView(engine: manager.syncEngine, code: request.code)
        }
        .sheet(isPresented: walkthroughPresented) {
            WalkthroughSheet(manager: manager, pairLink: $askingPair)
        }
        .sheet(item: Binding(get: { manager.settingsDestination }, set: { manager.settingsDestination = $0 })) { destination in
            SettingsSheet(manager: manager, destination: destination)
        }
        .sheet(isPresented: paletteSheetPresented,
               onDismiss: { if !manager.isPalettePresented { paletteClosed() } }) {
            PaletteSheet(manager: manager, islandAtTop: islandAtTop)
                .environment(\.colorScheme, panelScheme)
        }
    }

    /// The first-minute card (M18 §3). Swiping it away is closing it.
    private var walkthroughPresented: Binding<Bool> {
        Binding(get: { manager.walkthrough.current != nil },
                set: { presented in
                    if !presented, manager.walkthrough.current != nil {
                        manager.closeWalkthrough(usagePingShown: manager.settingsStore.usagePingShown,
                                                 searchSuggestionsShown: manager.settingsStore.searchSuggestionsShown)
                    }
                })
    }
    /// While the card is up, a pairing link's question rises from the card.
    private var pairQuestionOutsideWalkthrough: Binding<PairLinkRequest?> {
        Binding(get: { manager.walkthrough.current == nil ? askingPair : nil }, set: { askingPair = $0 })
    }

    /// The palette as a sheet. Unfolded, the palette is the panel instead;
    /// unfolding with the sheet open hands it over, text and all, without
    /// closing it. (Its own property: inline, Xcode 26 can't type-check `body`.)
    private var paletteSheetPresented: Binding<Bool> {
        Binding(get: { manager.isPalettePresented && layout.palette == .sheet },
                set: { presented in
                    // Unfolding also takes the sheet away; wait until the new
                    // layout has applied to tell that from a swipe down.
                    guard !presented else { return }
                    DispatchQueue.main.async {
                        if !paletteIsPanel { manager.isPalettePresented = false }
                    }
                })
    }

    /// Notices sit on the page's side of the Island, wherever it is.
    private var islandContainer: some View {
        VStack(spacing: 8) {
            if !islandAtTop { islandNotices }
            if let zoom = manager.pageZoom {
                pageZoomPill(zoom)
            } else {
                islandPill.frame(maxWidth: 600)
            }
            if islandAtTop { islandNotices }
        }
            .animation(reduceMotion ? nil : .snappy(duration: 0.22), value: manager.pageZoom != nil)
            .onChange(of: manager.activeTab?.currentURL) { manager.pageZoom = nil }
            .onChange(of: manager.activeTab?.reader != nil) { manager.pageZoom = nil }
            .onChange(of: showTabGrid) { if showTabGrid { manager.pageZoom = nil } }
            .padding(.horizontal, 16)
            .padding(.vertical, 10)
            .frame(maxWidth: .infinity)
            .centeredOnScreen(safeArea)
            .clearOfWindowControls(islandAtTop)
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { islandHeight = $0 }
            .environment(\.colorScheme, islandScheme)
            // Dark glass alone reads mid-gray over a light page; a private
            // tab's Island is plainly dark.
            .environment(\.islandGlassTint, isPrivate ? BrowserStyle.privateGlassTint(visualTheme) : nil)
            .animation(.easeInOut(duration: 0.25), value: islandScheme)
    }

    /// Light or dark for the Island and its notices. A private tab's are always
    /// dark. On glass (iOS 26) they follow the page's own background, so the
    /// Island is dark glass on a dark site, as the system's bars are; before
    /// that, and on a page with no solid background, they follow Blanc's theme.
    private var islandScheme: ColorScheme {
        let glass: Bool
        if #available(iOS 26, *) { glass = true } else { glass = false }
        return IslandScheme.resolve(isPrivate: isPrivate, pageScheme: manager.activeTab.flatMap { ColorScheme($0.pageStyle) },
                                    appScheme: colorScheme, glass: glass)
    }

    private var panelAnimation: Animation {
        reduceMotion ? .easeOut(duration: 0.2) : Self.swipeSpring
    }

    private var panelScheme: ColorScheme {
        IslandScheme.panel(island: islandScheme, appScheme: colorScheme, isPrivate: isPrivate, onStartPage: onStartPage)
    }

    private var islandStyle: BrowserStyle { BrowserStyle(scheme: islandScheme, visualTheme: visualTheme, isPrivate: isPrivate) }

    @ViewBuilder private var islandNotices: some View {
        if let notice = manager.islandNotice {
            HStack(spacing: 10) {
                Image(icon: notice.kind.rawValue)
                    .font(.system(size: 16, weight: .medium))
                    .foregroundStyle(islandStyle.raised)
                    .frame(width: 32, height: 32)
                    .background(islandStyle.text, in: Circle())
                    .accessibilityHidden(true)
                Text(notice.message)
                    .blancFont(14, semibold: true)
                    .foregroundStyle(islandStyle.text)
                    .lineLimit(3)
                    .truncationMode(notice.kind == .download ? .middle : .tail)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("send.banner")
            }
            .padding(.leading, 7).padding(.trailing, 17).padding(.vertical, 7)
            .islandSurface(islandStyle, in: RoundedRectangle(cornerRadius: 23), shadow: false)
            .frame(maxWidth: 520)
            .allowsHitTesting(false)
            .transition(.opacity)
        }
        // The overview owns Undo while it covers the page. Keeping an
        // invisible second button here exposes two actions to VoiceOver.
        if !showTabGrid { UndoBanner(manager: manager, style: islandStyle) }
    }

    private var islandPill: some View {
        addressPill
            .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { islandBand = $0 + 20 }
            // The panel takes the Island's place; hidden, not removed, so
            // the page's inset never changes under it.
            .islandGeometry(in: islandSpace, isSource: !isPalettePanelOpen, reduceMotion: reduceMotion)
            .opacity(isPalettePanelOpen ? 0 : 1)
            .animation(panelAnimation, value: isPalettePanelOpen)
            .allowsHitTesting(!isPalettePanelOpen)
            .accessibilityHidden(isPalettePanelOpen)
            .simultaneousGesture(DragGesture(minimumDistance: 12)
                .updating($isDragging) { _, dragging, _ in dragging = true }
                .onChanged { swipeChanged($0.translation) }
                .onEnded { swipeEnded($0.translation, predicted: $0.predictedEndTranslation) })
            // A two-finger swipe on a trackpad switches tabs the same way; it
            // never opens the tab grid, which is a touch gesture.
            .gesture(TrackpadSwipe(
                changed: { if !isLifting { swipeChanged($0, lifts: false) } },
                ended: { if !isLifting { swipeEnded($0, predicted: $1) } },
                cancelled: {
                    guard isSwiping else { return }
                    isSwiping = false
                    if !isCommitting { withAnimation(Self.swipeSpring) { swipeOffset = 0 } }
                }))
            .onChange(of: isDragging) { _, dragging in
                // A cancelled drag (a call, Control Center) gets no onEnded.
                if !dragging, isLifting {
                    isLifting = false
                    followPagePinch(.ended(opens: false))
                }
                guard !dragging, isSwiping else { return }
                isSwiping = false
                if !isCommitting { withAnimation(Self.swipeSpring) { swipeOffset = 0 } }
            }
            .accessibilityAction(named: SyncCopy.text("ios.island.showAllTabs")) { openTabGrid() }
            .accessibilityAction(named: SyncCopy.text("menu.nextTab")) { switchTab(by: 1) }
            .accessibilityAction(named: SyncCopy.text("menu.previousTab")) { switchTab(by: -1) }
    }

    /// The Spaces card over the page, lined up with the Island, which stays
    /// visible and usable beside it.
    private var spacesMenu: some View {
        ZStack(alignment: islandAtTop ? .top : .bottom) {
            Color.clear.contentShape(Rectangle())
                .ignoresSafeArea()
                .onTapGesture { withAnimation(.snappy) { manager.isSpacesMenuPresented = false } }
                .accessibilityHidden(true)
            SpacesCard(manager: manager, style: style, editorTarget: Binding(
                get: { nil },
                set: { target in
                    manager.isSpacesMenuPresented = false
                    manager.spaceEditor = target
                }))
                .frame(maxWidth: 600)
                .padding(.horizontal, 16)
                .centeredOnScreen(safeArea)
                .padding(islandAtTop ? .top : .bottom, islandHeight - 4)
                .transition(reduceMotion ? .opacity : .move(edge: islandAtTop ? .top : .bottom).combined(with: .opacity))
            Button("") { withAnimation(.snappy) { manager.isSpacesMenuPresented = false } }
                .keyboardShortcut(.cancelAction)
                .opacity(0)
                .accessibilityHidden(true)
        }
        // It opens from the palette panel while the panel's keyboard is still
        // going down; it sits at the Island's edge from the start rather than
        // riding the keyboard down.
        .ignoresSafeArea(.keyboard)
    }

    /// The palette growing from the Island in its place, at the Island's edge
    /// and above the keyboard, over the page (not dimmed, as desktop's ⌘L
    /// panel). A tap outside, a drag toward the Island or Escape closes it.
    private var palettePanel: some View {
        let shape = RoundedRectangle(cornerRadius: 28, style: .continuous)
        return ZStack(alignment: islandAtTop ? .top : .bottom) {
            Color.clear
                .contentShape(Rectangle())
                .ignoresSafeArea(.container)
                .onTapGesture { manager.isPalettePresented = false }
                .accessibilityHidden(true)
            PaletteSheet(manager: manager, placement: .panel, islandAtTop: islandAtTop)
                .frame(maxWidth: 600)
                // The shape goes on the panel itself, which hugs its rows,
                // not on the 520 pt room it may grow into.
                .clipShape(shape)
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("palette.panel")
                // Only the interactive content should determine the panel's
                // accessibility frame as results appear and disappear.
                .background {
                    Color.clear.islandSurface(BrowserStyle(scheme: panelScheme, visualTheme: visualTheme, isPrivate: isPrivate), in: shape)
                        .accessibilityHidden(true)
                        .allowsHitTesting(false)
                }
                .environment(\.colorScheme, panelScheme)
                .environment(\.islandGlassTint, isPrivate ? BrowserStyle.privateGlassTint(visualTheme) : nil)
                .islandGeometry(in: islandSpace, isSource: isPalettePanelOpen, reduceMotion: reduceMotion)
                .frame(maxHeight: 520, alignment: islandAtTop ? .top : .bottom)
                .padding(.horizontal, 16)
                .centeredOnScreen(safeArea)
                // Leave a tap target on the page even when the keyboard is up.
                .padding(.top, islandAtTop ? 10 : 44)
                .padding(.bottom, islandAtTop ? 44 : 10)
            Button("") { manager.isPalettePresented = false }
                .keyboardShortcut(.cancelAction)
                .opacity(0)
                .accessibilityHidden(true)
        }
    }

    /// What closing the palette leaves to do, sheet or panel: a Settings page,
    /// Space or Spaces menu asked for from it, or Find in page for `/find`.
    private func paletteClosed() {
        manager.presentPendingSettings()
        if manager.takeFindRequest() { manager.presentFind() }
    }

    // MARK: Split View (F53)

    /// A page: alone it fills the area; in a split it's a rounded card, its
    /// border darker when focused, with a corner tab naming its site.
    private func pane(_ tab: TabModel) -> some View {
        let split = shownSplit
        let focused = tab.id == manager.activeTabId
        let radius = split == nil ? 0 : Self.paneRadius
        return ZStack {
            WebView(tab: tab, onTouchDown: split != nil && !focused ? { manager.setActive(tab.id) } : nil,
                    cornerRadius: radius, islandInset: split == nil ? islandBand : 0, islandEdge: islandEdge,
                    safeArea: split == nil ? safeArea : EdgeInsets())
                .overlay {
                    // Until its first page commits, a web view is WebKit's
                    // blank white: keep the theme's background instead, or
                    // say why no page came.
                    if let failure = tab.loadFailure {
                        let failureStyle = BrowserStyle(scheme: colorScheme, visualTheme: visualTheme, isPrivate: tab.isPrivate)
                        // A single tab extends under the Island. Keep Retry in
                        // reach even when the message needs to scroll.
                        LoadFailureView(tab: tab, failure: failure, style: failureStyle)
                            .padding(split == nil ? safeArea : EdgeInsets())
                            .padding(islandAtTop ? .top : .bottom, split == nil ? islandBand : 0)
                            .background(failureStyle.background)
                    } else if !tab.hasCommitted {
                        style.background.allowsHitTesting(false)
                    }
                }
                // Unseen, it takes no touches. `allowsHitTesting` here would
                // cut it off from the safe area and move the page.
                .opacity(tab.reader == nil ? 1 : 0)
                .accessibilityHidden(tab.reader != nil)
            if let reader = tab.reader {
                ReaderWebView(reader: reader, islandInset: split == nil ? islandBand : 0, islandEdge: islandEdge,
                              safeArea: split == nil ? safeArea : EdgeInsets())
                    .id(ObjectIdentifier(reader))
            }
        }
        .overlay {
            if split != nil {
                RoundedRectangle(cornerRadius: radius, style: .continuous)
                    .strokeBorder(focused ? style.text.opacity(0.68) : style.border, lineWidth: focused ? 1.5 : 1)
                    .allowsHitTesting(false)
            }
        }
        .overlay(alignment: .bottomTrailing) {
            if split != nil { cornerTab(tab, focused: focused) }
        }
        .task(id: split?.id) { if split != nil { manager.wakePane(tab) } }
    }

    /// The Island already names the focused pane. The other pane keeps
    /// its domain visible even when both pages have the same title.
    private func cornerTab(_ tab: TabModel, focused: Bool) -> some View {
        let site = TabUIDelegate.glanceable(tab.currentURL)
            ? tab.currentURL.host ?? TabTitle.display(tab) : TabTitle.display(tab)
        let name = SyncCopy.text("split.cornerLabel", ["site": site])
        // Keep light text readable over bright pages when the browser is dark.
        let tint = style.isPrivate ? BrowserStyle.privateGlassTint(visualTheme)
            : (style.scheme == .dark ? style.raised.opacity(0.55) : nil)
        return HStack(spacing: 6) {
            if !focused {
                Button { manager.setActive(tab.id) } label: {
                    HStack(spacing: 7) {
                        PaneSiteIcon(tab: tab, manager: manager, size: 17)
                            .foregroundStyle(style.islandAccent)
                        ViewThatFits(in: .horizontal) {
                            Text(site).frame(maxWidth: 166).fixedSize(horizontal: true, vertical: false)
                            Text(site)
                        }
                        .blancFont(14, semibold: true)
                        .lineLimit(1).truncationMode(.middle)
                    }
                    .padding(.leading, 14)
                    .frame(minHeight: 44)
                    .contentShape(Capsule())
                    .pointerHighlight(cornerRadius: 22)
                }
                .accessibilityLabel(name)
                .accessibilityIdentifier("split.focus")
            }
            Button {
                withAnimation(reduceMotion ? nil : .snappy) { manager.closeTab(tab.id) }
            } label: {
                Image(icon: "xmark").font(.system(size: 13, weight: .semibold))
                    .foregroundStyle(focused ? style.raised : style.text)
                    .frame(width: 34, height: 34)
                    .background(focused ? style.text : style.text.opacity(0.08), in: Circle())
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
                    .pointerHighlight(cornerRadius: 22)
            }
            .accessibilityLabel(SyncCopy.text("ios.tabs.close", ["title": site]))
            .accessibilityIdentifier("split.close")
            .layoutPriority(1)
        }
        .buttonStyle(.plain)
        .foregroundStyle(style.text)
        .islandSurface(style, in: Capsule())
        .environment(\.islandGlassTint, tint)
        .environment(\.colorScheme, style.scheme)
        .contentShape(.contextMenuPreview, Capsule())
        .contextMenu { SplitMenu(manager: manager, tab: tab, offersSplit: true) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(name)
        .accessibilityIdentifier("split.corner")
        .padding(8)
    }

    /// Use displacement from the saved split, so touching the outer edge of
    /// the target doesn't move either page. GestureState also clears on cancel.
    private func splitDivider(_ split: TabSplit) -> some View {
        GeometryReader { geo in
            let width = geo.size.width - 2 * Self.splitInset
            let ratio = draggedRatio ?? split.ratio
            let leading = SplitModel.paneWidths(ratio, width: width, gap: Self.splitGap).leading
            let usable = max(1, width - Self.splitGap)
            let dragging = draggedRatio != nil
            Capsule()
                .fill(style.controlFill)
                .frame(width: dragging ? 6 : 4, height: dragging ? 60 : 44)
                .animation(reduceMotion ? nil : .snappy(duration: 0.18), value: dragging)
                .frame(width: 44, height: min(geo.size.height, 96))
                .pointerHighlight(cornerRadius: 22)
                .contentShape(Rectangle())
                .position(x: Self.splitInset + leading + Self.splitGap / 2, y: geo.size.height / 2)
                .gesture(DragGesture(minimumDistance: 3, coordinateSpace: .global)
                    .updating($draggedRatio) { value, live, _ in
                        live = SplitModel.clampRatio(split.ratio + Double(value.translation.width / usable))
                    }
                    .onEnded { value in
                        manager.setSplitRatio(split.id, split.ratio + Double(value.translation.width / usable))
                    })
                .onTapGesture(count: 2) {
                    withAnimation(reduceMotion ? nil : .snappy) { manager.setSplitRatio(split.id, 0.5) }
                }
                .accessibilityElement()
                .accessibilityLabel(SyncCopy.text("split.dividerLabel"))
                .accessibilityValue(Text(ratio, format: .percent.precision(.fractionLength(0))))
                .accessibilityAdjustableAction { direction in
                    let step = direction == .increment ? 0.1 : direction == .decrement ? -0.1 : 0
                    manager.setSplitRatio(split.id, split.ratio + step)
                }
                .accessibilityIdentifier("split.divider")
        }
    }

    /// The neighbor's last picture beside the page while it follows the finger,
    /// or its site's name on a plain card when it has none yet.
    private func neighborPage(_ tab: TabModel) -> some View {
        ZStack(alignment: .top) {
            BrowserStyle(scheme: colorScheme, visualTheme: visualTheme, isPrivate: tab.isPrivate).background
            if let picture = tab.thumbnail {
                Image(uiImage: picture).resizable().aspectRatio(contentMode: .fit)
            } else {
                Text(tab.currentURL.host() ?? tab.pageTitle)
                    .blancFont(17)
                    .frame(maxHeight: .infinity)
            }
        }
        .ignoresSafeArea(edges: pageEdges)
        .allowsHitTesting(false)
    }

    /// A trackpad's swipe never lifts: the tab grid is a touch gesture.
    private func swipeChanged(_ translation: CGSize, lifts: Bool = true) {
        guard !isCommitting else { return }
        if isLifting {
            let lifted = TabGridMotion.lifted(translation, islandAtTop: islandAtTop, height: pageFrame.height)
            followPagePinch(.moved(scale: lifted.scale, translation: lifted.translation))
            return
        }
        if lifts, !isSwiping, islandTakesTouches, TabGridMotion.isLift(translation, islandAtTop: islandAtTop) {
            isLifting = true
            followPagePinch(.started)
            return
        }
        // Side by side, the Island's sideways swipe would slide two pages at
        // once; the tab grid and palette switch tabs instead.
        guard shownSplit == nil else { return }
        if !isSwiping {
            guard IslandSwipe.isSideways(translation) else { return }
            isSwiping = true
        }
        guard !reduceMotion else { return }
        let id = manager.activeTabId
        swipeOffset = IslandSwipe.displayed(translation.width,
                                            hasPrevious: manager.neighbor(of: id, offset: -1) != nil,
                                            hasNext: manager.neighbor(of: id, offset: 1) != nil)
    }

    /// The finger lifted from carrying the page: on to the grid or back.
    private func endLift(_ translation: CGSize, predicted: CGSize) {
        isLifting = false
        let opens = TabGridMotion.liftOpens(travel: TabGridMotion.liftTravel(translation, islandAtTop: islandAtTop),
                                            predicted: TabGridMotion.liftTravel(predicted, islandAtTop: islandAtTop))
        followPagePinch(.ended(opens: opens))
    }

    private func swipeEnded(_ translation: CGSize, predicted: CGSize) {
        guard !isCommitting else { return }
        if isLifting {
            endLift(translation, predicted: predicted)
            return
        }
        guard isSwiping else { return }
        isSwiping = false
        let id = manager.activeTabId
        let outcome = IslandSwipe.outcome(dx: translation.width,
                                          predictedDx: predicted.width,
                                          width: max(pageWidth, 1),
                                          hasPrevious: manager.neighbor(of: id, offset: -1) != nil,
                                          hasNext: manager.neighbor(of: id, offset: 1) != nil)
        switch outcome {
        case .stay: withAnimation(Self.swipeSpring) { swipeOffset = 0 }
        case .next: switchTab(by: 1)
        case .previous: switchTab(by: -1)
        }
    }

    private static let swipeSpring = Animation.spring(response: 0.35, dampingFraction: 0.85)

    /// Goes to the next (1) or previous (-1) tab: the page slides the rest of
    /// the way, or cross-fades with Reduce Motion.
    private func switchTab(by offset: Int) {
        guard !isCommitting else { return }
        guard let target = manager.neighbor(of: manager.activeTabId, offset: offset) else {
            withAnimation(Self.swipeSpring) { swipeOffset = 0 }
            return
        }
        UISelectionFeedbackGenerator().selectionChanged()
        if reduceMotion {
            withAnimation(.easeInOut(duration: 0.2)) { manager.setActive(target.id) }
            return
        }
        isCommitting = true
        withAnimation(Self.swipeSpring) {
            swipeOffset = offset > 0 ? -pageWidth : pageWidth
        } completion: {
            isCommitting = false
            var settle = Transaction()
            settle.disablesAnimations = true
            withTransaction(settle) {
                manager.setActive(target.id)
                swipeOffset = 0
            }
        }
    }

    /// Off while the grid is up, on again as soon as the page is on its way
    /// back, so a quick tap or swipe after a short drag isn't lost.
    private var islandTakesTouches: Bool { !showTabGrid || isLifting || gridPage == .full }

    /// Glance stays through a lift, which may still settle back.
    private var showsGlance: Bool { shownSplit == nil && (!showTabGrid || isLifting) }

    /// Where the page area's panes sit: the whole of it for one page.
    private var paneFrames: [CGRect] {
        var area = pageFrame
        if shownSplit != nil {
            area.size.height -= islandBand
            if islandAtTop { area.origin.y += islandBand }
        }
        return SplitPaneLayout(ratio: draggedRatio ?? shownSplit?.ratio ?? 0.5, inset: Self.splitInset, gap: Self.splitGap)
            .frames(in: area, count: visibleTabs.count)
    }

    /// Where each page on screen sits at a point of the motion.
    private func stageSpots(_ page: TabGridMotion.Page, cards: [UUID: CGRect] = [:]) -> [UUID: PageStageView.Spot] {
        let panes = paneFrames
        var spots: [UUID: PageStageView.Spot] = [:]
        for (index, tab) in visibleTabs.enumerated() {
            let pane = panes.indices.contains(index) ? panes[index] : pageFrame
            let motion = TabGridMotion.transform(page, pane: pane, in: pageFrame, card: cards[tab.id],
                                                 centered: tab.currentURL.scheme == "blanc")
            spots[tab.id] = PageStageView.Spot(clip: TabGridMotion.clip(page, motion, pane: pane, card: cards[tab.id]),
                                               scale: motion.scale,
                                               radius: max(motion.cornerRadius * motion.scale, shownSplit == nil ? 0 : Self.paneRadius))
        }
        return spots
    }

    /// A tab's last picture on a plain page, for a tab that isn't on the stage.
    private func stagePicture(_ tab: TabModel, size: CGSize) -> UIView {
        let view = UIView(frame: CGRect(origin: .zero, size: size))
        view.backgroundColor = UIColor(BrowserStyle(scheme: colorScheme, visualTheme: visualTheme, isPrivate: tab.isPrivate).background)
        if let image = tab.pagePicture ?? tab.thumbnail, image.size.width > 0 {
            let picture = UIImageView(image: image)
            let height = size.width * image.size.height / image.size.width
            let top = TabGridMotion.pictureTop(centered: tab.currentURL.scheme == "blanc", paneHeight: size.height,
                                               pictureHeight: height, capturedTop: tab.pagePictureTop,
                                               pageTop: shownSplit == nil ? stage.window?.safeAreaInsets.top ?? 0 : 0)
            picture.frame = CGRect(x: 0, y: top, width: size.width, height: height)
            view.addSubview(picture)
        }
        return view
    }

    /// Puts each page on screen on the stage, as it stands if `live`.
    private func stagePages(live: Bool) {
        stage.setCover(UIColor(style.surface))
        stage.keepPages(live ? [] : Set(visibleTabs.map(\.id)))
        let panes = paneFrames
        for (index, tab) in visibleTabs.enumerated() {
            let size = (panes.indices.contains(index) ? panes[index] : pageFrame).size
            guard live || !stage.hasPage(tab.id, size: size) else { continue }
            let content = (live ? tab.existingWebView?.snapshotView(afterScreenUpdates: false) : nil)
                ?? stagePicture(tab, size: size)
            stage.addPage(tab.id, content: content, size: size, centered: tab.currentURL.scheme == "blanc")
        }
    }

    /// The cards of the pages on screen, as the grid has them now.
    private var shownCards: [UUID: CGRect] {
        Dictionary(uniqueKeysWithValues: visibleTabs.compactMap { tab in cardFrames.byTab[tab.id].map { (tab.id, $0) } })
    }

    /// Opens the grid over the page, with the page's picture over it at full size.
    private func revealTabGrid() {
        // Kept off the first frame of the motion: a web page's picture comes
        // back later, and the page covers its card until it lands. Blanc's own
        // pages are drawn as they stand, for the native clock.
        for tab in visibleTabs {
            if tab.currentURL.scheme == "blanc" {
                tab.captureThumbnail(afterScreenUpdates: false)
            } else {
                Task { await tab.capturePreparedThumbnail() }
            }
        }
        gridPass += 1
        cardFrames.byTab = [:]
        gridPage = .pinching(scale: 1, translation: .zero)
        if reduceMotion {
            // Barely there, not gone: at zero, the page would take touches
            // and VoiceOver wouldn't find the grid.
            gridOpacity = 0.01
        } else {
            gridOpacity = 1
            stagePages(live: true)
            stage.place(stageSpots(.full), coverAlpha: 1)
            pageHidden = true
        }
        withAnimation(.easeOut(duration: 0.15)) { islandGoneForGrid = true }
        showTabGrid = true
        manager.tabGridOpened()
        UIAccessibility.post(notification: .screenChanged, argument: nil)
    }

    /// From the Island's swipe or VoiceOver: the same landing a pinch ends in.
    private func openTabGrid() {
        revealTabGrid()
        settleInTabGrid()
    }

    private func settleInTabGrid(waitingForCards: Bool = true) {
        // A link can close the grid before a delayed landing runs.
        guard showTabGrid else { return }
        // A flick can end before the cards are laid out, and the landing reads
        // them once.
        if waitingForCards, shownCards.count < visibleTabs.count {
            let pass = gridPass
            Task { @MainActor in
                try? await Task.sleep(for: .milliseconds(40))
                if pass == gridPass { settleInTabGrid(waitingForCards: false) }
            }
            return
        }
        gridPage = .card
        if reduceMotion {
            withAnimation(.easeInOut(duration: 0.2)) { gridOpacity = 1 }
            return
        }
        let pass = gridPass
        stage.animate(to: stageSpots(.card, cards: shownCards), coverAlpha: 0) {
            if pass == gridPass { stage.fadeOut() }
        }
    }

    private func closeTabGrid() {
        guard showTabGrid else { return }
        isLifting = false
        if !reduceMotion {
            // Interrupted on its way down, a page carries on from where it is.
            let landed = stage.isHidden
            stagePages(live: false)
            if landed { stage.place(stageSpots(.card, cards: shownCards), coverAlpha: 0) }
        }
        returnToPage()
    }

    /// The page back to full size, from a card or a pinch that let go.
    private func returnToPage() {
        gridPass += 1
        let pass = gridPass
        gridPage = .full
        withAnimation(.easeOut(duration: 0.2)) { islandGoneForGrid = false }
        if reduceMotion {
            withAnimation(.easeInOut(duration: 0.2)) { gridOpacity = 0 } completion: {
                if pass == gridPass { showTabGrid = false }
            }
            return
        }
        stage.animate(to: stageSpots(.full), coverAlpha: 1) {
            guard pass == gridPass else { return }
            pageHidden = false
            showTabGrid = false
            stage.fadeOut(removing: true)
        }
    }

    #if DEBUG
    /// For UI tests: the page's frame height and the web view's safe top.
    private var pageGeometryProbe: some View {
        TimelineView(.periodic(from: .now, by: 0.25)) { _ in
            Color.clear.frame(width: 1, height: 1)
                .accessibilityElement()
                .accessibilityIdentifier("test.pageGeometry")
                // Verbatim: a localized string groups an iPad's 1210 as "1,210".
                .accessibilityValue(Text(verbatim: "\(Int(pageFrame.height)) \(Int(manager.activeTab?.existingWebView?.safeAreaInsets.top ?? -1))"))
        }
        .allowsHitTesting(false)
    }
    #endif

    /// A pinch moves the page's picture directly: nothing redraws for a finger.
    private func followPagePinch(_ update: PagePinchUpdate) {
        switch update {
        case .started:
            revealTabGrid()
        case .moved(let scale, let translation):
            guard !reduceMotion else { return }
            let page = TabGridMotion.Page.pinching(scale: scale, translation: translation)
            stage.place(stageSpots(page), coverAlpha: 1 - 0.85 * TabGridMotion.progress(page))
        case .ended(let opens):
            if opens { settleInTabGrid() } else { returnToPage() }
        }
    }

    private var islandButtons: IslandLayout.Buttons {
        layout.buttons(backForward: manager.settingsStore.islandBackForward,
                       canGoForward: manager.activeTab?.canGoForward == true,
                       isLoading: manager.activeTab?.isLoading == true)
    }

    /// The closed Island, in the desktop Island's resting shape: rounded
    /// corners rather than a capsule, so it reads as Blanc's Island and not a
    /// search field (owner, 2026-11-21). It was 44 pt, the touch minimum, with
    /// 44 pt buttons and 17 pt corners; the owner asked for it slightly taller
    /// and wider (2026-12-30), and the corners grew with the height.
    static let islandHeight: CGFloat = 50
    static let islandButtonWidth: CGFloat = 48
    static let islandCornerRadius: CGFloat = 19

    /// Back (or Reload), Forward when there's somewhere to go, the page menu,
    /// the site, and New Tab (Stop while a page loads). No dividers, no tab
    /// dots (owner, 2026-11-21: not useful on a phone, where the swipe moves
    /// the page itself), and only as wide as what it holds.
    private var addressPill: some View {
        let buttons = islandButtons
        let tab = manager.activeTab
        let shape = RoundedRectangle(cornerRadius: Self.islandCornerRadius, style: .continuous)
        return HStack(spacing: 0) {
            if buttons.leading == .back { backButton } else { reloadButton }
            if buttons.forward {
                forwardButton.transition(reduceMotion ? .opacity : .move(edge: .leading).combined(with: .opacity))
            }
            islandMark
            // The Start Page has no site to show, so it invites a search,
            // dimmed like a placeholder. VoiceOver still hears "Start Page".
            // The site in SemiBold, as Safari draws its address, so it holds
            // up over busy pages; the placeholder stays regular.
            Text(onStartPage ? SyncCopy.text("pill.placeholder") : displayDomain)
                .blancFont(15, semibold: !onStartPage)
                .tracking(0.15)
                .lineLimit(1)
                .truncationMode(onStartPage ? .tail : .middle)
                .opacity(onStartPage ? 0.65 : 1)
                .padding(.trailing, 6)
                .frame(minWidth: 44, minHeight: Self.islandHeight)
                .pointerHighlight()
                .contentShape(Rectangle())
                // A tap rather than a Button: a Button also fires when a sideways
                // swipe on the Island lifts inside it, a tap fails once the finger moves.
                .onTapGesture { manager.isPalettePresented = true }
                .accessibilityElement(children: .ignore)
                .accessibilityAddTraits(.isButton)
                .accessibilityAction { manager.isPalettePresented = true }
                .accessibilityLabel(SyncCopy.text("ios.island.searchOrSwitch", ["domain": displayDomain]))
                .accessibilityValue(SyncCopy.plural("tabsMenu.header", count: manager.tabs.count))
                .accessibilityIdentifier("pill.palette")

            ZStack {
                if buttons.trailing == .stop {
                    Button { tab?.stop() } label: {
                        Image(icon: "stop.circle").frame(width: Self.islandButtonWidth, height: Self.islandHeight).pointerHighlight()
                    }
                    .accessibilityLabel(SyncCopy.text("ios.island.stop"))
                    .islandLargeContent(SyncCopy.text("ios.island.stop"), icon: "stop.circle")
                    .transition(.opacity)
                } else {
                    Button { manager.createTab() } label: {
                        Image(icon: "plus").frame(width: Self.islandButtonWidth, height: Self.islandHeight).pointerHighlight()
                    }
                    .accessibilityLabel(SyncCopy.text("tab.new"))
                    .islandLargeContent(SyncCopy.text("tab.new"), icon: "plus")
                    .transition(.opacity)
                }
            }
            .animation(reduceMotion ? .easeOut(duration: 0.2) : Self.swipeSpring, value: buttons.trailing)
        }
        .padding(.horizontal, 7)
        .font(.system(size: 15, weight: .semibold))
        // The Island keeps its height at the largest text sizes, where the site's
        // name stretched it; its buttons show large on a press and hold instead.
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        // Not .plain: over Liquid Glass on iOS 26, plain buttons took no taps
        // at all, while the site's tap still worked; borderless ones do, and
        // draw in the row's ink all the same (CI and an iOS 26.5 simulator,
        // 2026-11-03).
        .buttonStyle(.borderless)
        .foregroundStyle(islandStyle.text)
        .overlay {
            if let tab {
                IslandProgress(tab: tab, tint: islandStyle.text.opacity(0.55))
                    .frame(maxHeight: .infinity, alignment: islandAtTop ? .top : .bottom)
                    .clipShape(shape)
            }
        }
        .islandSurface(islandStyle, in: shape)
        // A tab dragged from another window's grid or palette moves here.
        .tabDrop(into: manager)
        .animation(reduceMotion ? nil : Self.swipeSpring, value: displayDomain)
        .animation(reduceMotion ? nil : Self.swipeSpring, value: buttons.forward)
    }

    /// Keep the page readable while stepping through sizes. The percentage is also
    /// the Actual Size button, with the same reset gesture at every zoom level.
    private func pageZoomPill(_ level: Double) -> some View {
        let percent = level.formatted(.percent.precision(.fractionLength(0)))
        let shape = RoundedRectangle(cornerRadius: Self.islandCornerRadius, style: .continuous)
        return HStack(spacing: 0) {
            Button { manager.zoomActive(step: -1) } label: {
                Image(icon: "minus.magnifyingglass").frame(width: Self.islandButtonWidth, height: Self.islandHeight).pointerHighlight()
            }
            .disabled(level <= TabShortcuts.zoomLevels.first!)
            .accessibilityLabel(SyncCopy.text("menu.zoomOut"))
            .accessibilityIdentifier("zoom.out")
            .islandLargeContent(SyncCopy.text("menu.zoomOut"), icon: "minus.magnifyingglass")
            Button { manager.zoomActive(step: 0) } label: {
                HStack(spacing: 5) {
                    if level != 1 {
                        Image(icon: "arrow.clockwise").font(.system(size: 14))
                    }
                    Text(percent)
                        .blancFont(16, role: .count)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                .frame(width: 88, height: 32)
                .background(islandStyle.text.opacity(0.09), in: Capsule())
                .frame(height: Self.islandHeight)
                .pointerHighlight()
            }
            .accessibilityLabel(SyncCopy.text("menu.actualSize"))
            .accessibilityValue(percent)
            .accessibilityIdentifier("zoom.reset")
            .islandLargeContent(SyncCopy.text("menu.actualSize"), icon: "1.magnifyingglass")
            Button { manager.zoomActive(step: 1) } label: {
                Image(icon: "plus.magnifyingglass").frame(width: Self.islandButtonWidth, height: Self.islandHeight).pointerHighlight()
            }
            .disabled(level >= TabShortcuts.zoomLevels.last!)
            .accessibilityLabel(SyncCopy.text("menu.zoomIn"))
            .accessibilityIdentifier("zoom.in")
            .islandLargeContent(SyncCopy.text("menu.zoomIn"), icon: "plus.magnifyingglass")
            Button { manager.pageZoom = nil } label: {
                Image(icon: "checkmark")
                    .foregroundStyle(islandStyle.raised)
                    .frame(width: 36, height: 36)
                    .background(islandStyle.text, in: RoundedRectangle(cornerRadius: 14))
                    .frame(width: Self.islandButtonWidth, height: Self.islandHeight)
                    .pointerHighlight()
            }
            .keyboardShortcut(.cancelAction)
            .accessibilityLabel(SettingsCopy.text("done"))
            .accessibilityIdentifier("zoom.done")
            .islandLargeContent(SettingsCopy.text("done"), icon: "checkmark")
        }
        .buttonStyle(.plain)
        .foregroundStyle(islandStyle.text)
        .font(.system(size: 19, weight: .medium))
        .islandSurface(islandStyle, in: shape)
    }

    private var reloadButton: some View {
        Button { manager.activeTab?.reload() } label: {
            Image(icon: "arrow.clockwise")
                .frame(width: Self.islandButtonWidth, height: Self.islandHeight)
                .pointerHighlight()
        }
        .accessibilityLabel(SyncCopy.text("ios.island.reload"))
        .islandLargeContent(SyncCopy.text("ios.island.reload"), icon: "arrow.clockwise")
    }

    private var backButton: some View {
        let tab = manager.activeTab
        return Button { tab?.goBack() } label: {
            Image(icon: "chevron.left").frame(width: Self.islandButtonWidth, height: Self.islandHeight)
                .opacity(tab?.canGoBack == true ? 1 : 0.35)
                .pointerHighlight()
        }
        .disabled(tab?.canGoBack != true)
        .accessibilityLabel(SyncCopy.text("pill.back"))
        .islandLargeContent(SyncCopy.text("pill.back"), icon: "chevron.left")
        .accessibilityIdentifier("pill.back")
    }

    /// Shown only while there's somewhere to go (`IslandLayout.buttons`).
    private var forwardButton: some View {
        Button { manager.activeTab?.goForward() } label: {
            Image(icon: "chevron.right").frame(width: Self.islandButtonWidth, height: Self.islandHeight)
                .pointerHighlight()
        }
        .accessibilityLabel(SyncCopy.text("pill.forward"))
        .islandLargeContent(SyncCopy.text("pill.forward"), icon: "chevron.right")
        .accessibilityIdentifier("pill.forward")
    }

    /// The site's own icon on the page menu, the 2 on Blanc's pages, and
    /// a globe until a site's icon is known.
    private var menuGlyph: IslandMarkButton.Glyph {
        guard let url = manager.activeTab?.currentURL, url.scheme != "blanc" else { return .blanc }
        if let image = manager.services.siteIcons.image(for: url) { return .favicon(image) }
        return .globe
    }

    private var islandMark: some View {
        IslandMarkButton(glyph: menuGlyph, tint: islandStyle.text,
                         accessibilityValue: isPrivate ? SyncCopy.text("tab.privateLabel") : nil,
                         menu: islandMenuElements)
            .frame(width: Self.islandButtonWidth, height: Self.islandHeight)
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { islandMenuFrame = $0 }
    }

    /// The Island menu's entries for the current page (`IslandMenu`).
    private func islandMenuElements() -> [UIMenuElement] {
        let tab = manager.activeTab
        func action(_ key: String, _ symbol: String, _ run: @escaping () -> Void) -> UIAction {
            UIAction(title: SyncCopy.text(key), image: UIImage.icon(symbol)) { _ in run() }
        }
        func tinted(_ image: UIImage?, active: Bool) -> UIImage? {
            return active ? image?.withTintColor(UIColor(islandStyle.controlFill), renderingMode: .alwaysOriginal) : image
        }
        let items = IslandMenu.items(for: tab, manager: manager)
        func element(_ item: IslandMenuItem) -> UIMenuElement? {
            switch item {
            case .closePrivateTab:
                guard let tab else { return nil }
                return UIAction(title: SyncCopy.text("ios.island.closePrivateTab"),
                                image: UIImage.icon("xmark.circle"), attributes: .destructive) { _ in
                    manager.closeTab(tab.id)
                }
            case .customizeStartPage:
                return action("newtab.customize.button", "slider.horizontal.3") { manager.customizeStartPage() }
            case .blocking(let on):
                // Worded by its state, like Save to Favorites: a checkmark on one row makes UIKit indent
                // every row of the menu for a checkmark column (owner, December 13, 2026).
                guard let tab, let site = AdblockExceptions.host(for: tab.currentURL) else { return nil }
                let toggle = UIAction(title: SyncCopy.text(on ? "ios.island.allowAds" : "ios.island.blockAds", ["site": site]),
                                      image: tinted(UIImage.icon(on ? "shield" : "shield.slash"), active: on)) { _ in
                    guard manager.activeTab === tab, manager.settingsStore.adblockEnabled,
                          AdblockExceptions.host(for: tab.currentURL) == site else { return }
                    manager.setSiteProtection(tab, on: !on)
                }
                let status = SettingsCopy.text("blocker") + " · " + SettingsCopy.text(on ? "on" : "off")
                return UIMenu(title: status, options: .displayInline, children: [toggle])
            case .blockingSettings:
                let settings = action("shield.settings", "shield.slash") { manager.showSettings(.privacy) }
                return UIMenu(title: SyncCopy.text("shield.count.globalOff"), options: .displayInline,
                              children: [settings])
            case .favorite(let saved):
                guard let tab else { return nil }
                return UIAction(title: SyncCopy.text(saved ? "tabMenu.removeFavorite" : "tabMenu.saveFavorite"),
                                image: tinted(UIImage.icon(saved ? "heart.fill" : "heart"), active: saved)) { _ in
                    manager.toggleFavorite(tab)
                    // Said, as Copy Link is: the menu closes with nothing on the page changed.
                    Feedback.tap()
                    manager.showNotice(SyncCopy.text(saved ? "ios.favorites.removed" : "ios.favorites.saved"),
                                       kind: saved ? .removed : .saved)
                }
            case .send:
                guard let tab else { return nil }
                return UIMenu(title: SyncCopy.text("tabMenu.sendToDevice"), image: UIImage.icon("paperplane"),
                              children: manager.syncEngine.sendTargets.map { target in
                                  // A shared iOS platform tag cannot distinguish an iPad from an iPhone.
                                  let desktop = ["darwin", "win32", "linux"].contains(target.platform)
                                  return UIAction(title: target.name, image: UIImage.icon(desktop ? "desktopcomputer" : "cloud")) { _ in
                                      manager.send(tab, to: target)
                                  }
                              })
            case .share:
                guard let tab else { return nil }
                return action("share.picker.share", "square.and.arrow.up") { share(tab.currentURL) }
            case .copyLink:
                guard let tab else { return nil }
                return action("tabMenu.copyLink", "link") { manager.copyLink(tab) }
            case .reload:
                // Stop while the page loads, as the Island's own button does.
                guard let tab else { return nil }
                return tab.isLoading
                    ? action("ios.island.stop", "stop.circle") { tab.stop() }
                    : action("menu.reload", "arrow.clockwise") { tab.reload() }
            case .find:
                return action("menu.findInPage", "magnifyingglass") { manager.presentFind() }
            case .reader(let on):
                return UIAction(title: ReaderCopy.text(on ? "reader.exit" : "reader.enter"), image: tinted(UIImage.icon("doc.text"), active: on)) { _ in
                    manager.toggleReaderMode()
                }
            case .requestSite(let mobile):
                guard let tab else { return nil }
                return action(mobile ? "ios.menu.requestMobileSite" : "ios.menu.requestDesktopSite",
                              mobile ? "iphone" : "desktopcomputer") { manager.setMobileSite(tab, mobile: mobile) }
            case .pageZoom:
                return action("ios.island.pageZoom", "textformat.size") { manager.showPageZoom() }
            case .desktopSite(let on):
                guard let tab else { return nil }
                return action(on ? "ios.island.mobileSite" : "ios.island.desktopSite", on ? "iphone" : "desktopcomputer") {
                    tab.setDesktopSite(!on)
                }
            case .glance:
                return UIMenu(title: SyncCopy.text("tabMenu.glance"), image: UIImage.icon("rectangle.on.rectangle"),
                              children: manager.glanceCandidates.map { other in
                                  UIAction(title: TabTitle.display(other)) { _ in manager.showInGlance(other.id) }
                              })
            case .closeGlance:
                return action("menu.closeGlance", "xmark.rectangle") { manager.closeGlance() }
            case .newTab:
                return action("tab.new", "plus") { manager.createTab() }
            case .allTabs:
                return action("ios.island.allTabs", "doc.on.doc") { openTabGrid() }
            case .newPrivateTab:
                return action("menu.newPrivateTab", "eye.slash") { manager.createTab(isPrivate: true) }
            case .settings:
                return action("menu.settings", "gearshape") { manager.showSettings() }
            }
        }
        let groups = Dictionary(grouping: items, by: \.section)
        return IslandMenuItem.Section.allCases.flatMap { section -> [UIMenuElement] in
            let children = (groups[section] ?? []).compactMap(element)
            // Protection already has its own section title. A subtitle on
            // the toggle would also change its spoken action name.
            guard !children.isEmpty, section != .protection else { return children }
            // Up to three labeled controls per strip. Longer names keep a full row.
            return [UIMenu(options: .displayInline, preferredElementSize: section.compact ? .medium : .large,
                           children: children)]
        }
    }

    private func share(_ url: URL) {
        guard let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
                .first(where: { $0.activationState == .foregroundActive }),
              let window = scene.windows.first(where: \.isKeyWindow),
              var presenter = window.rootViewController else { return }
        while let presented = presenter.presentedViewController { presenter = presented }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        // Anchor the iPad share popover to the Island menu button so it
        // points to its source even when the Island changes position.
        if let popover = sheet.popoverPresentationController {
            popover.sourceView = window
            popover.sourceRect = islandMenuFrame == .zero
                ? CGRect(x: window.bounds.midX, y: window.bounds.midY, width: 0, height: 0) : islandMenuFrame
            if islandMenuFrame == .zero { popover.permittedArrowDirections = [] }
        }
        presenter.present(sheet, animated: true)
    }

    private var onStartPage: Bool {
        guard let url = manager.activeTab?.currentURL else { return true }
        return url.scheme == "blanc" && url.host == "newtab"
    }

    private var displayDomain: String {
        let startPage = SyncCopy.text("ios.tabs.startPage")
        guard let url = manager.activeTab?.currentURL else { return startPage }
        if url.scheme == "blanc" {
            switch url.host {
            case "newtab": return startPage
            case "bookmarks": return SyncCopy.text("pagesNav.bookmarks")
            case "history": return SyncCopy.text("pagesNav.history")
            case "settings": return SyncCopy.text("pagesNav.settings")
            default: return url.host?.capitalized ?? startPage
            }
        }
        let host = url.host ?? startPage
        return host.hasPrefix("www.") ? String(host.dropFirst(4)) : host
    }
}

#Preview { ContentView(manager: TabsManager()) }

private extension View {
    @ViewBuilder func islandGeometry(in space: Namespace.ID, isSource: Bool, reduceMotion: Bool) -> some View {
        if reduceMotion { self }
        else { matchedGeometryEffect(id: "island", in: space, isSource: isSource) }
    }

    /// An iPad window's close and resize controls sit in its top corner: at
    /// the top of a small window the Island starts after them.
    @ViewBuilder func clearOfWindowControls(_ atTop: Bool) -> some View {
        if #available(iOS 26, *), atTop {
            containerCornerOffset(.leading, sizeToFit: true)
        } else {
            self
        }
    }
}

/// A hairline along the Island's outer edge that fills as the page loads,
/// then fades. Its own view, so a load's progress redraws only this.
struct IslandProgress: View {
    let tab: TabModel
    let tint: Color

    var body: some View {
        GeometryReader { geo in
            Rectangle().fill(tint)
                .frame(width: geo.size.width * max(0.06, min(tab.loadProgress, 1)))
                .animation(.easeOut(duration: 0.2), value: tab.loadProgress)
        }
        .frame(height: 2)
        .opacity(tab.isLoading ? 1 : 0)
        .animation(.easeOut(duration: 0.25), value: tab.isLoading)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }
}

/// Split View (F53): one subview fills the area; two sit side by side,
/// inset, with a gap between them that the divider sits in.
struct SplitPaneLayout: Layout {
    var ratio: Double
    var inset: CGFloat
    var gap: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        proposal.replacingUnspecifiedDimensions()
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        for (subview, frame) in zip(subviews, frames(in: bounds, count: subviews.count)) {
            subview.place(at: frame.origin, proposal: ProposedViewSize(frame.size))
        }
    }

    /// Where `count` panes go in `bounds`.
    func frames(in bounds: CGRect, count: Int) -> [CGRect] {
        guard count == 2 else { return Array(repeating: bounds, count: count) }
        let inner = bounds.insetBy(dx: inset, dy: inset)
        let widths = SplitModel.paneWidths(ratio, width: inner.width, gap: gap)
        return [CGRect(x: inner.minX, y: inner.minY, width: widths.leading, height: inner.height),
                CGRect(x: inner.minX + widths.leading + gap, y: inner.minY, width: widths.trailing, height: inner.height)]
    }
}

private extension View {
    /// Centered on the whole screen rather than its safe area: the unfolded
    /// iPhone Duo keeps its status bar in a column down one side, which left
    /// the Island off the page's center (owner, 2026-11-21). A shift of half
    /// the difference between the side insets, so the view keeps its layout
    /// (a list inside keeps its own margins); with equal or no side insets it
    /// changes nothing.
    func centeredOnScreen(_ insets: EdgeInsets) -> some View {
        offset(x: (insets.trailing - insets.leading) / 2)
    }
}

private extension View {
    /// The Island's buttons in the Large Content Viewer: their label and glyph,
    /// shown large on a press and hold at the accessibility text sizes.
    func islandLargeContent(_ label: String, icon: String) -> some View {
        accessibilityShowsLargeContentViewer { Label(label, icon: icon) }
    }
}
