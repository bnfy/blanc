import XCTest

/// The Sunrise menu's blocking row is worded by its state, like Save to Favorites. No row carries a
/// checkmark, because a checkmark on one row makes UIKit indent every row (owner, December 13, 2026).
/// Seeded with `-BlancUITestFavorites`: one tab on example.com.
final class SiteBlockingMenuUITests: XCTestCase {
  private var app: XCUIApplication!

  override func setUp() {
    continueAfterFailure = false
    app = XCUIApplication()
    app.launchArguments = ["-BlancUITestFavorites"]
    app.launch()
  }

  func testBlockingRowSaysWhatItDoesWithoutACheckmark() {
    app.openIslandMenu()
    let allow = app.buttons["Allow Ads on example.com"]
    XCTAssertTrue(allow.waitForExistence(timeout: 5), "blocking is on, so the menu offers to allow ads")
    XCTAssertTrue(app.buttons["Save to Favorites"].exists)
    let checked = app.buttons.matching(NSPredicate(format: "selected == true")).allElementsBoundByIndex
      .filter { $0.isHittable }
    XCTAssertTrue(checked.isEmpty, "no menu row is checked: \(checked.map(\.label))")
    allow.tap()

    app.openIslandMenu()
    let block = app.buttons["Block Ads on example.com"]
    XCTAssertTrue(block.waitForExistence(timeout: 5), "ads are allowed, so the menu offers to block them")
    block.tap()

    app.openIslandMenu()
    XCTAssertTrue(app.buttons["Allow Ads on example.com"].waitForExistence(timeout: 5))
  }
}
