import XCTest

/// What every Settings test shares. The tests sit in one class per area because
/// Xcode runs classes, not single tests, side by side: as one class they were
/// the longest wait in CI. Keep a class under about two minutes.
class SettingsUITestCase: XCTestCase {
    fileprivate var app: XCUIApplication!
    /// Extra launch arguments, for a class that needs a page to be open.
    fileprivate var seed: [String] { [] }
    override func setUp() {
        continueAfterFailure = false
        launch(reset: true)
    }
    fileprivate func launch(reset: Bool, language: String = "en", locale: String = "en_US", extra: [String] = []) {
        app = XCUIApplication()
        app.launchArguments = ["-BlancUITestSettings", "-AppleLanguages", "(\(language))", "-AppleLocale", locale]
            + (reset ? ["-BlancUITestSettingsReset"] : []) + seed + extra
        app.launch()
    }
    fileprivate func open(_ command: String = "/settings") {
        let pill = app.buttons["pill.palette"]
        XCTAssertTrue(pill.appears(within: 15))
        pill.tap()
        let input = app.textFields["island.address"]
        XCTAssertTrue(input.appears(within: 5))
        input.tap(); input.typeText(command + "\n")
        // 15 s like the launch wait: right after a relaunch, a busy CI
        // simulator has taken over 5 s to show Settings.
        XCTAssertTrue(app.navigationBars[command == "/sync" ? "Sync" : "Settings"].appears(within: 15))
    }
    fileprivate func tap(_ id: String) {
        let element = app.descendants(matching: .any).matching(identifier: id).firstMatch
        XCTAssertTrue(app.reveal(element), id)
        element.tap()
    }
    /// Light, System or Dark, from the segmented Appearance control.
    fileprivate func chooseAppearance(_ name: String) {
        let control = app.segmentedControls["settings.appearanceMode"]
        XCTAssertTrue(app.reveal(control), "settings.appearanceMode")
        control.buttons[name].tap()
    }
    fileprivate func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name; attachment.lifetime = .keepAlways; add(attachment)
    }
}

/// Opening Settings, and choices that outlive a relaunch.
final class SettingsUITests: SettingsUITestCase {
    func testPaletteOpensSettingsAndChoicesPersist() {
        let pill = app.buttons["pill.palette"]
        XCTAssertTrue(pill.appears(within: 15))
        let initialLabel = pill.label
        pill.tap()
        let shortcut = app.buttons["palette.settings"]
        XCTAssertTrue(shortcut.appears(within: 5)); shortcut.tap()
        XCTAssertTrue(app.navigationBars["Settings"].appears(within: 5))
        capture("Native Settings — root")
        tap("settings.searchEngine"); app.buttons["Kagi"].tap()
        chooseAppearance("Dark")
        capture("Native Settings — dark")
        tap("settings.done")
        XCTAssertEqual(pill.label, initialLabel, "Settings isn't a tab")
        app.terminate(); launch(reset: false)
        open()
        XCTAssertTrue(app.staticTexts["Kagi"].exists)
        let control = app.segmentedControls["settings.appearanceMode"]
        XCTAssertTrue(app.reveal(control))
        XCTAssertTrue(control.buttons["Dark"].isSelected)
    }
}

/// Settings → Privacy, and the Island's way back to it.
final class SettingsPrivacyUITests: SettingsUITestCase {
    /// A web page, so the Sunrise menu has a site to talk about.
    fileprivate override var seed: [String] { ["-BlancUITestFavorites"] }

