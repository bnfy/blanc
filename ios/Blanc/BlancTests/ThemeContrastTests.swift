import XCTest
@testable import Blanc

/// WCAG 2.x contrast of the theme palettes, on the same hex values the app draws.
final class ThemeContrastTests: XCTestCase {
    private func luminance(_ hex: String) -> Double {
        let v = Int(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0
        func lin(_ c: Int) -> Double {
            let s = Double(c) / 255
            return s <= 0.04045 ? s / 12.92 : pow((s + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * lin((v >> 16) & 0xFF) + 0.7152 * lin((v >> 8) & 0xFF) + 0.0722 * lin(v & 0xFF)
    }

    private func ratio(_ a: String, _ b: String) -> Double {
        let (x, y) = (luminance(a), luminance(b))
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    private func check(_ fg: String, _ bg: String, _ minimum: Double, _ label: String) {
        let r = ratio(fg, bg)
        XCTAssertGreaterThanOrEqual(r, minimum, "\(label): \(fg) on \(bg) is \(String(format: "%.2f", r)), needs \(minimum)")
    }

    func testEveryThemeAndPlaneReadsClearly() {
        for theme in BlancVisualTheme.allCases {
            for plane in BlancTheme.allCases {
                let p = BlancTokens.palette(theme, plane)
                let id = "\(theme.rawValue)/\(plane.rawValue)"
                check(p.ink, p.paper, 4.5, "\(id) ink on paper")
                check(p.ink, p.surface, 4.5, "\(id) ink on surface")
                check(p.ink, p.canvas, 4.5, "\(id) ink on canvas")
                check(p.onAccent, p.accent, 4.5, "\(id) onAccent on accent")
                check(p.toggleOn, p.surface, 3.0, "\(id) toggleOn on surface")
                check(BrowserStyle.glassAccentHex(p, plane: plane), "#808080", 3.0, "\(id) glassAccent on mid-gray")
            }
        }
    }
}
