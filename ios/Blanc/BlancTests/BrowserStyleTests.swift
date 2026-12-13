import SwiftUI
import XCTest
@testable import Blanc

final class BrowserStyleTests: XCTestCase {
    /// The switch's knob is always white, so a near-white track hides it.
    func testADarkSwitchIsNotFilledWithTheTextColor() {
        for theme in BlancVisualTheme.allCases {
            let dark = BrowserStyle(scheme: .dark, visualTheme: theme)
            XCTAssertNotEqual(dark.controlFill, dark.text, theme.rawValue)
        }
    }

    func testEveryRoleComesFromThePalette() {
        for theme in BlancVisualTheme.allCases {
            for (scheme, plane) in [(ColorScheme.light, BlancTheme.light), (.dark, .dark)] {
                let style = BrowserStyle(scheme: scheme, visualTheme: theme)
                let p = BlancTokens.palette(theme, plane)
                let label = "\(theme.rawValue) \(plane.rawValue)"
                XCTAssertEqual(style.background, Color(blancHex: p.canvas), label)
                XCTAssertEqual(style.surface, Color(blancHex: p.surface), label)
                XCTAssertEqual(style.raised, Color(blancHex: p.paper), label)
                XCTAssertEqual(style.border, Color(blancHex: p.separator), label)
                XCTAssertEqual(style.text, Color(blancHex: p.ink), label)
                XCTAssertEqual(style.secondary, Color(blancHex: p.secondary), label)
                XCTAssertEqual(style.selection, Color(blancHex: p.selected), label)
                XCTAssertEqual(style.controlFill, Color(blancHex: p.toggleOn), label)
                XCTAssertEqual(style.accent, Color(blancHex: p.accent), label)
                XCTAssertEqual(style.onAccent, Color(blancHex: p.onAccent), label)
            }
        }
    }

    func testGlassAccentMixesAccentWithInkInLightOnly() {
        let light = BlancTokens.palette(.champagne, .light)
        // #825E16 and #231C11, averaged per channel.
        XCTAssertEqual(BrowserStyle.glassAccentHex(light, plane: .light), "#533D14")
        let dark = BlancTokens.palette(.champagne, .dark)
        XCTAssertEqual(BrowserStyle.glassAccentHex(dark, plane: .dark), dark.accent)
        XCTAssertEqual(BrowserStyle.glassAccentHex(dark, plane: .privateBrowsing), dark.accent)
    }
}