    func testSiteProtectionFollowsTheAllowedListAndGlobalSwitch() {
        open(); tap("settings.privacy")
        let protection = app.switches["settings.siteProtection"]
        XCTAssertTrue(protection.appears(within: 5))
        XCTAssertEqual(protection.value as? String, "1")
        capture("Site protection — on")
        protection.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        let remove = app.buttons["Remove site: example.com"]
        XCTAssertTrue(remove.appears(within: 5))
        XCTAssertEqual(protection.value as? String, "0")
        capture("Site protection — allowed")
        let blocker = app.switches["settings.blocker"]
        blocker.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertFalse(protection.isEnabled)
        XCTAssertTrue(remove.exists)
        blocker.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertEqual(protection.value as? String, "0")
        remove.tap()
        XCTAssertEqual(protection.value as? String, "1")
    }

    func testClearingDataAllowedSitesAndTheWayBackFromTheIsland() {
        open(); tap("settings.privacy")
        tap("settings.clearSiteData")
        let alert = app.alerts.firstMatch
        XCTAssertTrue(alert.appears(within: 5))
        alert.buttons["Cancel"].tap()
        XCTAssertFalse(app.staticTexts["settings.clearSiteData.done"].exists)
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH 'Removes cookies, cache, and site data'")).firstMatch.appears(within: 5))
        tap("settings.clearSiteData")
        XCTAssertTrue(alert.appears(within: 5))
        capture("Native Settings — clear site data")
        alert.buttons["Clear cookies, cache & site data"].tap()
        XCTAssertTrue(app.staticTexts["settings.clearSiteData.done"].appears(within: 5))
        // A second clear starts fresh: the old "Cleared." goes when it is asked for.
        tap("settings.clearSiteData")
        XCTAssertTrue(alert.appears(within: 5))
        alert.buttons["Cancel"].tap()
        XCTAssertFalse(app.staticTexts["settings.clearSiteData.done"].exists)

        tap("settings.site")
        app.textFields["settings.site"].typeText("https://www.example.net/path")
        tap("settings.addSite")
        XCTAssertTrue(app.staticTexts["example.net"].appears(within: 5))
        capture("Native Settings — allowed site")
        app.buttons["Remove site: example.net"].tap()
        XCTAssertTrue(app.buttons["Remove site: example.net"].waitForNonExistence(timeout: 5))

        let blocker = app.switches["settings.blocker"]
        XCTAssertTrue(app.reveal(blocker))
        XCTAssertEqual(blocker.value as? String, "1", "on by default")
        blocker.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
        XCTAssertEqual(blocker.value as? String, "0")
        tap("settings.done")
        // With blocking off everywhere, the Sunrise menu offers the way back.
        app.openIslandMenu()
        capture("Native Settings — Sunrise menu, blocking off")
        let settings = app.buttons["Blocking settings"]
        XCTAssertTrue(settings.appears(within: 5)); settings.tap()
        XCTAssertTrue(app.navigationBars["Privacy"].appears(within: 5))
        tap("settings.done")
        XCTAssertTrue(app.buttons["island.menu"].appears(within: 5))
    }
}

