import SwiftUI

/// Pair with your Blanc (design 2026-10-28 §7.1): the camera first, every
/// other way one level deeper. Form sections, shared by Settings → Sync and
/// the first-minute walkthrough (M18 §3.2), so pairing behaves the same in
/// both. Switching to another sync reuses the code field; asking before the
/// switch stays with Settings (`onSwitch`).
struct PairWithBlancSections: View {
    let engine: SyncEngine
    let model: SyncSettingsModel
    let scroll: ScrollViewProxy
    var switching = false
    var onSwitch: () -> Void = {}
    var onCancelSwitch: () -> Void = {}
    var errorID = "settings.syncError"
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.blancVisualTheme) private var visualTheme
    @Environment(\.horizontalSizeClass) private var widthClass
    @Environment(\.dynamicTypeSize) private var dynamicType
    private var style: BrowserStyle { BrowserStyle(scheme: colorScheme, visualTheme: visualTheme) }
    @State private var showOtherWays = false
    @State private var typeCodeHint = false
    @State private var scanSheet: ScanSheet?
    @State private var signingIn = false
    @FocusState private var editingCode: Bool
    private struct ScanSheet: Identifiable {
        let route: PairScanCoordinator.Route
        let scan: PairScanCoordinator
        var id: String { "\(route)" }
    }
    private var enabled: Bool { SettingsSyncStatus(engine.status).enabled }

    @ViewBuilder private var errorMessage: some View {
        if let error = model.error {
            ErrorText(error).accessibilityIdentifier(errorID)
        }
    }

    var body: some View {
        @Bindable var form = model
        Group {
            if !enabled && !switching {
                Section {
                    VStack(spacing: 14) {
                        if !showOtherWays {
                            if !dynamicType.isAccessibilitySize {
                                WalkthroughArt(.flight).accessibilityHidden(true)
                            }
                            VStack(spacing: 6) {
                                Text(SettingsCopy.text("syncOffTitle"))
                                    .blancDisplay(26).accessibilityAddTraits(.isHeader)
                                Text(SettingsCopy.text("syncOffBody"))
                                    .blancFont(16).foregroundStyle(style.secondary)
                            }
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal: false, vertical: true)
                        }
                        SyncPrimaryButton(title: SettingsCopy.text("pairWithBlanc"),
                                          scan: true, action: startPairing)
                            .accessibilityIdentifier("settings.pairWithBlanc")
                        if !showOtherWays { errorMessage }
                        Button {
                            withAnimation { showOtherWays.toggle() }
                        } label: {
                            HStack(spacing: 6) {
                                Text(SettingsCopy.text("otherWays")).blancFont(15, semibold: true)
                                Image(icon: "chevron.down").font(.caption)
                                    .rotationEffect(.degrees(showOtherWays ? 180 : 0))
                            }
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain).accessibilityIdentifier("settings.otherWays")
                    }
                    .padding(.top, 6)
                    .listRowInsets(EdgeInsets(top: 8, leading: 14, bottom: 6, trailing: 14))
                }
            }
            if (!enabled && showOtherWays) || switching {
                Section {
                    VStack(spacing: 12) {
                        if typeCodeHint && !switching {
                            Text(SettingsCopy.text("typeCodeShown")).blancFont(15)
                                .foregroundStyle(style.secondary)
                        }
                        // On a wide sheet keep Connect above the landscape keyboard.
                        let wide = widthClass == .regular && !dynamicType.isAccessibilitySize
                        let layout = wide ? AnyLayout(HStackLayout(spacing: 12)) : AnyLayout(VStackLayout(spacing: 12))
                        layout {
                            TextField(SettingsCopy.text("pairingCode"), text: $form.code)
                                .textInputAutocapitalization(.never).autocorrectionDisabled()
                                .focused($editingCode)
                                .multilineTextAlignment(.center)
                                .blancFont(model.code.isEmpty || model.code.count > 9 ? 16 : 23,
                                           semibold: !model.code.isEmpty)
                                .padding(.horizontal, 12).frame(minHeight: 54)
                                .background(style.background, in: RoundedRectangle(cornerRadius: 16))
                                .overlay {
                                    RoundedRectangle(cornerRadius: 16)
                                        .stroke(model.canJoin ? style.accent : style.border, lineWidth: 1)
                                }
                                .onChange(of: model.code) { previous, value in
                                    if !signingIn && !model.busy { model.clearError() }
                                    if value.count > previous.count, let code = SyncPairing.normalize(value) {
                                        model.code = SyncPairing.format(code)
                                    }
                                }
                                .privacySensitive().accessibilityIdentifier("settings.syncCode")
                            SyncPrimaryButton(title: SettingsCopy.text(switching ? "switchAccount" : "connect")) {
                                signingIn = false
                                if switching { onSwitch() } else { PairJoin.join(engine: engine, model: model, code: model.code) }
                            }
                            .disabled(!model.canJoin).accessibilityIdentifier("settings.connect")
                            .frame(maxWidth: wide ? 180 : .infinity)
                        }
                        if !signingIn { errorMessage }
                    }
                    .padding(.vertical, 6)
                    .id("sync-entry")
                    .onChange(of: editingCode) { _, focused in
                        // iPad's input assistant can extend above the reported keyboard frame.
                        if focused && widthClass == .regular {
                            scroll.scrollTo("sync-entry", anchor: .top)
                        }
                    }
                } header: { SettingsHeader(SettingsCopy.text(switching ? "switchAccount" : "enterCode")) }
                  footer: { SettingsFooter(SettingsCopy.text("pairingHelp")) }
                if !switching {
                    Section {
                        TextField(SettingsCopy.text("handle"), text: $form.handle)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .accessibilityIdentifier("settings.syncHandle")
                        SecureField(SettingsCopy.text("passphrase"), text: $form.passphrase)
                            .textContentType(.password).accessibilityIdentifier("settings.syncPassphrase")
                        if !model.handle.isEmpty && !SyncCrypto.validHandle(model.handle) {
                            Text(SyncCopy.text("sync.error.nameTooShort")).foregroundStyle(.secondary)
                        }
                        if !model.passphrase.isEmpty && !SyncCrypto.passphraseStrong(model.passphrase) {
                            Text(SyncCopy.text("sync.error.weakPassphrase")).foregroundStyle(.secondary)
                        }
                        Button(SettingsCopy.text("signIn")) { signIn() }.disabled(!model.canSignIn)
                        if signingIn { errorMessage }
                    } header: { SettingsHeader(SettingsCopy.text("usePassphrase")) }
                      footer: { SettingsFooter(SettingsCopy.text("desktopAccount")) }
                } else {
                    Button(SettingsCopy.text("cancel")) { onCancelSwitch() }
                }
            }
        }
        .sheet(item: $scanSheet) { sheet in
            PairScannerSheet(route: sheet.route, scan: sheet.scan, onCode: { code in
                scanSheet = nil
                signingIn = false
                model.code = code
                PairJoin.join(engine: engine, model: model, code: code)
            }, onTypeInstead: { showCodeField() })
        }
    }

    private func startPairing() {
        let scan = PairScanCoordinator()
        Task {
            let route = await scan.start()
            if route == .codeField { showCodeField() } else { scanSheet = ScanSheet(route: route, scan: scan) }
        }
    }
    private func showCodeField() {
        typeCodeHint = true
        withAnimation { showOtherWays = true }
    }
    private func signIn() {
        signingIn = true
        let handle = model.handle, passphrase = model.passphrase
        Task { await model.run { await engine.enable(handle: handle, passphrase: passphrase) } }
    }
}

