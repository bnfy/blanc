// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.app.Activity;
import android.graphics.Rect;
import android.view.MotionEvent;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;

import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.shadows.ShadowLooper;

import org.chromium.base.test.BaseRobolectricTestRunner;

@RunWith(BaseRobolectricTestRunner.class)
public class SplitLayoutTest implements SplitLayout.Actions {
    private final Rect mActive = new Rect();
    private View mPage;
    private SplitLayout mLayout;
    private View mDivider;
    private boolean mFocused;
    private int mRemoved;

    @Before
    public void setUp() {
        Activity activity = Robolectric.buildActivity(Activity.class).setup().get();
        mPage = new View(activity);
        mLayout = new SplitLayout(activity, mPage, IslandStyle.forTab(false, false), this);
        activity.setContentView(mLayout);
        mLayout.show(true, "a.test", "b.test", false);
        mDivider = child(activity.getString(R.string.blanc_split_divider_label));
    }

    @Override
    public void position(Rect rect) { mActive.set(rect); }

    @Override
    public void focusOther() { mFocused = true; }

    @Override
    public void remove(boolean active) { mRemoved = active ? 1 : 2; }

    private int dp(int size) {
        return Math.round(size * mLayout.getResources().getDisplayMetrics().density);
    }

    private void layout(int width, int height) {
        int w = dp(width);
        int h = dp(height);
        mLayout.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY));
        mLayout.layout(0, 0, w, h);
    }

    private void touch(int type, int x, int y) {
        MotionEvent event = MotionEvent.obtain(0, 10, type, dp(x), dp(y), 0);
        mLayout.dispatchTouchEvent(event);
        event.recycle();
    }

    @Test
    public void focusKeepsBothSitesInPlaceAfterRotation() {
        layout(360, 800);
        assertEquals(dp(360), mActive.width());
        assertEquals(dp(400) - dp(5), mActive.bottom);
        assertEquals(dp(400) + dp(5), mPage.getTop());
        mLayout.show(false, "b.test", "a.test", true);
        layout(360, 800);
        assertEquals(dp(400) - dp(5), mPage.getBottom());
        assertEquals(dp(400) + dp(5), mActive.top);
        layout(920, 600);
        assertEquals(dp(460) - dp(5), mPage.getRight());
        assertEquals(dp(460) + dp(5), mActive.left);
        assertEquals(dp(600), mActive.height());
    }

    @Test
    public void dragAndCancelRestoreInitialRatio() {
        layout(360, 800);
        touch(MotionEvent.ACTION_DOWN, 180, 398);
        touch(MotionEvent.ACTION_MOVE, 180, 478);
        assertEquals(.6f, mLayout.fraction(), .002f);
        touch(MotionEvent.ACTION_CANCEL, 180, 478);
        assertEquals(.5f, mLayout.fraction(), .002f);
    }

    @Test
    public void accessibleResizeClampsAndResets() {
        layout(920, 600);
        for (int i = 0; i < 15; i++) {
            assertTrue(mDivider.performAccessibilityAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD, null));
        }
        layout(920, 600);
        assertTrue(mPage.getWidth() >= dp(180));
        assertTrue(mPage.getWidth() < mActive.width());
        assertTrue(mDivider.performAccessibilityAction(AccessibilityNodeInfo.ACTION_CLICK, null));
        assertEquals(.5f, mLayout.fraction(), .001f);
    }

    @Test
    public void firstAdjustmentAfterRotationMovesFromTheVisibleDivider() {
        layout(920, 600);
        mLayout.resize(.22f);
        layout(360, 400);
        int before = mActive.bottom;
        assertTrue(mDivider.performAccessibilityAction(AccessibilityNodeInfo.ACTION_SCROLL_FORWARD, null));
        layout(360, 400);
        assertTrue(mActive.bottom > before);
    }

    @Test
    public void focusAndRemoveAreDifferentTargets() {
        layout(360, 800);
        touch(MotionEvent.ACTION_DOWN, 180, 600);
        touch(MotionEvent.ACTION_UP, 180, 600);
        ShadowLooper.idleMainLooper();
        assertTrue(mFocused);
        assertEquals(0, mRemoved);
        String remove = mLayout.getContext().getString(R.string.blanc_tab_menu_remove_from_split);
        child(remove + ", b.test").performClick();
        assertEquals(2, mRemoved);
        child(remove + ", a.test").performClick();
        assertEquals(1, mRemoved);
    }

    private View child(String description) {
        for (int i = 0; i < mLayout.getChildCount(); i++) {
            View view = mLayout.getChildAt(i);
            if (description.equals(view.getContentDescription())) return view;
        }
        throw new AssertionError(description);
    }

    @Test
    public void sideBySideTheIslandStaysOverTheMainPage() {
        // The left page, then the right one, on a 1920-wide window.
        assertArrayEquals(new int[] {0, 965}, SplitLayout.islandMargins(0, 955, 1920, 0, 0, 700));
        assertArrayEquals(new int[] {965, 0}, SplitLayout.islandMargins(965, 1920, 1920, 0, 0, 700));
        // A side navigation bar keeps its room.
        assertArrayEquals(new int[] {965, 126}, SplitLayout.islandMargins(965, 1920, 1920, 0, 126, 700));
        // A page too narrow for the Island lends it room from the next one, never past the bars.
        assertArrayEquals(new int[] {0, 1220}, SplitLayout.islandMargins(0, 540, 1920, 0, 0, 700));
        assertArrayEquals(new int[] {1220, 0}, SplitLayout.islandMargins(1380, 1920, 1920, 0, 0, 700));
        assertArrayEquals(new int[] {0, 0}, SplitLayout.islandMargins(0, 300, 600, 0, 0, 700));
    }
}
