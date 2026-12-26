// Blanc's lists and language in chrome://settings (S1.7, owner: Blanc's
// settings in Chromium's matching sections). Switches bind through
// settings_private (patch 0021); what needs shipping's validation goes
// through this handler, registered on SettingsUI by the same patch:
//   Search engine → Your bangs (shipping's normalizeCustomBangs, its
//     duplicate check and the built-in it replaces),
//   Privacy and security → Blanc Blocker's status and the sites that load
//     without blocking (shipping's host normalization),
//   Languages → the interface language (device-wide, after a relaunch).
// Only chrome://settings in the regular profile's main frame reaches it.
class ChromiumSettingsHandler final : public settings::SettingsPageUIHandler,
                                      public blanc::DesktopSyncService::Observer {
 public:
  explicit ChromiumSettingsHandler(Profile* profile);
  ~ChromiumSettingsHandler() override;

  void RegisterMessages() override;
  void OnJavascriptAllowed() override;
  void OnJavascriptDisallowed() override;

 private:
  // The Electron profile importer (profile_import.inc), from Settings. The
  // released app's own folder is the source: the page sends no path. The
  // reply is counts and codes only.
  void HandleImportLaunchAction(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    using Action = blanc::browser_api::ImportLaunchAction;
    auto action = std::exchange(PendingImportAction(), Action::kQuiet);
    ResolveJavascriptCallback(args[0], base::Value(action == Action::kStart ? "start" :
        action == Action::kAskToQuit ? "running" : ""));
  }
  void HandleImportDecline(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    if (ReplacementImportEnabled() && ReadImportLaunchState() == ImportLaunchState::kPending)
      SetImportLaunchState("declined");
    TabHandoff::Get()->ImportSettled();
    ResolveJavascriptCallback(args[0], base::Value(true));
  }
  void HandleProfileImport(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    auto* personal = g_browser_process->profile_manager()->GetProfileByPath(
        g_browser_process->profile_manager()->user_data_dir().AppendASCII("Default"));
    if (!personal) {
      ResolveJavascriptCallback(args[0], base::Value(base::DictValue().Set("ok", false).Set("error", "failed")));
      return;
    }
    // The import before the restart has something to say: that, not another.
    if (auto summary = TakeImportSummary()) {
      ResolveJavascriptCallback(args[0], base::Value(std::move(*summary)));
      return;
    }
    // A restart that was put off: asked for again, and nothing read twice.
    if (auto summary = WaitingImportSummary()) {
      ResolveJavascriptCallback(args[0], base::Value(std::move(*summary)));
      TabHandoff::Get()->CarryThroughRestart();
      if (!blanc::BlancTestLaunch()) chrome::AttemptRestart(chrome::RestartReason::kConfigurationChanged);
      return;
    }
    ProbeImportSource(
        base::BindOnce([](base::WeakPtr<ChromiumSettingsHandler> self, base::WeakPtr<Profile> personal,
                          base::Value callback, ImportSourceState source) {
          if (!self || !self->IsJavascriptAllowed()) return;
          const auto fail = [&](const char* error) {
            self->ResolveJavascriptCallback(callback, base::Value(base::DictValue().Set("ok", false).Set("error", error)));
          };
          if (!personal) { fail("failed"); return; }
          if (source.running) { fail("source-running"); return; }
          if (source.path.empty()) { fail("no-source"); return; }
          ProfileImport::Get()->Start(source.path, personal.get(),
              base::BindOnce([](base::WeakPtr<ChromiumSettingsHandler> self, base::Value callback, base::Value result) {
                auto summary = ImportSummary(result);
                if (ReplacementImportEnabled() && summary.FindBool("ok").value_or(false) &&
                    summary.FindInt("failed") == 0 && *summary.FindString("sync") != "failed") {
                  SetImportLaunchState("complete");
                }
                // Nothing to import after all: stop asking on later launches.
                const auto* error = summary.FindString("error");
                if (ReplacementImportEnabled() && error && *error == "no-source" &&
                    ReadImportLaunchState() == ImportLaunchState::kPending) {
                  SetImportLaunchState("no-source");
                }
                const bool restart = summary.FindBool("restart").value_or(false);
                if (self && self->IsJavascriptAllowed()) {
                  self->ResolveJavascriptCallback(callback, base::Value(std::move(summary)));
                }
                if (restart) TabHandoff::Get()->CarryThroughRestart();
                else TabHandoff::Get()->ImportSettled();
                // Only a first profile nobody has used asks for this, so
                // there is nothing open to lose. A test restarts by itself.
                if (restart && !blanc::BlancTestLaunch()) chrome::AttemptRestart(chrome::RestartReason::kConfigurationChanged);
              }, self, std::move(callback)));
        }, weak_factory_.GetWeakPtr(), personal->GetWeakPtr(), args[0].Clone()));
  }
  // N16: the trust receipt. The signature and the dump count are read off
  // the UI thread; nothing here touches the network.
  void HandleTrustReceipt(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    base::ThreadPool::PostTaskAndReplyWithResult(FROM_HERE, {base::MayBlock()},
        base::BindOnce([] { return base::DictValue().Set("signature", InspectSignature()).Set("dumps", CrashDumpCount()); }),
        base::BindOnce([](base::WeakPtr<ChromiumSettingsHandler> self, base::Value callback, base::DictValue slow) {
          if (!self || !self->IsJavascriptAllowed()) return;
          auto receipt = TrustReceiptFacts(self->profile_);
          receipt.Set("signature", slow.Find("signature")->Clone());
          receipt.Set("crashDumps", slow.FindInt("dumps").value_or(0));
          self->ResolveJavascriptCallback(callback, base::Value(std::move(receipt)));
        }, weak_factory_.GetWeakPtr(), args[0].Clone()));
  }
  // Clear crash history: Blanc's ledger and Chromium's dump files.
  void HandleDiagnosticsClear(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    CrashLedger::Clear();
    // Chromium keeps dumps in the app's default data folder whatever
    // --user-data-dir says, so a test launch shares that folder with the real
    // build on the same Mac: under test only the ledger is cleared.
    const bool delete_dumps = !blanc::BlancTestLaunch();
    base::ThreadPool::PostTaskAndReply(FROM_HERE, {base::MayBlock()},
        base::BindOnce([](bool dumps) {
          if (dumps) crash_reporter::ClearReportsBetween(base::Time(), base::Time::Max());
        }, delete_dumps),
        base::BindOnce([](base::WeakPtr<ChromiumSettingsHandler> self, base::Value callback) {
          if (self && self->IsJavascriptAllowed()) self->ResolveJavascriptCallback(callback, base::Value(true));
        }, weak_factory_.GetWeakPtr(), args[0].Clone()));
  }
  // Export diagnostics…: the report is built here and saved by the page
  // through its own download, so no file dialog of Blanc's is involved.
  void HandleDiagnosticsReport(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    ResolveJavascriptCallback(args[0], base::Value(DiagnosticsReport(profile_)));
  }
  void HandleMouseGestures(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    const auto raw = args[1].GetString();bool ok = true;
    if (!raw.empty()) {auto parsed = base::JSONReader::Read(raw, base::JSON_PARSE_RFC);ok = parsed && parsed->is_dict() && SaveGestureSettings(profile_, parsed->GetDict());}
    ResolveJavascriptCallback(args[0], base::Value(base::DictValue().Set("ok", ok).Set("state", GestureSettings(profile_))));
  }
  void HandleMiniWindowShortcut(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    ResolveJavascriptCallback(args[0], base::Value(MiniKeys().Apply(
        args[1].GetString().empty() ? std::nullopt : std::make_optional(args[1].GetString()))));
  }
  // Sites that open in Blanc Player (protected_media.inc): read, or remove
  // one; both answer with the list. The window's own profile, as Sync's.
  void HandlePlayerSitesGet(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    ResolveJavascriptCallback(args[0], base::Value(ReadPlayerSites(SyncProfile())));
  }
  void HandlePlayerSitesRemove(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    RemovePlayerSite(SyncProfile(), args[1].GetString());
    ResolveJavascriptCallback(args[0], base::Value(ReadPlayerSites(SyncProfile())));
  }
  void HandleMiniWindowLinks(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    auto* prefs = g_browser_process->local_state();
    const auto& choice = args[1].GetString();
    if (choice == "on" || choice == "off") { prefs->SetBoolean(kMiniLinksPref, choice == "on"); prefs->CommitPendingWrite(); }
    ResolveJavascriptCallback(args[0], base::Value(prefs->GetBoolean(kMiniLinksPref)));
  }
#if BUILDFLAG(IS_MAC)
#if BUILDFLAG(BLANC_MAC_PACKAGED)
  void HandleBetaUpdate(const base::ListValue& args) {
    if (!Begin(args, 0) || !web_ui()->GetRenderFrameHost()->GetLastCommittedURL().SchemeIs(content::kChromeUIScheme)) return;
    const bool started = blanc::beta::CheckForUpdates();
    ResolveJavascriptCallback(args[0], base::Value(started));
  }
  void HandleBetaUpdateState(const base::ListValue& args) {
    if (!Begin(args, 0) || !web_ui()->GetRenderFrameHost()->GetLastCommittedURL().SchemeIs(content::kChromeUIScheme)) return;
    const auto state = blanc::beta::GetUpdaterState();
    ResolveJavascriptCallback(args[0], base::Value(base::DictValue()
        .Set("available", state.available).Set("canCheck", state.can_check)
        .Set("inProgress", state.in_progress).Set("version", state.version)
        .Set("withdrawn", state.withdrawn)));
  }
#endif
#endif
  void HandleLinkRouteState(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    ResolveJavascriptCallback(args[0], base::Value(LinkRouteSettings(profile_)));
  }
  void HandleLinkRouteValidate(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    auto raw = base::JSONReader::Read(args[1].GetString(), base::JSON_PARSE_RFC);
    base::ListValue one; if (raw) one.Append(std::move(*raw));
    auto valid = raw ? ValidateLinkRoutes(one) : std::nullopt;
    ResolveJavascriptCallback(args[0], base::Value(base::DictValue().Set("ok", valid.has_value())
        .Set("value", valid && !valid->empty() ? valid->front().Clone() : base::Value())));
  }
  void HandleLinkRouteSet(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    auto raw = base::JSONReader::Read(args[1].GetString(), base::JSON_PARSE_RFC);
    const bool ok = raw && raw->is_list() && WriteLinkRoutes(raw->GetList());
    ResolveJavascriptCallback(args[0], base::Value(base::DictValue().Set("ok", ok).Set("state", LinkRouteSettings(profile_))));
  }
  void HandleLinkRouteInApp(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    if (args[1].GetString() != "on" && args[1].GetString() != "off") { ResolveJavascriptCallback(args[0], base::Value(false)); return; }
    auto* prefs = g_browser_process->local_state();
    prefs->SetBoolean(kLinkRoutesInAppPref, args[1].GetString() == "on"); prefs->CommitPendingWrite();
    ResolveJavascriptCallback(args[0], base::Value(true));
  }
  void HandleLinkRouteLoad(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    auto* entry = RouteProfile(args[1].GetString());
    if (!entry) {ResolveJavascriptCallback(args[0], base::Value(false)); return;}
    const bool loading = g_browser_process->profile_manager()->LoadProfile(entry->GetPath().BaseName(), false,
        base::BindOnce([](base::WeakPtr<ChromiumSettingsHandler> self, base::Value callback, Profile* loaded) {
          if (self && self->IsJavascriptAllowed()) self->ResolveJavascriptCallback(callback, base::Value(loaded != nullptr));
        }, weak_factory_.GetWeakPtr(), args[0].Clone()));
    if (!loading) ResolveJavascriptCallback(args[0], base::Value(false));
  }
  bool Allowed() {
    auto* frame = web_ui()->GetRenderFrameHost();
    return frame && frame == web_ui()->GetWebContents()->GetPrimaryMainFrame() &&
        frame->GetLastCommittedURL().host() == chrome::kChromeUISettingsHost &&
        !Profile::FromWebUI(web_ui())->IsOffTheRecord();
  }
  // Every message carries a callback id first; anything else is ignored.
  bool Begin(const base::ListValue& args, size_t count) {
    if (!Allowed() || args.size() != count + 1 || !args[0].is_string()) return false;
    for (size_t i = 1; i < args.size(); ++i)
      if (!args[i].is_string()) return false;
    AllowJavascript();
    return true;
  }
  // Settings sheets intentionally use the original profile for Chromium's
  // other controls. Sync must use the owning WINDOW's profile in that case,
  // so a private window cannot inherit its original profile's Sync service.
  Profile* SyncProfile() {
    if (auto* owner = SettingsSheetOwner(web_ui()->GetWebContents()))
      return owner->browser->GetProfile();
    return Profile::FromWebUI(web_ui());
  }
  // Private Settings may read availability but cannot attach to default Sync.
  bool BeginSync(const base::ListValue& args, size_t count) {
    auto* frame = web_ui()->GetRenderFrameHost();
    if (!frame || frame != web_ui()->GetWebContents()->GetPrimaryMainFrame() ||
        !frame->GetLastCommittedURL().SchemeIs(content::kChromeUIScheme) ||
        frame->GetLastCommittedURL().host() != chrome::kChromeUISettingsHost ||
        args.size() != count + 1 || !args[0].is_string()) return false;
    AllowJavascript();
    return true;
  }
  void StopSyncObservation() {
    SetPairCapture(false);
    if (sync_) {
      sync_->Call("sync.setPairingWatch", "[false]", base::BindOnce([](bool, const std::string&) {}));
      sync_->RemoveObserver(this);
    }
    sync_ = nullptr;
  }
  void SetPairCapture(bool active) {
    auto* owner = SettingsSheetOwner(web_ui()->GetWebContents());
    if (!owner) return;
    owner->sync_capture_requested = active;
    if (auto* widget = owner->view->GetWidget()) widget->SetAllowScreenshots(!active);
  }
  void HandleSyncCapture(const base::ListValue& args) {
    if (!BeginSync(args, 1) || !args[1].is_bool()) return;
    if (!sync_) { SyncFailure(args[0], "unavailable"); return; }
    SetPairCapture(args[1].GetBool());
    ResolveJavascriptCallback(args[0], base::Value(true));
  }
  void SyncFailure(const base::Value& callback, std::string error) {
    ResolveJavascriptCallback(callback, base::Value(base::DictValue()
        .Set("ok", false).Set("error", std::move(error))));
  }
  void HandleSyncState(const base::ListValue& args) {
    if (!BeginSync(args, 0)) return;
    if (!sync_) {
      ResolveJavascriptCallback(args[0], base::Value(base::DictValue()
          .Set("available", false).Set("status", base::Value())
          .Set("pendingFirstUpload", 0).Set("unsyncedFavorites", 0)));
      return;
    }
    sync_->Call("sync.status", "[]", base::BindOnce(
        &ChromiumSettingsHandler::SyncStateReply, weak_factory_.GetWeakPtr(),
        args[0].Clone()));
  }
  void SyncStateReply(base::Value callback, bool ok, const std::string& json) {
    if (!IsJavascriptAllowed() || !sync_) return;
    auto value = ok ? base::JSONReader::Read(json, base::JSON_PARSE_RFC)
                    : std::nullopt;
    base::DictValue state;
    state.Set("available", true);
    state.Set("pendingFirstUpload", static_cast<double>(sync_->PendingFirstUploadCount()));
    state.Set("unsyncedFavorites", static_cast<double>(sync_->UnsyncedFavoriteCount()));
    if (value && value->is_dict()) {
      if (value->GetDict().FindBool("enabled").value_or(false)) NoteChecklistTask(SyncProfile(), "sync");
      state.Set("status", std::move(*value));
    } else {
      // A failed status read is unknown, never an invented enabled:false.
      state.Set("status", base::Value());
      state.Set("error", ok ? "invalid-status" : json);
    }
    ResolveJavascriptCallback(callback, base::Value(std::move(state)));
  }
  static bool ValidSyncCall(std::string_view method, const base::ListValue& args) {
    // No general runner gateway: no sharedContext, stores, keys or raw
    // tab/Space snapshots. Explicit server erasure accepts only a boolean
    // alongside the normal disable operation; a switch to another account
    // takes the code alone, so it can't erase the one it leaves. The sharing
    // switch accepts only a boolean; native code supplies the tab inventory.
    if (method == "sync.status" || method == "sync.syncNow" ||
        method == "sync.beginPairing" ||
        method == "sync.cancelPairing" || method == "sync.pairingState") return args.empty();
    if (method == "desktop.spaces.status" || method == "desktop.spaces.armPairing") return args.empty();
    // The code itself never comes back here: the service puts it on the clipboard.
    if (method == "sync.copyRecoveryCode" || method == "sync.dismissRecoveryPrompt") return args.empty();
    if (method == "desktop.spaces.acknowledge") return args.size() == 1 && args[0].is_string() && args[0].GetString().size() <= 128;
    if (method == "sync.disable" || method == "desktop.spaces.preview") {
      if (args.empty()) return true;
      const char* key = method == "sync.disable" ? "wipeRemote" : "local";
      return args.size() == 1 && args[0].is_dict() && args[0].GetDict().size() == 1 &&
          args[0].GetDict().FindBool(key).has_value();
    }
    if (method == "desktop.spaces.apply") {
      if (args.size() != 1 || !args[0].is_dict()) return false;
      const auto& value = args[0].GetDict();
      const auto* selections = value.FindList("selections");
      if (!value.FindBool("enabled") || !selections || selections->size() > 25 || value.size() != 2) return false;
      for (const auto& choice : *selections) {
        if (!choice.is_dict() || choice.GetDict().size() != 2) return false;
        const auto* id = choice.GetDict().FindString("id"), *mode = choice.GetDict().FindString("mode");
        if (!id || id->size() > 120 || !mode || (*mode != "copy" && *mode != "rejoin")) return false;
      }
      return true;
    }
    if (method == "sync.setThisDeviceName") return args.size() == 1 && args[0].is_string() &&
        args[0].GetString().size() <= 320 && base::UTF8ToUTF16(args[0].GetString()).size() <= 80;
    if (method == "sync.setSyncTabs") return args.size() == 1 && args[0].is_bool();
    if (method == "sync.setPairingWatch") return args.size() == 1 && args[0].is_bool();
    if (method == "sync.joinWithCode" || method == "sync.switchWithCode")
      return args.size() == 1 && args[0].is_string() &&
             args[0].GetString().size() <= 8192;
    if (method != "sync.startNew" && method != "sync.preflight" &&
        method != "sync.enable") return false;
    if (args.size() != 1 || !args[0].is_dict()) return false;
    const auto& value = args[0].GetDict();
    const auto* handle = value.FindString("handle");
    if (!handle || handle->size() > 256) return false;
    if (method == "sync.startNew") return value.size() == 1;
    const auto* passphrase = value.FindString("passphrase");
    return value.size() == 2 && passphrase && passphrase->size() <= 4096;
  }
  void HandleSyncCall(const base::ListValue& args) {
    if (!BeginSync(args, 2)) return;
    if (!sync_) { SyncFailure(args[0], "unavailable"); return; }
    if (!args[1].is_string() || !args[2].is_string() ||
        args[2].GetString().size() > 16384) {
      SyncFailure(args[0], "invalid-arguments"); return;
    }
    auto parsed = base::JSONReader::Read(args[2].GetString(), base::JSON_PARSE_RFC);
    if (!parsed || !parsed->is_list() ||
        !ValidSyncCall(args[1].GetString(), parsed->GetList())) {
      SyncFailure(args[0], "call-not-allowed"); return;
    }
    if (args[1].GetString() == "sync.enable") {
      // Unlike startNew/joinWithCode, the shipping enable export does not
      // itself refuse an already-enabled account. Do not expose switching.
      sync_->Call("sync.status", "[]", base::BindOnce(
          &ChromiumSettingsHandler::SyncEnableChecked, weak_factory_.GetWeakPtr(),
          args[0].Clone(), args[2].GetString()));
      return;
    }
    sync_->Call(args[1].GetString(), args[2].GetString(), base::BindOnce(
        &ChromiumSettingsHandler::SyncCallReply, weak_factory_.GetWeakPtr(),
        args[0].Clone()));
  }
  void SyncEnableChecked(base::Value callback, std::string args,
                         bool ok, const std::string& json) {
    if (!IsJavascriptAllowed() || !sync_) return;
    const auto status = ok ? base::JSONReader::Read(json, base::JSON_PARSE_RFC)
                           : std::nullopt;
    if (!status || !status->is_dict() ||
        status->GetDict().FindBool("enabled") != std::optional<bool>(false)) {
      SyncFailure(callback, "sync-on-or-unknown");
      return;
    }
    sync_->Call("sync.enable", std::move(args), base::BindOnce(
        &ChromiumSettingsHandler::SyncCallReply, weak_factory_.GetWeakPtr(),
        std::move(callback)));
  }
  void SyncCallReply(base::Value callback, bool ok, const std::string& json) {
    if (!IsJavascriptAllowed()) return;
    auto value = ok ? base::JSONReader::Read(json, base::JSON_PARSE_RFC)
                    : std::nullopt;
    if (!value) { SyncFailure(callback, ok ? "invalid-result" : json); return; }
    if (value->is_dict()) {
      const auto* joined = value->GetDict().FindDict("joined");
      if (joined && joined->FindString("platform") && *joined->FindString("platform") == "ios")
        NoteChecklistTask(SyncProfile(), "iphone");
    }
    ResolveJavascriptCallback(callback, base::Value(base::DictValue()
        .Set("ok", true).Set("value", std::move(*value))));
  }
  void HandleSyncConfirm(const base::ListValue& args) {
    if (!BeginSync(args, 1)) return;
    if (!sync_) { SyncFailure(args[0], "unavailable"); return; }
    if (!args[1].is_bool()) { SyncFailure(args[0], "invalid-arguments"); return; }
    sync_->ConfirmFirstUpload(args[1].GetBool());
    ResolveJavascriptCallback(args[0], base::Value(base::DictValue().Set("ok", true)));
  }
  void OnSyncEvent(const std::string& event, const std::string& json) override;
  base::Value State() {
    auto* prefs = profile_->GetPrefs();
    base::ListValue bangs;
    for (const auto& row : blanc::browser_api::bangs::NormalizeCustomBangs(
             prefs->GetList(blanc::browser_api::bangs::kCustomPref))) {
      base::DictValue bang = row.GetDict().Clone();
      const auto* address = row.GetDict().FindString("template");
      bang.Set("host", address ? std::string(GURL(*address).host()) : std::string());
      bangs.Append(std::move(bang));
    }
    base::ListValue exceptions;
    for (const auto& entry : prefs->GetList("blanc.blocking.exceptions"))
      if (entry.is_string()) exceptions.Append(entry.Clone());
    base::ListValue languages;
    for (const auto& language : blanc::ui_language::kLanguages)
      languages.Append(base::DictValue().Set("code", std::string(language.code))
                                        .Set("endonym", std::string(language.endonym)));
    base::DictValue state;
    state.Set("customBangs", std::move(bangs));
    state.Set("exceptions", std::move(exceptions));
    // Shipping's Blocking status line: the switch and Blanc Blocker's health.
    state.Set("blockingEnabled", blanc::BlockingEnabled(profile_));
    state.Set("blockingHealth", blanc::BlockerHealth());
    state.Set("visualTheme", std::string(blanc::VisualThemeId(blanc::GetVisualTheme(prefs))));
    state.Set("theme", blanc::browser_api::ThemeOf(profile_));
    state.Set("pageZoom", BlancPagesZoom(*prefs));
#if BUILDFLAG(IS_WIN)
    flags_ui::PrefServiceFlagsStorage storage(g_browser_process->local_state());
    state.Set("hardwareVideoDecoding", !storage.GetFlags().contains(kDisableVideoDecode));
#endif
    state.Set("usagePing", g_browser_process->local_state()->GetBoolean(kUsagePingPref));
    state.Set("uiLanguage", g_browser_process->local_state()->GetString(std::string(blanc::ui_language::kPref)));
    state.Set("uiLanguages", std::move(languages));
    // This launch's pinned language, or none when it follows the browser's.
    const auto& pin = LaunchUiLanguage();
    state.Set("launchUiLanguage", pin ? base::Value(*pin) : base::Value());
    return base::Value(std::move(state));
  }
  void Changed() {
    if (IsJavascriptAllowed()) FireWebUIListener("blanc-settings-changed", State());
  }
  void Resolve(const base::ListValue& args, base::DictValue result) {
    result.Set("state", State());
    ResolveJavascriptCallback(args[0], base::Value(std::move(result)));
  }

  void HandleGet(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    ResolveJavascriptCallback(args[0], State());
  }
  // Shipping's addCustomBang: a duplicate code is refused first, because the
  // stored list keeps the earlier row; the row counts as added only if the
  // normalized list kept it exactly.
  void HandleAddBang(const base::ListValue& args) {
    if (!Begin(args, 3)) return;
    std::string_view typed = base::TrimWhitespaceASCII(args[1].GetString(), base::TRIM_ALL);
    if (base::StartsWith(typed, "!")) typed.remove_prefix(1);
    const std::string code = base::ToLowerASCII(typed);
    const std::string name(base::TrimWhitespaceASCII(args[2].GetString(), base::TRIM_ALL));
    const std::string address(base::TrimWhitespaceASCII(args[3].GetString(), base::TRIM_ALL));
    auto* prefs = profile_->GetPrefs();
    const auto existing = blanc::browser_api::bangs::NormalizeCustomBangs(
        prefs->GetList(blanc::browser_api::bangs::kCustomPref));
    for (const auto& row : existing) {
      if (const auto* stored = row.GetDict().FindString("code"); stored && *stored == code) {
        Resolve(args, base::DictValue().Set("result", "duplicate").Set("code", code));
        return;
      }
    }
    base::ListValue next = existing.Clone();
    next.Append(base::DictValue().Set("code", code).Set("name", name).Set("template", address));
    next = blanc::browser_api::bangs::NormalizeCustomBangs(next);
    bool kept = false;
    for (const auto& row : next) {
      const auto& dict = row.GetDict();
      const auto* c = dict.FindString("code");
      const auto* n = dict.FindString("name");
      const auto* t = dict.FindString("template");
      kept = kept || (c && n && t && *c == code && *n == name && *t == address);
    }
    if (!kept) {
      Resolve(args, base::DictValue().Set("result", "invalid"));
      return;
    }
    prefs->SetList(blanc::browser_api::bangs::kCustomPref, std::move(next));
    prefs->CommitPendingWrite();
    base::DictValue result;
    result.Set("result", "added");
    if (auto site = BuiltInBangName(code)) {
      result.Set("code", code);
      result.Set("site", *site);
    }
    Resolve(args, std::move(result));
  }
  void HandleRemoveBang(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    auto* prefs = profile_->GetPrefs();
    base::ListValue next;
    for (const auto& row : prefs->GetList(blanc::browser_api::bangs::kCustomPref)) {
      const auto* code = row.is_dict() ? row.GetDict().FindString("code") : nullptr;
      if (!code || *code != args[1].GetString()) next.Append(row.Clone());
    }
    prefs->SetList(blanc::browser_api::bangs::kCustomPref,
                   blanc::browser_api::bangs::NormalizeCustomBangs(next));
    prefs->CommitPendingWrite();
    Resolve(args, base::DictValue().Set("result", "removed"));
  }
  // Shipping's settings.js normalization: a host or an address, without www.
  static std::string ExceptionHost(std::string_view input) {
    const std::string trimmed(base::TrimWhitespaceASCII(input, base::TRIM_ALL));
    if (trimmed.empty() || trimmed.size() > 2048) return {};
    const GURL url(trimmed.find("://") != std::string::npos ? trimmed : "https://" + trimmed);
    if (!url.is_valid() || !url.has_host()) return {};
    std::string host = base::ToLowerASCII(url.host());
    // Chromium escapes what the URL Standard forbids in a host (a space, %);
    // shipping's URL parser refuses those instead.
    if (host.find('%') != std::string::npos) return {};
    if (base::StartsWith(host, "www.")) host.erase(0, 4);
    return host.size() <= 253 ? host : std::string();
  }
  void HandleAddException(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    const std::string host = ExceptionHost(args[1].GetString());
    const GURL url("https://" + host + "/");
    const bool added = !host.empty() && url.is_valid() && url.host() == host &&
        blanc::BlockingHostname(url) == host &&
        blanc::SetBlockingSiteException(profile_, url, true);
    if (added) profile_->GetPrefs()->CommitPendingWrite();
    Resolve(args, base::DictValue().Set("result", added ? "added" : "invalid"));
  }
  void HandleRemoveException(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    const std::string& host = args[1].GetString();
    const GURL url("https://" + host + "/");
    if (url.is_valid() && url.host() == host && blanc::SetBlockingSiteException(profile_, url, false))
      profile_->GetPrefs()->CommitPendingWrite();
    Resolve(args, base::DictValue().Set("result", "removed"));
  }
#if BUILDFLAG(IS_WIN)
  static constexpr char kDisableVideoDecode[] = "disable-accelerated-video-decode";

  void HandleSetHardwareVideoDecoding(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    const auto& choice = args[1].GetString();
    if (choice != "on" && choice != "off") {
      RejectJavascriptCallback(args[0], base::Value("Invalid video decoding choice"));
      return;
    }
    flags_ui::PrefServiceFlagsStorage storage(g_browser_process->local_state());
    // SINGLE_DISABLE_VALUE takes the positive choice, just like chrome://flags.
    about_flags::SetFeatureEntryEnabled(&storage, kDisableVideoDecode, choice == "on");
    storage.CommitPendingWrites();
    ResolveJavascriptCallback(args[0], base::Value(!storage.GetFlags().contains(kDisableVideoDecode)));
  }
#endif

  void HandleSetUiLanguage(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    if (blanc::ui_language::IsChoice(args[1].GetString())) {
      g_browser_process->local_state()->SetString(std::string(blanc::ui_language::kPref), args[1].GetString());
      g_browser_process->local_state()->CommitPendingWrite();
    }
    Resolve(args, base::DictValue().Set("result", "set"));
  }
  // Blanc's UI face for chrome://settings, loaded with the FontFace API
  // from Blanc's bundled pages.
  void HandleFont(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    const auto bytes = blanc::island_resources::Find("pages/allo-variable-latin.woff2");
    ResolveJavascriptCallback(args[0], bytes ? base::Value(base::Base64Encode(*bytes)) : base::Value());
  }
  // The horizontal Blanc wordmark (H3) for About's header, light and dark,
  // as base64 SVG from Blanc's bundled pages; null if either is missing.
  void HandleWordmark(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    const auto light = blanc::island_resources::Find("pages/blanc-wordmark-horizontal-light.svg");
    const auto dark = blanc::island_resources::Find("pages/blanc-wordmark-horizontal-dark.svg");
    ResolveJavascriptCallback(args[0], light && dark
        ? base::Value(base::DictValue().Set("light", base::Base64Encode(*light)).Set("dark", base::Base64Encode(*dark)))
        : base::Value());
  }
  // Chromium's profile picker (V18): add, open and delete profiles there.
  void HandleProfilePicker(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    ProfilePicker::Show(ProfilePicker::Params::FromEntryPoint(
        ProfilePicker::EntryPoint::kProfileMenuManageProfiles));
    ResolveJavascriptCallback(args[0], base::Value(true));
  }
  // Device-wide choices, so they live outside this profile's prefs (F21).
  void HandleSetUsagePing(const base::ListValue& args) {
    if (!Begin(args, 1)) return;
    PersistUsagePing(args[1].GetString() == "on", base::BindOnce(
        [](base::WeakPtr<ChromiumSettingsHandler> self, base::Value callback, bool saved) {
          if (!self || !self->IsJavascriptAllowed()) return;
          if (!saved) { self->RejectJavascriptCallback(callback, base::Value("Could not save privacy choice")); return; }
          self->ResolveJavascriptCallback(callback, base::Value(base::DictValue().Set("state", self->State())));
        }, weak_factory_.GetWeakPtr(), args[0].Clone()));
  }
  void HandleResetInstallId(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    ResolveJavascriptCallback(args[0], base::Value(TelemetryResetInstall()));
  }
  // The tour opens as a real tab, and the sheet closes, as shipping's does.
  // A plain Settings tab has no sheet to close.
  void HandleWelcomeTour(const base::ListValue& args) { OpenStartPageTab(args, GURL(kWelcomeTourUrl)); }
  void HandlePreviewNotice(const base::ListValue& args) { OpenStartPageTab(args, GURL(kPreviewNoticeUrl)); }
  void OpenStartPageTab(const base::ListValue& args, const GURL& url) {
    if (!Begin(args, 0)) return;
    ResolveJavascriptCallback(args[0], base::Value(true));
    if (auto* owner = SettingsSheetOwner(web_ui()->GetWebContents())) {
      OpenFromSettingsSheet(owner, url);
      return;
    }
    NavigateParams params(profile_, url, ui::PAGE_TRANSITION_LINK);
    params.disposition = WindowOpenDisposition::kNewForegroundTab;
    Navigate(&params);
  }
  void HandleRelaunch(const base::ListValue& args) {
    if (!Begin(args, 0)) return;
    ResolveJavascriptCallback(args[0], base::Value(true));
    TabHandoff::Get()->CarryThroughRestart();
    chrome::AttemptRestart(chrome::RestartReason::kConfigurationChanged);
  }

  // The built-in bang a code replaces, read from the bundled catalog the
  // Island uses (pages/bangs-catalog.js, one JSON row per line:
  // [code, aliases, name, ...]); a primary code wins over an alias, as in
  // shipping's findBang.
  static std::optional<std::string> BuiltInBangName(const std::string& code) {
    const auto bytes = blanc::island_resources::Find("pages/bangs-catalog.js");
    if (!bytes) return std::nullopt;
    const std::string_view text(reinterpret_cast<const char*>(bytes->front()), bytes->size());
    const std::string primary = "[\"" + code + "\",";
    std::optional<std::string> alias;
    for (auto line : base::SplitStringPiece(text, "\n", base::TRIM_WHITESPACE, base::SPLIT_WANT_NONEMPTY)) {
      if (!base::StartsWith(line, "[\"")) continue;
      const bool is_primary = base::StartsWith(line, primary);
      if (!is_primary && (alias || line.find("\"" + code + "\"") == std::string_view::npos)) continue;
      if (base::EndsWith(line, ",")) line.remove_suffix(1);
      const auto row = base::JSONReader::Read(line, base::JSON_PARSE_RFC);
      if (!row || !row->is_list() || row->GetList().size() < 3 || !row->GetList()[2].is_string()) continue;
      const auto& list = row->GetList();
      if (is_primary) return list[2].GetString();
      if (list[1].is_list())
        for (const auto& a : list[1].GetList())
          if (a.is_string() && a.GetString() == code) alias = list[2].GetString();
    }
    return alias;
  }

  raw_ptr<Profile> profile_;
  PrefChangeRegistrar prefs_;
  PrefChangeRegistrar local_;
  raw_ptr<blanc::DesktopSyncService> sync_ = nullptr;
  base::WeakPtrFactory<ChromiumSettingsHandler> weak_factory_{this};
};

