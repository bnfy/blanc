import SwiftUI

/// Light or dark for the Island, its notices and the open panel, so the
/// panel doesn't change color as the Island grows into it, except on the Start
/// Page (below). A private tab's are
/// always dark. On glass (iOS 26) they follow the page's own background, as
/// the system's bars do; before that, and on a page with no solid
/// background, they follow Blanc's theme.
enum IslandScheme {
    static func resolve(isPrivate: Bool, pageScheme: ColorScheme?, appScheme: ColorScheme, glass: Bool) -> ColorScheme {
        if isPrivate { return .dark }
        if glass, let pageScheme { return pageScheme }
        return appScheme
    }

    /// The Start Page shades its artwork behind the closed Island, by day too,
    /// but the open panel reaches up over the light sky, where dark glass turns
    /// gray. There the panel follows Blanc's own look.
    static func panel(island: ColorScheme, appScheme: ColorScheme, isPrivate: Bool, onStartPage: Bool) -> ColorScheme {
        onStartPage && !isPrivate ? appScheme : island
    }
}
