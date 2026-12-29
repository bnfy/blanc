// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.palette;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.InsetDrawable;
import android.net.Uri;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.chromium.blanc.island.IslandNotice;
import org.chromium.blanc.island.IslandStyle;
import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.R;
import org.chromium.blanc.island.TabAppearance;
import org.chromium.blanc.sync.OtherDevices;
import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.List;

/** The Island menu's native single-choice list. Only the host is shown in the preview. */
@NullMarked
public final class SendTabDialog {
    private SendTabDialog() {}

    public static void show(Activity activity, String url, String title, IslandNotice.Listener listener) {
        // A sync refresh replaces the target list. Send to the entry the user actually tapped.
        List<OtherDevices.Target> targets = OtherDevices.targets();
        if (targets.isEmpty()) {
            listener.notice(activity.getString(R.string.blanc_sends_none), IslandNotice.Kind.SEND_ISSUE);
            return;
        }

        float density = activity.getResources().getDisplayMetrics().density;
        int inset = Math.round(24 * density);
        int night = activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        IslandStyle style = IslandTheme.forTab(false, night == Configuration.UI_MODE_NIGHT_YES);
        LinearLayout header = new LinearLayout(activity);
        header.setGravity(Gravity.CENTER_VERTICAL);
        header.setPadding(inset, inset, inset, inset / 2);
        ImageView mark = new ImageView(activity);
        mark.setImageResource(R.drawable.blanc_palette_sent);
        mark.setImageTintList(ColorStateList.valueOf(style.raised));
        mark.setBackground(TabAppearance.surface(style.text, 14 * density));
        int padding = Math.round(10 * density);
        mark.setPadding(padding, padding, padding, padding);
        int size = Math.round(42 * density);
        header.addView(mark, new LinearLayout.LayoutParams(size, size));

        LinearLayout info = new LinearLayout(activity);
        info.setOrientation(LinearLayout.VERTICAL);
        info.setPaddingRelative(inset / 2, 0, 0, 0);
        header.addView(info, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        TextView heading = new TextView(activity);
        heading.setText(R.string.blanc_tab_menu_send_to_device);
        heading.setTextSize(22);
        heading.setTextColor(style.text);
        heading.setTypeface(Typeface.create("sans-serif-black", Typeface.NORMAL));
        heading.setAccessibilityHeading(true);
        info.addView(heading);

        String host = Uri.parse(url).getHost();
        if (!TextUtils.isEmpty(host)) {
            TextView page = new TextView(activity);
            page.setText(host);
            page.setSingleLine();
            page.setEllipsize(TextUtils.TruncateAt.MIDDLE);
            page.setTextColor(TabAppearance.tint(style.text, 0xB8));
            page.setTextSize(14);
            page.setPadding(0, inset / 8, 0, 0);
            info.addView(page);
        }

        ArrayAdapter<String> choices = new ArrayAdapter<String>(activity, android.R.layout.simple_list_item_1) {
            @Override
            public View getView(int position, @Nullable View recycled, ViewGroup parent) {
                TextView row = (TextView) super.getView(position, recycled, parent);
                row.setTextColor(style.text);
                row.setTextSize(16);
                row.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
                row.setSingleLine(false);
                row.setMaxLines(2);
                row.setEllipsize(TextUtils.TruncateAt.END);
                row.setMinHeight(Math.round(56 * density));
                row.setPadding(inset, inset / 3, inset, inset / 3);
                row.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.blanc_palette_cloud, 0, 0, 0);
                row.setCompoundDrawableTintList(ColorStateList.valueOf(style.text));
                row.setCompoundDrawablePadding(inset / 2);
                return row;
            }
        };
        for (OtherDevices.Target target : targets) choices.add(target.name);
        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setCustomTitle(header)
                .setAdapter(choices, (ignored, index) -> {
                    OtherDevices.Target target = targets.get(index);
                    OtherDevices.send(url, title, target,
                            status -> PaletteSheet.reportSend(activity, status, target.name, listener));
                })
                .setNegativeButton(android.R.string.cancel, null)
                .create();
        Window window = dialog.getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new InsetDrawable(
                    TabAppearance.surface(style.raised, 28 * density), Math.round(16 * density)));
        }
        dialog.show();
        Button cancel = dialog.getButton(AlertDialog.BUTTON_NEGATIVE);
        cancel.setTextColor(style.text);
        cancel.setAllCaps(false);
        cancel.setLetterSpacing(0);
        cancel.setMinHeight(Math.round(48 * density));
        cancel.setPadding(inset, 0, inset, 0);
    }
}
