import SwiftUI
import Observation
import UIKit

struct SettingsSyncStatus: Equatable {
    let enabled: Bool
    let handle: String
    let deviceName: String
    let sharesTabs: Bool
    let lastSynced: Date?
    let error: String?
    init(_ value: JSONValue) {
        enabled = value["enabled"]?.bool ?? false
        handle = value["handle"]?.text ?? ""
        deviceName = value["deviceName"]?.text ?? ""
        sharesTabs = value["syncTabs"]?.bool ?? false
        lastSynced = value["lastSyncedAt"]?.number.map { Date(timeIntervalSince1970: $0 / 1000) }
        error = value["lastError"]?.text
    }
}

/// Presentation-only state. The injected operation is also used by tests;
/// account, encryption, and persistence remain owned by SyncEngine.
@MainActor @Observable final class SyncSettingsModel {
    var code = ""
    var handle = ""
    var passphrase = ""
    var deviceName = ""
    private(set) var busy = false
    private(set) var error: String?
    private(set) var notice: String?
    private var generation = 0

    var canJoin: Bool { SyncPairing.isRecoveryCode(code.trimmingCharacters(in: .whitespacesAndNewlines)) || SyncPairing.normalize(code) != nil }
    var canSignIn: Bool { SyncCrypto.validHandle(handle) && SyncCrypto.passphraseStrong(passphrase) }

    /// `successMessage` is read after the operation, so it can describe its result.
    func run(successMessage: @autoclosure () -> String? = nil, _ operation: () async -> JSONValue) async {
        guard !busy else { return }
        let token = generation
        // The form is off while this runs. Turning it off under a field that is
        // still being typed in made the keyboard open and close without end, and
        // the app froze until the operation finished (December 27, 2026).
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
        busy = true; error = nil; notice = nil
        let result = await operation()
        guard token == generation else { return }
        busy = false
        if result["ok"]?.bool == false {
            error = result["message"]?.text ?? SyncCopy.error(result["error"]?.text ?? "server")
        } else {
            notice = successMessage() ?? SettingsCopy.text("saved")
            clearSecrets()
        }
    }
    func clearError() { error = nil }
    func clearSecrets() { code = ""; handle = ""; passphrase = "" }
    func dismiss() {
        generation += 1
        busy = false
        error = nil; notice = nil
        clearSecrets()
    }
}

struct SyncSettingsView: View {
    let engine: SyncEngine
    /// The tab sets, for Keep Spaces and groups in sync (M17c).
    var manager: TabsManager?
    @State private var model = SyncSettingsModel()
    @State private var showSpacesSheet = false
    @State private var confirm: Confirmation?
    @State private var switching = false
    @State private var showPairing = false
    private enum Confirmation: String, Identifiable { case disconnect, switchAccount, recovery; var id: String { rawValue } }
    private var status: SettingsSyncStatus { SettingsSyncStatus(engine.status) }

    var body: some View {
        ScrollViewReader { scroll in
            syncForm(scroll)
        }
    }

