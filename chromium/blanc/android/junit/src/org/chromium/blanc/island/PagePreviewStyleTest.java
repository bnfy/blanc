// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.InsetDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;

import org.chromium.base.test.BaseRobolectricTestRunner;

/** Use the actual Preview page layout so renamed controls are caught at the next pin. */
@RunWith(BaseRobolectricTestRunner.class)
public class PagePreviewStyleTest {
    @Test
    public void previewKeepsChromiumsPageStateAndNativeActions() {
        Activity activity = Robolectric.buildActivity(Activity.class).setup().get();
        activity.setTheme(com.google.android.material.R.style.Theme_MaterialComponents_DayNight_NoActionBar);
        for (boolean privateTab : new boolean[] {false, true}) {
            ViewGroup bar = (ViewGroup) activity.getLayoutInflater().inflate(R.layout.sheet_tab_toolbar, null);
            TextView title = bar.requireViewById(R.id.title);
            TextView origin = bar.requireViewById(R.id.origin);
            ImageView security = bar.requireViewById(R.id.security_icon);
            ImageView open = bar.requireViewById(R.id.open_in_new_tab);
            ImageView close = bar.requireViewById(R.id.close);
            ProgressBar progress = bar.requireViewById(R.id.progress_bar);
            title.setText("Field notes");
            origin.setText("example.org");
            security.setImageResource(android.R.drawable.ic_dialog_alert);
            Drawable warning = security.getDrawable();
            progress.setProgress(42);
            open.setAlpha(0.3f);
            CharSequence label = open.getContentDescription();
            int[] taps = {0, 0};
            open.setOnClickListener(v -> taps[0]++);
            close.setOnClickListener(v -> taps[1]++);

            PagePreviewStyle.apply(bar, privateTab);

            IslandStyle style = IslandTheme.forTab(privateTab, false);
            assertEquals(0, bar.getPaddingBottom());
            assertEquals("Field notes", title.getText().toString());
            assertEquals("example.org", origin.getText().toString());
            assertSame(warning, security.getDrawable());
            assertEquals(style.text, title.getCurrentTextColor());
            assertEquals(42, progress.getProgress());
            assertEquals(style.accent, progress.getProgressTintList().getDefaultColor());
            assertEquals(View.GONE, open.getVisibility());
            assertEquals(0.3f, open.getAlpha(), 0f);
            assertEquals(label, open.getContentDescription());
            assertEquals(style.raised, open.getImageTintList().getDefaultColor());
            assertEquals(style.text, close.getImageTintList().getDefaultColor());
            open.setVisibility(View.VISIBLE);
            int target = Math.round(48 * bar.getResources().getDisplayMetrics().density);
            for (ImageView button : new ImageView[] {open, close}) {
                assertEquals(target, button.getLayoutParams().width);
                assertEquals(target, button.getLayoutParams().height);
                assertTrue(((InsetDrawable) button.getBackground()).getDrawable() instanceof RippleDrawable);
                assertTrue(button.performClick());
            }
            assertEquals(1, taps[0]);
            assertEquals(1, taps[1]);
        }
    }
}
