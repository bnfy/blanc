import SwiftUI
import CoreText

/// The Blanc 2.0 palette the person chose, read by every view that draws chrome.
/// `WindowRoot` sets it from `SettingsStore.visualTheme`.
extension EnvironmentValues {
    @Entry var blancVisualTheme: BlancVisualTheme = .champagne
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

    static func font(_ size: CGFloat, semibold: Bool = false,
                     relativeTo style: Font.TextStyle = .body) -> Font {
        _ = registeredFonts
        return .custom("BlancInstrumentSans-\(semibold ? "SemiBold" : "Regular")",
                       size: size, relativeTo: style)
    }

    /// Allo Variable's PostScript name (name ID 6 of `AlloVariable.ttf`). Registered
    /// with the other fonts, so `UIFont(name:)` and `.custom` find it.
    static let alloPostScriptName = "AlloVariable-Regular"

    private static let registeredFonts: Void = {
        if let url = Bundle.main.url(forResource: "AlloVariable", withExtension: "ttf", subdirectory: "Fonts")
            ?? Bundle.main.url(forResource: "AlloVariable", withExtension: "ttf") {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
        for weight in ["Regular", "SemiBold"] {
            // Xcode's synchronized resource group copies these to the bundle root.
            if let url = Bundle.main.url(forResource: "InstrumentSans-\(weight)", withExtension: "ttf") {
                CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
            }
        }
    }()
}
