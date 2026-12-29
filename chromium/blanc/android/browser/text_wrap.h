// Copyright 2026 Bananify Creative. MIT; see LICENSE.
#ifndef BLANC_ANDROID_BROWSER_TEXT_WRAP_H_
#define BLANC_ANDROID_BROWSER_TEXT_WRAP_H_

#include "base/memory/raw_ref.h"
#include "base/time/time.h"
#include "base/timer/timer.h"

namespace content {
class WebContents;
}

namespace blanc {

// Settings → Text wrap: once a person's zoom has settled, a page's text wraps to the width on screen
// (blanc/android/pages/text-wrap.js). One per watched page, told of its gestures by
// page_pinch_bridge.cc. Off, it never runs anything in a page.
class TextWrap {
 public:
  explicit TextWrap(content::WebContents& page);
  TextWrap(const TextWrap&) = delete;
  TextWrap& operator=(const TextWrap&) = delete;
  ~TextWrap();

  // Turning it off puts every wrapped page back as its site made it.
  static void SetEnabled(bool enabled);

  void PinchBegan();
  void PinchEnded();
  void DoubleTapped();
  void ScaleChanged();
  void PageChanged();
  // Back or Forward to a page kept in memory, perhaps wrapped before the setting was turned off.
  void PageRestored();

 private:
  void WaitForRest();
  void Run(bool wrap);

  const raw_ref<content::WebContents> page_;
  // A zoom the person made, so not one Chromium makes itself to show a form field.
  bool zooming_ = false;
  bool fingers_down_ = false;
  // When the last pinch or double tap ended.
  base::TimeTicks gesture_ended_;
  // Whether this page has the script, so turning the setting off knows where to undo it.
  bool ran_ = false;
  base::OneShotTimer rest_;
};

}  // namespace blanc

#endif  // BLANC_ANDROID_BROWSER_TEXT_WRAP_H_
