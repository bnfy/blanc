import SwiftUI
import XCTest
@testable import Blanc

final class IslandSchemeTests: XCTestCase {
    func testPrivateAlwaysUsesDark() {
        for glass in [true, false] {
            XCTAssertEqual(IslandScheme.resolve(isPrivate: true, pageScheme: .light, appScheme: .light, glass: glass), .dark)
        }
    }

    func testGlassFollowsThePage() {
        XCTAssertEqual(IslandScheme.resolve(isPrivate: false, pageScheme: .dark, appScheme: .light, glass: true), .dark)
    }

    func testTheSolidIslandFollowsTheApp() {
        XCTAssertEqual(IslandScheme.resolve(isPrivate: false, pageScheme: .dark, appScheme: .light, glass: false), .light)
    }

    func testGlassWithoutAPageSchemeFollowsTheApp() {
        XCTAssertEqual(IslandScheme.resolve(isPrivate: false, pageScheme: nil, appScheme: .dark, glass: true), .dark)
    }

    func testThePanelFollowsTheAppOnTheStartPageOnly() {
        XCTAssertEqual(IslandScheme.panel(island: .dark, appScheme: .light, isPrivate: false, onStartPage: true), .light)
        XCTAssertEqual(IslandScheme.panel(island: .dark, appScheme: .light, isPrivate: false, onStartPage: false), .dark)
        XCTAssertEqual(IslandScheme.panel(island: .dark, appScheme: .light, isPrivate: true, onStartPage: true), .dark)
    }

    /// A private tab is dark in every theme, even with the app in Light.
    func testPrivateIsDarkInEveryTheme() {
        for theme in BlancVisualTheme.allCases {
            let style = BrowserStyle(scheme: .light, visualTheme: theme, isPrivate: true)
            let p = BlancTokens.palette(theme, .privateBrowsing)
            XCTAssertEqual(style.scheme, .dark, theme.rawValue)
            XCTAssertEqual(style.background, Color(blancHex: p.canvas), theme.rawValue)
            XCTAssertEqual(style.text, Color(blancHex: p.ink), theme.rawValue)
        }
    }
}
