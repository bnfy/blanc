// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.find;

import android.app.Activity;
import android.app.Dialog;
import android.content.res.ColorStateList;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.os.Build;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import org.chromium.blanc.island.IslandStyle;
import org.chromium.blanc.island.IslandTheme;
import org.chromium.blanc.island.R;
import org.chromium.blanc.island.TabAppearance;
import org.chromium.build.annotations.NullMarked;

/**
 * The Island's Find controls above the keyboard. On a phone the actions sit below
 * the field so typing never competes with the result count. Back or Done ends Find.
 */
@NullMarked
public final class FindCapsule extends Dialog {
    /** Chromium's find in page (FindInPageBridge on the phone). */
    public interface Finder {
        void find(String text, boolean forward);

        void stop();
    }

    private final Finder mFinder;
    private final EditText mField;
    private final TextView mCount;
    private final ImageButton mPrevious;
    private final ImageButton mNext;
    private final ImageButton mClear;
    private final TextView mDone;
    private final float mDensity;

    private FindCapsule(Activity activity, Finder finder, boolean privateTab) {
        super(activity);
        mFinder = finder;
        mDensity = activity.getResources().getDisplayMetrics().density;
        int target = dp(48);
        LinearLayout search = new LinearLayout(activity);
        LinearLayout actions = new LinearLayout(activity);
        FrameLayout status = new FrameLayout(activity);
        LinearLayout bar = new LinearLayout(activity) {
            // Reflow when the window changes size without recreating the activity.
            @Override
            protected void onMeasure(int width, int height) {
                int available = Math.min(MeasureSpec.getSize(width), dp(560));
                boolean stacked = available < dp(456) || getResources().getConfiguration().fontScale > 1.3f;
                setOrientation(stacked ? VERTICAL : HORIZONTAL);
                LayoutParams field = (LayoutParams) search.getLayoutParams();
                field.width = stacked ? LayoutParams.MATCH_PARENT : 0;
                field.weight = stacked ? 0 : 1;
                actions.getLayoutParams().width = stacked ? LayoutParams.MATCH_PARENT : LayoutParams.WRAP_CONTENT;
                actions.setPadding(0, stacked ? dp(4) : 0, 0, 0);
                LayoutParams count = (LayoutParams) status.getLayoutParams();
                count.width = stacked ? 0 : LayoutParams.WRAP_CONTENT;
                count.weight = stacked ? 1 : 0;
                super.onMeasure(MeasureSpec.makeMeasureSpec(available, MeasureSpec.EXACTLY), height);
            }
        };
        bar.setGravity(Gravity.CENTER_VERTICAL);
        bar.setPadding(dp(6), dp(6), dp(6), dp(6));
        bar.setElevation(dp(5));
        search.setGravity(Gravity.CENTER_VERTICAL);
        ImageView icon = new ImageView(activity);
        icon.setImageResource(R.drawable.blanc_palette_search);
        icon.setScaleType(ImageView.ScaleType.CENTER);
        icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        search.addView(icon, dp(40), target);
        mField = new EditText(activity);
        mField.setSingleLine(true);
        mField.setInputType(InputType.TYPE_CLASS_TEXT);
        mField.setImeOptions(EditorInfo.IME_ACTION_SEARCH | EditorInfo.IME_FLAG_NO_EXTRACT_UI
                | EditorInfo.IME_FLAG_NO_FULLSCREEN
                | (privateTab ? EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING : 0));
        mField.setHint(R.string.blanc_find_placeholder);
        mField.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        mField.setGravity(Gravity.CENTER_VERTICAL | Gravity.START);
        mField.setPadding(0, 0, 0, 0);
        mField.setMinHeight(target);
        mField.setBackground(null);
        mField.setOnEditorActionListener((v, action, event) -> {
            step(true);
            return true;
        });
        search.addView(mField, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        mClear = button(activity, R.drawable.blanc_palette_close, R.string.blanc_ios_palette_clear);
        mClear.setVisibility(View.GONE);
        mClear.setOnClickListener(v -> {
            mField.setText("");
            mField.requestFocus();
        });
        search.addView(mClear, target, target);
        bar.addView(search, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        mCount = new TextView(activity);
        mCount.setTypeface(Typeface.DEFAULT_BOLD);
        mCount.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        mCount.setFontFeatureSettings("tnum");
        mCount.setGravity(Gravity.CENTER);
        mCount.setMaxWidth(dp(144));
        mCount.setPadding(dp(10), dp(4), dp(10), dp(4));
        mCount.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        mCount.setVisibility(View.INVISIBLE);
        status.setPadding(dp(8), 0, dp(4), 0);
        status.addView(mCount, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.START | Gravity.CENTER_VERTICAL));
        actions.addView(status, ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        mPrevious = button(activity, R.drawable.blanc_find_chevron_up, R.string.blanc_find_prev);
        mPrevious.setOnClickListener(v -> step(false));
        actions.addView(mPrevious, target, target);
        mNext = button(activity, R.drawable.blanc_palette_chevron_down, R.string.blanc_find_next);
        mNext.setOnClickListener(v -> step(true));
        actions.addView(mNext, target, target);
        mDone = new TextView(activity);
        mDone.setText(R.string.blanc_ws_editor_done);
        mDone.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        mDone.setTypeface(Typeface.DEFAULT_BOLD);
        mDone.setGravity(Gravity.CENTER);
        mDone.setMinWidth(target);
        mDone.setMaxWidth(dp(128));
        mDone.setMinHeight(target);
        mDone.setOnClickListener(v -> cancel());
        actions.addView(mDone);
        bar.addView(actions, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        updateControls(false);
        mField.addTextChangedListener(new TextWatcher() {
            @Override
            public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

            @Override
            public void onTextChanged(CharSequence s, int start, int before, int count) {}

            @Override
            public void afterTextChanged(Editable s) {
                mCount.setText("");
                mCount.setContentDescription(null);
                mCount.setVisibility(View.INVISIBLE);
                mClear.setVisibility(s.length() == 0 ? View.GONE : View.VISIBLE);
                updateControls(s.length() > 0);
                if (s.length() == 0) {
                    mFinder.stop();
                } else {
                    mFinder.find(s.toString(), true);
                }
            }
        });
        setOnCancelListener(dialog -> mFinder.stop());

        // Above the keyboard and the navigation bar, from the window's insets (edge to edge).
        FrameLayout frame = new FrameLayout(activity);
        FrameLayout.LayoutParams barLp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        barLp.setMargins(dp(12), dp(10), dp(12), dp(10));
        frame.addView(bar, barLp);
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            int bottom;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                bottom = Math.max(insets.getInsets(WindowInsets.Type.ime()).bottom,
                        insets.getInsets(WindowInsets.Type.navigationBars()).bottom);
            } else {
                bottom = insets.getSystemWindowInsetBottom();
            }
            v.setPadding(0, 0, 0, bottom);
            return insets;
        });
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        setContentView(frame);
        Runnable paint = () -> {
            boolean dark = (activity.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                    == Configuration.UI_MODE_NIGHT_YES;
            IslandStyle style = IslandTheme.forTab(privateTab, dark);
            GradientDrawable surface = TabAppearance.surface(style.raised, dp(26));
            surface.setStroke(Math.max(1, dp(0.5f)), style.border);
            bar.setBackground(surface);
            search.setBackground(TabAppearance.surface(style.canvas, dp(21)));
            int muted = TabAppearance.tint(style.text, 0xB0);
            icon.setImageTintList(ColorStateList.valueOf(muted));
            mField.setTextColor(style.text);
            mField.setHintTextColor(muted);
            mCount.setTextColor(style.text);
            mCount.setBackground(TabAppearance.surface(TabAppearance.tint(style.text, 0x16), dp(15)));
            for (ImageButton button : new ImageButton[] {mClear, mPrevious, mNext}) {
                button.setImageTintList(ColorStateList.valueOf(style.text));
                button.setBackground(TabAppearance.ripple(style.text, Color.TRANSPARENT, dp(24)));
            }
            mDone.setTextColor(style.raised);
            mDone.setBackground(new InsetDrawable(TabAppearance.ripple(style.raised, style.text, dp(20)),
                    dp(4), dp(5), dp(4), dp(5)));
            mDone.setPadding(dp(20), dp(6), dp(20), dp(6));
        };
        paint.run();
        IslandTheme.observe(frame, paint);
        Window window = getWindow();
        if (window != null) {
            window.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            window.setGravity(Gravity.BOTTOM);
            window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            // The page stays visible and scrolls to each match behind the bar.
            window.clearFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            window.addFlags(WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL);
            window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        }
    }

    public static FindCapsule show(Activity activity, Finder finder, boolean privateTab) {
        FindCapsule capsule = new FindCapsule(activity, finder, privateTab);
        capsule.show();
        capsule.mField.requestFocus();
        return capsule;
    }

    /** Clearing the query wins over a late result, including in Reader Mode. */
    public void setResult(int active, int total) {
        if (mField.length() == 0 || total < 0 || (total > 0 && active < 1)) return;
        updateControls(total > 0);
        if (total == 0) {
            mCount.setText(R.string.accessible_find_in_page_no_results);
            mCount.setContentDescription(null);
        } else {
            mCount.setText(getContext().getString(R.string.find_in_page_count, active, total));
            mCount.setContentDescription(getContext().getString(R.string.accessible_find_in_page_count, active, total));
        }
        mCount.setVisibility(View.VISIBLE);
    }

    private void updateControls(boolean enabled) {
        for (ImageButton button : new ImageButton[] {mPrevious, mNext}) {
            // Let translated empty states use the buttons' space at large text sizes.
            button.setVisibility(!enabled && mField.length() > 0 ? View.GONE : View.VISIBLE);
            button.setEnabled(enabled);
            button.setAlpha(enabled ? 1f : 0.35f);
        }
    }

    private void step(boolean forward) {
        if (mNext.isEnabled()) mFinder.find(mField.getText().toString(), forward);
    }

    private int dp(float value) {
        return Math.round(value * mDensity);
    }

    private ImageButton button(Activity activity, int icon, int label) {
        ImageButton view = new ImageButton(activity);
        view.setImageResource(icon);
        view.setScaleType(ImageView.ScaleType.FIT_CENTER);
        int pad = dp(13);
        view.setPadding(pad, pad, pad, pad);
        view.setContentDescription(activity.getString(label));
        return view;
    }

    public View clearButton() {
        return mClear;
    }

    public EditText field() {
        return mField;
    }

    public TextView count() {
        return mCount;
    }

    public View previousButton() {
        return mPrevious;
    }

    public View nextButton() {
        return mNext;
    }

    public View doneButton() {
        return mDone;
    }
}
