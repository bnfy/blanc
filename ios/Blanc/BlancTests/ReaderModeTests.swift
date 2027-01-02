import XCTest
import SwiftUI
import WebKit
import UIKit
@testable import Blanc

@MainActor
final class ReaderModeTests: XCTestCase {
    func testMobileReadingLayoutAndAppearance() async throws {
        let article: [String: Any] = [
            "title": "The city before it wakes", "byline": "Mika Reyes",
            "publishedTime": "2026-06-08T09:00:00.000Z", "images": [String](),
            "content": """
                <p>At five in the morning, the only sound on the block is the soft clatter of a baker rolling a rack of bread to the door.</p>
                <p>I’ve walked this street for years. Until today I’d never noticed the blue tiles above the windows, or the two small birds painted on the sign next door.</p>
                <h2>A different pace</h2>
                <p>There’s a short stretch of time when the traffic lights change for no one. That’s when I like to go out.</p>
                <blockquote><p>To see a familiar place again, try arriving at a different hour.</p></blockquote>
                <h6>Postscript</h6>
                <p>By six, the first bus is turning the corner. Someone waves to the driver. The bakery is open.</p>
                """
        ]
        var saved = ReaderAppearance()
        var exited = false
        let reader = ReaderController(article: article, sourceURL: try XCTUnwrap(URL(string: "https://fieldnotes.example/city")),
                                      appearance: saved, saveAppearance: { saved = $0 },
                                      onExit: { exited = true }, openLink: { _, _ in })
        let web = try XCTUnwrap(reader.webView)
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        let wide = scene.traitCollection.userInterfaceIdiom == .pad
        window.frame = CGRect(x: 0, y: 0, width: wide ? 820 : 390, height: wide ? 1080 : 780)
        let controller = UIViewController()
        controller.view.addSubview(web)
        window.rootViewController = controller
        window.makeKeyAndVisible()
        defer { window.isHidden = true; reader.dispose() }
        controller.view.layoutIfNeeded()
        web.frame = controller.view.safeAreaLayoutGuide.layoutFrame
        let safe = EdgeInsets(top: 24, leading: 12, bottom: 20, trailing: 0)
        for edge in [VerticalEdge.top, .bottom] {
            WebView.reserveIsland(60, at: edge, in: web, safeArea: safe, direction: .leftToRight)
            XCTAssertEqual(web.scrollView.contentInset.top, edge == .top ? 60 : 0)
            XCTAssertEqual(web.scrollView.contentInset.bottom, edge == .bottom ? 60 : 0)
            if #available(iOS 26.0, *) {
                XCTAssertEqual(web.obscuredContentInsets.top, edge == .top ? 84 : 24)
                XCTAssertEqual(web.obscuredContentInsets.bottom, edge == .bottom ? 80 : 20)
                XCTAssertEqual(web.obscuredContentInsets.left, 12)
            }
        }
        // Split panes already exclude the Island and the safe area.
        WebView.reserveIsland(0, at: .bottom, in: web, safeArea: .init(), direction: .leftToRight)
        if #available(iOS 26.0, *) { XCTAssertEqual(web.obscuredContentInsets, .zero) }

