import XCTest

/// M18 §3: the first-minute card over the start page.
final class WalkthroughUITests: XCTestCase {
  override func setUp() { continueAfterFailure = false }

  private var welcomeTitle: String {
    "Sync your devices"
  }

  private func launch() -> XCUIApplication {
    let app = XCUIApplication()
    app.launchArguments = ["-BlancUITestStartPage", "-BlancUITestWalkthrough"]
    app.launch()
    return app
  }

  func testBrowseWithoutPairingReachesPrivacyThenTheDefaultBrowserOfferAndCloses() {
    let app = launch()
    XCTAssertTrue(app.staticTexts[welcomeTitle].waitForExistence(timeout: 10))
    app.buttons["welcome.browse"].tap()
    XCTAssertTrue(app.switches["welcome.measureUsage"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.switches["welcome.searchSuggestions"].exists)
    app.buttons["welcome.continue"].tap()
    XCTAssertTrue(app.buttons["welcome.openDefaultApps"].waitForExistence(timeout: 5))
    app.buttons["welcome.notNow"].tap()
    XCTAssertTrue(app.buttons["welcome.notNow"].waitForNonExistence(timeout: 5))
    // Seen once: a relaunch shows no card.
    app.terminate()
    let again = XCUIApplication()
    // No -BlancUITest argument: the app reads what the first launch saved.
    again.launchArguments = ["-BlancWalkthroughSeen"]
    again.launch()
    XCTAssertFalse(again.staticTexts[welcomeTitle].waitForExistence(timeout: 4))
  }

  func testPairOpensThePairingChoices() {
    let app = launch()
    XCTAssertTrue(app.buttons["welcome.pair"].waitForExistence(timeout: 10))
    app.buttons["welcome.pair"].tap()
    XCTAssertTrue(app.buttons["settings.pairWithBlanc"].waitForExistence(timeout: 5))
    XCTAssertTrue(app.buttons["settings.otherWays"].exists)
    app.buttons["welcome.close"].tap()
    XCTAssertTrue(app.buttons["settings.pairWithBlanc"].waitForNonExistence(timeout: 5))
  }

  /// A test that ran with sync on leaves sync.json saying so. The next test's
  /// "sync off" seed must reach the sync engine too, or the walkthrough offers
  /// pairing (it reads the file) while the pairing view, asking the engine,
  /// draws no rows: the empty card seen on December 13, 2026.
  func testPairAfterARunThatSyncedStillOffersThePairingChoices() {
    let synced = XCUIApplication()
    synced.launchArguments = ["-BlancUITestSends"]
    synced.launch()
    XCTAssertTrue(synced.buttons["pill.palette"].waitForExistence(timeout: 10))
    synced.terminate()
    let app = launch()
    XCTAssertTrue(app.buttons["welcome.pair"].waitForExistence(timeout: 10))
    app.buttons["welcome.pair"].tap()
    XCTAssertTrue(app.buttons["settings.pairWithBlanc"].waitForExistence(timeout: 5))
  }

  /// Review Focus 1: a link from another app opens behind the card, which stays.
  func testLinkWhileTheCardShowsOpensBehindIt() {
    let app = launch()
    let title = app.staticTexts[welcomeTitle]
    XCTAssertTrue(title.waitForExistence(timeout: 10))
    app.open(URL(string: "https://example.org/")!)
    sleep(2)
    XCTAssertTrue(title.exists, "the card stays")
    app.buttons["welcome.browse"].tap()
    app.buttons["welcome.continue"].tap()
    XCTAssertTrue(app.buttons["welcome.notNow"].waitForExistence(timeout: 5))
    app.buttons["welcome.notNow"].tap()
    let site = app.buttons["pill.palette"]
    let shown = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label CONTAINS 'example.org'"), object: site)
    XCTAssertEqual(XCTWaiter().wait(for: [shown], timeout: 10), .completed, "the link's tab is current")
  }

  /// A pairing QR read by the Camera app while the card shows asks first,
  /// from the card, and never joins on its own.
  func testPairLinkWhileTheCardShowsAsksFirst() {
    let app = launch()
    XCTAssertTrue(app.buttons["welcome.pair"].waitForExistence(timeout: 10))
    app.open(URL(string: "https://blanc.day/pair#K7MR4PX2")!)
    XCTAssertTrue(app.buttons["pair.linkPair"].waitForExistence(timeout: 10), "the question is asked over the card")
  }
}
