import SwiftUI

/// Shared count treatment for the Island, groups and tab overview.
struct TabCountBadge: View {
    let count: Int
    let style: BrowserStyle
    var body: some View {
        Text("\(count)")
            .blancNumeric(12, semibold: true, relativeTo: .caption)
            .foregroundStyle(style.text)
            .padding(.horizontal, 6)
            .frame(minWidth: 22, minHeight: 22)
            .background(style.text.opacity(0.08), in: Capsule())
            .fixedSize()
    }
}

/// A tab group's header in the tab grid (owner's pick, 2026-10-28): colour
/// dot (a ring for no colour), name, count, fold, and the group's menu.
struct GroupHeader: View {
    let group: TabGroup
    let count: Int
    let manager: TabsManager
    let style: BrowserStyle
    let rename: () -> Void

    var body: some View {
        HStack(spacing: 8) {
            // The whole row folds the group; the arrow sits with its name.
            Button {
                withAnimation { manager.setGroupCollapsed(group.id, !group.collapsed) }
            } label: {
                HStack(spacing: 8) {
                    GroupDot(color: group.color, style: style)
                    Text(group.name).blancFont(17, semibold: true).lineLimit(1)
                    Image(icon: group.collapsed ? "chevron.right" : "chevron.down")
                        .font(.system(size: 12, weight: .semibold))
                        .foregroundStyle(style.secondary)
                    Spacer(minLength: 0)
                    TabCountBadge(count: count, style: style)
                }
                .frame(maxWidth: .infinity, minHeight: 44, alignment: .leading)
                .contentShape(Rectangle())
            }
            .accessibilityLabel(group.name)
            .accessibilityValue("\(count)")
            .accessibilityHint(SyncCopy.text(group.collapsed ? "group.unfold" : "group.fold"))
            .accessibilityIdentifier("group.fold")
            Menu {
                Button(SyncCopy.text("groupMenu.rename"), icon: "pencil", action: rename)
                Menu(SyncCopy.text("groupMenu.colorLabel")) {
                    Picker(SyncCopy.text("groupMenu.colorLabel"), selection: Binding(
                        get: { group.color?.lowercased() },
                        set: { manager.setGroupColor(group.id, $0) }
                    )) {
                        Text(SyncCopy.text("groupMenu.colorNone")).tag(nil as String?)
                        ForEach(SpaceIdentity.presets, id: \.hex) { preset in
                            Text(SyncCopy.text("spaces.color.\(preset.id)")).tag(Optional(preset.hex))
                        }
                    }
                    .pickerStyle(.inline)
                }
                Button(SyncCopy.text("groupMenu.newTab"), icon: "plus") { manager.newTab(inGroup: group.id) }
                Button(SyncCopy.text("groupMenu.ungroup"), icon: "rectangle.stack.badge.minus") {
                    withAnimation { manager.ungroup(group.id) }
                }
                Button(SyncCopy.text("groupMenu.close"), icon: "xmark", role: .destructive) {
                    withAnimation { manager.closeGroup(group.id) }
                }
            } label: {
                Image(icon: "ellipsis")
                    .font(.system(size: 15, weight: .semibold))
                    .frame(width: 44, height: 44)
                    .contentShape(Rectangle())
            }
            .accessibilityLabel(SyncCopy.text("groupMenu.options"))
            .accessibilityIdentifier("group.menu")
        }
        .padding(.leading, 14)
        .padding(.trailing, 2)
        .background((group.color.flatMap { Color(blancHex: $0) } ?? style.text)
            .opacity(style.scheme == .dark ? 0.17 : 0.09), in: Capsule())
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("group.header.\(group.name)")
    }
}

/// A group's colour as a dot, or a hollow ring when it has none.
struct GroupDot: View {
    let color: String?
    let style: BrowserStyle
    var body: some View {
        Group {
            if let color, let fill = Color(blancHex: color) {
                Circle().fill(fill).overlay {
                    // A colour too close to the surface gets a hairline, as desktop's.
                    if SpaceIdentity.paint(color, theme: style.scheme == .dark ? "dark" : "light")?.edge == true {
                        Circle().strokeBorder(style.secondary.opacity(0.6), lineWidth: 1)
                    }
                }
            } else {
                Circle().strokeBorder(style.secondary, lineWidth: 1.5)
            }
        }
        .frame(width: 10, height: 10)
        .accessibilityHidden(true)
    }
}
