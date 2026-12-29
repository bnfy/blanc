import SwiftUI

/// Recently closed starts folded for each new palette. Keep windows together
/// above individual pages and use the same swipe-to-forget action for both.
struct RecentlyClosedSection: View {
    let manager: TabsManager
    let style: BrowserStyle
    let onOpen: () -> Void
    @State private var open = false
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let rows = manager.closedBand
        let windows = manager.closedWindows
        if !rows.isEmpty || !windows.isEmpty {
            Section {
                if open {
                    ForEach(windows) { window in
                        let first = window.tabs.first.map { $0.title.isEmpty ? $0.url : $0.title } ?? ""
                        let title = SyncCopy.plural("closed.groupTitle", count: window.tabs.count, ["title": first])
                        entry(title, icon: "macwindow", id: "closed.window") {
                            manager.reopenClosedWindow(window)
                        } forget: {
                            manager.forgetClosedWindow(window)
                        }
                    }
                    ForEach(rows) { row in
                        let device = manager.closedDeviceName(row)
                        let subtitle = device.map { SyncCopy.text("sharedSpaces.closedOn", ["device": $0]) }
                            ?? URL(string: row.url)?.host ?? row.url
                        entry(row.title.isEmpty ? row.url : row.title, subtitle: subtitle,
                              icon: device == nil ? "globe" : "cloud", id: "closed.row.\(row.id)") {
                            manager.reopenClosed(row)
                        } forget: {
                            manager.forgetClosed(row)
                        }
                    }
                }
            } header: {
                heading(count: rows.count + windows.count)
                    .textCase(nil)
                    .listRowInsets(EdgeInsets(top: 6, leading: 12, bottom: 4, trailing: 12))
            }
        }
    }

    private func heading(count: Int) -> some View {
        HStack(spacing: 0) {
            Button {
                withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.2)) { open.toggle() }
            } label: {
                HStack(spacing: 9) {
                    Image(icon: "clock.arrow.circlepath").font(.system(size: 17, weight: .medium))
                    Text(SyncCopy.text("closed.header"))
                        .blancFont(14, role: .section, relativeTo: .subheadline)
                        .fixedSize(horizontal: false, vertical: true)
                    Spacer(minLength: 0)
                    TabCountBadge(count: count, style: style)
                    Image(icon: open ? "chevron.down" : "chevron.right")
                        .font(.system(size: 11, weight: .semibold)).foregroundStyle(style.secondary)
                        .frame(width: 14)
                }
                .padding(.horizontal, 12).padding(.vertical, 5)
                .frame(maxWidth: .infinity, minHeight: 44)
                .contentShape(Rectangle())
            }
            .accessibilityLabel(SyncCopy.text("closed.header"))
            .accessibilityValue(Text("\(count)"))
            .accessibilityHint(SyncCopy.text(open ? "closed.fold" : "closed.unfold"))
            .accessibilityIdentifier("closed.toggle")
            if open {
                Button { manager.clearClosedBand() } label: {
                    Text(SyncCopy.text("closed.clear"))
                        .blancFont(12, semibold: true, relativeTo: .caption)
                        .padding(.horizontal, 10).padding(.vertical, 6)
                        .background(style.raised, in: Capsule())
                        .padding(.trailing, 7)
                        .frame(minWidth: 44, minHeight: 44)
                        .contentShape(Rectangle())
                }
                .accessibilityLabel(SyncCopy.text("closed.clearAll"))
                .accessibilityIdentifier("closed.clearAll")
            }
        }
        .foregroundStyle(style.text)
        .background(style.text.opacity(0.06), in: RoundedRectangle(cornerRadius: 16))
    }

    private func entry(_ title: String, subtitle: String? = nil, icon: String, id: String,
                       reopen: @escaping () -> Void, forget: @escaping () -> Void) -> some View {
        Button {
            reopen()
            onOpen()
        } label: {
            HStack(spacing: 10) {
                Image(icon: icon).font(.system(size: 16, weight: .medium))
                    .frame(width: 32, height: 32)
                    .background(style.text.opacity(0.07), in: RoundedRectangle(cornerRadius: 11))
                VStack(alignment: .leading, spacing: 3) {
                    Text(title).blancFont(15, semibold: true).lineLimit(typeSize.isAccessibilitySize ? 3 : 1)
                    if let subtitle {
                        Text(subtitle).blancFont(12, relativeTo: .caption)
                            .foregroundStyle(style.secondary).lineLimit(typeSize.isAccessibilitySize ? 2 : 1)
                    }
                }
                Spacer(minLength: 0)
            }
            .foregroundStyle(style.text)
            .padding(.horizontal, 10).padding(.vertical, 7)
            .frame(maxWidth: .infinity, minHeight: 50, alignment: .leading)
            .contentShape(Rectangle())
            .pointerHighlight()
        }
        .accessibilityLabel(title)
        .accessibilityValue(subtitle ?? "")
        .accessibilityHint(SyncCopy.text("closed.reopen"))
        .accessibilityIdentifier(id)
        .listRowSeparator(.hidden)
        .listRowBackground(Color.clear)
        .listRowInsets(EdgeInsets(top: 1, leading: 12, bottom: 1, trailing: 12))
        .swipeActions(edge: .trailing) {
            Button(SyncCopy.text("closed.forget"), role: .destructive, action: forget)
                .buttonStyle(.automatic)
                .accessibilityIdentifier("closed.forget")
        }
    }
}
