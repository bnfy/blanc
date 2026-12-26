// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.reader;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;
import org.junit.runner.RunWith;

import org.chromium.base.test.BaseRobolectricTestRunner;

/** One tab's reader: offered on an article, opened once, and gone when the page moves on. */
@RunWith(BaseRobolectricTestRunner.class)
public class ReaderStateTest {
    private final ReaderState mState = new ReaderState();

    @Test
    public void anArticleOffersTheReader() {
        assertFalse(mState.available());
        mState.probed(mState.generation(), true);
        assertTrue(mState.available());
        assertFalse(mState.active());
        mState.probed(mState.generation(), false);
        assertFalse(mState.available());
    }

    @Test
    public void aLateAnswerAboutAnOlderPageChangesNothing() {
        int old = mState.generation();
        mState.navigated();
        mState.probed(old, true);
        assertFalse(mState.available());
        mState.probed(mState.generation(), true);
        mState.probed(old, false);
        assertTrue(mState.available());
    }

    @Test
    public void itOpensOnceAtATime() {
        int generation = mState.begin();
        assertEquals(mState.generation(), generation);
        assertEquals("busy", -1, mState.begin());
        assertTrue(mState.finish(generation, true));
        assertTrue(mState.active());
        assertTrue("an article that opened is one", mState.available());
        assertEquals("already open", -1, mState.begin());
        assertFalse("one answer opens it once", mState.finish(generation, true));
    }

    @Test
    public void thePageMovingOnStopsAnOpeningReader() {
        mState.probed(mState.generation(), true);
        int generation = mState.begin();
        mState.navigated();
        assertFalse(mState.finish(generation, true));
        assertFalse(mState.active());
        assertFalse(mState.available());
        assertTrue("the new page can open its own", mState.finish(mState.begin(), true));
    }

    @Test
    public void thePageMovingOnClosesAnOpenReader() {
        mState.finish(mState.begin(), true);
        mState.navigated();
        assertFalse(mState.active());
        assertFalse(mState.available());
    }

    @Test
    public void aPageThatTurnsOutNotToBeAnArticleIsNoLongerOffered() {
        mState.probed(mState.generation(), true);
        assertFalse(mState.finish(mState.begin(), false));
        assertFalse(mState.active());
        assertFalse(mState.available());
        assertTrue("it can be asked again", mState.begin() != -1);
    }

    @Test
    public void leavingKeepsTheArticleOnOffer() {
        mState.finish(mState.begin(), true);
        mState.exit();
        assertFalse(mState.active());
        assertTrue(mState.available());
        assertTrue(mState.finish(mState.begin(), true));
    }

    @Test
    public void leavingWhileItOpensStopsIt() {
        mState.probed(mState.generation(), true);
        int generation = mState.begin();
        mState.exit();
        assertFalse(mState.finish(generation, true));
        assertFalse(mState.active());
        assertTrue(mState.available());
        int again = mState.begin();
        assertFalse("the first answer doesn't open the second try", mState.finish(generation, true));
        assertTrue(mState.finish(again, true));
    }
}
