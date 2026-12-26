// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_ANDROID_BROWSER_READER_SESSION_H_
#define BLANC_ANDROID_BROWSER_READER_SESSION_H_

#include <memory>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

#include "base/functional/callback.h"
#include "base/memory/raw_ptr.h"
#include "base/memory/weak_ptr.h"
#include "base/values.h"
#include "blanc/android/browser/reader_images.h"
#include "content/public/browser/web_contents_delegate.h"
#include "content/public/browser/web_contents_observer.h"
#include "url/gurl.h"

namespace content {
class RenderFrameHost;
class WebContents;
}  // namespace content

namespace blanc {

// One article open in the reader: the article taken from a page, and the page of Blanc's own that
// shows it, at chrome-untrusted://blanc-reader/<token>/ (reader_ui.cc). The token is random and
// means nothing once this is gone. Nothing here is written to disk.
class ReaderSession : public content::WebContentsDelegate, public content::WebContentsObserver {
 public:
  static constexpr char kHost[] = "blanc-reader";

  // The app's side. Exit, link and gone may destroy the session.
  class Client {
   public:
    virtual ~Client() = default;
    virtual void OnExit() = 0;
    // The appearance now in use, or null for one the reader doesn't offer.
    virtual std::optional<std::string> OnAppearance(const std::string& json) = 0;
    virtual void OnOpenLink(const GURL& url, const std::string& disposition) = 0;
    virtual void OnFindResult(int active, int total) = 0;
    virtual void OnGone() = 0;
  };

  // Whether the page looks like an article.
  static void Probe(content::WebContents& page, base::OnceCallback<void(bool)> answer);

  // Takes the article out of the page. Null when there is none to read.
  using Opened = base::OnceCallback<void(std::unique_ptr<ReaderSession>)>;
  static void Open(content::WebContents& page, base::DictValue appearance, Opened opened);

  static ReaderSession* Find(std::string_view token);

  ReaderSession(const ReaderSession&) = delete;
  ReaderSession& operator=(const ReaderSession&) = delete;
  ~ReaderSession() override;

  void SetClient(Client* client) { client_ = client; }
  const std::string& token() const { return token_; }
  content::WebContents* contents() const { return contents_.get(); }
  // Loads the reading page; call it once the page is on screen.
  void Load();

  // For the reading page. The article is handed over once, so only the page keeps it.
  std::optional<base::DictValue> Initialization();
  void Exit();
  std::optional<base::DictValue> SetAppearance(const base::DictValue& appearance);
  void OpenLink(const std::string& url, const std::string& disposition);
  void GetImage(int index, ReaderImages::Callback callback);

  // Where the Island sits over the page, in CSS pixels.
  void SetIsland(bool top, int inset);
  void FindText(const std::u16string& text, bool forward);
  void StopFind();

  // content::WebContentsDelegate: the reading page opens nothing and goes nowhere by itself.
  content::WebContents* OpenURLFromTab(
      content::WebContents* source,
      const content::OpenURLParams& params,
      base::OnceCallback<void(content::NavigationHandle&)> navigation_handle_callback) override;
  bool ShouldAllowRendererInitiatedCrossProcessNavigation(
      bool is_outermost_main_frame_navigation) override;
  bool IsWebContentsCreationOverridden(content::RenderFrameHost* opener,
                                       content::SiteInstance* source_site_instance,
                                       content::mojom::WindowContainerType window_container_type,
                                       const GURL& opener_url,
                                       const std::string& frame_name,
                                       const GURL& target_url) override;
  void CanDownload(const GURL& url,
                   const std::string& request_method,
                   base::OnceCallback<void(bool)> callback) override;

  // content::WebContentsObserver:
  void DidReceiveFindReply(int request_id,
                           int number_of_matches,
                           const gfx::Rect& selection_rect,
                           int active_match_ordinal,
                           bool final_update) override;
  void PrimaryMainFrameRenderProcessGone(base::TerminationStatus status) override;

 private:
  ReaderSession(content::RenderFrameHost& page,
                base::DictValue article,
                std::vector<GURL> images,
                base::DictValue appearance);

  static void OnExtracted(content::WeakDocumentPtr page,
                          base::DictValue appearance,
                          Opened opened,
                          base::Value result);
  base::DictValue Island() const;
  // Tells the client afterwards, because it may destroy this session and its page.
  void Tell(base::OnceCallback<void(Client&)> what);

  const std::string token_;
  const std::string source_url_;
  std::optional<base::DictValue> article_;
  base::DictValue appearance_;
  ReaderImages images_;
  raw_ptr<Client> client_ = nullptr;
  bool island_top_ = false;
  int island_inset_ = 0;
  std::u16string find_text_;
  std::unique_ptr<content::WebContents> contents_;
  base::WeakPtrFactory<ReaderSession> weak_{this};
};

}  // namespace blanc

#endif  // BLANC_ANDROID_BROWSER_READER_SESSION_H_
