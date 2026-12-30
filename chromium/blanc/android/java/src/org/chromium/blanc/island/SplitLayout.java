// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.annotation.SuppressLint;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.TextUtils;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowInsets;
import android.view.accessibility.AccessibilityNodeInfo;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.SeekBar;
import android.widget.TextView;

import androidx.core.graphics.Insets;
import androidx.core.view.WindowInsetsCompat;

import org.chromium.build.annotations.NullMarked;
import org.chromium.build.annotations.Nullable;

/**
 * Controls above the normal page holder. Only the other pane and the controls take touches.
 * Keep the real page holder in its original parent so Chromium retains its focus and input hooks.
 */
@NullMarked
public final class SplitLayout extends FrameLayout {
    public interface Actions {
        void position(Rect active);
        void focusOther();
        void remove(boolean active);
    }

    private final Actions mActions;
    private final View mPage;
    private final View mFocus;
    private final View mOutline;
    private final View mGutter;
    private final Divider mDivider;
    private final TextView mSite;
    private final ImageButton mLeave;
    private final ImageButton mRemove;
    // The Island's 44, its 10 to the system bar, and 8 between it and a button.
    private static final int ISLAND_ROW_DP = 62;

    private final Rect mBars = new Rect();
    private final Rect mActive = new Rect();
    private final Rect mOther = new Rect();
    private boolean mFirst;
    private boolean mAcross;
    private boolean mIslandTop;
    private float mFraction = 0.5f;
    private float mMinimum;

    public SplitLayout(Context context, View page, IslandStyle style, Actions actions) {
        super(context);
        mActions = actions;
        mPage = page;
        addView(page);
        mFocus = new View(context);
        mFocus.setFocusable(true);
        mFocus.setOnClickListener(v -> actions.focusOther());
        addView(mFocus);

        mGutter = new View(context);
        mGutter.setBackgroundColor(style.canvas);
        addView(mGutter);
        GradientDrawable outline = TabAppearance.surface(Color.TRANSPARENT, dp(12));
        outline.setStroke(dp(2), style.accent);
        mOutline = new View(context);
        mOutline.setBackground(outline);
        addView(mOutline);

        mSite = new TextView(context);
        mSite.setTextColor(style.text);
        mSite.setTextSize(14);
        mSite.setTextAppearance(R.style.BlancTextAction);
        mSite.setSingleLine();
        mSite.setEllipsize(TextUtils.TruncateAt.MIDDLE);
        mSite.setGravity(Gravity.CENTER_VERTICAL);
        mSite.setPadding(dp(16), 0, dp(56), 0);
        mSite.setBackground(TabAppearance.ripple(style.text, style.raised, dp(24)));
        mSite.setElevation(dp(3));
        mSite.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        mSite.setOnClickListener(v -> actions.focusOther());
        addView(mSite);
        mLeave = removeButton(style, true);
        mRemove = removeButton(style, false);
        mDivider = new Divider(context, style);
        addView(mDivider);
    }

    private ImageButton removeButton(IslandStyle style, boolean active) {
        ImageButton button = new ImageButton(getContext());
        button.setImageResource(R.drawable.blanc_action_close);
        button.setColorFilter(style.text);
        button.setElevation(dp(active ? 3 : 4));
        button.setPadding(dp(14), dp(14), dp(14), dp(14));
        button.setBackground(TabAppearance.ripple(style.text,
                active ? style.raised : Color.TRANSPARENT, dp(24)));
        button.setOnClickListener(v -> mActions.remove(active));
        addView(button);
        return button;
    }

