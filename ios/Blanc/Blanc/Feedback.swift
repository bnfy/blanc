import SwiftUI
import UIKit

/// Blanc's haptics and spoken notices, in one place so the same action feels and
/// sounds the same wherever it starts (the grid, the palette, the Island's menu).
@MainActor
enum Feedback {
    /// A light tap: a tab or group closed, Undo, a page saved to Favorites.
    static func tap() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    /// Speaks `text` to VoiceOver; nothing happens when it's off.
    static func announce(_ text: String) {
        AccessibilityNotification.Announcement(text).post()
    }
}

/// An error under a field or a button: the theme's error red, spoken to VoiceOver
/// as it appears so a refusal isn't only drawn.
struct ErrorText: View {
    private let text: String
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme
    init(_ text: String) { self.text = text }

    var body: some View {
        Text(text)
            .foregroundStyle(BrowserStyle(scheme: scheme, visualTheme: visualTheme).error)
            .onAppear { Feedback.announce(text) }
            .onChange(of: text) { _, message in Feedback.announce(message) }
    }
}