/// Joining with a pairing or recovery code, from Settings, the walkthrough or
/// the scanner: a phone that already syncs switches (after Settings asked).
@MainActor enum PairJoin {
    static func join(engine: SyncEngine, model: SyncSettingsModel, code raw: String) {
        let code = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        // The success line names the sync joined (design 2026-10-28 §7.3).
        Task { await model.run(successMessage: SyncCopy.text("settings.sync.connectedTo", ["name": SettingsSyncStatus(engine.status).handle])) {
            SettingsSyncStatus(engine.status).enabled ? await engine.switchWithCode(code) : await engine.joinWithCode(code)
        } }
    }
}

/// Keep the scanner, manual join and code renewal on the same native control.
struct SyncPrimaryButton: View {
    let title: String
    var scan = false
    let action: () -> Void
    @Environment(\.colorScheme) private var scheme
    @Environment(\.blancVisualTheme) private var theme

    var body: some View {
        let style = BrowserStyle(scheme: scheme, visualTheme: theme)
        let button = Button(action: action) {
            HStack(spacing: 8) {
                if scan { Image(icon: "qrcode.viewfinder").accessibilityHidden(true) }
                Text(title).blancFont(17, semibold: true)
                    .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity)
            .foregroundStyle(style.background)
        }
        if #available(iOS 26, *) {
            button.buttonStyle(.glassProminent).controlSize(.large).tint(style.text)
        } else {
            button.buttonStyle(.borderedProminent).buttonBorderShape(.capsule)
                .controlSize(.large).tint(style.text)
        }
    }
}
