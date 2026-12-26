// Copyright 2026 Bananify Creative. MIT; see LICENSE.

#include "blanc/android/browser/reader_ui.h"

#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <utility>

#include "base/containers/fixed_flat_map.h"
#include "base/functional/bind.h"
#include "base/strings/strcat.h"
#include "base/strings/string_number_conversions.h"
#include "base/values.h"
#include "blanc/android/browser/blanc_pages_ui.h"
#include "blanc/android/browser/reader_session.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_ui.h"
#include "content/public/browser/web_ui_data_source.h"
#include "content/public/browser/web_ui_message_handler.h"
#include "content/public/common/bindings_policy.h"
#include "content/public/common/url_constants.h"

namespace blanc::android {
namespace {

using GotData = content::WebUIDataSource::GotDataCallback;

// What the reading page may load, and the page file each name stands for.
constexpr auto kFiles = base::MakeFixedFlatMap<std::string_view, std::string_view>({
    {"", "reader/reader.html"},
    {"allo.woff2", "start/allo-variable-latin.woff2"},
    {"i18n.js", "i18n.js"},
    {"mono.woff2", "jetbrains-mono-latin.woff2"},
    {"reader-adapter.js", "reader/reader-adapter.js"},
    {"reader-content.js", "reader/reader-content.js"},
    {"reader-purify.generated.js", "reader/reader-purify.generated.js"},
    {"reader.css", "reader/reader.css"},
    {"reader.js", "reader/reader.js"},
    {"serif.woff2", "reader/source-serif-4-regular.woff2"},
});

// `path` is "<token>/<file>".
void Serve(const std::string& path, GotData callback) {
  const size_t slash = path.find('/');
  ReaderSession* session =
      slash == std::string::npos ? nullptr : ReaderSession::Find(path.substr(0, slash));
  if (!session) return std::move(callback).Run(nullptr);
  const std::string file = path.substr(slash + 1);
  static constexpr std::string_view kImage = "image/";
  int index;
  if (file.starts_with(kImage)) {
    if (!base::StringToInt(std::string_view(file).substr(kImage.size()), &index)) {
      return std::move(callback).Run(nullptr);
    }
    return session->GetImage(index, std::move(callback));
  }
  if (file == "strings.js") return LoadPageFile(PagesStringsFile(), std::move(callback));
  const auto found = kFiles.find(file);
  if (found == kFiles.end()) return std::move(callback).Run(nullptr);
  LoadPageFile(std::string(found->second), std::move(callback));
}

// reader-adapter.js's calls: [id, method, arguments].
class ReaderHandler : public content::WebUIMessageHandler {
 public:
  void RegisterMessages() override {
    web_ui()->RegisterMessageCallback(
        "blancReader", base::BindRepeating(&ReaderHandler::OnCall, base::Unretained(this)));
  }

 private:
  // The session, if this really is its page: a token alone, in another tab, gives nothing.
  ReaderSession* Session() {
    const GURL& url = web_ui()->GetRenderFrameHost()->GetLastCommittedURL();
    std::string_view token = url.path();
    if (token.size() < 2 || token.back() != '/') return nullptr;
    ReaderSession* session = ReaderSession::Find(token.substr(1, token.size() - 2));
    return session && session->contents() == web_ui()->GetWebContents() ? session : nullptr;
  }

  void OnCall(const base::ListValue& call) {
    ReaderSession* session = Session();
    if (!session || call.size() != 3 || !call[0].is_int() || !call[1].is_string() ||
        !call[2].is_list()) {
      return;
    }
    const std::string& method = call[1].GetString();
    const base::ListValue& args = call[2].GetList();
    std::optional<base::DictValue> answer;
    if (method == "initialize") {
      answer = session->Initialization();
    } else if (method == "appearance" && args.size() == 1 && args[0].is_dict()) {
      answer = session->SetAppearance(args[0].GetDict());
    } else if (method == "openLink" && args.size() == 2 && args[0].is_string() &&
               args[1].is_string()) {
      session->OpenLink(args[0].GetString(), args[1].GetString());
    } else if (method == "exit") {
      session->Exit();
    }
    const bool ok = answer.has_value();
    web_ui()->CallJavascriptFunctionUnsafe(
        "__blancReaderResolve", call[0], base::Value(ok),
        ok ? base::Value(std::move(*answer)) : base::Value());
  }
};

}  // namespace

ReaderUIConfig::ReaderUIConfig()
    : DefaultWebUIConfig(content::kChromeUIUntrustedScheme, ReaderSession::kHost) {}

ReaderUI::ReaderUI(content::WebUI* web_ui) : content::WebUIController(web_ui) {
  // chrome.send, for the calls above; nothing else is given to the page.
  web_ui->SetBindings(content::BindingsPolicySet({content::BindingsPolicyValue::kWebUi}));
  web_ui->AddMessageHandler(std::make_unique<ReaderHandler>());
  auto* source = content::WebUIDataSource::CreateAndAdd(
      web_ui->GetWebContents()->GetBrowserContext(),
      base::StrCat({content::kChromeUIUntrustedScheme, "://", ReaderSession::kHost, "/"}));
  // The page carries the rest of its policy itself. The shared reader.js puts DOMPurify's own
  // markup in the page, without Trusted Types.
  source->DisableTrustedTypesCSP();
  source->SetRequestFilter(base::BindRepeating([](const std::string&) { return true; }),
                           base::BindRepeating(&Serve));
}

ReaderUI::~ReaderUI() = default;

WEB_UI_CONTROLLER_TYPE_IMPL(ReaderUI)

}  // namespace blanc::android
