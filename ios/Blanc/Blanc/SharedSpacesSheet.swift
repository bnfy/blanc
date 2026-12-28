import SwiftUI

/// Review the local Spaces before enabling sync. Only copies take another
/// slot in the library. A dormant Space can also rejoin its original.
struct SharedSpacesSheet: View {
    let manager: TabsManager
    @Environment(\.dismiss) private var dismiss
    @State private var rows: [SharedSpacesSharing.Row] = []
    @State private var chosen: [String: SharedSpacesSharing.Mode] = [:]
    @State private var savedIPhone = false
    @State private var error: String?
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    private var style: BrowserStyle { BrowserStyle(scheme: scheme, visualTheme: visualTheme) }

    private var engine: SyncEngine { manager.syncEngine }
    private var limit: Int { SharedSpacesModel.limits.spaces }
    private var roomCount: Int { engine.libraryCount + chosen.values.filter { $0 == .copy }.count }
    private var roomLabel: String {
        SyncCopy.text("sharedSpaces.count", ["count": "\(roomCount)", "limit": "\(limit)"])
    }
    private var localLimit: String { SyncCopy.text("ws.error.limit", ["limit": "\(TabSets.spaceLimit)"]) }

    var body: some View {
        NavigationStack {
            SettingsForm {
                Section {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(SyncCopy.text("sharedSpaces.title"))
                            .blancDisplay(26).accessibilityAddTraits(.isHeader)
                        Text(SyncCopy.text("sharedSpaces.explanation"))
                            .blancFont(15, relativeTo: .subheadline).foregroundStyle(style.secondary)
                        Text(roomLabel)
                            .blancFont(15, semibold: true, relativeTo: .subheadline)
                            .foregroundStyle(roomCount > limit ? style.error : style.text)
                            .padding(.top, 6)
                            .accessibilityIdentifier("sharedSpaces.room")
                        ProgressView(value: Double(min(roomCount, limit)), total: Double(limit))
                            .tint(roomCount > limit ? style.error : style.accent)
                            .accessibilityHidden(true)
                    }
                    .padding(.vertical, 8)
                }
                Section {
                    ForEach(rows) { row in rowView(row) }
                    if !savedIPhone {
                        Button {
                            do {
                                try manager.saveIPhoneAsSpace()
                                savedIPhone = true
                                load()
                            } catch {
                                self.error = manager.canAddSpace ? SyncCopy.text("sharedSpaces.unavailable") : localLimit
                            }
                        } label: {
                            Label(SyncCopy.text("sharedSpaces.saveThisIPhone"), icon: ThisDevice.symbol)
                                .blancFont(16, semibold: true).foregroundStyle(style.accent)
                                .frame(minHeight: 44)
                        }
                        .disabled(!manager.canAddSpace)
                        .accessibilityIdentifier("sharedSpaces.saveIPhone")
                    }
                } footer: {
                    VStack(alignment: .leading, spacing: 6) {
                        if !savedIPhone && !manager.canAddSpace { SettingsFooter(localLimit) }
                        if !rows.isEmpty { SettingsFooter(SyncCopy.text("sharedSpaces.accountLine")) }
                    }
                }
                if let error {
                    ErrorText(error).accessibilityIdentifier("sharedSpaces.error")
                }
            }
            .listSectionSpacing(16)
            .contentMargins(.top, 16, for: .scrollContent)
            .settingsTitle(SyncCopy.text("spaces.menuLabel"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(SyncCopy.text("sharedSpaces.cancel")) { dismiss() }
                        .accessibilityIdentifier("sharedSpaces.cancel")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(engine.spacesEnabled ? SettingsCopy.text("done") : SyncCopy.text("sharedSpaces.confirm")) { confirm() }
                        .disabled(roomCount > limit)
                        .accessibilityIdentifier("sharedSpaces.confirm")
                }
            }
        }
        .blancSheetStyle()
        .onAppear(perform: load)
    }

    @ViewBuilder private func rowView(_ row: SharedSpacesSharing.Row) -> some View {
        let mode = chosen[row.id]
        let blocked = row.reason != nil && !row.canRejoin
        VStack(alignment: .leading, spacing: 8) {
            Button {
                guard !row.shared, !blocked else { return }
                chosen[row.id] = mode == nil ? (row.canRejoin ? .rejoin : .copy) : nil
            } label: {
                HStack(spacing: 12) {
                    SpaceTile(color: row.color, symbol: row.symbol, size: 40)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(row.name).blancFont(17, semibold: true).lineLimit(2)
                        Text(SyncCopy.plural("newtab.groups.count", count: row.tabCount))
                            .blancFont(14, relativeTo: .subheadline).foregroundStyle(style.secondary)
                    }
                    Spacer(minLength: 0)
                    if row.shared {
                        Text(SyncCopy.text("sharedSpaces.shared"))
                            .blancFont(13, semibold: true, relativeTo: .footnote).foregroundStyle(style.secondary)
                    } else {
                        Image(icon: mode != nil ? "checkmark.circle.fill" : "circle")
                            .font(.system(size: 23)).foregroundStyle(mode == nil ? style.secondary : style.accent)
                            .accessibilityHidden(true)
                    }
                }
                .frame(minHeight: 48)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(row.shared || blocked)
            .accessibilityAddTraits(mode != nil ? .isSelected : [])
            .accessibilityIdentifier("sharedSpaces.row.\(row.name)")
            if blocked {
                SettingsFooter(SyncCopy.text("sharedSpaces.full"))
                    .accessibilityIdentifier("sharedSpaces.reason.\(row.name)")
            }
            if row.canRejoin, mode != nil {
                Picker(row.name, selection: Binding(get: { chosen[row.id] ?? .rejoin }, set: { chosen[row.id] = $0 })) {
                    Text(SyncCopy.text("sharedSpaces.rejoin")).tag(SharedSpacesSharing.Mode.rejoin)
                    Text(SyncCopy.text("sharedSpaces.copy")).tag(SharedSpacesSharing.Mode.copy)
                }
                .pickerStyle(.segmented)
                .accessibilityIdentifier("sharedSpaces.mode.\(row.name)")
            }
        }
    }

    private func load() {
        // Default new rows only. Saving this device or retrying must not
        // opt a previously unchecked Space back into sync.
        let previous = Set(rows.map(\.id))
        rows = manager.sharingRows()
        var next: [String: SharedSpacesSharing.Mode] = [:]
        for row in rows where !row.shared {
            if previous.contains(row.id) && chosen[row.id] == nil { continue }
            if row.canRejoin { next[row.id] = chosen[row.id] ?? .rejoin }
            else if row.reason == nil { next[row.id] = .copy }
        }
        chosen = next
    }

    private func confirm() {
        let choices = rows.compactMap { row in chosen[row.id].map { (id: row.id, mode: $0) } }
        if let failure = manager.turnOnSharedSpaces(choices) {
            switch failure {
            case .limit: error = roomLabel
            case .tooLarge: error = SyncCopy.text("sharedSpaces.full")
            case .notFound, .deleted: error = SyncCopy.text("sharedSpaces.unavailable")
            }
            load()
            return
        }
        dismiss()
    }
}
