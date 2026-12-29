import XCTest

/// M17c: Shared Spaces on the phone, from seeded local state and an
/// in-process fake Worker (`-BlancUITestSharedSpaces`, `-BlancUITestSharedSpacesOn`).
final class SharedSpacesUITests: XCTestCase {
  private func launch(_ seed: String) -> XCUIApplication {
    continueAfterFailure = false
    let app = XCUIApplication()
    app.launchArguments = [seed, "-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    XCTAssertTrue(app.buttons["pill.palette"].appears(within: 15))
    return app
  }
  private func element(_ app: XCUIApplication, _ id: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: id).firstMatch
  }
  private func openSync(_ app: XCUIApplication) {
    app.buttons["pill.palette"].tap()
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.appears(within: 5))
    input.tap()
    input.typeText("/sync\n")
    XCTAssertTrue(app.navigationBars["Sync"].appears(within: 5))
  }
  private func capture(_ app: XCUIApplication, _ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }

  /// Turning the switch on lists the phone's Spaces: the oversized one is
  /// greyed with its reason; confirming shares the other, which then shows
  /// the sync mark in the Spaces card.
  func testTurnOnSharesTickedSpaces() {
    let app = launch("-BlancUITestSharedSpaces")
    openSync(app)
    let toggle = app.switches["sync.spaces"]
    XCTAssertTrue(app.reveal(toggle))
    XCTAssertEqual(toggle.value as? String, "0", "off by default")
    XCTAssertTrue(element(app, "sync.spaces.waiting").appears(within: 10), "the library's Space is waiting")
    toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
    let archive = app.buttons["sharedSpaces.row.Archive"]
    XCTAssertTrue(archive.appears(within: 5))
    XCTAssertFalse(archive.isEnabled, "too many tabs to share")
    XCTAssertTrue(element(app, "sharedSpaces.reason.Archive").exists)
    let reading = app.buttons["sharedSpaces.row.Reading"]
    XCTAssertTrue(reading.isEnabled)
    XCTAssertTrue(reading.isSelected, "a Space that fits is ticked")
    capture(app, "Choose Spaces to sync")
    let room = element(app, "sharedSpaces.room")
    let initial = room.label
    reading.tap()
    XCTAssertFalse(reading.isSelected)
    XCTAssertNotEqual(room.label, initial)
    reading.tap()
    XCTAssertEqual(room.label, initial)
    app.buttons["sharedSpaces.confirm"].tap()
    XCTAssertTrue(archive.waitForNonExistence(timeout: 5))
    XCTAssertTrue(element(app, "sync.spaces.choose").appears(within: 5), "the switch is on")
    app.buttons["settings.done"].firstMatch.tap()

    app.openSpacesCard()
    XCTAssertTrue(element(app, "spaces.syncMark.Reading").appears(within: 5), "Reading is shared")
    XCTAssertFalse(element(app, "spaces.syncMark.Archive").exists, "Archive stays local")
    capture(app, "Spaces card with shared Spaces")
  }
  func testSavingDevicePreservesOptOut() {
    let app = launch("-BlancUITestSharedSpaces")
    openSync(app)
    let toggle = app.switches["sync.spaces"]
    XCTAssertTrue(app.reveal(toggle))
    XCTAssertTrue(element(app, "sync.spaces.waiting").appears(within: 10))
    toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
    let reading = app.buttons["sharedSpaces.row.Reading"]
    XCTAssertTrue(reading.appears(within: 5))
    reading.tap()
    let save = app.buttons["sharedSpaces.saveIPhone"]
    save.tap()
    XCTAssertTrue(save.waitForNonExistence(timeout: 5))
    XCTAssertFalse(reading.isSelected)
    app.buttons["sharedSpaces.cancel"].tap()
    XCTAssertTrue(reading.waitForNonExistence(timeout: 5))
    XCTAssertEqual(toggle.value as? String, "0")
  }

  /// With the switch off, the Spaces card lists MacBook Pro's Space; its
  /// review sheet brings it here as a local copy, shown with its group.
  func testBringSpaceCopiesAndShows() {
    let app = launch("-BlancUITestSharedSpaces")
    app.openSpacesCard()
    XCTAssertTrue(element(app, "spaces.device.MacBook Pro").appears(within: 15), "On MacBook Pro")
    let travel = app.buttons["spaces.remote.Travel"]
    XCTAssertTrue(travel.exists)
    travel.tap()
    let bring = app.buttons["bringSpace.bring"]
    XCTAssertTrue(bring.appears(within: 5))
    XCTAssertTrue(element(app, "bringSpace.group.Flights").appears(within: 15), "the review lists its groups")
    XCTAssertEqual(element(app, "bringSpace.count").label, "3 tabs")
    XCTAssertTrue(bring.isEnabled)
    capture(app, "Bring a Space review")
    bring.tap()
    XCTAssertTrue(bring.waitForNonExistence(timeout: 5))
    XCTAssertEqual(app.paletteSpacesButton().label, "Space: Travel", "the copy is shown")
    app.buttons["Collapse Island"].tap()
    XCTAssertTrue(app.buttons["palette.spaces"].waitForNonExistence(timeout: 5))
    let start = app.buttons["pill.palette"].coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: -250)))
    XCTAssertTrue(element(app, "group.header.Flights").appears(within: 5), "the grid shows its group")
    XCTAssertEqual(app.buttons.matching(identifier: "tab.card").count, 3)
  }
}

extension SharedSpacesUITests {
  /// MacBook Pro closed the shared Space's background tab: once merged here
  /// the tab is gone and the palette's Recently closed says where it closed.
  func testRemoteCloseLandsInRecentlyClosed() {
    let app = launch("-BlancUITestSharedSpacesOn")
    XCTAssertEqual(app.paletteSpacesButton().label, "Space: Work")
    let row = app.buttons["closed.row." + String(format: "%032x", 0x772)]
    let toggle = app.buttons["closed.toggle"]
    XCTAssertTrue(toggle.appears(within: 30), "the remote close lands in Recently closed")
    XCTAssertFalse(row.exists, "the band starts folded, as desktop's does")
    let clear = app.buttons["closed.clearAll"]
    XCTAssertFalse(clear.exists)
    capture(app, "Folded")
    toggle.tap()
    XCTAssertTrue(row.appears(within: 5))
    XCTAssertTrue(clear.isHittable)
    XCTAssertEqual(row.value as? String, "Closed on MacBook Pro")
    capture(app, "Recently closed with a remote close")
    toggle.tap()
    XCTAssertTrue(row.waitForNonExistence(timeout: 5))
    XCTAssertFalse(clear.exists)
    toggle.tap()
    XCTAssertTrue(row.appears(within: 5))
    clear.tap()
    XCTAssertTrue(toggle.waitForNonExistence(timeout: 5))
  }
}
