// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import static org.junit.Assert.assertEquals;

import android.app.Activity;
import android.widget.TextView;

import com.google.android.material.slider.Slider;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;

import org.chromium.base.test.BaseRobolectricTestRunner;
import org.chromium.blanc.find.PageZoomStyle;

/** Chromium reuses its zoom controls when switching between ordinary and private tabs. */
@RunWith(BaseRobolectricTestRunner.class)
public class PageZoomStyleTest {
    @Test
    public void restylingKeepsTheNativeValueAndResetAction() {
        Activity activity = Robolectric.buildActivity(Activity.class).setup().get();
        activity.setTheme(com.google.android.material.R.style.Theme_MaterialComponents_DayNight_NoActionBar);
        PageZoomStyle.apply(activity, false); // No bar when Chromium skips the request.
        activity.setContentView(R.layout.page_zoom_view);
        Slider slider = activity.findViewById(R.id.page_zoom_slider);
        TextView reset = activity.findViewById(R.id.page_zoom_reset_zoom_button);
        slider.setValueTo(300);
        slider.setValue(125);
        reset.setOnClickListener(v -> slider.setValue(100));
        for (boolean privateTab : new boolean[] {false, true, false}) {
            PageZoomStyle.apply(activity, privateTab);
            IslandStyle style = IslandTheme.forTab(privateTab, false);
            assertEquals(style.text, slider.getThumbTintList().getDefaultColor());
            assertEquals(style.raised, reset.getCurrentTextColor());
            assertEquals(125f, slider.getValue(), 0f);
        }
        reset.performClick();
        assertEquals(100f, slider.getValue(), 0f);
    }
}
