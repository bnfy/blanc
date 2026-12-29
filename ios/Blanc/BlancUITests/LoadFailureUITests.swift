import XCTest

final class LoadFailureUITests: XCTestCase {
    private func check(_ mode: String, glance: Bool = false) {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = [glance ? "-BlancUITestGlance" : "-BlancUITestTapPage", "-BlancUITest" + mode]
        app.launch()
        let retry = app.buttons["page.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout: 15))
        XCTAssertTrue(retry.isHittable)
        XCTAssertGreaterThanOrEqual(retry.frame.height, 44)
        XCTAssertTrue(app.staticTexts["example.org"].exists)
        XCTAssertFalse(app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "key=hidden")).firstMatch.exists)
        if glance { XCTAssertTrue(app.buttons["glance.close"].isHittable) }
        let capture = XCTAttachment(screenshot: app.screenshot())
        capture.name = glance ? "Glance" : mode
        capture.lifetime = .keepAlways
        add(capture)
    }

    func testLandscapeRetryClearsTheIsland() {
        let device = XCUIDevice.shared
        let original = device.orientation
        defer { device.orientation = original == .unknown ? .portrait : original }
        let app = XCUIApplication()
        app.launchArguments = ["-BlancUITestTapPage", "-BlancUITestTimeout", "-BlancUITestLocalRetry"]
        app.launch()
        let retry = app.buttons["page.retry"]
        XCTAssertTrue(retry.waitForExistence(timeout: 15))
        device.orientation = .landscapeLeft
        let capture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        capture.name = "Landscape"
        capture.lifetime = .keepAlways
        add(capture)
        let window = app.windows.firstMatch
        XCTAssertGreaterThan(window.frame.width, window.frame.height)
        let island = app.buttons["pill.palette"]
        XCTAssertTrue(island.exists)
        XCTAssertFalse(retry.frame.intersects(island.frame))
        // A coordinate tap never scrolls the button into view for us.
        // XCTest can misreport isHittable after rotating a phone.
        XCTAssertTrue(window.frame.contains(retry.frame))
        XCTAssertGreaterThanOrEqual(retry.frame.height, 44)
        retry.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        XCTAssertTrue(retry.waitForNonExistence(timeout: 5))
    }

    func testOffline() { check("Offline") }
    func testTimeout() { check("Timeout") }
    func testOfflineGlance() { check("Offline", glance: true) }
}
