import SwiftUI

/// Review a one-time copy without joining sync. Keep the preview in memory
/// only for the life of this sheet. No page or favicon requests during review.
struct BringSpaceSheet: View {
    let manager: TabsManager
    let remote: TabsManager.RemoteSpace
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @State private var blob: JSONValue?
    @State private var loading = true
    @State private var attempt = 0
    @State private var error: String?
    private var style: BrowserStyle { BrowserStyle(scheme: colorScheme, visualTheme: visualTheme) }

    var body: some View {
        let set = SharedSpacesAdapter.project(blob)
        NavigationStack {
            SettingsForm {
                Section {
                    HStack(spacing: 16) {
                        SpaceTile(color: remote.color, symbol: remote.symbol, size: 56)
                        VStack(alignment: .leading, spacing: 3) {
                            Text(remote.name).blancDisplay(26).lineLimit(2).accessibilityAddTraits(.isHeader)
                            Text(SyncCopy.text("spaces.onDevice", ["device": remote.deviceName]))
                                .blancFont(15, relativeTo: .subheadline).foregroundStyle(style.secondary)
                            if blob != nil {
                                Text(SyncCopy.plural("newtab.groups.count", count: set.tabs.count))
                                    .blancFont(14, semibold: true, relativeTo: .subheadline).foregroundStyle(style.accent)
                                    .accessibilityIdentifier("bringSpace.count")
                            }
                        }
                    }
                    .padding(.vertical, 6)
                }
                if loading {
                    ProgressView().frame(maxWidth: .infinity)
                } else if blob == nil {
                    Section {
                        Text(SyncCopy.text("sharedSpaces.unavailable")).foregroundStyle(style.secondary)
                        Button(SyncCopy.text("newtab.startup.retry")) { attempt += 1 }
                            .accessibilityIdentifier("bringSpace.retry")
                    }
                } else {
                    ForEach(sections(set), id: \.id) { section in
                        Section {
                            ForEach(Array(section.tabs.enumerated()), id: \.offset) { _, tab in
                                tabRow(tab)
                            }
                        } header: {
                            if let group = section.group {
                                HStack(spacing: 8) {
                                    GroupDot(color: group.color, style: style)
                                    SettingsHeader(group.name)
                                    TabCountBadge(count: section.tabs.count, style: style)
                                }
                                .accessibilityElement(children: .combine)
                                .accessibilityIdentifier("bringSpace.group.\(group.name)")
                            }
                        }
                    }
                }
                Section {
                    VStack(alignment: .leading, spacing: 12) {
                        SettingsFooter(SyncCopy.text("bringSpace.copyNote", ["device": remote.deviceName]))
                        if !manager.canAddSpace {
                            ErrorText(SyncCopy.text("ws.error.limit", ["limit": "\(TabSets.spaceLimit)"]))
                        } else if let error {
                            ErrorText(error)
                        }
                        SyncPrimaryButton(title: SyncCopy.text("bringSpace.action"), action: bring)
                            .disabled(blob == nil || set.tabs.isEmpty || !manager.canAddSpace)
                            .accessibilityIdentifier("bringSpace.bring")
                    }
                    .padding(.vertical, 6)
                } footer: {
                    Button(SyncCopy.text("sharedSpaces.switch.iphone")) {
                        manager.pendingSettingsDestination = .sync
                        dismiss()
                    }
                    .blancFont(14, semibold: true, relativeTo: .subheadline)
                    .foregroundStyle(style.accent).multilineTextAlignment(.leading)
                    .frame(minHeight: 44)
                    .accessibilityIdentifier("bringSpace.settings")
                }
            }
            .listSectionSpacing(16)
            .contentMargins(.top, 16, for: .scrollContent)
            .settingsTitle(SyncCopy.text("spaces.menuLabel"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(SyncCopy.text("sharedSpaces.cancel")) { dismiss() }
                        .accessibilityIdentifier("bringSpace.cancel")
                }
            }
        }
        .blancSheetStyle()
        .presentationSizing(.page)
        .task(id: attempt) {
            loading = true
            let preview = await manager.syncEngine.previewSpace(id: remote.id)
            guard !Task.isCancelled else { return }
            blob = preview
            loading = false
        }
        .onDisappear { blob = nil }
    }

    private func tabRow(_ tab: SavedTab) -> some View {
        let host = URL(string: tab.url)?.host ?? tab.url
        return HStack(spacing: 12) {
            Image(icon: tab.pinned ? "pin" : "globe")
                .font(.system(size: 17))
                .foregroundStyle(tab.pinned ? style.accent : style.secondary)
                .frame(width: 32, height: 32)
                .background(style.background, in: RoundedRectangle(cornerRadius: 10))
                .accessibilityLabel(SyncCopy.text("rail.marker.pinned"))
                .accessibilityHidden(!tab.pinned)
            VStack(alignment: .leading, spacing: 3) {
                Text(tab.title.isEmpty ? tab.url : tab.title)
                    .blancFont(16, semibold: true).lineLimit(2)
                if host != tab.title && !(tab.title.isEmpty && host == tab.url) {
                    Text(host).blancFont(13, relativeTo: .footnote).foregroundStyle(style.secondary)
                        .lineLimit(1).truncationMode(.middle)
                }
            }
        }
        .frame(minHeight: 40)
        .accessibilityElement(children: .combine)
    }

    private func sections(_ set: SavedSet) -> [(id: String, group: TabGroup?, tabs: [SavedTab])] {
        var out: [(id: String, group: TabGroup?, tabs: [SavedTab])] = []
        for group in set.groups {
            let tabs = set.tabs.filter { $0.groupId == group.id }
            if !tabs.isEmpty { out.append((group.id, group, tabs)) }
        }
        let loose = set.tabs.filter { tab in tab.groupId == nil || !set.groups.contains { $0.id == tab.groupId } }
        if !loose.isEmpty { out.append(("loose", nil, loose)) }
        return out
    }

    private func bring() {
        guard let blob else { return }
        do {
            try manager.bringSpace(remote, blob: blob)
            dismiss()
        } catch {
            self.error = SyncCopy.text("sharedSpaces.unavailable")
        }
    }
}
