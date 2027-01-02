import SwiftUI
import CoreText

/// The Blanc 2.0 palette the person chose, read by every view that draws chrome.
/// `WindowRoot` sets it from `SettingsStore.visualTheme`.
extension EnvironmentValues {
    @Entry var blancVisualTheme: BlancVisualTheme = .defaultTheme
}

/// The native switch in `BrowserStyle.controlFill`, for a sheet whose `.tint` is
/// the text color. Set once on the sheet; pushed pages inherit it.
struct BrowserSwitchStyle: ToggleStyle {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme

    func makeBody(configuration: Configuration) -> some View {
        Toggle(configuration).toggleStyle(.switch)
            .tint(BrowserStyle(scheme: scheme, visualTheme: visualTheme).controlFill)
    }
}

/// A sheet of Blanc's own (a Space, a group's name, sharing, pairing) drawn as
/// Settings is: Allo in the theme's ink, its buttons and checkmarks in ink rather
/// than the system's blue, its form on the theme's canvas. Forms inside it should
/// be `SettingsForm`, so their rows sit on `surface`.
struct BlancSheetStyle: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var visualTheme

    func body(content: Content) -> some View {
        let style = BrowserStyle(scheme: scheme, visualTheme: visualTheme)
        content
            .blancFont(17)
            .tracking(0.17)
            .foregroundStyle(style.text)
            .tint(BrowserStyle.adaptiveText(visualTheme))
            .toggleStyle(BrowserSwitchStyle())
            .scrollContentBackground(.hidden)
            .background(style.background)
            .presentationBackground(style.background)
    }
}

extension View {
    func blancSheetStyle() -> some View { modifier(BlancSheetStyle()) }
}

/// Native chrome draws the chosen theme's palette (`BlancTokens.palette`). A
/// private tab is always the theme's private plane, whatever the app scheme.
struct BrowserStyle {
    /// `.dark` for a private tab, so every `scheme == .dark` check follows it.
    let scheme: ColorScheme
    let visualTheme: BlancVisualTheme
    let isPrivate: Bool
    let palette: BlancPalette
    private let plane: BlancTheme

    init(scheme: ColorScheme, visualTheme: BlancVisualTheme, isPrivate: Bool = false) {
        self.scheme = isPrivate ? .dark : scheme
        self.visualTheme = visualTheme
        self.isPrivate = isPrivate
        plane = isPrivate ? .privateBrowsing : (scheme == .dark ? .dark : .light)
        palette = BlancTokens.palette(visualTheme, plane)
    }

    var background: Color { hex(palette.canvas) }
    var surface: Color { hex(palette.surface) }
    var raised: Color { hex(palette.paper) }
    var border: Color { hex(palette.separator) }
    var text: Color { hex(palette.ink) }
    var secondary: Color { hex(palette.secondary) }
    var selection: Color { hex(palette.selected) }
    /// The filled part of a switch or slider. Their knobs are always white, so
    /// `text` can't fill them.
    var controlFill: Color { hex(palette.toggleOn) }
    var accent: Color { hex(palette.accent) }
    var onAccent: Color { hex(palette.onAccent) }
    /// An error line: the design system's danger red for this plane, in place of
    /// the system's `.red`, so every sheet's errors are the same red.
    var error: Color { hex(BlancTokens.danger(plane)) }
    /// The accent for glass, where it sits over any page: the desktop's glass
    /// accent, half accent and half ink in Light; the accent itself otherwise.
    var glassAccent: Color { hex(Self.glassAccentHex(palette, plane: plane)) }

