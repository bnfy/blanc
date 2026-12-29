// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.os.Build;
import android.view.ContextThemeWrapper;
import android.view.MenuItem;
import android.view.View;
import android.widget.PopupMenu;

import org.chromium.build.annotations.NullMarked;

/** A platform popup with the Island's raised card. Keep its native rows, ripple and submenus. */
@NullMarked
public final class ActionMenu {
    private ActionMenu() {}

    public static PopupMenu create(View anchor, IslandStyle style) {
        ContextThemeWrapper context = new ContextThemeWrapper(anchor.getContext(),
                style.dark ? android.R.style.ThemeOverlay_Material_Dark : android.R.style.ThemeOverlay_Material_Light);
        // A private tab can be dark even on a light phone. Resolve night resources
        // locally without changing the window that owns the menu.
        Configuration config = new Configuration();
        config.uiMode = style.dark ? Configuration.UI_MODE_NIGHT_YES : Configuration.UI_MODE_NIGHT_NO;
        context.applyOverrideConfiguration(config);
        context.getTheme().applyStyle(IslandTheme.overlay(), true);
        context.getTheme().applyStyle(R.style.ThemeOverlay_Blanc_Actions, true);
        PopupMenu popup = new PopupMenu(context, anchor);
        popup.getMenu().setGroupDividerEnabled(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) popup.setForceShowIcon(true);
        return popup;
    }

    public static MenuItem icon(MenuItem item, int drawable, int tint) {
        return item.setIcon(drawable).setIconTintList(ColorStateList.valueOf(tint));
    }
}
