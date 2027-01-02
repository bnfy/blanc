import WebKit
import XCTest
@testable import Blanc

@MainActor
final class GlanceEventTests: XCTestCase {
    private final class Loaded: NSObject, WKNavigationDelegate {
        let done: () -> Void
        init(_ done: @escaping () -> Void) { self.done = done }
        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { done() }
    }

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

    func testIntroIsInteractiveEvenBeforeTheFormerLaunchDate() async throws {
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(BlancSchemeHandler(), forURLScheme: "blanc")
        // Pin only this test page to a date before the old teaser ended.
        config.userContentController.addUserScript(WKUserScript(
            source: "Date.now = () => new Date(2026, 11, 30).getTime();",
            injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 700), configuration: config)
        let finished = expectation(description: "The Glance page finished loading")
        let loaded = Loaded { finished.fulfill() }
        view.navigationDelegate = loaded
        view.load(URLRequest(url: TabsManager.glanceIntroURL))
        // On a busy Mac the page's web process can take more than five seconds
        // to start. Never go on without the page: the scripts below would run in
        // the empty document and report a missing variable instead.
        guard await XCTWaiter().fulfillment(of: [finished], timeout: 60) == .completed else {
            return XCTFail("The Glance page did not finish loading in a minute")
        }
        withExtendedLifetime(loaded) {} // the web view holds its delegate weakly
        let interactive = try await view.evaluateJavaScript("""
            const visible = selector => document.querySelector(selector).getClientRects().length > 0;
            const night = document.querySelector('#night');
            const ready = visible('#night') && visible('.card') && !night.checked;
            night.click();
            document.documentElement.dataset.presentation = 'tab';
            document.dispatchEvent(new Event('visibilitychange'));
            ready && visible('.tab') && visible('#night') && night.checked
            """) as? Bool
        XCTAssertEqual(interactive, true)
    }
}
