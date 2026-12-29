// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import org.jni_zero.JNINamespace;
import org.jni_zero.NativeMethods;

import org.chromium.build.annotations.NullMarked;

/** Settings → Text wrap, for the pages PagePinchBridge watches (blanc/android/browser/text_wrap.cc). */
@NullMarked
@JNINamespace("blanc")
public final class TextWrapBridge {
    private TextWrapBridge() {}

    /** On, text wraps to the screen after a zoom; off, wrapped pages go back at once. */
    public static void setEnabled(boolean enabled) {
        TextWrapBridgeJni.get().setEnabled(enabled);
    }

    @NativeMethods
    interface Natives {
        void setEnabled(boolean enabled);
    }
}