    /// `#rrggbb` of the glass accent, mixed in sRGB. The tests read this same value.
    static func glassAccentHex(_ palette: BlancPalette, plane: BlancTheme) -> String {
        guard plane == .light else { return palette.accent }
        func rgb(_ hex: String) -> [Int] {
            let v = Int(hex.trimmingCharacters(in: CharacterSet(charactersIn: "#")), radix: 16) ?? 0
            return [(v >> 16) & 0xFF, (v >> 8) & 0xFF, v & 0xFF]
        }
        let mixed = zip(rgb(palette.accent), rgb(palette.ink)).map { Int((Double($0 + $1) / 2).rounded()) }
        return String(format: "#%02X%02X%02X", mixed[0], mixed[1], mixed[2])
    }

    /// `text` that resolves itself. A menu picker keeps the tint it was first
    /// drawn with, so a fixed color goes unreadable when the theme changes.
    static func adaptiveText(_ visualTheme: BlancVisualTheme) -> Color {
        Color(uiColor: UIColor { traits in
            UIColor(BrowserStyle(scheme: traits.userInterfaceStyle == .dark ? .dark : .light,
                                 visualTheme: visualTheme).text)
        })
    }

    private func hex(_ value: String) -> Color { Color(blancHex: value) ?? .gray }

    /// SwiftUI passes the environment's size here. UIKit passes its own traits.
    static func uiFont(_ size: CGFloat, role: BlancTextRole = .body,
                       relativeTo style: UIFont.TextStyle = .body, traits: UITraitCollection) -> UIFont {
        _ = registeredFonts
        let scaled = UIFontMetrics(forTextStyle: style).scaledValue(for: size, compatibleWith: traits)
        let ct = AlloFont.make(size: scaled, weight: role.weight, rond: role == .display ? 10 : 50,
                               features: role.features)
        return UIFont(descriptor: UIFontDescriptor(fontAttributes: CTFontDescriptorCopyAttributes(CTFontCopyFontDescriptor(ct)) as? [UIFontDescriptor.AttributeName: Any] ?? [:]), size: scaled)
    }

    /// Allo Variable's PostScript name (name ID 6 of `AlloVariable.ttf`). Registered
    /// with the other fonts, so `UIFont(name:)` and `.custom` find it.
    static let alloPostScriptName = "AlloVariable-Regular"

    private static let registeredFonts: Void = {
        if let url = Bundle.main.url(forResource: "AlloVariable", withExtension: "ttf", subdirectory: "Fonts")
            ?? Bundle.main.url(forResource: "AlloVariable", withExtension: "ttf") {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
    }()
}

/// Desktop typography.css roles at the caller's existing mobile text size.
nonisolated enum BlancTextRole {
    case body, label, action, section, display, count, code

    var weight: Double {
        switch self {
        case .body: 400
        case .label, .count, .code: 500
        case .action: 600
        case .section: 700
        case .display: 900
        }
    }

    var features: [(String, Int)] {
        switch self {
        case .display, .section: [("ss01", 1), ("ss05", 1)]
        case .count: [("tnum", 1)]
        case .code: [("tnum", 1), ("zero", 1)]
        default: []
        }
    }
}

/// Allo Variable's axes and the one place a descriptor for it is built, shared by
/// the native clock and the interface fonts.
enum AlloFont {
    static let wght = 0x77676874  // 'wght'
    static let rond = 0x524F4E44  // 'ROND'
    static let opsz = 0x6F70737A  // 'opsz'

    /// Variation and feature attributes. Optical size follows the point size within
    /// the font's 9 to 32 range, as CSS optical sizing does.
    static func attributes(size: Double, weight: Double, rond: Double = 50,
                           features: [(String, Int)]) -> [CFString: Any] {
        let axes: [NSNumber: NSNumber] = [
            NSNumber(value: wght): NSNumber(value: weight),
            NSNumber(value: Self.rond): NSNumber(value: rond),
            NSNumber(value: opsz): NSNumber(value: min(32, max(9, size))),
        ]
        let settings = features.map { [kCTFontOpenTypeFeatureTag: $0.0, kCTFontOpenTypeFeatureValue: $0.1] as [CFString: Any] }
        return [kCTFontVariationAttribute: axes, kCTFontFeatureSettingsAttribute: settings]
    }

