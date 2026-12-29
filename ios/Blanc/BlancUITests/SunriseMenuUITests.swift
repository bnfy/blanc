import XCTest

/// The Sunrise menu on a web page. Its blocking and Favorites rows are worded by their state. No row
/// carries a checkmark, because a checkmark on one row makes UIKit indent every row (owner, December 13, 2026).
/// Seeded with `-BlancUITestFavorites`: one tab on example.com, sync off, no Favorites.
final class SunriseMenuUITests: XCTestCase {
  private var app: XCUIApplication!

  override func setUp() {
    continueAfterFailure = false
    app = XCUIApplication()
    app.launchArguments = ["-BlancUITestFavorites"]
    app.launch()
  }

  func testIslandFeedbackFollowsTheLatestAction() {
    for (action, result) in [("Save to Favorites", "Saved to Favorites"),
                             ("Copy Link", "Link copied"),
                             ("Remove from Favorites", "Removed from Favorites")] {
      app.openIslandMenu()
      let item = app.buttons[action]
      XCTAssertTrue(item.waitForExistence(timeout: 5), action)
      item.tap()
      let notice = app.staticTexts.matching(identifier: "send.banner")
        .matching(NSPredicate(format: "label == %@", result)).firstMatch
      XCTAssertTrue(notice.waitForExistence(timeout: 3), result)
      XCTAssertEqual(app.staticTexts.matching(identifier: "send.banner").count, 1)
      let shot = XCTAttachment(screenshot: app.screenshot())
      shot.name = result
      shot.lifetime = .keepAlways
      add(shot)
    }
  }

  func testRowsSayWhatTheyDoAndTheLastOpensSettings() {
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
    app.buttons["Save to Favorites"].tap()

    app.openIslandMenu()
    let remove = app.buttons["Remove from Favorites"]
    XCTAssertTrue(remove.waitForExistence(timeout: 5), "the menu says the page is saved")
    remove.tap()

    app.openIslandMenu()
    XCTAssertTrue(app.buttons["Save to Favorites"].waitForExistence(timeout: 5))
    app.buttons["Settings"].tap()
    XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 5))
  }
}
