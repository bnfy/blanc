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

  func testFindOnPage() {
    app.openIslandMenu()
    let find = app.buttons["Find in Page"]
    XCTAssertTrue(find.waitForExistence(timeout: 5))
    for name in ["Copy Link", "Page Zoom", "Settings"] {
      XCTAssertTrue(app.buttons[name].isHittable, name)
    }
    capture("Page Actions")
    find.tap()
    let field = app.searchFields.firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5))
    field.typeText("domain")
    XCTAssertTrue(app.buttons["island.menu"].waitForNonExistence(timeout: 3))
    // The page may be offline. The navigator must dismiss in either case.
    _ = app.staticTexts["find.resultLabel"].waitForExistence(timeout: 2)
    capture("Find")
    app.buttons["find.doneButton"].tap()
    XCTAssertTrue(app.buttons["island.menu"].waitForExistence(timeout: 5))
  }

  func testPageZoomStepsAndResetsWithoutClosing() {
    app.openIslandMenu()
    let zoom = app.buttons["Page Zoom"]
    XCTAssertTrue(zoom.waitForExistence(timeout: 5))
    zoom.tap()
    let increase = app.buttons["zoom.in"]
    let reset = app.buttons["zoom.reset"]
    XCTAssertTrue(increase.waitForExistence(timeout: 5))
    increase.tap()
    increase.tap()
    XCTAssertEqual(reset.value as? String, "125%")
    capture("Page Zoom")
    app.buttons["zoom.out"].tap()
    XCTAssertEqual(reset.value as? String, "110%")
    reset.tap()
    XCTAssertEqual(reset.value as? String, "100%")
    app.buttons["zoom.done"].tap()
    XCTAssertTrue(app.buttons["island.menu"].waitForExistence(timeout: 5))
  }

  private func capture(_ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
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