    /// Ligatures off for interface text, which `features` can add to.
    static func make(size: CGFloat, weight: Double, rond: Double,
                     features: [(String, Int)]) -> CTFont {
        let base = CTFontDescriptorCreateWithNameAndSize(BrowserStyle.alloPostScriptName as CFString, size)
        let attrs = attributes(size: Double(size), weight: weight, rond: rond,
                               features: [("clig", 0), ("calt", 0)] + features)
        return CTFontCreateWithFontDescriptor(CTFontDescriptorCreateCopyWithAttributes(base, attrs as CFDictionary), size, nil)
    }
}

extension Font.TextStyle {
    var uiTextStyle: UIFont.TextStyle {
        switch self {
        case .largeTitle: .largeTitle
        case .title: .title1
        case .title2: .title2
        case .title3: .title3
        case .headline: .headline
        case .subheadline: .subheadline
        case .callout: .callout
        case .footnote: .footnote
        case .caption: .caption1
        case .caption2: .caption2
        default: .body
        }
    }
}

extension DynamicTypeSize {
    var contentSizeCategory: UIContentSizeCategory {
        switch self {
        case .xSmall: .extraSmall
        case .small: .small
        case .medium: .medium
        case .large: .large
        case .xLarge: .extraLarge
        case .xxLarge: .extraExtraLarge
        case .xxxLarge: .extraExtraExtraLarge
        case .accessibility1: .accessibilityMedium
        case .accessibility2: .accessibilityLarge
        case .accessibility3: .accessibilityExtraLarge
        case .accessibility4: .accessibilityExtraExtraLarge
        case .accessibility5: .accessibilityExtraExtraExtraLarge
        @unknown default: .large
        }
    }
}

/// Sets Allo from the environment's `dynamicTypeSize`, so live size changes and
/// `.dynamicTypeSize(...)` caps on an ancestor apply, as `.custom(relativeTo:)` did.
struct BlancFontModifier: ViewModifier {
    @Environment(\.dynamicTypeSize) private var typeSize
    let size: CGFloat
    var role: BlancTextRole = .body
    var style: Font.TextStyle = .body
    /// Test hook: receives the font that was resolved.
    var onResolve: ((UIFont) -> Void)?

    @ViewBuilder func body(content: Content) -> some View {
        let font = BrowserStyle.uiFont(size, role: role,
                                       relativeTo: style.uiTextStyle,
                                       traits: UITraitCollection(preferredContentSizeCategory: typeSize.contentSizeCategory))
        let _ = onResolve?(font)
        if role == .code {
            content.font(Font(font)).tracking(font.pointSize * 0.04)
        } else {
            content.font(Font(font))
        }
    }
}

extension BrowserStyle {
    /// For a `Text` that must stay `Text` (concatenation): the caller reads
    /// `@Environment(\.dynamicTypeSize)` and passes it in.
    static func font(_ size: CGFloat, semibold: Bool = false, relativeTo style: Font.TextStyle = .body,
                     typeSize: DynamicTypeSize) -> Font {
        Font(uiFont(size, role: semibold ? .action : .body, relativeTo: style.uiTextStyle,
                    traits: UITraitCollection(preferredContentSizeCategory: typeSize.contentSizeCategory)))
    }
}

extension View {
    func blancFont(_ size: CGFloat, semibold: Bool = false, relativeTo style: Font.TextStyle = .body) -> some View {
        blancFont(size, role: semibold ? .action : .body, relativeTo: style)
    }

    func blancFont(_ size: CGFloat, role: BlancTextRole, relativeTo style: Font.TextStyle = .body) -> some View {
        modifier(BlancFontModifier(size: size, role: role, style: style))
    }

    func blancDisplay(_ size: CGFloat, relativeTo style: Font.TextStyle = .title) -> some View {
        blancFont(size, role: .display, relativeTo: style)
    }
}
