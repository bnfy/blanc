import SwiftUI

/// A Space's colour and symbol, as desktop's `src/renderer/space-identity.js`
/// defines them. The presets and symbol ids are generated from that file
/// (`SpaceIdentity.generated.swift`); this file holds the rules. Each symbol
/// draws as the forks' Hairline icon for its id (`Image(spaceSymbol:)`).
enum SpaceIdentity {
    struct Paint: Equatable {
        /// The stored colour, never adjusted.
        let fill: String
        /// The symbol and name on it: `#ffffff` or `#000000`, whichever reads.
        let on: String
        /// Whether the fill needs a hairline edge against a surface it sits on.
        let edge: Bool
    }

    static let minContrast = 4.5
    static let edgeContrast = 3.0

    /// `#rrggbb` in lower case from `#RRGGBB`, `rrggbb` or padded input; else nil.
    static func normalizeHex(_ value: String) -> String? {
        let trimmed = SyncCrypto.trim(value).lowercased()
        let hex = trimmed.hasPrefix("#") ? trimmed : "#" + trimmed
        guard hex.count == 7, hex.dropFirst().allSatisfy({ "0123456789abcdef".contains($0) }) else { return nil }
        return hex
    }

    static func isSymbol(_ value: String) -> Bool { symbolIds.contains(value) }

    private static func channels(_ hex: String) -> [Double] {
        [1, 3, 5].map { i in
            let start = hex.index(hex.startIndex, offsetBy: i)
            return Double(Int(hex[start..<hex.index(start, offsetBy: 2)], radix: 16)!) / 255
        }
    }

    private static func luminance(_ hex: String) -> Double {
        let linear = channels(hex).map { $0 <= 0.04045 ? $0 / 12.92 : pow(($0 + 0.055) / 1.055, 2.4) }
        return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
    }

    static func contrast(_ a: String, _ b: String) -> Double {
        let x = luminance(a), y = luminance(b)
        return (max(x, y) + 0.05) / (min(x, y) + 0.05)
    }

    /// How a stored colour is drawn on a theme (`light`, `dark` or `private`).
    static func paint(_ hex: String, theme: String = "light") -> Paint? {
        guard let fill = normalizeHex(hex), let backgrounds = surfaces[theme] else { return nil }
        let on = contrast(fill, "#ffffff") >= contrast(fill, "#000000") ? "#ffffff" : "#000000"
        return Paint(fill: fill, on: on, edge: backgrounds.contains { contrast(fill, $0) < edgeContrast })
    }

    /// The first preset colour and symbol not yet used, cycling once all are.
    static func defaults(existing: [(color: String, symbol: String)]) -> (color: String, symbol: String) {
        let usedColors = Set(existing.compactMap { normalizeHex($0.color) })
        let usedSymbols = Set(existing.map(\.symbol).filter(isSymbol))
        let color = presets.first { !usedColors.contains($0.hex) }?.hex ?? presets[existing.count % presets.count].hex
        let symbol = symbolIds.first { !usedSymbols.contains($0) } ?? symbolIds[existing.count % symbolIds.count]
        return (color, symbol)
    }
}