    private func syncForm(_ scroll: ScrollViewProxy) -> some View {
        @Bindable var form = model
        return SettingsForm {
            if status.enabled {
                Section {
                    Label(SettingsCopy.text("connected"), icon: "checkmark.circle.fill")
                        .blancFont(22, role: .section, relativeTo: .headline)
                    LabeledContent(SettingsCopy.text("account"), value: status.handle)
                    if let date = status.lastSynced {
                        LabeledContent(SettingsCopy.text("lastSynced")) { Text(date, format: .dateTime.month().day().hour().minute()) }
                    }
                    if let error = status.error { ErrorText(error) }
                    // M18 §6: without Background App Refresh, changes wait for Blanc to open.
                    if UIApplication.shared.backgroundRefreshStatus == .denied {
                        Text(SettingsCopy.text("backgroundRefreshOff")).foregroundStyle(.secondary)
                            .accessibilityIdentifier("settings.backgroundRefreshOff")
                    }
                } footer: { SettingsFooter(SettingsCopy.text("syncHelp")) }
            }

            PairWithBlancSections(engine: engine, model: model, scroll: scroll, switching: switching,
                                  onSwitch: { confirm = .switchAccount },
                                  onCancelSwitch: { switching = false; model.clearSecrets(); model.clearError() })
            if !status.enabled {
                SettingsFooter(SettingsCopy.text("syncHelp"))
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: 16, bottom: 4, trailing: 16))
            }
            if status.enabled && !switching {
                Section {
                    HStack(spacing: 12) {
                        Image(icon: "iphone").accessibilityHidden(true)
                        TextField(SettingsCopy.text("deviceName"), text: $form.deviceName)
                            .onSubmit(saveName).accessibilityIdentifier("settings.deviceName")
                    }
                    if model.deviceName != status.deviceName {
                        Button(SettingsCopy.text("saveName"), action: saveName)
                    }
                    Toggle(SettingsCopy.text("shareTabs"), isOn: Binding(get: { status.sharesTabs }, set: { value in
                        Task { await model.run { await engine.setShareTabs(value); return engineReply() } }
                    })).accessibilityIdentifier("settings.shareTabs")
                    Button {
                        Task { await model.run {
                            await engine.syncNow()
                            return engineReply()
                        } }
                    } label: {
                        Label(SettingsCopy.text("syncNow"), icon: "arrow.triangle.2.circlepath")
                    }.accessibilityIdentifier("settings.syncNow")
                } footer: { SettingsFooter(SettingsCopy.text("shareTabsHelp")) }
                if let manager { spacesSection(manager) }
                Section {
                    SyncPrimaryButton(title: SettingsCopy.text("pairDevice"), scan: true) { showPairing = true }
                    Button(SettingsCopy.text("copyRecovery")) { confirm = .recovery }
                    Button(SettingsCopy.text("switchAccount")) { model.clearError(); switching = true }
                    Button(SettingsCopy.text("disconnect"), role: .destructive) { confirm = .disconnect }
                        .accessibilityIdentifier("settings.disconnect")
                }
            }
            if status.enabled && !switching, let error = model.error {
                ErrorText(error).accessibilityIdentifier("settings.syncError")
            }
            if let notice = model.notice { Text(notice).foregroundStyle(.secondary).accessibilityIdentifier("settings.syncNotice") }
        }
        .disabled(model.busy)
        .overlay {
            if model.busy {
                ProgressView().accessibilityLabel(SettingsCopy.text("working"))
                    .padding().background(.regularMaterial, in: Circle())
            }
        }
        .settingsFormStyle().settingsTitle(SettingsCopy.text("sync"))
        .onAppear { model.deviceName = status.deviceName }
        .onChange(of: status.deviceName) { _, name in model.deviceName = name }
        .onChange(of: status.enabled) { _, enabled in if enabled { switching = false } }
        .onDisappear { model.dismiss() }
        .navigationDestination(isPresented: $showPairing) { PairDeviceSettingsView(engine: engine) }
        .sheet(isPresented: $showSpacesSheet) {
            if let manager { SharedSpacesSheet(manager: manager) }
        }
        .task(id: status.enabled) {
            // With the switch off, how many shared Spaces wait (design §9).
            if status.enabled && !engine.spacesEnabled { _ = await engine.previewIndex() }
        }
        .alert(item: $confirm) { confirmation in
            switch confirmation {
            case .disconnect:
                return Alert(title: Text(SettingsCopy.text("disconnect")), message: Text(SettingsCopy.text("disconnectHelp")), primaryButton: .destructive(Text(SettingsCopy.text("disconnect"))) {
                    Task { await model.run { await engine.disable() } }
                }, secondaryButton: .cancel(Text(SettingsCopy.text("cancel"))))
            case .switchAccount:
                return Alert(title: Text(SettingsCopy.text("switchAccount")), message: Text(SettingsCopy.text("switchHelp")), primaryButton: .destructive(Text(SettingsCopy.text("switchAccount"))) { PairJoin.join(engine: engine, model: model, code: model.code) }, secondaryButton: .cancel(Text(SettingsCopy.text("cancel"))))
            case .recovery:
                return Alert(title: Text(SyncCopy.text("settings.sync.recovery.dialogMessage")), message: Text(SyncCopy.text("settings.sync.recovery.dialogDetail")), primaryButton: .default(Text(SyncCopy.text("settings.sync.recovery.dialogCopy"))) {
                    Task { await model.run(successMessage: SyncCopy.text("settings.sync.recovery.copied")) {
                        guard let code = engine.recoveryCode() else { return .object([("ok", .bool(false))]) }
                        UIPasteboard.general.setItems([[UIPasteboard.typeAutomatic: code]], options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(120)])
                        return .object([("ok", .bool(true))])
                    } }
                }, secondaryButton: .cancel(Text(SettingsCopy.text("cancel"))))
            }
        }
    }
    /// Keep Spaces and groups in sync on this iPhone (design §9): off by
    /// default; on asks which Spaces to share; off keeps dormant copies.
    @ViewBuilder private func spacesSection(_ manager: TabsManager) -> some View {
        let on = engine.spacesEnabled
        Section {
            Toggle(SyncCopy.text("sharedSpaces.switch.iphone"), isOn: Binding(get: { engine.spacesEnabled }, set: { value in
                if value { showSpacesSheet = true } else { manager.turnOffSharedSpaces() }
            }))
            .accessibilityIdentifier("sync.spaces")
            Text(SyncCopy.text("sharedSpaces.switch.line.iphone")).blancFont(13, relativeTo: .footnote).foregroundStyle(.secondary)
            if on {
                Button(SyncCopy.text("sharedSpaces.title")) { showSpacesSheet = true }
                    .accessibilityIdentifier("sync.spaces.choose")
            }
            if engine.spacesAvailability == .unavailable {
                Text(SyncCopy.text("sharedSpaces.unavailable")).foregroundStyle(.secondary)
                    .accessibilityIdentifier("sync.spaces.unavailable")
            } else if on {
                ForEach(engine.spacesStatusKeys, id: \.self) { key in
                    Text(SyncCopy.text(key)).foregroundStyle(.secondary)
                        .accessibilityIdentifier("sync.spaces.status")
                }
            } else if !on, engine.libraryCount > 0 {
                Text(SyncCopy.plural("sharedSpaces.waitingCount", count: engine.libraryCount))
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("sync.spaces.waiting")
            }
        } footer: { SettingsFooter(SyncCopy.text(on ? "sharedSpaces.accountLine" : "sharedSpaces.offLine")) }
    }
    private func engineReply() -> JSONValue {
        if let error = SettingsSyncStatus(engine.status).error {
            return .object([("ok", .bool(false)), ("message", .string(error))])
        }
        return .object([("ok", .bool(true))])
    }
    private func saveName() {
        engine.setDeviceName(model.deviceName)
        model.deviceName = SettingsSyncStatus(engine.status).deviceName
    }
}

