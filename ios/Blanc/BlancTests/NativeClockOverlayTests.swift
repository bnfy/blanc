import XCTest
import WebKit
@testable import Blanc

@MainActor
final class NativeClockOverlayTests: XCTestCase {
    func testBundledVariableFontsProduceDistinctNativeOutlines() throws {
        for font in ["allo", "flex"] {
            let light = try XCTUnwrap(NativeClockOverlay.glyphPath(text: "12:34", fontID: font,
                size: 90, weight: 400, stretch: 98, spacing: 1))
            let heavy = try XCTUnwrap(NativeClockOverlay.glyphPath(text: "12:34", fontID: font,
                size: 90, weight: 700, stretch: 98, spacing: 1))
            XCTAssertFalse(light.isEmpty)
            XCTAssertNotEqual(light, heavy, "\(font) must retain its native variable weight axis")
        }
    }

    func testAlloIsSetAsTheForksPageSetsIt() throws {
        let font = try XCTUnwrap(NativeClockOverlay.clockFont(fontID: "allo", size: 90, weight: 450, stretch: 75))
        let axes = try XCTUnwrap(CTFontCopyVariation(font) as? [NSNumber: NSNumber])
        // ROND 50 is Allo's default, so Core Text may leave it out of the variation it reports.
        XCTAssertEqual(axes[0x524F4E44]?.doubleValue ?? 50, 50)
        XCTAssertEqual(axes[0x77676874]?.doubleValue, 450)  // wght
        XCTAssertEqual(axes[0x6F70737A]?.doubleValue, 32)   // opsz, clamped to the axis
        XCTAssertNil(axes[0x77647468], "Allo has no width axis; Height must not reach it")
        let features = try XCTUnwrap(CTFontDescriptorCopyAttribute(CTFontCopyFontDescriptor(font), kCTFontFeatureSettingsAttribute) as? [[String: Any]])
        let set = features.reduce(into: [String: Int]()) { out, f in
            if let tag = f[kCTFontOpenTypeFeatureTag as String] as? String, let v = f[kCTFontOpenTypeFeatureValue as String] as? Int { out[tag] = v }
        }
        // The page also asks for pnum, which the subset has no such feature for, so Core Text drops it.
        XCTAssertEqual(set["clig"], 0)
        XCTAssertEqual(set["calt"], 0)
        XCTAssertTrue(set["pnum"] == nil || set["pnum"] == 1)
        let flex = try XCTUnwrap(NativeClockOverlay.clockFont(fontID: "flex", size: 90, weight: 450, stretch: 75))
        XCTAssertEqual((CTFontCopyVariation(flex) as? [NSNumber: NSNumber])?[0x77647468]?.doubleValue, 75)
    }

    func testNativeMaterialClearsWhenHiddenOrNavigating() throws {
        guard #available(iOS 26.0, *) else { throw XCTSkip("Native Liquid Glass requires iOS 26") }
        let tab = TabModel(url: URL(string: "about:blank")!)
        let data: [String: Any] = ["text": "12:34", "font": "allo", "x": 0.0, "y": 80.0,
            "width": 300.0, "height": 100.0, "size": 80.0, "weight": 500.0, "stretch": 98.0]
        XCTAssertTrue(tab.nativeClock.render(data, in: tab.webView))
        XCTAssertTrue(tab.nativeClock.isVisible)
        XCTAssertFalse(tab.nativeClock.render(nil, in: tab.webView))
        XCTAssertFalse(tab.nativeClock.isVisible)
        XCTAssertTrue(tab.nativeClock.render(data, in: tab.webView))
        // Until the next page commits the Start Page is still showing (a load
        // can fail before it commits), so its clock stays until then.
        tab.navigationDelegate.webView(tab.webView, didStartProvisionalNavigation: nil)
        XCTAssertTrue(tab.nativeClock.isVisible)
        tab.navigationDelegate.webView(tab.webView, didCommit: nil)
        XCTAssertFalse(tab.nativeClock.isVisible)
    }
}
