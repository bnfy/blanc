import SwiftUI

struct PaletteSheet: View {
    /// On iOS 26 the sheet floats clear of the screen's edges, and the
    /// system rounds its corners to follow the screen's own; a fixed radius
    /// there left the bottom corners looking cut off. Earlier systems pin the
    /// sheet to the bottom, where 22 pt matches the Island's other surfaces.
    static var sheetCornerRadius: CGFloat? {
        if #available(iOS 26, *) { return nil }
        return 22
    }

    let manager: TabsManager
    /// A panel growing from the Island in its place; a bottom sheet only at
    /// compact height (an iPhone in landscape).
    var placement: IslandLayout.Palette = .sheet
    /// The panel puts its search and actions on the Island's side.
    var islandAtTop = false
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.blancVisualTheme) private var visualTheme
    private var style: BrowserStyle {
        BrowserStyle(scheme: colorScheme, visualTheme: visualTheme, isPrivate: manager.activeTab?.isPrivate == true)
    }
    /// Kept by the manager, so the sheet and the panel share it (Duo-1).
    private var input: String {
        get { manager.paletteDraft }
        nonmutating set { manager.paletteDraft = newValue }
    }
    @FocusState private var inputFocused: Bool
    /// The tab a row's New Group… or New Space… is for.
    @State private var newGroupTab: NewGroupTab?
    @State private var newSpaceTab: UUID?
    /// The tab row whose trash button a swipe has left showing.
    @State private var swipedTab: UUID?
    @State private var expandedDevices: Set<String> = []
    @Environment(\.dynamicTypeSize) private var typeSize

    /// The row the arrow keys are on, by its place in the list.
    @State private var keyRow: Int?
    @State private var search = SearchMemo()

    /// The last search, kept apart from view state: a held arrow key asks for
    /// the results several times a press, and each search reads all of History.
    private final class SearchMemo {
        var key: [String] = []
        var results: [SyncedSwitcherResult] = []
    }

    private struct NewGroupTab: Identifiable { let id: UUID }
    /// What the search provider suggests for the typed text (F5), and the
    /// request that is fetching it.
    @State private var suggestions: [String] = []
    /// How tall the list's rows are. The panel hugs them, up to the room it
    /// has, so a few tabs don't leave a gap above the search field; nil until
    /// the list has laid out once.
    @State private var listContentHeight: CGFloat?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var suggestionTask: Task<Void, Never>?

    private enum Mode {
        case tabs, slash, switcher
    }

    private var mode: Mode {
        if input.isEmpty { return .tabs }
        if input.hasPrefix("/") { return .slash }
        return .switcher
    }

    var body: some View {
        VStack(spacing: 0) {
            switch placement {
            case .sheet:
                addressRow
                divider
                list
                divider
                actionsRow
            case .panel where islandAtTop:
                actionsRow
                addressRow
                if showsPanelList {
                    divider
                    panelList
                }
            case .panel:
                if showsPanelList {
                    panelList
                    divider
                }
                addressRow
                actionsRow
            }
        }
        .blancFont(15)
        .tracking(0.15)
        .foregroundStyle(style.text)
        .tint(style.text)
        .buttonStyle(.plain)
        // ContentView provides the panel's glass. The compact-height sheet
        // keeps the system's own material and corner treatment.
        .modifier(PaletteBacking(sheet: placement == .sheet, style: style))
        .presentationCornerRadius(Self.sheetCornerRadius)
        .presentationDragIndicator(.hidden)
        .presentationDetents([.height(420), .large])
        .onAppear { inputFocused = true }
        .onChange(of: manager.paletteDraft) { _, text in refreshSuggestions(for: text) }
        .onDisappear { suggestionTask?.cancel() }
        .sheet(item: $newGroupTab) { tab in
            GroupNameSheet(title: SyncCopy.text("tabMenu.newGroup"), confirm: SyncCopy.text("tabGroups.create"),
                           initial: "") { name in
                GroupNameSheet.refusal(name) { _ = try withAnimation { try manager.createGroup(named: name, with: tab.id) } }
            }
        }
        .sheet(item: Binding(get: { newSpaceTab.map(SpaceEditorTarget.newWithTab) }, set: { if $0 == nil { newSpaceTab = nil } })) { target in
            SpaceEditor(manager: manager, target: target)
        }
    }

    private struct PaletteBacking: ViewModifier {
        let sheet: Bool
        let style: BrowserStyle

        @ViewBuilder func body(content: Content) -> some View {
            if !sheet {
                content
            } else if #available(iOS 26, *) {
                content.background(style.background.opacity(style.isPrivate ? 0.85 : 0.22))
            } else {
                content.presentationBackground(style.raised)
            }
        }
    }

    private var divider: some View {
        Rectangle().fill(style.border).frame(height: 0.5).padding(.horizontal, 12)
    }

    private var list: some View {
        ScrollViewReader { proxy in
            styledList
                .onChange(of: keyRow) { _, row in
                    guard let row, let id = keyRowId(row) else { return }
                    withAnimation(.snappy(duration: 0.15)) { proxy.scrollTo(id) }
                }
                // The device can sit right against the address field above
                // the keyboard. Reveal the first tab if it opened offscreen.
                .onChange(of: expandedDevices) { previous, current in
                    guard let id = current.subtracting(previous).first else { return }
                    withAnimation(reduceMotion ? nil : .snappy(duration: 0.2)) {
                        proxy.scrollTo("remote.\(id).0")
                    }
                }
                // The rows moved under it: a stale place would open another tab.
                .onChange(of: tabRows.map(\.id)) { keyRow = nil }
                // Suggestions arriving move the results under the chosen row too.
                .onChange(of: suggestions) { keyRow = nil }
        }
    }

    /// An address with no matching tabs or history needs just the field.
    private var showsPanelList: Bool { mode != .switcher || !switcherRowItems.isEmpty }

    /// The list at its rows' height (the panel's own cap still applies), easing
    /// to a new height as the results change.
    private var panelList: some View {
        list
            .frame(maxHeight: listContentHeight ?? .infinity)
            .animation(reduceMotion ? nil : .snappy(duration: 0.25), value: listContentHeight)
    }

    private var styledList: some View {
        let edge: CGFloat = placement == .panel ? 12 : 0
        return listContent
            .listStyle(.plain)
            .environment(\.defaultMinListRowHeight, 44)
            .environment(\.defaultMinListHeaderHeight, 0)
            // Room between the panel's rounded edge and the first heading (or
            // the last row) where the list meets it; none beside the search row.
            .contentMargins(.top, islandAtTop ? 0 : edge, for: .scrollContent)
            .contentMargins(.bottom, islandAtTop ? edge : 0, for: .scrollContent)
            .listSectionSpacing(8)
            .scrollContentBackground(.hidden)
            .scrollDismissesKeyboard(.interactively)
            .onScrollGeometryChange(for: CGFloat.self) { geometry in
                // The keyboard and rotation change the system insets as the
                // panel resizes. Feed back only the rows and our own margin.
                geometry.contentSize.height.rounded(.up)
            } action: { _, height in
                if placement == .panel, height > 0 { listContentHeight = height + edge }
            }
    }

    /// Closes the palette, whichever way it is shown: the sheet follows the
    /// manager's flag, and so does the panel.
    private func close() { manager.isPalettePresented = false }

    private var addressRow: some View {
        // No search glass (owner, 2026-11-21): the row's room goes to the
        // page's address and what's typed.
        HStack(spacing: showsUrlPill ? 2 : 8) {
            urlPill
            // While the page's address shows as a pill, the placeholder steps
            // aside for it.
            TextField(showsUrlPill ? "" : SyncCopy.text("ios.palette.placeholder"),
                      text: Binding(get: { input }, set: { input = $0 }))
                .blancFont(17)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .keyboardType(.webSearch)
                .submitLabel(.go)
                .focused($inputFocused)
                // The placeholder steps aside for the URL pill, which left VoiceOver saying only "text field".
                .accessibilityLabel(SyncCopy.text("ios.palette.placeholder"))
                .onSubmit { handleSubmit() }
                .onChange(of: input) { keyRow = nil }
                .onKeyPress(keys: [.upArrow, .downArrow], phases: [.down, .repeat]) { press in
                    moveKeyRow(press.key == .downArrow ? 1 : -1)
                    return .handled
                }
                .onKeyPress(.return, phases: .down) { press in
                    // Here, not only in onSubmit: an empty field doesn't submit.
                    if press.modifiers.contains(.command) {
                        submitInBackground()
                        return .handled
                    }
                    return openKeyRow() ? .handled : .ignored
                }
                // Beside the address pill the field needs only room for its
                // cursor; the pill gets the rest of the row.
                .frame(minWidth: showsUrlPill ? 6 : 24, maxWidth: .infinity)
                .accessibilityIdentifier("island.address")
            if !input.isEmpty {
                Button {
                    manager.clearPaletteInput()
                    inputFocused = true
                } label: {
                    Image(icon: "xmark.circle.fill").foregroundStyle(style.secondary)
                        .frame(width: 44, height: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel(SyncCopy.text("ios.palette.clear"))
            }
            Button { close() } label: {
                Image(icon: islandAtTop ? "chevron.up" : "chevron.down")
                    .font(.system(size: 14, weight: .medium))
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel(SyncCopy.text("ios.island.collapse"))
        }
        // It starts in line with the list's headings; the collapse caret sits
        // over the rows' trailing buttons and Settings.
        .padding(.leading, showsUrlPill ? 6 : 14)
        .padding(.trailing, 2)
        .padding(.vertical, 2)
        .background(style.raised.opacity(0.82), in: Capsule())
        .overlay(Capsule().strokeBorder(style.border.opacity(0.75), lineWidth: 0.5))
        .padding(.horizontal, 10)
        .padding(.vertical, 6)
        // Capped as Safari caps its address bar: at the largest sizes an address
        // showed a dozen letters and took the room the rows need above the keyboard.
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .contentShape(Rectangle())
        .simultaneousGesture(panelDrag, isEnabled: placement == .panel)
    }

    private var showsUrlPill: Bool { pillAddress != nil }

    /// Keep the initial address out of the way after an explicit Clear.
    private var pillAddress: String? {
        guard input.isEmpty, !manager.paletteAddressCleared, let url = manager.activeTab?.currentURL,
              ["http", "https"].contains(url.scheme?.lowercased() ?? "") else { return nil }
        return url.absoluteString
    }

    /// The page's whole address as a pill at the start of the search row while
    /// it's empty (owner, 2026-11-21), fading at its end when long. A tap puts
    /// it in the field to edit; holding it offers Copy Link; typing a new
    /// search sets it aside. It replaced the row above the tabs and then the
    /// copy button.
    @ViewBuilder private var urlPill: some View {
        if let tab = manager.activeTab, let address = pillAddress {
            Button {
                input = address
                inputFocused = true
            } label: {
                FadingAddress(address: address, color: style.secondary)
                    .padding(.horizontal, 10)
                    .frame(height: 30)
                    .background(style.selection, in: Capsule())
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
                    .pointerHighlight(cornerRadius: 15)
            }
            .contextMenu {
                Button(SyncCopy.text("tabMenu.copyLink"), icon: "link") {
                    manager.copyLink(tab)
                    close()
                }
            }
            .accessibilityLabel(SyncCopy.text("ios.palette.editAddress"))
            .accessibilityValue(address)
            .accessibilityAction(named: SyncCopy.text("tabMenu.copyLink")) {
                manager.copyLink(tab)
                close()
            }
            .accessibilityIdentifier("palette.urlPill")
            // It takes the room it needs first; the field keeps enough for the cursor.
            .layoutPriority(1)
        }
    }

    private var panelDrag: some Gesture {
        DragGesture(minimumDistance: 12, coordinateSpace: .global).onEnded { drag in
            if PalettePanelDrag.closes(translation: drag.translation.height,
                                       predicted: drag.predictedEndTranslation.height, islandAtTop: islandAtTop) {
                close()
            }
        }
    }

    private var actionsRow: some View {
        let tab = manager.activeTab
        return HStack(spacing: 0) {
            Button {
                tab?.goBack()
                close()
            } label: {
                Image(icon: "chevron.left").font(.system(size: 17)).frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .disabled(tab?.canGoBack != true)
            .opacity(tab?.canGoBack == true ? 1 : 0.35)
            .accessibilityLabel(SyncCopy.text("pill.back"))
            Button {
                manager.createTab()
                close()
            } label: {
                Image(icon: "plus").font(.system(size: 17))
                    .foregroundStyle(style.background)
                    .frame(width: 36, height: 36)
                    .background(style.text, in: Circle())
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(SyncCopy.text("tab.new"))
            Spacer(minLength: 0)
            SpacesButton(manager: manager, style: style)
            if manager.activeTab?.readerAvailable == true || manager.activeTab?.reader != nil {
                Button { close(); manager.toggleReaderMode() } label: {
                    // Fixed like the row's other glyphs: at the largest text sizes
                    // body-sized ones outgrew their 44pt buttons.
                    Image(icon: "doc.text").font(.system(size: 17)).frame(width: 44, height: 44)
                }
                .accessibilityLabel(ReaderCopy.text(manager.activeTab?.reader != nil ? "reader.exit" : "reader.enter"))
                .accessibilityIdentifier("palette.reader")
            }
            HStack(spacing: 0) {
                pageShortcut(SyncCopy.text("pagesNav.bookmarks"), icon: "bookmark", page: "bookmarks")
                pageShortcut(SyncCopy.text("pagesNav.history"), icon: "clock.arrow.circlepath", page: "history")
                pageShortcut(SyncCopy.text("pagesNav.settings"), icon: "gearshape", page: "settings")
            }
            .background(style.raised.opacity(0.52), in: Capsule())
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .contentShape(Rectangle())
        .simultaneousGesture(panelDrag, isEnabled: placement == .panel)
    }

    private func pageShortcut(_ label: String, icon: String, page: String) -> some View {
        Button {
            manager.showBlancPage(page)
            close()
        } label: {
            Image(icon: icon).font(.system(size: 16)).frame(width: 44, height: 44)
                .contentShape(Rectangle())
                .pointerHighlight()
        }
        .accessibilityLabel(label)
        .accessibilityIdentifier("palette." + page)
    }

    /// A tab's row; in a group, `last` closes the group's block under it.
    /// A swipe to the left shows a trash button and a full swipe closes the
    /// tab (no × to miss and open it instead); Blanc draws the swipe so a
    /// group's tint stays under it. VoiceOver has Close Tab as an action.
    private func tabRow(_ tab: TabModel, in group: TabGroup? = nil, last: Bool = false, keyIndex: Int?) -> some View {
        SwipeToCloseRow(openRow: $swipedTab, id: tab.id, accessibilityLabel: SyncCopy.text("menu.closeTab"),
                     onClose: { manager.closeTab(tab.id) }) {
            Button {
                manager.setActive(tab.id)
                close()
            } label: {
                // The site's own icon where Blanc has one: a column of globes
                // told the tabs apart only by their titles.
                row(icon: "globe", favicon: siteIcon(tab.currentURL), title: TabTitle.display(tab),
                    subtitle: tab.currentURL.scheme == "blanc" ? "Blanc" : tab.currentURL.host ?? tab.currentURL.absoluteString,
                    internalPage: tab.currentURL.scheme == "blanc", active: tab.id == manager.activeTabId,
                    privateTab: tab.isPrivate, paired: manager.split(for: tab.id) != nil)
                    .padding(.trailing, 10)
            }
            .accessibilityAddTraits(tab.id == manager.activeTabId ? .isSelected : [])
            .accessibilityIdentifier("palette.tab")
            .accessibilityAction(named: SyncCopy.text("menu.closeTab")) { manager.closeTab(tab.id) }
            .padding(.leading, 10)
            .background {
                if tab.id == manager.activeTabId {
                    selectedRowBackground
                }
            }
            .overlay { keyHighlight(keyIndex).allowsHitTesting(false) }
        }
        .contentShape(.contextMenuPreview, RoundedRectangle(cornerRadius: 10))
        .contextMenu {
            TabMoveMenu(manager: manager, tab: tab, newGroup: { newGroupTab = NewGroupTab(id: tab.id) }, newSpace: { newSpaceTab = tab.id }, close: close)
            Divider()
            Button(SyncCopy.text("menu.closeTab"), icon: "xmark", role: .destructive) { manager.closeTab(tab.id) }
        }
        .tabDrag(tab)
        .listRowSeparator(.hidden)
        .listRowBackground(Group {
            if let group { groupBlock(group, top: false, bottom: last) } else { Color.clear }
        })
        .listRowInsets(EdgeInsets(top: 2, leading: group == nil ? 12 : 16, bottom: last ? 6 : 2, trailing: group == nil ? 12 : 16))
    }

    /// A group's header and tabs share one shaded block, as desktop's ⌘L
    /// panel draws a group, so loose tabs after it never read as its members.
    /// Its colour tints the block; lighter than a selected row either way.
    /// Inside, 4pt on every side: rows inset 16 against the block's 12.
    private func groupBlock(_ group: TabGroup, top: Bool, bottom: Bool) -> some View {
        let wash = group.color.flatMap { Color(blancHex: $0) }?.opacity(style.scheme == .dark ? 0.16 : 0.10)
            ?? style.text.opacity(style.scheme == .dark ? 0.07 : 0.035)
        return UnevenRoundedRectangle(
            topLeadingRadius: top ? 18 : 0, bottomLeadingRadius: bottom ? 18 : 0,
            bottomTrailingRadius: bottom ? 18 : 0, topTrailingRadius: top ? 18 : 0)
            .fill(wash)
            .padding(.horizontal, 12)
            .padding(.top, top ? 4 : 0)
            .padding(.bottom, bottom ? 2 : 0)
    }

    /// A section's heading, starting in line with the search glass (22 pt in),
    /// whatever margin the list would give a header: in the panel that margin
    /// left it almost at the panel's edge.
    private func groupHeading(_ title: String, count: Int? = nil) -> some View {
        HStack(spacing: 6) {
            Text(title).blancFont(14, semibold: true, relativeTo: .subheadline).foregroundStyle(style.text)
            if let count { TabCountBadge(count: count, style: style) }
            Spacer()
        }
        .foregroundStyle(style.secondary)
        .textCase(nil)
        .padding(.top, 8)
        // Its own room above the first row, which otherwise sat right under it.
        .padding(.bottom, 6)
        .listRowInsets(EdgeInsets(top: 0, leading: 22, bottom: 0, trailing: 22))
    }

    private var selectedRowBackground: some View {
        RoundedRectangle(cornerRadius: 14, style: .continuous)
            .fill(style.raised)
            .overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(style.border, lineWidth: 0.5))
            .shadow(color: .black.opacity(0.09), radius: 3, y: 1)
    }

    /// The row under the arrow keys, drawn apart from the current tab's.
    private func keyHighlight(_ index: Int?) -> some View {
        RoundedRectangle(cornerRadius: 14).strokeBorder(style.text.opacity(index != nil && index == keyRow ? 0.7 : 0), lineWidth: 1.5)
    }

    /// The current tab is shown by its row's highlight (and VoiceOver's
    /// Selected), not a trailing dot, which said the same thing twice.
    private func row(icon: String, favicon: UIImage? = nil, title: String, subtitle: String,
                     internalPage: Bool = false, active: Bool = false, privateTab: Bool = false,
                     paired: Bool = false) -> some View {
        HStack(spacing: 10) {
            Group {
                if internalPage {
                    Image("BlancTwo").resizable().scaledToFit().frame(width: 20, height: 20)
                } else if let favicon {
                    Image(uiImage: favicon).resizable().scaledToFit()
                        .frame(width: 18, height: 18)
                        .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
                } else {
                    Image(icon: icon).font(.system(size: 16, weight: .regular))
                        .foregroundStyle(style.secondary)
                }
            }
            .frame(width: 30, height: 30)
            .background(style.text.opacity(0.055), in: RoundedRectangle(cornerRadius: 9))
            .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) {
                // At the accessibility sizes one line held two words: the title
                // takes two, and the site under it (often the same words) goes,
                // so the rows above the keyboard still show more than a couple.
                Text(title).blancFont(15, role: active ? .action : .label).lineLimit(typeSize.isAccessibilitySize ? 2 : 1)
                if !typeSize.isAccessibilitySize {
                    Text(subtitle).blancFont(12, relativeTo: .caption).foregroundStyle(style.secondary).lineLimit(1)
                }
            }
            Spacer(minLength: 4)
            if paired {
                Image(icon: "rectangle.split.2x1").font(.system(size: 16))
                    .foregroundStyle(style.secondary)
                    .accessibilityLabel(SyncCopy.text("split.cornerLabel", ["site": title]))
            }
            if privateTab {
                Image(icon: "eye.slash").font(.system(size: 15))
                    .accessibilityLabel(SyncCopy.text("tab.privateLabel"))
            }
        }
        .frame(maxWidth: .infinity, minHeight: 48, alignment: .leading)
        .contentShape(Rectangle())
        .pointerHighlight()
    }

    private func siteIcon(_ url: URL) -> UIImage? {
        url.scheme == "blanc" ? nil : manager.services.siteIcons.image(for: url)
    }

    @ViewBuilder
    private var listContent: some View {
        switch mode {
        case .tabs:
            tabList
        case .slash:
            slashList
        case .switcher:
            switcherList
        }
    }

    private var sentAgo: RelativeDateTimeFormatter {
        let formatter = RelativeDateTimeFormatter()
        formatter.unitsStyle = .abbreviated
        return formatter
    }

    private func receivedPage(_ item: InboxItem) -> some View {
        let time = Date(timeIntervalSince1970: Double(item.sentAt) / 1000)
        return HStack(spacing: 10) {
            Image(icon: "paperplane")
                .font(.system(size: 17, weight: .medium))
                .foregroundStyle(style.raised)
                .frame(width: 32, height: 32)
                .background(style.text, in: RoundedRectangle(cornerRadius: 11))
                .accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 3) {
                Text(item.title.isEmpty ? item.url : item.title)
                    .blancFont(15, semibold: true).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                Text(SyncCopy.text("sends.from", [
                    "device": item.fromName, "time": sentAgo.localizedString(for: time, relativeTo: Date()),
                ]))
                .blancFont(12, relativeTo: .caption)
                .foregroundStyle(style.secondary)
                .lineLimit(2)
            }
            Spacer(minLength: 0)
            Image(icon: "arrow.up.right").font(.system(size: 14))
                .foregroundStyle(style.secondary).accessibilityHidden(true)
        }
        .foregroundStyle(style.text)
        .padding(.horizontal, 10).padding(.vertical, 9)
        .frame(minHeight: 54)
        .background(style.text.opacity(0.06), in: RoundedRectangle(cornerRadius: 17))
        .contentShape(Rectangle())
        .pointerHighlight(cornerRadius: 17)
    }

    @ViewBuilder private func remoteDevice(_ device: RemoteDevice) -> some View {
        let open = expandedDevices.contains(device.id)
        Button {
            if open { expandedDevices.remove(device.id) } else { expandedDevices.insert(device.id) }
        } label: {
            HStack(spacing: 10) {
                Image(icon: "cloud").font(.system(size: 18))
                    .frame(width: 32, height: 32)
                    .background(style.text.opacity(0.08), in: RoundedRectangle(cornerRadius: 11))
                Text(device.name).blancFont(15, semibold: true).lineLimit(2)
                Spacer(minLength: 0)
                TabCountBadge(count: device.tabs.count, style: style)
                Image(icon: open ? "chevron.down" : "chevron.right")
                    .font(.system(size: 12, weight: .semibold)).foregroundStyle(style.secondary)
            }
            .frame(minHeight: 48)
            .contentShape(Rectangle())
            .pointerHighlight()
        }
        .accessibilityLabel("\(device.name) (\(device.tabs.count))")
        .accessibilityIdentifier("otherDevice.\(device.id)")
        .accessibilityHint(SyncCopy.text(open ? "device.fold" : "device.unfold"))
        .listRowSeparator(.hidden)
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets(top: 2, leading: 22, bottom: 2, trailing: 24))
        if open {
            ForEach(Array(device.tabs.enumerated()), id: \.offset) { index, tab in
                Button {
                    if let url = URL(string: tab.url) { manager.createTab(url: url); close() }
                } label: {
                    row(icon: "globe", favicon: URL(string: tab.url).flatMap(siteIcon),
                        title: tab.title.isEmpty ? tab.url : tab.title, subtitle: tab.url)
                }
                .listRowSeparator(.hidden)
                .listRowBackground(Color.clear)
                .listRowInsets(EdgeInsets(top: 2, leading: 46, bottom: 2, trailing: 22))
                .id("remote.\(device.id).\(index)")
            }
        }
    }

    private var tabList: some View {
        let keyIndex = Dictionary(uniqueKeysWithValues: tabRows.enumerated().map { ($1.id, $0) })
        return List {
            Section {
                ForEach(manager.displaySections, id: \.id) { section in
                    if let group = section.group {
                        Button {
                            // Instant, not animated: the list keeps the header's
                            // folded background and spacing until the rows have
                            // animated in, which showed a white strip between
                            // the header and the first row for about a second.
                            manager.setGroupCollapsed(group.id, !group.collapsed)
                        } label: {
                            HStack(spacing: 8) {
                                // The dot sits in the tabs' icon column and the chevron in
                                // their close column, so the block's contents line up.
                                GroupDot(color: group.color, style: style).frame(width: 24).padding(.trailing, 2)
                                Text(group.name).blancFont(13, role: .section).lineLimit(typeSize.isAccessibilitySize ? 2 : 1)
                                Spacer(minLength: 2)
                                TabCountBadge(count: section.tabs.count, style: style)
                                Image(icon: group.collapsed ? "chevron.right" : "chevron.down")
                                    .font(.system(size: 11, weight: .semibold)).foregroundStyle(style.secondary)
                                    .frame(width: 44)
                            }
                            .frame(minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .accessibilityLabel(group.name)
                        .accessibilityHint(SyncCopy.text(group.collapsed ? "group.unfold" : "group.fold"))
                        .listRowSeparator(.hidden)
                        .listRowBackground(groupBlock(group, top: true, bottom: group.collapsed || section.tabs.isEmpty))
                        .listRowInsets(EdgeInsets(top: 6, leading: 26, bottom: group.collapsed ? 4 : 0, trailing: 16))
                        if !group.collapsed {
                            ForEach(section.tabs) { tab in
                                tabRow(tab, in: group, last: tab.id == section.tabs.last?.id, keyIndex: keyIndex[tab.id])
                            }
                        }
                    } else {
                        ForEach(section.tabs) { tab in tabRow(tab, keyIndex: keyIndex[tab.id]) }
                    }
                }
            } header: { groupHeading(SyncCopy.text("ios.tabs.openTabs"), count: manager.tabs.count) }

            RecentlyClosedSection(manager: manager, style: style, onOpen: { close() })

            if !manager.syncEngine.inbox.isEmpty {
                Section {
                    ForEach(manager.syncEngine.inbox) { item in
                        Button {
                            if let url = URL(string: item.url) {
                                manager.createTab(url: url)
                                manager.syncEngine.dismiss(item.id)
                                close()
                            }
                        } label: {
                            receivedPage(item)
                        }
                        .accessibilityIdentifier("sent.\(item.id)")
                        .listRowSeparator(.hidden)
                        .listRowBackground(Color.clear)
                        .listRowInsets(EdgeInsets(top: 2, leading: 12, bottom: 2, trailing: 12))
                        .swipeActions(edge: .trailing) {
                            Button(SyncCopy.text("sends.dismiss"), role: .destructive) { manager.syncEngine.dismiss(item.id) }
                                .buttonStyle(.automatic)
                        }
                    }
                } header: { groupHeading(SyncCopy.text("sends.section"), count: manager.syncEngine.inbox.count) }
            }
            if !manager.syncEngine.remoteDevices.isEmpty {
                Section {
                    ForEach(manager.syncEngine.remoteDevices) { device in
                        remoteDevice(device)
                    }
                } header: { groupHeading(SyncCopy.text("footer.devices")) }
            }
        }
    }

    private var slashList: some View {
        let matches = slashMatches
        return List {
            // Its own margins, as the other lists have: the system's default
            // put the icons against the panel's edge on a wide screen (the
            // unfolded iPhone Duo); on a phone it looks as before.
            if matches.isEmpty {
                Text(SyncCopy.text("ios.palette.noCommand"))
                    .foregroundStyle(style.secondary)
                    .listRowInsets(EdgeInsets(top: 15, leading: 20, bottom: 15, trailing: 20))
            } else {
                ForEach(Array(matches.enumerated()), id: \.element.id) { index, cmd in
                    Button { run(cmd) } label: {
                        commandRow(cmd, highlighted: index == (keyRow ?? 0))
                    }
                    .overlay { keyHighlight(index).allowsHitTesting(false) }
                    .listRowInsets(EdgeInsets(top: 2, leading: 12, bottom: 2, trailing: 12))
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
                }
            }
        }
    }

    private func commandRow(_ command: SlashCommand, highlighted: Bool) -> some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 4))
            : AnyLayout(HStackLayout(spacing: 10))
        return layout {
            Text(command.command)
                .blancFont(14, semibold: true)
                .foregroundStyle(highlighted ? style.background : style.text)
                .padding(.horizontal, 9).padding(.vertical, 5)
                .background(highlighted ? style.text : style.text.opacity(0.08),
                            in: RoundedRectangle(cornerRadius: 9))
                .layoutPriority(1)
            Text(command.hint).blancFont(14).fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 10).padding(.vertical, 5)
        .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
        .background(highlighted ? style.raised : .clear, in: RoundedRectangle(cornerRadius: 14))
        .contentShape(Rectangle())
        .pointerHighlight()
    }

    private var switcherResults: [SyncedSwitcherResult] {
        let query = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let sets = switcherSets, remoteSpaces = switcherRemoteSpaces
        let tabs = manager.tabs, remote = manager.syncEngine.remoteDevices, favorites = manager.syncEngine.favorites
        let history = manager.historyStore.entries, groups = manager.groups
        // What can change under an open palette, as sync lands, a tab closes
        // or navigates, or a visit is recorded. Tabs by id, address and title,
        // so one closing as another opens isn't read as no change.
        let tabKeys: [String] = tabs.map { tab in "\(tab.id)\u{1}\(tab.currentURL)\u{1}\(tab.pageTitle)" }
        let newestVisit: String = history.first.map { entry in "\(entry.url)\u{1}\(entry.visitedAt)" } ?? ""
        let counts: [Int] = [remote.count, favorites.count, history.count, groups.count, sets.count, remoteSpaces.count]
        var key: [String] = [query, newestVisit]
        key += tabKeys
        key += counts.map { String($0) }
        if key != search.key {
            search.key = key
            search.results = QuickSwitcher.search(query: query, tabs: tabs, remote: remote, favorites: favorites,
                                                  history: history, groups: groups, sets: sets, remoteSpaces: remoteSpaces)
        }
        return search.results
    }

    private var slashMatches: [SlashCommand] {
        let slashWord = String(input.trimmingCharacters(in: .whitespaces)
            .split(separator: " ").first ?? Substring(input))
        return SlashCommand.filter(prefix: slashWord, in: manager)
    }

    /// The tabs a folded group doesn't hide, in the list's order.
    private var tabRows: [TabModel] {
        manager.displaySections.flatMap { $0.group?.collapsed == true ? [] : $0.tabs }
    }

    private var keyRowCount: Int {
        switch mode {
        case .tabs: tabRows.count
        case .slash: slashMatches.count
        case .switcher: switcherRowItems.count
        }
    }

    /// The chosen row's id in its `ForEach`, which a list can scroll to
    /// before it has built the row.
    private func keyRowId(_ row: Int) -> AnyHashable? {
        switch mode {
        case .tabs: return tabRows.indices.contains(row) ? AnyHashable(tabRows[row].id) : nil
        case .slash: return slashMatches.indices.contains(row) ? AnyHashable(slashMatches[row].id) : nil
        case .switcher:
            let rows = switcherRowItems
            return rows.indices.contains(row) ? AnyHashable(rows[row].id) : nil
        }
    }

    /// ↑ and ↓ in the palette (D7): the first press lands on an end of the list.
    private func moveKeyRow(_ step: Int) {
        let count = keyRowCount
        guard count > 0 else { return }
        guard let row = keyRow else {
            keyRow = step > 0 ? 0 : count - 1
            return
        }
        keyRow = min(max(row + step, 0), count - 1)
    }

    /// A tapped or chosen row runs with what's typed after its name.
    private func run(_ command: SlashCommand) {
        finish(command.execute(manager, argument: SlashCommand.argument(from: input)))
    }

    /// Return on the row the arrow keys chose. False with no row chosen.
    private func openKeyRow() -> Bool {
        guard let keyRow else { return false }
        switch mode {
        case .tabs:
            guard tabRows.indices.contains(keyRow) else { return false }
            manager.setActive(tabRows[keyRow].id)
            close()
        case .slash:
            let matches = slashMatches
            guard matches.indices.contains(keyRow) else { return false }
            run(matches[keyRow])
        case .switcher:
            let rows = switcherRowItems
            guard rows.indices.contains(keyRow) else { return false }
            choose(rows[keyRow])
        }
        return true
    }

    /// ⌘Return: the chosen result, or what's typed, in a new tab behind this
    /// one. A row that isn't a page opens as Return would.
    private func submitInBackground() {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        if mode == .switcher {
            let rows = switcherRowItems
            if let keyRow, rows.indices.contains(keyRow) {
                switch rows[keyRow] {
                case .result(let result):
                    guard let url = result.url, result.localTabID == nil else {
                        _ = openKeyRow()
                        return
                    }
                    manager.openInBackground(url)
                case .search(let query, _):
                    manager.openInBackground(typed: query)
                }
            } else {
                manager.openInBackground(typed: trimmed)
            }
            close()
        } else {
            handleSubmit()
        }
    }

    /// A row of the typed-text list: a result, or a search with the chosen
    /// engine (the typed text, or a suggestion).
    private enum SwitcherRow: Identifiable {
        case result(SyncedSwitcherResult)
        case search(query: String, suggestion: Bool)

        var id: String {
            switch self {
            case .result(let result): "result:" + result.id
            case .search(let query, let suggestion): (suggestion ? "suggestion:" : "search:") + query
            }
        }
    }

    /// The typed-text list in the order it's drawn, which is also the order
    /// the arrow keys walk. For a search the first row is what Go does. A
    /// typed address goes straight to the web unless a row is chosen.
    private var switcherRowItems: [SwitcherRow] {
        let query = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let results = switcherResults
        let goesToMatch = QuickSwitcher.goTarget(query: query, results: results) != nil
        let isSearch = !query.isEmpty && !AddressNormalizer.looksLikeAddress(query)
        var rows: [SwitcherRow] = []
        if goesToMatch { rows += results.map(SwitcherRow.result) }
        if isSearch {
            rows.append(.search(query: query, suggestion: false))
            rows += suggestions.map { .search(query: $0, suggestion: true) }
        }
        if !goesToMatch { rows += results.map(SwitcherRow.result) }
        return rows
    }

    private var switcherList: some View {
        let rows = switcherRowItems
        // A typed address goes straight to the web. Even a matching tab is
        // only a suggestion until the user selects it with the arrow keys.
        let query = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let defaultRow = query.isEmpty || AddressNormalizer.looksLikeAddress(query) ? nil : 0
        return List {
            ForEach(Array(rows.enumerated()), id: \.element.id) { index, item in
                switcherRow(item, highlighted: index == (keyRow ?? defaultRow))
                    .overlay { keyHighlight(index).allowsHitTesting(false) }
                    .listRowInsets(EdgeInsets(top: 2, leading: 12, bottom: 2, trailing: 12))
                    .listRowSeparator(.hidden)
                    .listRowBackground(Color.clear)
            }
        }
    }

    private func switcherRow(_ item: SwitcherRow, highlighted: Bool) -> some View {
        let icon: String, title: String, detail: String?, identifier: String
        switch item {
        case .result(let result):
            let source = result.source
            icon = source.icon
            title = result.title.isEmpty ? result.url?.absoluteString ?? result.subtitle : result.title
            detail = source.label.map { "\($0) · \(result.subtitle)" } ?? result.subtitle
            identifier = "palette.result.\(source.rawValue)"
        case .search(let query, let suggestion):
            icon = "magnifyingglass"
            title = suggestion ? query : SyncCopy.text("contextMenu.searchFor", ["query": query])
            detail = suggestion ? nil : manager.settingsStore.searchEngine.label
            identifier = suggestion ? "palette.suggestion" : "palette.search"
        }
        return Button { choose(item) } label: {
            HStack(spacing: 10) {
                Image(icon: icon).font(.system(size: detail == nil ? 15 : 17))
                    .foregroundStyle(highlighted ? style.raised : (detail == nil ? style.secondary : style.text))
                    .frame(width: 32, height: 32)
                    .background(highlighted ? style.text : style.text.opacity(detail == nil ? 0 : 0.07),
                                in: RoundedRectangle(cornerRadius: 11))
                    .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).blancFont(15, role: highlighted ? .action : .label)
                        .lineLimit(typeSize.isAccessibilitySize ? 2 : 1)
                    if let detail {
                        Text(detail).blancFont(12, relativeTo: .caption)
                            .foregroundStyle(style.secondary)
                            .lineLimit(typeSize.isAccessibilitySize ? 2 : 1)
                    }
                }
                Spacer(minLength: 0)
                if highlighted {
                    Text(verbatim: "↵").font(.system(size: 16, weight: .semibold))
                        .frame(width: 26, height: 22)
                        .background(style.text.opacity(0.07), in: RoundedRectangle(cornerRadius: 7))
                        .accessibilityHidden(true)
                }
            }
            .foregroundStyle(style.text)
            .padding(.horizontal, 10).padding(.vertical, 6)
            .frame(maxWidth: .infinity, minHeight: detail == nil ? 44 : 50)
            .background {
                if highlighted { selectedRowBackground }
            }
            .contentShape(Rectangle())
            .pointerHighlight()
        }
        .accessibilityIdentifier(identifier)
        .accessibilityAddTraits(highlighted ? .isSelected : [])
    }

    private func choose(_ item: SwitcherRow) {
        switch item {
        case .result(let result): open(result)
        case .search(let query, _): manager.search(for: query)
        }
        close()
    }

    /// Asks for suggestions a moment after the typing pauses. The manager
    /// decides whether this text may be sent at all.
    private func refreshSuggestions(for text: String) {
        suggestionTask?.cancel()
        let query = text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard SearchSuggestions.isEligible(query) else {
            suggestions = []
            return
        }
        suggestionTask = Task {
            try? await Task.sleep(for: .milliseconds(250))
            guard !Task.isCancelled else { return }
            let found = await manager.searchSuggestions(for: query)
            guard !Task.isCancelled, manager.paletteDraft.trimmingCharacters(in: .whitespacesAndNewlines) == query else { return }
            suggestions = found
        }
    }

    /// The sets the Quick Switcher can show: every Space but the shown one,
    /// and This iPhone while a Space is shown.
    private var switcherSets: [(id: String, name: String, count: Int)] {
        var sets = manager.spaces.filter { $0.id != manager.shownSetId }.map { ($0.id, $0.name, manager.tabCount($0.id)) }
        if manager.shownSetId != TabSets.iphoneId {
            sets.insert((TabSets.iphoneId, TabSets.deviceSetName, manager.tabCount(TabSets.iphoneId)), at: 0)
        }
        return sets
    }

    /// Other devices' Spaces (switch off), which open their review sheet.
    private var switcherRemoteSpaces: [(id: String, name: String, device: String)] {
        manager.remoteSpaces.map { ($0.id, $0.name, $0.deviceName) }
    }

    private func open(_ result: SyncedSwitcherResult) {
        if let remoteId = result.remoteSpaceId, let remote = manager.remoteSpaces.first(where: { $0.id == remoteId }) {
            manager.requestBringSpace(remote)
            return
        }
        if let groupId = result.groupId { manager.showGroup(groupId) }
        else if let setId = result.setId { manager.show(set: setId) }
        else if let id = result.localTabID { manager.setActive(id) }
        else if let url = result.url { manager.openFromSwitcher(url) }
    }

    /// Closes the palette after a command, or keeps it open with the text a
    /// command asked for (a bare `/send` waits for a device name).
    private func finish(_ outcome: SlashOutcome) {
        switch outcome {
        case .done: close()
        case .prompt(let text): input = text
        }
    }

    private func handleSubmit() {
        if openKeyRow() { return }
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else { return }

        if trimmed.hasPrefix("/") {
            if let outcome = SlashCommand.run(trimmed, in: manager) { finish(outcome) }
            return
        }

        let results = QuickSwitcher.search(query: trimmed, tabs: manager.tabs, remote: manager.syncEngine.remoteDevices, favorites: manager.syncEngine.favorites, history: manager.historyStore.entries, groups: manager.groups, sets: switcherSets, remoteSpaces: switcherRemoteSpaces)
        if let top = QuickSwitcher.goTarget(query: trimmed, results: results) {
            open(top)
            close()
            return
        }

        manager.activeTab?.addressText = trimmed
        manager.submitActiveTabAddress()
        close()
    }
}

