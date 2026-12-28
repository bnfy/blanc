import XCTest

/// Send to device on the phone (M7b), driven through the real UI from a seeded
/// local cache (`-BlancUITestSends`): one target, two pages sent here, no key.
final class SendToDeviceUITests: XCTestCase {
  private var app: XCUIApplication!

  override func setUp() {
    continueAfterFailure = false
    app = XCUIApplication()
    app.launchArguments = ["-BlancUITestSends"]
    app.launch()
  }

  private func capture(_ name: String) {
    let shot = XCTAttachment(screenshot: app.screenshot())
    shot.name = name
    shot.lifetime = .keepAlways
    add(shot)
  }

  /// Send to Device in the Island menu lists the targets, never the palette.
  /// Choosing a device always tells the sender what happened. With no key the
  /// send fails at once, so the banner says it couldn't send.
  func testChoosingADeviceShowsTheResultBanner() {
    app.openIslandMenu()
    let send = app.buttons["Send to Device"]
    XCTAssertTrue(send.waitForExistence(timeout: 5))
    send.tap()
    let target = app.buttons["MacBook Pro"]
    XCTAssertTrue(target.waitForExistence(timeout: 5), "the Send menu lists the target")
    XCTAssertFalse(app.buttons["Done"].exists, "the palette must not open")
    capture("Send to Device")
    target.tap()
    let banner = app.staticTexts["send.banner"]
    XCTAssertTrue(banner.waitForExistence(timeout: 5), "a result banner appears")
    XCTAssertTrue(banner.label.hasPrefix("Couldn"), banner.label)
    capture("Send result")
  }

  func testOtherDevicesExpandsSeparatelyFromReceivedPages() {
    let palette = app.buttons["pill.palette"]
    XCTAssertTrue(palette.waitForExistence(timeout: 10))
    palette.tap()
    let mac = app.buttons["otherDevice.mac"]
    XCTAssertTrue(mac.waitForExistence(timeout: 5))
    XCTAssertTrue(mac.label.hasPrefix("MacBook Pro ("))
    let page = app.staticTexts["Irises"]
    XCTAssertFalse(page.exists)
    // XCTest can report the last visible row as offscreen above the keyboard.
    // Hit the row itself and verify that its first tab scrolls into the list.
    let center = mac.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
    center.tap()
    XCTAssertTrue(page.waitForExistence(timeout: 5))
    let list = app.collectionViews.firstMatch
    XCTAssertTrue(list.frame.contains(page.frame), "First tab \(page.frame) must be inside \(list.frame)")
    capture("Other Devices")
    mac.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    XCTAssertTrue(page.waitForNonExistence(timeout: 5))
    XCTAssertTrue(app.buttons["sent.s1"].exists)
  }

  /// Swipe left and Dismiss takes the page out of the palette's inbox.
  func testSwipeDismissRemovesASentPage() {
    let palette = app.buttons["pill.palette"]
    XCTAssertTrue(palette.waitForExistence(timeout: 10))
    palette.tap()
    let row = app.buttons["sent.s2"]
    XCTAssertTrue(row.waitForExistence(timeout: 5))
    row.swipeLeft()
    let dismiss = app.buttons["Dismiss"]
    XCTAssertTrue(dismiss.waitForExistence(timeout: 5))
    dismiss.tap()
    XCTAssertTrue(row.waitForNonExistence(timeout: 5), "the dismissed page leaves the inbox")
    XCTAssertTrue(app.buttons["sent.s1"].exists, "the other page stays")
    XCTAssertTrue(app.textFields["island.address"].exists, "the expanded Island keeps its address field")
    XCTAssertTrue(app.buttons["Collapse Island"].exists)
    XCTAssertTrue(app.buttons["Settings"].exists, "the footer tools stay visible above the keyboard")
    capture("Expanded Island on iOS")
  }
}
