import SwiftUI

/// Each miniature shows both appearances of one theme, as in desktop Settings.
struct ThemeGrid: View {
    let selected: BlancVisualTheme
    let choose: (BlancVisualTheme) -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @Environment(\.horizontalSizeClass) private var sizeClass
    @Environment(\.dynamicTypeSize) private var typeSize
    private var style: BrowserStyle { BrowserStyle(scheme: scheme, visualTheme: visualTheme) }
    private var columns: [GridItem] {
        let count = sizeClass == .regular ? 4 : 2
        return Array(repeating: GridItem(.flexible(), spacing: 12),
                     count: typeSize.isAccessibilitySize ? count / 2 : count)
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
        let selected = theme == self.selected
        let shape = RoundedRectangle(cornerRadius: 14, style: .continuous)
        return VStack(spacing: 7) {
            miniWindow(BrowserStyle(scheme: .light, visualTheme: theme))
                .overlay {
                    miniWindow(BrowserStyle(scheme: .dark, visualTheme: theme))
                        .mask {
                            GeometryReader { proxy in
                                Path { path in
                                    let size = proxy.size
                                    path.move(to: CGPoint(x: size.width * 0.58, y: 0))
                                    path.addLine(to: CGPoint(x: size.width, y: 0))
                                    path.addLine(to: CGPoint(x: size.width, y: size.height))
                                    path.addLine(to: CGPoint(x: size.width * 0.42, y: size.height))
                                    path.closeSubpath()
                                }
                            }
                        }
                }
                .frame(height: 72)
                .clipShape(shape)
                .overlay(shape.strokeBorder(style.border, lineWidth: 0.5))
                .overlay {
                    if selected { shape.inset(by: -3).strokeBorder(style.text, lineWidth: 2) }
                }
            HStack(spacing: 5) {
                if selected {
                    Image(icon: "checkmark.circle.fill").font(.system(size: 13))
                }
                Text(theme.name).blancFont(13, semibold: selected, relativeTo: .footnote)
            }
            .foregroundStyle(style.text)
        }
        .contentShape(Rectangle())
    }

    private func miniWindow(_ colors: BrowserStyle) -> some View {
        ZStack {
            colors.background
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 4) {
                    Circle().fill(colors.accent).frame(width: 7, height: 7)
                    Capsule().fill(colors.secondary).frame(height: 3)
                    Spacer(minLength: 6)
                }
                Capsule().fill(colors.accent).frame(width: 28, height: 8).frame(maxWidth: .infinity, alignment: .trailing)
                Capsule().fill(colors.selection).frame(height: 7)
            }
            .padding(8)
            .background(colors.raised, in: RoundedRectangle(cornerRadius: 8))
            .shadow(color: .black.opacity(0.12), radius: 4, y: 2)
            .padding(9)
        }
    }
}
