import SwiftUI

/// A press and hold on a tab card and its Island row share these actions. New Group… and
/// New Space… hand the tab back to the caller, which owns the naming sheets.
struct TabMoveMenu: View {
    let manager: TabsManager
    let tab: TabModel
    let newGroup: () -> Void
    let newSpace: () -> Void
    /// Closes the grid or palette the menu opened from.
    let close: () -> Void

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.verticalSizeClass) private var verticalSizeClass

    var body: some View {
        SplitMenu(manager: manager, tab: tab,
                  offersSplit: IslandLayout(horizontalSizeClass, verticalSizeClass).showsSplitView)
        // Glance (F34): this tab over the current page. The grid or palette
        // it was chosen in closes, so the card shows.
        if manager.glanceCandidates.contains(where: { $0.id == tab.id }) {
            Button(SyncCopy.text("tabMenu.glance"), icon: "rectangle.on.rectangle") {
                close()
                manager.showInGlance(tab.id)
            }
        }
        // Multiple windows (iPad, the Duo's inner display): the tab moves, page
        // and all, into a window of its own.
        if UIApplication.shared.supportsMultipleScenes, manager.tabs.count > 1 {
            Button(SyncCopy.text("tabMenu.moveToNewWindow"), icon: "macwindow") {
                close()
                manager.services.openNewWindow(moving: tab.id)
            }
        }
        if TabsManager.canFavorite(tab.currentURL) {
            Section {
                Button(SyncCopy.text("tabMenu.copyLink"), icon: "link") { manager.copyLink(tab) }
                ShareLink(item: tab.currentURL) { Label(SyncCopy.text("share.picker.share"), icon: "square.and.arrow.up") }
            }
        }
        if !tab.isPrivate {
            Section {
                Menu {
                    ForEach(manager.groups.filter { $0.id != tab.groupId }) { group in
                        Button(group.name) { withAnimation { manager.moveTab(tab.id, toGroup: group.id) } }
                    }
                    Button(SyncCopy.text("tabMenu.newGroup"), icon: "plus", action: newGroup)
                    if tab.groupId != nil {
                        Button(SyncCopy.text("tabMenu.removeFromGroup"), icon: "rectangle.stack.badge.minus") {
                            withAnimation { manager.moveTab(tab.id, toGroup: nil) }
                        }
                    }
                } label: {
                    Label(SyncCopy.text("tabMenu.moveToGroup"), icon: "rectangle.stack")
                }
                if manager.tabs.filter({ !$0.isPrivate }).count > 1 {
                    Menu {
                        if manager.shownSetId != TabSets.iphoneId {
                            Button(TabSets.deviceSetName) { withAnimation { manager.moveTab(tab.id, toSpace: TabSets.iphoneId) } }
                        }
                        ForEach(manager.spaces.filter { $0.id != manager.shownSetId }) { space in
                            Button(space.name) { withAnimation { manager.moveTab(tab.id, toSpace: space.id) } }
                        }
                        Button(SyncCopy.text("tabMenu.newSpace"), icon: "plus", action: newSpace)
                    } label: {
                        Label { Text(SyncCopy.text("tabMenu.moveToSpace")) } icon: {
                            if let image = UIImage(named: HairlineIcons.spacesGlyph) {
                                Image(uiImage: image.withRenderingMode(.alwaysTemplate))
                            }
                        }
                    }
                }
            }
        }
    }
}

/// Split View (F53) in a tab's menu: Split with ▸ where panes can show side
/// by side, and Remove from Split and Close Split for a split's tab anywhere,
/// so a split made unfolded can be undone folded.
struct SplitMenu: View {
    let manager: TabsManager
    let tab: TabModel
    let offersSplit: Bool

    var body: some View {
        if let split = manager.split(for: tab.id) {
            Button(SyncCopy.text("tabMenu.removeFromSplit"), icon: "square.on.square") { withAnimation { manager.removeFromSplit(tab.id) } }
            Button(SyncCopy.text("tabMenu.closeSplit"), icon: "xmark.rectangle", role: .destructive) { withAnimation { manager.closeSplit(split.id) } }
        } else if offersSplit, !manager.splitCandidates(for: tab).isEmpty {
            Menu {
                ForEach(manager.splitCandidates(for: tab)) { other in
                    Button { manager.makeSplit(tab.id, with: other.id) } label: {
                        Text(TabTitle.display(other))
                        if let note = groupNote(other) { Text(note) }
                    }
                }
            } label: {
                Label(SyncCopy.text("tabMenu.splitWith"), icon: "rectangle.split.2x1")
            }
        }
    }

    /// Making the split moves the other tab into this tab's group, or out of
    /// its own: say so beside it, as desktop's menu does.
    private func groupNote(_ other: TabModel) -> String? {
        guard other.groupId != tab.groupId else { return nil }
        let title = TabTitle.display(other)
        if let mine = manager.groups.first(where: { $0.id == tab.groupId }) {
            return SyncCopy.text("split.groupMoveInto", ["title": title, "group": mine.name])
        }
        guard let theirs = manager.groups.first(where: { $0.id == other.groupId }) else { return nil }
        return SyncCopy.text("split.groupMoveOutOf", ["title": title, "group": theirs.name])
    }
}
