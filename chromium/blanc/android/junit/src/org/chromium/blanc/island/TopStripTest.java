// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import static org.junit.Assert.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.Test;
import org.junit.runner.RunWith;

import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.chrome.browser.browser_controls.BrowserControlsStateProvider;

/** The "No internet connection" strip's height, which the Island at the top and Reader Mode clear. */
@RunWith(BaseRobolectricTestRunner.class)
public class TopStripTest {
    private final BrowserControlsStateProvider mControls = mock(BrowserControlsStateProvider.class);
    private int mChanges;

    private static void moved(TopStrip strip, int topOffset, int height) {
        strip.onControlsOffsetChanged(topOffset, height, true, 0, 0, false, false, false);
    }

    @Test
    public void followsTheStripAsItSlidesInAndOut() {
        TopStrip strip = new TopStrip(mControls, () -> mChanges++);
        verify(mControls).addObserver(strip);
        assertEquals(0, strip.height());
        moved(strip, -200, 31);
        assertEquals(31, strip.height());
        moved(strip, -168, 63);
        assertEquals(63, strip.height());
        // Only the hidden bars moved.
        moved(strip, -100, 63);
        assertEquals(2, mChanges);
        moved(strip, -168, 0);
        assertEquals(0, strip.height());
        assertEquals(3, mChanges);
    }

    @Test
    public void startsAtAStripAlreadyThere() {
        when(mControls.getTopControlsMinHeightOffset()).thenReturn(63);
        TopStrip strip = new TopStrip(mControls, () -> mChanges++);
        assertEquals(63, strip.height());
        assertEquals(0, mChanges);
        strip.destroy();
        verify(mControls).removeObserver(strip);
    }
}
