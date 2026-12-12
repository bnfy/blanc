import XCTest
import SwiftUI
@testable import Blanc

/// Space colours and symbols follow desktop's `space-identity.js`.
final class SpaceIdentityTests: XCTestCase {
    func testPaintMatchesDesktop() throws {
        for vector in try SyncVectors.section("spaceInk") {
            let input = vector["input"]
            let paint = SpaceIdentity.paint(input?["hex"]?.text ?? "", theme: input?["theme"]?.text ?? "")
            if case .null? = vector["expected"] { XCTAssertNil(paint, vector["name"]?.text ?? ""); continue }
            XCTAssertEqual(paint, SpaceIdentity.Paint(fill: vector["expected"]?["fill"]?.text ?? "",
                                                      on: vector["expected"]?["on"]?.text ?? "",
                                                      edge: vector["expected"]?["edge"]?.boolean ?? false),
                           vector["name"]?.text ?? "")
        }
    }

    func testDefaultsMatchDesktop() throws {
        for vector in try SyncVectors.section("spaceDefaults") {
            let existing = (vector["input"]?["existing"]?.array ?? []).map { ($0["color"]?.text ?? "", $0["symbol"]?.text ?? "") }
            let picked = SpaceIdentity.defaults(existing: existing)
            XCTAssertEqual(picked.color, vector["expected"]?["color"]?.text)
            XCTAssertEqual(picked.symbol, vector["expected"]?["symbol"]?.text)
        }
    }

    func testEverySymbolHasTheForksHairlineDrawing() {
        XCTAssertEqual(SpaceIdentity.presets.count, 8)
        XCTAssertEqual(SpaceIdentity.symbolIds.count, 16)
        XCTAssertEqual(Set(HairlineIcons.bySpaceSymbol.keys), Set(SpaceIdentity.symbolIds))
        for id in SpaceIdentity.symbolIds {
            XCTAssertTrue(SpaceIdentity.isSymbol(id), id)
            XCTAssertNotNil(UIImage(named: HairlineIcons.bySpaceSymbol[id] ?? ""), id)
        }
        XCTAssertFalse(SpaceIdentity.isSymbol("planet"))
        XCTAssertNotNil(UIImage(named: HairlineIcons.spacesGlyph))
    }
}
