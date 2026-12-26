// Copyright 2026 Bananify Creative. MIT; see LICENSE.

#include "blanc/android/browser/reader_session.h"

#include <algorithm>
#include <map>
#include <utility>

#include "base/containers/fixed_flat_set.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "base/json/json_writer.h"
#include "base/memory/ref_counted.h"
#include "base/memory/ref_counted_memory.h"
#include "base/no_destructor.h"
#include "base/strings/strcat.h"
#include "base/strings/string_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/task/sequenced_task_runner.h"
#include "base/unguessable_token.h"
#include "blanc/android/pages_resources/pages_resources.h"
#include "chrome/common/chrome_isolated_world_ids.h"
#include "content/public/browser/navigation_controller.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_ui.h"
#include "content/public/common/stop_find_action.h"
#include "content/public/common/url_constants.h"
#include "services/network/public/mojom/web_sandbox_flags.mojom.h"
#include "third_party/blink/public/mojom/frame/find_in_page.mojom.h"
#include "ui/base/page_transition_types.h"

namespace blanc {
namespace {

// src/main/reader-model.js: the limits every Blanc reader keeps.
constexpr size_t kMostMarkup = 5 * 1024 * 1024;
constexpr size_t kLeastText = 200;
constexpr size_t kMostListedImages = 100;
constexpr size_t kLongestAddress = 8192;
constexpr base::TimeDelta kProbeTime = base::Milliseconds(1500);
constexpr base::TimeDelta kExtractionTime = base::Seconds(3);

std::map<std::string, raw_ptr<ReaderSession>, std::less<>>& Sessions() {
  static base::NoDestructor<std::map<std::string, raw_ptr<ReaderSession>, std::less<>>> sessions;
  return *sessions;
}

// A web address the reader may show or fetch: http or https, without a name and password in it.
GURL WebAddress(const std::string& value) {
  if (value.size() > kLongestAddress) return GURL();
  GURL url(value);
  return url.is_valid() && url.SchemeIsHTTPOrHTTPS() && !url.has_username() && !url.has_password()
             ? url
             : GURL();
}

// A page its opener sandboxed is left alone, and so is Chromium's error page.
bool MayRead(content::RenderFrameHost& page) {
  return page.GetLastCommittedURL().SchemeIsHTTPOrHTTPS() && !page.IsErrorDocument() &&
         !page.IsSandboxed(network::mojom::WebSandboxFlags::kAll);
}

using Answer = base::OnceCallback<void(base::Value)>;

// Runs one of the shared reader scripts in a world the page can't see. The page can be busy or go
// away, so no answer in `limit` counts as none.
void RunScript(content::RenderFrameHost& page,
               std::string_view file,
               base::TimeDelta limit,
               Answer answer) {
  scoped_refptr<base::RefCountedMemory> script = android::pages_resources::Find(file);
  if (!script) {
    std::move(answer).Run(base::Value());
    return;
  }
  auto once = base::MakeRefCounted<base::RefCountedData<Answer>>(std::move(answer));
  auto finish = base::BindRepeating(
      [](scoped_refptr<base::RefCountedData<Answer>> once, base::Value value) {
        if (once->data) std::move(once->data).Run(std::move(value));
      },
      std::move(once));
  page.ExecuteJavaScriptInIsolatedWorld(base::UTF8ToUTF16(base::as_string_view(*script)),
                                        finish, ISOLATED_WORLD_ID_BLANC_READER);
  base::SequencedTaskRunner::GetCurrentDefault()->PostDelayedTask(
      FROM_HERE, base::BindOnce(finish, base::Value()), limit);
}

}  // namespace

// static
void ReaderSession::Probe(content::WebContents& page, base::OnceCallback<void(bool)> answer) {
  content::RenderFrameHost& frame = *page.GetPrimaryMainFrame();
  if (!MayRead(frame)) {
    std::move(answer).Run(false);
    return;
  }
  RunScript(frame, "reader/reader-probe.generated.js", kProbeTime,
            base::BindOnce(
                [](base::OnceCallback<void(bool)> answer, base::Value value) {
                  std::move(answer).Run(value.is_bool() && value.GetBool());
                },
                std::move(answer)));
}

// static
void ReaderSession::Open(content::WebContents& page, base::DictValue appearance, Opened opened) {
  content::RenderFrameHost& frame = *page.GetPrimaryMainFrame();
  if (!MayRead(frame)) {
    std::move(opened).Run(nullptr);
    return;
  }
  RunScript(frame, "reader/extract.generated.js", kExtractionTime,
            base::BindOnce(&ReaderSession::OnExtracted, frame.GetWeakDocumentPtr(),
                           std::move(appearance), std::move(opened)));
}

// static
void ReaderSession::OnExtracted(content::WeakDocumentPtr page,
                                base::DictValue appearance,
                                Opened opened,
                                base::Value result) {
  content::RenderFrameHost* frame = page.AsRenderFrameHostIfValid();
  base::DictValue* article = result.GetIfDict();
  const std::string* content = article ? article->FindString("content") : nullptr;
  const std::string* text = article ? article->FindString("textContent") : nullptr;
  const base::ListValue* listed = article ? article->FindList("images") : nullptr;
  if (!frame || !frame->IsInPrimaryMainFrame() || !content || !text || !listed ||
      content->size() > kMostMarkup || listed->size() > kMostListedImages ||
      base::TrimWhitespaceASCII(*text, base::TRIM_ALL).size() < kLeastText) {
    std::move(opened).Run(nullptr);
    return;
  }
  std::vector<GURL> images;
  for (const base::Value& image : *listed) {
    images.push_back(image.is_string() ? WebAddress(image.GetString()) : GURL());
  }
  // Only the check above needs the plain text, which can be as long as the article itself.
  article->Remove("textContent");
  std::move(opened).Run(base::WrapUnique(new ReaderSession(
      *frame, std::move(*article), std::move(images), std::move(appearance))));
}

// static
ReaderSession* ReaderSession::Find(std::string_view token) {
  auto found = Sessions().find(token);
  return found == Sessions().end() ? nullptr : found->second.get();
}

ReaderSession::ReaderSession(content::RenderFrameHost& page,
                             base::DictValue article,
                             std::vector<GURL> images,
                             base::DictValue appearance)
    : token_(base::UnguessableToken::Create().ToString()),
      source_url_(page.GetLastCommittedURL().spec()),
      article_(std::move(article)),
      appearance_(std::move(appearance)),
      images_(page, std::move(images)) {
  content::WebContents::CreateParams params(page.GetBrowserContext());
  params.initially_hidden = true;
  contents_ = content::WebContents::Create(params);
  contents_->SetDelegate(this);
  Observe(contents_.get());
  Sessions()[token_] = this;
}

ReaderSession::~ReaderSession() {
  Sessions().erase(token_);
  Observe(nullptr);
  contents_->SetDelegate(nullptr);
}

void ReaderSession::Load() {
  contents_->GetController().LoadURL(
      GURL(base::StrCat({content::kChromeUIUntrustedScheme, "://", kHost, "/", token_, "/"})),
      content::Referrer(), ui::PAGE_TRANSITION_AUTO_TOPLEVEL, std::string());
}

std::optional<base::DictValue> ReaderSession::Initialization() {
  if (!article_) return std::nullopt;
  base::DictValue value;
  value.Set("article", std::move(*article_));
  article_.reset();
  value.Set("sourceUrl", source_url_);
  value.Set("appearance", appearance_.Clone());
  value.Set("island", Island());
  return value;
}

void ReaderSession::Exit() {
  Tell(base::BindOnce([](Client& client) { client.OnExit(); }));
}

std::optional<base::DictValue> ReaderSession::SetAppearance(const base::DictValue& appearance) {
  std::optional<std::string> json = base::WriteJson(appearance);
  if (!client_ || !json) return std::nullopt;
  std::optional<std::string> kept = client_->OnAppearance(*json);
  if (!kept) return std::nullopt;
  std::optional<base::DictValue> value =
      base::JSONReader::ReadDict(*kept, base::JSON_PARSE_RFC);
  if (value) appearance_ = value->Clone();
  return value;
}

void ReaderSession::OpenLink(const std::string& url, const std::string& disposition) {
  static constexpr auto kDispositions = base::MakeFixedFlatSet<std::string_view>(
      {"background-tab", "current-tab", "foreground-tab", "new-window"});
  GURL address = WebAddress(url);
  if (address.is_empty() || !kDispositions.contains(disposition)) return;
  Tell(base::BindOnce(
      [](const GURL& url, const std::string& disposition, Client& client) {
        client.OnOpenLink(url, disposition);
      },
      address, disposition));
}

void ReaderSession::GetImage(int index, ReaderImages::Callback callback) {
  images_.Get(index, std::move(callback));
}

base::DictValue ReaderSession::Island() const {
  return base::DictValue().Set("edge", island_top_ ? "top" : "bottom").Set("inset", island_inset_);
}

void ReaderSession::SetIsland(bool top, int inset) {
  if (top == island_top_ && inset == island_inset_) return;
  island_top_ = top;
  island_inset_ = inset;
  // A page still loading reads it when it asks for its article.
  if (!article_ && contents_->GetWebUI()) {
    contents_->GetWebUI()->CallJavascriptFunctionUnsafe("__blancReaderIsland", Island());
  }
}

void ReaderSession::FindText(const std::u16string& text, bool forward) {
  if (text.empty()) {
    StopFind();
    return;
  }
  auto options = blink::mojom::FindOptions::New();
  options->forward = forward;
  options->new_session = text != find_text_;
  find_text_ = text;
  contents_->Find(text, std::move(options), /*skip_delay=*/false, [](int) {});
}

void ReaderSession::StopFind() {
  find_text_.clear();
  contents_->StopFinding(content::STOP_FIND_ACTION_KEEP_SELECTION);
}

content::WebContents* ReaderSession::OpenURLFromTab(
    content::WebContents* source,
    const content::OpenURLParams& params,
    base::OnceCallback<void(content::NavigationHandle&)> navigation_handle_callback) {
  return nullptr;
}

bool ReaderSession::ShouldAllowRendererInitiatedCrossProcessNavigation(
    bool is_outermost_main_frame_navigation) {
  return false;
}

bool ReaderSession::IsWebContentsCreationOverridden(
    content::RenderFrameHost* opener,
    content::SiteInstance* source_site_instance,
    content::mojom::WindowContainerType window_container_type,
    const GURL& opener_url,
    const std::string& frame_name,
    const GURL& target_url) {
  // CreateCustomWebContents() then returns null, so no window opens.
  return true;
}

void ReaderSession::CanDownload(const GURL& url,
                                const std::string& request_method,
                                base::OnceCallback<void(bool)> callback) {
  std::move(callback).Run(false);
}

void ReaderSession::DidReceiveFindReply(int request_id,
                                        int number_of_matches,
                                        const gfx::Rect& selection_rect,
                                        int active_match_ordinal,
                                        bool final_update) {
  // Counts arrive in pieces, and -1 stands for one that hasn't changed.
  if (final_update && client_) {
    client_->OnFindResult(std::max(active_match_ordinal, 0), std::max(number_of_matches, 0));
  }
}

void ReaderSession::PrimaryMainFrameRenderProcessGone(base::TerminationStatus status) {
  Tell(base::BindOnce([](Client& client) { client.OnGone(); }));
}

void ReaderSession::Tell(base::OnceCallback<void(Client&)> what) {
  base::SequencedTaskRunner::GetCurrentDefault()->PostTask(
      FROM_HERE, base::BindOnce(
                     [](base::WeakPtr<ReaderSession> self, base::OnceCallback<void(Client&)> what) {
                       if (self && self->client_) std::move(what).Run(*self->client_);
                     },
                     weak_.GetWeakPtr(), std::move(what)));
}

}  // namespace blanc
