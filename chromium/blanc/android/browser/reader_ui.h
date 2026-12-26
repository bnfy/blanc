// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_ANDROID_BROWSER_READER_UI_H_
#define BLANC_ANDROID_BROWSER_READER_UI_H_

#include "content/public/browser/web_ui_controller.h"
#include "content/public/browser/webui_config.h"

namespace blanc::android {

// chrome-untrusted://blanc-reader/<token>/: the reading page (pages/reader/), for as long as the
// ReaderSession of that token lives. Nothing is served, and no call answered, without one.
class ReaderUI : public content::WebUIController {
 public:
  explicit ReaderUI(content::WebUI* web_ui);
  ReaderUI(const ReaderUI&) = delete;
  ReaderUI& operator=(const ReaderUI&) = delete;
  ~ReaderUI() override;

 private:
  WEB_UI_CONTROLLER_TYPE_DECL();
};

class ReaderUIConfig : public content::DefaultWebUIConfig<ReaderUI> {
 public:
  ReaderUIConfig();
};

}  // namespace blanc::android

#endif  // BLANC_ANDROID_BROWSER_READER_UI_H_