/// Settings → Sync.
final class SettingsSyncUITests: SettingsUITestCase {
    /// Pair with your Blanc leads (design 2026-10-28 §7.1); a simulator has no
    /// camera to scan with, so it lands on the code field with a hint. A code
    /// that fails leaves the form ready for another try.
    func testPairingRetriesAFailedCodeThenConnectsAndDisconnects() {
        open("/sync")
        let pair = app.buttons["settings.pairWithBlanc"]
        XCTAssertTrue(pair.appears(within: 5))
        let field = app.descendants(matching: .any)["settings.syncCode"]
        XCTAssertFalse(field.exists, "other ways wait one level deeper")
        XCTAssertFalse(app.descendants(matching: .any)["settings.deviceName"].exists, "nothing of the connected state while Sync is off")
        XCTAssertFalse(app.buttons["settings.syncNow"].exists)
        capture("Native Settings — Sync off, Pair with your Blanc")
        pair.tap()
        XCTAssertTrue(field.appears(within: 5))
        XCTAssertTrue(app.staticTexts["Type the code shown on your computer."].exists)
        // Further down the list; on a shorter screen it isn't built yet.
        XCTAssertTrue(app.reveal(app.descendants(matching: .any)["settings.syncHandle"]), "the passphrase path is there too")

        // Up a little, so the keyboard leaves Connect in view.
        app.collectionViews.firstMatch.swipeUp()
        XCTAssertTrue(app.reveal(field))
        let input = app.textFields["settings.syncCode"]
        // A broken recovery code fails at once. A wrong pairing code would first
        // go through the real key derivation, half a minute in a debug build.
        let broken = "blanc-sync:x"
        input.tap(); input.typeText(broken)
        XCTAssertTrue(app.buttons["settings.connect"].wait(for: \.isEnabled, toEqual: true, timeout: 5))
        tap("settings.connect")
        // Connect is off while it asks. The error stays next to the retry action.
        XCTAssertTrue(app.buttons["settings.connect"].wait(for: \.isEnabled, toEqual: true, timeout: 15))
        XCTAssertTrue(app.reveal(app.staticTexts["settings.syncError"], timeout: 1), "it says what went wrong")
        capture("Native Settings — Sync error")
        XCTAssertTrue(app.reveal(app.buttons["settings.connect"]))
        XCTAssertTrue(app.buttons["settings.connect"].isEnabled, "the code stays, to try again")
        XCTAssertEqual(input.value as? String, broken)
        // At the text's end: a tap in the middle can put the cursor before it.
        input.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5)).tap()
        input.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: broken.count) + "K7MR4PX")
        XCTAssertFalse(app.buttons["settings.connect"].isEnabled)
        input.typeText("2")
        XCTAssertEqual(input.value as? String, "K7MR-4PX2")
        XCTAssertFalse(app.staticTexts["settings.syncError"].exists)
        capture("Native Settings — Sync entry")
        let keyboard = app.keyboards.firstMatch
        if UIDevice.current.userInterfaceIdiom == .pad && app.frame.width > app.frame.height && keyboard.exists {
            XCTAssertLessThanOrEqual(app.buttons["settings.connect"].frame.maxY, keyboard.frame.minY - 44,
                                     "Connect clears the keyboard and iPad input assistant")
        }
        tap("settings.connect")
        // Connecting rebuilds the list; on a short sheet the name row can end up
        // above the part that's shown.
        XCTAssertTrue(app.reveal(app.textFields["settings.deviceName"], timeout: 20), app.debugDescription)
        capture("Native Settings — Sync connected")
        app.swipeUp()
        tap("settings.disconnect")
        XCTAssertTrue(app.alerts.firstMatch.appears(within: 5))
        app.alerts.buttons["Cancel"].tap()
        XCTAssertTrue(app.switches["settings.shareTabs"].exists)
        tap("settings.disconnect"); app.alerts.buttons["Disconnect"].tap()
        XCTAssertTrue(app.buttons["settings.pairWithBlanc"].appears(within: 10))
    }
}

/// Settings in another language, at the largest text size. German is likely
/// the longest, so pull requests look at that one; the nightly run looks at the
/// rest (`SettingsNightlyUITests`).
final class SettingsLanguageUITests: SettingsUITestCase {
    override func setUp() { continueAfterFailure = false }
    func testGermanAtTheLargestTextSize() { checkLargeText("de", title: "Einstellungen") }
}

