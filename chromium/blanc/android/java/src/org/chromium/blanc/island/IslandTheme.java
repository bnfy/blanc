// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.view.View;

import org.chromium.base.ContextUtils;
import org.chromium.blanc.settings.SettingsStore;
import org.chromium.blanc.settings.VisualThemes;
import org.chromium.build.annotations.NullMarked;

/** Read at first draw. Listen for local and sync edits only for the life of the view. */
@NullMarked
public final class IslandTheme {
    private IslandTheme() {}

    private static String scheme() {
        return new SettingsStore(ContextUtils.getAppSharedPreferences()).visualTheme();
    }

    public static IslandStyle forTab(boolean privateTab, boolean dark) {
        return IslandStyle.forTab(privateTab, dark, scheme());
    }

    public static int accent(View view) {
        int night = view.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return VisualThemes.colors(scheme(), night == Configuration.UI_MODE_NIGHT_YES, false).accent;
    }

    public static int overlay() {
        switch (scheme()) {
            case "champagne": return R.style.ThemeOverlay_Blanc_Settings_champagne;
            case "monochrome": return R.style.ThemeOverlay_Blanc_Settings_monochrome;
            case "midnight": return R.style.ThemeOverlay_Blanc_Settings_midnight;
            case "sage": return R.style.ThemeOverlay_Blanc_Settings_sage;
            case "terracotta": return R.style.ThemeOverlay_Blanc_Settings_terracotta;
            case "obsidian": return R.style.ThemeOverlay_Blanc_Settings_obsidian;
            case "muted-blues": return R.style.ThemeOverlay_Blanc_Settings_muted_blues;
            default: return R.style.ThemeOverlay_Blanc_Settings_golden;
        }
    }

    public static void observe(View view, Runnable repaint) {
        SharedPreferences prefs = ContextUtils.getAppSharedPreferences();
        View.OnAttachStateChangeListener observer = new View.OnAttachStateChangeListener() {
            private final SharedPreferences.OnSharedPreferenceChangeListener mListener = (p, key) -> {
                if (SettingsStore.VISUAL_THEME_KEY.equals(key)) repaint.run();
            };

            @Override
            public void onViewAttachedToWindow(View v) {
                prefs.registerOnSharedPreferenceChangeListener(mListener);
            }

            @Override
            public void onViewDetachedFromWindow(View v) {
                prefs.unregisterOnSharedPreferenceChangeListener(mListener);
            }
        };
        view.addOnAttachStateChangeListener(observer);
        if (view.isAttachedToWindow()) observer.onViewAttachedToWindow(view);
    }
}
