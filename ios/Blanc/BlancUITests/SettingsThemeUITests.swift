import XCTest

/// Settings → Appearance: the Light/System/Dark choice and the eight-theme grid.
final class SettingsThemeUITests: XCTestCase {
  func testChoosingAThemeAppliesIt() {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestSettings", "-BlancUITestSettingsReset", "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    let pill = app.buttons["pill.palette"]
    XCTAssertTrue(pill.waitForExistence(timeout: 15))
    pill.tap()
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.tap(); input.typeText("/settings\n")

    let appearance = app.descendants(matching: .any).matching(identifier: "settings.appearanceMode").firstMatch
    XCTAssertTrue(app.reveal(appearance, timeout: 15), "the Light/System/Dark choice is labeled for VoiceOver")

    // Every theme has a tile named for it.
    let names = ["champagne": "Champagne", "golden": "Blanc", "monochrome": "Monochrome", "midnight": "Midnight",
                 "sage": "Sage", "terracotta": "Terracotta", "obsidian": "Obsidian", "muted-blues": "Muted Blues"]
    for (id, name) in names {
      let tile = app.buttons["settings.visualTheme.\(id)"]
      XCTAssertTrue(app.reveal(tile, timeout: 10), id)
      XCTAssertEqual(tile.label, name)
      XCTAssertEqual(tile.isSelected, id == "golden", "Only Blanc is selected by default")
    }

    let sage = app.buttons["settings.visualTheme.sage"]
    XCTAssertTrue(app.reveal(sage))
    XCTAssertFalse(sage.isSelected)
    sage.tap()
    XCTAssertTrue(sage.isSelected)
    XCTAssertFalse(app.buttons["settings.visualTheme.champagne"].isSelected)

    app.buttons["settings.done"].tap()
    let probe = app.descendants(matching: .any).matching(identifier: "debug.visualTheme").firstMatch
    XCTAssertTrue(probe.waitForExistence(timeout: 5))
    XCTAssertEqual(probe.value as? String, "sage")
  }
}
