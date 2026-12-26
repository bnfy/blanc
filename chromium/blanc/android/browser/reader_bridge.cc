// Copyright 2026 Bananify Creative. MIT; see LICENSE.

// The app's side of the reader: ReaderBridge.java. Each open reader is one ReaderSession, owned here
// until Java destroys it.

#include <stdint.h>

#include <memory>
#include <optional>
#include <string>
#include <utility>

#include "base/android/jni_string.h"
#include "base/functional/bind.h"
#include "base/json/json_reader.h"
#include "blanc/android/browser/reader_session.h"
#include "blanc/android/reader_jni/ReaderBridge_jni.h"
#include "content/public/browser/web_contents.h"

namespace blanc {
namespace {

using base::android::ConvertJavaStringToUTF16;
using base::android::ConvertJavaStringToUTF8;
using base::android::ConvertUTF8ToJavaString;

class OpenReader : public ReaderSession::Client {
 public:
  OpenReader(const jni_zero::JavaRef<jobject>& java, std::unique_ptr<ReaderSession> session)
      : java_(java), session_(std::move(session)) {
    session_->SetClient(this);
  }
  ~OpenReader() override { session_->SetClient(nullptr); }

  ReaderSession& session() { return *session_; }

  // ReaderSession::Client:
  void OnExit() override { Java_ReaderBridge_onExit(jni_zero::AttachCurrentThread(), java_); }
  std::optional<std::string> OnAppearance(const std::string& json) override {
    JNIEnv* env = jni_zero::AttachCurrentThread();
    jni_zero::ScopedJavaLocalRef<jstring> kept =
        Java_ReaderBridge_onAppearance(env, java_, ConvertUTF8ToJavaString(env, json));
    if (!kept) return std::nullopt;
    return ConvertJavaStringToUTF8(env, kept);
  }
  void OnOpenLink(const GURL& url, const std::string& disposition) override {
    JNIEnv* env = jni_zero::AttachCurrentThread();
    Java_ReaderBridge_onOpenLink(env, java_, ConvertUTF8ToJavaString(env, url.spec()),
                                 ConvertUTF8ToJavaString(env, disposition));
  }
  void OnFindResult(int active, int total) override {
    Java_ReaderBridge_onFindResult(jni_zero::AttachCurrentThread(), java_, active, total);
  }
  void OnGone() override { Java_ReaderBridge_onGone(jni_zero::AttachCurrentThread(), java_); }

 private:
  const jni_zero::ScopedJavaGlobalRef<jobject> java_;
  const std::unique_ptr<ReaderSession> session_;
};

ReaderSession& Session(int64_t reader) {
  return reinterpret_cast<OpenReader*>(reader)->session();
}

}  // namespace

static void JNI_ReaderBridge_Probe(JNIEnv* env,
                                   const jni_zero::JavaRef<jobject>& java_page,
                                   const jni_zero::JavaRef<jobject>& java_callback) {
  auto answer = base::BindOnce(
      [](const jni_zero::ScopedJavaGlobalRef<jobject>& callback, bool article) {
        Java_ReaderBridge_onProbed(jni_zero::AttachCurrentThread(), callback, article);
      },
      jni_zero::ScopedJavaGlobalRef<jobject>(env, java_callback));
  content::WebContents* page = content::WebContents::FromJavaWebContents(java_page);
  if (!page) {
    std::move(answer).Run(false);
    return;
  }
  ReaderSession::Probe(*page, std::move(answer));
}

static void JNI_ReaderBridge_Open(JNIEnv* env,
                                  const jni_zero::JavaRef<jobject>& java_bridge,
                                  const jni_zero::JavaRef<jobject>& java_page,
                                  const jni_zero::JavaRef<jstring>& java_appearance) {
  auto opened = base::BindOnce(
      [](const jni_zero::ScopedJavaGlobalRef<jobject>& bridge,
         std::unique_ptr<ReaderSession> session) {
        // Java destroys it, at once if the person has moved on.
        int64_t reader =
            session ? reinterpret_cast<int64_t>(new OpenReader(bridge, std::move(session))) : 0;
        Java_ReaderBridge_onOpened(jni_zero::AttachCurrentThread(), bridge, reader);
      },
      jni_zero::ScopedJavaGlobalRef<jobject>(env, java_bridge));
  content::WebContents* page = content::WebContents::FromJavaWebContents(java_page);
  std::optional<base::DictValue> appearance = base::JSONReader::ReadDict(
      ConvertJavaStringToUTF8(env, java_appearance), base::JSON_PARSE_RFC);
  if (!page || !appearance) {
    std::move(opened).Run(nullptr);
    return;
  }
  ReaderSession::Open(*page, std::move(*appearance), std::move(opened));
}

static jni_zero::ScopedJavaLocalRef<jobject> JNI_ReaderBridge_GetContents(JNIEnv* env,
                                                                          int64_t reader) {
  return Session(reader).contents()->GetJavaWebContents();
}

static void JNI_ReaderBridge_Load(JNIEnv* env, int64_t reader) {
  Session(reader).Load();
}

static void JNI_ReaderBridge_SetIsland(JNIEnv* env, int64_t reader, bool top, int32_t inset) {
  Session(reader).SetIsland(top, inset);
}

static void JNI_ReaderBridge_Find(JNIEnv* env,
                                  int64_t reader,
                                  const jni_zero::JavaRef<jstring>& text,
                                  bool forward) {
  Session(reader).FindText(ConvertJavaStringToUTF16(env, text), forward);
}

static void JNI_ReaderBridge_StopFind(JNIEnv* env, int64_t reader) {
  Session(reader).StopFind();
}

static void JNI_ReaderBridge_Destroy(JNIEnv* env, int64_t reader) {
  delete reinterpret_cast<OpenReader*>(reader);
}

}  // namespace blanc

DEFINE_JNI(ReaderBridge)