private struct PairDeviceSettingsView: View {
    let engine: SyncEngine
    @State private var model = SyncSettingsModel()
    @State private var pairingTask: Task<Void, Never>?
    var body: some View {
        SettingsForm {
            Section {
                TimelineView(.periodic(from: .now, by: 1)) { context in
                    if let pairing = engine.pairing, Double(pairing.expiresAt) / 1000 > context.date.timeIntervalSince1970 {
                        VStack(spacing: 14) {
                            if let qr = PairQR.image(for: pairing.code) {
                                Image(uiImage: qr).interpolation(.none).resizable().scaledToFit()
                                    .frame(maxWidth: 192).padding(16)
                                    .background(.white, in: RoundedRectangle(cornerRadius: 22))
                                    .accessibilityHidden(true)
                            }
                            Text(SyncPairing.format(pairing.code)).blancFont(32, role: .code, relativeTo: .title)
                                .lineLimit(1).minimumScaleFactor(0.55)
                                .textSelection(.enabled).privacySensitive().accessibilityIdentifier("settings.pairCode")
                            Text(Date(timeIntervalSince1970: Double(pairing.expiresAt) / 1000), style: .timer)
                                .blancFont(17, role: .count).foregroundStyle(.secondary)
                                .accessibilityLabel(SettingsCopy.text("expires"))
                        }
                        .frame(maxWidth: .infinity).padding(.vertical, 10)
                    } else if !model.busy && model.error == nil {
                        Text(SettingsCopy.text("pairExpired"))
                    }
                }
                SyncPrimaryButton(title: SettingsCopy.text("newCode")) { begin() }.disabled(model.busy)
                if model.busy { ProgressView() }
                if let error = model.error { ErrorText(error) }
            } footer: { SettingsFooter(SettingsCopy.text("pairDeviceHelp")) }
        }.settingsFormStyle().settingsTitle(SettingsCopy.text("pairDevice"))
            .onAppear { begin() }
            .onDisappear {
                pairingTask?.cancel()
                model.dismiss()
                Task { await engine.cancelPairing() }
            }
    }
    private func begin() {
        pairingTask = Task {
            await model.run { await engine.beginPairing() }
            if Task.isCancelled { await engine.cancelPairing() }
        }
    }
}