        for _ in 0..<80 {
            if (try? await web.evaluateJavaScript("!!document.getElementById('title')?.textContent")) as? Bool == true { break }
            try await Task.sleep(for: .milliseconds(100))
        }
        func verify(_ expression: String, line: UInt = #line) async throws {
            let ok = try await web.callAsyncJavaScript("""
                await document.fonts.ready;
                await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
                return \(expression);
                """, arguments: [:], in: nil, contentWorld: .page)
            XCTAssertEqual(ok as? Bool, true, expression, line: line)
        }
        func capture(_ name: String) async throws {
            let shot = try await web.takeSnapshot(configuration: nil)
            let attachment = XCTAttachment(image: shot)
            attachment.name = name
            attachment.lifetime = .keepAlways
            add(attachment)
        }
        try await verify("""
            document.fonts.check('20px Allo') && getComputedStyle(document.getElementById('title')).fontFamily.includes('Allo') &&
            document.documentElement.scrollWidth <= innerWidth &&
            [...document.querySelectorAll('.toolbar > button')].every(b => b.offsetHeight >= 44 && b.offsetWidth >= 44)
            """)
        try await capture("article")
        _ = try await web.evaluateJavaScript("document.getElementById('appearanceToggle').click()")
        try await verify("""
            !document.getElementById('appearance').hidden &&
            document.getElementById('appearance').scrollWidth <= document.getElementById('appearance').clientWidth
            """)
        try await capture("settings")
        try await verify("""
            (() => {
                const preview = document.getElementById('fontSelected');
                const toggle = document.getElementById('fontToggle');
                const original = preview.textContent;
                preview.textContent = 'Avec empattements';
                const fits = toggle.scrollWidth <= toggle.clientWidth && toggle.scrollHeight <= toggle.clientHeight;
                preview.textContent = original;
                return fits;
            })()
            """)
        _ = try await web.evaluateJavaScript("""
            document.getElementById('theme').value = 'sepia';
            document.getElementById('size').value = '28';
            document.getElementById('width').value = 'narrow';
            document.getElementById('size').dispatchEvent(new Event('change'));
            document.getElementById('appearanceToggle').click();
            """)
        try await verify("""
            getComputedStyle(document.getElementById('reading')).fontSize === '28px' &&
            getComputedStyle(document.querySelector('#article h6')).fontSize === '28px' &&
            document.getElementById('reading').offsetWidth <= 560 &&
            document.documentElement.scrollWidth <= innerWidth
            """)
        XCTAssertEqual(saved, ReaderAppearance(["theme": "sepia", "size": 28, "width": "narrow"]))
        try await capture("sepia")
        _ = try await web.evaluateJavaScript("document.getElementById('exit').click()")
        for _ in 0..<40 where !exited { try await Task.sleep(for: .milliseconds(25)) }
        XCTAssertTrue(exited)
    }

    func testSavedSansUsesAlloWhenReaderReopens() async throws {
        let saved = ReaderAppearance(["font": "sans", "size": 28, "theme": "sepia", "width": "wide"])
        let reader = ReaderController(article: ["title": "Saved Reader", "content": "<p>Sample article</p>"],
            sourceURL: try XCTUnwrap(URL(string: "https://reader.example/article")), appearance: saved,
            saveAppearance: { _ in XCTFail("Opening Reader must not rewrite saved preferences") },
            onExit: {}, openLink: { _, _ in })
        defer { reader.dispose() }
        let web = try XCTUnwrap(reader.webView)
        for _ in 0..<80 {
            if (try? await web.evaluateJavaScript("document.documentElement.dataset.font")) as? String == "sans" { break }
            try await Task.sleep(for: .milliseconds(100))
        }
        let restored = try await web.callAsyncJavaScript("""
            const faces = await document.fonts.load('28px Allo');
            const p = getComputedStyle(document.querySelector('#article p'));
            const root = document.documentElement.dataset;
            return faces.length > 0 && p.fontFamily.includes('Allo') && p.fontSize === '28px' &&
                root.theme === 'sepia' && root.width === 'wide' && root.font === 'sans' &&
                getComputedStyle(document.getElementById('fontSelected')).fontFamily.includes('Allo');
            """, arguments: [:], in: nil, contentWorld: .page)
        XCTAssertEqual(restored as? Bool, true)
    }

    func testAppearanceValidationAndPrivateWrites() throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: directory) }
        let preferences = ReaderPreferences(directory: directory)
        let selected = ReaderAppearance(["theme": "sepia", "font": "sans", "size": 28, "width": "wide"])
        preferences.set(selected, isPrivate: true)
        XCTAssertEqual(preferences.value(isPrivate: true), selected)
        XCTAssertEqual(preferences.value(isPrivate: false), ReaderAppearance())
        XCTAssertFalse(FileManager.default.fileExists(atPath: directory.appendingPathComponent("reader-appearance.json").path))
        preferences.set(selected, isPrivate: false)
        XCTAssertEqual(ReaderPreferences(directory: directory).value(isPrivate: false), selected)
        for font in ["serif", "sans", "inter", "mono"] {
            let value = ReaderAppearance(["font": font])
            preferences.set(value, isPrivate: false)
            XCTAssertEqual(ReaderPreferences(directory: directory).value(isPrivate: false).font, font)
        }
        preferences.set(selected, isPrivate: false)
        preferences.clearPrivate()
        XCTAssertEqual(preferences.value(isPrivate: true), selected)
        XCTAssertEqual(ReaderAppearance(["size": true, "theme": "remote", "font": "url(x)", "width": "huge"]), ReaderAppearance())
        XCTAssertEqual(ReaderAppearance(["size": 17]), ReaderAppearance())
    }

    func testReaderRejectsPrivilegedAndCredentialedLinks() {
        for raw in ["file:///tmp/x", "blanc://settings/", "javascript:alert(1)", "https://u:p@example.com/"] {
            XCTAssertFalse(ReaderController.isWebURL(URL(string: raw)!))
        }
        XCTAssertTrue(ReaderController.isWebURL(URL(string: "https://example.com/article")!))
        XCTAssertTrue(SlashCommand.available.contains { $0.command == "/reader" })
    }

    func testBundledExtractorAndReaderDocumentInWebKit() async throws {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        let source = WKWebView(frame: CGRect(x: 0, y: 0, width: 390, height: 844), configuration: configuration)
        let paragraphs = (0..<20).map { "<p>Reader fixture \($0). " + String(repeating: "An article with useful context and clear writing. ", count: 8) + "</p>" }.joined()
        source.loadHTMLString("<html><head><title>Reader fixture</title></head><body><article style='display:contents'><h1>Reader fixture</h1>\(paragraphs)<div style='display:contents;opacity:0'>VISIBLE_CONTENTS_TEXT Visible text in a boxless container.</div><div style='display:contents;visibility:hidden'>HIDDEN_SECRET</div><p hidden>HIDDEN_SECRET</p><p style='display:none'>HIDDEN_SECRET</p><a href='javascript:alert(1)'>unsafe</a><a href='data:text/html,unsafe'>data link text</a><a href='vbscript:unsafe'>vbscript link text</a><table><tr><th>Example</th><td>Value</td></tr><tr><td>Second</td><td>Another useful value</td></tr></table></article></body></html>", baseURL: URL(string: "https://reader.example/article"))
        for _ in 0..<100 {
            if (try? await source.evaluateJavaScript("document.querySelectorAll('article p').length > 10")) as? Bool == true { break }
            try await Task.sleep(for: .milliseconds(100))
        }
        let script = try XCTUnwrap(ReaderController.script("reader-extract.generated"))
        let result = try await source.evaluateJavaScript(script, in: nil, contentWorld: .world(name: "reader-test"))
        let article = try XCTUnwrap(result as? [String: Any])
        XCTAssertEqual(article["title"] as? String, "Reader fixture")
        let content = try XCTUnwrap(article["content"] as? String)
        XCTAssertTrue(content.contains("VISIBLE_CONTENTS_TEXT"))
        XCTAssertFalse(content.contains("HIDDEN_SECRET"))
        XCTAssertFalse(content.contains("javascript:"))
        XCTAssertFalse(content.contains("data:"))
        XCTAssertFalse(content.contains("vbscript:"))
        XCTAssertTrue(content.contains("<table>"))
        var openedLinks: [(URL, String)] = []
        let reader = ReaderController(article: article, sourceURL: URL(string: "https://reader.example/article")!,
            appearance: ReaderAppearance(), saveAppearance: { _ in }, onExit: {}, openLink: { openedLinks.append(($0, $1)) })
        defer { reader.dispose(); source.stopLoading() }
        XCTAssertTrue(reader.webView.isFindInteractionEnabled, "the Island Find action searches the displayed reader")
        var text = ""
        for _ in 0..<100 {
            text = (try? await reader.webView.evaluateJavaScript("document.getElementById('article')?.textContent || ''")) as? String ?? ""
            if text.count > 200 { break }
            try await Task.sleep(for: .milliseconds(100))
        }
        XCTAssertTrue(text.contains("Reader fixture"))
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let window = UIWindow(windowScene: scene)
        window.frame = CGRect(x: 0, y: 0, width: 390, height: 300)
        let controller = UIViewController()
        controller.view = reader.webView
        window.rootViewController = controller
        window.makeKeyAndVisible()
        defer { window.isHidden = true }
        reader.webView.frame = window.bounds
        for _ in 0..<50 {
            if (try? await reader.webView.evaluateJavaScript("innerHeight > 0 && innerHeight <= 300")) as? Bool == true { break }
            try await Task.sleep(for: .milliseconds(50))
        }
        let shortMenu = try await reader.webView.callAsyncJavaScript("""
        if (document.getElementById('appearance').hidden) document.getElementById('appearanceToggle').click();
        document.getElementById('fontToggle').click();
        const menu = document.getElementById('fontOptions');
        const bounds = menu.getBoundingClientRect();
        menu.scrollTop = menu.scrollHeight;
        const last = document.querySelector('.font-option input[value=mono]').getBoundingClientRect();
        return {top: bounds.top, bottom: bounds.bottom, height: innerHeight, last: last.top + last.height / 2};
        """, arguments: [:], in: nil, contentWorld: .page)
        let menu = try XCTUnwrap(shortMenu as? [String: NSNumber])
        XCTAssertGreaterThan(try XCTUnwrap(menu["height"]).doubleValue, 0)
        XCTAssertLessThanOrEqual(try XCTUnwrap(menu["height"]).doubleValue, 300)
        XCTAssertGreaterThanOrEqual(try XCTUnwrap(menu["top"]).doubleValue, 0)
        XCTAssertLessThanOrEqual(try XCTUnwrap(menu["bottom"]).doubleValue, try XCTUnwrap(menu["height"]).doubleValue)
        XCTAssertLessThan(try XCTUnwrap(menu["last"]).doubleValue, try XCTUnwrap(menu["height"]).doubleValue)
        _ = try await reader.webView.evaluateJavaScript("document.getElementById('fontToggle').click()")

        for (font, family) in [("sans", "Allo"), ("inter", "Inter"), ("mono", "JetBrains Mono"), ("serif", "Source Serif 4")] {
            let result = try await reader.webView.callAsyncJavaScript("""
            if (document.getElementById('appearance').hidden) document.getElementById('appearanceToggle').click();
            document.getElementById('fontToggle').click();
            document.querySelector('.font-option input[value=' + font + ']').click();
            const faces = await document.fonts.load('20px "' + family + '"');
            return { family: getComputedStyle(document.getElementById('reading')).fontFamily,
                     loaded: faces.length > 0 && document.fonts.check('20px "' + family + '"'),
                     preview: getComputedStyle(document.querySelector('.font-option input:checked + .font-preview')).fontFamily,
                     selectedFamily: getComputedStyle(document.getElementById('fontSelected')).fontFamily,
                     closed: document.getElementById('fontOptions').hidden };
            """, arguments: ["font": font, "family": family], in: nil, contentWorld: .page)
            let rendered = try XCTUnwrap(result as? [String: Any])
            XCTAssertTrue((rendered["family"] as? String)?.contains(family) == true)
            XCTAssertEqual(rendered["loaded"] as? Bool, true, "Reader should load \(family) for \(font)")
            XCTAssertTrue((rendered["preview"] as? String)?.contains(family) == true)
            XCTAssertTrue((rendered["selectedFamily"] as? String)?.contains(family) == true)
            XCTAssertEqual(rendered["closed"] as? Bool, true)
        }
        for disposition in ["current-tab", "background-tab", "foreground-tab", "new-window"] {
            _ = try await reader.webView.callAsyncJavaScript("await window.readerAPI.openLink('https://reader.example/next', disposition);", arguments: ["disposition": disposition], in: nil, contentWorld: .page)
            XCTAssertEqual(openedLinks.last?.1, disposition)
        }
        _ = try await reader.webView.callAsyncJavaScript("await window.readerAPI.openLink('https://reader.example/next', true);", arguments: [:], in: nil, contentWorld: .page)
        XCTAssertEqual(openedLinks.count, 4, "forged navigation dispositions are rejected")
        let bridge = try await reader.webView.evaluateJavaScript("typeof window.bowserPages")
        XCTAssertEqual(bridge as? String, "undefined")
    }
}


