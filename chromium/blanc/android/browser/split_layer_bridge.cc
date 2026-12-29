// Copyright 2026 Bananify Creative. MIT; see LICENSE.

// Split View's second pane shows a page by moving its layer into the pane's compositor, out of the
// layer its tab keeps for it. Chromium fills that tab layer only when the page is created, so without
// this the page is blank once its tab is shown in the main window again. SplitLayerBridge.java.

#include "base/memory/scoped_refptr.h"
#include "blanc/android/island_jni/SplitLayerBridge_jni.h"
#include "cc/slim/layer.h"
#include "content/public/browser/web_contents.h"
#include "content/public/browser/web_contents_user_data.h"
#include "ui/android/view_android.h"

namespace blanc {
namespace {

class LentLayer : public content::WebContentsUserData<LentLayer> {
 public:
  ~LentLayer() override = default;

  scoped_refptr<cc::slim::Layer> home;

 private:
  friend class content::WebContentsUserData<LentLayer>;
  explicit LentLayer(content::WebContents* contents) : content::WebContentsUserData<LentLayer>(*contents) {}
  WEB_CONTENTS_USER_DATA_KEY_DECL();
};

WEB_CONTENTS_USER_DATA_KEY_IMPL(LentLayer);

}  // namespace

static void JNI_SplitLayerBridge_Lend(JNIEnv*, const jni_zero::JavaRef<jobject>& java) {
  content::WebContents* contents = content::WebContents::FromJavaWebContents(java);
  if (!contents) return;
  LentLayer::CreateForWebContents(contents);
  LentLayer::FromWebContents(contents)->home = contents->GetNativeView()->GetLayer()->parent();
}

static void JNI_SplitLayerBridge_TakeBack(JNIEnv*, const jni_zero::JavaRef<jobject>& java) {
  content::WebContents* contents = content::WebContents::FromJavaWebContents(java);
  LentLayer* lent = contents ? LentLayer::FromWebContents(contents) : nullptr;
  if (!lent) return;
  if (lent->home) lent->home->InsertChild(contents->GetNativeView()->GetLayer(), 0);
  contents->RemoveUserData(LentLayer::UserDataKey());
}

}  // namespace blanc

DEFINE_JNI(SplitLayerBridge)
