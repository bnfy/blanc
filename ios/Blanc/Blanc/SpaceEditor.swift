import SwiftUI

/// What the Space editor is for.
enum SpaceEditorTarget: Identifiable, Equatable {
    /// New Space from the Spaces menu or `/space name`: made, then shown.
    case new(name: String = "")
    /// New Space… from a tab's menu: made with that tab, without switching.
    case newWithTab(UUID)
    case edit(String)
    var id: String {
        switch self {
        case .new: "new"
        case .newWithTab(let tab): "tab-\(tab)"
        case .edit(let space): "edit-\(space)"
        }
    }
}

/// Name, colour and symbol for a new or existing Space, and Delete.
struct SpaceEditor: View {
    let manager: TabsManager
    let target: SpaceEditorTarget
    @Environment(\.dismiss) private var dismiss
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @State private var choiceWidth: CGFloat = 0
    @State private var name = ""
    @State private var color = SpaceIdentity.presets[0].hex
    @State private var symbol = SpaceIdentity.symbolIds[0]
    @State private var error: String?
    @State private var confirmingSharedDelete = false
    @FocusState private var nameFocused: Bool
    private var style: BrowserStyle { BrowserStyle(scheme: colorScheme, visualTheme: visualTheme) }
    private var editing: SpaceRecord? {
        if case .edit(let id) = target { return manager.spaces.first { $0.id == id } }
        return nil
    }

