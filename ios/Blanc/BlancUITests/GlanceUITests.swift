import XCTest

/// Glance on compact and wide windows. Only wide windows can keep a split.
final class GlanceUITests: XCTestCase {
  private func launch() throws -> XCUIApplication {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestGlance"]
    app.launch()
    XCTAssertTrue(app.buttons["pill.palette"].waitForExistence(timeout: 15))
    XCTAssertTrue(app.otherElements["glance.card"].waitForExistence(timeout: 10))
    for id in ["glance.openAsTab", "glance.close"] {
      let action = app.buttons[id]
      XCTAssertGreaterThanOrEqual(action.frame.width, 44)
      XCTAssertGreaterThanOrEqual(action.frame.height, 44)
    }
    return app
  }

  private func waitGone(_ element: XCUIElement) {
    let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: element)
    XCTAssertEqual(XCTWaiter().wait(for: [gone], timeout: 5), .completed)
  }

  func testKeepAsSplitPutsItBesideThePage() throws {
    let app = try launch()
    let size = app.windows.firstMatch.frame.size
    try XCTSkipUnless(min(size.width, size.height) >= 600, "not an unfolded layout (\(size))")
    XCTAssertTrue(app.webViews.buttons["Save for later"].firstMatch.waitForExistence(timeout: 8))
    let identity = app.descendants(matching: .any)["glance.handle"]
    XCTAssertTrue(identity.label.contains("Field notes"))
    XCTAssertTrue(identity.label.contains("example.org"))
    attach(app, "Floating Glance")
    app.buttons["glance.keepAsSplit"].tap()
    waitGone(app.otherElements["glance.card"])
    XCTAssertTrue(app.otherElements["split.divider"].waitForExistence(timeout: 5))
    XCTAssertEqual(app.otherElements.matching(identifier: "split.corner").count, 2)
    XCTAssertTrue(app.buttons["pill.palette"].label.contains("example.com"), "the page it floated over stays focused")
    sleep(2)
    attach(app, "kept as split")
  }

  func testNarrowFloatingCardKeepsActionsReachable() throws {
    try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .pad, "floating card")
    let app = try launch()
    let card = app.otherElements["glance.card"]
    let handle = app.descendants(matching: .any)["glance.handle"]
    XCTAssertTrue(app.webViews.buttons["Save for later"].firstMatch.waitForExistence(timeout: 8))
    let initial = card.frame
    let grip = card.coordinate(withNormalizedOffset: CGVector(dx: 1, dy: 1))
      .withOffset(CGVector(dx: -8, dy: -8))
    grip.press(forDuration: 0.1, thenDragTo: grip.withOffset(CGVector(dx: 330 - initial.width, dy: -80)))
    // The card's accessibility frame includes WebKit's old page bounds.
    // Measure the moving header edge using its trailing button instead.
    let close = app.buttons["glance.close"]
    func waitForLayout(_ ready: () -> Bool, line: UInt = #line) {
      let deadline = Date().addingTimeInterval(5)
      while Date() < deadline && !ready() {
        RunLoop.current.run(until: Date().addingTimeInterval(0.1))
      }
      XCTAssertTrue(ready(), "Card started at \(initial), Close now at \(close.frame)", line: line)
    }
    // Close sits 8–12 points inside the 360-point card, depending on Escape.
    waitForLayout { (346...354).contains(close.frame.maxX - initial.minX) }
    let edge = close.frame.maxX
    attach(app, "Resized Glance")
    let title = handle.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    title.press(forDuration: 0.1, thenDragTo: title.withOffset(CGVector(dx: 60, dy: 30)))
    waitForLayout { abs(close.frame.maxX - edge - 60) <= 2 }
    XCTAssertTrue(handle.label.contains("example.org"))
    var previous = handle.frame
    for id in ["glance.openAsTab", "glance.keepAsSplit", "glance.close"] {
      let button = app.buttons[id]
      XCTAssertTrue(button.isHittable)
      XCTAssertEqual(button.frame.width, 44, accuracy: 1, "narrow controls should be icon only")
      XCTAssertGreaterThanOrEqual(button.frame.height, 44)
      XCTAssertGreaterThanOrEqual(button.frame.minX, previous.maxX)
      previous = button.frame
    }
    attach(app, "Narrow Glance")
    app.buttons["glance.close"].tap()
    waitGone(card)
  }

  func testOpenInGlanceFromTheTabGridThenAsATab() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    // The same two tabs, with a local first page. Wait until WebKit has
    // committed it so the Island drag cannot race a cold network load.
    app.launchArguments = ["-BlancUITestGlanceLink", "-BlancUITestNoTabDrag"]
    app.launch()
    XCTAssertTrue(app.buttons["pill.palette"].waitForExistence(timeout: 15))
    XCTAssertTrue(app.webViews.links["Read the guide"].firstMatch.waitForExistence(timeout: 15))
    app.openTabGrid()
    let cards = app.descendants(matching: .any).matching(identifier: "tab.card")
    XCTAssertTrue(cards.element(boundBy: 1).waitForExistence(timeout: 5))
    app.holdForMenu(cards.element(boundBy: 1))
    app.tapMenuItem("Open in Glance")
    XCTAssertTrue(app.otherElements["glance.card"].waitForExistence(timeout: 5), "the grid closes and the card shows")
    let site = app.buttons["pill.palette"]
    XCTAssertTrue(site.label.contains("example.com"), "the current page stays")
    app.buttons["glance.openAsTab"].tap()
    waitGone(app.otherElements["glance.card"])
    let org = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "example.org"), object: site)
    XCTAssertEqual(XCTWaiter().wait(for: [org], timeout: 5), .completed, "its page is current: \(site.label)")
  }

  private func dragHeader(_ app: XCUIApplication, by distance: CGFloat) throws {
    let size = app.windows.firstMatch.frame.size
    try XCTSkipUnless(min(size.width, size.height) < 600, "wide cards move instead")
    XCTAssertFalse(app.buttons["glance.keepAsSplit"].exists)
    let handle = app.descendants(matching: .any)["glance.handle"]
    XCTAssertTrue(handle.waitForExistence(timeout: 5))
    let start = handle.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: distance)))
    waitGone(app.otherElements["glance.card"])
  }

  func testSwipeUpKeepsLivePageState() throws {
    let app = try launch()
    let save = app.webViews.buttons["Save for later"].firstMatch
    XCTAssertTrue(save.waitForExistence(timeout: 8))
    attach(app, "Compact Glance")
    save.tap()
    let saved = app.webViews.buttons["Saved for later"].firstMatch
    XCTAssertTrue(saved.waitForExistence(timeout: 5))
    try dragHeader(app, by: -90)
    XCTAssertTrue(app.buttons["pill.palette"].label.contains("example.org"))
    XCTAssertTrue(saved.waitForExistence(timeout: 5))
  }

  func testScrollInsideCardThenSwipeHeaderDown() throws {
    let app = try launch()
    let card = app.otherElements["glance.card"]
    let button = card.webViews.buttons["Save for later"].firstMatch
    XCTAssertTrue(button.waitForExistence(timeout: 8))
    XCTAssertTrue(button.isHittable)
    card.webViews.firstMatch.swipeUp()
    XCTAssertTrue(card.exists)
    XCTAssertFalse(button.isHittable, "the page itself scrolled")
    try dragHeader(app, by: 120)
    XCTAssertTrue(app.buttons["pill.palette"].label.contains("example.com"))
    XCTAssertEqual(app.buttons["pill.palette"].value as? String, "2 tabs")
  }

  func testRotationKeepsThePageAndBackdropDismisses() throws {
    try XCTSkipUnless(UIDevice.current.userInterfaceIdiom == .phone, "compact phone layout")
    let app = try launch()
    let save = app.webViews.buttons["Save for later"].firstMatch
    XCTAssertTrue(save.waitForExistence(timeout: 8))
    save.tap()
    let saved = app.webViews.buttons["Saved for later"].firstMatch
    XCTAssertTrue(saved.waitForExistence(timeout: 5))
    let window = app.windows.firstMatch
    let portrait = window.frame
    let card = app.otherElements["glance.card"]
    // In run 52069424903 the card's accessibility frame after rotation
    // extended offscreen. Save the backdrop point in portrait and tap
    // relative to the window once it is back at its original size.
    let backdropY = card.frame.minY - portrait.minY - 24
    XCTAssertGreaterThan(backdropY, 0)
    addTeardownBlock { XCUIDevice.shared.orientation = .portrait }
    XCUIDevice.shared.orientation = .landscapeLeft
    XCTAssertTrue(app.buttons["glance.close"].wait(for: \.isHittable, toEqual: true, timeout: 5))
    XCTAssertTrue(app.buttons["glance.openAsTab"].wait(for: \.isHittable, toEqual: true, timeout: 5))
    XCTAssertGreaterThan(window.frame.width, window.frame.height)
    XCTAssertTrue(saved.exists)
    XCUIDevice.shared.orientation = .portrait
    XCTAssertTrue(window.wait(for: \.frame, toEqual: portrait, timeout: 5))
    XCTAssertTrue(saved.exists)
    window.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0))
      .withOffset(CGVector(dx: 0, dy: backdropY)).tap()
    waitGone(card)
    XCTAssertTrue(app.buttons["pill.palette"].label.contains("example.com"))
  }

  func testLongPressLinkThenReturnToOriginalPage() throws {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestGlanceLink"]
    app.launch()
    let link = app.webViews.links["Read the guide"].firstMatch
    XCTAssertTrue(link.waitForExistence(timeout: 15))
    app.holdForMenu(link)
    XCTAssertTrue(app.buttons["Open Link in Glance"].waitForExistence(timeout: 5))
    attach(app, "Link menu")
    app.tapMenuItem("Open Link in Glance")
    XCTAssertTrue(app.otherElements["glance.card"].waitForExistence(timeout: 8))
    app.buttons["glance.close"].tap()
    waitGone(app.otherElements["glance.card"])
    XCTAssertTrue(link.waitForExistence(timeout: 5))
    XCTAssertTrue(app.staticTexts["Loaded 1"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["pill.palette"].label.contains("example.com"))
    XCTAssertEqual(app.buttons["pill.palette"].value as? String, "3 tabs")
  }

  private func attach(_ app: XCUIApplication, _ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }
}
