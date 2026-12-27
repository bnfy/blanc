import XCTest

/// M10: the shared slash commands run from the palette.
final class SlashCommandUITests: XCTestCase {
  func testSendWaitsCloseCanBeUndoneAndFindShowsItsBar() {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestTwoTabs"]
    app.launch()
    let site = app.buttons["pill.palette"]
    XCTAssertTrue(site.waitForExistence(timeout: 15))
    XCTAssertTrue(site.label.contains("example.com"), site.label)
    site.tap()
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.typeText("/send\n")
    let prompt = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", "/send "), object: input)
    XCTAssertEqual(XCTWaiter().wait(for: [prompt], timeout: 5), .completed, "the palette stays open for a device")

    // M11: closing a tab shows "Tab closed · Undo" over the Island.
    input.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 6) + "/close\n")
    let undo = app.buttons["banner.undo"]
    XCTAssertTrue(undo.waitForExistence(timeout: 5), "the Undo banner shows")
    // Tap at once: the banner lasts five seconds and a slow runner's queries
    // eat into them. Which tab is current meanwhile is TabUndoTests' to check.
    undo.tap()
    let back = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS %@", "example.com"), object: site)
    XCTAssertEqual(XCTWaiter().wait(for: [back], timeout: 5), .completed, "the closed tab is current again")
    XCTAssertTrue(undo.waitForNonExistence(timeout: 5))

    site.tap()
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.typeText("/find\n")
    let field = app.searchFields.firstMatch
    let textField = app.textFields.matching(NSPredicate(format: "identifier != %@", "island.address")).firstMatch
    XCTAssertTrue(field.waitForExistence(timeout: 5) || textField.waitForExistence(timeout: 1), "the find bar shows")
  }
}