/// The address whole when it fits; when it's longer than the room, its start
/// shows and its end fades out, rather than an ellipsis cutting it (owner,
/// 2026-11-21). Its size comes from an ordinary one-line label (its own width,
/// at most the room it's given), so the full address drawn over it never
/// widens the row; the fade shows only when the address is cut.
private struct FadingAddress: View {
    let address: String
    let color: Color
    @State private var fullWidth: CGFloat = 0
    @State private var shownWidth: CGFloat = 0

    @Environment(\.dynamicTypeSize) private var typeSize
    private var label: Text { Text(address).font(BrowserStyle.font(14, typeSize: typeSize)) }

    var body: some View {
        label.lineLimit(1)
            .hidden()
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { shownWidth = $0 }
            .overlay(alignment: .leading) {
                label.lineLimit(1).fixedSize()
                    .foregroundStyle(color)
                    .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { fullWidth = $0 }
            }
            .clipped()
            .mask {
                HStack(spacing: 0) {
                    Rectangle() // alpha mask for the fade, never painted
                    if fullWidth > shownWidth + 0.5 {
                        LinearGradient(colors: [.black, .clear], startPoint: .leading, endPoint: .trailing)
                            .frame(width: 28)
                    }
                }
            }
    }
}

private extension SyncedSwitcherResult.Source {
    var icon: String {
        switch self {
        case .tab: "macwindow"
        case .privateTab: "eye.slash"
        case .favorite: "bookmark"
        case .history: "clock.arrow.circlepath"
        case .group: "rectangle.stack"
        case .space: "square.on.square"
        case .remote, .remoteSpace: "cloud"
        }
    }

    var label: String? {
        switch self {
        case .remote: nil  // The subtitle already begins with the device name.
        case .privateTab: SyncCopy.text("tab.privateLabel")
        case .space, .remoteSpace: SyncCopy.text("result.tag.space")
        case .tab: SyncCopy.text("result.tag.tab")
        case .favorite: SyncCopy.text("result.tag.favorite")
        case .history: SyncCopy.text("result.tag.history")
        case .group: SyncCopy.text("result.tag.group")
        }
    }
}