private extension SettingsUITestCase {
    func checkLargeText(_ language: String, title: String) {
        launch(reset: true, language: language, locale: language,
               extra: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"])
        let pill = app.buttons["pill.palette"]
        XCTAssertTrue(pill.appears(within: 15), language); pill.tap()
        let input = app.textFields["island.address"]
        XCTAssertTrue(input.appears(within: 5), language)
        input.tap(); input.typeText("/settings\n")
        XCTAssertTrue(app.buttons["settings.done"].appears(within: 5), language)
        XCTAssertTrue(app.buttons["settings.done"].isHittable, language)
        XCTAssertTrue(app.navigationBars[title].exists, "\(language): \(title)")
        XCTAssertTrue(app.descendants(matching: .any)["settings.searchEngine"].exists, language)
        capture("Native Settings — \(language), accessibility text")
    }
}

/// Settings → Appearance: Light, System or Dark, and the eight-theme grid.
final class SettingsAppearanceUITests: SettingsUITestCase {
    func testThemesApplyAndControlsStayReadable() {
        open()
        // A dropdown's value and a switch stay readable when the theme changes with
        // Settings open. Dark then Light: one of them differs from the system's.
        for theme in ["Dark", "Light", "Dark"] {
            chooseAppearance(theme)
            sleep(2)
            let value = app.descendants(matching: .any)["settings.searchEngine"].screenshot().image
            XCTAssertGreaterThan(value.contrast(inRightFraction: 0.45), 0.35, "\(theme): the search engine's value")
        }
        let toggle = app.descendants(matching: .any)["settings.islandTuck"].screenshot().image
        XCTAssertGreaterThan(toggle.saturation(inRightFraction: 0.2), 0.12, "a switch that's on isn't white on white")

        // Every theme has a tile named for it.
        let names: KeyValuePairs = [
            "champagne": "Champagne", "golden": "Blanc", "monochrome": "Monochrome", "midnight": "Midnight",
            "sage": "Sage", "terracotta": "Terracotta", "obsidian": "Obsidian", "muted-blues": "Muted Blues"]
        for (id, name) in names {
            let tile = app.buttons["settings.visualTheme.\(id)"]
            XCTAssertTrue(app.reveal(tile, timeout: 10), id)
            XCTAssertEqual(tile.label, name)
        }
        let sage = app.buttons["settings.visualTheme.sage"]
        XCTAssertTrue(app.reveal(sage))
        XCTAssertFalse(sage.isSelected)
        sage.tap()
        XCTAssertTrue(sage.isSelected)
        XCTAssertFalse(app.buttons["settings.visualTheme.champagne"].isSelected)
        tap("settings.done")
        let probe = app.descendants(matching: .any).matching(identifier: "debug.visualTheme").firstMatch
        XCTAssertTrue(probe.appears(within: 5))
        XCTAssertEqual(probe.value as? String, "sage")
    }
}

/// Slow looks that unit tests mostly cover: a real icon change, which iOS
/// confirms with its own alert, and Settings in the other languages. ios.yml
/// sets BLANC_NIGHTLY_UI for the scheduled run and for one started by hand.
final class SettingsNightlyUITests: SettingsUITestCase {
    override func setUpWithError() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["BLANC_NIGHTLY_UI"] == "1", "runs nightly")
    }
    override func setUp() { continueAfterFailure = false }

    func testOtherLanguagesAtTheLargestTextSize() {
        for (language, title) in [("es", "Configuración"), ("fr", "Réglages"), ("it", "Impostazioni"), ("pt-BR", "Configurações")] {
            checkLargeText(language, title: title)
            app.terminate()
        }
    }
    /// iOS confirms every icon change with its own alert, shown by SpringBoard.
    private func dismissIconChangedNotice(_ id: String) {
        // It can come from either, and on a busy CI simulator it can take
        // more than 5 s, so both are watched for one longer window. XCTest
        // can also dismiss it itself, as an interruption of the tap that
        // asked for the change (CI, iOS 26.5, 2026-11-03): then the choice
        // shows with no alert left to dismiss.
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let buttons = [springboard.alerts.buttons["OK"], app.alerts.buttons["OK"]]
        let deadline = Date().addingTimeInterval(20)
        while Date() < deadline {
            for ok in buttons where ok.waitForExistence(timeout: 1) && ok.isHittable {
                ok.tap()
                // A recorded tap can leave this system alert onscreen. Wait
                // for dismissal before checking the selection, and only tap
                // again if the confirmation is still there.
                if ok.waitForNonExistence(timeout: 2) { return }
            }
            if appIcon(id).isSelected, !springboard.alerts.firstMatch.exists,
               !app.alerts.firstMatch.exists { return }
        }
        XCTFail("iOS did not confirm the icon change")
    }
    private func appIcon(_ id: String) -> XCUIElement { app.buttons["appIcon.\(id)"] }
    func testAppIconPicker() {
        let ids = ["blanc-2", "sunrise", "sunrise-amber-glass", "sunrise-bronze", "sunrise-gold", "sunrise-dawn", "sunrise-dark", "sunrise-spectrum",
                   "sunrise-amber"]
        launch(reset: true)
        open()
        tap("settings.appIcon")
        XCTAssertTrue(appIcon("blanc-2").appears(within: 5))
        capture("Native Settings — App icon")
        // Settings loads rows lazily below the fold on smaller iPhones.
        var selected: [String] = []
        for id in ids {
            let icon = appIcon(id)
            XCTAssertTrue(app.reveal(icon), id)
            if icon.isSelected { selected.append(id) }
        }
        XCTAssertEqual(selected, ["blanc-2"])
        XCTAssertTrue(app.reveal(appIcon("sunrise-amber-glass")))
        appIcon("sunrise-amber-glass").tap()
        dismissIconChangedNotice("sunrise-amber-glass")
        XCTAssertTrue(appIcon("sunrise-amber-glass").waitForSelection(timeout: 15))
        app.terminate(); launch(reset: false)
        open(); tap("settings.appIcon")
        XCTAssertTrue(appIcon("sunrise-amber-glass").waitForSelection(), "the choice survives a relaunch")
        appIcon("blanc-2").tap()
        dismissIconChangedNotice("blanc-2")
        XCTAssertTrue(appIcon("blanc-2").waitForSelection(timeout: 15))
        XCTAssertFalse(appIcon("sunrise-amber-glass").isSelected)
    }
}

