import XCTest

final class GlanceIntroUITests: XCTestCase {
  private let event = URL(string: "blanc-events://glance")!

  override func setUp() { continueAfterFailure = false }

  private func attach(_ app: XCUIApplication, _ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }

  private func swipeFromTitle(_ app: XCUIApplication, by distance: CGFloat) {
    let title = app.descendants(matching: .any)["glance.handle"]
    XCTAssertEqual(title.label, "Glance")
    let start = title.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: distance)))
  }

  func testGlanceIntroWaitsForWelcome() {
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestStartPage", "-BlancUITestWalkthrough"]
    app.launch()
    let welcome = app.buttons["welcome.browse"]
    XCTAssertTrue(welcome.waitForExistence(timeout: 15))
    app.open(event)
    XCTAssertTrue(welcome.exists)
    let card = app.otherElements["glance.card"]
    XCTAssertFalse(card.exists)
    welcome.tap()
    XCTAssertTrue(app.buttons["welcome.continue"].waitForExistence(timeout: 5))
    app.buttons["welcome.continue"].tap()
    XCTAssertTrue(app.buttons["welcome.notNow"].waitForExistence(timeout: 5))
    app.buttons["welcome.notNow"].tap()
    XCTAssertTrue(card.waitForExistence(timeout: 10))
    XCTAssertTrue(card.webViews.staticTexts["Meet Glance"].firstMatch.waitForExistence(timeout: 10))
  }

  func testColdLaunchOpensGlance() {
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestStartPage"]
    app.launch()
    app.terminate()
    app.open(event)
    let card = app.otherElements["glance.card"]
    XCTAssertTrue(card.waitForExistence(timeout: 15))
    XCTAssertTrue(card.webViews.staticTexts["Meet Glance"].firstMatch.waitForExistence(timeout: 10))
  }

  func testTeaserShowsTheDateWithoutTheLessonEvenInATab() {
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestStartPage", "-BlancUITestGlanceTeaser", "-AppleLocale", "en_US"]
    app.launch()
    app.open(event)
    let card = app.otherElements["glance.card"]
    let date = "Coming January 19"
    XCTAssertTrue(card.webViews.staticTexts[date].firstMatch.waitForExistence(timeout: 15))
    XCTAssertFalse(card.webViews.descendants(matching: .any)["Night"].firstMatch.exists)
    XCTAssertFalse(card.webViews.staticTexts["Swipe up to open as a tab"].firstMatch.exists)
    attach(app, "Glance teaser")
    app.buttons["glance.openAsTab"].tap()
    XCTAssertTrue(card.waitForNonExistence(timeout: 5))
    XCTAssertTrue(app.webViews.staticTexts[date].firstMatch.waitForExistence(timeout: 5))
    XCTAssertFalse(app.webViews.staticTexts["Now in a tab"].firstMatch.exists)
  }

  func testAtLaunchKeepsChosenSceneInFullTab() {
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestStartPage", "-BlancUITestGlanceLive"]
    app.launch()
    app.open(event)
    let card = app.otherElements["glance.card"]
    XCTAssertTrue(card.waitForExistence(timeout: 15))
    let wide = app.buttons["glance.keepAsSplit"].exists
    let action = wide ? "Open as tab" : "Swipe up to open as a tab"
    XCTAssertTrue(card.webViews.staticTexts[action].firstMatch.waitForExistence(timeout: 10))
    XCTAssertTrue(card.webViews.staticTexts["Meet Glance"].firstMatch.exists)
    let prompt = card.webViews.staticTexts["Start each swipe on “Glance” at the top of this card."].firstMatch
    XCTAssertEqual(prompt.exists, !wide)
    XCTAssertFalse(card.webViews.staticTexts["Coming January 19"].firstMatch.exists)
    attach(app, "Meet Glance day")
    let night = app.webViews.descendants(matching: .any)["Night"].firstMatch
    XCTAssertTrue(night.waitForExistence(timeout: 5))
    XCTAssertEqual(night.value as? String, "0")
    night.tap()
    XCTAssertEqual(night.value as? String, "1")
    attach(app, "Meet Glance night")
    if wide { app.buttons["glance.openAsTab"].tap() } else { swipeFromTitle(app, by: -90) }
    XCTAssertTrue(card.waitForNonExistence(timeout: 5))
    XCTAssertTrue(app.webViews.staticTexts["Now in a tab"].firstMatch.waitForExistence(timeout: 5))
    XCTAssertEqual(night.value as? String, "1")
    XCTAssertTrue(app.buttons["pill.palette"].label.contains("Glance"))
    attach(app, "Meet Glance expanded")
  }

  func testWarmLinkClosesTheGridAndReusesTheDismissedCard() {
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestStartPage", "-BlancUITestGlanceLive"]
    app.launch()
    let site = app.buttons["pill.palette"]
    XCTAssertTrue(site.waitForExistence(timeout: 15))
    let original = site.label
    app.openTabGrid()
    let grid = app.otherElements["tabs.grid"]
    XCTAssertTrue(grid.waitForExistence(timeout: 5))
    app.open(event)
    XCTAssertTrue(grid.waitForNonExistence(timeout: 5))
    let card = app.otherElements["glance.card"]
    XCTAssertTrue(card.waitForExistence(timeout: 10))
    XCTAssertTrue(card.webViews.staticTexts["Meet Glance"].firstMatch.waitForExistence(timeout: 10))
    card.webViews.firstMatch.swipeUp()
    XCTAssertTrue(card.exists)
    if app.buttons["glance.keepAsSplit"].exists { app.buttons["glance.close"].tap() }
    else {
      XCTAssertTrue(card.webViews.staticTexts["Swipe down to go back"].firstMatch.exists)
      swipeFromTitle(app, by: 120)
    }
    XCTAssertTrue(card.waitForNonExistence(timeout: 5))
    XCTAssertEqual(site.label, original)
    XCTAssertEqual(site.value as? String, "2 tabs")
    app.open(event)
    XCTAssertTrue(card.waitForExistence(timeout: 5))
    XCTAssertEqual(site.value as? String, "2 tabs")
  }
}
