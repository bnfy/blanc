// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import org.jni_zero.JNINamespace;
import org.jni_zero.NativeMethods;

import org.chromium.build.annotations.NullMarked;
import org.chromium.content_public.browser.WebContents;

/**
 * Split View's second pane takes the page's layer out of its tab's own (TabAndroid's content layer),
 * and Chromium puts it there only once. This puts it back (browser/split_layer_bridge.cc).
 */
@NullMarked
@JNINamespace("blanc")
final class SplitLayerBridge {
    private SplitLayerBridge() {}

    /** Call before the second pane takes the page. */
    static void lend(WebContents contents) {
        SplitLayerBridgeJni.get().lend(contents);
    }

    /** Call once the second pane has let the page go. */
    static void takeBack(WebContents contents) {
        SplitLayerBridgeJni.get().takeBack(contents);
    }

    @NativeMethods
    interface Natives {
        void lend(WebContents contents);

        void takeBack(WebContents contents);
    }
}
