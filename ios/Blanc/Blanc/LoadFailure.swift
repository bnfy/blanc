import SwiftUI

/// A page that failed to load before any of it showed: no connection, no such
/// server, a certificate WebKit refused, a navigation Blanc Blocker stopped.
nonisolated struct LoadFailure: Equatable, Sendable {
    /// The address that didn't load, when the error or the request names it.
    let url: URL?
    /// The system's own sentence for what went wrong, in the app's language.
    let reason: String
    /// An address only another app could open (`someapp://…`). Pages try
    /// these on their own to see whether an app is installed, so one failing
    /// behind a page that still shows isn't worth a notice.
    let isUnsupportedAddress: Bool

    enum Kind: Sendable { case offline, timeout, host, certificate, page }
    let kind: Kind

    /// Keep the original URL only for Retry. A link may contain credentials,
    /// a private search or an entire inline document.
    var site: String? {
        guard let url, let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http" else { return nil }
        return url.host
    }

    @MainActor var detail: String {
        switch kind {
        case .offline: SyncCopy.text("error.offline.detail")
        case .timeout: SyncCopy.text("error.timeout.detail")
        case .host: SyncCopy.text("error.host.detail")
        case .certificate, .page: reason
        }
    }

    private static func kind(of error: NSError) -> Kind {
        guard error.domain == NSURLErrorDomain else { return .page }
        switch error.code {
        case NSURLErrorNotConnectedToInternet: return .offline
        case NSURLErrorTimedOut: return .timeout
        case NSURLErrorCannotFindHost: return .host
        case NSURLErrorServerCertificateHasBadDate, NSURLErrorServerCertificateUntrusted,
             NSURLErrorServerCertificateHasUnknownRoot, NSURLErrorServerCertificateNotYetValid:
            return .certificate
        default: return .page
        }
    }

    private static let webKitDomain = "WebKitErrorDomain"
    /// WebKit's "frame load interrupted" (Blanc cancelled the load itself: a
    /// `mailto:` handed to iOS, a Settings link) and "plug-in handled load"
    /// (a video or audio file that plays in place of a page).
    private static let handledWebKitCodes: Set<Int> = [102, 204]

    /// Nil for a load that didn't fail as far as the person is concerned: one
    /// they stopped or replaced with another, and WebKit's handled ones.
    static func from(_ error: Error, requested: URL? = nil) -> LoadFailure? {
        let error = error as NSError
        if error.domain == NSURLErrorDomain, error.code == NSURLErrorCancelled { return nil }
        if error.domain == webKitDomain, handledWebKitCodes.contains(error.code) { return nil }
        let url = error.userInfo[NSURLErrorFailingURLErrorKey] as? URL
            ?? (error.userInfo[NSURLErrorFailingURLStringErrorKey] as? String).flatMap { URL(string: $0) }
            ?? requested
        return LoadFailure(url: url, reason: error.localizedDescription,
                           isUnsupportedAddress: error.domain == NSURLErrorDomain && error.code == NSURLErrorUnsupportedURL,
                           kind: kind(of: error))
    }
}

/// Shared by the full tab and Glance. Keep the controls reachable even in a
/// short split pane or at accessibility text sizes.
struct LoadFailureView: View {
    let tab: TabModel
    let failure: LoadFailure
    let style: BrowserStyle

    private var heading: String {
        switch failure.kind {
        case .offline: SyncCopy.text("error.offline.title")
        case .certificate: SyncCopy.text("error.certificate.title")
        case .page, .timeout, .host: SyncCopy.text("error.title")
        }
    }

    var body: some View {
        GeometryReader { geometry in
            let compact = geometry.size.height < 430
            let wide = compact && geometry.size.width >= 560
            let layout = wide ? AnyLayout(HStackLayout(spacing: 24))
                              : AnyLayout(VStackLayout(spacing: compact ? 8 : 20))
            ScrollView {
                layout {
                    Image(failure.kind == .offline ? "OfflineCable" : "UnavailablePage")
                        .resizable().scaledToFit()
                        .frame(maxWidth: compact ? 148 : 216)
                        .environment(\.colorScheme, style.scheme)
                        .accessibilityHidden(true)
                    VStack(spacing: compact ? 8 : 12) {
                        if let site = failure.site, !site.isEmpty {
                            Text(verbatim: site)
                                .blancFont(14, semibold: true, relativeTo: .subheadline)
                                .foregroundStyle(style.secondary)
                                .lineLimit(2).truncationMode(.middle)
                        }
                        Text(heading)
                            .blancDisplay(compact ? 25 : 31)
                            .accessibilityAddTraits(.isHeader)
                        Text(failure.detail)
                            .blancFont(16).foregroundStyle(style.secondary)
                            .frame(maxWidth: 340)
                        retry.padding(.top, compact ? 6 : 14)
                    }
                    .frame(maxWidth: 424)
                }
                .multilineTextAlignment(.center)
                .foregroundStyle(style.text)
                .padding(.horizontal, 24)
                .padding(.vertical, compact ? 16 : 32)
                .frame(maxWidth: .infinity, minHeight: geometry.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(style.background)
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("page.loadFailure")
        .onAppear { AccessibilityNotification.Announcement(heading).post() }
    }

    private var retry: some View {
        let button = Button { tab.retryFailedLoad() } label: {
            HStack(spacing: 8) {
                Image(icon: "arrow.clockwise").accessibilityHidden(true)
                Text(SyncCopy.text("error.retry")).blancFont(17, semibold: true)
            }
            .foregroundStyle(style.background)
            .padding(.horizontal, 12)
            .frame(minHeight: 24)
        }
        return Group {
            if #available(iOS 26, *) {
                button.buttonStyle(.glassProminent).controlSize(.large).tint(style.text)
            } else {
                button.buttonStyle(.plain).padding(12)
                    .background(style.text, in: Capsule())
            }
        }
        .pointerHighlight(cornerRadius: 24)
        .accessibilityIdentifier("page.retry")
    }
}