private extension UIImage {
    /// RGB values, 0 to 1, of the image's right-hand part.
    private func pixels(inRightFraction fraction: CGFloat) -> [(r: Double, g: Double, b: Double)] {
        guard let image = cgImage else { return [] }
        let width = image.width, height = image.height
        var bytes = [UInt8](repeating: 0, count: width * height * 4)
        let context = CGContext(data: &bytes, width: width, height: height, bitsPerComponent: 8, bytesPerRow: width * 4,
                                space: CGColorSpaceCreateDeviceRGB(),
                                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        context?.draw(image, in: CGRect(x: 0, y: 0, width: width, height: height))
        var result: [(r: Double, g: Double, b: Double)] = []
        for y in stride(from: 0, to: height, by: 2) {
            for x in stride(from: Int(CGFloat(width) * (1 - fraction)), to: width, by: 2) {
                let i = (y * width + x) * 4
                result.append((Double(bytes[i]) / 255, Double(bytes[i + 1]) / 255, Double(bytes[i + 2]) / 255))
            }
        }
        return result
    }

    /// How far apart the lightest and darkest pixels are.
    func contrast(inRightFraction fraction: CGFloat) -> Double {
        let luma = pixels(inRightFraction: fraction).map { 0.2126 * $0.r + 0.7152 * $0.g + 0.0722 * $0.b }
        return (luma.max() ?? 0) - (luma.min() ?? 0)
    }

    /// The most colorful pixel: 0 for gray.
    func saturation(inRightFraction fraction: CGFloat) -> Double {
        pixels(inRightFraction: fraction).map { max($0.r, $0.g, $0.b) - min($0.r, $0.g, $0.b) }.max() ?? 0
    }
}

private extension XCUIElement {
    func waitForSelection(timeout: TimeInterval = 5) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if isSelected { return true }
            RunLoop.current.run(until: Date().addingTimeInterval(0.1))
        }
        return isSelected
    }
}