    /** Update the labels and focus, leaving the two physical sides and their ratio intact. */
    public void show(boolean first, String active, String other, boolean islandTop) {
        mFirst = first;
        mIslandTop = islandTop;
        mSite.setText(other);
        mFocus.setContentDescription(getContext().getString(R.string.blanc_split_corner_label, other));
        String remove = getContext().getString(R.string.blanc_tab_menu_remove_from_split);
        mLeave.setContentDescription(remove + ", " + active);
        mRemove.setContentDescription(remove + ", " + other);
        requestLayout();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    /**
     * The left and right margins that keep the Island over the main page. A page too narrow for the
     * Island gives it `min` from its own side of the window.
     */
    static int[] islandMargins(int left, int right, int width, int barLeft, int barRight, int min) {
        int before = Math.max(barLeft, left);
        int after = Math.max(barRight, width - right);
        int missing = min - (width - before - after);
        if (missing > 0) {
            if (left <= width - right) after = Math.max(barRight, after - missing);
            else before = Math.max(barLeft, before - missing);
        }
        return new int[] {before, after};
    }

    float fraction() { return mFraction; }

    /** The main page's place in the window while the pages are side by side, or null. */
    @Nullable Rect besidePane() {
        if (!mAcross || mActive.isEmpty()) return null;
        int[] at = new int[2];
        getLocationInWindow(at);
        Rect pane = new Rect(mActive);
        pane.offset(at[0], at[1]);
        return pane;
    }

    void resize(float fraction) {
        if (!Float.isFinite(fraction)) return;
        mFraction = Math.max(mMinimum, Math.min(1 - mMinimum, fraction));
        requestLayout();
    }

    private float displayedFraction() {
        return Math.max(mMinimum, Math.min(1 - mMinimum, mFraction));
    }

    private static void measureExactly(View view, int w, int h) {
        view.measure(MeasureSpec.makeMeasureSpec(Math.max(0, w), MeasureSpec.EXACTLY),
                MeasureSpec.makeMeasureSpec(Math.max(0, h), MeasureSpec.EXACTLY));
    }

    @Override
    protected void onMeasure(int widthSpec, int heightSpec) {
        int w = MeasureSpec.getSize(widthSpec);
        int h = MeasureSpec.getSize(heightSpec);
        setMeasuredDimension(w, h);
        mAcross = w >= dp(600) || (w >= dp(480) && w > h);
        int length = Math.max(1, mAcross ? w : h);
        int gap = dp(5);
        mMinimum = Math.min(.5f, Math.max(.22f, (float) (dp(mAcross ? 180 : 132) + gap) / length));
        int center = Math.round(length * displayedFraction());
        Rect first = mFirst ? mActive : mOther;
        Rect second = mFirst ? mOther : mActive;
        first.set(0, 0, mAcross ? center - gap : w, mAcross ? h : center - gap);
        second.set(mAcross ? center + gap : 0, mAcross ? 0 : center + gap, w, h);
        measureExactly(mPage, mOther.width(), mOther.height());
        measureExactly(mFocus, mOther.width(), mOther.height());
        measureExactly(mOutline, mActive.width(), mActive.height());
        measureExactly(mGutter, mAcross ? gap * 2 : w, mAcross ? h : gap * 2);
        measureExactly(mDivider, dp(mAcross ? 48 : 104), dp(mAcross ? 104 : 48));
        measureExactly(mLeave, dp(48), dp(48));
        measureExactly(mRemove, dp(48), dp(48));
    }

    private static void place(View view, int x, int y) {
        view.layout(x, y, x + view.getMeasuredWidth(), y + view.getMeasuredHeight());
    }

    // How far the system bars reach over this view: buttons stand clear of them, as the Island does.
    private void readBars() {
        WindowInsets insets = getRootWindowInsets();
        View window = getRootView();
        mBars.setEmpty();
        if (insets == null || window == this) return;
        Insets bars = WindowInsetsCompat.toWindowInsetsCompat(insets)
                .getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        int[] at = new int[2];
        getLocationInWindow(at);
        mBars.right = Math.max(0, bars.right - (window.getWidth() - at[0] - getWidth()));
        mBars.bottom = Math.max(0, bars.bottom - (window.getHeight() - at[1] - getHeight()));
    }

    @Override
    public WindowInsets onApplyWindowInsets(WindowInsets insets) {
        requestLayout();
        return super.onApplyWindowInsets(insets);
    }

    private void corner(Rect pane, ImageButton button, boolean site) {
        // Keep the page heading clear. Leave the Island a row when it floats below the page.
        boolean aboveSeam = pane.bottom < getHeight();
        int below = aboveSeam ? dp(24) : mBars.bottom + dp(mIslandTop ? 12 : ISLAND_ROW_DP);
        int y = Math.max(pane.top + dp(8), pane.bottom - dp(48) - below);
        int edge = pane.right - dp(12) - (pane.right < getWidth() ? 0 : mBars.right);
        if (site) {
            // Measured here, once it's known how much of the page the system bars leave.
            mSite.measure(MeasureSpec.makeMeasureSpec(
                    Math.max(dp(48), Math.min(dp(264), edge - pane.left - dp(12))), MeasureSpec.AT_MOST),
                    MeasureSpec.makeMeasureSpec(dp(48), MeasureSpec.EXACTLY));
            place(mSite, edge - mSite.getMeasuredWidth(), y);
        }
        place(button, edge - dp(48), y);
    }

    @Override
    protected void onLayout(boolean changed, int l, int t, int r, int b) {
        place(mPage, mOther.left, mOther.top);
        place(mFocus, mOther.left, mOther.top);
        place(mOutline, mActive.left, mActive.top);
        Rect first = mFirst ? mActive : mOther;
        place(mGutter, mAcross ? first.right : 0, mAcross ? 0 : first.bottom);
        place(mDivider, mGutter.getLeft() + (mGutter.getWidth() - mDivider.getMeasuredWidth()) / 2,
                mGutter.getTop() + (mGutter.getHeight() - mDivider.getMeasuredHeight()) / 2);
        readBars();
        corner(mActive, mLeave, false);
        corner(mOther, mRemove, true);
        if (!mActive.isEmpty()) mActions.position(mActive);
    }

    /** A short, generous touch target leaves both pages scrollable right up to the seam. */
    private final class Divider extends FrameLayout {
        private final GestureDetector mGestures;
        private float mStart;
        private float mOrigin;

        Divider(Context context, IslandStyle style) {
            super(context);
            setContentDescription(context.getString(R.string.blanc_split_divider_label));
            setFocusable(true);
            setClickable(true);
            setBackground(TabAppearance.ripple(style.accent, Color.TRANSPARENT, dp(24)));
            View grip = new View(context);
            grip.setBackground(TabAppearance.surface(style.text, dp(4)));
            addView(grip, new LayoutParams(dp(6), dp(46), Gravity.CENTER));
            mGestures = new GestureDetector(context, new GestureDetector.SimpleOnGestureListener() {
                @Override
                public boolean onDoubleTap(MotionEvent event) {
                    return performClick();
                }
            });
        }

        @Override
        protected void onLayout(boolean changed, int l, int t, int r, int b) {
            super.onLayout(changed, l, t, r, b);
            getChildAt(0).setRotation(mAcross ? 0 : 90);
        }

        @Override
        public boolean performClick() {
            super.performClick();
            resize(.5f);
            return true;
        }

        // A double tap is the click here (mGestures); a single tap does nothing.
        @SuppressLint("ClickableViewAccessibility")
        @Override
        public boolean onTouchEvent(MotionEvent event) {
            mGestures.onTouchEvent(event);
            float position = mAcross ? event.getRawX() : event.getRawY();
            switch (event.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    getParent().requestDisallowInterceptTouchEvent(true);
                    setPressed(true);
                    mStart = displayedFraction();
                    mOrigin = position;
                    break;
                case MotionEvent.ACTION_MOVE:
                    int size = mAcross ? SplitLayout.this.getWidth() : SplitLayout.this.getHeight();
                    resize(mStart + (position - mOrigin) / Math.max(1, size));
                    break;
                case MotionEvent.ACTION_CANCEL:
                    resize(mStart);
                    setPressed(false);
                    break;
                case MotionEvent.ACTION_UP:
                    setPressed(false);
                    break;
                default:
                    break;
            }
            return true;
        }

        @Override
        public boolean onKeyDown(int code, KeyEvent event) {
            if (code == (mAcross ? KeyEvent.KEYCODE_DPAD_LEFT : KeyEvent.KEYCODE_DPAD_UP)) {
                resize(displayedFraction() - .05f);
            } else if (code == (mAcross ? KeyEvent.KEYCODE_DPAD_RIGHT : KeyEvent.KEYCODE_DPAD_DOWN)) {
                resize(displayedFraction() + .05f);
            } else {
                return super.onKeyDown(code, event);
            }
            return true;
        }

        @Override
        @SuppressWarnings("deprecation") // RangeInfo's constructor requires Android 11.
        public void onInitializeAccessibilityNodeInfo(AccessibilityNodeInfo info) {
            super.onInitializeAccessibilityNodeInfo(info);
            info.setClassName(SeekBar.class.getName());
            info.setRangeInfo(AccessibilityNodeInfo.RangeInfo.obtain(
                    AccessibilityNodeInfo.RangeInfo.RANGE_TYPE_PERCENT, mMinimum * 100,
                    (1 - mMinimum) * 100, displayedFraction() * 100));
            info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_BACKWARD);
            info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SCROLL_FORWARD);
            info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS);
            info.addAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_CLICK);
        }

        @Override
        public boolean performAccessibilityAction(int action, @Nullable Bundle args) {
            if (action == AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD) resize(displayedFraction() - .05f);
            else if (action == AccessibilityNodeInfo.ACTION_SCROLL_FORWARD) resize(displayedFraction() + .05f);
            else if (action == AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_PROGRESS.getId()
                    && args != null) {
                resize(args.getFloat(AccessibilityNodeInfo.ACTION_ARGUMENT_PROGRESS_VALUE) / 100);
            } else if (action == AccessibilityNodeInfo.ACTION_CLICK) return performClick();
            else return super.performAccessibilityAction(action, args);
            return true;
        }
    }
}
