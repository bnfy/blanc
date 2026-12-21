import XCTest

final class AppStoreScreenshotsUITests: XCTestCase {
    let app = XCUIApplication()
    var folder: URL!
    var wide: Bool { UIDevice.current.userInterfaceIdiom == .pad || ProcessInfo.processInfo.environment["BLANC_WIDE"] == "1" }
    var site: XCUIElement { app.buttons["pill.palette"].firstMatch }
    var input: XCUIElement { app.textFields["island.address"].firstMatch }
    override func setUpWithError() throws {
        continueAfterFailure = false
        let path = ProcessInfo.processInfo.environment["BLANC_SHOTS_DIR"] ?? ""
        try XCTSkipIf(path.isEmpty, "Screenshots only")
        folder = URL(fileURLWithPath: path)
        if wide { XCUIDevice.shared.orientation = .landscapeLeft }
        app.launchArguments = [wide ? "-BlancUITestAppStoreIPad" : "-BlancUITestAppStore", "-AppleLanguages","(en)","-AppleLocale","en_US","-BlancUITestNoTabDrag"]
    }
    func begin(_ extra:String = "") {
        if !extra.isEmpty { app.launchArguments.append(extra) }
        app.launch()
        XCTAssertTrue(site.waitForExistence(timeout:30))
    }
    func save(_ name:String, _ pause:UInt32 = 2) throws {
        sleep(pause)
        let file = folder.appendingPathComponent(name+".png")
        if ProcessInfo.processInfo.environment["BLANC_WIDE"] == "1" {
            // Use simctl for the active inner display on dual-screen devices.
            let signal = folder.appendingPathComponent(name+".pending")
            try Data().write(to:signal)
            defer { try? FileManager.default.removeItem(at:signal) }
            for _ in 0..<60 {
                if FileManager.default.fileExists(atPath:file.path) { return }
                usleep(250000)
            }
        }
        try XCUIScreen.main.screenshot().pngRepresentation.write(to:file,options:.atomic)
    }
    func show() {
        site.tap()
        XCTAssertTrue(input.waitForExistence(timeout:10))
        sleep(2)
    }
    func enter(_ command:String) {
        input.tap()
        input.typeText(command+"\n")
    }
    func test1Cover() throws {
        begin("-BlancUITestCover")
        sleep(4)
        try save("cover",1)
        show()
        try save("cover-open")
        input.typeText("/")
        try save("commands")
    }
    func test2Browse() throws {
        begin()
        try save("page",5)
        show()
        try save("island")
        input.typeText("night")
        try save("find")
        app.buttons["Clear search"].firstMatch.tap()
        input.typeText("/space\n")
        try save("spaces",4)
    }
    func test3Wide() throws {
        try XCTSkipUnless(wide)
        begin("-BlancUITestGlance")
        try save("glance",9)
        if app.buttons["glance.keepAsSplit"].exists {
            app.buttons["glance.keepAsSplit"].tap()
            try save("split",5)
        }
    }
    func test4Devices() throws {
        begin()
        show()
        if wide {
            let hide = app.keyboards.buttons["Hide keyboard"]
            if hide.exists { hide.coordinate(withNormalizedOffset: CGVector(dx:0.5,dy:0.5)).tap();sleep(1) }
        }
        let mac = app.descendants(matching:.any).matching(NSPredicate(format:"label BEGINSWITH 'MacBook Pro ('")).firstMatch
        let panel = app.otherElements["palette.panel"].firstMatch
        for _ in 0..<5 where !(mac.exists && mac.isHittable) { panel.swipeUp() }
        XCTAssertTrue(mac.waitForExistence(timeout:6))
        mac.tap()
        sleep(2)
        panel.swipeUp()
        try save("computer")
        let anchor = panel.coordinate(withNormalizedOffset:CGVector(dx:0.64,dy:0.2))
        anchor.press(forDuration:0.06,thenDragTo:anchor.withOffset(CGVector(dx:0,dy:28)),withVelocity:.slow,thenHoldForDuration:0.4)
        try save("computer-adjusted")
    }
    func test5Grid() throws {
        begin()
        sleep(4)
        for _ in 0..<(wide ? 5 : 3) {
            site.swipeLeft()
            sleep(5)
        }
        try save("planet",2)
        app.openTabGrid()
        try save("grid",3)
    }
    func test6PrivateTab() throws {
        begin()
        show()
        enter("/private")
        sleep(2)
        if !input.exists { show() }
        enter("https://noddingoffapp.com/")
        sleep(7)
        try save("private-page")
        app.openIslandMenu()
        try save("private",3)
    }
    func test7Spaces() throws {
        begin()
        show()
        sleep(1)
        app.buttons["palette.spaces"].firstMatch.tap()
        try save("spaces-button",4)
    }
    func test8Split() throws {
        try XCTSkipUnless(wide)
        begin("-BlancUITestCompare")
        try save("compare",9)
    }
}
