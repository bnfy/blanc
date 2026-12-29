import SwiftUI

/// Names a new tab group or renames one. A sheet rather than an alert: on
/// iOS 27 an alert's button doesn't commit while its text field is focused.
struct GroupNameSheet: View {
    let title: String
    let confirm: String
    let initial: String
    var color: String? = nil
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var theme
    /// Applies the name; returns the message to show when it's refused.
    let commit: (String) -> String?
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var error: String?
    @FocusState private var focused: Bool
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        NavigationStack {
            SettingsForm {
                HStack(spacing: 12) {
                    let style = BrowserStyle(scheme: scheme, visualTheme: theme)
                    let ink = color.flatMap { Color(blancHex: $0) } ?? style.text
                    Image(icon: "rectangle.stack")
                        .font(.system(size: 20))
                        .foregroundStyle(color == nil ? style.text : .white)
                        .frame(width: 44, height: 44)
                        .background(ink.opacity(color == nil ? 0.08 : 1), in: RoundedRectangle(cornerRadius: 14))
                        .accessibilityHidden(true)
                    TextField(SyncCopy.text("groupMenu.nameLabel"), text: $name)
                        .blancDisplay(21, relativeTo: .title3)
                        .focused($focused)
                        .submitLabel(.done)
                        .onSubmit(save)
                        .onChange(of: name) { error = nil }
                        .accessibilityIdentifier("group.nameField")
                }
                .padding(.vertical, 4)
                if let error {
                    ErrorText(error).blancFont(13)
                }
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(SyncCopy.text("sharedSpaces.cancel")) { dismiss() }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(confirm, action: save)
                        .disabled(GroupNames.normalize(name).isEmpty)
                        .accessibilityIdentifier("group.nameSave")
                }
            }
        }
        .blancSheetStyle()
        // A fixed height cut the field and its error off at the larger text sizes.
        .presentationDetents(typeSize.isAccessibilitySize ? [.medium, .large] : [.height(220)])
        .onAppear { name = initial; focused = true }
    }

    private func save() {
        guard !GroupNames.normalize(name).isEmpty else { return }
        if let message = commit(name) { error = message } else { dismiss() }
    }

    /// For `commit`: nil when `apply` took the name, else what to tell the
    /// person. Empty names can't be submitted, so a refusal is a duplicate.
    static func refusal(_ name: String, _ apply: () throws -> Void) -> String? {
        do {
            try apply()
            return nil
        } catch {
            return SyncCopy.text("groupMenu.duplicate", ["name": GroupNames.normalize(name)])
        }
    }
}
