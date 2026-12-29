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

    // MARK: Allo

    private func axes(_ font: UIFont) -> [Int: Double] {
        let raw = font.fontDescriptor.fontAttributes[UIFontDescriptor.AttributeName(rawValue: kCTFontVariationAttribute as String)]
        return (raw as? [NSNumber: NSNumber] ?? [:]).reduce(into: [:]) { $0[$1.key.intValue] = $1.value.doubleValue }
    }

    private func features(_ font: UIFont) -> [String: Int] {
        let raw = font.fontDescriptor.fontAttributes[UIFontDescriptor.AttributeName(rawValue: kCTFontFeatureSettingsAttribute as String)]
        return (raw as? [[CFString: Any]] ?? []).reduce(into: [:]) {
            if let tag = $1[kCTFontOpenTypeFeatureTag] as? String, let v = $1[kCTFontOpenTypeFeatureValue] as? Int { $0[tag] = v }
        }
    }

    func testUIFontIsAllo() {
        let large = UITraitCollection(preferredContentSizeCategory: .large)
        let regular = BrowserStyle.uiFont(17, traits: large)
        XCTAssertEqual(regular.familyName, "Allo Variable")
        XCTAssertEqual(axes(regular)[AlloFont.wght], 400)
        XCTAssertEqual(axes(regular)[AlloFont.rond], 50)
        XCTAssertEqual(features(regular)["clig"], 0)
        XCTAssertEqual(features(regular)["calt"], 0)
        XCTAssertNil(features(regular)["tnum"])
        XCTAssertEqual(axes(BrowserStyle.uiFont(17, role: .action, traits: large))[AlloFont.wght], 600)
        let display = BrowserStyle.uiFont(28, role: .display, traits: large)
        XCTAssertEqual(axes(display)[AlloFont.wght], 900)
        XCTAssertEqual(axes(display)[AlloFont.rond], 10)
        XCTAssertEqual(features(BrowserStyle.uiFont(17, role: .count, traits: large))["tnum"], 1)
    }

    func testAlloRolesKeepMobileSizesAndSpecialFeaturesSeparate() {
        let large = UITraitCollection(preferredContentSizeCategory: .large)
        let roles: [(BlancTextRole, CGFloat, Double)] = [
            (.display, 26, 900), (.section, 18, 700), (.action, 16, 600),
            (.label, 17, 500), (.body, 15, 400), (.count, 12, 500), (.code, 32, 500)
        ]
        for (role, size, weight) in roles {
            let font = BrowserStyle.uiFont(size, role: role, traits: large)
            XCTAssertEqual(font.familyName, "Allo Variable")
            XCTAssertEqual(font.pointSize, size, accuracy: 0.01)
            XCTAssertEqual(axes(font)[AlloFont.wght], weight)
            XCTAssertEqual(axes(font)[AlloFont.rond], role == .display ? 10 : 50)
            let tags = features(font)
            XCTAssertEqual(tags["clig"], 0)
            XCTAssertEqual(tags["calt"], 0)
            XCTAssertEqual(tags["ss01"], role == .display || role == .section ? 1 : nil)
            XCTAssertEqual(tags["ss05"], tags["ss01"])
            XCTAssertEqual(tags["tnum"], role == .code || role == .count ? 1 : nil)
            XCTAssertEqual(tags["zero"], role == .code ? 1 : nil)
        }
    }

    func testTabCountDigitsStayAlignedWhenTheNumberChanges() {
        for category in [UIContentSizeCategory.large, .accessibilityLarge] {
            let traits = UITraitCollection(preferredContentSizeCategory: category)
            let font = BrowserStyle.uiFont(12, role: .count, relativeTo: .caption1, traits: traits)
            func width(_ count: String) -> CGFloat {
                (count as NSString).size(withAttributes: [.font: font]).width
            }
            XCTAssertEqual(width("11"), width("88"), accuracy: 0.01)
            XCTAssertGreaterThan(width("10"), width("9"))
        }
    }

    func testOpticalSizeFollowsThePointSize() {
        let large = UITraitCollection(preferredContentSizeCategory: .large)
        XCTAssertEqual(axes(BrowserStyle.uiFont(12, traits: large))[AlloFont.opsz], 12)
        XCTAssertEqual(axes(BrowserStyle.uiFont(60, role: .display, traits: large))[AlloFont.opsz], 32)
    }

    func testUIFontScalesWithDynamicType() {
        let large = BrowserStyle.uiFont(17, traits: UITraitCollection(preferredContentSizeCategory: .large))
        let big = BrowserStyle.uiFont(17, traits: UITraitCollection(preferredContentSizeCategory: .accessibilityLarge))
        XCTAssertGreaterThan(big.pointSize, large.pointSize)
    }

    func testDynamicTypeSizeMapsToContentSizeCategory() {
        XCTAssertEqual(DynamicTypeSize.large.contentSizeCategory, .large)
        XCTAssertEqual(DynamicTypeSize.xxxLarge.contentSizeCategory, .extraExtraExtraLarge)
        XCTAssertEqual(DynamicTypeSize.accessibility1.contentSizeCategory, .accessibilityMedium)
        XCTAssertEqual(DynamicTypeSize.accessibility5.contentSizeCategory, .accessibilityExtraExtraExtraLarge)
    }

    /// The point size the modifier resolves when hosted under an environment size and
    /// an optional `.dynamicTypeSize` cap.
    @MainActor private func resolvedSize(_ env: DynamicTypeSize, cap: PartialRangeThrough<DynamicTypeSize>? = nil) -> CGFloat {
        var resolved: CGFloat = 0
        let probe = Color.clear.modifier(BlancFontModifier(size: 17) { resolved = $0.pointSize })
        let host: UIHostingController<AnyView>
        if let cap {
            host = UIHostingController(rootView: AnyView(probe.dynamicTypeSize(cap).environment(\.dynamicTypeSize, env)))
        } else {
            host = UIHostingController(rootView: AnyView(probe.environment(\.dynamicTypeSize, env)))
        }
        let window = UIWindow(frame: CGRect(x: 0, y: 0, width: 300, height: 300))
        window.rootViewController = host
        window.makeKeyAndVisible()
        host.view.layoutIfNeeded()
        return resolved
    }

    @MainActor func testModifierFollowsTheEnvironmentAndItsCap() {
        let large = resolvedSize(.large)
        let big = resolvedSize(.accessibility1)
        XCTAssertGreaterThan(big, large)
        let capped = resolvedSize(.accessibility1, cap: ...DynamicTypeSize.xxxLarge)
        XCTAssertEqual(capped, resolvedSize(.xxxLarge))
        XCTAssertLessThan(capped, big)
    }
}
