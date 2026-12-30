import Combine
import SwiftUI
import UIKit

/// iOS icons in picker order. AppIcon.icon holds the primary Sunrise 2 mark. The
/// alternates use their Icon Composer package names.
enum AppIconChoice: String, CaseIterable, Identifiable {
    case blancTwo = "blanc-2"
    case sunrise
    case sunriseDark = "sunrise-dark"

    var id: String { rawValue }

    /// The name `setAlternateIconName` takes; nil for the primary icon.
    var alternateIconName: String? {
        switch self {
        case .blancTwo: return nil
        case .sunrise: return "Sunrise"
        case .sunriseDark: return "SunriseDark"
        }
    }

    /// The two alternate icons share their names with the desktop catalog.
    var label: String {
        switch self {
        case .blancTwo: return "Sunrise 2"
        default: return BlancAppIcon(rawValue: rawValue)?.label ?? rawValue
        }
    }

    /// Icon Composer's own render of the icon (npm run ios:icon-previews).
    var previewImageName: String { "AppIconPreview-\(alternateIconName ?? "AppIcon")" }

    /// iOS reports nil for the primary icon. An unknown name falls back to it.
    static func current(alternateIconName name: String?) -> AppIconChoice {
        allCases.first { $0.alternateIconName == name } ?? .blancTwo
    }
}

/// UIApplication's alternate-icon API, so tests can stand in for iOS.
@MainActor protocol AlternateIconSwitching: AnyObject {
    var alternateIconName: String? { get }
    func setAlternateIconName(_ name: String?) async throws
}

extension UIApplication: AlternateIconSwitching {}

/// The current icon, read back from iOS, which stores the choice itself.
@MainActor final class AppIconModel: ObservableObject {
    @Published private(set) var current: AppIconChoice
    private let switcher: AlternateIconSwitching

    init(switcher: AlternateIconSwitching = UIApplication.shared) {
        self.switcher = switcher
        current = AppIconChoice.current(alternateIconName: switcher.alternateIconName)
    }

    func refresh() { current = AppIconChoice.current(alternateIconName: switcher.alternateIconName) }

    /// iOS confirms a change with its own alert. On failure nothing changes.
    func choose(_ choice: AppIconChoice) async {
        // Compared by name, not by choice: a name from an earlier build shows
        // as the primary, and choosing the primary must still clear it.
        guard switcher.alternateIconName != choice.alternateIconName else { return refresh() }
        do {
            try await switcher.setAlternateIconName(choice.alternateIconName)
            current = choice
        } catch {
            refresh()
        }
    }
}
