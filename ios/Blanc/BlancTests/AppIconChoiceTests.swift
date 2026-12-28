import XCTest
import UIKit
@testable import Blanc

final class AppIconChoiceTests: XCTestCase {
    func testCatalogOrderMatchesBrandBuild() {
        XCTAssertEqual(AppIconChoice.allCases.map(\.rawValue),
                       ["blanc-2", "sunrise", "sunrise-amber-glass", "sunrise-bronze", "sunrise-gold", "sunrise-dawn", "sunrise-dark",
                        "sunrise-spectrum", "sunrise-amber"])
    }

    func testBlancTwoIsPrimary() {
        XCTAssertNil(AppIconChoice.blancTwo.alternateIconName)
        XCTAssertEqual(AppIconChoice.blancTwo.label, "Sunrise 2")
        XCTAssertEqual(AppIconChoice.sunrise.alternateIconName, "Sunrise")
        XCTAssertEqual(AppIconChoice.sunrise.label, "Sunrise")
        XCTAssertEqual(AppIconChoice.sunriseAmberGlass.alternateIconName, "SunriseAmberGlass")
        XCTAssertEqual(AppIconChoice.current(alternateIconName: nil), .blancTwo)
        XCTAssertEqual(AppIconChoice.sunriseAmberGlass.label, "Sunrise Amber Glass")
        XCTAssertEqual(AppIconChoice.sunriseGold.alternateIconName, "SunriseGold")
        XCTAssertEqual(AppIconChoice.sunriseBronze.alternateIconName, "SunriseBronze")
        XCTAssertEqual(AppIconChoice.sunriseBronze.label, "Sunrise Bronze")
        XCTAssertEqual(AppIconChoice.sunriseDawn.label, "Sunrise Dawn")
    }

    func testAlternateNamesRoundTrip() {
        for choice in AppIconChoice.allCases where choice != .blancTwo {
            XCTAssertNotNil(choice.alternateIconName, choice.rawValue)
            XCTAssertEqual(AppIconChoice.current(alternateIconName: choice.alternateIconName), choice)
            if ![.sunriseAmberGlass, .sunriseDawn, .sunriseBronze].contains(choice) {
                XCTAssertEqual(choice.label, BlancAppIcon(rawValue: choice.rawValue)?.label)
            }
        }
    }

    func testUnknownNameFallsBackToPrimary() {
        XCTAssertEqual(AppIconChoice.current(alternateIconName: "Ember"), .blancTwo)
        // The original named alternate remains a valid choice.
        XCTAssertEqual(AppIconChoice.current(alternateIconName: "Sunrise"), .sunrise)
    }

    /// iOS refuses an icon the built app doesn't carry, so a package missing
    /// from the build would leave a dead row in the picker.
    func testEveryAlternateIconIsInTheBuiltApp() throws {
        let icons = try XCTUnwrap(Bundle.main.infoDictionary?["CFBundleIcons"] as? [String: Any])
        let built = try XCTUnwrap(icons["CFBundleAlternateIcons"] as? [String: Any])
        XCTAssertEqual(Set(built.keys), Set(AppIconChoice.allCases.compactMap(\.alternateIconName)))
    }

    func testPreviewsAreBundled() {
        for choice in AppIconChoice.allCases {
            XCTAssertNotNil(UIImage(named: choice.previewImageName), choice.previewImageName)
        }
    }
}

@MainActor private final class FakeIconSwitcher: AlternateIconSwitching {
    var alternateIconName: String?
    var failure: Error?
    private(set) var requested: [String?] = []
    func setAlternateIconName(_ name: String?) async throws {
        requested.append(name)
        if let failure { throw failure }
        alternateIconName = name
    }
}

@MainActor final class AppIconModelTests: XCTestCase {
    func testChooseSwitches() async {
        let switcher = FakeIconSwitcher()
        let model = AppIconModel(switcher: switcher)
        XCTAssertEqual(model.current, .blancTwo)
        await model.choose(.sunriseDawn)
        XCTAssertEqual(switcher.requested, ["SunriseDawn"])
        XCTAssertEqual(model.current, .sunriseDawn)
    }

    func testChoosePrimaryClearsName() async {
        let switcher = FakeIconSwitcher()
        switcher.alternateIconName = "SunriseAmber"
        let model = AppIconModel(switcher: switcher)
        XCTAssertEqual(model.current, .sunriseAmber)
        await model.choose(.blancTwo)
        XCTAssertEqual(switcher.requested, [nil])
        XCTAssertEqual(model.current, .blancTwo)
    }

    func testFailedSwitchKeepsCurrent() async {
        let switcher = FakeIconSwitcher()
        switcher.alternateIconName = "SunriseGold"
        switcher.failure = CocoaError(.userCancelled)
        let model = AppIconModel(switcher: switcher)
        await model.choose(.sunriseSpectrum)
        XCTAssertEqual(model.current, .sunriseGold)
    }

    func testChoosingPrimaryClearsAStaleName() async {
        let switcher = FakeIconSwitcher()
        switcher.alternateIconName = "RetiredIcon"
        let model = AppIconModel(switcher: switcher)
        XCTAssertEqual(model.current, .blancTwo)
        await model.choose(.blancTwo)
        XCTAssertEqual(switcher.requested, [nil])
        XCTAssertNil(switcher.alternateIconName)
    }

    func testRefreshReadsTheSystem() {
        let switcher = FakeIconSwitcher()
        let model = AppIconModel(switcher: switcher)
        switcher.alternateIconName = "SunriseDark"
        model.refresh()
        XCTAssertEqual(model.current, .sunriseDark)
    }
}
