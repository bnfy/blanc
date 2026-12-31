// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import org.chromium.build.annotations.NullMarked;
import org.chromium.chrome.browser.browser_controls.BrowserControlsStateProvider;

/**
 * The height of Chromium's strip along the top of the page ("No internet connection"), in pixels, as
 * it slides in and out. Chrome's own bars stay hidden (patches 0104 and 0140), so the least height
 * its top controls may have is the strip's alone. The page starts below it, and so does whatever
 * Blanc puts at the page's top.
 */
@NullMarked
public final class TopStrip implements BrowserControlsStateProvider.Observer {
    private final BrowserControlsStateProvider mControls;
    private final Runnable mChanged;
    private int mHeight;

    public TopStrip(BrowserControlsStateProvider controls, Runnable changed) {
        mControls = controls;
        mChanged = changed;
        mHeight = controls.getTopControlsMinHeightOffset();
        controls.addObserver(this);
    }

    public int height() {
        return mHeight;
    }

    public void destroy() {
        mControls.removeObserver(this);
    }

    @Override
    public void onControlsOffsetChanged(
            int topOffset,
            int topControlsMinHeightOffset,
            boolean topControlsMinHeightChanged,
            int bottomOffset,
            int bottomControlsMinHeightOffset,
            boolean bottomControlsMinHeightChanged,
            boolean requestNewFrame,
            boolean isVisibilityForced) {
        if (mHeight == topControlsMinHeightOffset) return;
        mHeight = topControlsMinHeightOffset;
        mChanged.run();
    }
}
