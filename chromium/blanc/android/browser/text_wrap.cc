// Copyright 2026 Bananify Creative. MIT; see LICENSE.

#include "blanc/android/browser/text_wrap.h"

#include <set>
#include <string>

#include "base/containers/span.h"
#include "base/functional/callback_helpers.h"
#include "base/memory/ref_counted_memory.h"
#include "base/no_destructor.h"
#include "base/strings/strcat.h"
#include "base/strings/string_view_util.h"
#include "base/strings/utf_string_conversions.h"
#include "base/time/time.h"
#include "blanc/android/pages_resources/pages_resources.h"
#include "chrome/common/chrome_isolated_world_ids.h"
#include "content/public/browser/render_frame_host.h"
#include "content/public/browser/web_contents.h"
#include "services/network/public/mojom/web_sandbox_flags.mojom.h"
#include "url/gurl.h"

namespace blanc {
namespace {

// The page's scale keeps changing for a moment after the fingers lift or a double tap lands.
constexpr base::TimeDelta kRest = base::Milliseconds(250);
// How long after a gesture a change of scale is still its doing. A double tap's zoom takes about a
// quarter of a second on a phone, longer on a busy page, and only then is its scale reported.
constexpr base::TimeDelta kGesture = base::Seconds(2);

bool g_enabled = false;
// Whether any page since launch could have been wrapped.
bool g_was_enabled = false;

std::set<TextWrap*>& All() {
  static base::NoDestructor<std::set<TextWrap*>> all;
  return *all;
}

}  // namespace

TextWrap::TextWrap(content::WebContents& page) : page_(page) {
  All().insert(this);
}

TextWrap::~TextWrap() {
  All().erase(this);
}

// static
void TextWrap::SetEnabled(bool enabled) {
  if (g_enabled == enabled) return;
  g_enabled = enabled;
  if (enabled) {
    g_was_enabled = true;
    return;
  }
  for (TextWrap* wrap : All()) {
    wrap->rest_.Stop();
    wrap->zooming_ = false;
    if (wrap->ran_) wrap->Run(false);
  }
}

void TextWrap::PinchBegan() {
  fingers_down_ = true;
  zooming_ = true;
  rest_.Stop();
}

void TextWrap::PinchEnded() {
  fingers_down_ = false;
  gesture_ended_ = base::TimeTicks::Now();
  WaitForRest();
}

void TextWrap::DoubleTapped() {
  gesture_ended_ = base::TimeTicks::Now();
  zooming_ = true;
  WaitForRest();
}

void TextWrap::ScaleChanged() {
  // The rest can run out before a slow zoom has started: its scale still counts.
  if (base::TimeTicks::Now() - gesture_ended_ < kGesture) zooming_ = true;
  WaitForRest();
}

void TextWrap::PageChanged() {
  rest_.Stop();
  zooming_ = false;
  gesture_ended_ = base::TimeTicks();
  ran_ = false;
}

void TextWrap::PageRestored() {
  ran_ = g_was_enabled;
  if (ran_ && !g_enabled) Run(false);
}

void TextWrap::WaitForRest() {
  if (!g_enabled || !zooming_ || fingers_down_) return;
  rest_.Start(FROM_HERE, kRest, base::BindOnce(&TextWrap::Run, base::Unretained(this), true));
}

void TextWrap::Run(bool wrap) {
  zooming_ = false;
  content::RenderFrameHost* frame = page_->GetPrimaryMainFrame();
  // Websites only, as Reader Mode: not Blanc's own pages, an error page, or a page its opener sandboxed.
  if (!frame || !frame->IsRenderFrameLive() || !frame->GetLastCommittedURL().SchemeIsHTTPOrHTTPS() ||
      frame->IsErrorDocument() || frame->IsSandboxed(network::mojom::WebSandboxFlags::kAll)) {
    return;
  }
  scoped_refptr<base::RefCountedMemory> script = android::pages_resources::Find("text-wrap.js");
  if (!script) return;
  ran_ = wrap;
  // The reader's world: Blanc's scripts share one the page can't see.
  frame->ExecuteJavaScriptInIsolatedWorld(
      base::UTF8ToUTF16(base::StrCat({base::as_string_view(*script), "\nblancTextWrap.run(",
                                      wrap ? "true" : "false", ");"})),
      base::NullCallback(), ISOLATED_WORLD_ID_BLANC_READER);
}

}  // namespace blanc
