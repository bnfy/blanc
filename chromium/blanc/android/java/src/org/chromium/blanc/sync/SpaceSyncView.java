// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.sync;

import android.app.Activity;
import android.app.Dialog;
import android.content.Context;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.util.TypedValue;
import android.view.LayoutInflater;
import android.view.View;
import android.view.Window;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.R;
import org.chromium.blanc.spaces.BlancSpaces;
import org.chromium.blanc.spaces.SpacesCard;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

/** The two Spaces reviews use Sync's themed screen, native Back, cards and actions. */
@NullMarked
final class SpaceSyncView {
    final Dialog dialog;
    final LinearLayout list;
    final Context context;
    private final Activity mActivity;
    private final LayoutInflater mInflater;

    SpaceSyncView(Activity activity) {
        mActivity = activity;
        dialog = new Dialog(activity, android.R.style.Theme_DeviceDefault_DayNight);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        context = dialog.getContext();
        context.getTheme().applyStyle(IslandTheme.overlay(), true);
        mInflater = LayoutInflater.from(context);
        View screen = mInflater.inflate(R.layout.blanc_sync_screen, null);
        ((TextView) screen.findViewById(R.id.blanc_sync_title)).setText(R.string.blanc_spaces_menu_label);
        screen.findViewById(R.id.blanc_sync_back).setOnClickListener(v -> dialog.dismiss());
        list = screen.findViewById(R.id.blanc_sync_list);
        dialog.setContentView(screen);
        Window window = dialog.getWindow();
        if (window != null) {
            int mode = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
            boolean light = mode != Configuration.UI_MODE_NIGHT_YES;
            WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
            bars.setAppearanceLightStatusBars(light);
            bars.setAppearanceLightNavigationBars(light);
        }
    }

    int dp(int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    String tabs(int count) {
        return context.getResources().getQuantityString(R.plurals.blanc_newtab_groups_count, count, count);
    }

    String localLimit() {
        return context.getString(R.string.blanc_ws_error_limit, String.valueOf(BlancSpaces.LIMIT));
    }

    LinearLayout card() {
        LinearLayout card = (LinearLayout) mInflater.inflate(R.layout.blanc_sync_card, list, false);
        list.addView(card);
        return card;
    }

    TextView note(LinearLayout parent, String text) {
        TextView note = (TextView) mInflater.inflate(R.layout.blanc_sync_note, parent, false);
        note.setText(text);
        parent.addView(note);
        return note;
    }

    void error(String text) {
        TextView label = note(list, text);
        label.setTextColor(context.getColor(R.color.blanc_settings_error));
        label.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    }

    void loading() {
        list.removeAllViews();
        ProgressBar spinner = new ProgressBar(context);
        spinner.setContentDescription(context.getString(R.string.blanc_ios_settings_working));
        list.addView(spinner);
    }

    void unavailable(Runnable retry) {
        error(context.getString(R.string.blanc_shared_spaces_unavailable));
        primary(R.string.blanc_newtab_startup_retry, v -> retry.run());
    }

    TextView primary(int label, View.OnClickListener click) {
        return SyncSheet.primaryButton(card(), label, click);
    }

    TextView heading(LinearLayout parent, String title) {
        TextView label = (TextView) mInflater.inflate(R.layout.blanc_sync_heading, parent, false);
        label.setAccessibilityHeading(true);
        label.setText(title);
        parent.addView(label);
        return label;
    }

    void display(TextView label) {
        label.setTextSize(TypedValue.COMPLEX_UNIT_PX, context.getResources().getDimension(R.dimen.blanc_sync_title_size));
        label.setTypeface(Typeface.create("sans-serif-black", Typeface.NORMAL));
        label.setAccessibilityHeading(true);
    }

    LinearLayout row(LinearLayout parent, String title, @Nullable String detail) {
        LinearLayout row = (LinearLayout) mInflater.inflate(R.layout.blanc_sync_row, parent, false);
        TextView name = row.findViewById(R.id.blanc_sync_row_title);
        name.setText(title);
        name.setTypeface(Typeface.DEFAULT_BOLD);
        if (detail != null) {
            TextView subtitle = row.findViewById(R.id.blanc_sync_row_value);
            subtitle.setText(detail);
            subtitle.setVisibility(View.VISIBLE);
        }
        parent.addView(row);
        return row;
    }

    void tile(LinearLayout row, String color, String symbol, int size) {
        leading(row, SpacesCard.tile(mActivity, color, symbol, dp(size)), size);
    }

    void icon(LinearLayout row, int drawable, int tint) {
        ImageView icon = new ImageView(context);
        icon.setImageResource(drawable);
        icon.setImageTintList(ColorStateList.valueOf(tint));
        leading(row, icon, 22);
    }

    private void leading(LinearLayout row, ImageView image, int size) {
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(dp(size), dp(size));
        params.setMarginEnd(dp(12));
        image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        row.addView(image, 0, params);
    }
}
