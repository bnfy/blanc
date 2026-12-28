import SwiftUI
import WebKit

struct WebView: UIViewRepresentable {
    let tab: TabModel
    /// Split View (F53): a touch on an unfocused pane focuses it. The page
    /// still gets the touch; nothing is delayed or cancelled.
    var onTouchDown: (() -> Void)?
    /// A split's pane rounds its page. On the web view's own layer: WebKit's
    /// content doesn't draw under a SwiftUI clip mask.
    var cornerRadius: CGFloat = 0
    /// The floating Island's band inside the safe area. Websites scroll
    /// beneath it and can still bring their first and last lines clear of it.
    var islandInset: CGFloat = 0
    var islandEdge: VerticalEdge = .bottom
    /// How far the Island's band reaches in from the screen's edge, safe area
    /// included. On iOS 26, WebKit lays a site's fixed bars and banners out
    /// clear of it and fills the band with their color, as Safari does, so
    /// the Island never sits over a site's own text.
    var islandCover: CGFloat = 0
    /// The window's safe area. Once `obscuredContentInsets` is set, WebKit
    /// takes it instead of the safe area for where a page sits, so every edge
    /// the Island doesn't cover carries its safe area: the status bar under a
    /// bottom Island, the home indicator under a top one, and the camera's
    /// side in landscape. Left at 0, pages started under the status bar and
    /// ran under the Dynamic Island in landscape.
    var safeArea = EdgeInsets()

    enum Presentation: String { case compact, wide, tab }
    var presentation: Presentation = .tab

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        configureInsets(tab.webView, context.environment.layoutDirection)
        updateGlanceIntro(tab.webView, coordinator: context.coordinator)
        context.coordinator.onTouchDown = onTouchDown
        tab.webView.addGestureRecognizer(context.coordinator.recognizer)
        return tab.webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        configureInsets(webView, context.environment.layoutDirection)
        updateGlanceIntro(webView, coordinator: context.coordinator)
        context.coordinator.onTouchDown = onTouchDown
    }

    /// Change only the lesson when the same page moves into a tab or the
    /// window changes size. Reloading would reset the person's chosen scene.
    private func updateGlanceIntro(_ view: WKWebView, coordinator: Coordinator) {
        guard tab.currentURL == TabsManager.glanceIntroURL, tab.hasCommitted, !tab.isLoading else {
            coordinator.lesson = nil
            return
        }
        guard coordinator.lesson != presentation else { return }
        coordinator.lesson = presentation
        let script = "document.documentElement.dataset.presentation = '\(presentation.rawValue)'"
        view.evaluateJavaScript(PagesBridge.guardedScript(script, host: "glance"))
    }

    /// The web view outlives this view (a tab keeps it), so take back the
    /// recognizer this view put on it. Its corners are left alone: the view
    /// it moves to (a pane, the Glance card, the whole page) may already have
    /// set them, and sets them itself when it's made.
    static func dismantleUIView(_ webView: WKWebView, coordinator: Coordinator) {
        webView.removeGestureRecognizer(coordinator.recognizer)
    }

    private func configureInsets(_ webView: WKWebView, _ direction: LayoutDirection) {
        webView.layer.cornerRadius = cornerRadius
        webView.layer.cornerCurve = .continuous
        webView.clipsToBounds = cornerRadius > 0
        // The document on screen, not the address a load has just started for.
        let startPage = tab.showsStartPage
        // The Start Page paints beneath the system bars and floating Island;
        // its stylesheet reserves space for the controls. Websites keep their
        // normal safe-area adjustment, plus room for the Island.
        webView.scrollView.contentInsetAdjustmentBehavior = startPage ? .never : .automatic
        WebView.reserveIsland(startPage ? 0 : islandInset, at: islandEdge, in: webView.scrollView)
        if #available(iOS 26, *) {
            let cover = startPage ? 0 : islandCover, safe = startPage ? EdgeInsets() : safeArea
            let rtl = direction == .rightToLeft
            let insets = UIEdgeInsets(top: islandEdge == .top ? cover : safe.top,
                                      left: rtl ? safe.trailing : safe.leading,
                                      bottom: islandEdge == .bottom ? cover : safe.bottom,
                                      right: rtl ? safe.leading : safe.trailing)
            if webView.obscuredContentInsets != insets { webView.obscuredContentInsets = insets }
        }
    }

    /// Kept the same while the Island tucks away, so the page never jumps.
    static func reserveIsland(_ inset: CGFloat, at edge: VerticalEdge, in scrollView: UIScrollView) {
        let top = edge == .top ? inset : 0, bottom = edge == .bottom ? inset : 0
        guard scrollView.contentInset.top != top || scrollView.contentInset.bottom != bottom else { return }
        scrollView.contentInset.top = top
        scrollView.contentInset.bottom = bottom
        scrollView.verticalScrollIndicatorInsets.top = top
        scrollView.verticalScrollIndicatorInsets.bottom = bottom
    }

    final class Coordinator: NSObject, UIGestureRecognizerDelegate {
        var lesson: Presentation?
        var onTouchDown: (() -> Void)?
        lazy var recognizer: UILongPressGestureRecognizer = {
            let recognizer = UILongPressGestureRecognizer(target: self, action: #selector(touched(_:)))
            recognizer.minimumPressDuration = 0
            recognizer.cancelsTouchesInView = false
            recognizer.delaysTouchesBegan = false
            recognizer.delaysTouchesEnded = false
            recognizer.delegate = self
            return recognizer
        }()

        @objc private func touched(_ recognizer: UILongPressGestureRecognizer) {
            if recognizer.state == .began { onTouchDown?() }
        }

        func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                               shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool { true }

        /// Only while a pane is waiting for focus; otherwise it stays out of the way.
        func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool { onTouchDown != nil }
    }
}
