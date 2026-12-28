// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.view.Gravity;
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

    public static TextView count(Context context, int value, int ink) {
        float density = context.getResources().getDisplayMetrics().density;
        TextView badge = new TextView(context);
        badge.setText(String.valueOf(value));
        badge.setTextSize(12);
        badge.setTypeface(Typeface.DEFAULT_BOLD);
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