void ChromiumSettingsHandler::RegisterMessages() {
  const auto bind = [this](const char* name, void (ChromiumSettingsHandler::*method)(const base::ListValue&)) {
    web_ui()->RegisterMessageCallback(name, base::BindRepeating(method, base::Unretained(this)));
  };
#if BUILDFLAG(IS_MAC)
#if BUILDFLAG(BLANC_MAC_PACKAGED)
  bind("blancBetaCheckForUpdates", &ChromiumSettingsHandler::HandleBetaUpdate);
  bind("blancBetaUpdaterState", &ChromiumSettingsHandler::HandleBetaUpdateState);
#endif
#endif
  bind("blancSyncCapture", &ChromiumSettingsHandler::HandleSyncCapture);
  bind("blancSyncState", &ChromiumSettingsHandler::HandleSyncState);
  bind("blancSyncCall", &ChromiumSettingsHandler::HandleSyncCall);
  bind("blancSyncConfirmFirstUpload", &ChromiumSettingsHandler::HandleSyncConfirm);
#if BUILDFLAG(IS_WIN)
  bind("blancSetHardwareVideoDecoding", &ChromiumSettingsHandler::HandleSetHardwareVideoDecoding);
#endif
  bind("blancSettingsGet", &ChromiumSettingsHandler::HandleGet);
  bind("blancImportLaunchAction", &ChromiumSettingsHandler::HandleImportLaunchAction);
  bind("blancImportDecline", &ChromiumSettingsHandler::HandleImportDecline);
  bind("blancProfileImport", &ChromiumSettingsHandler::HandleProfileImport);
  bind("blancTrustReceipt", &ChromiumSettingsHandler::HandleTrustReceipt);
  bind("blancDiagnosticsClear", &ChromiumSettingsHandler::HandleDiagnosticsClear);
  bind("blancDiagnosticsReport", &ChromiumSettingsHandler::HandleDiagnosticsReport);
  bind("blancMouseGestures", &ChromiumSettingsHandler::HandleMouseGestures);
  bind("blancMiniWindowShortcut", &ChromiumSettingsHandler::HandleMiniWindowShortcut);
  bind("blancMiniWindowLinks", &ChromiumSettingsHandler::HandleMiniWindowLinks);
  bind("blancPlayerSitesGet", &ChromiumSettingsHandler::HandlePlayerSitesGet);
  bind("blancPlayerSitesRemove", &ChromiumSettingsHandler::HandlePlayerSitesRemove);
  bind("blancLinkRouteState", &ChromiumSettingsHandler::HandleLinkRouteState);
  bind("blancLinkRouteValidate", &ChromiumSettingsHandler::HandleLinkRouteValidate);
  bind("blancLinkRouteSet", &ChromiumSettingsHandler::HandleLinkRouteSet);
  bind("blancLinkRouteInApp", &ChromiumSettingsHandler::HandleLinkRouteInApp);
  bind("blancLinkRouteLoad", &ChromiumSettingsHandler::HandleLinkRouteLoad);
  bind("blancSettingsAddBang", &ChromiumSettingsHandler::HandleAddBang);
  bind("blancSettingsRemoveBang", &ChromiumSettingsHandler::HandleRemoveBang);
  bind("blancSettingsAddException", &ChromiumSettingsHandler::HandleAddException);
  bind("blancSettingsRemoveException", &ChromiumSettingsHandler::HandleRemoveException);
  bind("blancSettingsSetUiLanguage", &ChromiumSettingsHandler::HandleSetUiLanguage);
  bind("blancSettingsRelaunch", &ChromiumSettingsHandler::HandleRelaunch);
  bind("blancSettingsProfilePicker", &ChromiumSettingsHandler::HandleProfilePicker);
  bind("blancSettingsSetUsagePing", &ChromiumSettingsHandler::HandleSetUsagePing);
  bind("blancSettingsResetInstallId", &ChromiumSettingsHandler::HandleResetInstallId);
  bind("blancSettingsWelcomeTour", &ChromiumSettingsHandler::HandleWelcomeTour);
  bind("blancSettingsPreviewNotice", &ChromiumSettingsHandler::HandlePreviewNotice);
  bind("blancSettingsFont", &ChromiumSettingsHandler::HandleFont);
  bind("blancSettingsWordmark", &ChromiumSettingsHandler::HandleWordmark);
}

