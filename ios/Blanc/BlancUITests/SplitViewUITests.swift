import XCTest

/// Split View (F53): a saved split shows its panes side by side where the
/// window is iPad-sized in both directions (the iPhone Duo's inner display,
/// an iPad); elsewhere these skip, and the unit tests cover the rules.
final class SplitViewUITests: XCTestCase {
  private func launch() throws -> XCUIApplication {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestSplit"]
    app.launch()
    XCTAssertTrue(app.buttons["pill.palette"].waitForExistence(timeout: 15))
    let size = app.windows.firstMatch.frame.size
    try XCTSkipUnless(min(size.width, size.height) >= 600, "not an unfolded layout (\(size))")
    return app
  }

  func testASavedSplitComesBackSideBySide() throws {
    let app = try launch()
    XCTAssertTrue(app.otherElements["split.divider"].waitForExistence(timeout: 10))
    XCTAssertEqual(app.otherElements.matching(identifier: "split.corner").count, 2)
    XCTAssertTrue(app.buttons["pill.palette"].label.contains("example.com"), "the Island serves the focused pane")
  }

  func testFocusResizeAndResetASavedSplit() throws {
    let app = try launch()
    let divider = app.otherElements["split.divider"]
    XCTAssertTrue(divider.waitForExistence(timeout: 10))
    let other = app.buttons["split.focus"]
    XCTAssertTrue(other.waitForExistence(timeout: 5))
    XCTAssertTrue(other.label.contains("example.org"), "Both pages can have the same title")
    let close = app.buttons.matching(identifier: "split.close")
    XCTAssertEqual(close.count, 2)
    for button in close.allElementsBoundByIndex {
      XCTAssertGreaterThanOrEqual(button.frame.width, 44)
      XCTAssertGreaterThanOrEqual(button.frame.height, 44)
    }
    other.tap()
    let focused = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "example.org"),
                                           object: app.buttons["pill.palette"])
    XCTAssertEqual(XCTWaiter().wait(for: [focused], timeout: 5), .completed)
    XCTAssertTrue(other.label.contains("example.com"))
    let middle = divider.frame.midX
    XCTAssertGreaterThanOrEqual(divider.frame.width, 44)
    let start = divider.coordinate(withNormalizedOffset: CGVector(dx: 0.25, dy: 0.5))
    start.press(forDuration: 0.1, thenDragTo: start.withOffset(CGVector(dx: -110, dy: 0)))
    XCTAssertEqual(divider.frame.midX, middle - 110, accuracy: 4)
    divider.doubleTap()
    let reset = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
      abs(divider.frame.midX - middle) <= 1
    }, object: divider)
    XCTAssertEqual(XCTWaiter().wait(for: [reset], timeout: 5), .completed)
    XCTAssertEqual(close.count, 2)
  }

  func testClosingAPaneLeavesTheOtherFillingTheWindow() throws {
    let app = try launch()
    let divider = app.otherElements["split.divider"]
    XCTAssertTrue(divider.waitForExistence(timeout: 10))
    let corner = app.otherElements.matching(identifier: "split.corner").element(boundBy: 0)
    corner.buttons.firstMatch.tap()
    let gone = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == false"), object: divider)
    XCTAssertEqual(XCTWaiter().wait(for: [gone], timeout: 5), .completed)
    let site = app.buttons["pill.palette"]
    let org = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "example.org"), object: site)
    XCTAssertEqual(XCTWaiter().wait(for: [org], timeout: 5), .completed, "the other pane is current: \(site.label)")
  }
}
