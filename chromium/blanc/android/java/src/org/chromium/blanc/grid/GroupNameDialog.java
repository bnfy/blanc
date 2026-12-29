// Copyright 2026 Bananify Creative. MIT; see LICENSE.

package org.chromium.blanc.grid;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.drawable.InsetDrawable;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;

import org.chromium.blanc.address.AddressInput;
import org.chromium.blanc.island.IslandStyle;
import org.chromium.blanc.island.R;
import org.chromium.blanc.island.TabAppearance;
import org.chromium.build.annotations.NullMarked;

/**
 * Naming a group, as the iPhone's GroupNameSheet: a field labeled "Group name", Done disabled while
 * it's blank, and a refusal shown under it (a name another group already has).
 */
@NullMarked
final class GroupNameDialog {
    /** Applies a name; returns the refusal to show, or "" when it was applied. */
    interface Apply {
        String apply(String name);
    }

    private GroupNameDialog() {}

    private static void updateDone(Button done, String name) {
        done.setEnabled(!AddressInput.trim(name).isEmpty());
        done.setAlpha(done.isEnabled() ? 1f : 0.4f);
    }

    static AlertDialog show(Activity activity, IslandStyle style, String initial, int color, Apply apply) {
        float density = activity.getResources().getDisplayMetrics().density;
        int inset = Math.round(16 * density);
        LinearLayout row = new LinearLayout(activity);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setPadding(inset, inset, inset, 0);
        View marker = new View(activity);
        marker.setBackground(TabAppearance.surface(color, 6 * density));
        LinearLayout.LayoutParams dot = new LinearLayout.LayoutParams(
                Math.round(12 * density), Math.round(12 * density));
        dot.setMarginStart(inset / 2);
        dot.setMarginEnd(inset / 2);
        row.addView(marker, dot);
        EditText field = new EditText(activity);
        field.setTextAppearance(R.style.BlancTextBody);
        field.setSingleLine(true);
        field.setHint(R.string.blanc_group_menu_name_label);
        field.setText(initial);
        field.setTextColor(style.text);
        field.setHintTextColor(TabAppearance.tint(style.text, 0x99));
        field.setBackgroundTintList(ColorStateList.valueOf(style.text));
        field.setMinHeight(Math.round(48 * density));
        field.setImeOptions(EditorInfo.IME_ACTION_DONE);
        row.addView(field, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        field.setSelectAllOnFocus(true);
        AlertDialog dialog = new AlertDialog.Builder(activity)
                .setTitle(R.string.blanc_group_menu_name_label)
                .setView(row)
                .setPositiveButton(R.string.blanc_ws_editor_done, null)
                .setNegativeButton(R.string.blanc_shared_spaces_cancel, null)
                .create();
        dialog.setOnShowListener(d -> {
            Button done = dialog.getButton(AlertDialog.BUTTON_POSITIVE);
            if (dialog.getWindow() != null) {
                dialog.getWindow().setBackgroundDrawable(new InsetDrawable(
                        TabAppearance.surface(style.raised, 28 * density), inset));
            }
            Button cancel = dialog.getButton(AlertDialog.BUTTON_NEGATIVE);
            cancel.setTextColor(style.text);
            cancel.setBackground(TabAppearance.ripple(style.text, Color.TRANSPARENT, 24 * density));
            done.setTextColor(style.raised);
            done.setBackground(TabAppearance.ripple(style.raised, style.text, 24 * density));
            for (Button button : new Button[] {cancel, done}) {
                // System alert buttons may tint a custom background transparent.
                button.setBackgroundTintList(null);
                button.setAllCaps(false);
                button.setMinHeight(Math.round(48 * density));
                button.setPadding(inset, 0, inset, 0);
            }
            updateDone(done, initial);
            field.setOnEditorActionListener((v, action, event) -> {
                if (action != EditorInfo.IME_ACTION_DONE) return false;
                if (done.isEnabled()) done.performClick();
                return true;
            });
            field.addTextChangedListener(new TextWatcher() {
                @Override
                public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

                @Override
                public void onTextChanged(CharSequence s, int start, int before, int count) {
                    field.setError(null);
                }

                @Override
                public void afterTextChanged(Editable s) {
                    updateDone(done, s.toString());
                }
            });
            done.setOnClickListener(v -> {
                String refusal = apply.apply(field.getText().toString());
                if (refusal.isEmpty()) {
                    dialog.dismiss();
                } else {
                    field.setError(refusal);
                }
            });
        });
        dialog.show();
        field.requestFocus();
        return dialog;
    }
}