void ChromiumSettingsHandler::OnJavascriptAllowed() {
  sync_ = blanc::DesktopSyncService::ForProfile(SyncProfile());
  if (sync_) sync_->AddObserver(this);
  prefs_.Init(profile_->GetPrefs());
  for (const char* pref : {blanc::browser_api::bangs::kCustomPref, "blanc.blocking.enabled",
                           "blanc.blocking.exceptions", blanc::kVisualThemePref,
                           kDefaultFontSizePref, prefs::kBrowserColorScheme})
    prefs_.Add(pref, base::BindRepeating(&ChromiumSettingsHandler::Changed, base::Unretained(this)));
  local_.Init(g_browser_process->local_state());
#if BUILDFLAG(IS_WIN)
  local_.Add(flags_ui::prefs::kAboutFlagsEntries,
             base::BindRepeating(&ChromiumSettingsHandler::Changed, base::Unretained(this)));
#endif
  local_.Add(std::string(blanc::ui_language::kPref),
             base::BindRepeating(&ChromiumSettingsHandler::Changed, base::Unretained(this)));
}

void ChromiumSettingsHandler::OnJavascriptDisallowed() {
  weak_factory_.InvalidateWeakPtrs();
  StopSyncObservation();
  prefs_.Reset();
  local_.Reset();
}

ChromiumSettingsHandler::ChromiumSettingsHandler(Profile* profile)
    : profile_(profile->GetOriginalProfile()) {
  blanc::MigrateVisualTheme(profile_->GetPrefs());
}
ChromiumSettingsHandler::~ChromiumSettingsHandler() { StopSyncObservation(); }
void ChromiumSettingsHandler::OnSyncEvent(const std::string& event, const std::string& json) {
    if (!IsJavascriptAllowed() || !sync_ ||
        (event != "status" && event != "first-upload" && event != "unsynced" && event != "desktop-error")) return;
    auto value = base::JSONReader::Read(json, base::JSON_PARSE_RFC);
    if (!value) return;
    FireWebUIListener("blanc-sync-changed", base::Value(base::DictValue()
        .Set("event", event).Set("value", std::move(*value))
        .Set("pendingFirstUpload", static_cast<double>(sync_->PendingFirstUploadCount()))
        .Set("unsyncedFavorites", static_cast<double>(sync_->UnsyncedFavoriteCount()))));
  }
