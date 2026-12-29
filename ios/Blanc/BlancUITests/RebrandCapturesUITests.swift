import XCTest

/// Captures for reviewing the Blanc 2.0 look on iPhone and iPad (the Start
/// Page, the Island, the palette, the tab grid, Spaces, Settings → Appearance,
/// the welcome card, History and a private tab), from the `-BlancUITestAppStore`
/// seed. Run with `BLANC_REBRAND_SHOTS_DIR` set (as `TEST_RUNNER_…`); without
/// it (an ordinary test run, CI) this skips. The theme and Light or Dark come
/// from outside: the runner writes `visualTheme` into the app's settings.json
/// and sets the simulator's appearance. `BLANC_REBRAND_THEME`, when set, is
/// checked against the app's debug probe where the build has one.
final class RebrandCapturesUITests: XCTestCase {
  private var app: XCUIApplication!
  private var folder: URL!
  private var isPad: Bool { UIDevice.current.userInterfaceIdiom == .pad }

  override func setUpWithError() throws {
    continueAfterFailure = false
    let dir = ProcessInfo.processInfo.environment["BLANC_REBRAND_SHOTS_DIR"] ?? ""
    try XCTSkipIf(dir.isEmpty, "a capture run sets BLANC_REBRAND_SHOTS_DIR")
    folder = URL(fileURLWithPath: dir)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    if isPad { XCUIDevice.shared.orientation = .landscapeLeft }
  }

  private var site: XCUIElement { app.buttons["pill.palette"].firstMatch }

  private func launch(_ arguments: [String]? = nil, waitFor host: String? = "metmuseum.org") {
    app = XCUIApplication()
    let seed = isPad ? "-BlancUITestAppStoreIPad" : "-BlancUITestAppStore"
    app.launchArguments = (arguments ?? [seed]) + ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
    app.launch()
    if let host { waitForSite(host) }
    checkTheme()
  }

  /// Where the build carries the theme probe, the seeded theme is the one shown.
  private func checkTheme() {
    guard let expected = ProcessInfo.processInfo.environment["BLANC_REBRAND_THEME"], !expected.isEmpty else { return }
    let probe = app.descendants(matching: .any).matching(identifier: "debug.visualTheme").firstMatch
    guard probe.waitForExistence(timeout: 3) else { return }
    XCTAssertEqual(probe.value as? String, expected, "the seeded theme")
  }

  private func waitForSite(_ text: String, not: Bool = false) {
    XCTAssertTrue(site.waitForExistence(timeout: 20))
    let format = not ? "NOT (label CONTAINS %@)" : "label CONTAINS %@"
    let shown = XCTNSPredicateExpectation(predicate: NSPredicate(format: format, text), object: site)
    XCTAssertEqual(XCTWaiter().wait(for: [shown], timeout: 30), .completed, "the Island shows \(text)")
  }

  private func shoot(_ name: String, settle: UInt32 = 4) throws {
    sleep(settle)
    try XCUIScreen.main.screenshot().pngRepresentation.write(to: folder.appendingPathComponent("\(name).png"))
  }

  private func run(_ command: String) {
    site.tap()
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.tap(); input.typeText(command + "\n")
  }

  private var cards: XCUIElementQuery { app.descendants(matching: .any).matching(identifier: "tab.card") }

  /// Visits a few tabs so their grid cards show pages and History has rows.
  private func visitTabs(_ indexes: [Int]) {
    for index in indexes {
      if !cards.element(boundBy: index).exists { app.openTabGrid() }
      XCTAssertTrue(cards.element(boundBy: index).waitForExistence(timeout: 5))
      cards.element(boundBy: index).tap()
      sleep(6)
    }
  }