    var body: some View {
        NavigationStack {
            SettingsForm {
                Section {
                    HStack(spacing: 14) {
                        SpaceTile(color: color, symbol: symbol, size: 54)
                        TextField(SyncCopy.text("ws.editor.name"), text: $name)
                            .blancDisplay(23, relativeTo: .title2)
                            .focused($nameFocused)
                            .submitLabel(.done)
                            .onSubmit(save)
                            .onChange(of: name) { error = nil }
                            .accessibilityIdentifier("space.name")
                    }
                    .padding(.vertical, 6)
                    if let error { ErrorText(error).blancFont(13) }
                }
                Section {
                    choices {
                        ForEach(SpaceIdentity.presets, id: \.hex) { preset in
                            let selected = color.lowercased() == preset.hex
                            Button { nameFocused = false; color = preset.hex } label: {
                                Circle().fill(Color(blancHex: preset.hex) ?? .gray)
                                    .overlay {
                                        if selected {
                                            Image(icon: "checkmark")
                                                .font(.system(size: 16, weight: .bold))
                                                .foregroundStyle(.white)
                                        } else if SpaceIdentity.paint(preset.hex, theme: colorScheme == .dark ? "dark" : "light")?.edge == true {
                                            Circle().strokeBorder(style.secondary.opacity(0.6), lineWidth: 1)
                                        }
                                    }
                                    .frame(width: 36, height: 36)
                                    .overlay(Circle().strokeBorder(style.text, lineWidth: selected ? 2 : 0).padding(-4))
                                    .frame(width: 48, height: 48)
                                    .contentShape(Rectangle())
                            }
                            .accessibilityLabel(SyncCopy.text("spaces.color.\(preset.id)"))
                            .accessibilityIdentifier("space.color.\(preset.id)")
                            .accessibilityAddTraits(selected ? .isSelected : [])
                        }
                    }
                } header: { SettingsHeader(SyncCopy.text("ws.editor.color")) }
                Section {
                    choices {
                        ForEach(SpaceIdentity.symbolIds, id: \.self) { id in
                            Button { nameFocused = false; symbol = id } label: {
                                SpaceTile(color: color, symbol: id, size: 38)
                                    .overlay {
                                        if symbol == id {
                                            RoundedRectangle(cornerRadius: 15)
                                                .strokeBorder(style.text, lineWidth: 2).padding(-4)
                                        }
                                    }
                                    .frame(width: 48, height: 48)
                                    .contentShape(Rectangle())
                            }
                            .accessibilityLabel(SyncCopy.text("spaces.symbol.\(id)"))
                            .accessibilityIdentifier("space.symbol.\(id)")
                            .accessibilityAddTraits(symbol == id ? .isSelected : [])
                        }
                    }
                } header: { SettingsHeader(SyncCopy.text("ws.editor.symbol")) }
                if let editing {
                    Section {
                        Button(SyncCopy.text("ws.delete.button"), role: .destructive) {
                            // A shared Space leaves every device at once, and Undo brings back
                            // only a copy here, so that one asks first.
                            if editing.sharedId != nil, editing.link == .active {
                                confirmingSharedDelete = true
                            } else {
                                delete(editing)
                            }
                        }
                        .foregroundStyle(style.error)
                        .accessibilityIdentifier("space.delete")
                    }
                }
            }
            .buttonStyle(.plain)
            .confirmationDialog(SyncCopy.text("sharedSpaces.deleteEverywhere.title", ["name": editing?.name ?? ""]),
                                isPresented: $confirmingSharedDelete, titleVisibility: .visible) {
                if let editing {
                    Button(SyncCopy.text("sharedSpaces.deleteEverywhere.confirm"), role: .destructive) { delete(editing) }
                        .accessibilityIdentifier("space.deleteEverywhere")
                }
                Button(SyncCopy.text("sharedSpaces.cancel"), role: .cancel) {}
            } message: {
                Text(SyncCopy.text("sharedSpaces.deleteEverywhere.message"))
            }
            .navigationTitle(SyncCopy.text(editing == nil ? "ws.editor.newTitle" : "ws.editor.editTitle"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(SyncCopy.text("sharedSpaces.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    // "Create", not desktop's "Create space": a wider button than
                    // Cancel pushes the inline title off centre.
                    Button(SyncCopy.text(editing == nil ? "tabGroups.create" : "ws.editor.done"), action: save)
                        .disabled(!canSave)
                        .accessibilityIdentifier("space.save")
                }
            }
        }
        .blancSheetStyle()
        .onAppear {
            load()
            // A new Space starts by naming it, as a new group does.
            if editing == nil, name.isEmpty { nameFocused = true }
        }
    }

    private func choices<Content: View>(@ViewBuilder content: () -> Content) -> some View {
        // A form sheet can have compact size class with room for eight full tap targets.
        let count = choiceWidth >= 8 * 48 + 7 * 6 ? 8 : 4
        let columns = Array(repeating: GridItem(.flexible(), spacing: 6), count: count)
        return LazyVGrid(columns: columns, spacing: 8, content: content)
            .padding(.vertical, 4)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { choiceWidth = $0 }
    }

    /// A name to save: Create stays off until there's one, rather than refusing after the tap.
    private var canSave: Bool { !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    private func delete(_ space: SpaceRecord) {
        dismiss()
        withAnimation { manager.deleteSpace(space.id) }
    }

    private func load() {
        if let editing {
            name = editing.name; color = editing.color; symbol = editing.symbol
        } else {
            if case .new(let typed) = target { name = typed }
            let picked = SpaceIdentity.defaults(existing: manager.spaces.map { ($0.color, $0.symbol) })
            color = picked.color; symbol = picked.symbol
        }
    }

    private func save() {
        do {
            switch target {
            case .new:
                let id = try manager.createSpace(name: name, color: color, symbol: symbol)
                manager.show(set: id)
            case .newWithTab(let tab):
                try manager.createSpace(name: name, color: color, symbol: symbol, withTab: tab)
            case .edit(let id):
                try manager.updateSpace(id, name: name, color: color, symbol: symbol)
            }
            dismiss()
        } catch SpaceError.limit {
            error = SyncCopy.text("ws.error.limit", ["limit": "\(TabSets.spaceLimit)"])
        } catch SpaceError.duplicateName {
            error = SyncCopy.text("ws.error.duplicateName")
        } catch {
            self.error = SyncCopy.text("ws.error.invalidName")
        }
    }
}
