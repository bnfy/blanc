import SwiftUI

/// The overview and the Island share the same five-second Undo affordance.
struct UndoBanner: View {
    let manager: TabsManager
    let style: BrowserStyle
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        if let deleted = manager.lastDeletedSpaceId.flatMap({ id in manager.recentlyDeleted.first { $0.space.id == id } }) {
            let message = manager.lastDeletedSpaceWasShared
                ? SyncCopy.text("sharedSpaces.deletedEverywhere")
                : SyncCopy.text("ws.undo.deleted", ["name": deleted.space.name])
            banner(message, icon: "square.on.square") { manager.undoDeleteSpace() }
        } else if let closed = manager.lastClosed {
            let message = SyncCopy.text(closed.groupClose ? "tabGroups.closedToast" : "tabs.closedToast")
            banner(message, icon: closed.groupClose ? "rectangle.stack" : "clock.arrow.circlepath") {
                manager.undoClose()
            }
        }
    }

    private func banner(_ message: String, icon: String, undo: @escaping () -> Void) -> some View {
        HStack(spacing: 10) {
            Image(icon: icon).font(.system(size: 17, weight: .medium)).accessibilityHidden(true)
            Text(message).blancFont(14, semibold: true).lineLimit(2)
            Button {
                Feedback.tap()
                withAnimation(reduceMotion ? nil : .default) { undo() }
            } label: {
                Text(SyncCopy.text("menu.undo"))
                    .blancFont(14, semibold: true)
                    .foregroundStyle(style.raised)
                    .padding(.horizontal, 15).padding(.vertical, 7)
                    .frame(minWidth: 44, minHeight: 34)
                    .background(style.text, in: Capsule())
                    .frame(minHeight: 44)
                    .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .layoutPriority(1)
            .accessibilityIdentifier("banner.undo")
        }
        .foregroundStyle(style.text)
        .padding(.leading, 15).padding(.trailing, 6).padding(.vertical, 1)
        .islandSurface(style, in: Capsule(), shadow: false)
        .transition(.opacity)
    }
}
