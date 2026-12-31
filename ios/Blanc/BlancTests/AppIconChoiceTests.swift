import XCTest
import UIKit
@testable import Blanc

final class AppIconChoiceTests: XCTestCase {
    func testCatalogOrderMatchesBrandBuild() {
        XCTAssertEqual(AppIconChoice.allCases.map(\.rawValue),
                       ["blanc-2", "sunrise"])
    }

    func testBlancTwoIsPrimary() {
        XCTAssertNil(AppIconChoice.blancTwo.alternateIconName)
        XCTAssertEqual(AppIconChoice.blancTwo.label, "Sunrise 2")
        XCTAssertEqual(AppIconChoice.sunrise.alternateIconName, "Sunrise")
        XCTAssertEqual(AppIconChoice.sunrise.label, "Sunrise")
        XCTAssertEqual(AppIconChoice.current(alternateIconName: nil), .blancTwo)
    }

    func testAlternateNamesRoundTrip() {
        for choice in AppIconChoice.allCases where choice != .blancTwo {
            XCTAssertNotNil(choice.alternateIconName, choice.rawValue)
            XCTAssertEqual(AppIconChoice.current(alternateIconName: choice.alternateIconName), choice)
            XCTAssertEqual(choice.label, BlancAppIcon(rawValue: choice.rawValue)?.label)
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
        await model.choose(.sunrise)
        XCTAssertEqual(switcher.requested, ["Sunrise"])
        XCTAssertEqual(model.current, .sunrise)
    }

    func testChoosePrimaryClearsName() async {
        let switcher = FakeIconSwitcher()
        switcher.alternateIconName = "Sunrise"
        let model = AppIconModel(switcher: switcher)
        XCTAssertEqual(model.current, .sunrise)
        await model.choose(.blancTwo)
        XCTAssertEqual(switcher.requested, [nil])
        XCTAssertEqual(model.current, .blancTwo)
    }

    func testFailedSwitchKeepsCurrent() async {
        let switcher = FakeIconSwitcher()
        switcher.alternateIconName = "Sunrise"
        switcher.failure = CocoaError(.userCancelled)
        let model = AppIconModel(switcher: switcher)
        await model.choose(.blancTwo)
        XCTAssertEqual(model.current, .sunrise)
    }

    func testSunriseDarkMovesToSunriseAndNothingElseMoves() async {
        for (name, requested) in [("SunriseDark", ["Sunrise"]), ("Sunrise", []), ("SunriseGold", []), (nil, [])] as [(String?, [String?])] {
            let switcher = FakeIconSwitcher()
            switcher.alternateIconName = name
            await AppIconModel.replaceSunriseDark(switcher: switcher)
            XCTAssertEqual(switcher.requested, requested, name ?? "primary")
        }
    }

    func testChoosingPrimaryClearsAStaleName() async {
        for name in ["SunriseAmber", "SunriseAmberGlass", "SunriseSpectrum", "SunriseGold",
                     "SunriseBronze", "SunriseDawn", "RetiredIcon"] {
            let switcher = FakeIconSwitcher()
            switcher.alternateIconName = name
            let model = AppIconModel(switcher: switcher)
            XCTAssertEqual(model.current, .blancTwo)
            XCTAssertTrue(switcher.requested.isEmpty)
            await model.choose(.blancTwo)
            XCTAssertEqual(switcher.requested, [nil])
            XCTAssertNil(switcher.alternateIconName)
        }
    }

    func testRefreshReadsTheSystem() {
        let switcher = FakeIconSwitcher()
        let model = AppIconModel(switcher: switcher)
        switcher.alternateIconName = "Sunrise"
        model.refresh()
        XCTAssertEqual(model.current, .sunrise)
    }
}
