import XCTest

/// Desktop's shortcuts from a hardware keyboard (D7): the simulator sends
/// them as a connected keyboard would. They pass on iOS 27.2 (iPhone Air and
/// iPad Pro 11-inch); on CI's iOS 26 iPhone simulator no shortcut reached the
/// app (run 41654884339), cause not established, so they skip below iOS 27.
/// Both start with ⌘L, which shows that a real key press reaches Blanc; what
/// each key does is `BrowserCommandTests`' to check, because presses of ⌘W,
/// ⇧⌘T and the bracket keys got lost on a reused simulator.
final class KeyboardShortcutsUITests: XCTestCase {
  private func launch() throws -> XCUIApplication {
    continueAfterFailure = false
    try XCTSkipUnless(ProcessInfo.processInfo.operatingSystemVersion.majorVersion >= 27,
                      "hardware-keyboard shortcuts didn't reach the app on iOS 26 in CI")
    let app = XCUIApplication()
    // Default settings: the search test expects DuckDuckGo, whatever engine
    // this simulator was set to.
    app.launchArguments = ["-BlancUITestTwoTabs", "-BlancUITestSettings", "-BlancUITestSettingsReset"]
    app.launch()
    XCTAssertTrue(app.buttons["pill.palette"].waitForExistence(timeout: 15))
    return app
  }

  /// The first ↓ lands on the first row, the next on the second, and Return
  /// opens it.
  func testArrowKeysChooseAPaletteRow() throws {
    let app = try launch()
    app.typeKey("l", modifierFlags: .command)
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    sleep(1)
    app.typeKey(XCUIKeyboardKey.downArrow, modifierFlags: [])
    app.typeKey(XCUIKeyboardKey.downArrow, modifierFlags: [])
    input.typeText("\n")
    let site = app.buttons["pill.palette"]
    let org = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "example.org"), object: site)
    XCTAssertEqual(XCTWaiter().wait(for: [org], timeout: 5), .completed, site.label)
  }

  /// Typed text: the arrow keys walk the rows in the order they're drawn. "eog"
  /// matches example.org only loosely (e…o…g), so the search comes first and
  /// ↓ then Return runs it rather than opening that tab.
  func testArrowKeysFollowTheDrawnOrderOfResults() throws {
    let app = try launch()
    app.typeKey("l", modifierFlags: .command)
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.typeText("eog")
    XCTAssertTrue(app.buttons["palette.search"].waitForExistence(timeout: 5))
    sleep(1)
    app.typeKey(XCUIKeyboardKey.downArrow, modifierFlags: [])
    input.typeText("\n")
    let site = app.buttons["pill.palette"]
    let searched = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "duckduckgo"), object: site)
    XCTAssertEqual(XCTWaiter().wait(for: [searched], timeout: 15), .completed, site.label)
  }

  func testQuickSwitcherHighlightsOnlyTheGoDestination() {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestAppStore", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    let pill = app.buttons["pill.palette"]
    XCTAssertTrue(pill.waitForExistence(timeout: 10))
    pill.tap()
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.typeText("exhibitions")
    let remote = app.buttons["palette.result.remote"].firstMatch
    XCTAssertTrue(remote.waitForExistence(timeout: 5))
    XCTAssertTrue(remote.label.contains("MacBook Pro"), remote.label)
    XCTAssertTrue(remote.isSelected)
    let search = app.buttons["palette.search"]
    XCTAssertFalse(search.isSelected)
    capture(app, "Remote tab")

    app.buttons["Clear search"].tap()
    input.typeText("blanc.day")
    XCTAssertFalse(search.exists)
    XCTAssertTrue(remote.exists)
    XCTAssertFalse(remote.isSelected)
    capture(app, "Address")
    app.buttons["Clear search"].tap()
    input.typeText("museum hours")
    XCTAssertTrue(search.waitForExistence(timeout: 5))
    XCTAssertTrue(search.isSelected)
    capture(app, "Search")

    app.buttons["Clear search"].tap()
    input.typeText("museum")
    let group = app.buttons["palette.result.group"].firstMatch
    XCTAssertTrue(group.waitForExistence(timeout: 5))
    XCTAssertTrue(group.isSelected)
    capture(app, "Quick Switcher")
  }

  private func capture(_ app: XCUIApplication, _ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }
}
