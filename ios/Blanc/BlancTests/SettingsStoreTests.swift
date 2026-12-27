import XCTest
import SwiftUI
@testable import Blanc

final class SettingsStoreTests: XCTestCase {
    private func tmpDir() -> URL {
        FileManager.default.temporaryDirectory
            .appendingPathComponent("SettingsStoreTests-\(UUID().uuidString)")
    }

    private func writeJSON(_ dict: [String: Any], to dir: URL) {
        try! FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let data = try! JSONSerialization.data(withJSONObject: dict)
        try! data.write(to: dir.appendingPathComponent("settings.json"))
    }

    func testDefaultsOnMissingFile() {
        let store = SettingsStore(directory: tmpDir())
        XCTAssertEqual(store.theme, BlancSettingsDefaults.theme)
        XCTAssertEqual(store.searchEngine, BlancSettingsDefaults.searchEngine)
        XCTAssertEqual(store.adblockEnabled, BlancSettingsDefaults.adblockEnabled)
    }

    func testLoadsFromDisk() {
        let dir = tmpDir()
        writeJSON(["theme": "dark", "searchEngine": "brave", "adblockEnabled": false], to: dir)
        let store = SettingsStore(directory: dir)
        XCTAssertEqual(store.theme, .dark)
        XCTAssertEqual(store.searchEngine, .brave)
        XCTAssertEqual(store.adblockEnabled, false)
    }

    func testVisualThemeDefaultsToBlanc() {
        XCTAssertEqual(SettingsStore(directory: tmpDir()).visualTheme, .golden)
        XCTAssertEqual(BlancSettingsDefaults.visualTheme, .golden)
    }

    func testChampagneUpgradesOnceIncludingTheLaunchFrame() throws {
        let dir = tmpDir()
        writeJSON(["visualTheme": "champagne", "theme": "dark"], to: dir)
        XCTAssertEqual(SettingsStore.savedAppearance(directory: dir).visualTheme, .golden)
        let store = SettingsStore(directory: dir)
        XCTAssertEqual(store.visualTheme, .golden)
        let saved = try Data(contentsOf: store.testFileURL)
        let dict = try XCTUnwrap(JSONSerialization.jsonObject(with: saved) as? [String: Any])
        XCTAssertEqual(dict["visualTheme"] as? String, "golden")
        XCTAssertEqual(dict["blancThemeMigrated"] as? Bool, true)
        XCTAssertEqual(dict.count, 3)
        XCTAssertEqual(SettingsStore(directory: dir).visualTheme, .golden)
        store.update(visualTheme: .champagne)
        store.flush()
        XCTAssertEqual(SettingsStore.savedAppearance(directory: dir).visualTheme, .champagne)
        XCTAssertEqual(SettingsStore(directory: dir).visualTheme, .champagne)
        XCTAssertEqual(SettingsStore(directory: dir).theme, .dark)
    }

    func testVisualThemeSurvivesRelaunch() throws {
        let dir = tmpDir()
        let store = SettingsStore(directory: dir)
        store.update(visualTheme: .sage)
        store.flush()
        XCTAssertEqual(SettingsStore(directory: dir).visualTheme, .sage)
        let data = try Data(contentsOf: store.testFileURL)
        let dict = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(dict["visualTheme"] as? String, "sage")
    }

    /// A theme this build doesn't know (a newer app wrote it) stays on disk
    /// and isn't applied, until the person picks one here.
    func testUnknownStoredVisualThemeIsKeptNotApplied() throws {
        let dir = tmpDir()
        writeJSON(["visualTheme": "aurora"], to: dir)
        let store = SettingsStore(directory: dir)
        XCTAssertEqual(store.visualTheme, .golden)
        store.update(adblockEnabled: false)
        store.flush()
        let data = try Data(contentsOf: store.testFileURL)
        let dict = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(dict["visualTheme"] as? String, "aurora")
        store.update(visualTheme: .midnight)
        store.flush()
        let data2 = try Data(contentsOf: store.testFileURL)
        let dict2 = try XCTUnwrap(JSONSerialization.jsonObject(with: data2) as? [String: Any])
        XCTAssertEqual(dict2["visualTheme"] as? String, "midnight")
    }

    func testRoundTrip() {
        let dir = tmpDir()
        let store = SettingsStore(directory: dir)
        store.update(theme: .dark, searchEngine: .google, adblockEnabled: false)
        store.flush()

        let store2 = SettingsStore(directory: dir)
        XCTAssertEqual(store2.theme, .dark)
        XCTAssertEqual(store2.searchEngine, .google)
        XCTAssertEqual(store2.adblockEnabled, false)
    }

    /// The Island tucks on scroll unless the person turns it off; the choice
    /// survives a relaunch.
    func testIslandTuckIsOnByDefaultAndPersistsWhenOff() {
        let dir = tmpDir()
        let store = SettingsStore(directory: dir)
        XCTAssertTrue(store.islandTucksOnScroll)
        store.update(islandTucksOnScroll: false)
        store.flush()
        XCTAssertFalse(SettingsStore(directory: dir).islandTucksOnScroll)
    }

