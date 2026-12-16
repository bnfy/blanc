import SwiftUI

/// The eight Blanc 2.0 themes as miniature windows: two columns on a phone,
/// four on a regular-width iPad (4 × 2). The chosen tile gets a ring in its own
/// accent. Each tile is drawn from `BlancTokens.palette` for the current Light
/// or Dark plane, so it shows what that theme looks like right now.
struct ThemeGrid: View {
    let selected: BlancVisualTheme
    let choose: (BlancVisualTheme) -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @Environment(\.horizontalSizeClass) private var sizeClass
    private var style: BrowserStyle { BrowserStyle(scheme: scheme, visualTheme: visualTheme) }
    private var columns: [GridItem] {
        Array(repeating: GridItem(.flexible(), spacing: 12), count: sizeClass == .regular ? 4 : 2)
    }

    var body: some View {
        LazyVGrid(columns: columns, spacing: 14) {
            ForEach(BlancVisualTheme.allCases, id: \.self) { theme in
                Button { choose(theme) } label: { tile(theme) }
                    .buttonStyle(.plain)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(theme.name)
                    .accessibilityAddTraits(theme == selected ? [.isButton, .isSelected] : .isButton)
                    .accessibilityIdentifier("settings.visualTheme.\(theme.rawValue)")
            }
        }
        .padding(.vertical, 6)
    }

    private func tile(_ theme: BlancVisualTheme) -> some View {
        let plane: BlancTheme = scheme == .dark ? .dark : .light
        let p = BlancTokens.palette(theme, plane)
        let isSelected = theme == selected
        let accent = Color(blancHex: p.accent) ?? .clear
        return VStack(spacing: 6) {
            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: 10, style: .continuous).fill(Color(blancHex: p.canvas) ?? .clear)
                // The window: paper with a title line in ink and a chip in the accent.
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(Color(blancHex: p.paper) ?? .clear)
                    .overlay(alignment: .topLeading) {
                        VStack(alignment: .leading, spacing: 4) {
                            Capsule().fill(Color(blancHex: p.ink) ?? .clear).frame(width: 34, height: 4)
                            Capsule().fill(Color(blancHex: p.secondary) ?? .clear).frame(width: 52, height: 3)
                            Capsule().fill(accent).frame(width: 22, height: 8)
                        }.padding(8)
                    }
                    .padding(10)
            }
            .frame(height: 72)
            // A hairline in the current theme's secondary ink (5.3:1 or more on the
            // sheet) keeps a pale tile visible; the ring is the tile's own accent
            // (5.8:1 or more).
            .overlay {
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .strokeBorder(isSelected ? accent : style.secondary, lineWidth: isSelected ? 3 : 1)
            }
            Text(theme.name)
                .blancFont(13)
                .foregroundStyle(style.text)
                .fontWeight(isSelected ? .semibold : .regular)
        }
        .contentShape(Rectangle())
    }
}
