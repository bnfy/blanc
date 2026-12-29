// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.palette;

import android.view.MotionEvent;
import android.view.VelocityTracker;
import android.view.View;
import android.view.ViewConfiguration;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

/**
 * Dragging the open Island's sheet back toward the Island closes it, as on the iPhone
 * (PalettePanelDrag.swift, #1682): 60 dp, or a flick that would carry it 160. A drag away never
 * does. Values are in dp.
 */
@NullMarked
public final class PanelDrag {
    /** How far a drag toward the Island must go to close the sheet. */
    public static final float CLOSE_DP = 60;

    /** How far a flick's projected end must reach. */
    public static final float FLICK_DP = 160;

    /** A flick's projected end, as UIKit projects it: velocity times about half a second. */
    static final float PROJECTION_SECONDS = 0.5f;

    private PanelDrag() {}

    /**
     * @param translation the finger's travel, down positive
     * @param predicted where a flick would carry it
     * @param atTop the Island is at the top, so closing is upward
     */
    public static boolean closes(float translation, float predicted, boolean atTop) {
        float direction = atTop ? -1 : 1;
        return direction * translation >= CLOSE_DP || direction * predicted >= FLICK_DP;
    }

    /**
     * Whether a drag that began on the list is the sheet's: it goes toward the Island, more down or
     * up than sideways (a row's own swipe), and the list had nothing left to scroll that way.
     */
    public static boolean fromList(float dx, float dy, boolean listAtEnd, boolean atTop) {
        return listAtEnd && (atTop ? -dy : dy) > Math.abs(dx);
    }

    /**
     * Follows a vertical drag that starts on one of the sheet's handles (its search and action
     * rows), or on its list when that is scrolled all the way ({@link #fromList}), as a sheet does
     * elsewhere on Android, and closes the sheet when {@link #closes} says so. The sheet's layout
     * forwards its touches here from onInterceptTouchEvent and onTouchEvent.
     */
    static final class Tracker {
        private final float mDensity;
        private final boolean mAtTop;
        private final Runnable mClose;
        private final View mList;
        private final View[] mHandles;
        private float mDownX;
        private float mDownY;
        private boolean mOnHandle;
        private boolean mListAtEnd;
        private boolean mDragging;
        private @Nullable VelocityTracker mVelocity;

        Tracker(float density, boolean atTop, Runnable close, View list, View... handles) {
            mDensity = density;
            mAtTop = atTop;
            mClose = close;
            mList = list;
            mHandles = handles;
        }

        /** Whether the sheet takes over this gesture: a vertical drag from a handle or the list. */
        boolean intercept(MotionEvent event) {
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    mDownX = event.getX();
                    mDownY = event.getY();
                    mOnHandle = onHandle(event.getY());
                    mListAtEnd = !mList.canScrollVertically(mAtTop ? 1 : -1);
                    mDragging = false;
                    track(event);
                    return false;
                case MotionEvent.ACTION_MOVE:
                    track(event);
                    int slop = ViewConfiguration.get(mHandles[0].getContext()).getScaledTouchSlop();
                    float dy = event.getY() - mDownY;
                    if (Math.abs(dy) > slop && (mOnHandle || fromList(event.getX() - mDownX, dy, mListAtEnd, mAtTop))) {
                        mDragging = true;
                    }
                    return mDragging;
                default:
                    reset();
                    return false;
            }
        }

        /** Follows the drag it took over; on lifting, closes the sheet if it went far enough. */
        boolean touch(MotionEvent event) {
            int action = event.getActionMasked();
            if (!mDragging) {
                // Between two buttons nothing else takes the touch, so the sheet is never asked to take it over.
                return action == MotionEvent.ACTION_MOVE && intercept(event);
            }
            track(event);
            if (action == MotionEvent.ACTION_UP && mVelocity != null) {
                mVelocity.computeCurrentVelocity(1000);
                float dy = (event.getY() - mDownY) / mDensity;
                float predicted = dy + mVelocity.getYVelocity() / mDensity * PROJECTION_SECONDS;
                reset();
                if (closes(dy, predicted, mAtTop)) mClose.run();
            } else if (action == MotionEvent.ACTION_CANCEL) {
                reset();
            }
            return true;
        }

        private boolean onHandle(float y) {
            for (View handle : mHandles) {
                // A row left out of a short sheet keeps its old bounds.
                if (handle.getVisibility() == View.VISIBLE && y >= handle.getTop() && y < handle.getBottom()) return true;
            }
            return false;
        }

        private void track(MotionEvent event) {
            if (mVelocity == null) mVelocity = VelocityTracker.obtain();
            mVelocity.addMovement(event);
        }

        private void reset() {
            mDragging = false;
            mOnHandle = false;
            if (mVelocity != null) {
                mVelocity.recycle();
                mVelocity = null;
            }
        }
    }
}
