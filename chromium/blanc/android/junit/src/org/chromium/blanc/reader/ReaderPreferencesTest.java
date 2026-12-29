// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import static org.junit.Assert.assertEquals;

import android.content.Context;
import android.content.SharedPreferences;

import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RuntimeEnvironment;

import org.chromium.base.test.BaseRobolectricTestRunner;

/** The reader's look is remembered; a private tab's never leaves memory. */
@RunWith(BaseRobolectricTestRunner.class)
public class ReaderPreferencesTest {
    private static final String KEY = "blanc.reader.appearance";
    private static final ReaderAppearance SEPIA =
            ReaderAppearance.parse("{\"theme\":\"sepia\",\"font\":\"sans\",\"size\":24,\"width\":\"wide\"}");
    private static final ReaderAppearance DARK =
            ReaderAppearance.parse("{\"theme\":\"dark\",\"font\":\"mono\",\"size\":16,\"width\":\"narrow\"}");

    private final SharedPreferences mPrefs =
            RuntimeEnvironment.getApplication().getSharedPreferences("reader", Context.MODE_PRIVATE);
    private final ReaderPreferences mReader = new ReaderPreferences(mPrefs);

    @Test
    public void startsWithTheDefault() {
        assertEquals(ReaderAppearance.DEFAULT, mReader.get(false));
        assertEquals(ReaderAppearance.DEFAULT, mReader.get(true));
    }

    @Test
    public void aPrivateTabStartsWithTheUsualLookAndKeepsItsOwnInMemory() {
        mReader.set(SEPIA, false);
        assertEquals(SEPIA, mReader.get(true));
        String stored = mPrefs.getString(KEY, "");
        mReader.set(DARK, true);
        assertEquals(SEPIA, mReader.get(false));
        assertEquals(DARK, mReader.get(true));
        assertEquals("nothing private is stored", stored, mPrefs.getString(KEY, ""));
        assertEquals(1, mPrefs.getAll().size());
    }

    @Test
    public void closingThePrivateTabsForgetsTheirLook() {
        mReader.set(SEPIA, false);
        mReader.set(DARK, true);
        mReader.privateTabsClosed();
        assertEquals(SEPIA, mReader.get(true));
        assertEquals(SEPIA, mReader.get(false));
    }

    @Test
    public void theNextLaunchReadsTheUsualLookOnly() {
        mReader.set(SEPIA, false);
        mReader.set(DARK, true);
        ReaderPreferences next = new ReaderPreferences(mPrefs);
        assertEquals(SEPIA, next.get(false));
        assertEquals(SEPIA, next.get(true));
    }

    @Test
    public void aStoredValueTheReaderDoesNotOfferReadsAsTheDefault() {
        for (String bad : new String[] {
            "{\"theme\":\"dark\",\"font\":\"inter\",\"size\":20,\"width\":\"wide\"}",
            "{\"theme\":\"dark\",\"font\":\"serif\",\"size\":17,\"width\":\"wide\"}",
            "damaged",
        }) {
            mPrefs.edit().putString(KEY, bad).commit();
            assertEquals(bad, ReaderAppearance.DEFAULT, new ReaderPreferences(mPrefs).get(false));
        }
    }

    @Test
    public void aStoredValueOfAnotherTypeReadsAsTheDefault() {
        mPrefs.edit().putInt(KEY, 7).commit();
        assertEquals(ReaderAppearance.DEFAULT, new ReaderPreferences(mPrefs).get(false));
    }
}