extension ReaderModeTests {
    func testReaderBackSwipeExitsWithoutNavigatingSource() throws {
        var exits = 0
        let reader = ReaderController(article: ["title": "Article", "content": "<p>Article text</p>", "images": []],
            sourceURL: URL(string: "https://reader.example/article")!, appearance: ReaderAppearance(),
            saveAppearance: { _ in }, onExit: { exits += 1 }, openLink: { _, _ in XCTFail("Back must not open a URL") })
        reader.webView.frame = CGRect(x: 0, y: 0, width: 390, height: 844)
        let swipe = try XCTUnwrap(reader.webView.gestureRecognizers?.first { $0.name == "blanc.reader.back" } as? UIScreenEdgePanGestureRecognizer)
        XCTAssertTrue(swipe.isEnabled)
        XCTAssertTrue(swipe.delegate === reader)
        let direction: CGFloat = swipe.edges == .right ? -1 : 1
        reader.completeBackSwipe(translation: CGPoint(x: -200 * direction, y: 0), velocity: .zero)
        reader.completeBackSwipe(translation: CGPoint(x: 10 * direction, y: 0), velocity: .zero)
        XCTAssertEqual(exits, 0, "reverse and incomplete swipes leave Reader Mode open")
        reader.completeBackSwipe(translation: CGPoint(x: 100 * direction, y: 0), velocity: .zero)
        XCTAssertEqual(exits, 1)
        reader.completeBackSwipe(translation: CGPoint(x: 20 * direction, y: 0), velocity: CGPoint(x: 700 * direction, y: 0))
        XCTAssertEqual(exits, 2, "a deliberate fast edge swipe also exits")
        reader.dispose()
        XCTAssertFalse(reader.webView.gestureRecognizers?.contains(swipe) == true)
        reader.completeBackSwipe(translation: CGPoint(x: 100 * direction, y: 0), velocity: .zero)
        XCTAssertEqual(exits, 2, "disposed readers cannot exit again")
    }
}
