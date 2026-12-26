// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;
import org.junit.runner.RunWith;

import org.chromium.base.test.BaseRobolectricTestRunner;

/** How an article looks in Reader Mode: only the values the page offers. */
@RunWith(BaseRobolectricTestRunner.class)
public class ReaderAppearanceTest {
    private static String json(String theme, String font, String size, String width) {
        return "{\"theme\":\"" + theme + "\",\"font\":\"" + font + "\",\"size\":" + size
                + ",\"width\":\"" + width + "\"}";
    }

    @Test
    public void theDefaultIsTheIPhones() {
        assertEquals(
                ReaderAppearance.parse(json("system", "serif", "20", "comfortable")),
                ReaderAppearance.DEFAULT);
    }

    @Test
    public void everyOfferedValueComesBackAsItWent() {
        for (String theme : new String[] {"system", "light", "dark", "sepia"}) {
            for (String font : new String[] {"serif", "sans", "mono"}) {
                for (int size = 16; size <= 28; size += 2) {
                    for (String width : new String[] {"narrow", "comfortable", "wide"}) {
                        ReaderAppearance value =
                                ReaderAppearance.parse(json(theme, font, "" + size, width));
                        assertEquals(theme, value.theme);
                        assertEquals(font, value.font);
                        assertEquals(size, value.size);
                        assertEquals(width, value.width);
                        assertEquals(value, ReaderAppearance.parse(value.toJson()));
                        assertEquals(value.hashCode(), ReaderAppearance.parse(value.toJson()).hashCode());
                    }
                }
            }
        }
    }

    @Test
    public void anythingElseIsRefusedWhole() {
        for (String bad : new String[] {
            json("blue", "serif", "20", "wide"),
            json("dark", "inter", "20", "wide"),
            json("dark", "serif", "17", "wide"),
            json("dark", "serif", "14", "wide"),
            json("dark", "serif", "30", "wide"),
            json("dark", "serif", "20.5", "wide"),
            json("dark", "serif", "\"20\"", "wide"),
            json("dark", "serif", "true", "wide"),
            json("dark", "serif", "20", "full"),
            "{\"theme\":\"dark\"}",
            "{}",
            "[]",
            "null",
            "",
            "not json",
        }) {
            assertNull(bad, ReaderAppearance.parse(bad));
        }
    }

    @Test
    public void appearancesDifferByEachValue() {
        ReaderAppearance base = ReaderAppearance.parse(json("dark", "serif", "20", "wide"));
        assertNotEquals(base, ReaderAppearance.parse(json("light", "serif", "20", "wide")));
        assertNotEquals(base, ReaderAppearance.parse(json("dark", "sans", "20", "wide")));
        assertNotEquals(base, ReaderAppearance.parse(json("dark", "serif", "22", "wide")));
        assertNotEquals(base, ReaderAppearance.parse(json("dark", "serif", "20", "narrow")));
    }
}
