// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import org.chromium.blanc.settings.VisualThemes;
import org.chromium.build.annotations.NullMarked;

/**
 * The Island's colors, as Blanc for iPhone draws it before Liquid Glass (BrowserStyle.swift and
 * IslandSurface.swift): the theme's raised fill, a hairline border at 70%, a soft shadow, and
 * dividers in the text color at 13%. A private tab's Island is always dark.
 */
@NullMarked
public final class IslandStyle {
    public final boolean dark;
    public final int canvas;
    public final int raised;
    public final int border;
    public final int text;
    public final int accent;
    public final int divider;

    /** The shadow's black, 0–255 (10% light, 25% dark). */
    public final int shadowAlpha;

    private IslandStyle(boolean dark, VisualThemes.Palette palette) {
        this.dark = dark;
        canvas = palette.canvas;
        raised = palette.surface;
        border = (palette.separator & 0x00FFFFFF) | 0xB3000000;
        text = palette.ink;
        accent = palette.accent;
        divider = (text & 0x00FFFFFF) | 0x21000000;
        shadowAlpha = dark ? 64 : 26;
    }

    public static IslandStyle forTab(boolean privateTab, boolean systemDark) {
        return forTab(privateTab, systemDark, VisualThemes.DEFAULT);
    }

    public static IslandStyle forTab(boolean privateTab, boolean systemDark, String scheme) {
        return new IslandStyle(privateTab || systemDark, VisualThemes.colors(scheme, systemDark, privateTab));
    }
}