  /// One session shows the same four tabs and their group in both switchers.
  func testGroupedTabsAndSettings() throws {
    launch(["-BlancUITestGroups", "-BlancUITestSettings"], waitFor: nil)
    XCTAssertTrue(site.waitForExistence(timeout: 15))
    app.openTabGrid()
    XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 8))
    try shoot("grid", settle: 2)
    cards.firstMatch.tap()
    XCTAssertTrue(site.waitForExistence(timeout: 8))
    site.tap()
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 8))
    try shoot("island", settle: 1)
    input.tap()
    input.typeText("/")
    try shoot("commands", settle: 1)
    app.buttons["palette.settings"].tap()
    XCTAssertTrue(app.navigationBars["Settings"].waitForExistence(timeout: 10))
    try shoot("settings", settle: 1)
    XCTAssertTrue(app.reveal(app.buttons["settings.visualTheme.muted-blues"], timeout: 10))
    try shoot("appearance", settle: 1)
  }

  func test01StartPage() throws {
    launch()
    run("/new")
    waitForSite("metmuseum.org", not: true)
    try shoot("01-start", settle: 5)
  }

  /// The resting Island over a light page, then its menu open.
  func test02IslandOpen() throws {
    launch()
    try shoot("02a-island-resting-light-page", settle: 6)
    app.openIslandMenu()
    XCTAssertTrue(app.buttons["New Private Tab"].waitForExistence(timeout: 5))
    try shoot("02-island-open", settle: 2)
  }

  /// The palette, then a tab row swiped to show its trash capsule.
  func test03Palette() throws {
    launch()
    site.tap()
    XCTAssertTrue(app.textFields["island.address"].waitForExistence(timeout: 10))
    try shoot("03-palette", settle: 3)
    let hide = app.keyboards.buttons["Hide keyboard"]
    if hide.exists { hide.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); sleep(1) }
    let rows = app.buttons.matching(identifier: "palette.tab")
    let row = rows.allElementsBoundByIndex.first { $0.isHittable }
    guard let row else {
      try? app.debugDescription.write(to: folder.appendingPathComponent("03-palette-tree.txt"), atomically: true, encoding: .utf8)
      return
    }
    row.swipeLeft()
    XCTAssertTrue(app.buttons["palette.tab.close"].waitForExistence(timeout: 3), "the swipe shows the trash")
    try shoot("03b-palette-swipe-close", settle: 2)
  }

  func test04TabGrid() throws {
    launch()
    app.openTabGrid()
    XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 5))
    visitTabs([1, 2, 3, 0])
    if !cards.firstMatch.waitForExistence(timeout: 2) { app.openTabGrid() }
    XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 5))
    try shoot("04-tab-grid", settle: 3)
  }

  func test05Spaces() throws {
    launch()
    app.openSpacesCard()
    XCTAssertTrue(app.buttons["spaces.row.Trip"].waitForExistence(timeout: 5))
    try shoot("05-spaces", settle: 3)
  }

  /// Settings → Appearance, scrolled so the theme grid shows (or, in a build
  /// without one, the Appearance section), then About and its wordmark.
  func test06Settings() throws {
    launch()
    run("/settings")
    let lastTile = app.buttons["settings.visualTheme.muted-blues"]
    let oldTheme = app.descendants(matching: .any).matching(identifier: "settings.theme").firstMatch
    XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "settings.searchEngine").firstMatch
      .waitForExistence(timeout: 10), "Settings opened")
    sleep(1)
    if app.buttons["settings.visualTheme.champagne"].exists || lastTile.exists {
      XCTAssertTrue(app.reveal(lastTile, timeout: 5), "the theme grid")
      let mode = app.descendants(matching: .any).matching(identifier: "settings.appearanceMode").firstMatch
      // Down a little at a time until Light/System/Dark shows above the grid.
      let list = app.collectionViews.firstMatch
      for _ in 0..<4 where !(mode.exists && mode.isHittable) {
        let start = list.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.4))
        start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: 120)))
        sleep(1)
      }
    } else {
      XCTAssertTrue(app.reveal(oldTheme, timeout: 5), "the Appearance section")
      let icon = app.descendants(matching: .any).matching(identifier: "settings.appIcon").firstMatch
      _ = app.reveal(icon, timeout: 2)
    }
    try shoot("06-settings-appearance", settle: 2)
    let welcome = app.buttons["settings.showWelcome"]
    _ = app.reveal(welcome, timeout: 5)
    try shoot("06b-settings-about", settle: 2)
  }

  func test07Pairing() throws {
    launch(["-BlancUITestStartPage", "-BlancUITestWalkthrough"], waitFor: nil)
    XCTAssertTrue(app.buttons["welcome.pair"].waitForExistence(timeout: 15))
    app.buttons["welcome.pair"].tap()
    XCTAssertTrue(app.buttons["settings.pairWithBlanc"].waitForExistence(timeout: 5))
    try shoot("07a-pairing", settle: 1)
  }

  func test07Walkthrough() throws {
    launch(["-BlancUITestStartPage", "-BlancUITestWalkthrough"], waitFor: nil)
    XCTAssertTrue(app.buttons["welcome.browse"].waitForExistence(timeout: 15), "the welcome card")
    try shoot("07-walkthrough", settle: 3)
    app.buttons["welcome.browse"].tap()
    XCTAssertTrue(app.switches["welcome.measureUsage"].waitForExistence(timeout: 5))
    try shoot("07b-privacy", settle: 1)
    app.buttons["welcome.continue"].tap()
    XCTAssertTrue(app.buttons["welcome.openDefaultApps"].waitForExistence(timeout: 5))
    try shoot("07c-default", settle: 1)
  }

  func test08History() throws {
    launch()
    app.openTabGrid()
    XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 5))
    visitTabs([1, 2, 0])
    if cards.firstMatch.exists { cards.firstMatch.tap(); sleep(2) }
    run("/history")
    waitForSite("History")
    try shoot("08-history", settle: 4)
  }

  func test09PrivateStartPage() throws {
    launch()
    app.openIslandMenu()
    let item = app.buttons["New Private Tab"]
    XCTAssertTrue(item.waitForExistence(timeout: 5))
    item.tap()
    let privateMenu = app.buttons.matching(identifier: "island.menu").matching(NSPredicate(format: "value == %@", "Private tab"))
    XCTAssertTrue(privateMenu.firstMatch.waitForExistence(timeout: 10))
    try shoot("09-private-start", settle: 5)
  }

  /// The slash commands, as `/` lists them.
  func test11SlashCommands() throws {
    launch()
    site.tap()
    let input = app.textFields["island.address"]
    XCTAssertTrue(input.waitForExistence(timeout: 5))
    input.tap(); input.typeText("/")
    try shoot("11-slash-commands", settle: 2)
  }

  /// The New Space sheet, opened from the Spaces card.
  func test12SpaceEditor() throws {
    launch()
    app.openSpacesCard()
    XCTAssertTrue(app.buttons["spaces.new"].waitForExistence(timeout: 5))
    app.buttons["spaces.new"].tap()
    XCTAssertTrue(app.textFields["space.name"].waitForExistence(timeout: 5))
    try shoot("12-space-editor", settle: 2)
  }

  /// A tab card's long-press menu in the grid.
  func test13TabCardMenu() throws {
    launch()
    app.openTabGrid()
    XCTAssertTrue(cards.firstMatch.waitForExistence(timeout: 5))
    cards.firstMatch.press(forDuration: 1.2)
    try shoot("13-tab-card-menu", settle: 2)
  }

  /// The Island and the palette at the largest accessibility text size.
  func test14LargeText() throws {
    app = XCUIApplication()
    let seed = isPad ? "-BlancUITestAppStoreIPad" : "-BlancUITestAppStore"
    app.launchArguments = [seed, "-AppleLanguages", "(en)", "-AppleLocale", "en_US",
                           "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
    app.launch()
    waitForSite("metmuseum.org")
    try shoot("14a-large-text-island", settle: 5)
    site.tap()
    XCTAssertTrue(app.textFields["island.address"].waitForExistence(timeout: 5))
    try shoot("14b-large-text-palette", settle: 2)
  }

  /// The resting Island over a dark page, then its menu open.
  func test10IslandOverDarkPage() throws {
    launch()
    run("https://noddingoffapp.com")
    waitForSite("noddingoffapp.com")
    try shoot("10a-island-resting-dark-page", settle: 8)
    app.openIslandMenu()
    XCTAssertTrue(app.buttons["New Private Tab"].waitForExistence(timeout: 5))
    try shoot("10-island-open-dark-page", settle: 2)
  }
}
