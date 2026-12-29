import XCTest
import SwiftUI
@testable import Blanc

/// The app draws the forks' Hairline icons in place of SF Symbols.
final class HairlineIconsTests: XCTestCase {
    func testEveryMappedSymbolIsInTheCatalog() {
        XCTAssertFalse(HairlineIcons.bySystemName.isEmpty)
        for (name, asset) in HairlineIcons.bySystemName {
            XCTAssertNotNil(UIImage(named: asset), "\(name) → \(asset)")
        }
    }

    func testAMappedNameDrawsTheHairlineIconAsATemplate() throws {
        let image = try XCTUnwrap(UIImage.icon("arrow.clockwise"))
        XCTAssertEqual(image.renderingMode, .alwaysTemplate)
        XCTAssertTrue(image.isSymbolImage)
        XCTAssertNotEqual(image.pngData(), UIImage(systemName: "arrow.clockwise")?.pngData())
    }

    func testStopIsTheForksCircleStop() {
        XCTAssertEqual(HairlineIcons.bySystemName["stop.circle"], "hairline.circle-stop")
    }

    func testANameTheTableLacksDrawsApplesSymbol() {
        XCTAssertNil(HairlineIcons.bySystemName["airplane.circle"])
        XCTAssertNotNil(UIImage.icon("airplane.circle"))
    }
}
