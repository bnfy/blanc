// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import org.json.JSONException;
import org.json.JSONObject;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

import java.util.Locale;
import java.util.Objects;
import java.util.Set;

/**
 * How an article looks in Reader Mode: the four choices of its page (reader.html), with Blanc for
 * iPhone's defaults (ReaderMode.swift). A value the page doesn't offer never becomes one of these.
 */
@NullMarked
public final class ReaderAppearance {
    private static final Set<String> THEMES = Set.of("system", "light", "dark", "sepia");
    private static final Set<String> FONTS = Set.of("serif", "sans", "mono");
    private static final Set<String> WIDTHS = Set.of("narrow", "comfortable", "wide");
    private static final int SMALLEST = 16;
    private static final int LARGEST = 28;

    public static final ReaderAppearance DEFAULT =
            new ReaderAppearance("system", "serif", 20, "comfortable");

    public final String theme;
    public final String font;
    public final int size;
    public final String width;

    private ReaderAppearance(String theme, String font, int size, String width) {
        this.theme = theme;
        this.font = font;
        this.size = size;
        this.width = width;
    }

    /** The appearance in {@code json}, or null if any part is missing or isn't offered. */
    public static @Nullable ReaderAppearance parse(String json) {
        JSONObject value;
        try {
            value = new JSONObject(json);
        } catch (JSONException e) {
            return null;
        }
        if (!(value.opt("theme") instanceof String theme) || !THEMES.contains(theme)) return null;
        if (!(value.opt("font") instanceof String font) || !FONTS.contains(font)) return null;
        if (!(value.opt("width") instanceof String width) || !WIDTHS.contains(width)) return null;
        if (!(value.opt("size") instanceof Integer size)
                || size < SMALLEST
                || size > LARGEST
                || size % 2 != 0) {
            return null;
        }
        return new ReaderAppearance(theme, font, size, width);
    }

    public String toJson() {
        // Every value comes from the sets above, so none needs escaping.
        return String.format(
                Locale.ROOT,
                "{\"theme\":\"%s\",\"font\":\"%s\",\"size\":%d,\"width\":\"%s\"}",
                theme,
                font,
                size,
                width);
    }

    @Override
    public boolean equals(@Nullable Object other) {
        return other instanceof ReaderAppearance that
                && theme.equals(that.theme)
                && font.equals(that.font)
                && size == that.size
                && width.equals(that.width);
    }

    @Override
    public int hashCode() {
        return Objects.hash(theme, font, size, width);
    }
}
