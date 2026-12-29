// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.InsetDrawable;
import android.view.View;
import android.view.ViewGroup;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;

import org.chromium.build.annotations.NullMarked;

/** Applied once at inflation, only to the toolbar of Chromium's Preview page sheet. */
@NullMarked
public final class PagePreviewStyle {
    private PagePreviewStyle() {}

    public static void apply(ViewGroup toolbar, boolean privateTab) {
        float density = toolbar.getResources().getDisplayMetrics().density;
        ImageView icon = toolbar.requireViewById(R.id.favicon);
        ViewGroup.MarginLayoutParams tile = (ViewGroup.MarginLayoutParams) icon.getLayoutParams();
        tile.width = tile.height = Math.round(36 * density);
        tile.setMarginEnd(Math.round(12 * density));
        int inset = Math.round(6 * density);
        icon.setPadding(inset, inset, inset, inset);
        icon.setLayoutParams(tile);

        TextView title = toolbar.requireViewById(R.id.title);
        title.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        title.setTextSize(16);
        TextView origin = toolbar.requireViewById(R.id.origin);
        origin.setTextSize(13);

        paint(toolbar, privateTab);
        IslandTheme.observe(toolbar, () -> paint(toolbar, privateTab));
    }

    private static void paint(ViewGroup toolbar, boolean privateTab) {
        int night = toolbar.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        IslandStyle style = IslandTheme.forTab(privateTab, night == Configuration.UI_MODE_NIGHT_YES);
        float density = toolbar.getResources().getDisplayMetrics().density;
        // Match the sheet's own top corners. Its shadow overlaps the live page
        // and already has its own row, so the inset must not add padding.
        Drawable sheet = toolbar.getContext().getDrawable(R.drawable.bottom_sheet_background);
        if (sheet != null) {
            View shadow = toolbar.requireViewById(R.id.shadow);
            sheet.mutate().setTint(style.raised);
            toolbar.setBackground(new InsetDrawable(sheet, 0, 0, 0, shadow.getLayoutParams().height));
            toolbar.setPadding(0, 0, 0, 0);
        }
        View icon = toolbar.requireViewById(R.id.favicon);
        icon.setBackground(TabAppearance.surface(TabAppearance.tint(style.text, 0x15), 12 * density));

        TextView title = toolbar.requireViewById(R.id.title);
        title.setTextColor(style.text);
        TextView origin = toolbar.requireViewById(R.id.origin);
        origin.setTextColor(TabAppearance.tint(style.text, 0xC0));
        ImageView security = toolbar.requireViewById(R.id.security_icon);
        security.setImageTintList(ColorStateList.valueOf(origin.getCurrentTextColor()));
        ImageView handle = toolbar.requireViewById(R.id.drag_handlebar);
        handle.setImageTintList(ColorStateList.valueOf(TabAppearance.tint(style.text, 0x66)));
        ProgressBar progress = toolbar.requireViewById(R.id.progress_bar);
        progress.setProgressTintList(ColorStateList.valueOf(style.accent));
        progress.setProgressBackgroundTintList(ColorStateList.valueOf(style.divider));

        // Keep Chromium's 48dp targets, listeners and scroll-driven visibility.
        action(toolbar.requireViewById(R.id.open_in_new_tab), style.raised, style.text);
        action(toolbar.requireViewById(R.id.close), style.text, TabAppearance.tint(style.text, 0x15));
    }

    private static void action(ImageView button, int ink, int fill) {
        float density = button.getResources().getDisplayMetrics().density;
        button.setImageTintList(ColorStateList.valueOf(ink));
        button.setBackground(new InsetDrawable(
                TabAppearance.ripple(ink, fill, 20 * density), Math.round(5 * density)));
        int inset = Math.round(14 * density);
        button.setPadding(inset, inset, inset, inset);
    }
}
