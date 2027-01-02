// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.graphics.drawable.RippleDrawable;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.chromium.build.annotations.NullMarked;

/** Shared Material feedback and counts for the open Island and the tab grid. */
@NullMarked
public final class TabAppearance {
    private TabAppearance() {}

    public static int tint(int ink, int alpha) {
        return (ink & 0x00FFFFFF) | (alpha << 24);
    }

    public static GradientDrawable surface(int color, float radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(radius);
        return shape;
    }

    public static RippleDrawable ripple(int ink, int fill, float radius) {
        return new RippleDrawable(ColorStateList.valueOf(tint(ink, 0x24)),
                surface(fill, radius), surface(Color.WHITE, radius));
    }

    /** One inverse Material surface for tab, group and Space Undo. The visual chip
     * is inset inside its 48dp tap target. Keep the message flexible for long Space names. */
    public static void styleUndo(LinearLayout banner, TextView label, TextView undo, IslandStyle style, int icon) {
        float density = banner.getResources().getDisplayMetrics().density;
        int gap = Math.round(10 * density);
        int inset = Math.round(6 * density);
        banner.setPaddingRelative(Math.round(16 * density), inset, inset, inset);
        banner.setBackground(surface(style.text, 24 * density));
        banner.setElevation(4 * density);
        banner.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        label.setCompoundDrawablesRelativeWithIntrinsicBounds(icon, 0, 0, 0);
        label.setCompoundDrawableTintList(ColorStateList.valueOf(style.raised));
        label.setCompoundDrawablePadding(gap);
        label.setPaddingRelative(0, 0, gap, 0);
        label.setTextColor(style.raised);
        label.setTextSize(14);
        label.setTextAppearance(R.style.BlancTextLabel);
        label.setSingleLine(false);
        label.setMaxLines(2);
        label.setEllipsize(TextUtils.TruncateAt.END);
        undo.setTextColor(style.text);
        undo.setTextSize(14);
        undo.setTextAppearance(R.style.BlancTextAction);
        undo.setGravity(Gravity.CENTER);
        undo.setMinHeight(Math.round(48 * density));
        undo.setMinWidth(Math.round(48 * density));
        undo.setBackground(new InsetDrawable(ripple(style.text, style.raised, 20 * density), 0, inset, 0, inset));
        int side = Math.round(16 * density);
        undo.setPadding(side, inset, side, inset);
    }

    public static TextView count(Context context, int value, int ink) {
        float density = context.getResources().getDisplayMetrics().density;
        TextView badge = new TextView(context);
        badge.setText(String.valueOf(value));
        badge.setTextSize(12);
        badge.setTextAppearance(R.style.BlancTextCount);
        badge.setGravity(Gravity.CENTER);
        badge.setSingleLine();
        badge.setTextColor(ink);
        int size = Math.round(22 * density);
        int inset = Math.round(6 * density);
        badge.setMinHeight(size);
        badge.setMinWidth(size);
        badge.setPadding(inset, 0, inset, 0);
        badge.setBackground(surface(tint(ink, 0x15), size));
        return badge;
    }
}
