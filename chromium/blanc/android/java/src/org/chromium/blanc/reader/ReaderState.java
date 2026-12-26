// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import org.chromium.build.annotations.NullMarked;

/**
 * One tab's reader. Looking for an article and extracting it take a moment, and the page can move
 * on meanwhile, so each question carries the generation it was asked in and an answer from an
 * earlier one changes nothing.
 */
@NullMarked
public final class ReaderState {
    private int mGeneration;
    private boolean mAvailable;
    private boolean mOpening;
    private boolean mActive;

    /** Whether the page looks like an article, so the reader is on offer. */
    public boolean available() {
        return mAvailable;
    }

    /** Whether the reader is open over the page. */
    public boolean active() {
        return mActive;
    }

    public int generation() {
        return mGeneration;
    }

    /** The tab shows another page, or the same one at another address. */
    public void navigated() {
        mGeneration++;
        mAvailable = false;
        mOpening = false;
        mActive = false;
    }

    public void probed(int generation, boolean article) {
        if (generation == mGeneration) mAvailable = article;
    }

    /** Starts opening: the generation to finish with, or -1 while it opens or is open. */
    public int begin() {
        if (mOpening || mActive) return -1;
        mOpening = true;
        return mGeneration;
    }

    /** The extraction's answer. True when the reader should open. */
    public boolean finish(int generation, boolean article) {
        if (!mOpening || generation != mGeneration) return false;
        mOpening = false;
        mAvailable = article;
        mActive = article;
        return article;
    }

    /** The person left the reader, or stopped it opening. The page is still there to read. */
    public void exit() {
        if (mOpening) mGeneration++;
        mOpening = false;
        mActive = false;
    }
}