    /// Back and Forward are always on the Island now, so the old switch's saved
    /// value goes at the next save, while keys from a newer build still stay.
    /// Back and Forward are on the iPhone Island until the person turns them
    /// off; the choice survives a relaunch.
    func testIslandBackForwardIsOnByDefaultAndPersistsWhenOff() {
        let dir = tmpDir()
        let store = SettingsStore(directory: dir)
        XCTAssertTrue(store.islandBackForward)
        store.update(islandBackForward: false)
        store.flush()
        XCTAssertFalse(SettingsStore(directory: dir).islandBackForward)
    }

    /// The old switch was off by default and saved that way, so its value is
    /// dropped rather than carried over: those phones get the arrows too.
    func testTheRetiredBackAndForwardSwitchIsDroppedOnSave() throws {
        let dir = tmpDir()
        writeJSON(["islandHistoryButtons": false, "aNewerKey": 1], to: dir)
        let store = SettingsStore(directory: dir)
        XCTAssertTrue(store.islandBackForward)
        store.update(islandTucksOnScroll: false)
        store.flush()
        let data = try Data(contentsOf: dir.appendingPathComponent("settings.json"))
        let saved = try XCTUnwrap(JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertNil(saved["islandHistoryButtons"])
        XCTAssertEqual(saved["aNewerKey"] as? Int, 1)
    }

    /// The Island sits along the bottom unless the person moves it to the top;
    /// an unknown saved value falls back to the bottom.
    func testIslandPositionDefaultsToBottomAndPersists() {
        let dir = tmpDir()
        let store = SettingsStore(directory: dir)
        XCTAssertEqual(store.islandPosition, .bottom)
        store.update(islandPosition: .top)
        store.flush()
        XCTAssertEqual(SettingsStore(directory: dir).islandPosition, .top)

        let other = tmpDir()
        writeJSON(["islandPosition": "left"], to: other)
        XCTAssertEqual(SettingsStore(directory: other).islandPosition, .bottom)
    }

    func testFirstEverSaveCreatesFile() {
        // Regression guard: a first-run save must CREATE settings.json, not throw
        // because the destination doesn't exist yet. `.atomic` handles create.
        let dir = tmpDir()
        let store = SettingsStore(directory: dir)
        store.update(theme: .dark)
        store.flush()

        let path = dir.appendingPathComponent("settings.json").path
        XCTAssertTrue(FileManager.default.fileExists(atPath: path),
                      "the very first save must create the file")
        let store2 = SettingsStore(directory: dir)
        XCTAssertEqual(store2.theme, .dark)
    }

    func testUnknownKeysPreserved() {
        let dir = tmpDir()
        writeJSON(["theme": "light", "futureKey": 42, "anotherFuture": "hello"], to: dir)
        let store = SettingsStore(directory: dir)
        store.update(theme: .dark)
        store.flush()

        let data = try! Data(contentsOf: dir.appendingPathComponent("settings.json"))
        let dict = try! JSONSerialization.jsonObject(with: data) as! [String: Any]
        XCTAssertEqual(dict["futureKey"] as? Int, 42)
        XCTAssertEqual(dict["anotherFuture"] as? String, "hello")
        XCTAssertEqual(dict["theme"] as? String, "dark")
    }

    func testCorruptFileFallsBackToDefaults() {
        let dir = tmpDir()
        try! FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try! "not json".data(using: .utf8)!.write(to: dir.appendingPathComponent("settings.json"))
        let store = SettingsStore(directory: dir)
        XCTAssertEqual(store.theme, BlancSettingsDefaults.theme)
    }

    func testInvalidEnumValueFallsBackToDefault() {
        let dir = tmpDir()
        writeJSON(["theme": "neon", "searchEngine": "altavista"], to: dir)
        let store = SettingsStore(directory: dir)
        XCTAssertEqual(store.theme, BlancSettingsDefaults.theme)
        XCTAssertEqual(store.searchEngine, BlancSettingsDefaults.searchEngine)
    }
}

final class LaunchPlaceholderTests: XCTestCase {
    func testChosenDarkOnALightSystemIsDark() {
        let style = launchPlaceholderStyle(preference: .dark, visualTheme: .sage, systemScheme: .light)
        XCTAssertEqual(style.scheme, .dark)
        XCTAssertEqual(style.background, BrowserStyle(scheme: .dark, visualTheme: .sage).background)
    }

    func testChosenLightOnADarkSystemIsLight() {
        XCTAssertEqual(launchPlaceholderStyle(preference: .light, visualTheme: .champagne, systemScheme: .dark).scheme, .light)
    }

    func testSystemFollowsTheSystem() {
        XCTAssertEqual(launchPlaceholderStyle(preference: .system, visualTheme: .champagne, systemScheme: .dark).scheme, .dark)
        XCTAssertEqual(launchPlaceholderStyle(preference: .system, visualTheme: .champagne, systemScheme: .light).scheme, .light)
    }

    func testSavedAppearanceReadsTheFileWithoutAStore() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("Launch-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        try Data(#"{"theme":"dark","visualTheme":"sage"}"#.utf8).write(to: dir.appendingPathComponent("settings.json"))
        let saved = SettingsStore.savedAppearance(directory: dir)
        XCTAssertEqual(saved.theme, .dark)
        XCTAssertEqual(saved.visualTheme, .sage)
        XCTAssertEqual(SettingsStore.savedAppearance(directory: dir.appendingPathComponent("none")).theme, BlancSettingsDefaults.theme)
    }
}
