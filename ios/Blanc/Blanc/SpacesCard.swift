import SwiftUI

/// The Spaces menu (owner's pick, 2026-10-28): a card rising from the Island,
/// which stays visible below it. This iPhone, then the phone's Spaces, then
/// New Space and Edit. A tap outside, a swipe down or Escape closes it.
struct SpacesCard: View {
    let manager: TabsManager
    let style: BrowserStyle
    @Binding var editorTarget: SpaceEditorTarget?
    @State private var editing = false
    @State private var dragY: CGFloat = 0
    @State private var rowsHeight: CGFloat = 120

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Text(SyncCopy.text("spaces.menuLabel"))
                    .blancDisplay(24, relativeTo: .title2)
                    .accessibilityAddTraits(.isHeader)
                Spacer(minLength: 0)
                if !manager.spaces.isEmpty || !manager.recentlyDeleted.isEmpty {
                    Button(SyncCopy.text(editing ? "ws.editor.done" : "spaces.menuEdit")) {
                        withAnimation(.snappy) { editing.toggle() }
                    }
                    .blancFont(15, semibold: true)
                    .padding(.horizontal, 14).frame(minHeight: 34)
                    .background(style.text.opacity(0.08), in: Capsule())
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("spaces.edit")
                }
            }
            .padding(.leading, 8)
            .padding(.bottom, 4)
            .layoutPriority(1)
            // Shrink the list first on short screens, keeping both controls reachable.
            ScrollView {
                rows.onGeometryChange(for: CGFloat.self) { $0.size.height } action: { rowsHeight = $0 }
            }
            .scrollBounceBehavior(.basedOnSize)
            .frame(maxHeight: min(rowsHeight, 420))
            Button { editorTarget = .new() } label: {
                Label(SyncCopy.text("ws.new"), icon: "plus")
                    .blancFont(16, semibold: true)
                    .frame(maxWidth: .infinity, minHeight: 46)
                    .foregroundStyle(style.raised)
                    .background(style.text, in: Capsule())
                    .contentShape(Capsule())
            }
            .accessibilityIdentifier("spaces.new")
            .padding(.top, 10)
            .layoutPriority(1)
        }
        .padding(12)
        .foregroundStyle(style.text)
        .islandSurface(style, in: RoundedRectangle(cornerRadius: 30))
        .offset(y: max(0, dragY))
        .gesture(DragGesture(minimumDistance: 12)
            .onChanged { dragY = $0.translation.height }
            .onEnded { value in
                if value.translation.height > 60 || value.predictedEndTranslation.height > 160 { close() }
                withAnimation(.snappy) { dragY = 0 }
            })
        .buttonStyle(.plain)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(SyncCopy.text("spaces.menuLabel"))
        .accessibilityIdentifier("spaces.card")
        .accessibilityAction(.escape) { close() }
        // With the switch off, the library index is read when the menu opens
        // (at most once a minute), for the other devices' Spaces.
        .task { _ = await manager.syncEngine.previewIndex() }
        .onDisappear { manager.noteRecoveriesSeen() }
    }

    private var rows: some View {
        VStack(alignment: .leading, spacing: 4) {
            row(id: TabSets.iphoneId, name: TabSets.deviceSetName, identifier: "spaces.iphone") {
                Image(icon: ThisDevice.symbol)
                    .font(.system(size: 18))
                    .frame(width: 38, height: 38)
                    .background(style.text.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
            }
            ForEach(manager.spaces) { space in
                row(id: space.id, name: space.name, identifier: "spaces.row.\(space.name)", sync: syncMark(space)) {
                    SpaceTile(color: space.color, symbol: space.symbol, size: 38)
                }
                // Said once: where a stale copy's tabs went (M16 §3.9).
                if space.recoveredFrom != nil, !manager.recoveryNoted.contains(space.id) {
                    Text(SyncCopy.text("sharedSpaces.recoveryNote"))
                        .blancFont(13).foregroundStyle(style.secondary)
                        .padding(.bottom, 6)
                        .accessibilityIdentifier("spaces.recoveryNote")
                }
            }
            // On other devices (switch off): the library's Spaces, read-only,
            // under the device that made each; choosing one reviews it.
            ForEach(remoteGroups, id: \.device) { group in
                Divider().padding(.top, 4)
                Text(SyncCopy.text("spaces.onDevice", ["device": group.device]))
                    .blancFont(13, role: .section)
                    .foregroundStyle(style.secondary)
                    .padding(.top, 10)
                    .accessibilityIdentifier("spaces.device.\(group.device)")
                ForEach(group.spaces) { remote in
                    Button {
                        withAnimation(.snappy) { manager.requestBringSpace(remote) }
                    } label: {
                        HStack(spacing: 12) {
                            SpaceTile(color: remote.color, symbol: remote.symbol, size: 38)
                            Text(remote.name).blancFont(16, semibold: true).lineLimit(2)
                            Spacer(minLength: 0)
                            Image(icon: "chevron.right").font(.system(size: 12, weight: .semibold))
                                .foregroundStyle(style.secondary)
                        }
                        .frame(minHeight: 52)
                        .contentShape(Rectangle())
                    }
                    .padding(.horizontal, 10)
                    .disabled(editing)
                    .accessibilityIdentifier("spaces.remote.\(remote.name)")
                }
            }
            if editing && !manager.recentlyDeleted.isEmpty {
                Divider().padding(.top, 4)
                Text(SyncCopy.plural("ws.list.recentlyDeleted", count: manager.recentlyDeleted.count))
                    .blancFont(13, role: .section)
                    .foregroundStyle(style.secondary)
                    .padding(.top, 10)
                ForEach(manager.recentlyDeleted, id: \.space.id) { entry in
                    HStack(spacing: 12) {
                        SpaceTile(color: entry.space.color, symbol: entry.space.symbol, size: 38).opacity(0.6)
                        Text(entry.space.name).blancFont(16, role: .label).lineLimit(1)
                        Spacer(minLength: 0)
                        Button(SyncCopy.text("ws.recovery.restore")) { withAnimation { _ = manager.restoreDeleted(entry.space.id) } }
                            .blancFont(15, semibold: true)
                            .frame(minWidth: 44, minHeight: 44)
                            .disabled(manager.spaces.filter { $0.recoveredFrom == nil }.count >= TabSets.spaceLimit)
                    }
                    .frame(minHeight: 52)
                    .padding(.horizontal, 10)
                }
            }
        }
    }

    private var remoteGroups: [(device: String, spaces: [TabsManager.RemoteSpace])] {
        var out: [(device: String, spaces: [TabsManager.RemoteSpace])] = []
        for remote in manager.remoteSpaces {
            if let index = out.firstIndex(where: { $0.device == remote.deviceName }) {
                out[index].spaces.append(remote)
            } else {
                out.append((remote.deviceName, [remote]))
            }
        }
        return out
    }

    private func close() {
        withAnimation(.snappy) { manager.isSpacesMenuPresented = false }
    }

    /// A shared Space's sync mark: a glyph, and accessible text naming its
    /// state (M16 §10, D8); nil for a local Space.
    private func syncMark(_ space: SpaceRecord) -> String? {
        guard let sid = space.sharedId, space.link == .active else { return nil }
        switch manager.syncEngine.spaceSyncState(sid) {
        case .shared: return SyncCopy.text("sharedSpaces.shared")
        case .waiting: return SyncCopy.text("sharedSpaces.waiting")
        case .full: return SyncCopy.text("sharedSpaces.fullState")
        case .unavailable: return SyncCopy.text("sharedSpaces.unavailableState")
        case .notSynced(let since):
            let time = since.map { Date(timeIntervalSince1970: Double($0) / 1000).formatted(date: .abbreviated, time: .shortened) } ?? "—"
            return SyncCopy.text("sharedSpaces.notSynced", ["time": time])
        }
    }

    private func row<Icon: View>(id: String, name: String, identifier: String, sync: String? = nil,
                                 @ViewBuilder icon: () -> Icon) -> some View {
        let shown = manager.shownSetId == id
        let count = manager.tabCount(id)
        return HStack(spacing: 4) {
            Button {
                manager.show(set: id)
                close()
            } label: {
                HStack(spacing: 12) {
                    icon()
                    VStack(alignment: .leading, spacing: 2) {
                        Text(name).blancFont(16, semibold: true).lineLimit(2)
                        Text(SyncCopy.plural("newtab.groups.count", count: count))
                            .blancFont(13).foregroundStyle(style.secondary)
                    }
                    Spacer(minLength: 0)
                    if shown && !editing {
                        Image(icon: "checkmark").font(.system(size: 12, weight: .bold))
                            .foregroundStyle(style.raised)
                            .frame(width: 24, height: 24)
                            .background(style.text, in: Circle())
                            .accessibilityHidden(true)
                    }
                }
                .frame(minHeight: 52)
                .contentShape(Rectangle())
            }
            .disabled(editing)
            .accessibilityAddTraits(shown ? .isSelected : [])
            .accessibilityIdentifier(identifier)
            if let sync {
                Image(icon: "arrow.triangle.2.circlepath")
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(style.secondary)
                    .frame(width: 24, height: 44)
                    .accessibilityElement()
                    .accessibilityLabel(sync)
                    .accessibilityIdentifier("spaces.syncMark.\(name)")
            }
            if editing && id != TabSets.iphoneId {
                editControls(id)
            }
        }
        .padding(.leading, 10)
        .padding(.trailing, editing ? 0 : 12)
        .padding(.vertical, 4)
        .background(style.text.opacity(shown ? 0.09 : 0), in: RoundedRectangle(cornerRadius: 17))
    }

    private func editControls(_ id: String) -> some View {
        HStack(spacing: 0) {
            Button { withAnimation { manager.moveSpace(id, by: -1) } } label: {
                Image(icon: "arrow.up").frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .accessibilityLabel(SyncCopy.text("settings.linkRoutes.moveUp"))
            .disabled(manager.spaces.first?.id == id)
            Button { withAnimation { manager.moveSpace(id, by: 1) } } label: {
                Image(icon: "arrow.down").frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .accessibilityLabel(SyncCopy.text("settings.linkRoutes.moveDown"))
            .disabled(manager.spaces.last?.id == id)
            Button { editorTarget = .edit(id) } label: {
                Image(icon: "pencil").frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .accessibilityLabel(SyncCopy.text("ws.row.edit", ["name": manager.spaces.first { $0.id == id }?.name ?? ""]))
            .accessibilityIdentifier("spaces.editRow")
        }
        .font(.system(size: 15, weight: .medium))
    }
}

/// The open Island's Spaces button, in the palette's footer as desktop's is
/// in its ⌘L footer: the shown Space's tile, the quiet Spaces glyph on This
/// iPhone once a Space exists, nothing before the first Space or on a private
/// tab. The resting Island carries no Space mark, so it keeps its room (owner,
/// November 11, 2026). It closes the palette and opens the Spaces card, as `/space`.
struct SpacesButton: View {
    let manager: TabsManager
    let style: BrowserStyle

    var body: some View {
        if manager.offersSpacesButton {
            Button {
                manager.runSpaceCommand("")
            } label: {
                Group {
                    if let space = manager.shownSpace {
                        SpaceTile(color: space.color, symbol: space.symbol, size: 24)
                    } else {
                        Image(HairlineIcons.spacesGlyph)
                            .font(.system(size: 16))
                            .foregroundStyle(style.secondary)
                    }
                }
                .frame(width: 44, height: 44)
                .contentShape(Rectangle())
                .pointerHighlight()
            }
            .accessibilityLabel(manager.shownSpace.map { SyncCopy.text("spaces.mark.current", ["name": $0.name]) }
                                ?? SyncCopy.text("spaces.menuLabel"))
            .accessibilityIdentifier("palette.spaces")
        }
    }
}
