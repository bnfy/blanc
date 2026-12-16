import SwiftUI

/// A Space's mark: its symbol, in the ink desktop's readability rule picks,
/// on a rounded tile of its colour. The colour is drawn exactly as stored.
struct SpaceTile: View {
    let color: String
    let symbol: String
    var size: CGFloat = 28
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme

    var body: some View {
        let paint = SpaceIdentity.paint(color, theme: scheme == .dark ? "dark" : "light")
        RoundedRectangle(cornerRadius: size * 0.3)
            .fill(Color(blancHex: String((paint?.fill ?? "#576471").dropFirst())) ?? .gray)
            .overlay {
                if paint?.edge == true {
                    RoundedRectangle(cornerRadius: size * 0.3).strokeBorder(BrowserStyle(scheme: scheme, visualTheme: visualTheme).text.opacity(0.25), lineWidth: 0.5)
                }
            }
            .overlay {
                // The forks' Hairline drawing, about half the tile, as the Lucide one was.
                Image(spaceSymbol: symbol)
                    .font(.system(size: size * 0.45))
                    .foregroundStyle(Color(blancHex: String((paint?.on ?? "#ffffff").dropFirst())) ?? .white)
            }
            .frame(width: size, height: size)
            .accessibilityHidden(true)
    }
}
