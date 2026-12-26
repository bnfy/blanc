// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import android.content.SharedPreferences;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

/**
 * The look Reader Mode opens with. It is kept on this device; a private tab starts with it, and a
 * change made there lasts in memory until the last private tab closes (ReaderMode.swift).
 */
@NullMarked
public final class ReaderPreferences {
    static final String KEY = "blanc.reader.appearance";

    private final SharedPreferences mPrefs;
    private @Nullable ReaderAppearance mPrivate;

    public ReaderPreferences(SharedPreferences prefs) {
        mPrefs = prefs;
    }

    public ReaderAppearance get(boolean privateTab) {
        if (privateTab && mPrivate != null) return mPrivate;
        // Read by hand: getString throws if something else was ever stored under this key.
        ReaderAppearance stored =
                mPrefs.getAll().get(KEY) instanceof String json ? ReaderAppearance.parse(json) : null;
        return stored == null ? ReaderAppearance.DEFAULT : stored;
    }

    public void set(ReaderAppearance value, boolean privateTab) {
        if (privateTab) {
            mPrivate = value;
        } else {
            mPrefs.edit().putString(KEY, value.toJson()).apply();
        }
    }

    public void privateTabsClosed() {
        mPrivate = null;
    }
}
