// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.settings;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Typeface;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.RadioButton;

import androidx.preference.ListPreference;
import androidx.preference.PreferenceViewHolder;

import org.chromium.blanc.island.R;
import org.chromium.build.annotations.NullMarked;

/** Native single-choice controls sharing the same value and listener as the original list. */
@NullMarked
final class SchemePreference extends ListPreference {
    SchemePreference(Context context) {
        super(context);
        setLayoutResource(R.layout.blanc_settings_schemes);
        setSelectable(false);
    }

    @Override
    public void onBindViewHolder(PreferenceViewHolder holder) {
        super.onBindViewHolder(holder);
        GridLayout grid = (GridLayout) holder.findViewById(R.id.blanc_settings_schemes);
        if (grid == null) return;
        if (grid.getChildCount() == 0) {
            for (int i = 0; i < VisualThemes.IDS.size(); i++) {
                String id = VisualThemes.IDS.get(i);
                grid.addView(choice(id, VisualThemes.NAMES.get(i)), cell());
            }
            // Settings may be only one pane of a tablet or split-screen window.
            grid.addOnLayoutChangeListener((v, l, t, r, b, oldL, oldT, oldR, oldB) -> {
                int columns = columns(r - l, v.getResources().getDisplayMetrics().density,
                        v.getResources().getConfiguration().fontScale);
                if (grid.getColumnCount() == columns) return;
                // GridLayout caches the resolved cell indices after the first measure.
                for (int i = 0; i < grid.getChildCount(); i++) grid.getChildAt(i).setLayoutParams(cell());
                grid.setColumnCount(columns);
            });
            grid.setColumnCount(2);
        }
        for (int i = 0; i < grid.getChildCount(); i++) {
            FrameLayout tile = (FrameLayout) grid.getChildAt(i);
            boolean selected = VisualThemes.IDS.get(i).equals(getValue());
            RadioButton button = (RadioButton) tile.getChildAt(1);
            button.setChecked(selected);
            button.setTypeface(selected ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
            tile.getChildAt(0).setSelected(selected);
        }
    }

    static int columns(int width, float density, float scale) {
        float available = width / (density * scale);
        return available >= 520 ? 4 : available >= 244 ? 2 : 1;
    }

    private static GridLayout.LayoutParams cell() {
        GridLayout.LayoutParams params = new GridLayout.LayoutParams();
        params.columnSpec = GridLayout.spec(GridLayout.UNDEFINED, 1f);
        params.width = 0;
        params.height = ViewGroup.LayoutParams.WRAP_CONTENT;
        return params;
    }

    private View choice(String id, String name) {
        Context context = getContext();
        int gap = context.getResources().getDimensionPixelSize(R.dimen.blanc_settings_scheme_gap);
        int height = context.getResources().getDimensionPixelSize(R.dimen.blanc_settings_scheme_preview);
        FrameLayout tile = new FrameLayout(context);
        RadioButton button = new RadioButton(context);
        button.setButtonDrawable(null);
        button.setText(name);
        button.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        button.setGravity(Gravity.CENTER);
        button.setPadding(gap, height + gap, gap, gap * 2);
        button.setOnClickListener(v -> {
            if (!id.equals(getValue()) && callChangeListener(id)) setValue(id);
            button.setChecked(id.equals(getValue()));
        });
        FrameLayout.LayoutParams preview = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, height);
        preview.setMargins(gap, 0, gap, 0);
        tile.addView(new Sample(context, id, button.getCurrentTextColor()), preview);
        tile.addView(button, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        return tile;
    }

    /** The split preview uses the two generated palettes, never a private page or a live tab. */
    private static final class Sample extends View {
        private final VisualThemes.Palette mDay;
        private final VisualThemes.Palette mNight;
        private final Paint mPaint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path mClip = new Path();
        private final float mDp;
        private final int mInk;

        Sample(Context context, String id, int ink) {
            super(context);
            setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
            mDay = VisualThemes.colors(id, false, false);
            mNight = VisualThemes.colors(id, true, false);
            mDp = getResources().getDisplayMetrics().density;
            mInk = ink;
        }

        @Override
        protected void onDraw(Canvas canvas) {
            float w = getWidth();
            float h = getHeight();
            mPaint.setStyle(Paint.Style.FILL);
            window(canvas, mDay, w, h);
            canvas.save();
            mClip.rewind();
            mClip.moveTo(w * 0.57f, 0);
            mClip.lineTo(w, 0);
            mClip.lineTo(w, h);
            mClip.lineTo(w * 0.43f, h);
            mClip.close();
            canvas.clipPath(mClip);
            window(canvas, mNight, w, h);
            canvas.restore();
            if (isSelected()) {
                mPaint.setStyle(Paint.Style.STROKE);
                mPaint.setStrokeWidth(2 * mDp);
                mPaint.setColor(mInk);
                canvas.drawRoundRect(mDp, mDp, w - mDp, h - mDp, 15 * mDp, 15 * mDp, mPaint);
            }
        }

        private void window(Canvas c, VisualThemes.Palette colors, float w, float h) {
            float d = mDp;
            mPaint.setColor(colors.canvas);
            c.drawRoundRect(4 * d, 4 * d, w - 4 * d, h - 4 * d, 11 * d, 11 * d, mPaint);
            mPaint.setColor(colors.surface);
            c.drawRoundRect(12 * d, 11 * d, w - 12 * d, h - 11 * d, 7 * d, 7 * d, mPaint);
            mPaint.setColor(colors.accent);
            c.drawCircle(22 * d, 21 * d, 4 * d, mPaint);
            c.drawRoundRect(w - 44 * d, h - 27 * d, w - 19 * d, h - 19 * d, 4 * d, 4 * d, mPaint);
            mPaint.setColor(colors.separator);
            c.drawRoundRect(31 * d, 19 * d, w - 20 * d, 23 * d, 2 * d, 2 * d, mPaint);
            c.drawRoundRect(19 * d, h - 25 * d, w * 0.45f, h - 21 * d, 2 * d, 2 * d, mPaint);
        }
    }
}
