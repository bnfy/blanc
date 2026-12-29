// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.find;

import android.app.Activity;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.view.View;
import android.widget.ImageView;
import android.widget.TextView;

import com.google.android.material.slider.Slider;

import org.chromium.blanc.island.IslandStyle;
import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.R;
import org.chromium.blanc.island.TabAppearance;
import org.chromium.build.annotations.NullMarked;

/** Restyle Chromium's own two zoom surfaces on each show, including when reused across tabs.
 * Keep its slider, hit areas, ripples, reset action, accessibility and auto-dismiss intact. */
@NullMarked
public final class PageZoomStyle {
    private PageZoomStyle() {}

    public static void apply(Activity activity, boolean privateTab) {
        // Chromium skips inflation while a bottom sheet is open.
        View bar = activity.findViewById(R.id.page_zoom_view_container);
        TextView level = activity.findViewById(R.id.page_zoom_current_zoom_level);
        TextView reset = activity.findViewById(R.id.page_zoom_reset_zoom_button);
        Slider slider = activity.findViewById(R.id.page_zoom_slider);
        if (bar == null || level == null || reset == null || slider == null
                || !(level.getParent() instanceof View status)) return;

        int mode = activity.getResources().getConfiguration().uiMode;
        IslandStyle style = IslandTheme.forTab(privateTab,
                (mode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES);
        float density = activity.getResources().getDisplayMetrics().density;
        GradientDrawable track = TabAppearance.surface(style.raised, 24 * density);
        track.setStroke(Math.max(1, Math.round(0.5f * density)), style.border);
        bar.setBackground(track);
        status.setBackground(TabAppearance.surface(style.text, 24 * density));
        level.setTextColor(style.raised);
        level.setTypeface(Typeface.DEFAULT_BOLD);
        level.setFontFeatureSettings("tnum");
        reset.setTextColor(style.raised);
        View divider = activity.findViewById(R.id.page_zoom_reset_divider);
        if (divider != null) divider.setBackgroundColor(TabAppearance.tint(style.raised, 0x44));
        ColorStateList ink = ColorStateList.valueOf(style.text);
        slider.setThumbTintList(ink);
        slider.setTrackActiveTintList(ink);
        slider.setTrackInactiveTintList(ColorStateList.valueOf(style.divider));
        slider.setHaloTintList(ColorStateList.valueOf(TabAppearance.tint(style.text, 0x25)));
        ColorStateList buttons = new ColorStateList(
                new int[][] {{-android.R.attr.state_enabled}, {}},
                new int[] {TabAppearance.tint(style.text, 0x59), style.text});
        for (int id : new int[] {R.id.page_zoom_decrease_zoom_button, R.id.page_zoom_increase_zoom_button}) {
            ImageView button = bar.findViewById(id);
            if (button != null) button.setImageTintList(buttons);
        }
    }
}
