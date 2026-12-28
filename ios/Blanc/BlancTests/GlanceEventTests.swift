import WebKit
import XCTest
@testable import Blanc

@MainActor
final class GlanceEventTests: XCTestCase {
    func testWideCardKeepsButtonInstructionsAcrossReloads() async throws {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BlancSchemeHandler(), forURLScheme: "blanc")
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 650, height: 900), configuration: config)
        let delegate = TabNavigationDelegate()
        view.navigationDelegate = delegate
        delegate.setGlancePresentation(.wide, in: view)
        let finished = expectation(description: "Both documents finished")
        finished.expectedFulfillmentCount = 2
        delegate.onFinish = { _ in finished.fulfill() }
        view.load(URLRequest(url: TabsManager.glanceIntroURL))
        for _ in 0..<100 {
            if (try? await view.evaluateJavaScript("document.documentElement.dataset.presentation")) as? String == "wide" { break }
            try await Task.sleep(for: .milliseconds(50))
        }
        view.reload()
        await fulfillment(of: [finished], timeout: 10)
        let layout = try await view.evaluateJavaScript("document.documentElement.dataset.presentation") as? String
        XCTAssertEqual(layout, "wide")
    }

    /// Run the real page with a controllable clock. A detached WebKit view
    /// normally reports itself as hidden, so simulate returning to the tab too.
    func testLaunchInAnOpenCardAndOnReturnToAnExistingTab() async throws {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BlancSchemeHandler(), forURLScheme: "blanc")
        config.userContentController.addUserScript(WKUserScript(source: """
            const midnight = new Date(2027, 0, 19).getTime();
            let now = midnight - 1;
            Date.now = () => now;
            let hidden = false;
            Object.defineProperty(document, 'hidden', {get: () => hidden});
            let wake, delay;
            const schedule = window.setTimeout.bind(window);
            window.setTimeout = (callback, ms, ...args) => {
              if (ms !== 1) return schedule(callback, ms, ...args);
              wake = callback;
              delay = ms;
            };
            function visible(selector) {
              return document.querySelector(selector).getClientRects().length > 0;
            }
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 700), configuration: config)
        view.load(URLRequest(url: TabsManager.glanceIntroURL))
        for _ in 0..<100 {
            if !view.isLoading, view.url == TabsManager.glanceIntroURL { break }
            try await Task.sleep(for: .milliseconds(50))
        }
        let before = try await view.evaluateJavaScript("""
            delay === 1 && visible('.teaser') && !visible('.intro') && !visible('#night')
            """) as? Bool
        XCTAssertEqual(before, true)
        let atLaunch = try await view.evaluateJavaScript("""
            now = midnight;
            wake();
            !visible('.teaser') && visible('.intro') && visible('#night')
            """) as? Bool
        XCTAssertEqual(atLaunch, true)
        let resumed = try await view.evaluateJavaScript("""
            document.documentElement.dataset.presentation = 'tab';
            now = midnight - 1;
            hidden = true;
            document.dispatchEvent(new Event('visibilitychange'));
            const wasTeaser = visible('.teaser') && !visible('.tab');
            now = midnight + 1000;
            hidden = false;
            document.dispatchEvent(new Event('visibilitychange'));
            wasTeaser && visible('.tab') && visible('#night') && !visible('.teaser')
            """) as? Bool
        XCTAssertEqual(resumed, true)
    }
}
