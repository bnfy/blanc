import SwiftUI

/// M11: "Tab closed · Undo" for the five seconds a closed tab can come back.
/// Shown over the Island, and in the tab grid while it covers the Island.
struct UndoBanner: View {
    let manager: TabsManager
    let style: BrowserStyle

    var body: some View {
        if let deleted = manager.lastDeletedSpaceId.flatMap({ id in manager.recentlyDeleted.first { $0.space.id == id } }) {
            HStack(spacing: 14) {
                Text(manager.lastDeletedSpaceWasShared
                     ? SyncCopy.text("sharedSpaces.deletedEverywhere")
                     : SyncCopy.text("ws.undo.deleted", ["name": deleted.space.name]))
                    .blancFont(13).lineLimit(1)
                Button(SyncCopy.text("menu.undo")) { withAnimation { manager.undoDeleteSpace() } }
                    .blancFont(13, semibold: true)
                    .foregroundStyle(style.islandAccent)
                    .frame(minHeight: 32)
                    .contentShape(Rectangle())
                    .accessibilityIdentifier("banner.undo")
            }
            .padding(.horizontal, 16).padding(.vertical, 4)
            .foregroundStyle(style.text)
            .islandSurface(style, in: Capsule(), shadow: false)
            .transition(.opacity)
        } else if let closed = manager.lastClosed {
            HStack(spacing: 14) {
                Text(SyncCopy.text(closed.groupClose ? "tabGroups.closedToast" : "tabs.closedToast")).blancFont(13)
                Button(SyncCopy.text("menu.undo")) { withAnimation { manager.undoClose() } }
                    .blancFont(13, semibold: true)
                    .foregroundStyle(style.islandAccent)
                    .frame(minHeight: 32)
                    .contentShape(Rectangle())
                    .accessibilityIdentifier("banner.undo")
            }
            .padding(.horizontal, 16).padding(.vertical, 4)
            .foregroundStyle(style.text)
            .islandSurface(style, in: Capsule(), shadow: false)
            .transition(.opacity)
        }
    }
}
