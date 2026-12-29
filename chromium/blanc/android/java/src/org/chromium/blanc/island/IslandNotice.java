// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.island;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.os.Build;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.accessibility.AccessibilityManager;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.chromium.build.annotations.NullMarked;

/** One passive Material message on the page side of the Island. */
@NullMarked
public final class IslandNotice extends LinearLayout {
    public enum Kind {
        COPIED(R.drawable.blanc_spaces_check),
        SENT(R.drawable.blanc_palette_sent),
        SEND_ISSUE(R.drawable.blanc_palette_cloud),
        READER(R.drawable.blanc_palette_reader);

        final int icon;

        Kind(int icon) {
            this.icon = icon;
        }
    }

    public interface Listener {
        void notice(String message, Kind kind);
    }

    // Android 13 and later already show a system preview for every clipboard write.
    public static void copied(Context context, Listener listener) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
            listener.notice(context.getString(R.string.blanc_pill_notice_link_copied), Kind.COPIED);
        }
    }

    private final ImageView mMark;
    private final TextView mMessage;
    private final Runnable mExpire = () -> setVisibility(GONE);
    private final float mDensity;
    private int mInk;

    IslandNotice(Context context) {
        super(context);
        mDensity = getResources().getDisplayMetrics().density;
        setVisibility(GONE);
        setGravity(Gravity.CENTER_VERTICAL);
        setPaddingRelative(dp(8), dp(8), dp(18), dp(8));
        setElevation(dp(4));
        mMark = new ImageView(context);
        mMark.setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
        mMark.setScaleType(ImageView.ScaleType.CENTER);
        addView(mMark, new LayoutParams(dp(32), dp(32)));
        mMessage = new TextView(context);
        mMessage.setPaddingRelative(dp(10), 0, 0, 0);
        mMessage.setTextSize(14);
        mMessage.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        mMessage.setMaxLines(3);
        mMessage.setEllipsize(TextUtils.TruncateAt.END);
        mMessage.setAccessibilityLiveRegion(ACCESSIBILITY_LIVE_REGION_POLITE);
        addView(mMessage);
    }

    void applyStyle(IslandStyle style) {
        if (mInk == style.text && mMessage.getCurrentTextColor() == style.raised) return;
        mInk = style.text;
        setBackground(TabAppearance.surface(style.text, dp(24)));
        mMessage.setTextColor(style.raised);
        mMark.setBackground(TabAppearance.surface(style.raised, dp(16)));
        mMark.setImageTintList(ColorStateList.valueOf(style.text));
    }

    void show(String message, Kind kind) {
        removeCallbacks(mExpire);
        boolean entering = getVisibility() != VISIBLE;
        mMark.setImageResource(kind.icon);
        setVisibility(VISIBLE);
        mMessage.setText(message);
        if (entering && ValueAnimator.areAnimatorsEnabled()) {
            setAlpha(0);
            animate().alpha(1).setDuration(150).start();
        }
        int timeout = 5000;
        AccessibilityManager manager = getContext().getSystemService(AccessibilityManager.class);
        if (manager != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            timeout = manager.getRecommendedTimeoutMillis(timeout,
                    AccessibilityManager.FLAG_CONTENT_TEXT | AccessibilityManager.FLAG_CONTENT_ICONS);
        }
        postDelayed(mExpire, timeout);
    }

    @Override
    protected void onDetachedFromWindow() {
        removeCallbacks(mExpire);
        animate().cancel();
        setAlpha(1);
        setVisibility(GONE);
        super.onDetachedFromWindow();
    }

    @Override
    protected void onMeasure(int widthSpec, int heightSpec) {
        super.onMeasure(MeasureSpec.makeMeasureSpec(
                Math.min(dp(520), MeasureSpec.getSize(widthSpec)), MeasureSpec.AT_MOST), heightSpec);
    }

    private int dp(int value) {
        return Math.round(value * mDensity);
    }
}
