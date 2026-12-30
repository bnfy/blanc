import XCTest

/// Customizing the Start Page on iPhone: its Customize button, a hold on the page, or the Sunrise menu.
final class StartPageCustomizeUITests: XCTestCase {
  private var app: XCUIApplication!

  override func setUp() {
    continueAfterFailure = false
    app = XCUIApplication()
    app.launchArguments = ["-BlancUITestStartPage"]
    app.launch()
  }

  /// The Widgets heading only appears on the main Customize sheet.
  private var customize: XCUIElement { app.webViews.staticTexts["Widgets"] }

  /// A tap above the sheet closes it.
  private func closeCustomize() {
    app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.13)).tap()
    XCTAssertTrue(customize.waitForNonExistence(timeout: 5), "Customize closed")
  }

  func testAButtonAHoldAndTheSunriseMenuEachOpenCustomize() {
    let button = app.webViews.buttons["Customize"]
    XCTAssertTrue(button.waitForExistence(timeout: 15), "Customize sits above the Island, as on Android")
    button.tap()
    XCTAssertTrue(customize.waitForExistence(timeout: 5), "its button opened it")
    closeCustomize()

    // The page can show before its hold script is ready (slow on CI runners),
    // so a first hold can land too early.
    let page = app.webViews.firstMatch
    for _ in 0..<3 where !customize.exists {
      page.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.45)).press(forDuration: 1.0)
      _ = customize.waitForExistence(timeout: 4)
    }
    XCTAssertTrue(customize.exists, "a hold on the page opened it")
    closeCustomize()

    app.openIslandMenu()
    // The menu's item, not the page's own Customize button behind it.
    let item = app.buttons.matching(NSPredicate(format: "label == 'Customize'"))
      .allElementsBoundByIndex.first { !app.webViews.buttons.allElementsBoundByIndex.contains($0) }
    XCTAssertNotNil(item)
    item?.tap()
    XCTAssertTrue(customize.waitForExistence(timeout: 5), "the Sunrise menu opened it")
  }

  func testWallpaperAndClockPreviews() {
    func capture(_ name: String) {
      let image = XCTAttachment(screenshot: app.screenshot())
      image.name = name
      image.lifetime = .keepAlways
      add(image)
    }

    let web = app.webViews
    let button = web.buttons["Customize"]
    XCTAssertTrue(button.waitForExistence(timeout: 15))
    button.tap()
    XCTAssertTrue(customize.waitForExistence(timeout: 5))
    let wallpaper = web.buttons["Wallpaper"]
    // WebKit can expose aria-haspopup as a pop-up button.
    let clock = web.descendants(matching: .any).matching(
      NSPredicate(format: "label BEGINSWITH %@", "Clock font & color")
    ).firstMatch
    capture("Customize home")
    XCTAssertTrue(wallpaper.isHittable)
    XCTAssertTrue(clock.isHittable)
    wallpaper.tap()
    let back = web.buttons["Back to Customize"]
    XCTAssertTrue(back.waitForExistence(timeout: 5))
    capture("Customize wallpaper")
    XCTAssertFalse(customize.exists)
    XCTAssertTrue(web.staticTexts["Wallpaper"].exists)
    back.tap()
    XCTAssertTrue(customize.waitForExistence(timeout: 5))
    clock.tap()
    XCTAssertTrue(web.buttons["Done"].waitForExistence(timeout: 5))
    capture("Customize clock")
    XCTAssertTrue(web.descendants(matching: .any)["Glass"].exists, web.firstMatch.debugDescription)
    web.buttons["Done"].tap()
    XCTAssertTrue(back.waitForNonExistence(timeout: 5))
    XCTAssertFalse(customize.exists)
  }
}
