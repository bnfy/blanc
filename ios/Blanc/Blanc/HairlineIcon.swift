import SwiftUI
import UIKit

// Every icon the app draws goes through these, never `Image(systemName:)` or
// `UIImage(systemName:)`, so it draws as the Hairline icon the browser forks draw
// (owner, December 12, 2026; `HairlineIcons`, generated from
// `ios/Blanc/hairline-icons.json`). Callers still name icons by their SF Symbol
// name; a name the table lacks draws Apple's symbol. The custom symbols scale
// with the surrounding font as SF Symbols do, at the forks' line weight whatever
// the font's weight. Adapted from Blancmail's `HairlineIcon.swift`.

extension Image {
    /// The Hairline icon standing in for an SF Symbol.
    init(icon systemName: String) {
        if let asset = HairlineIcons.bySystemName[systemName] {
            self.init(asset)
        } else {
            self.init(systemName: systemName)
        }
    }

    /// A Space's symbol, as the forks draw it.
    init(spaceSymbol id: String) {
        self.init(HairlineIcons.bySpaceSymbol[id] ?? HairlineIcons.spacesGlyph)
    }
}

extension UIImage {
    /// The Hairline icon standing in for an SF Symbol, as a template image.
    static func icon(_ systemName: String, configuration: UIImage.SymbolConfiguration? = nil) -> UIImage? {
        if let asset = HairlineIcons.bySystemName[systemName] {
            return UIImage(named: asset, in: nil, with: configuration)?.withRenderingMode(.alwaysTemplate)
        }
        return UIImage(systemName: systemName, withConfiguration: configuration)
    }
}

extension Label where Title == Text, Icon == Image {
    /// A label whose icon is the Hairline icon for an SF Symbol. The icon is a
    /// template `UIImage`, because UIKit drops a named custom symbol when it
    /// draws a SwiftUI label in a menu, context menu or swipe action.
    init<S: StringProtocol>(_ title: S, icon systemName: String) {
        self.init { Text(title) } icon: {
            UIImage.icon(systemName).map(Image.init(uiImage:)) ?? Image(systemName: systemName)
        }
    }
}

extension Button where Label == SwiftUI.Label<Text, Image> {
    init<S: StringProtocol>(_ title: S, icon systemName: String, role: ButtonRole? = nil,
                            action: @escaping () -> Void) {
        self.init(role: role, action: action) { SwiftUI.Label(title, icon: systemName) }
    }
}
