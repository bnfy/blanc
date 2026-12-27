// Copyright 2026 Bananify Creative. MIT; see LICENSE.

// The Island's position for the Start Page: IslandPositionBridge.java reads the setting.

#include "blanc/android/browser/island_position.h"

#include "base/android/jni_string.h"

#include "blanc/android/island_jni/IslandPositionBridge_jni.h"

namespace blanc {

bool IslandAtTop() {
  return Java_IslandPositionBridge_atTop(jni_zero::AttachCurrentThread());
}

std::string AndroidVisualTheme() {
  return Java_IslandPositionBridge_visualTheme(jni_zero::AttachCurrentThread());
}

static void JNI_IslandPositionBridge_OnVisualThemeChanged(JNIEnv*) {
  NotifyAndroidVisualThemeChanged();
}

}  // namespace blanc

DEFINE_JNI(IslandPositionBridge)
